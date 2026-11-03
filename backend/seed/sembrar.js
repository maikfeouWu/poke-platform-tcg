// seed/sembrar.js — Carga los datos de ejemplo en MongoDB.
//  - sembrarSiVacio(): se llama al arrancar el servidor; solo carga datos si la
//    base está vacía (así un redespliegue nunca pisa los datos reales).
//  - sembrar({ reset }): usado por `npm run seed` / `npm run seed:reset`.
// Los documentos se arman en seed/documentos.js.

const { col, getDb } = require('../db');
const { construirDocumentos } = require('./documentos');

const COLECCIONES_DATOS = ['usuarios', 'expansiones', 'productos', 'ordenes', 'counters'];

async function estaVacia() {
  const [u, p] = await Promise.all([col('usuarios').estimatedDocumentCount(), col('productos').estimatedDocumentCount()]);
  return u === 0 && p === 0;
}

async function fijarContador(nombre, valor) {
  await col('counters').updateOne({ _id: nombre }, { $set: { seq: valor } }, { upsert: true });
}

async function sembrar({ reset = false } = {}) {
  if (reset) {
    for (const nombre of COLECCIONES_DATOS) await getDb().collection(nombre).deleteMany({});
  }

  const { usuarios, expansiones, productos, ordenes, contadores } = await construirDocumentos();

  await col('usuarios').insertMany(usuarios);
  await col('expansiones').insertMany(expansiones);
  await col('productos').insertMany(productos);
  await col('ordenes').insertMany(ordenes);
  for (const [nombre, maximo] of Object.entries(contadores)) await fijarContador(nombre, maximo);

  return { usuarios: usuarios.length, expansiones: expansiones.length, productos: productos.length, ordenes: ordenes.length };
}

async function sembrarSiVacio() {
  if (!(await estaVacia())) {
    console.log('[seed] La base ya contiene datos: no se cargan datos de ejemplo.');
    return null;
  }
  console.log('[seed] Base vacía: cargando datos de ejemplo...');
  const r = await sembrar();
  console.log(`[seed] Listo: ${r.usuarios} usuarios, ${r.expansiones} expansiones, ${r.productos} productos, ${r.ordenes} orden(es).`);
  return r;
}

module.exports = { sembrar, sembrarSiVacio, estaVacia };
