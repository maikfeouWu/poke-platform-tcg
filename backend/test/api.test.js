// test/api.test.js — Pruebas de integración de la API (node:test, sin dependencias extra).
//
//   cd backend && npm test
//
// Necesitan un MongoDB accesible (MONGODB_URI, por defecto mongodb://127.0.0.1:27017).
// Por seguridad usan SIEMPRE una base distinta a la real ("moka_tcg_test", o la que
// indiques en MONGODB_DB_TEST) y la VACÍAN antes de empezar: no tocan tus datos.

process.env.MONGODB_DB = process.env.MONGODB_DB_TEST || 'moka_tcg_test';
process.env.AUTO_SEED = 'false';
process.env.ADMIN_EMAIL = 'admin@gmail.com'; // las pruebas usan siempre las cuentas de ejemplo,
process.env.ADMIN_PASSWORD = '1234'; // aunque el .env tenga otras
process.env.AUTH_RATE_LIMIT_MAX = process.env.AUTH_RATE_LIMIT_MAX || '1000';
process.env.BCRYPT_ROUNDS = process.env.BCRYPT_ROUNDS || '4'; // hashes rápidos solo en tests

const test = require('node:test');
const assert = require('node:assert/strict');
const { Collection } = require('mongodb');
const { conectar, cerrar, col } = require('../db');
const { sembrar } = require('../seed/sembrar');
const { crearApp } = require('../app');

let server;
let base;
let admin;
let cliente;

async function api(metodo, ruta, { token, body } = {}) {
  const res = await fetch(`${base}${ruta}`, {
    method: metodo,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const texto = await res.text();
  return { status: res.status, json: texto ? JSON.parse(texto) : null, headers: res.headers };
}

async function login(email, password) {
  const r = await api('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(r.status, 200, `login de ${email} falló: ${JSON.stringify(r.json)}`);
  return r.json.token;
}

test.before(async () => {
  await conectar();
  await sembrar({ reset: true });
  server = crearApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login('admin@gmail.com', '1234');
  cliente = await login('valentina.rojas@mail.com', 'Cliente123!');
});

test.after(async () => {
  if (server) server.close();
  await cerrar();
});

test('el seed crea 17 productos y las órdenes embeben sus ítems', async () => {
  assert.equal(await col('productos').countDocuments(), 17);
  const orden = await col('ordenes').findOne({ _id: 1 });
  assert.equal(orden.items.length, 5);
  assert.equal(orden.total, orden.subtotal + orden.costo_envio);
});

test('catálogo: filtro obligatorio, combinación de filtros e inyección NoSQL', async () => {
  assert.equal((await api('GET', '/api/productos')).status, 400);
  const r = await api('GET', '/api/productos?tipo_producto=single&rareza=Alt%20Art&idioma=JP');
  assert.equal(r.status, 200);
  assert.ok(r.json.length > 0 && r.json.every((p) => p.rareza === 'Alt Art' && p.idioma === 'JP'));
  assert.equal((await api('GET', '/api/productos?tipo_producto=single&rareza[$ne]=x')).status, 400);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: { $ne: null }, password: { $ne: null } } })).status, 400);
});

test('roles: sin token 401, cliente 403, administrador 200', async () => {
  assert.equal((await api('GET', '/api/usuarios')).status, 401);
  assert.equal((await api('GET', '/api/usuarios', { token: cliente })).status, 403);
  assert.equal((await api('GET', '/api/usuarios', { token: admin })).status, 200);
});

test('registro: el rol enviado se ignora y la clave se guarda hasheada', async () => {
  const r = await api('POST', '/api/auth/registro', { body: { nombre: 'Test Uno', email: 'test.uno@prueba.cl', password: 'ClaveSegura123', rol: 'administrador' } });
  assert.equal(r.status, 201);
  assert.equal(r.json.usuario.rol, 'cliente');
  const doc = await col('usuarios').findOne({ email: 'test.uno@prueba.cl' });
  assert.match(doc.password_hash, /^\$2[aby]\$/);
  assert.notEqual(doc.password_hash, 'ClaveSegura123');
});

test('checkout: descuenta stock, calcula el total en el servidor y guarda precio congelado', async () => {
  const antes = (await col('productos').findOne({ _id: 4 })).cantidad_disponible;
  const r = await api('POST', '/api/ordenes', { token: cliente, body: { metodo_envio: 'estandar', items: [{ id_producto: 4, cantidad: 2 }] } });
  assert.equal(r.status, 201);
  assert.equal(r.json.total, 2 * 29400 + 4990);
  assert.equal((await col('productos').findOne({ _id: 4 })).cantidad_disponible, antes - 2);
  // si el precio cambia después, la orden conserva el precio histórico
  await col('productos').updateOne({ _id: 4 }, { $set: { precio_actual: 99999 } });
  const orden = await api('GET', `/api/ordenes/${r.json.id_orden}`, { token: cliente });
  assert.equal(orden.json.items[0].precio_historico, 29400);
});

test('checkout: si otra compra se lleva el stock a mitad de camino, se devuelve lo ya descontado', async () => {
  // Producto 9 (Pidgey, 40 uds) y producto 7 (Rayquaza, 1 ud)
  const stock9 = (await col('productos').findOne({ _id: 9 })).cantidad_disponible;
  const original = Collection.prototype.updateOne;
  Collection.prototype.updateOne = async function patched(filtro, update, ...resto) {
    // Justo antes de descontar el producto 7, "otro comprador" se lo lleva
    if (this.collectionName === 'productos' && filtro._id === 7 && filtro.cantidad_disponible) {
      Collection.prototype.updateOne = original;
      await this.updateOne({ _id: 7 }, { $set: { cantidad_disponible: 0 } });
    }
    return original.call(this, filtro, update, ...resto);
  };
  let r;
  try {
    r = await api('POST', '/api/ordenes', { token: cliente, body: { metodo_envio: 'retiro', items: [{ id_producto: 9, cantidad: 3 }, { id_producto: 7, cantidad: 1 }] } });
  } finally {
    Collection.prototype.updateOne = original;
  }
  assert.equal(r.status, 409);
  assert.equal((await col('productos').findOne({ _id: 9 })).cantidad_disponible, stock9, 'el stock del producto 9 debía devolverse');
});

test('checkout: si falla la creación de la orden, se devuelve todo el stock', async () => {
  const stock9 = (await col('productos').findOne({ _id: 9 })).cantidad_disponible;
  const original = Collection.prototype.insertOne;
  Collection.prototype.insertOne = async function patched(doc, ...resto) {
    if (this.collectionName === 'ordenes') throw new Error('fallo simulado de la base de datos');
    return original.call(this, doc, ...resto);
  };
  let r;
  try {
    r = await api('POST', '/api/ordenes', { token: cliente, body: { metodo_envio: 'retiro', items: [{ id_producto: 9, cantidad: 5 }] } });
  } finally {
    Collection.prototype.insertOne = original;
  }
  assert.equal(r.status, 500);
  assert.equal((await col('productos').findOne({ _id: 9 })).cantidad_disponible, stock9);
});

test('integridad referencial aplicada en la app (producto/usuario con ventas)', async () => {
  const p = await api('DELETE', '/api/productos/1', { token: admin });
  assert.equal(p.status, 409);
  assert.equal(p.json.pedidos[0].id_orden, 1);
  assert.equal((await api('DELETE', '/api/usuarios/1', { token: admin })).status, 409);
});

test('un cliente no puede ver pedidos ajenos', async () => {
  const otro = await api('POST', '/api/auth/registro', { body: { nombre: 'Test Dos', email: 'test.dos@prueba.cl', password: 'ClaveSegura123' } });
  assert.equal((await api('GET', '/api/ordenes/1', { token: otro.json.token })).status, 403);
  assert.equal((await api('GET', '/api/ordenes/1', { token: cliente })).status, 200);
});
