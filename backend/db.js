// db.js — Conexión a MongoDB, creación de colecciones (validación + índices) y
// generador de ids numéricos secuenciales.
//
// Al arrancar el servidor se ejecuta `conectar()`, que es idempotente: crea las
// colecciones con su validador $jsonSchema si no existen, o actualiza el
// validador (collMod) si ya existen, y asegura los índices. Así la base queda
// lista tanto en una instalación local como en MongoDB Atlas.

const { MongoClient } = require('mongodb');
const config = require('./config');
const { COLECCIONES } = require('./schema');

let client = null;
let database = null;

function getDb() {
  if (!database) throw new Error('La base de datos aún no está conectada (llama a conectar() primero).');
  return database;
}

const col = (nombre) => getDb().collection(nombre);

async function asegurarEsquema(db) {
  for (const [nombre, def] of Object.entries(COLECCIONES)) {
    const opciones = {
      validator: { $jsonSchema: def.validador },
      validationLevel: 'strict',
      validationAction: config.validationAction,
    };
    const existe = (await db.listCollections({ name: nombre }, { nameOnly: true }).toArray()).length > 0;
    try {
      if (!existe) await db.createCollection(nombre, opciones);
      else await db.command({ collMod: nombre, ...opciones });
    } catch (err) {
      // Si el servidor no soporta/permite el validador, la API sigue funcionando
      // (las rutas validan igualmente cada campo antes de escribir).
      console.warn(`[db] No se pudo aplicar el validador de "${nombre}": ${err.message}`);
      if (!existe) await db.createCollection(nombre).catch(() => {});
    }
    for (const ix of def.indices) {
      try {
        await db.collection(nombre).createIndex(ix.key, ix.options);
      } catch (err) {
        console.warn(`[db] No se pudo crear el índice ${ix.options.name} en "${nombre}": ${err.message}`);
      }
    }
  }
}

async function conectar() {
  client = new MongoClient(config.mongoUri, {
    serverSelectionTimeoutMS: 8000,
    ignoreUndefined: true,
    appName: 'moka-tcg-backend',
  });
  await client.connect();
  database = client.db(config.dbName);
  await database.command({ ping: 1 });
  await asegurarEsquema(database);
  return database;
}

async function cerrar() {
  if (client) await client.close();
  client = null;
  database = null;
}

async function ping() {
  await getDb().command({ ping: 1 });
}

// Ids numéricos secuenciales (patrón "counters collection"): cada llamada
// incrementa atómicamente el contador y devuelve el nuevo valor. Es el
// equivalente de INTEGER PRIMARY KEY AUTOINCREMENT en SQLite.
async function siguienteId(nombre) {
  const doc = await col('counters').findOneAndUpdate(
    { _id: nombre },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return doc.seq;
}

module.exports = { conectar, cerrar, getDb, col, ping, siguienteId, asegurarEsquema };
