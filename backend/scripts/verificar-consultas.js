// scripts/verificar-consultas.js — Comprueba que las 13 consultas MongoDB (Etapa 2)
// dan el MISMO resultado que sus consultas SQL originales (Etapa 1).
//
//   cd backend && npm run verify:nosql
//
// Cómo funciona: arma una base SQLite en memoria con el esquema y los datos de
// database/relacional/ y carga en MongoDB los mismos datos como documentos. Luego
// ejecuta cada consulta SQL (el texto exacto de 03_consultas_crud.sql) y su versión
// MongoDB (consultas/nosql.js) y compara filas, cantidades de filas modificadas y
// estado final de los datos.
//
// Requisitos: Node >= 22.5 (módulo node:sqlite) y un MongoDB accesible (MONGODB_URI).
// Usa una base de pruebas ("moka_tcg_verificacion" o la de MONGODB_DB_TEST) que VACÍA
// antes de cada comprobación: nunca toca tus datos reales.

process.env.MONGODB_DB = process.env.MONGODB_DB_TEST || 'moka_tcg_verificacion';
process.env.AUTO_SEED = 'false';
process.env.BCRYPT_ROUNDS = process.env.BCRYPT_ROUNDS || '4';

const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');

let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  console.error('Este script necesita Node 22.5 o superior (usa el módulo node:sqlite para ejecutar el SQL original).');
  process.exit(2);
}

const { conectar, cerrar, getDb, col } = require('../db');
const { sembrar } = require('../seed/sembrar');
const { consultas, ejecutar } = require('../consultas/nosql');
const { leerConsultasSQL } = require('../consultas/sql');

const RELACIONAL = path.join(__dirname, '..', '..', 'database', 'relacional');
const sqlPorN = leerConsultasSQL();
const consulta = (n) => consultas.find((c) => c.n === n);

// --- Utilidades -----------------------------------------------------------------
let sqlite;

async function reiniciar() {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(path.join(RELACIONAL, '01_schema.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.join(RELACIONAL, '02_seed.sql'), 'utf8'));
  await sembrar({ reset: true });
}

const sqlTodas = (n, params = {}) => sqlite.prepare(sqlPorN.get(n)).all(params).map((f) => ({ ...f }));
const sqlCorrer = (n, params = {}) => sqlite.prepare(sqlPorN.get(n)).run(params);
const sqlFila = (texto, ...params) => ({ ...sqlite.prepare(texto).get(...params) });
const mongo = (n, params = {}, indice = 0) => ejecutar(getDb(), consulta(n).operaciones(params)[indice], params);

const aTexto = (d) => (d instanceof Date ? d.toISOString().slice(0, 19).replace('T', ' ') : d);
const ordenarPor = (filas, ...claves) => [...filas].sort((a, b) => {
  for (const k of claves) {
    if (a[k] < b[k]) return -1;
    if (a[k] > b[k]) return 1;
  }
  return 0;
});
const orden = (valores, dir) => valores.every((v, i) => i === 0 || (dir === 'asc' ? valores[i - 1] <= v : valores[i - 1] >= v));

// Inserta la MISMA orden en SQLite y en MongoDB (preparación de datos, no es lo que se verifica)
async function agregarOrdenEnAmbos({ id_usuario, fecha, lineas, metodo_envio = 'estandar' }) {
  const usuario = await col('usuarios').findOne({ _id: id_usuario });
  const items = [];
  for (const l of lineas) {
    const p = await col('productos').findOne({ _id: l.id_producto });
    items.push({ id_producto: p._id, nombre: p.nombre, tipo_producto: p.tipo_producto, cantidad: l.cantidad, precio_historico: p.precio_actual });
  }
  const subtotal = items.reduce((s, i) => s + i.cantidad * i.precio_historico, 0);
  const costo = metodo_envio === 'retiro' ? 0 : 4990;
  const { lastInsertRowid } = sqlite.prepare('INSERT INTO ORDEN_COMPRA (id_usuario, fecha, total, estado, metodo_envio) VALUES (?, ?, ?, ?, ?)')
    .run(id_usuario, fecha, subtotal + costo, 'pagado', metodo_envio);
  const id = Number(lastInsertRowid);
  for (const i of items) {
    sqlite.prepare('INSERT INTO DETALLE_ORDEN (id_orden, id_producto, cantidad, precio_historico) VALUES (?, ?, ?, ?)').run(id, i.id_producto, i.cantidad, i.precio_historico);
  }
  await col('ordenes').insertOne({
    _id: id,
    cliente: { id_usuario, nombre: usuario.nombre, email: usuario.email },
    fecha: new Date(`${fecha.replace(' ', 'T')}Z`),
    estado: 'pagado',
    metodo_envio,
    items,
    subtotal,
    costo_envio: costo,
    total: subtotal + costo,
  });
  return id;
}

// --- Comprobaciones, una por consulta -------------------------------------------------
const comprobaciones = {
  async 1() {
    sqlite.exec(sqlPorN.get(1));
    const filasSql = sqlFila('SELECT COUNT(*) AS c FROM PRODUCTO WHERE descuento_coleccionista = 0').c;
    const r = await mongo(1);
    assert.equal(r.modifiedCount, filasSql, 'cantidad de productos actualizados');
    assert.equal(await col('productos').countDocuments({ descuento_coleccionista: 0 }), filasSql);
    assert.equal((await mongo(1)).modifiedCount, 0, 'repetirla no debe modificar nada (idempotente)');
    return `${filasSql} productos quedan con descuento_coleccionista = 0 en ambos`;
  },

  async 2() {
    // La columna ya existe en el esquema final: se prueba sobre una copia "antigua" sin ella
    sqlite.exec("CREATE TABLE ORDEN_COMPRA_V1 (id_orden INTEGER PRIMARY KEY, estado TEXT); INSERT INTO ORDEN_COMPRA_V1 VALUES (1, 'pagado'), (2, 'pendiente');");
    sqlite.exec(sqlPorN.get(2).replace('ORDEN_COMPRA', 'ORDEN_COMPRA_V1'));
    const filasSql = sqlFila("SELECT COUNT(*) AS c FROM ORDEN_COMPRA_V1 WHERE metodo_envio = 'estandar'").c;
    await getDb().collection('ordenes_v1').insertMany([{ _id: 1, estado: 'pagado' }, { _id: 2, estado: 'pendiente' }]);
    const op = { ...consulta(2).operaciones()[0], coleccion: 'ordenes_v1' };
    const r = await ejecutar(getDb(), op);
    assert.equal(r.modifiedCount, filasSql);
    assert.equal(await getDb().collection('ordenes_v1').countDocuments({ metodo_envio: 'estandar' }), filasSql);
    assert.equal((await ejecutar(getDb(), op)).modifiedCount, 0, 'repetirla no debe modificar nada');
    await getDb().collection('ordenes_v1').drop();
    return `${filasSql} órdenes antiguas reciben metodo_envio = 'estandar' en ambos`;
  },

  async 3() {
    const casos = [
      {},
      { rareza: 'EX' },
      { idioma: 'JP', rareza: 'Alt Art' },
      { id_expansion: 2, rareza: 'EX', idioma: 'EN', precio_max: 90000 },
      { condicion: 'NM', acabado: 'Foil', precio_min: 10000 },
      { id_expansion: 3, precio_min: 12900, precio_max: 12900 }, // los extremos del BETWEEN son inclusivos
      { rareza: 'Inexistente' },
    ];
    const sinFiltros = { id_expansion: null, rareza: null, idioma: null, condicion: null, acabado: null, precio_min: null, precio_max: null };
    let total = 0;
    for (const caso of casos) {
      const filasSql = sqlTodas(3, { ...sinFiltros, ...caso });
      const filasMongo = (await mongo(3, caso)).map((d) => ({
        id_producto: d._id, nombre: d.nombre, precio_actual: d.precio_actual, cantidad_disponible: d.cantidad_disponible,
        condicion: d.condicion, rareza: d.rareza, acabado: d.acabado, idioma: d.idioma, nombre_set: d.expansion.nombre_set,
      }));
      assert.ok(orden(filasSql.map((f) => f.precio_actual), 'asc') && orden(filasMongo.map((f) => f.precio_actual), 'asc'), `orden por precio ascendente ${JSON.stringify(caso)}`);
      assert.deepEqual(ordenarPor(filasMongo, 'precio_actual', 'id_producto'), ordenarPor(filasSql, 'precio_actual', 'id_producto'), `filtros ${JSON.stringify(caso)}`);
      total += filasSql.length;
    }
    return `${casos.length} combinaciones de filtros, ${total} filas idénticas`;
  },

  async 4() {
    // Se agregan dos órdenes más del usuario 1 con fechas distintas para probar el ORDER BY fecha DESC
    await agregarOrdenEnAmbos({ id_usuario: 1, fecha: '2025-01-10 09:00:00', lineas: [{ id_producto: 9, cantidad: 4 }, { id_producto: 17, cantidad: 1 }] });
    await agregarOrdenEnAmbos({ id_usuario: 1, fecha: '2025-09-20 18:45:00', lineas: [{ id_producto: 4, cantidad: 2 }] });
    let total = 0;
    for (const id_usuario of [1, 2]) {
      const filasSql = sqlTodas(4, { id_usuario }).map((f) => ({ ...f, fecha: aTexto(f.fecha) }));
      const filasMongo = (await mongo(4, { id_usuario })).map((f) => ({ ...f, fecha: aTexto(f.fecha) }));
      assert.ok(orden(filasSql.map((f) => f.fecha), 'desc') && orden(filasMongo.map((f) => f.fecha), 'desc'), 'orden por fecha descendente');
      assert.deepEqual(ordenarPor(filasMongo, 'fecha', 'id_orden', 'producto'), ordenarPor(filasSql, 'fecha', 'id_orden', 'producto'), `usuario ${id_usuario}`);
      total += filasSql.length;
    }
    return `historial de 2 usuarios (3 órdenes, ${total} filas idénticas); un usuario sin órdenes da 0 filas en ambos`;
  },

  async 5() {
    const filasSql = sqlTodas(5);
    const filasMongo = await mongo(5);
    assert.ok(orden(filasSql.map((f) => f.cantidad_disponible), 'asc') && orden(filasMongo.map((f) => f.cantidad_disponible), 'asc'), 'orden por stock ascendente');
    assert.deepEqual(ordenarPor(filasMongo, 'cantidad_disponible', 'nombre'), ordenarPor(filasSql, 'cantidad_disponible', 'nombre'));
    return `${filasSql.length} productos con stock crítico (<= 3) idénticos`;
  },

  async 6() {
    const resumen = [];
    // Incluye el borde: pedir exactamente el stock que queda (>=) y volver a pedir con stock 0
    const casos = [{ id_producto: 9, cantidad: 3 }, { id_producto: 7, cantidad: 5 }, { id_producto: 7, cantidad: 1 }, { id_producto: 7, cantidad: 1 }];
    for (const params of casos) {
      const cambiosSql = sqlCorrer(6, params).changes;
      const r = await mongo(6, params);
      assert.equal(r.modifiedCount, Number(cambiosSql), `filas modificadas ${JSON.stringify(params)}`);
      const stockSql = sqlFila('SELECT cantidad_disponible AS s FROM PRODUCTO WHERE id_producto = ?', params.id_producto).s;
      assert.equal((await col('productos').findOne({ _id: params.id_producto })).cantidad_disponible, stockSql, 'stock final');
      resumen.push(`producto ${params.id_producto} x${params.cantidad}: ${cambiosSql ? 'descuenta' : 'rechaza por falta de stock'}`);
    }
    return resumen.join('; ');
  },

  async 7() {
    const resumen = [];
    for (const params of [{ id_orden: 1, nuevo_estado: 'enviado' }, { id_orden: 999, nuevo_estado: 'enviado' }]) {
      const cambiosSql = sqlCorrer(7, params).changes;
      const r = await mongo(7, params);
      assert.equal(r.matchedCount, Number(cambiosSql));
      resumen.push(`orden ${params.id_orden}: ${cambiosSql} fila(s)`);
    }
    assert.equal(sqlFila('SELECT estado FROM ORDEN_COMPRA WHERE id_orden = 1').estado, (await col('ordenes').findOne({ _id: 1 })).estado);
    return resumen.join('; ');
  },

  async 8() {
    const p = consulta(8).ejemplo;
    const { lastInsertRowid } = sqlCorrer(8, { id_usuario: p.id_usuario, total: p.total, metodo_envio: p.metodo_envio });
    const id = Number(lastInsertRowid);
    sqlCorrer(9, { id_orden: id, id_producto: 4, cantidad: 2, precio_historico: 29400 }); // la línea que en MongoDB viaja embebida
    await mongo(8, { ...p, id_orden: id });

    const lineasSql = sqlTodas(4, { id_usuario: p.id_usuario }).filter((f) => f.id_orden === id);
    const cabeceraSql = sqlFila('SELECT id_usuario, total, estado, metodo_envio FROM ORDEN_COMPRA WHERE id_orden = ?', id);
    const doc = await col('ordenes').findOne({ _id: id });
    assert.deepEqual({ id_usuario: doc.cliente.id_usuario, total: doc.total, estado: doc.estado, metodo_envio: doc.metodo_envio }, cabeceraSql);
    assert.deepEqual(
      doc.items.map((i) => ({ producto: i.nombre, cantidad: i.cantidad, precio_historico: i.precio_historico })),
      lineasSql.map((l) => ({ producto: l.producto, cantidad: l.cantidad, precio_historico: l.precio_historico })),
    );
    assert.equal(doc.total, doc.subtotal + doc.costo_envio);
    return 'una orden con su línea: 2 INSERT en 2 tablas (SQL) = 1 insertOne con items embebidos (MongoDB), mismo contenido';
  },

  async 9() {
    const base = consulta(8).ejemplo;
    const { lastInsertRowid } = sqlCorrer(8, { id_usuario: base.id_usuario, total: base.total, metodo_envio: base.metodo_envio });
    const id = Number(lastInsertRowid);
    sqlCorrer(9, { id_orden: id, id_producto: 4, cantidad: 2, precio_historico: 29400 });
    await mongo(8, { ...base, id_orden: id });

    const p = { ...consulta(9).ejemplo, id_orden: id };
    sqlCorrer(9, { id_orden: id, id_producto: p.id_producto, cantidad: p.cantidad, precio_historico: p.precio_historico });
    const r = await mongo(9, p);
    assert.equal(r.modifiedCount, 1);

    const lineasSql = sqlTodas(4, { id_usuario: base.id_usuario }).filter((f) => f.id_orden === id)
      .map((l) => ({ producto: l.producto, cantidad: l.cantidad, precio_historico: l.precio_historico }));
    const doc = await col('ordenes').findOne({ _id: id });
    assert.deepEqual(
      ordenarPor(doc.items.map((i) => ({ producto: i.nombre, cantidad: i.cantidad, precio_historico: i.precio_historico })), 'producto'),
      ordenarPor(lineasSql, 'producto'),
    );
    const sumaLineas = doc.items.reduce((s, i) => s + i.cantidad * i.precio_historico, 0);
    assert.equal(doc.subtotal, sumaLineas, 'subtotal = suma de las líneas');
    assert.equal(doc.total, sumaLineas + doc.costo_envio, 'total = subtotal + envío');
    return `la orden queda con ${doc.items.length} líneas y total ${doc.total} (subtotal ${doc.subtotal} + envío ${doc.costo_envio}) en el mismo documento`;
  },

  async 10() {
    const p = consulta(10).ejemplo;
    const { lastInsertRowid } = sqlCorrer(10, {
      nombre: p.nombre, precio_actual: p.precio_actual, cantidad_disponible: p.cantidad_disponible, tipo_producto: p.tipo_producto,
      imagen_url: p.imagen_url, descripcion: p.descripcion, precio_sugerido: p.precio_sugerido,
    });
    assert.equal(Number(lastInsertRowid), p.id_producto, 'el id que asigna SQL debe coincidir con el contador de MongoDB');
    await mongo(10, p);
    const columnas = 'nombre, precio_actual, cantidad_disponible, tipo_producto, imagen_url, descripcion, precio_sugerido';
    const filaSql = sqlFila(`SELECT ${columnas} FROM PRODUCTO WHERE id_producto = ?`, p.id_producto);
    const doc = await col('productos').findOne({ _id: p.id_producto });
    assert.deepEqual(Object.fromEntries(Object.keys(filaSql).map((k) => [k, doc[k]])), filaSql);
    assert.equal(doc.tipo_accesorio, p.tipo_accesorio);
    return 'mismo producto en PRODUCTO (SQL) y en un documento polimórfico con su subtipo (MongoDB)';
  },

  async 11() {
    // Usuario 1: tiene órdenes -> RESTRICT en SQL, conteo > 0 en MongoDB
    let bloqueadoSql = false;
    try { sqlCorrer(11, { id_usuario: 1 }); } catch { bloqueadoSql = true; }
    assert.ok(bloqueadoSql, 'SQL debe rechazar el borrado (FOREIGN KEY ... RESTRICT)');
    assert.ok((await mongo(11, { id_usuario: 1 }, 0)) > 0, 'MongoDB: el conteo de órdenes debe ser > 0');
    assert.equal(sqlFila('SELECT COUNT(*) AS c FROM USUARIO WHERE id_usuario = 1').c, 1);
    // Usuario 2: sin órdenes -> se elimina en ambos
    assert.equal(await mongo(11, { id_usuario: 2 }, 0), 0);
    assert.equal(sqlCorrer(11, { id_usuario: 2 }).changes, 1);
    assert.equal((await mongo(11, { id_usuario: 2 }, 1)).deletedCount, 1);
    assert.equal(await col('usuarios').countDocuments({ _id: 2 }), 0);
    return 'usuario con órdenes: protegido en ambos; usuario sin órdenes: eliminado en ambos';
  },

  async 12() {
    assert.equal(sqlCorrer(12, { id_orden: 1 }).changes, 1);
    assert.equal(sqlFila('SELECT COUNT(*) AS c FROM DETALLE_ORDEN WHERE id_orden = 1').c, 0, 'CASCADE debe borrar las líneas');
    assert.equal((await mongo(12, { id_orden: 1 })).deletedCount, 1);
    assert.equal(await col('ordenes').countDocuments({ 'items.id_producto': 1 }), 0, 'las líneas embebidas desaparecen con la orden');
    return 'la orden y sus 5 líneas desaparecen en ambos (CASCADE = documento embebido)';
  },

  async 13() {
    sqlite.exec('CREATE TABLE STAGING_PRECIOS_MERCADO (id INTEGER)');
    await getDb().collection('staging_precios_mercado').insertOne({ _id: 1 });
    sqlite.exec(sqlPorN.get(13));
    assert.equal(sqlFila("SELECT COUNT(*) AS c FROM sqlite_master WHERE name = 'STAGING_PRECIOS_MERCADO'").c, 0);
    assert.equal(await mongo(13), true);
    assert.equal((await getDb().listCollections({ name: 'staging_precios_mercado' }).toArray()).length, 0);
    sqlite.exec(sqlPorN.get(13)); // IF EXISTS: repetirla no falla
    assert.equal(await mongo(13), false, 'drop() de una colección inexistente devuelve false');
    return 'tabla/colección eliminada; repetir la operación no produce error en ninguno';
  },
};

// --- Ejecución ------------------------------------------------------------------------
(async () => {
  await conectar();
  const resultados = [];
  for (const c of consultas) {
    try {
      await reiniciar();
      const detalle = await comprobaciones[c.n]();
      resultados.push({ c, ok: true, detalle });
    } catch (err) {
      resultados.push({ c, ok: false, detalle: err.message.split('\n').slice(0, 6).join(' | ') });
    }
  }
  await cerrar();

  console.log('\nVerificación SQL (Etapa 1) vs MongoDB (Etapa 2) sobre los mismos datos\n');
  for (const { c, ok, detalle } of resultados) {
    console.log(`${ok ? 'OK    ' : 'FALLA '} ${String(c.n).padStart(2)}) ${c.tipo.padEnd(6)} ${c.titulo}`);
    console.log(`          ${ok ? '' : '-> '}${detalle}`);
  }
  const fallas = resultados.filter((r) => !r.ok).length;
  console.log(`\n${resultados.length - fallas} de ${resultados.length} consultas equivalentes.`);
  process.exit(fallas ? 1 : 0);
})().catch((err) => {
  console.error('No se pudo ejecutar la verificación:', err.message);
  process.exit(2);
});
