// test/almacenamiento.test.js — Pruebas del servicio de almacenamiento de fotos (Entrega 3).
//
//   cd backend && node --test test/almacenamiento.test.js        (o: npm test)
//
// NO necesitan MongoDB ni internet: usan una colección falsa en memoria, una carpeta temporal y
// un servidor HTTP local que hace de "bucket" compatible con S3 (comprueba la firma SigV4).

'use strict';
process.env.AUTO_SEED = 'false';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const { firmar, claveDeFirma } = require('../servicios/sigv4');
const { crearProveedorLocal, crearProveedorS3, AlmacenamientoError } = require('../servicios/almacenamiento');
const { subirImagenProducto, quitarImagenProducto, detectarTipo, urlsDeFotos } = require('../servicios/imagenes');

let sharp = null;
try { sharp = require('sharp'); } catch { /* sin sharp se omiten las pruebas de miniatura */ }

// --- utilidades ---------------------------------------------------------------------------------
const crc32 = (buf) => {
  let c; let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
};
const trozo = (tipo, datos) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'latin1'), datos]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([len, cuerpo, crc]);
};
// PNG válido de un solo color (para no depender de archivos del repositorio).
function crearPng(ancho = 40, alto = 56) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4); ihdr[8] = 8; ihdr[9] = 2;
  const fila = Buffer.concat([Buffer.from([0]), Buffer.alloc(ancho * 3, 200)]);
  const datos = zlib.deflateSync(Buffer.concat(Array.from({ length: alto }, () => fila)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), trozo('IHDR', ihdr), trozo('IDAT', datos), trozo('IEND', Buffer.alloc(0))]);
}
const carpetaTemporal = () => fs.mkdtempSync(path.join(os.tmpdir(), 'moka-fotos-'));

// Colección falsa con lo mínimo que usa servicios/imagenes.js
function coleccionFalsa(docs) {
  return {
    docs,
    async findOne(f) { const d = this.docs.find((x) => x._id === f._id); return d ? structuredClone(d) : null; }, // copia, como hace MongoDB
    async updateOne(f, u) {
      const d = this.docs.find((x) => x._id === f._id);
      Object.assign(d, u.$set || {});
      for (const k of Object.keys(u.$unset || {})) delete d[k];
      return { matchedCount: d ? 1 : 0 };
    },
  };
}

// --- SigV4: ejemplos publicados por AWS ------------------------------------------------------------
test('SigV4: la clave de firma y la firma coinciden con el ejemplo oficial de AWS', () => {
  const secreto = 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY';
  assert.equal(claveDeFirma(secreto, '20150830', 'us-east-1', 'iam').toString('hex'),
    'c4afb1cc5771d871763a393e44b703571b55cc28424d1a5e86da6ed3c154a4b9');
  const r = firmar({
    metodo: 'GET', url: 'https://iam.amazonaws.com/?Action=ListUsers&Version=2010-05-08',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
    accessKeyId: 'AKIDEXAMPLE', secretAccessKey: secreto, region: 'us-east-1', servicio: 'iam',
    fecha: new Date('2015-08-30T12:36:00Z'), hashEnCabecera: false,
  });
  assert.match(r.authorization, /Signature=5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7$/);
  assert.match(r.authorization, /SignedHeaders=content-type;host;x-amz-date,/);
});

// --- detectarTipo ------------------------------------------------------------------------------------
test('detectarTipo reconoce JPEG, PNG y WebP por sus bytes iniciales y rechaza lo demás', () => {
  assert.equal(detectarTipo(crearPng()).mime, 'image/png');
  assert.equal(detectarTipo(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)])).mime, 'image/jpeg');
  assert.equal(detectarTipo(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)])).mime, 'image/webp');
  assert.equal(detectarTipo(Buffer.from('<?php echo 1; ?> esto no es una imagen')), null);
  assert.equal(detectarTipo(Buffer.from('GIF89a......')), null);
  assert.equal(detectarTipo(null), null);
});

// --- proveedor local -------------------------------------------------------------------------------------
test('proveedor local: guarda, entrega la URL pública, reconoce sus URL y borra', async () => {
  const dir = carpetaTemporal();
  const p = crearProveedorLocal({ dir, urlBase: '/media' });
  await p.guardar('productos/1/anverso-abc.png', crearPng());
  assert.ok(fs.existsSync(path.join(dir, 'productos', '1', 'anverso-abc.png')));
  assert.equal(p.urlPublica('productos/1/anverso-abc.png'), '/media/productos/1/anverso-abc.png');
  assert.equal(p.claveDesdeUrl('/media/productos/1/anverso-abc.png'), 'productos/1/anverso-abc.png');
  assert.equal(p.claveDesdeUrl('https://placehold.co/400x560'), null, 'las URL externas no son nuestras');
  await p.eliminar('productos/1/anverso-abc.png');
  assert.ok(!fs.existsSync(path.join(dir, 'productos', '1', 'anverso-abc.png')));
  await p.eliminar('productos/1/no-existe.png'); // no falla
});

test('proveedor local: rechaza claves que intentan salir de la carpeta', async () => {
  const p = crearProveedorLocal({ dir: carpetaTemporal() });
  for (const mala of ['../secreto.txt', 'productos/../../x', '/etc/passwd', 'productos//a.png', 'A.PNG', '']) {
    await assert.rejects(() => p.guardar(mala, Buffer.from('x')), AlmacenamientoError, `debía rechazar "${mala}"`);
  }
  assert.equal(p.claveDesdeUrl('/media/../../etc/passwd'), null);
});

// --- proveedor S3 contra un "bucket" falso ---------------------------------------------------------------
function levantarBucketFalso({ accessKeyId, secretAccessKey, region, bucket, rechazar = false }) {
  const objetos = new Map();
  const llamadas = [];
  const server = http.createServer((req, res) => {
    const trozos = [];
    req.on('data', (t) => trozos.push(t));
    req.on('end', () => {
      const cuerpo = Buffer.concat(trozos);
      const host = req.headers.host;
      const url = `http://${host}${req.url}`;
      // Recalcula la firma con los mismos datos y compara: así se prueba que el cliente firma bien.
      const cabecerasFirmadas = req.headers.authorization.match(/SignedHeaders=([^,]+),/)[1].split(';');
      const headers = Object.fromEntries(cabecerasFirmadas.filter((h) => !['host', 'x-amz-date', 'x-amz-content-sha256'].includes(h)).map((h) => [h, req.headers[h]]));
      const esperada = firmar({ metodo: req.method, url, headers, cuerpo, accessKeyId, secretAccessKey, region, fecha: new Date(req.headers['x-amz-date'].replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z')) });
      llamadas.push({ metodo: req.method, ruta: req.url, tipo: req.headers['content-type'], cache: req.headers['cache-control'], bytes: cuerpo.length });
      if (rechazar || req.headers.authorization !== esperada.authorization) { res.statusCode = 403; return res.end('<Error>SignatureDoesNotMatch</Error>'); }
      const clave = req.url.split('?')[0].replace(`/${bucket}/`, '');
      if (req.method === 'PUT') { objetos.set(clave, cuerpo); res.statusCode = 200; return res.end(); }
      if (req.method === 'DELETE') { objetos.delete(clave); res.statusCode = 204; return res.end(); }
      res.statusCode = 405; return res.end();
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, objetos, llamadas, endpoint: `http://127.0.0.1:${server.address().port}` })));
}

test('proveedor S3: PUT y DELETE llegan firmados, con tipo y Cache-Control', async () => {
  const cred = { accessKeyId: 'AKIAEJEMPLO', secretAccessKey: 'secreto-de-prueba-123', region: 'auto', bucket: 'moka-fotos' };
  const fake = await levantarBucketFalso(cred);
  try {
    const p = crearProveedorS3({ ...cred, endpoint: fake.endpoint, urlBase: 'https://fotos.mokatcg.cl' });
    const png = crearPng();
    await p.guardar('productos/7/anverso-123.png', png, { tipo: 'image/png' });
    assert.deepEqual(fake.objetos.get('productos/7/anverso-123.png'), png);
    assert.equal(fake.llamadas[0].tipo, 'image/png');
    assert.match(fake.llamadas[0].cache, /immutable/);
    assert.equal(p.urlPublica('productos/7/anverso-123.png'), 'https://fotos.mokatcg.cl/productos/7/anverso-123.png');
    assert.equal(p.claveDesdeUrl('https://fotos.mokatcg.cl/productos/7/anverso-123.png'), 'productos/7/anverso-123.png');
    await p.eliminar('productos/7/anverso-123.png');
    assert.equal(fake.objetos.size, 0);
  } finally { fake.server.close(); }
});

test('proveedor S3: credenciales incorrectas o servicio caído se informan como AlmacenamientoError', async () => {
  const cred = { accessKeyId: 'AKIAEJEMPLO', secretAccessKey: 'secreto-de-prueba-123', region: 'auto', bucket: 'moka-fotos' };
  const fake = await levantarBucketFalso(cred);
  try {
    const mal = crearProveedorS3({ ...cred, secretAccessKey: 'otro-secreto', endpoint: fake.endpoint, urlBase: 'https://f.test' });
    await assert.rejects(() => mal.guardar('productos/1/a.png', Buffer.from('x')), (e) => e instanceof AlmacenamientoError && /403/.test(e.message));
  } finally { fake.server.close(); }
  const caido = crearProveedorS3({ ...cred, endpoint: 'http://127.0.0.1:9', urlBase: 'https://f.test', timeoutMs: 1500 });
  await assert.rejects(() => caido.guardar('productos/1/a.png', Buffer.from('x')), AlmacenamientoError);
  assert.throws(() => crearProveedorS3({ endpoint: 'https://x', bucket: '' }), AlmacenamientoError);
});

// --- subirImagenProducto ---------------------------------------------------------------------------------
const nuevoEscenario = () => {
  const dir = carpetaTemporal();
  return { dir, almacenamiento: crearProveedorLocal({ dir, urlBase: '/media' }), productos: coleccionFalsa([{ _id: 5, nombre: 'Charizard', imagen_url: 'https://placehold.co/400x560' }]) };
};

test('subir anverso: guarda el archivo, la miniatura (si hay sharp) y actualiza el producto', async () => {
  const { dir, almacenamiento, productos } = nuevoEscenario();
  const png = crearPng(600, 840);
  const r = await subirImagenProducto({ productos, almacenamiento, id: 5, lado: 'anverso', buffer: png, maxBytes: 1_000_000 });
  assert.match(r.url, /^\/media\/productos\/5\/anverso-[0-9a-f]{10}\.png$/);
  assert.equal(productos.docs[0].imagen_url, r.url);
  assert.ok(fs.existsSync(path.join(dir, r.url.replace('/media/', ''))));
  if (sharp) {
    assert.match(r.miniatura_url, /^\/media\/productos\/5\/miniatura-[0-9a-f]{10}\.webp$/);
    assert.equal(productos.docs[0].imagen_miniatura_url, r.miniatura_url);
    const meta = await sharp(fs.readFileSync(path.join(dir, r.miniatura_url.replace('/media/', '')))).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.width, 300);
  } else {
    assert.equal(r.miniatura_url, null);
  }
});

test('subir reverso: solo guarda imagen_reverso_url y no toca el anverso', async () => {
  const { almacenamiento, productos } = nuevoEscenario();
  const r = await subirImagenProducto({ productos, almacenamiento, id: 5, lado: 'reverso', buffer: crearPng(), maxBytes: 1_000_000 });
  assert.equal(productos.docs[0].imagen_reverso_url, r.url);
  assert.equal(productos.docs[0].imagen_url, 'https://placehold.co/400x560');
  assert.equal(r.miniatura_url, null);
});

test('reemplazar una foto borra los archivos anteriores propios y respeta las URL externas', async () => {
  const { dir, almacenamiento, productos } = nuevoEscenario();
  const a = await subirImagenProducto({ productos, almacenamiento, id: 5, lado: 'anverso', buffer: crearPng(40, 56), maxBytes: 1_000_000 });
  const claveA = a.url.replace('/media/', '');
  assert.ok(fs.existsSync(path.join(dir, claveA)));
  const b = await subirImagenProducto({ productos, almacenamiento, id: 5, lado: 'anverso', buffer: crearPng(60, 84), maxBytes: 1_000_000 });
  assert.notEqual(a.url, b.url);
  assert.ok(!fs.existsSync(path.join(dir, claveA)), 'el archivo anterior debe borrarse');
  assert.ok(fs.existsSync(path.join(dir, b.url.replace('/media/', ''))));
  // La primera subida reemplazó una URL externa (placehold.co): no intenta borrarla ni falla.
});

test('rechaza archivos que no son imagen (415), demasiado grandes (413), lado inválido (400) y producto inexistente (404)', async () => {
  const { almacenamiento, productos } = nuevoEscenario();
  const base = { productos, almacenamiento, id: 5, lado: 'anverso', maxBytes: 1_000_000 };
  await assert.rejects(() => subirImagenProducto({ ...base, buffer: Buffer.from('<script>alert(1)</script> no soy imagen') }), (e) => e.status === 415 && e.codigo === 'IMAGEN_NO_SOPORTADA');
  await assert.rejects(() => subirImagenProducto({ ...base, buffer: Buffer.alloc(0) }), (e) => e.status === 415);
  await assert.rejects(() => subirImagenProducto({ ...base, buffer: Buffer.concat([crearPng(), Buffer.alloc(1_000_001)]) }), (e) => e.status === 413);
  await assert.rejects(() => subirImagenProducto({ ...base, lado: 'lateral', buffer: crearPng() }), (e) => e.status === 400);
  await assert.rejects(() => subirImagenProducto({ ...base, id: 999, buffer: crearPng() }), (e) => e.status === 404);
  assert.equal(productos.docs[0].imagen_url, 'https://placehold.co/400x560', 'ningún intento fallido debe modificar el producto');
});

test('si el almacenamiento falla responde 502 y el producto queda como estaba', async () => {
  const { productos } = nuevoEscenario();
  const roto = { guardar: async () => { throw new AlmacenamientoError('disco lleno'); }, eliminar: async () => {}, urlPublica: (k) => k, claveDesdeUrl: () => null };
  await assert.rejects(() => subirImagenProducto({ productos, almacenamiento: roto, id: 5, lado: 'anverso', buffer: crearPng(), maxBytes: 1_000_000 }), (e) => e.status === 502 && e.codigo === 'ALMACENAMIENTO_NO_DISPONIBLE');
  assert.equal(productos.docs[0].imagen_url, 'https://placehold.co/400x560');
});

test('quitar foto: borra el campo, la miniatura y los archivos propios', async () => {
  const { dir, almacenamiento, productos } = nuevoEscenario();
  const a = await subirImagenProducto({ productos, almacenamiento, id: 5, lado: 'anverso', buffer: crearPng(), maxBytes: 1_000_000 });
  await quitarImagenProducto({ productos, almacenamiento, id: 5, lado: 'anverso' });
  assert.equal(productos.docs[0].imagen_url, undefined);
  assert.equal(productos.docs[0].imagen_miniatura_url, undefined);
  assert.ok(!fs.existsSync(path.join(dir, a.url.replace('/media/', ''))));
  assert.deepEqual(urlsDeFotos(productos.docs[0]), []);
});
