// routes/auth.js — Registro, inicio de sesión y perfil.
//   POST /api/auth/registro   (público)  crea una cuenta de cliente y devuelve un JWT
//   POST /api/auth/login      (público)  valida email + contraseña y devuelve un JWT
//   GET  /api/auth/me         (token)    devuelve el usuario autenticado
//
// Las contraseñas se guardan con bcrypt (hash + salt). Los mensajes de login son
// genéricos ("Credenciales inválidas") para no revelar si el email existe.

const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { col, siguienteId } = require('../db');
const { firmarToken, requireAuth } = require('../middleware/auth');
const { asyncHandler, unauthorized, conflict } = require('../middleware/errores');
const { nuevoValidador } = require('../utils/validar');
const { usuarioDTO } = require('../utils/modelos');

const router = express.Router();

// Límite estricto contra fuerza bruta y creación masiva de cuentas
// (10 por ventana de 15 min por IP):
//  - login: solo cuentan las credenciales incorrectas (401); un login correcto no consume cupo.
//  - registro: solo cuentan las cuentas creadas con éxito; los errores de validación no.
const limiteAuth = (opciones = {}) => rateLimit({
  windowMs: config.limites.authVentanaMs,
  limit: config.limites.authMaxPorVentana,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.', codigo: 'DEMASIADOS_INTENTOS' },
  ...opciones,
});

// Hash falso para igualar el tiempo de respuesta cuando el email no existe.
let hashFalso = null;
const obtenerHashFalso = () => {
  if (!hashFalso) hashFalso = bcrypt.hashSync('contrasena-inexistente', config.bcryptRounds);
  return hashFalso;
};

router.post('/registro', limiteAuth({ skipFailedRequests: true }), asyncHandler(async (req, res) => {
  const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const v = nuevoValidador();
  const nombre = v.str('nombre', b.nombre, { min: 2, max: 120 });
  const email = v.email('email', b.email);
  const password = v.password('password', b.password);
  const direccion = v.str('direccion_envio', b.direccion_envio, { max: 220, opcional: true });
  v.ok();

  if (await col('usuarios').findOne({ email }, { projection: { _id: 1 } })) {
    throw conflict('Ese email ya está registrado.', 'EMAIL_DUPLICADO');
  }

  const usuario = {
    _id: await siguienteId('usuarios'),
    nombre,
    email,
    password_hash: await bcrypt.hash(password, config.bcryptRounds),
    ...(direccion ? { direccion_envio: direccion } : {}),
    rol: 'cliente', // el rol NUNCA se toma del cuerpo de la solicitud
    creado_en: new Date(),
  };
  // El índice único del email cubre la carrera entre dos registros simultáneos (11000 -> 409).
  await col('usuarios').insertOne(usuario);

  res.status(201).json({ token: firmarToken(usuario), usuario: usuarioDTO(usuario) });
}));

router.post('/login', limiteAuth({ skipSuccessfulRequests: true, requestWasSuccessful: (req, res) => res.statusCode !== 401 }), asyncHandler(async (req, res) => {
  const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const v = nuevoValidador();
  const email = v.email('email', b.email);
  // En login solo se exige un texto: la política de largo aplica al crear la clave.
  const password = v.str('password', b.password, { min: 1, max: 200 });
  v.ok();

  const usuario = await col('usuarios').findOne({ email });
  const coincide = await bcrypt.compare(password, usuario ? usuario.password_hash : obtenerHashFalso());
  if (!usuario || !coincide) throw unauthorized('Credenciales inválidas.', 'CREDENCIALES_INVALIDAS');

  res.json({ token: firmarToken(usuario), usuario: usuarioDTO(usuario) });
}));

router.get('/me', requireAuth, (req, res) => {
  res.json(usuarioDTO(req.user));
});

module.exports = router;
