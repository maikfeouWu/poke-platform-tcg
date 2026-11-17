// server.js — Punto de entrada del backend de Moka Tcg (Etapa 2: Express + MongoDB).
//   1. Se conecta a MongoDB y asegura colecciones/validadores/índices.
//   2. Si la base está vacía, carga los datos de ejemplo (AUTO_SEED=true).
//   3. Levanta la API REST y el frontend estático.

const config = require('./config');
const { conectar, cerrar } = require('./db');
const { sembrarSiVacio } = require('./seed/sembrar');
const { sincronizarAdmin } = require('./seed/admin');
const { crearApp } = require('./app');

async function main() {
  try {
    await conectar();
    console.log(`[db] Conectado a MongoDB (base "${config.dbName}").`);
  } catch (err) {
    console.error('\n[db] No se pudo conectar a MongoDB:', err.message);
    console.error('[db] Revisa MONGODB_URI (y, en Atlas, que tu IP/0.0.0.0/0 esté permitida en Network Access).\n');
    process.exit(1);
  }

  if (config.autoSeed) await sembrarSiVacio();

  // ADMIN_SYNC=true: deja la cuenta administradora con ADMIN_EMAIL y ADMIN_PASSWORD en este arranque
  // (sirve para cambiarlas en una base que ya tiene datos, sin correr comandos; ver DEPLOY.md).
  if (process.env.ADMIN_SYNC === 'true') {
    try {
      const r = await sincronizarAdmin({ email: config.seedAdminEmail, password: config.seedAdminPassword });
      console.log(`[admin] Cuenta administradora sincronizada: ${r.email} (id ${r.id}). Quita ADMIN_SYNC cuando ya no la necesites.`);
    } catch (err) {
      console.error('[admin] No se pudo sincronizar la cuenta administradora:', err.message);
    }
  }

  const app = crearApp();
  const server = app.listen(config.port, () => {
    console.log(`\n  Moka Tcg backend corriendo en http://localhost:${config.port}\n`);
  });

  const apagar = async (senal) => {
    console.log(`\n[server] ${senal} recibido: cerrando...`);
    server.close();
    await cerrar();
    process.exit(0);
  };
  process.on('SIGINT', () => apagar('SIGINT'));
  process.on('SIGTERM', () => apagar('SIGTERM'));
}

main().catch((err) => {
  console.error('[server] Error fatal al iniciar:', err);
  process.exit(1);
});
