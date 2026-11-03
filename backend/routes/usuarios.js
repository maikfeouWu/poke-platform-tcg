// routes/usuarios.js — Mantenedor de Usuarios (solo administrador).
//   GET    /api/usuarios        lista
//   GET    /api/usuarios/:id    detalle
//   POST   /api/usuarios        crear (el admin puede definir el rol)
//   PUT    /api/usuarios/:id    modificar nombre / dirección / rol / contraseña
//   DELETE /api/usuarios/:id    eliminar (409 si tiene órdenes)
//
// Los clientes normales se registran por POST /api/auth/registro (rol fijo "cliente").

const express = require('express');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { col, siguienteId } = require('../db');
const { ENUMS } = require('../schema');
const { requireAuth, requireRol } = require('../middleware/auth');
const { asyncHandler, notFound, badRequest, conflict } = require('../middleware/errores');
const { nuevoValidador, idDeParametro, esVacio } = require('../utils/validar');
const { usuarioDTO } = require('../utils/modelos');

const router = express.Router();
router.use(requireAuth, requireRol('administrador'));

const cuerpo = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

router.get('/', asyncHandler(async (req, res) => {
  const docs = await col('usuarios').find({}).sort({ creado_en: -1, _id: -1 }).toArray();
  res.json(docs.map(usuarioDTO));
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const doc = await col('usuarios').findOne({ _id: idDeParametro(req.params.id) });
  if (!doc) throw notFound('Usuario no encontrado.');
  res.json(usuarioDTO(doc));
}));

router.post('/', asyncHandler(async (req, res) => {
  const b = cuerpo(req);
  const v = nuevoValidador();
  const nombre = v.str('nombre', b.nombre, { min: 2, max: 120 });
  const email = v.email('email', b.email);
  const password = v.password('password', b.password);
  const direccion = v.str('direccion_envio', b.direccion_envio, { max: 220, opcional: true });
  const rol = v.enum('rol', b.rol, ENUMS.rol, { opcional: true, defecto: 'cliente' });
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
    rol,
    creado_en: new Date(),
  };
  await col('usuarios').insertOne(usuario);
  res.status(201).json({ id_usuario: usuario._id });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  const b = cuerpo(req);
  const v = nuevoValidador();
  const set = {};
  const unset = {};

  if (!esVacio(b.nombre)) set.nombre = v.str('nombre', b.nombre, { min: 2, max: 120 });
  if (Object.prototype.hasOwnProperty.call(b, 'direccion_envio')) {
    const dir = v.str('direccion_envio', b.direccion_envio, { max: 220, opcional: true });
    if (dir === undefined) unset.direccion_envio = ''; else set.direccion_envio = dir;
  }
  if (!esVacio(b.rol)) set.rol = v.enum('rol', b.rol, ENUMS.rol);
  if (!esVacio(b.password)) {
    const clave = v.password('password', b.password);
    if (clave !== undefined) set.password_hash = await bcrypt.hash(clave, config.bcryptRounds);
  }
  v.ok();

  // Evita que el administrador se quite a sí mismo el rol y deje el sistema sin admins.
  if (id === req.user._id && set.rol && set.rol !== 'administrador') {
    throw badRequest('No puedes quitarte tu propio rol de administrador.');
  }

  const update = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  if (!Object.keys(update).length) {
    if (!(await col('usuarios').findOne({ _id: id }, { projection: { _id: 1 } }))) throw notFound('Usuario no encontrado.');
    return res.json({ ok: true });
  }
  const r = await col('usuarios').updateOne({ _id: id }, update);
  if (r.matchedCount === 0) throw notFound('Usuario no encontrado.');
  return res.json({ ok: true });
}));

// Sin claves foráneas en MongoDB: la regla "no borrar usuarios con compras"
// (ON DELETE RESTRICT en la Etapa 1) se comprueba aquí.
router.delete('/:id', asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  if (id === req.user._id) throw conflict('No puedes eliminar tu propia cuenta.', 'AUTOELIMINACION');
  const compras = await col('ordenes').countDocuments({ 'cliente.id_usuario': id });
  if (compras > 0) {
    throw conflict('No es posible eliminar: el usuario tiene órdenes de compra asociadas.', 'USUARIO_CON_ORDENES');
  }
  const r = await col('usuarios').deleteOne({ _id: id });
  if (r.deletedCount === 0) throw notFound('Usuario no encontrado.');
  res.json({ ok: true });
}));

module.exports = router;
