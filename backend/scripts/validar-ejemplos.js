// scripts/validar-ejemplos.js — Comprueba que los documentos JSON de docs/MODELO_NOSQL.md
// (sección 5) son correctos:
//
//   cd backend && npm run docs:validar
//
//   1. Cada bloque ```json es JSON válido.
//   2. Cada documento cumple las reglas del validador $jsonSchema de schema.js
//      (tipos, largos, rangos, listas de valores, campos obligatorios y el `oneOf` de productos).
//   3. Cada documento es exactamente el que genera `npm run seed` (seed/documentos.js),
//      salvo el hash de la contraseña, que cambia en cada generación.
//   4. Los 24 documentos del seed (no solo los de la documentación) también cumplen el esquema.
//
// No necesita conexión a MongoDB. Sale con código 1 si algo no coincide.

const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { COLECCIONES } = require('../schema');
const { construirDocumentos } = require('../seed/documentos');

const MD = path.join(__dirname, '..', '..', 'docs', 'MODELO_NOSQL.md');

// --- mini validador de $jsonSchema (el subconjunto que usa schema.js) -------------------------
function tipoBson(v) {
  if (v === null) return 'null';
  if (v instanceof Date) return 'date';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'boolean') return 'bool';
  return 'object';
}

function validar(esq, v, ruta, errores) {
  const bt = esq.bsonType;
  if (bt && !(Array.isArray(bt) ? bt : [bt]).includes(tipoBson(v))) {
    errores.push(`${ruta}: es ${tipoBson(v)} y debería ser ${[].concat(bt).join(' o ')}`);
    return;
  }
  if (esq.enum && !esq.enum.includes(v)) errores.push(`${ruta}: ${JSON.stringify(v)} no está en [${esq.enum.join(', ')}]`);
  if (typeof v === 'string') {
    if (esq.minLength !== undefined && v.length < esq.minLength) errores.push(`${ruta}: más corto que ${esq.minLength}`);
    if (esq.maxLength !== undefined && v.length > esq.maxLength) errores.push(`${ruta}: más largo que ${esq.maxLength}`);
    if (esq.pattern && !new RegExp(esq.pattern).test(v)) errores.push(`${ruta}: no cumple el patrón`);
  }
  if (typeof v === 'number') {
    if (esq.minimum !== undefined && v < esq.minimum) errores.push(`${ruta}: menor que ${esq.minimum}`);
    if (esq.maximum !== undefined && v > esq.maximum) errores.push(`${ruta}: mayor que ${esq.maximum}`);
  }
  if (tipoBson(v) === 'object') {
    for (const r of esq.required || []) if (!(r in v)) errores.push(`${ruta}: falta el campo obligatorio ${r}`);
    for (const [k, sub] of Object.entries(esq.properties || {})) if (k in v) validar(sub, v[k], `${ruta}.${k}`, errores);
  }
  if (Array.isArray(v)) {
    if (esq.minItems !== undefined && v.length < esq.minItems) errores.push(`${ruta}: menos de ${esq.minItems} elementos`);
    if (esq.maxItems !== undefined && v.length > esq.maxItems) errores.push(`${ruta}: más de ${esq.maxItems} elementos`);
    if (esq.items) v.forEach((x, i) => validar(esq.items, x, `${ruta}[${i}]`, errores));
  }
  if (esq.oneOf) {
    const coinciden = esq.oneOf.filter((alt) => { const e = []; validar(alt, v, ruta, e); return e.length === 0; }).length;
    if (coinciden !== 1) errores.push(`${ruta}: debe cumplir exactamente una de las ${esq.oneOf.length} variantes (cumple ${coinciden})`);
  }
}

// Extended JSON relajado: { "$date": "..." } -> Date
function aDocumento(v) {
  if (Array.isArray(v)) return v.map(aDocumento);
  if (v && typeof v === 'object') {
    if (Object.keys(v).length === 1 && '$date' in v) return new Date(v.$date);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aDocumento(x)]));
  }
  return v;
}

// Bloques ```json de la sección 5, con el nombre de la colección del encabezado «### Documento de `colección`» que los precede
function bloquesDeLaDocumentacion() {
  const md = fs.readFileSync(MD, 'utf8');
  const sec = md.slice(md.indexOf('## 5. Documentos de ejemplo'), md.indexOf('## 6. Validación del esquema'));
  const bloques = [];
  let coleccion = null;
  const lineas = sec.split('\n');
  for (let i = 0; i < lineas.length; i++) {
    const m = lineas[i].match(/^### Documento de `(\w+)`/);
    if (m) coleccion = m[1];
    if (lineas[i].startsWith('```json')) {
      const cuerpo = [];
      i++;
      while (i < lineas.length && !lineas[i].startsWith('```')) cuerpo.push(lineas[i++]);
      bloques.push({ coleccion, texto: cuerpo.join('\n') });
    }
  }
  return bloques;
}

(async () => {
  let fallos = 0;
  const falla = (msg) => { fallos++; console.error('  FALLA ' + msg); };
  const ok = (msg) => console.log('  ok    ' + msg);

  const d = await construirDocumentos({
    rondas: 4, // solo se necesita la forma del documento; el hash se ignora al comparar
    ahora: new Date('2025-06-01T12:00:00Z'),
    claves: { administrador: 'Admin123!', cliente: 'Cliente123!' },
  });
  const cuantos = (c) => d[c].length;
  console.log(`Seed: ${cuantos('usuarios')} usuarios, ${cuantos('expansiones')} expansiones, ${cuantos('productos')} productos, ${cuantos('ordenes')} orden(es)\n`);

  // 4. todo el seed cumple el esquema
  console.log('Documentos del seed frente al validador:');
  let total = 0;
  for (const nombre of ['usuarios', 'expansiones', 'productos', 'ordenes']) {
    for (const doc of d[nombre]) {
      const errores = [];
      validar(COLECCIONES[nombre].validador, doc, `${nombre}#${doc._id}`, errores);
      total++;
      errores.forEach(falla);
    }
  }
  if (!fallos) ok(`los ${total} documentos cumplen el esquema`);

  // 1-3. los bloques de la documentación
  console.log('\nBloques JSON de docs/MODELO_NOSQL.md (sección 5):');
  const bloques = bloquesDeLaDocumentacion();
  if (bloques.length !== 7) falla(`se esperaban 7 bloques JSON y hay ${bloques.length}`);
  for (const { coleccion, texto } of bloques) {
    let doc;
    try {
      doc = JSON.parse(texto);
    } catch (e) {
      falla(`el bloque de ${coleccion} no es JSON válido: ${e.message}`);
      continue;
    }
    if (coleccion === 'counters') {
      const esperado = Object.entries(d.contadores).map(([_id, seq]) => ({ _id, seq }));
      try { assert.deepEqual(doc, esperado); ok('counters coincide con los contadores del seed'); } catch { falla('counters no coincide con el seed'); }
      continue;
    }
    const real = aDocumento(doc);
    const errores = [];
    validar(COLECCIONES[coleccion].validador, real, `${coleccion}#${real._id}`, errores);
    errores.forEach(falla);
    const delSeed = d[coleccion].find((x) => x._id === real._id);
    if (!delSeed) { falla(`${coleccion}#${real._id} no existe en el seed`); continue; }
    const a = { ...real }; const b = { ...delSeed };
    delete a.password_hash; delete b.password_hash;
    try {
      assert.deepEqual(a, b);
      if (!errores.length) ok(`${coleccion}#${real._id} es JSON válido, cumple el esquema y es igual al del seed`);
    } catch {
      falla(`${coleccion}#${real._id} difiere del documento que genera el seed`);
    }
  }

  console.log(fallos ? `\n${fallos} problema(s).` : '\nTodo correcto.');
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
