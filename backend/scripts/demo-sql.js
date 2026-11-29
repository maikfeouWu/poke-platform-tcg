// scripts/demo-sql.js — Demostración en vivo del CRUD sobre la base RELACIONAL (SQL) de la Etapa 1.
//
//   cd backend && npm run demo:sql
//
// Arma una base SQLite en memoria con el esquema y los datos de database/relacional/ y ejecuta,
// con el MISMO SQL del proyecto, las cuatro operaciones sobre PRODUCTO mostrando el estado de la
// tabla ANTES y DESPUÉS de cada una, más un caso de error (la regla RESTRICT de las claves foráneas).
// No toca MongoDB ni ningún archivo: todo ocurre en memoria.
//
// Requisito: Node >= 22.13 (módulo node:sqlite).

const fs = require('fs');
const path = require('path');

let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  console.error('Este script necesita Node 22.13 o superior (módulo node:sqlite).');
  process.exit(2);
}

const RELACIONAL = path.join(__dirname, '..', '..', 'database', 'relacional');
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(RELACIONAL, '01_schema.sql'), 'utf8'));
db.exec(fs.readFileSync(path.join(RELACIONAL, '02_seed.sql'), 'utf8'));
db.exec('PRAGMA foreign_keys = ON;');

const VER = `SELECT p.id_producto AS id, p.nombre, p.precio_actual AS precio, p.cantidad_disponible AS stock, p.tipo_producto AS tipo
             FROM PRODUCTO p WHERE p.nombre LIKE 'Demo%' OR p.id_producto IN (1, 2) ORDER BY p.id_producto`;

const titulo = (t) => console.log(`\n=== ${t} ===`);
const mostrar = (etiqueta) => { console.log(`-- ${etiqueta}`); console.table(db.prepare(VER).all()); };

titulo('SQL · READ (antes)');
mostrar('PRODUCTO (ids 1 y 2) — estado inicial');

titulo('SQL · CREATE (INSERT en PRODUCTO + subtipo ACCESORIO)');
const ins = db.prepare(
  `INSERT INTO PRODUCTO (nombre, precio_actual, cantidad_disponible, tipo_producto, imagen_url, descripcion)
   VALUES ('Demo Deck Box', 7900, 10, 'accesorio', 'https://placehold.co/400x560', 'Producto creado en la demo SQL')`).run();
const idNuevo = Number(ins.lastInsertRowid);
db.prepare('INSERT INTO ACCESORIO (id_producto, tipo, marca) VALUES (?, ?, ?)').run(idNuevo, 'Deck Box', 'Demo');
mostrar(`después del INSERT (nuevo id_producto = ${idNuevo})`);

titulo('SQL · UPDATE (precio y stock)');
const upd = db.prepare('UPDATE PRODUCTO SET precio_actual = ?, cantidad_disponible = cantidad_disponible - ? WHERE id_producto = ? AND cantidad_disponible >= ?')
  .run(8900, 3, idNuevo, 3);
console.log(`filas modificadas: ${upd.changes}`);
mostrar('después del UPDATE (precio 7900 → 8900, stock 10 → 7)');

titulo('SQL · ERROR esperado 1 (UPDATE sin stock suficiente)');
const sinStock = db.prepare('UPDATE PRODUCTO SET cantidad_disponible = cantidad_disponible - ? WHERE id_producto = ? AND cantidad_disponible >= ?')
  .run(999, idNuevo, 999);
console.log(`filas modificadas: ${sinStock.changes}  (0 = la condición cantidad_disponible >= cantidad rechazó el descuento)`);

titulo('SQL · ERROR esperado 2 (DELETE de un producto con ventas)');
try {
  db.prepare('DELETE FROM PRODUCTO WHERE id_producto = (SELECT id_producto FROM DETALLE_ORDEN LIMIT 1)').run();
  console.log('Inesperado: se eliminó.');
} catch (e) {
  console.log(`Rechazado por la base: ${e.message}  (ON DELETE RESTRICT de DETALLE_ORDEN → PRODUCTO)`);
}

titulo('SQL · DELETE (producto sin ventas; el subtipo se borra por CASCADE)');
const del = db.prepare('DELETE FROM PRODUCTO WHERE id_producto = ?').run(idNuevo);
console.log(`filas eliminadas: ${del.changes}`);
const huerfanos = db.prepare('SELECT COUNT(*) AS n FROM ACCESORIO WHERE id_producto = ?').get(idNuevo);
console.log(`filas que quedaron en ACCESORIO para ese id: ${huerfanos.n}  (0 = CASCADE)`);
mostrar('después del DELETE (el producto Demo ya no aparece)');

db.close();
