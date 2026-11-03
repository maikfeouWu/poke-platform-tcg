// seed/documentos.js — Arma los documentos de ejemplo (usuarios, productos, órdenes...)
// SIN tocar la base de datos. Lo usan:
//   - seed/sembrar.js            -> los inserta en MongoDB (npm run seed)
//   - scripts/export-mongosh.js  -> los escribe como script de mongosh (database/mongodb/02_...)
//
// Aquí ocurre la transformación relacional -> documentos de los datos de ejemplo:
//   - la expansión de cada single se copia dentro del producto (referencia extendida)
//   - las líneas de cada orden se embeben en la orden con nombre y precio congelados
//   - el total se calcula desde las líneas (subtotal + envío)

const bcrypt = require('bcryptjs');
const config = require('../config');
const datos = require('./datos');

// `claves` permite fijar las contraseñas de ejemplo (el exportador de mongosh usa siempre las
// documentadas, para no filtrar a un archivo del repositorio la clave real de un .env).
async function construirDocumentos({ ahora = new Date(), rondas = config.bcryptRounds, claves = {} } = {}) {
  // Usuarios (las contraseñas de ejemplo se guardan hasheadas con bcrypt)
  const usuarios = [];
  for (const u of datos.usuarios) {
    const clave = u.rol === 'administrador'
      ? (claves.administrador ?? config.seedAdminPassword)
      : (claves.cliente ?? config.seedClientPassword);
    usuarios.push({ ...u, password_hash: await bcrypt.hash(clave, rondas), creado_en: ahora });
  }

  const expansiones = datos.expansiones;
  const expPorId = new Map(expansiones.map((e) => [e._id, e]));

  // Productos: un documento por producto (patrón polimórfico)
  const productos = [
    ...datos.singles.map(({ id_expansion, ...resto }) => ({
      ...resto,
      tipo_producto: 'single',
      expansion: { id_expansion, nombre_set: expPorId.get(id_expansion).nombre_set },
    })),
    ...datos.sellados.map((p) => ({ ...p, tipo_producto: 'sellado' })),
    ...datos.accesorios.map((p) => ({ ...p, tipo_producto: 'accesorio' })),
  ];
  const prodPorId = new Map(productos.map((p) => [p._id, p]));
  const usrPorId = new Map(usuarios.map((u) => [u._id, u]));

  // Órdenes: ítems embebidos con precio congelado
  const ordenes = datos.ordenes.map((o) => {
    const items = o.items.map((i) => {
      const p = prodPorId.get(i.id_producto);
      return { id_producto: p._id, nombre: p.nombre, tipo_producto: p.tipo_producto, cantidad: i.cantidad, precio_historico: p.precio_actual };
    });
    const subtotal = items.reduce((s, i) => s + i.cantidad * i.precio_historico, 0);
    const costo_envio = config.costoEnvio[o.metodo_envio];
    const u = usrPorId.get(o.id_usuario);
    return {
      _id: o._id,
      cliente: { id_usuario: u._id, nombre: u.nombre, email: u.email },
      fecha: o.fecha,
      estado: o.estado,
      metodo_envio: o.metodo_envio,
      direccion_envio: u.direccion_envio,
      items,
      subtotal,
      costo_envio,
      total: subtotal + costo_envio,
      pago: { metodo: 'simulado', referencia: `SIM-${String(o._id).padStart(6, '0')}`, aprobado_en: o.fecha },
    };
  });

  // Contadores para que los próximos ids continúen la secuencia
  const maximo = (docs) => Math.max(...docs.map((d) => d._id));
  const contadores = {
    usuarios: maximo(usuarios),
    expansiones: maximo(expansiones),
    productos: maximo(productos),
    ordenes: maximo(ordenes),
  };

  return { usuarios, expansiones, productos, ordenes, contadores };
}

module.exports = { construirDocumentos };
