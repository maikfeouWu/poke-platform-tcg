// scripts/export-mongosh.js — Genera los scripts de mongosh y la documentación NoSQL
// a partir del código (así nunca quedan desactualizados):
//
//   cd backend && npm run docs:mongosh
//
//   database/mongodb/01_esquema_e_indices.mongodb.js   <- schema.js        (colecciones, validadores, índices)
//   database/mongodb/02_datos_ejemplo.mongodb.js       <- seed/documentos  (datos de ejemplo)
//   database/mongodb/03_consultas.mongodb.js           <- consultas/nosql  (las 13 consultas)
//   docs/CONSULTAS_NOSQL.md                            <- SQL vs MongoDB lado a lado
//
// No necesita conexión a MongoDB.

const fs = require('fs');
const path = require('path');
const { COLECCIONES } = require('../schema');
const { construirDocumentos } = require('../seed/documentos');
const { consultas, aShell, textoConsulta } = require('../consultas/nosql');
const { leerConsultasSQL } = require('../consultas/sql');

const RAIZ = path.join(__dirname, '..', '..');
const DIR_MONGO = path.join(RAIZ, 'database', 'mongodb');
const DIR_DOCS = path.join(RAIZ, 'docs');
const BASE = 'moka_tcg';

const AVISO = '// GENERADO por `npm run docs:mongosh` (backend/scripts/export-mongosh.js). No editar a mano.';
const sangrar = (texto, espacios) => texto.split('\n').map((l) => (l ? ' '.repeat(espacios) + l : l)).join('\n');

// Parte un texto largo en líneas de comentario
function comentar(texto, prefijo = '// ', ancho = 76) {
  const lineas = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/)) {
    if ((actual + ' ' + palabra).trim().length > ancho - prefijo.length) {
      lineas.push(prefijo + actual);
      actual = palabra;
    } else {
      actual = (actual + ' ' + palabra).trim();
    }
  }
  if (actual) lineas.push(prefijo + actual);
  return lineas.join('\n');
}

const REGLA = '// ' + '-'.repeat(69);

// ---------------------------------------------------------------------------
function archivoEsquema() {
  const partes = [`// =====================================================================
// Moka Tcg — Esquema NoSQL (Etapa 2): colecciones, validación e índices
${AVISO}
//
// Uso:  mongosh "<MONGODB_URI>" --file 01_esquema_e_indices.mongodb.js
// Es idempotente: si la colección existe, actualiza su validador (collMod) y
// asegura los índices. El servidor Node hace lo mismo al arrancar (db.js).
//
// Modelo (detalle en docs/MODELO_NOSQL.md):
//   usuarios      <- USUARIO
//   expansiones   <- EXPANSION
//   productos     <- PRODUCTO + CARTA_SINGLE + PRODUCTO_SELLADO + ACCESORIO (polimórfica)
//   ordenes       <- ORDEN_COMPRA + DETALLE_ORDEN (líneas embebidas)
//   counters      <- ids numéricos secuenciales (equivale a AUTOINCREMENT)
// =====================================================================

db = db.getSiblingDB("${BASE}");

function aplicarEsquema(nombre, validador, indices) {
  const opciones = { validator: { $jsonSchema: validador }, validationLevel: "strict", validationAction: "error" };
  if (db.getCollectionNames().includes(nombre)) db.runCommand({ collMod: nombre, ...opciones });
  else db.createCollection(nombre, opciones);
  indices.forEach(([clave, opcionesIndice]) => db.getCollection(nombre).createIndex(clave, opcionesIndice));
}
`];
  for (const [nombre, def] of Object.entries(COLECCIONES)) {
    const indices = def.indices.map((ix) => [ix.key, ix.options]);
    partes.push(`${REGLA}\n// ${nombre}\n${REGLA}\naplicarEsquema(\n  ${JSON.stringify(nombre)},\n${sangrar(aShell(def.validador, 0), 2)},\n${sangrar(aShell(indices, 0), 2)}\n);\n`);
  }
  partes.push(`${REGLA}\n// Resultado\n${REGLA}\ndb.getCollectionNames().forEach((n) => {\n  print(n + ": " + db.getCollection(n).getIndexes().map((i) => i.name).join(", "));\n});\n`);
  return partes.join('\n');
}

// ---------------------------------------------------------------------------
async function archivoDatos() {
  // Hashes con 10 rondas (las de producción) para que las claves de ejemplo sean iguales a las de `npm run seed`
  const d = await construirDocumentos({
    rondas: 10,
    ahora: new Date('2025-06-01T12:00:00Z'),
    claves: { administrador: 'Admin123!', cliente: 'Cliente123!' }, // siempre las documentadas, ignora el .env
  });
  const contadores = Object.entries(d.contadores).map(([_id, seq]) => ({ _id, seq }));
  const bloque = (coleccion, docs) => `db.${coleccion}.insertMany(${aShell(docs, 0)});\n`;
  return `// =====================================================================
// Moka Tcg — Datos de ejemplo (Etapa 2, MongoDB)
${AVISO}
//
// Equivale a database/relacional/02_seed.sql. También se cargan con \`npm run seed\`.
// Contraseñas de ejemplo: administrador "Admin123!", cliente "Cliente123!"
// (guardadas con bcrypt; cámbialas en cualquier despliegue real).
//
// ATENCIÓN: borra el contenido actual de estas colecciones antes de insertar.
// Ejecútalo solo en una base de pruebas.
// =====================================================================

db = db.getSiblingDB("${BASE}");

["usuarios", "expansiones", "productos", "ordenes", "counters"].forEach((n) => db.getCollection(n).deleteMany({}));

${bloque('usuarios', d.usuarios)}
${bloque('expansiones', d.expansiones)}
${bloque('productos', d.productos)}
${bloque('ordenes', d.ordenes)}
// Contadores: el próximo id de cada colección continúa la secuencia
${bloque('counters', contadores)}`;
}

// ---------------------------------------------------------------------------
function archivoConsultas() {
  const bloques = consultas.map((c) => `${REGLA}
// ${c.n}) ${c.tipo} — ${c.titulo}
${REGLA}
${comentar(c.nota)}
{
${sangrar(textoConsulta(c), 2)}
}
`);
  return `// =====================================================================
// Moka Tcg — Las 13 consultas de la Etapa 1 (SQL) convertidas a MongoDB
${AVISO}
//
// 2 ALTER, 3 SELECT, 2 UPDATE, 3 INSERT, 2 DELETE y 1 DROP, como en
// database/relacional/03_consultas_crud.sql. Cada consulta va entre llaves para
// que sus constantes de ejemplo (const id_usuario = 1;) no choquen entre sí.
//
// Se ejecutan de a una (pegándolas en mongosh o en MongoDB Compass). Las de
// escritura (ALTER, UPDATE, INSERT, DELETE, DROP) MODIFICAN datos: úsalas en una base
// de pruebas. El texto de cada consulta es el mismo que comprueba
// \`npm run verify:nosql\` contra el SQL original.
// =====================================================================

db = db.getSiblingDB("${BASE}");

${bloques.join('\n')}`;
}

// ---------------------------------------------------------------------------
function documentoConsultas() {
  const sql = leerConsultasSQL();
  // Una fila por consulta, con TODAS sus operaciones (la 11, por ejemplo, cuenta y luego borra)
  const fila = (c) => {
    const metodos = c.operaciones(c.ejemplo).map((op) => [op.metodo, ...(op.cursor || []).map(([m]) => m)].join(' + '));
    return `| ${c.n} | ${c.tipo} | ${c.titulo} | \`${metodos.join(' + ')}\` |`;
  };
  const secciones = consultas.map((c) => `## ${c.n}) ${c.tipo} — ${c.titulo}

**SQL (Etapa 1)**

\`\`\`sql
${sql.get(c.n)}
\`\`\`

**MongoDB (Etapa 2)**

\`\`\`js
${textoConsulta(c)}
\`\`\`

**Qué cambia:** ${c.nota}
`);

  return `# De SQL a MongoDB: las 13 consultas

> Documento GENERADO por \`npm run docs:mongosh\` desde \`backend/consultas/nosql.js\` y
> \`database/relacional/03_consultas_crud.sql\`. No editar a mano.

La Etapa 2 pide convertir el modelo relacional a un modelo NoSQL **y convertir también las
consultas SQL**. Aquí están las 13 consultas de la Etapa 1 junto a su versión en MongoDB. El
modelo de documentos y las razones de cada decisión están en [MODELO_NOSQL.md](MODELO_NOSQL.md).

## Cómo se comprobó que son equivalentes

El comando \`npm run verify:nosql\` (script \`backend/scripts/verificar-consultas.js\`):

1. Crea una base SQLite en memoria con el esquema y los datos de \`database/relacional/\`.
2. Carga en MongoDB los mismos datos, ya convertidos a documentos.
3. Ejecuta cada consulta SQL (el texto exacto de \`03_consultas_crud.sql\`) y su versión MongoDB.
4. Compara las filas devueltas, la cantidad de filas modificadas y el estado final de los datos,
   incluyendo casos borde: filtros combinados, \`BETWEEN\` inclusivo, descuento de stock exacto,
   \`RESTRICT\` al borrar un usuario con compras y \`CASCADE\` al borrar una orden.

Requiere Node 22.5 o superior y un MongoDB accesible; usa una base de pruebas
(\`moka_tcg_verificacion\`) y nunca toca los datos reales.

## Resumen

| N° | Tipo | Consulta | Operación en MongoDB |
|---:|------|----------|----------------------|
${consultas.map(fila).join('\n')}

Qué se simplifica en general: los **JOIN desaparecen** (2 en la consulta 3, 3 en la consulta 4)
porque los datos que se consultan juntos se guardan juntos (embebidos o copiados), y el
\`ON DELETE CASCADE\` también (consulta 12). A cambio, MongoDB no tiene claves foráneas: el
\`RESTRICT\` de la consulta 11 (y el del borrado de productos con ventas) lo aplica el backend.

${secciones.join('\n')}`;
}

// ---------------------------------------------------------------------------
(async () => {
  fs.mkdirSync(DIR_MONGO, { recursive: true });
  fs.mkdirSync(DIR_DOCS, { recursive: true });
  const salidas = [
    [path.join(DIR_MONGO, '01_esquema_e_indices.mongodb.js'), archivoEsquema()],
    [path.join(DIR_MONGO, '02_datos_ejemplo.mongodb.js'), await archivoDatos()],
    [path.join(DIR_MONGO, '03_consultas.mongodb.js'), archivoConsultas()],
    [path.join(DIR_DOCS, 'CONSULTAS_NOSQL.md'), documentoConsultas()],
  ];
  for (const [ruta, contenido] of salidas) {
    fs.writeFileSync(ruta, contenido.endsWith('\n') ? contenido : contenido + '\n', 'utf8');
    console.log(`  escrito ${path.relative(RAIZ, ruta)} (${contenido.split('\n').length} líneas)`);
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
