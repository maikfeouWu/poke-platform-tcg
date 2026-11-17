// middleware/errores.js — Errores HTTP tipados + manejador global.
// Todas las respuestas de error de la API tienen la forma:
//   { "error": "mensaje legible", "codigo": "CODIGO_MAQUINA", ...extras }

class HttpError extends Error {
  constructor(status, message, codigo, extra) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.codigo = codigo;
    this.extra = extra;
  }
}

const badRequest = (msg, extra) => new HttpError(400, msg, 'DATOS_INVALIDOS', extra);
const unauthorized = (msg, codigo = 'NO_AUTENTICADO') => new HttpError(401, msg, codigo);
const forbidden = (msg) => new HttpError(403, msg, 'SIN_PERMISO');
const notFound = (msg) => new HttpError(404, msg, 'NO_ENCONTRADO');
const conflict = (msg, codigo = 'CONFLICTO', extra) => new HttpError(409, msg, codigo, extra);

// Express 4 no captura promesas rechazadas: este wrapper las envía a next(err).
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function rutaNoEncontrada(req, res) {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.originalUrl.split('?')[0]}`, codigo: 'RUTA_NO_ENCONTRADA' });
}

// eslint-disable-next-line no-unused-vars
function manejadorErrores(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, codigo: err.codigo, ...(err.extra || {}) });
  }
  // Errores del parser de JSON (body-parser)
  if (err.type === 'entity.too.large') {
    const kb = Math.round((Number(err.limit) || 100000) / 1000);
    return res.status(413).json({ error: `El cuerpo de la solicitud supera el límite permitido (${kb} KB).`, codigo: 'PAYLOAD_DEMASIADO_GRANDE' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la solicitud no es un JSON válido.', codigo: 'JSON_INVALIDO' });
  }
  // Errores de MongoDB
  if (err.code === 11000) {
    return res.status(409).json({ error: 'Ya existe un registro con ese valor único.', codigo: 'DUPLICADO' });
  }
  if (err.code === 121) {
    return res.status(400).json({ error: 'El documento no cumple el esquema de validación de la colección.', codigo: 'VALIDACION_ESQUEMA' });
  }

  console.error(`[error] ${req.method} ${req.originalUrl}:`, err);
  return res.status(500).json({ error: 'Error interno del servidor.', codigo: 'ERROR_INTERNO' });
}

module.exports = { HttpError, badRequest, unauthorized, forbidden, notFound, conflict, asyncHandler, rutaNoEncontrada, manejadorErrores };
