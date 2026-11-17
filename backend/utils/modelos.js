// utils/modelos.js — Conversión de documentos MongoDB -> JSON de la API.
// La API conserva los nombres de campo de la Etapa 1 (id_producto, id_usuario,
// id_orden, nombre_set, ...) aunque en MongoDB el identificador se guarde en _id.

const fechaISO = (d) => (d instanceof Date ? d.toISOString() : d ?? null);
const soloFecha = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ?? null);

function productoDTO(p) {
  const base = {
    id_producto: p._id,
    nombre: p.nombre,
    tipo_producto: p.tipo_producto,
    precio_actual: p.precio_actual,
    cantidad_disponible: p.cantidad_disponible,
    imagen_url: p.imagen_url ?? null,
    imagen_reverso_url: p.imagen_reverso_url ?? null,
    imagen_miniatura_url: p.imagen_miniatura_url ?? null,
    descripcion: p.descripcion ?? null,
    precio_sugerido: p.precio_sugerido ?? null,
  };
  if (p.tipo_producto === 'single') {
    return {
      ...base,
      condicion: p.condicion,
      rareza: p.rareza,
      acabado: p.acabado,
      idioma: p.idioma,
      id_expansion: p.expansion ? p.expansion.id_expansion : null,
      nombre_set: p.expansion ? p.expansion.nombre_set : null,
    };
  }
  if (p.tipo_producto === 'sellado') {
    return { ...base, tipo_caja: p.tipo_caja, idioma: p.idioma };
  }
  return { ...base, tipo_accesorio: p.tipo_accesorio, marca: p.marca ?? null };
}

function expansionDTO(e) {
  return { id_expansion: e._id, nombre_set: e.nombre_set, fecha_lanzamiento: soloFecha(e.fecha_lanzamiento) };
}

// Nunca incluye password_hash.
function usuarioDTO(u) {
  return {
    id_usuario: u._id,
    nombre: u.nombre,
    email: u.email,
    direccion_envio: u.direccion_envio ?? null,
    rol: u.rol,
    creado_en: fechaISO(u.creado_en),
  };
}

function ordenResumenDTO(o) {
  return {
    id_orden: o._id,
    fecha: fechaISO(o.fecha),
    estado: o.estado,
    metodo_envio: o.metodo_envio,
    total: o.total,
    cliente: o.cliente ? o.cliente.nombre : null,
    id_usuario: o.cliente ? o.cliente.id_usuario : null,
    cliente_email: o.cliente ? o.cliente.email : null,
  };
}

function ordenDTO(o) {
  return {
    ...ordenResumenDTO(o),
    direccion_envio: o.direccion_envio ?? null,
    telefono: o.telefono ?? null,
    subtotal: o.subtotal,
    costo_envio: o.costo_envio,
    items: (o.items || []).map((i) => ({
      id_producto: i.id_producto,
      nombre: i.nombre,
      tipo_producto: i.tipo_producto,
      cantidad: i.cantidad,
      precio_historico: i.precio_historico,
    })),
    pago: o.pago
      ? { metodo: o.pago.metodo, referencia: o.pago.referencia, aprobado_en: fechaISO(o.pago.aprobado_en) }
      : null,
  };
}

module.exports = { productoDTO, expansionDTO, usuarioDTO, ordenResumenDTO, ordenDTO, fechaISO };
