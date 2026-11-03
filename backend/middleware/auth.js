// middleware/auth.js — Autenticación (JWT) y autorización por rol.
//
// El cliente envía:   Authorization: Bearer <token>
// El token se firma con HS256 y contiene { sub: id_usuario, rol }. En cada
// petición protegida se vuelve a leer al usuario desde MongoDB para comprobar
// que la cuenta sigue existiendo y usar su rol ACTUAL (si se le quita el rol de
// administrador, el token viejo deja de servir de inmediato).

const jwt = require('jsonwebtoken');
const config = require('../config');
const { col } = require('../db');
const { unauthorized, forbidden, asyncHandler } = require('./errores');

function firmarToken(usuario) {
  return jwt.sign({ sub: String(usuario._id), rol: usuario.rol }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
  });
}

const requireAuth = asyncHandler(async (req, res, next) => {
  const cabecera = req.headers.authorization || '';
  const [esquema, token] = cabecera.split(' ');
  if (esquema !== 'Bearer' || !token) {
    throw unauthorized('Falta el token de autenticación (cabecera "Authorization: Bearer <token>").');
  }

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') throw unauthorized('Tu sesión expiró. Inicia sesión nuevamente.', 'TOKEN_EXPIRADO');
    throw unauthorized('Token inválido.', 'TOKEN_INVALIDO');
  }

  const id = Number(payload.sub);
  const usuario = Number.isInteger(id) ? await col('usuarios').findOne({ _id: id }) : null;
  if (!usuario) throw unauthorized('La cuenta asociada al token ya no existe.', 'TOKEN_INVALIDO');

  req.user = usuario;
  next();
});

// Uso: router.get('/', requireAuth, requireRol('administrador'), handler)
const requireRol = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.rol)) {
    return next(forbidden('No tienes permisos para realizar esta acción.'));
  }
  return next();
};

module.exports = { firmarToken, requireAuth, requireRol };
