// routes/productos.js — Catálogo (público) y Mantenedor de Productos (administrador).
//
//   GET    /api/productos                    Caso de Uso "Consultar Catálogo y Singles"
//   GET    /api/productos/expansiones/todas  Lista de expansiones (filtro opcional de set)
//   GET    /api/productos/:id                Ficha completa de un producto
//   POST   /api/productos                    [admin] crear (incluye atributos del subtipo)
//   PUT    /api/productos/:id                [admin] modificar
//   DELETE /api/productos/:id                [admin] eliminar (409 si tiene ventas)
//   PUT    /api/productos/:id/imagenes/:lado [admin] subir la foto (anverso | reverso) — Entrega 3
//   DELETE /api/productos/:id/imagenes/:lado [admin] quitar la foto (anverso | reverso)
//
// Todas las consultas a MongoDB reciben valores YA validados (strings/números
// primitivos), por lo que no es posible inyectar operadores ($ne, $gt, ...).

const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { col, siguienteId } = require('../db');
const { ENUMS } = require('../schema');
const { requireAuth, requireRol } = require('../middleware/auth');
const { asyncHandler, notFound, badRequest, conflict } = require('../middleware/errores');
const { nuevoValidador, idDeParametro, queryString, esVacio } = require('../utils/validar');
const { productoDTO, expansionDTO, fechaISO } = require('../utils/modelos');
const { almacenamiento } = require('../servicios/almacenamiento');
const { subirImagenProducto, quitarImagenProducto, borrarArchivosPropios, urlsDeFotos, unsupportedMedia } = require('../servicios/imagenes');

const router = express.Router();
const soloAdmin = [requireAuth, requireRol('administrador')];

// Subida de fotos: el cuerpo ES el archivo (image/jpeg, image/png o image/webp), no un JSON.
const recibirFoto = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: config.limites.fotoMaxBytes });
const limiteFotos = rateLimit({
  windowMs: config.limites.fotosVentanaMs,
  limit: config.limites.fotosMaxPorVentana,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiadas subidas de fotos desde tu IP. Intenta nuevamente más tarde.', codigo: 'LIMITE_EXCEDIDO' },
});

const cuerpo = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

// ---------------------------------------------------------------------------
// GET /api/productos?tipo_producto=single&id_expansion=1&rareza=EX&idioma=EN
//     &condicion=NM&acabado=Foil&precio_min=1000&precio_max=90000&pagina=1&limite=50
// Filtro obligatorio: tipo_producto. El resto es opcional.
// ---------------------------------------------------------------------------
router.get('/', asyncHandler(async (req, res) => {
  const q = req.query;
  const v = nuevoValidador();

  const tipo = queryString(q, 'tipo_producto');
  if (!tipo) throw badRequest('El filtro "tipo_producto" es obligatorio.');
  v.enum('tipo_producto', tipo, ENUMS.tipo_producto);

  const idExpansion = v.int('id_expansion', queryString(q, 'id_expansion'), { min: 1, opcional: true });
  const rareza = v.str('rareza', queryString(q, 'rareza'), { max: 30, opcional: true });
  const idioma = v.enum('idioma', queryString(q, 'idioma'), ENUMS.idioma, { opcional: true });
  const condicion = v.enum('condicion', queryString(q, 'condicion'), ENUMS.condicion, { opcional: true });
  const acabado = v.enum('acabado', queryString(q, 'acabado'), ENUMS.acabado, { opcional: true });
  const precioMin = v.num('precio_min', queryString(q, 'precio_min'), { min: 0, opcional: true });
  const precioMax = v.num('precio_max', queryString(q, 'precio_max'), { min: 0, opcional: true });
  const pagina = v.int('pagina', queryString(q, 'pagina'), { min: 1, max: 100000, opcional: true, defecto: 1 });
  const limite = v.int('limite', queryString(q, 'limite'), { min: 1, max: config.limites.paginaMax, opcional: true, defecto: config.limites.paginaDefecto });
  v.ok();

  const filtro = { tipo_producto: tipo };
  if (tipo === 'single') {
    if (idExpansion !== undefined) filtro['expansion.id_expansion'] = idExpansion;
    if (rareza) filtro.rareza = rareza;
    if (idioma) filtro.idioma = idioma;
    if (condicion) filtro.condicion = condicion;
    if (acabado) filtro.acabado = acabado;
  } else if (tipo === 'sellado' && idioma) {
    filtro.idioma = idioma;
  }
  if (precioMin !== undefined || precioMax !== undefined) {
    filtro.precio_actual = {};
    if (precioMin !== undefined) filtro.precio_actual.$gte = precioMin;
    if (precioMax !== undefined) filtro.precio_actual.$lte = precioMax;
  }

  const productos = col('productos');
  const [docs, total] = await Promise.all([
    productos.find(filtro).sort({ precio_actual: 1, _id: 1 }).skip((pagina - 1) * limite).limit(limite).toArray(),
    productos.countDocuments(filtro),
  ]);

  res.set('X-Total-Count', String(total));
  res.json(docs.map(productoDTO));
}));

// Lista de expansiones (más recientes primero)
router.get('/expansiones/todas', asyncHandler(async (req, res) => {
  const docs = await col('expansiones').find({}).sort({ fecha_lanzamiento: -1 }).toArray();
  res.json(docs.map(expansionDTO));
}));

// Ficha técnica (modal de especificaciones)
router.get('/:id', asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  const doc = await col('productos').findOne({ _id: id });
  if (!doc) throw notFound('Producto no encontrado.');
  res.json(productoDTO(doc));
}));

// ---------------------------------------------------------------------------
// Mantenedor Productos
// ---------------------------------------------------------------------------

async function buscarExpansion(id) {
  const exp = await col('expansiones').findOne({ _id: id });
  if (!exp) throw badRequest('La expansión indicada no existe.');
  return { id_expansion: exp._id, nombre_set: exp.nombre_set };
}

router.post('/', ...soloAdmin, asyncHandler(async (req, res) => {
  const b = cuerpo(req);
  const v = nuevoValidador();

  const doc = {
    nombre: v.str('nombre', b.nombre, { max: 160 }),
    precio_actual: v.num('precio_actual', b.precio_actual, { min: 1, max: 100000000 }),
    cantidad_disponible: v.int('cantidad_disponible', b.cantidad_disponible, { min: 0, max: 100000, opcional: true, defecto: 0 }),
    tipo_producto: v.enum('tipo_producto', b.tipo_producto, ENUMS.tipo_producto),
    imagen_url: v.urlImagen('imagen_url', b.imagen_url),
    descripcion: v.str('descripcion', b.descripcion, { max: 2000, opcional: true }),
    // PUNTO DE INTEGRACIÓN CON COLLECTR: hoy el administrador escribe el precio sugerido a mano.
    // Con una API key de Collectr, aquí se puede consultar su API por nombre y expansión para
    // completarlo solo (ver "Integración con Collectr" en el README).
    precio_sugerido: v.num('precio_sugerido', b.precio_sugerido, { min: 1, max: 100000000, opcional: true }),
  };

  let idExpansion;
  if (doc.tipo_producto === 'single') {
    doc.condicion = v.enum('condicion', b.condicion, ENUMS.condicion);
    doc.rareza = v.str('rareza', b.rareza, { max: 30 });
    doc.acabado = v.enum('acabado', b.acabado, ENUMS.acabado);
    doc.idioma = v.enum('idioma', b.idioma, ENUMS.idioma, { opcional: true, defecto: 'EN' });
    idExpansion = v.int('id_expansion', b.id_expansion, { min: 1 });
  } else if (doc.tipo_producto === 'sellado') {
    doc.tipo_caja = v.str('tipo_caja', b.tipo_caja, { max: 40 });
    doc.idioma = v.enum('idioma', esVacio(b.idioma_sellado) ? b.idioma : b.idioma_sellado, ENUMS.idioma, { opcional: true, defecto: 'EN' });
  } else if (doc.tipo_producto === 'accesorio') {
    doc.tipo_accesorio = v.str('tipo_accesorio', b.tipo_accesorio, { max: 40, opcional: true }) || 'General';
    doc.marca = v.str('marca', b.marca, { max: 60, opcional: true });
  }
  v.ok();

  if (idExpansion !== undefined) doc.expansion = await buscarExpansion(idExpansion);
  doc._id = await siguienteId('productos');
  await col('productos').insertOne(doc);

  res.status(201).json({ id_producto: doc._id });
}));

// PUT: actualización parcial. Solo se modifican los campos presentes en el cuerpo.
//  - Campos obligatorios (nombre, precio, stock, ...): null / "" = "no cambiar".
//  - Campos opcionales (imagen_url, descripcion, precio_sugerido, marca): null / "" = borrar el valor.
router.put('/:id', ...soloAdmin, asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  const b = cuerpo(req);
  const existente = await col('productos').findOne({ _id: id });
  if (!existente) throw notFound('Producto no encontrado.');

  const v = nuevoValidador();
  const set = {};
  const unset = {};
  const presente = (k) => Object.prototype.hasOwnProperty.call(b, k);

  const obligatorio = (campo, valor) => { if (valor !== undefined) set[campo] = valor; };
  const opcional = (campo, valor) => { if (!presente(campo)) return; if (valor === undefined) unset[campo] = ''; else set[campo] = valor; };

  if (!esVacio(b.nombre)) obligatorio('nombre', v.str('nombre', b.nombre, { max: 160 }));
  if (!esVacio(b.precio_actual)) obligatorio('precio_actual', v.num('precio_actual', b.precio_actual, { min: 1, max: 100000000 }));
  if (!esVacio(b.cantidad_disponible)) obligatorio('cantidad_disponible', v.int('cantidad_disponible', b.cantidad_disponible, { min: 0, max: 100000 }));
  const nuevaImagen = v.urlImagen('imagen_url', b.imagen_url);
  opcional('imagen_url', nuevaImagen);
  // El panel envía imagen_url en cada "Guardar": solo si la URL CAMBIÓ la miniatura guardada deja de corresponder.
  const imagenCambio = presente('imagen_url') && (nuevaImagen ?? null) !== (existente.imagen_url ?? null);
  if (imagenCambio) unset.imagen_miniatura_url = '';
  opcional('descripcion', v.str('descripcion', b.descripcion, { max: 2000, opcional: true }));
  // (Mismo punto de integración con Collectr que en el POST de arriba.)
  opcional('precio_sugerido', v.num('precio_sugerido', b.precio_sugerido, { min: 1, max: 100000000, opcional: true }));

  let idExpansion;
  if (existente.tipo_producto === 'single') {
    if (!esVacio(b.condicion)) obligatorio('condicion', v.enum('condicion', b.condicion, ENUMS.condicion));
    if (!esVacio(b.rareza)) obligatorio('rareza', v.str('rareza', b.rareza, { max: 30 }));
    if (!esVacio(b.acabado)) obligatorio('acabado', v.enum('acabado', b.acabado, ENUMS.acabado));
    if (!esVacio(b.idioma)) obligatorio('idioma', v.enum('idioma', b.idioma, ENUMS.idioma));
    if (!esVacio(b.id_expansion)) idExpansion = v.int('id_expansion', b.id_expansion, { min: 1 });
  } else if (existente.tipo_producto === 'sellado') {
    if (!esVacio(b.tipo_caja)) obligatorio('tipo_caja', v.str('tipo_caja', b.tipo_caja, { max: 40 }));
    const idioma = esVacio(b.idioma_sellado) ? b.idioma : b.idioma_sellado;
    if (!esVacio(idioma)) obligatorio('idioma', v.enum('idioma', idioma, ENUMS.idioma));
  } else {
    if (!esVacio(b.tipo_accesorio)) obligatorio('tipo_accesorio', v.str('tipo_accesorio', b.tipo_accesorio, { max: 40 }));
    opcional('marca', v.str('marca', b.marca, { max: 60, opcional: true }));
  }
  v.ok();

  if (idExpansion !== undefined) set.expansion = await buscarExpansion(idExpansion);

  const update = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  if (Object.keys(update).length) {
    const r = await col('productos').updateOne({ _id: id }, update);
    if (r.matchedCount === 0) throw notFound('Producto no encontrado.');
  }
  // Foto reemplazada por otra URL: se borran del almacenamiento los archivos propios que quedaron sin uso.
  if (imagenCambio) {
    await borrarArchivosPropios(almacenamiento(), [existente.imagen_url, existente.imagen_miniatura_url]);
  }
  res.json({ ok: true });
}));

// DELETE: equivale a ON DELETE RESTRICT de la Etapa 1. MongoDB no tiene claves
// foráneas, así que la integridad se comprueba en la aplicación: si el producto
// aparece en algún pedido, no se elimina y se informa cuáles pedidos son.
router.delete('/:id', ...soloAdmin, asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  const pedidos = await col('ordenes')
    .find({ 'items.id_producto': id }, { projection: { estado: 1, fecha: 1 } })
    .sort({ fecha: -1 })
    .toArray();
  if (pedidos.length) {
    throw conflict('No es posible eliminar: el producto tiene ventas asociadas.', 'PRODUCTO_CON_VENTAS', {
      pedidos: pedidos.map((o) => ({ id_orden: o._id, estado: o.estado, fecha: fechaISO(o.fecha) })),
    });
  }
  const existente = await col('productos').findOne({ _id: id }, { projection: { imagen_url: 1, imagen_reverso_url: 1, imagen_miniatura_url: 1 } });
  const r = await col('productos').deleteOne({ _id: id });
  if (r.deletedCount === 0) throw notFound('Producto no encontrado.');
  if (existente) await borrarArchivosPropios(almacenamiento(), urlsDeFotos(existente));
  res.json({ ok: true });
}));

// ---------------------------------------------------------------------------
// Fotos del producto (Entrega 3): el archivo viaja al backend, que lo valida, crea la miniatura
// y lo guarda con el servicio de almacenamiento (servicios/almacenamiento.js).
// ---------------------------------------------------------------------------
router.put('/:id/imagenes/:lado', limiteFotos, ...soloAdmin, recibirFoto, asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  if (!Buffer.isBuffer(req.body)) throw unsupportedMedia('El Content-Type debe ser image/jpeg, image/png o image/webp y el cuerpo, el archivo.');
  const r = await subirImagenProducto({
    productos: col('productos'), almacenamiento: almacenamiento(), id, lado: req.params.lado, buffer: req.body, maxBytes: config.limites.fotoMaxBytes,
  });
  res.json({ ok: true, ...r });
}));

router.delete('/:id/imagenes/:lado', ...soloAdmin, asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  await quitarImagenProducto({ productos: col('productos'), almacenamiento: almacenamiento(), id, lado: req.params.lado });
  res.json({ ok: true });
}));

module.exports = router;
