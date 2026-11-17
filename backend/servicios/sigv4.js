// servicios/sigv4.js — Firma de peticiones AWS Signature Version 4 (solo con node:crypto).
//
// La usa el proveedor "s3" de almacenamiento.js para hablar con cualquier servicio que
// entienda la API de S3: Cloudflare R2, Amazon S3, Backblaze B2, MinIO... Se escribió a
// mano (unas 60 líneas) en vez de agregar el SDK de AWS (más de 100 paquetes) porque
// solo se necesitan dos operaciones: PUT y DELETE de un objeto.
//
// Se verifica contra los ejemplos publicados por AWS (ver test/almacenamiento.test.js).
// Referencia: https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv4-create-signed-request.html

'use strict';
const crypto = require('node:crypto');

const sha256hex = (datos) => crypto.createHash('sha256').update(datos).digest('hex');
const hmac = (clave, datos) => crypto.createHmac('sha256', clave).update(datos).digest();

// Clave de firma derivada: HMAC encadenado con fecha, región, servicio y "aws4_request".
function claveDeFirma(secretAccessKey, fechaYMD, region, servicio) {
  const kDate = hmac(`AWS4${secretAccessKey}`, fechaYMD);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, servicio);
  return hmac(kService, 'aws4_request');
}

// Codificación de URI que exige SigV4 (RFC 3986). En S3 el "/" de la ruta se conserva.
const codificar = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * Devuelve las cabeceras que hay que enviar (incluida Authorization).
 * @param {object} p
 * @param {string} p.metodo            GET | PUT | DELETE ...
 * @param {string} p.url               URL completa (https://host/ruta?consulta)
 * @param {object} [p.headers]         cabeceras extra que también se firman (minúsculas)
 * @param {Buffer|string} [p.cuerpo]   cuerpo de la petición ('' si no hay)
 * @param {string} p.accessKeyId
 * @param {string} p.secretAccessKey
 * @param {string} p.region            'auto' en R2, 'us-east-1' en S3...
 * @param {string} [p.servicio='s3']
 * @param {Date}   [p.fecha]           solo para pruebas; por defecto, ahora
 * @param {boolean} [p.hashEnCabecera=true] agrega x-amz-content-sha256 (obligatoria en S3)
 */
function firmar({ metodo, url, headers = {}, cuerpo = '', accessKeyId, secretAccessKey, region, servicio = 's3', fecha = new Date(), hashEnCabecera = true }) {
  const u = new URL(url);
  const amzDate = fecha.toISOString().replace(/[:-]|\.\d{3}/g, ''); // 20150830T123600Z
  const ymd = amzDate.slice(0, 8);
  const hashCuerpo = sha256hex(cuerpo);

  const cabeceras = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host: u.host, 'x-amz-date': amzDate };
  if (hashEnCabecera) cabeceras['x-amz-content-sha256'] = hashCuerpo;

  const nombres = Object.keys(cabeceras).sort();
  const cabecerasCanonicas = nombres.map((n) => `${n}:${cabeceras[n]}\n`).join('');
  const firmadas = nombres.join(';');

  // Ruta canónica: cada segmento se codifica una vez (S3 no normaliza ni vuelve a codificar).
  const ruta = u.pathname.split('/').map((seg) => codificar(decodeURIComponent(seg))).join('/') || '/';
  const consulta = [...u.searchParams.entries()]
    .map(([k, v]) => [codificar(k), codificar(v)])
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const canonica = [metodo.toUpperCase(), ruta, consulta, cabecerasCanonicas, firmadas, hashCuerpo].join('\n');
  const alcance = `${ymd}/${region}/${servicio}/aws4_request`;
  const aFirmar = ['AWS4-HMAC-SHA256', amzDate, alcance, sha256hex(canonica)].join('\n');
  const firma = hmac(claveDeFirma(secretAccessKey, ymd, region, servicio), aFirmar).toString('hex');

  return {
    ...cabeceras,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${alcance}, SignedHeaders=${firmadas}, Signature=${firma}`,
    _canonica: canonica, // útil para depurar y para las pruebas
  };
}

module.exports = { firmar, claveDeFirma, sha256hex };
