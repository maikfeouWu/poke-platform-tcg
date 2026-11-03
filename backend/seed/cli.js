// seed/cli.js — Carga manual de datos de ejemplo.
//   npm run seed          -> solo si la base está vacía
//   npm run seed:reset    -> BORRA usuarios, expansiones, productos y órdenes y
//                            vuelve a cargar los datos de ejemplo
const { conectar, cerrar } = require('../db');
const { sembrar, estaVacia } = require('./sembrar');

(async () => {
  const reset = process.argv.includes('--reset');
  try {
    await conectar();
    if (!reset && !(await estaVacia())) {
      console.log('[seed] La base ya tiene datos. Usa "npm run seed:reset" para borrarlos y recargar el ejemplo.');
      return;
    }
    const r = await sembrar({ reset });
    console.log(`[seed] Listo: ${r.usuarios} usuarios, ${r.expansiones} expansiones, ${r.productos} productos, ${r.ordenes} orden(es).`);
  } catch (err) {
    console.error('[seed] Error:', err.message);
    process.exitCode = 1;
  } finally {
    await cerrar();
  }
})();
