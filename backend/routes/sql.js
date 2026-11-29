// routes/sql.js — Espejo RELACIONAL (SQL) de la API: el CRUD de productos sobre el modelo de la Etapa 1.
//
//   GET    /api/sql/productos?tipo_producto=accesorio   Listar (público)
//   GET    /api/sql/productos/:id                       Ver uno (público)
//   POST   /api/sql/productos                           [admin] INSERT en PRODUCTO + ACCESORIO
//   PUT    /api/sql/productos/:id                       [admin] UPDATE de precio y/o stock
//   DELETE /api/sql/productos/:id                       [admin] DELETE (409 si el producto tiene ventas)
//   POST   /api/sql/reiniciar                           [admin] vuelve a cargar el esquema y los datos de ejemplo
//
// Qué es: una base SQLite EN MEMORIA creada con los mismos scripts de database/relacional/
// (esquema de 8 tablas + datos de ejemplo) y consultada con SQL real. Existe para demostrar que el
// modelo relacional de la Etapa 1 responde detrás de la misma API. NO reemplaza a MongoDB: el
// catálogo, las cuentas y los pedidos de la tienda siguen en MongoDB, y esta base se reinicia al
// reiniciar el servidor. Requiere Node 22.13 o superior (módulo node:sqlite); con una versión menor
// responde 503 SQL_NO_DISPONIBLE y el resto de la API no se ve afectada.

const fs = require('fs');
const path = require('path');
const express = require('express');
const { requireAuth, requireRol } = require('../middleware/auth');
const { asyncHandler, notFound, conflict, HttpError } = require('../middleware/errores');
const { nuevoValidador, idDeParametro, queryString } = require('../utils/validar');

const router = express.Router();
const soloAdmin = [requireAuth, requireRol('administrador')];
const MOTOR = 'SQLite en memoria (modelo relacional de la Etapa 1)';
const DIR_SQL = path.join(__dirname, '..', '..', 'database', 'relacional');
const TIPOS = ['single', 'sellado', 'accesorio'];

const cuerpo = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

let db = null;

function abrir() {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = require('node:sqlite'));
  } catch {
    throw new HttpError(503, 'La base SQL necesita Node 22.13 o superior en el servidor.', 'SQL_NO_DISPONIBLE');
  }
  const nueva = new DatabaseSync(':memory:');
  nueva.exec(fs.readFileSync(path.join(DIR_SQL, '01_schema.sql'), 'utf8'));
  nueva.exec(fs.readFileSync(path.join(DIR_SQL, '02_seed.sql'), 'utf8'));
  nueva.exec('PRAGMA foreign_keys = ON;');
  return nueva;
}

function bd() {
  if (!db) db = abrir();
  return db;
}

const COLUMNAS = 'id_producto, nombre, precio_actual, cantidad_disponible, tipo_producto, imagen_url, descripcion';

// ---------------------------------------------------------------------------
router.get('/productos', asyncHandler(async (req, res) => {
  const tipo = queryString(req.query, "tipo_producto");
  if (tipo !== undefined && !TIPOS.includes(tipo)) {
    throw new HttpError(400, `tipo_producto debe ser uno de: ${TIPOS.join(', ')}.`, 'DATOS_INVALIDOS');
  }
  const filas = tipo
    ? bd().prepare(`SELECT ${COLUMNAS} FROM PRODUCTO WHERE tipo_producto = ? ORDER BY id_producto`).all(tipo)
    : bd().prepare(`SELECT ${COLUMNAS} FROM PRODUCTO ORDER BY id_producto`).all();
  res.json({ motor: MOTOR, total: filas.length, productos: filas });
}));

router.get('/productos/:id', asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  const fila = bd().prepare(`SELECT ${COLUMNAS} FROM PRODUCTO WHERE id_producto = ?`).get(id);
  if (!fila) throw notFound('Producto no encontrado en la base SQL.');
  res.json({ motor: MOTOR, producto: fila });
}));

router.post('/productos', ...soloAdmin, asyncHandler(async (req, res) => {
  const b = cuerpo(req);
  const v = nuevoValidador();
  const datos = {
    nombre: v.str('nombre', b.nombre, { max: 160 }),
    precio_actual: v.num('precio_actual', b.precio_actual, { min: 1, max: 100000000 }),
    cantidad_disponible: v.int('cantidad_disponible', b.cantidad_disponible, { min: 0, max: 100000, opcional: true, defecto: 0 }),
    tipo_producto: v.enum('tipo_producto', b.tipo_producto, ['accesorio']),
    imagen_url: v.urlImagen('imagen_url', b.imagen_url),
    descripcion: v.str('descripcion', b.descripcion, { max: 2000, opcional: true }),
    tipo_accesorio: v.str('tipo_accesorio', b.tipo_accesorio, { max: 40, opcional: true }) || 'General',
    marca: v.str('marca', b.marca, { max: 60, opcional: true }),
  };
  v.ok();

  const conexion = bd();
  const r = conexion.prepare(
    `INSERT INTO PRODUCTO (nombre, precio_actual, cantidad_disponible, tipo_producto, imagen_url, descripcion)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(datos.nombre, datos.precio_actual, datos.cantidad_disponible, datos.tipo_producto, datos.imagen_url ?? null, datos.descripcion ?? null);
  const id = Number(r.lastInsertRowid);
  conexion.prepare('INSERT INTO ACCESORIO (id_producto, tipo, marca) VALUES (?, ?, ?)').run(id, datos.tipo_accesorio, datos.marca ?? null);

  res.status(201).json({ motor: MOTOR, id_producto: id });
}));

router.put('/productos/:id', ...soloAdmin, asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  const b = cuerpo(req);
  const v = nuevoValidador();
  const precio = v.num('precio_actual', b.precio_actual, { min: 1, max: 100000000, opcional: true });
  const stock = v.int('cantidad_disponible', b.cantidad_disponible, { min: 0, max: 100000, opcional: true });
  v.ok();
  if (precio === undefined && stock === undefined) {
    throw new HttpError(400, 'Indica precio_actual y/o cantidad_disponible.', 'DATOS_INVALIDOS');
  }

  const r = bd().prepare(
    'UPDATE PRODUCTO SET precio_actual = COALESCE(?, precio_actual), cantidad_disponible = COALESCE(?, cantidad_disponible) WHERE id_producto = ?'
  ).run(precio ?? null, stock ?? null, id);
  if (r.changes === 0) throw notFound('Producto no encontrado en la base SQL.');

  res.json({ ok: true, motor: MOTOR, filas_modificadas: Number(r.changes) });
}));

router.delete('/productos/:id', ...soloAdmin, asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  const conexion = bd();
  try {
    const r = conexion.prepare('DELETE FROM PRODUCTO WHERE id_producto = ?').run(id);
    if (r.changes === 0) throw notFound('Producto no encontrado en la base SQL.');
    return res.json({ ok: true, motor: MOTOR, filas_eliminadas: Number(r.changes) });
  } catch (err) {
    if (/FOREIGN KEY/i.test(err.message || '')) {
      const pedidos = conexion.prepare('SELECT DISTINCT id_orden FROM DETALLE_ORDEN WHERE id_producto = ?').all(id).map((f) => f.id_orden);
      throw conflict(
        'No se puede eliminar: el producto tiene ventas registradas (ON DELETE RESTRICT en DETALLE_ORDEN).',
        'PRODUCTO_CON_VENTAS',
        { pedidos, motor: MOTOR }
      );
    }
    throw err;
  }
}));

router.post('/reiniciar', ...soloAdmin, asyncHandler(async (req, res) => {
  db = abrir();
  res.json({ ok: true, motor: MOTOR, mensaje: 'Base SQL recargada con el esquema y los datos de ejemplo.' });
}));

module.exports = router;
