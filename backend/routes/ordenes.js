// routes/ordenes.js — Caso de Uso 2 "Procesar Compra y Checkout" + gestión de pedidos.
//
//   POST   /api/ordenes              [token]  crear orden (checkout)
//   GET    /api/ordenes/mias         [token]  historial del usuario autenticado
//   GET    /api/ordenes              [admin]  todas las órdenes
//   GET    /api/ordenes/:id          [token]  detalle (dueño de la orden o admin)
//   PUT    /api/ordenes/:id/estado   [admin]  cambiar estado (cancelar devuelve el stock; reactivar lo vuelve a descontar)
//   DELETE /api/ordenes/:id          [admin]  eliminar (si estaba pendiente o pagada, devuelve el stock)
//
// Flujo del checkout (diagrama de secuencia del informe):
//   ValidarStock -> AutorizarPago (simulado) -> DescontarStock -> OrdenConfirmada
//
// MongoDB no ofrece transacciones multi-documento en una instalación simple
// (requieren replica set), así que se usa el patrón de "reserva con guarda +
// compensación":
//   1. Cada descuento es UNA operación atómica sobre UN documento:
//        updateOne({ _id, cantidad_disponible: { $gte: n } }, { $inc: { cantidad_disponible: -n } })
//      Si dos compradores llegan a la vez, solo uno cumple la guarda $gte.
//   2. Si algún producto ya no alcanza, o falla la creación de la orden, se
//      devuelve el stock ya descontado (compensación) y se responde con error.

const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { col, siguienteId } = require('../db');
const { ENUMS } = require('../schema');
const { requireAuth, requireRol } = require('../middleware/auth');
const { asyncHandler, notFound, badRequest, conflict, forbidden, HttpError } = require('../middleware/errores');
const { nuevoValidador, idDeParametro } = require('../utils/validar');
const { ordenDTO, ordenResumenDTO } = require('../utils/modelos');

const router = express.Router();
const soloAdmin = [requireAuth, requireRol('administrador')];
const cuerpo = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

const limiteCheckout = rateLimit({
  windowMs: config.limites.ordenesVentanaMs,
  limit: config.limites.ordenesMaxPorVentana,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiadas compras en poco tiempo. Intenta nuevamente más tarde.', codigo: 'DEMASIADAS_COMPRAS' },
});

// Pasarela de pago SIMULADA (siempre aprueba). Aquí se integraría Webpay /
// MercadoPago; si rechazara, el checkout responde 402 y devuelve el stock.
async function autorizarPago({ monto }) {
  void monto;
  return { aprobado: true, referencia: `SIM-${crypto.randomBytes(5).toString('hex').toUpperCase()}` };
}

async function restaurarStock(descontados) {
  for (const d of descontados) {
    try {
      await col('productos').updateOne({ _id: d.id_producto }, { $inc: { cantidad_disponible: d.cantidad } });
    } catch (err) {
      console.error(`[ordenes] No se pudo devolver el stock del producto ${d.id_producto}:`, err.message);
    }
  }
}

// ---------------------------------------------------------------------------
// POST /api/ordenes  { metodo_envio, direccion_envio?, telefono?, items: [{ id_producto, cantidad }] }
// El cliente se toma del token (no del cuerpo) y los precios SIEMPRE se leen de
// la base de datos: el navegador no puede alterar el monto a pagar.
// ---------------------------------------------------------------------------
router.post('/', limiteCheckout, requireAuth, asyncHandler(async (req, res) => {
  const b = cuerpo(req);
  const v = nuevoValidador();
  const metodo = v.enum('metodo_envio', b.metodo_envio, ENUMS.metodo_envio, { opcional: true, defecto: 'estandar' });
  const telefono = v.str('telefono', b.telefono, { max: 30, opcional: true });
  let direccion = v.str('direccion_envio', b.direccion_envio, { max: 220, opcional: true });

  if (!Array.isArray(b.items) || b.items.length === 0) {
    throw badRequest('items debe ser una lista con al menos un producto.');
  }
  if (b.items.length > config.limites.itemsPorOrden) {
    throw badRequest(`Una orden admite como máximo ${config.limites.itemsPorOrden} líneas.`);
  }
  // Junta líneas repetidas del mismo producto
  const pedidas = new Map();
  b.items.forEach((it, i) => {
    const obj = it && typeof it === 'object' && !Array.isArray(it) ? it : {};
    const idp = v.int(`items[${i}].id_producto`, obj.id_producto, { min: 1 });
    const cant = v.int(`items[${i}].cantidad`, obj.cantidad, { min: 1, max: config.limites.unidadesPorItem });
    if (idp !== undefined && cant !== undefined) pedidas.set(idp, (pedidas.get(idp) || 0) + cant);
  });
  v.ok();

  direccion = direccion || req.user.direccion_envio || undefined;
  if (metodo === 'estandar' && !direccion) {
    throw badRequest('Debes indicar una dirección de despacho para el envío estándar.');
  }

  // 1) ValidarStock()
  const ids = [...pedidas.keys()];
  const productos = await col('productos').find({ _id: { $in: ids } }).toArray();
  const porId = new Map(productos.map((p) => [p._id, p]));
  const faltantes = ids.filter((id) => !porId.has(id));
  if (faltantes.length) throw notFound(`Producto(s) inexistente(s): ${faltantes.join(', ')}.`);

  const sinStock = ids.filter((id) => porId.get(id).cantidad_disponible < pedidas.get(id));
  if (sinStock.length) {
    throw conflict(`Sin stock disponible para: ${sinStock.map((id) => porId.get(id).nombre).join(', ')}`, 'SIN_STOCK', { productos: sinStock });
  }

  const items = ids.map((id) => {
    const p = porId.get(id);
    return { id_producto: id, nombre: p.nombre, tipo_producto: p.tipo_producto, cantidad: pedidas.get(id), precio_historico: p.precio_actual };
  });
  const subtotal = items.reduce((s, i) => s + i.cantidad * i.precio_historico, 0);
  const costoEnvio = config.costoEnvio[metodo];
  const total = subtotal + costoEnvio;

  // 2) AutorizarPago(monto) — simulado
  const pago = await autorizarPago({ monto: total });
  if (!pago.aprobado) throw new HttpError(402, 'Pago rechazado por la pasarela.', 'PAGO_RECHAZADO');

  // 3) DescontarStock(): operaciones atómicas con guarda; compensa si alguna falla
  const descontados = [];
  try {
    for (const it of items) {
      const r = await col('productos').updateOne(
        { _id: it.id_producto, cantidad_disponible: { $gte: it.cantidad } },
        { $inc: { cantidad_disponible: -it.cantidad } }
      );
      if (r.modifiedCount !== 1) {
        // Otro comprador se llevó el stock entre la validación y el descuento
        await restaurarStock(descontados);
        throw conflict(`Sin stock disponible para: ${it.nombre}`, 'SIN_STOCK', { productos: [it.id_producto] });
      }
      descontados.push({ id_producto: it.id_producto, cantidad: it.cantidad });
    }

    // 4) OrdenConfirmada(): un único documento con cabecera + líneas embebidas
    const orden = {
      _id: await siguienteId('ordenes'),
      cliente: { id_usuario: req.user._id, nombre: req.user.nombre, email: req.user.email },
      fecha: new Date(),
      estado: 'pagado',
      metodo_envio: metodo,
      direccion_envio: direccion,
      telefono,
      items,
      subtotal,
      costo_envio: costoEnvio,
      total,
      pago: { metodo: 'simulado', referencia: pago.referencia, aprobado_en: new Date() },
    };
    await col('ordenes').insertOne(orden);
    return res.status(201).json({ ok: true, id_orden: orden._id, subtotal, costo_envio: costoEnvio, total, estado: 'pagado' });
  } catch (err) {
    if (!(err instanceof HttpError)) await restaurarStock(descontados);
    throw err;
  }
}));

// Historial del usuario autenticado (debe ir ANTES de "/:id")
router.get('/mias', requireAuth, asyncHandler(async (req, res) => {
  const docs = await col('ordenes').find({ 'cliente.id_usuario': req.user._id }).sort({ fecha: -1, _id: -1 }).toArray();
  res.json(docs.map(ordenDTO));
}));

router.get('/', ...soloAdmin, asyncHandler(async (req, res) => {
  const docs = await col('ordenes').find({}, { projection: { items: 0 } }).sort({ fecha: -1, _id: -1 }).toArray();
  res.json(docs.map(ordenResumenDTO));
}));

router.get('/:id', requireAuth, asyncHandler(async (req, res) => {
  const orden = await col('ordenes').findOne({ _id: idDeParametro(req.params.id) });
  if (!orden) throw notFound('Orden no encontrada.');
  if (req.user.rol !== 'administrador' && orden.cliente.id_usuario !== req.user._id) {
    throw forbidden('No tienes permiso para ver esta orden.');
  }
  res.json(ordenDTO(orden));
}));

// Un pedido «cancelado» no tiene stock reservado; en cualquier otro estado, sí.
const itemsParaStock = (orden) => (orden.items || []).map((i) => ({ id_producto: i.id_producto, cantidad: i.cantidad }));

// Cambio de estado con efecto sobre el inventario:
//   - a «cancelado»  -> devuelve el stock de TODAS las líneas del pedido (si compraron 40, vuelven 40).
//   - de «cancelado» a otro estado -> lo vuelve a descontar (con la misma guarda atómica del checkout);
//     si ya no alcanza, el pedido queda como estaba (cancelado) y se responde 409.
// El cambio se hace con updateOne({ _id, estado: <estado leído> }): si dos administradores actúan a la
// vez, solo uno gana y el stock se mueve una sola vez (el otro recibe 409 y puede reintentar).
router.put('/:id/estado', ...soloAdmin, asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  const v = nuevoValidador();
  const estado = v.enum('estado', cuerpo(req).estado, ENUMS.estado);
  v.ok();

  const orden = await col('ordenes').findOne({ _id: id });
  if (!orden) throw notFound('Orden no encontrada.');
  if (orden.estado === estado) return res.json({ ok: true, stock: 'sin_cambios' });

  const r = await col('ordenes').updateOne({ _id: id, estado: orden.estado }, { $set: { estado } });
  if (r.modifiedCount !== 1) {
    throw conflict('El pedido cambió mientras lo editabas. Actualiza la lista e inténtalo de nuevo.', 'ORDEN_MODIFICADA');
  }

  if (estado === 'cancelado') {
    await restaurarStock(itemsParaStock(orden));
    return res.json({ ok: true, stock: 'devuelto' });
  }

  if (orden.estado === 'cancelado') {
    const descontados = [];
    for (const it of itemsParaStock(orden)) {
      const d = await col('productos').updateOne(
        { _id: it.id_producto, cantidad_disponible: { $gte: it.cantidad } },
        { $inc: { cantidad_disponible: -it.cantidad } }
      );
      if (d.modifiedCount !== 1) {
        await restaurarStock(descontados);
        await col('ordenes').updateOne({ _id: id, estado }, { $set: { estado: 'cancelado' } });
        const nombre = (orden.items.find((i) => i.id_producto === it.id_producto) || {}).nombre || `producto ${it.id_producto}`;
        throw conflict(`No se puede reactivar el pedido: ya no hay stock suficiente de ${nombre}.`, 'SIN_STOCK', { productos: [it.id_producto] });
      }
      descontados.push(it);
    }
    return res.json({ ok: true, stock: 'descontado' });
  }

  res.json({ ok: true, stock: 'sin_cambios' });
}));

// Los ítems están embebidos en la orden, así que al eliminarla desaparecen con
// ella (el CASCADE de DETALLE_ORDEN en la Etapa 1 ya no necesita una regla aparte).
// Si el pedido estaba «pendiente» o «pagado» (mercadería aún no despachada) se devuelve su stock;
// «enviado» ya salió de la tienda y «cancelado» ya se devolvió al cancelarlo.
router.delete('/:id', ...soloAdmin, asyncHandler(async (req, res) => {
  const id = idDeParametro(req.params.id);
  const orden = await col('ordenes').findOne({ _id: id });
  if (!orden) throw notFound('Orden no encontrada.');
  const r = await col('ordenes').deleteOne({ _id: id });
  if (r.deletedCount === 0) throw notFound('Orden no encontrada.');
  const devolver = orden.estado === 'pendiente' || orden.estado === 'pagado';
  if (devolver) await restaurarStock(itemsParaStock(orden));
  res.json({ ok: true, stock: devolver ? 'devuelto' : 'sin_cambios' });
}));

module.exports = router;
