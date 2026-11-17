// config.js — Configuración central leída desde variables de entorno.
// En desarrollo se usan valores por defecto razonables (MongoDB local, secreto
// de desarrollo). En producción (NODE_ENV=production) MONGODB_URI y JWT_SECRET
// son obligatorios: si faltan, el servidor se detiene con un mensaje claro en
// vez de arrancar en un estado inseguro.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const isProd = process.env.NODE_ENV === 'production';

const config = {
  isProd,
  port: Number(process.env.PORT) || 3000,

  mongoUri: process.env.MONGODB_URI || (isProd ? '' : 'mongodb://127.0.0.1:27017'),
  dbName: process.env.MONGODB_DB || 'moka_tcg',
  // "error": MongoDB rechaza documentos que no cumplan el esquema.
  // "warn": solo lo registra en el log (útil para depurar).
  validationAction: process.env.VALIDATION_ACTION === 'warn' ? 'warn' : 'error',

  jwtSecret: process.env.JWT_SECRET || (isProd ? '' : 'secreto-solo-para-desarrollo-local'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '2h',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 10,

  // Datos de ejemplo
  autoSeed: process.env.AUTO_SEED !== 'false',
  // Cuenta administradora de los datos de ejemplo (ADMIN_EMAIL y ADMIN_PASSWORD).
  seedAdminEmail: (process.env.ADMIN_EMAIL || 'admin@gmail.com').trim().toLowerCase(),
  seedAdminPassword: process.env.ADMIN_PASSWORD || '1234',
  seedClientPassword: process.env.DEMO_PASSWORD || 'Cliente123!',

  // CORS: lista separada por comas; vacío = cualquier origen (la API usa
  // tokens en la cabecera Authorization, no cookies, así que no hay riesgo CSRF).
  corsOrigins: (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),

  // Límites y cuotas (ver docs/API.md, sección "Límites y Cuotas")
  limites: {
    jsonBody: '100kb',
    apiVentanaMs: 15 * 60 * 1000,
    apiMaxPorVentana: 1000,
    authVentanaMs: 15 * 60 * 1000,
    // Intentos de login fallidos / registros exitosos permitidos por IP y ventana.
    // Para pruebas locales repetidas se puede subir con AUTH_RATE_LIMIT_MAX.
    authMaxPorVentana: Number(process.env.AUTH_RATE_LIMIT_MAX) || 10,
    ordenesVentanaMs: 60 * 60 * 1000,
    ordenesMaxPorVentana: 30,
    itemsPorOrden: 50,
    unidadesPorItem: 99,
    paginaMax: 500,
    paginaDefecto: 200,
  },

  // Costo de envío calculado en el servidor (CLP). El frontend solo lo muestra.
  costoEnvio: { estandar: 4990, retiro: 0 },
};

function fatal(msg) {
  console.error(`\n[config] ${msg}\n`);
  process.exit(1);
}

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.seedAdminEmail) || config.seedAdminEmail.length > 160) {
  fatal('ADMIN_EMAIL no tiene un formato de email válido (por ejemplo: admin@mitienda.cl).');
}

// Valores de ejemplo que NO deben usarse en producción (están publicados en el repositorio)
const SECRETOS_DE_EJEMPLO = ['cambia-esto-por-un-secreto-largo-y-aleatorio', 'secreto-solo-para-desarrollo-local'];

if (isProd) {
  if (!config.mongoUri) fatal('Falta la variable de entorno MONGODB_URI (cadena de conexión de MongoDB Atlas).');
  if (!config.jwtSecret) fatal('Falta la variable de entorno JWT_SECRET (secreto para firmar los tokens).');
  if (config.jwtSecret.length < 16) fatal('JWT_SECRET es demasiado corto: usa al menos 16 caracteres (idealmente 48+ aleatorios).');
  if (SECRETOS_DE_EJEMPLO.includes(config.jwtSecret)) {
    fatal('JWT_SECRET tiene el valor de ejemplo del repositorio: cualquiera podría falsificar tokens. Genera uno propio con\n  node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"');
  }
  if (config.autoSeed && !process.env.ADMIN_PASSWORD) {
    console.warn('\n[config] ADMIN_PASSWORD no está definida: si se cargan los datos de ejemplo, la cuenta administradora quedará con la clave pública de ejemplo. Defínela en las variables de entorno.\n');
  }
}

module.exports = config;
