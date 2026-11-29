// app.js — Construye la aplicación Express (sin abrir el puerto: eso lo hace server.js).
//
// Capas de seguridad (ver docs/API.md, "Consideraciones de Seguridad"):
//   helmet            cabeceras HTTP seguras + Content-Security-Policy
//   cors              orígenes permitidos (configurable por CORS_ORIGIN)
//   express.json      límite de tamaño del cuerpo (100 KB)
//   express-rate-limit  límite global por IP (+ límites más estrictos en login y checkout)
//   JWT + roles       middleware/auth.js
//   validación        utils/validar.js (tipos, rangos y anti inyección NoSQL)

const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const { ping } = require('./db');
const { asyncHandler, rutaNoEncontrada, manejadorErrores } = require('./middleware/errores');

const authRouter = require('./routes/auth');
const productosRouter = require('./routes/productos');
const usuariosRouter = require('./routes/usuarios');
const ordenesRouter = require('./routes/ordenes');
const sqlRouter = require('./routes/sql');

const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');

function crearApp() {
  const app = express();
  app.disable('x-powered-by');
  // Detrás del proxy de Render/Railway la IP real viene en X-Forwarded-For;
  // sin esto el límite por IP vería a todos los usuarios como una sola IP.
  if (config.isProd) app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // El CSS y los estilos en línea de las páginas necesitan 'unsafe-inline';
        // las fuentes vienen de Google Fonts.
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        // Las fotos de productos son URLs externas (https) configurables desde el admin.
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  }));

  app.use(cors({
    origin: config.corsOrigins.length ? config.corsOrigins : true,
    exposedHeaders: ['X-Total-Count', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
    maxAge: 600,
  }));

  app.use(express.json({ limit: config.limites.jsonBody }));

  // Health check (Render lo consulta seguido: va antes del límite global)
  app.get('/api/health', asyncHandler(async (req, res) => {
    try {
      await ping();
      res.json({ status: 'ok', servicio: 'moka-tcg-backend', version: '3.0.0', base_de_datos: 'conectada' });
    } catch (err) {
      res.status(503).json({ status: 'error', servicio: 'moka-tcg-backend', base_de_datos: 'sin conexión' });
    }
  }));

  app.use('/api', rateLimit({
    windowMs: config.limites.apiVentanaMs,
    limit: config.limites.apiMaxPorVentana,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Demasiadas solicitudes desde tu IP. Intenta nuevamente en unos minutos.', codigo: 'LIMITE_EXCEDIDO' },
  }));

  // Las respuestas de la API pueden contener datos personales: no se cachean.
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  // Fotos guardadas en el disco del servidor (STORAGE_PROVIDER=local). Con "s3" las fotos se
  // sirven desde el bucket y esta ruta queda vacía. Los nombres llevan hash: se cachean 1 año.
  if (config.almacenamiento.proveedor === 'local') {
    app.use('/media', express.static(config.almacenamiento.dirLocal, { maxAge: '365d', immutable: true, index: false, dotfiles: 'deny' }));
    app.use('/media', (req, res) => res.status(404).end()); // foto inexistente: 404 real, no la página de inicio
  }

  app.use('/api/auth', authRouter);
  app.use('/api/productos', productosRouter);
  app.use('/api/usuarios', usuariosRouter);
  app.use('/api/ordenes', ordenesRouter);
  app.use('/api/sql', sqlRouter);
  app.use('/api', rutaNoEncontrada);

  // Frontend estático (catálogo, checkout, cuenta, admin)
  app.use(express.static(FRONTEND_DIR));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    return res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
  });

  app.use(manejadorErrores);
  return app;
}

module.exports = { crearApp };
