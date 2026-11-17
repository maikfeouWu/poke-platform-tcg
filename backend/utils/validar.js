// utils/validar.js — Validación y saneamiento de entradas.
//
// Además de comprobar formatos y rangos, estas funciones son la defensa contra
// la INYECCIÓN NoSQL: MongoDB interpreta objetos con claves que empiezan con "$"
// como operadores. Si el cuerpo trae { "email": { "$ne": null } } o la URL trae
// ?rareza[$ne]=x, Express los entrega como objetos. Aquí SOLO se aceptan
// strings y números primitivos, nunca objetos, así que ningún operador
// controlado por el usuario llega a una consulta.

const { badRequest } = require('../middleware/errores');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const esVacio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function nuevoValidador() {
  const errores = [];

  const falla = (campo, msg) => { errores.push(`${campo}: ${msg}`); return undefined; };

  const api = {
    errores,

    // Texto obligatorio u opcional. Devuelve el string recortado o undefined.
    str(campo, v, { min = 1, max = 255, opcional = false } = {}) {
      if (esVacio(v)) return opcional ? undefined : falla(campo, 'es obligatorio.');
      if (typeof v !== 'string') return falla(campo, 'debe ser un texto.');
      const s = v.trim();
      if ([...s].length < min) return falla(campo, `debe tener al menos ${min} caracteres.`);
      if ([...s].length > max) return falla(campo, `no puede superar ${max} caracteres.`);
      return s;
    },

    email(campo, v) {
      const s = api.str(campo, v, { max: 160 });
      if (s === undefined) return undefined;
      if (!EMAIL_RE.test(s)) return falla(campo, 'no tiene un formato de email válido.');
      return s.toLowerCase();
    },

    // bcrypt solo considera los primeros 72 bytes de la contraseña.
    password(campo, v) {
      if (esVacio(v)) return falla(campo, 'es obligatoria.');
      if (typeof v !== 'string') return falla(campo, 'debe ser un texto.');
      if (v.length < 8) return falla(campo, 'debe tener al menos 8 caracteres.');
      if (Buffer.byteLength(v, 'utf8') > 72) return falla(campo, 'no puede superar los 72 bytes.');
      return v;
    },

    // Número (acepta number o string numérico, p. ej. "78500" desde un <input>).
    num(campo, v, { min = -Infinity, max = Infinity, opcional = false, defecto } = {}) {
      if (esVacio(v)) {
        if (opcional) return defecto;
        return falla(campo, 'es obligatorio.');
      }
      if (typeof v !== 'number' && typeof v !== 'string') return falla(campo, 'debe ser un número.');
      const n = typeof v === 'number' ? v : Number(v.trim());
      if (!Number.isFinite(n)) return falla(campo, 'debe ser un número.');
      if (n < min || n > max) return falla(campo, `debe estar entre ${min} y ${max}.`);
      return n;
    },

    int(campo, v, opts = {}) {
      const n = api.num(campo, v, opts);
      if (n === undefined) return undefined;
      if (!Number.isInteger(n)) return falla(campo, 'debe ser un número entero.');
      return n;
    },

    // Valor permitido de una lista cerrada.
    enum(campo, v, permitidos, { opcional = false, defecto } = {}) {
      if (esVacio(v)) {
        if (opcional) return defecto;
        return falla(campo, `es obligatorio (${permitidos.join(', ')}).`);
      }
      if (typeof v !== 'string' || !permitidos.includes(v)) return falla(campo, `debe ser uno de: ${permitidos.join(', ')}.`);
      return v;
    },

    url(campo, v, { opcional = true, max = 255 } = {}) {
      const s = api.str(campo, v, { max, opcional });
      if (s === undefined) return undefined;
      if (!/^https?:\/\/\S+$/i.test(s)) return falla(campo, 'debe ser una URL que comience con http:// o https://.');
      return s;
    },

    // Foto de producto: URL http(s) o una ruta /media/... (foto guardada por STORAGE_PROVIDER=local).
    urlImagen(campo, v, opts) {
      if (typeof v === 'string') {
        const s = v.trim();
        if (/^\/media\/[a-z0-9][a-z0-9/_.-]{0,200}$/.test(s) && !s.includes('..') && !s.includes('//')) return s;
      }
      return api.url(campo, v, opts);
    },

    // Lanza 400 si algún campo falló.
    ok() {
      if (errores.length) throw badRequest(`Datos inválidos: ${errores[0]}`, { detalles: [...errores] });
    },
  };
  return api;
}

// Identificadores numéricos de la URL (:id). Devuelve un entero > 0 o lanza 400.
function idDeParametro(valor, nombre = 'id') {
  const n = typeof valor === 'string' && /^\d{1,9}$/.test(valor) ? Number(valor) : NaN;
  if (!Number.isInteger(n) || n < 1) throw badRequest(`El parámetro "${nombre}" debe ser un entero positivo.`);
  return n;
}

// Parámetro de query: debe ser string (rechaza ?x[$ne]=1 y ?x=a&x=b).
function queryString(q, nombre) {
  const v = q[nombre];
  if (v === undefined || v === '') return undefined;
  if (typeof v !== 'string') throw badRequest(`El parámetro "${nombre}" debe ser un único valor de texto.`);
  return v.trim();
}

module.exports = { nuevoValidador, idDeParametro, queryString, esVacio, EMAIL_RE };
