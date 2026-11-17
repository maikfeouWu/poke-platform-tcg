// servicios/imagenes.js — Lógica de las fotos de producto (Entrega 3).
//
// Las rutas (routes/productos.js) solo reciben el archivo y llaman a estas funciones; aquí
// se valida la imagen, se genera la miniatura, se guarda con el servicio de almacenamiento y
// se actualiza el documento del producto. Recibe la colección y el almacenamiento como
// parámetros para poder probarla sin MongoDB ni internet (test/almacenamiento.test.js).
//
// Campos del producto que maneja:
//   imagen_url             anverso, tamaño original (ya existía desde la Etapa 1)
//   imagen_reverso_url     reverso, tamaño original
//   imagen_miniatura_url   anverso reducido (WebP de 300 px) para el listado del catálogo
//
// La miniatura es lo que baja el catálogo: cada tarjeta pesa decenas de KB en vez de 500 KB.
// Se genera con "sharp", que es una dependencia opcional: si no está instalada, el producto
// se guarda igual y el catálogo usa la foto original.

'use strict';
const crypto = require('node:crypto');
const { HttpError, badRequest, notFound } = require('../middleware/errores');
const { AlmacenamientoError } = require('./almacenamiento');

let sharp = null;
try { sharp = require('sharp'); } catch { /* opcional */ }

const LADOS = ['anverso', 'reverso'];
const CAMPO_DE_LADO = { anverso: 'imagen_url', reverso: 'imagen_reverso_url' };
const MINIATURA_ANCHO = 300;
const MINIATURA_CALIDAD = 75;

const unsupportedMedia = (msg) => new HttpError(415, msg, 'IMAGEN_NO_SOPORTADA');
const badGateway = (msg) => new HttpError(502, msg, 'ALMACENAMIENTO_NO_DISPONIBLE');

// Reconoce el formato por los primeros bytes ("magic bytes"), no por lo que diga el cliente.
function detectarTipo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

const hashCorto = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);

async function crearMiniatura(buf) {
  if (!sharp) return null;
  try {
    return await sharp(buf).rotate().resize({ width: MINIATURA_ANCHO, withoutEnlargement: true }).webp({ quality: MINIATURA_CALIDAD }).toBuffer();
  } catch {
    return null; // imagen que sharp no puede leer: se sube sin miniatura
  }
}

// Borra del almacenamiento los archivos que sean NUESTROS (las URL externas, como
// placehold.co, no se tocan). Es "mejor esfuerzo": si falla, se avisa en el log y se sigue.
async function borrarArchivosPropios(almacenamiento, urls) {
  for (const url of urls) {
    const clave = url ? almacenamiento.claveDesdeUrl(url) : null;
    if (!clave) continue;
    try { await almacenamiento.eliminar(clave); } catch (err) { console.warn(`[imagenes] no se pudo borrar ${clave}: ${err.message}`); }
  }
}

function validarLado(lado) {
  if (!LADOS.includes(lado)) throw badRequest('El lado de la foto debe ser "anverso" o "reverso".');
  return lado;
}

/**
 * Guarda la foto de un lado del producto y actualiza el documento.
 * @returns {{ lado, url, miniatura_url, bytes, tipo }}
 */
async function subirImagenProducto({ productos, almacenamiento, id, lado, buffer, maxBytes }) {
  validarLado(lado);
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw unsupportedMedia('Envía el archivo de la foto en el cuerpo de la petición (Content-Type image/jpeg, image/png o image/webp).');
  if (buffer.length > maxBytes) throw new HttpError(413, `La foto supera el máximo de ${Math.round(maxBytes / 1000)} KB.`, 'PAYLOAD_DEMASIADO_GRANDE');
  const tipo = detectarTipo(buffer);
  if (!tipo) throw unsupportedMedia('El archivo no es una imagen JPEG, PNG o WebP válida.');

  const existente = await productos.findOne({ _id: id });
  if (!existente) throw notFound('Producto no encontrado.');

  const hash = hashCorto(buffer);
  const clave = `productos/${id}/${lado}-${hash}.${tipo.ext}`;
  const miniatura = lado === 'anverso' ? await crearMiniatura(buffer) : null;
  const claveMiniatura = miniatura ? `productos/${id}/miniatura-${hash}.webp` : null;

  try {
    await almacenamiento.guardar(clave, buffer, { tipo: tipo.mime });
    if (miniatura) await almacenamiento.guardar(claveMiniatura, miniatura, { tipo: 'image/webp' });
  } catch (err) {
    if (err instanceof AlmacenamientoError) {
      console.error(`[imagenes] ${err.message}`, err.causa ? err.causa.message : '');
      throw badGateway('El servicio de almacenamiento de fotos no está disponible. Intenta nuevamente en unos minutos.');
    }
    throw err;
  }

  const url = almacenamiento.urlPublica(clave);
  const miniaturaUrl = miniatura ? almacenamiento.urlPublica(claveMiniatura) : null;
  const set = { [CAMPO_DE_LADO[lado]]: url };
  const unset = {};
  if (lado === 'anverso') {
    if (miniaturaUrl) set.imagen_miniatura_url = miniaturaUrl; else unset.imagen_miniatura_url = '';
  }
  const update = { $set: set };
  if (Object.keys(unset).length) update.$unset = unset;
  // Se anotan las fotos anteriores ANTES de actualizar el documento.
  const anteriores = [existente[CAMPO_DE_LADO[lado]]];
  if (lado === 'anverso') anteriores.push(existente.imagen_miniatura_url);
  await productos.updateOne({ _id: id }, update);

  // Reemplazo: se borran los archivos anteriores (solo si eran nuestros y distintos de los nuevos).
  await borrarArchivosPropios(almacenamiento, anteriores.filter((u) => u && u !== url && u !== miniaturaUrl));

  return { lado, url, miniatura_url: miniaturaUrl, bytes: buffer.length, tipo: tipo.mime };
}

/** Quita la foto de un lado (y su miniatura si es el anverso) y borra los archivos propios. */
async function quitarImagenProducto({ productos, almacenamiento, id, lado }) {
  validarLado(lado);
  const existente = await productos.findOne({ _id: id });
  if (!existente) throw notFound('Producto no encontrado.');
  const campos = [CAMPO_DE_LADO[lado]];
  if (lado === 'anverso') campos.push('imagen_miniatura_url');
  const unset = Object.fromEntries(campos.map((c) => [c, '']));
  const anteriores = campos.map((c) => existente[c]);
  await productos.updateOne({ _id: id }, { $unset: unset });
  await borrarArchivosPropios(almacenamiento, anteriores);
  return { lado };
}

/** URLs de todas las fotos de un producto (para borrarlas cuando se elimina el producto). */
const urlsDeFotos = (p) => [p.imagen_url, p.imagen_reverso_url, p.imagen_miniatura_url].filter(Boolean);

module.exports = { subirImagenProducto, quitarImagenProducto, borrarArchivosPropios, urlsDeFotos, detectarTipo, LADOS, unsupportedMedia, badGateway };
