// servicios/almacenamiento.js — Servicio adicional de la Entrega 3: almacenamiento de fotos.
//
// Es la ÚNICA pieza del backend que sabe dónde se guardan los archivos. El resto de la
// aplicación (rutas, pantallas) solo usa esta interfaz:
//
//     guardar(clave, buffer, { tipo })  ->  Promise<void>
//     eliminar(clave)                   ->  Promise<void>      (no falla si no existe)
//     urlPublica(clave)                 ->  string             (lo que va en <img src>)
//     claveDesdeUrl(url)                ->  string | null      (null si la URL no es nuestra)
//
// Hay dos implementaciones y se elige con STORAGE_PROVIDER:
//
//   local   Carpeta del propio servidor (backend/uploads), servida en /media.
//           Es la alternativa "sin servicio externo" del informe: sirve para desarrollar
//           y probar, pero en Render el disco se borra en cada despliegue.
//   s3      Cualquier almacenamiento compatible con la API de S3: Cloudflare R2 (elegido),
//           Amazon S3, Backblaze B2, MinIO... Cambiar de uno a otro es cambiar variables de
//           entorno (STORAGE_S3_ENDPOINT, claves y STORAGE_PUBLIC_URL); no se toca código.
//
// Las claves tienen la forma  productos/<id>/<lado>-<hash>.<ext>  y el hash sale del contenido,
// así que un archivo nunca cambia: se puede cachear "para siempre" (Cache-Control immutable).

'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { firmar } = require('./sigv4');

const CACHE_CONTROL = 'public, max-age=31536000, immutable';
const CLAVE_RE = /^[a-z0-9][a-z0-9/_.-]{0,200}$/;

class AlmacenamientoError extends Error {
  constructor(mensaje, causa) {
    super(mensaje);
    this.name = 'AlmacenamientoError';
    this.causa = causa;
  }
}

// Evita rutas como "../../etc/passwd" o claves vacías: solo minúsculas, números y / _ . -
function validarClave(clave) {
  if (typeof clave !== 'string' || !CLAVE_RE.test(clave) || clave.includes('..') || clave.includes('//') || clave.endsWith('/')) {
    throw new AlmacenamientoError(`Clave de archivo no válida: ${String(clave).slice(0, 60)}`);
  }
}

function crearClaveDesdeUrl(urlBase) {
  const prefijo = `${urlBase.replace(/\/+$/, '')}/`;
  return (url) => {
    if (typeof url !== 'string' || !url.startsWith(prefijo)) return null;
    const clave = url.slice(prefijo.length);
    return CLAVE_RE.test(clave) && !clave.includes('..') ? clave : null;
  };
}

// --- Proveedor local ---------------------------------------------------------------------
function crearProveedorLocal({ dir, urlBase = '/media' }) {
  const rutaDe = (clave) => {
    validarClave(clave);
    const ruta = path.join(dir, ...clave.split('/'));
    if (!ruta.startsWith(path.resolve(dir) + path.sep)) throw new AlmacenamientoError('La clave sale de la carpeta de archivos.');
    return ruta;
  };
  return {
    nombre: 'local',
    dir,
    async guardar(clave, buffer) {
      const ruta = rutaDe(clave);
      try {
        await fs.mkdir(path.dirname(ruta), { recursive: true });
        await fs.writeFile(ruta, buffer);
      } catch (err) {
        throw new AlmacenamientoError('No se pudo escribir el archivo en el disco del servidor.', err);
      }
    },
    async eliminar(clave) {
      try {
        await fs.rm(rutaDe(clave), { force: true });
      } catch (err) {
        if (err instanceof AlmacenamientoError) throw err;
        throw new AlmacenamientoError('No se pudo borrar el archivo del disco del servidor.', err);
      }
    },
    urlPublica: (clave) => `${urlBase.replace(/\/+$/, '')}/${clave}`,
    claveDesdeUrl: crearClaveDesdeUrl(urlBase),
  };
}

// --- Proveedor compatible con S3 (R2, S3, B2, MinIO) ------------------------------------------
function crearProveedorS3({ endpoint, bucket, region = 'auto', accessKeyId, secretAccessKey, urlBase, estiloRuta = true, fetchFn = globalThis.fetch, timeoutMs = 15000 }) {
  for (const [nombre, valor] of Object.entries({ endpoint, bucket, accessKeyId, secretAccessKey, urlBase })) {
    if (!valor) throw new AlmacenamientoError(`Falta configurar ${nombre} del almacenamiento S3 (ver backend/.env.example).`);
  }
  const base = new URL(endpoint);

  // R2, B2 y MinIO aceptan "ruta" (https://host/bucket/clave); Amazon S3 también, pero
  // prefiere el estilo "host virtual" (https://bucket.host/clave): estiloRuta=false.
  const urlObjeto = (clave) => (estiloRuta
    ? `${base.origin}/${bucket}/${clave}`
    : `${base.protocol}//${bucket}.${base.host}/${clave}`);

  async function pedir(metodo, clave, { cuerpo = '', headers = {}, aceptados }) {
    validarClave(clave);
    const url = urlObjeto(clave);
    const firmadas = firmar({ metodo, url, headers, cuerpo, accessKeyId, secretAccessKey, region });
    // "host" se firma pero no se envía a mano: fetch lo agrega igual a partir de la URL.
    const { _canonica, host, ...cabeceras } = firmadas;
    let res;
    try {
      res = await fetchFn(url, { method: metodo, headers: cabeceras, body: metodo === 'PUT' ? cuerpo : undefined, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      throw new AlmacenamientoError(`No se pudo contactar al servicio de almacenamiento (${err.name}).`, err);
    }
    if (!aceptados.includes(res.status)) {
      const detalle = (await res.text().catch(() => '')).slice(0, 200);
      throw new AlmacenamientoError(`El servicio de almacenamiento respondió ${res.status} a ${metodo}.`, new Error(detalle));
    }
  }

  return {
    nombre: 's3',
    async guardar(clave, buffer, { tipo = 'application/octet-stream' } = {}) {
      await pedir('PUT', clave, { cuerpo: buffer, headers: { 'content-type': tipo, 'cache-control': CACHE_CONTROL }, aceptados: [200, 201] });
    },
    async eliminar(clave) {
      await pedir('DELETE', clave, { aceptados: [200, 204, 404] });
    },
    urlPublica: (clave) => `${urlBase.replace(/\/+$/, '')}/${clave}`,
    claveDesdeUrl: crearClaveDesdeUrl(urlBase),
  };
}

// --- Selección según la configuración ------------------------------------------------------
function crearAlmacenamiento(cfg) {
  if (cfg.proveedor === 's3') return crearProveedorS3({ ...cfg.s3, urlBase: cfg.urlPublica });
  if (cfg.proveedor === 'local') return crearProveedorLocal({ dir: cfg.dirLocal, urlBase: '/media' });
  throw new AlmacenamientoError(`STORAGE_PROVIDER desconocido: "${cfg.proveedor}" (usa "local" o "s3").`);
}

let instancia = null;
function almacenamiento() {
  if (!instancia) instancia = crearAlmacenamiento(require('../config').almacenamiento);
  return instancia;
}
// Solo para pruebas: reemplaza o limpia la instancia compartida.
function _fijarInstancia(otra) { instancia = otra; }

module.exports = { almacenamiento, crearAlmacenamiento, crearProveedorLocal, crearProveedorS3, AlmacenamientoError, CACHE_CONTROL, _fijarInstancia };
