// consultas/nosql.js — Las 13 consultas de la Etapa 1 (SQL) convertidas a MongoDB.
//
// Cada consulta se describe UNA sola vez, como datos: colección, método y argumentos.
// De esa descripción salen dos cosas:
//   - ejecutar(db, op, params)  la corre con el driver oficial; scripts/verificar-consultas.js
//                               la usa para comprobar que da lo mismo que el SQL original.
//   - aMongosh(op)              genera el texto para mongosh que aparece en
//                               database/mongodb/03_consultas.mongodb.js y docs/CONSULTAS_NOSQL.md.
// Así lo que se documenta es exactamente lo que se probó.
//
// Los parámetros (:id_usuario en SQL) se escriben con P('id_usuario'); PN() es el negativo.

class Param {
  constructor(nombre, negado = false) {
    this.nombre = nombre;
    this.negado = negado;
  }
}
const P = (nombre) => new Param(nombre);
const PN = (nombre) => new Param(nombre, true);

// --- Filtro de la consulta 3 (catálogo de singles) -----------------------------
// En SQL los filtros opcionales se simulaban con COALESCE(:param, columna). En
// MongoDB basta con NO incluir en el documento-filtro los que el usuario no eligió.
function filtroCatalogo({ id_expansion, rareza, idioma, condicion, acabado, precio_min, precio_max } = {}) {
  const filtro = { tipo_producto: 'single' };
  if (id_expansion != null) filtro['expansion.id_expansion'] = id_expansion;
  if (rareza) filtro.rareza = rareza;
  if (idioma) filtro.idioma = idioma;
  if (condicion) filtro.condicion = condicion;
  if (acabado) filtro.acabado = acabado;
  if (precio_min != null || precio_max != null) {
    filtro.precio_actual = {};
    if (precio_min != null) filtro.precio_actual.$gte = precio_min;
    if (precio_max != null) filtro.precio_actual.$lte = precio_max;
  }
  return filtro;
}

const PROYECCION_CATALOGO = {
  nombre: 1, precio_actual: 1, cantidad_disponible: 1, condicion: 1, rareza: 1, acabado: 1, idioma: 1, 'expansion.nombre_set': 1,
};

// --- Las 13 consultas ----------------------------------------------------------
// `ejemplo` son los parámetros usados al documentar y al verificar.
const consultas = [
  {
    n: 1,
    tipo: 'ALTER',
    titulo: 'Agregar la columna descuento_coleccionista a PRODUCTO',
    nota: 'MongoDB no necesita ALTER TABLE: un documento puede traer campos nuevos sin migrar la colección. Para que los productos que ya existían queden con el valor por defecto (DEFAULT 0) se recorre la colección con updateMany; el validador $jsonSchema ya declara el campo como opcional (ver 01_esquema_e_indices.mongodb.js).',
    ejemplo: {},
    operaciones: () => [
      { coleccion: 'productos', metodo: 'updateMany', args: [{ descuento_coleccionista: { $exists: false } }, { $set: { descuento_coleccionista: 0 } }] },
    ],
  },
  {
    n: 2,
    tipo: 'ALTER',
    titulo: 'Agregar la columna metodo_envio a ORDEN_COMPRA',
    nota: 'Mismo caso que la consulta 1: updateMany rellena el valor por defecto \'estandar\' solo en las órdenes que no tienen el campo.',
    ejemplo: {},
    operaciones: () => [
      { coleccion: 'ordenes', metodo: 'updateMany', args: [{ metodo_envio: { $exists: false } }, { $set: { metodo_envio: 'estandar' } }] },
    ],
  },
  {
    n: 3,
    tipo: 'SELECT',
    titulo: 'Catálogo de singles con filtros (usada en GET /api/productos)',
    nota: 'Se eliminan los dos JOIN (PRODUCTO-CARTA_SINGLE-EXPANSION): los atributos del single viven en el mismo documento y el nombre del set va copiado en `expansion` (referencia extendida). Los filtros opcionales ya no necesitan COALESCE: solo se incluyen en el filtro los que el usuario eligió. El índice ix_productos_tipo_precio sirve el filtro por tipo y el orden por precio.',
    ejemplo: { id_expansion: 2, rareza: 'EX', idioma: 'EN', precio_max: 90000 },
    operaciones: (p) => [
      { coleccion: 'productos', metodo: 'find', args: [filtroCatalogo(p), PROYECCION_CATALOGO], cursor: [['sort', { precio_actual: 1 }]] },
    ],
  },
  {
    n: 4,
    tipo: 'SELECT',
    titulo: 'Historial de compras de un usuario (JOIN triple en SQL)',
    nota: 'Las líneas de la orden están embebidas, así que el JOIN USUARIO-ORDEN_COMPRA-DETALLE_ORDEN-PRODUCTO desaparece: un simple find por cliente.id_usuario ya devuelve cada orden con sus líneas (es lo que usa GET /api/ordenes/mias). Para obtener filas planas como en SQL se usa $unwind. El nombre del producto es el que tenía al comprar (se congela igual que el precio). El índice ix_ordenes_cliente_fecha cubre el filtro y el orden.',
    ejemplo: { id_usuario: 1 },
    operaciones: () => [
      {
        coleccion: 'ordenes',
        metodo: 'aggregate',
        args: [[
          { $match: { 'cliente.id_usuario': P('id_usuario') } },
          { $unwind: '$items' },
          {
            $project: {
              _id: 0,
              cliente: '$cliente.nombre',
              id_orden: '$_id',
              fecha: 1,
              estado: 1,
              producto: '$items.nombre',
              cantidad: '$items.cantidad',
              precio_historico: '$items.precio_historico',
            },
          },
          { $sort: { fecha: -1 } },
        ]],
      },
    ],
  },
  {
    n: 5,
    tipo: 'SELECT',
    titulo: 'Stock crítico por tipo de producto',
    nota: 'Equivalente directo (sin JOIN). El índice ix_productos_stock resuelve el filtro y el orden.',
    ejemplo: {},
    operaciones: () => [
      {
        coleccion: 'productos',
        metodo: 'find',
        args: [{ cantidad_disponible: { $lte: 3 } }, { _id: 0, nombre: 1, tipo_producto: 1, cantidad_disponible: 1 }],
        cursor: [['sort', { cantidad_disponible: 1 }]],
      },
    ],
  },
  {
    n: 6,
    tipo: 'UPDATE',
    titulo: 'Descontar stock tras confirmar el pago (paso DescontarStock del checkout)',
    nota: 'La guarda `cantidad_disponible >= :cantidad` del WHERE pasa al filtro del updateOne y $inc hace el descuento. MongoDB aplica la operación de forma atómica sobre un documento: si dos compradores llegan a la vez, solo uno cumple la guarda (modifiedCount 0 = sin stock).',
    ejemplo: { id_producto: 9, cantidad: 3 },
    operaciones: () => [
      { coleccion: 'productos', metodo: 'updateOne', args: [{ _id: P('id_producto'), cantidad_disponible: { $gte: P('cantidad') } }, { $inc: { cantidad_disponible: PN('cantidad') } }] },
    ],
  },
  {
    n: 7,
    tipo: 'UPDATE',
    titulo: 'Actualizar el estado de un pedido (mantenedor Administrador)',
    nota: 'Equivalente directo con $set.',
    ejemplo: { id_orden: 1, nuevo_estado: 'enviado' },
    operaciones: () => [
      { coleccion: 'ordenes', metodo: 'updateOne', args: [{ _id: P('id_orden') }, { $set: { estado: P('nuevo_estado') } }] },
    ],
  },
  {
    n: 8,
    tipo: 'INSERT',
    titulo: 'Crear la orden de compra (cabecera + líneas del checkout)',
    nota: 'En SQL la cabecera (ORDEN_COMPRA) y las líneas (DETALLE_ORDEN) eran dos INSERT en dos tablas. En MongoDB la orden es UN documento con `items` embebidos: una sola operación, que además es atómica. Cada línea guarda nombre y precio_historico (precio congelado) y el cliente se copia en `cliente` para no consultar USUARIO al listar pedidos. El _id numérico lo entrega la colección counters (equivale a AUTOINCREMENT).',
    ejemplo: {
      id_orden: 2,
      id_usuario: 1,
      nombre_cliente: 'Valentina Rojas Muñoz',
      email_cliente: 'valentina.rojas@mail.com',
      fecha: new Date('2025-07-01T10:00:00Z'),
      metodo_envio: 'estandar',
      direccion_envio: 'Av. Providencia 1650, depto. 402, Providencia',
      subtotal: 58800,
      costo_envio: 4990,
      total: 63790,
    },
    operaciones: () => [
      {
        coleccion: 'ordenes',
        metodo: 'insertOne',
        args: [{
          _id: P('id_orden'),
          cliente: { id_usuario: P('id_usuario'), nombre: P('nombre_cliente'), email: P('email_cliente') },
          fecha: P('fecha'),
          estado: 'pendiente',
          metodo_envio: P('metodo_envio'),
          direccion_envio: P('direccion_envio'),
          items: [{ id_producto: 4, nombre: 'Pikachu VMAX #044', tipo_producto: 'single', cantidad: 2, precio_historico: 29400 }],
          subtotal: P('subtotal'),
          costo_envio: P('costo_envio'),
          total: P('total'),
        }],
      },
    ],
  },
  {
    n: 9,
    tipo: 'INSERT',
    titulo: 'Agregar una línea de detalle a una orden (congela el precio)',
    nota: 'Agregar una línea equivale a un $push sobre el arreglo `items` de la orden. Como el subtotal y el total viven en el mismo documento, se actualizan en la misma operación con $inc (en SQL eran una fila nueva y, aparte, un UPDATE del total).',
    ejemplo: { id_orden: 2, id_producto: 9, nombre: 'Pidgey #016/091', tipo_producto: 'single', cantidad: 3, precio_historico: 490, monto: 1470 },
    operaciones: () => [
      {
        coleccion: 'ordenes',
        metodo: 'updateOne',
        args: [
          { _id: P('id_orden') },
          {
            $push: { items: { id_producto: P('id_producto'), nombre: P('nombre'), tipo_producto: P('tipo_producto'), cantidad: P('cantidad'), precio_historico: P('precio_historico') } },
            $inc: { subtotal: P('monto'), total: P('monto') },
          },
        ],
      },
    ],
  },
  {
    n: 10,
    tipo: 'INSERT',
    titulo: 'Alta de un nuevo producto (mantenedor Productos)',
    nota: 'PRODUCTO y su tabla hija (CARTA_SINGLE / PRODUCTO_SELLADO / ACCESORIO) eran dos INSERT; con el patrón polimórfico es un solo documento con el campo discriminador `tipo_producto` y los atributos de su subtipo. El validador $jsonSchema (oneOf) exige los campos propios de cada subtipo.',
    ejemplo: {
      id_producto: 18,
      nombre: 'Dragon Shield Matte (100 fundas)',
      precio_actual: 14900,
      cantidad_disponible: 25,
      tipo_producto: 'accesorio',
      imagen_url: 'https://placehold.co/400x560/1b1b23/cf9d40?text=Fundas',
      descripcion: 'Fundas mate de 100 unidades, tamaño estándar.',
      precio_sugerido: 15500,
      tipo_accesorio: 'Fundas',
      marca: 'Dragon Shield',
    },
    operaciones: () => [
      {
        coleccion: 'productos',
        metodo: 'insertOne',
        args: [{
          _id: P('id_producto'),
          nombre: P('nombre'),
          precio_actual: P('precio_actual'),
          cantidad_disponible: P('cantidad_disponible'),
          tipo_producto: P('tipo_producto'),
          imagen_url: P('imagen_url'),
          descripcion: P('descripcion'),
          precio_sugerido: P('precio_sugerido'),
          tipo_accesorio: P('tipo_accesorio'),
          marca: P('marca'),
        }],
      },
    ],
  },
  {
    n: 11,
    tipo: 'DELETE',
    titulo: 'Eliminar un usuario sin órdenes asociadas',
    nota: 'MongoDB no tiene claves foráneas, así que el ON DELETE RESTRICT de SQL se aplica en la aplicación: primero se cuentan las órdenes del usuario y solo si son 0 se ejecuta deleteOne (así lo hace routes/usuarios.js, que responde 409 si hay órdenes).',
    ejemplo: { id_usuario: 2 },
    operaciones: () => [
      { coleccion: 'ordenes', metodo: 'countDocuments', args: [{ 'cliente.id_usuario': P('id_usuario') }], comentario: 'Debe dar 0; si no, la aplicación se niega a eliminar (equivale a RESTRICT).' },
      { coleccion: 'usuarios', metodo: 'deleteOne', args: [{ _id: P('id_usuario') }] },
    ],
  },
  {
    n: 12,
    tipo: 'DELETE',
    titulo: 'Eliminar una orden de compra errónea (CASCADE a sus detalles)',
    nota: 'El ON DELETE CASCADE de DETALLE_ORDEN ya no hace falta: las líneas están dentro del documento de la orden, así que desaparecen con ella en una sola operación.',
    ejemplo: { id_orden: 1 },
    operaciones: () => [
      { coleccion: 'ordenes', metodo: 'deleteOne', args: [{ _id: P('id_orden') }] },
    ],
  },
  {
    n: 13,
    tipo: 'DROP',
    titulo: 'Eliminar la tabla de staging de precios de mercado',
    nota: 'drop() elimina la colección con sus índices. Si no existe devuelve false (equivale al IF EXISTS de SQL).',
    ejemplo: {},
    operaciones: () => [
      { coleccion: 'staging_precios_mercado', metodo: 'drop', args: [] },
    ],
  },
];

// --- Sustitución de parámetros y ejecución ----------------------------------------
function sustituir(valor, params) {
  if (valor instanceof Param) {
    if (!(valor.nombre in params)) throw new Error(`Falta el parámetro "${valor.nombre}".`);
    return valor.negado ? -params[valor.nombre] : params[valor.nombre];
  }
  if (Array.isArray(valor)) return valor.map((v) => sustituir(v, params));
  if (valor && typeof valor === 'object' && !(valor instanceof Date)) {
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, sustituir(v, params)]));
  }
  return valor;
}

// Ejecuta una operación con el driver de Node.js. Devuelve filas (find/aggregate) o el resultado del método.
async function ejecutar(db, op, params = {}) {
  const args = sustituir(op.args, params);
  const coleccion = db.collection(op.coleccion);

  if (op.metodo === 'drop') {
    try {
      return await coleccion.drop();
    } catch (err) {
      if (err.code === 26) return false; // NamespaceNotFound: la colección no existía
      throw err;
    }
  }
  // En mongosh el 2.º argumento de find() es la proyección; en el driver va dentro de { projection }.
  let resultado = op.metodo === 'find'
    ? coleccion.find(args[0], args[1] ? { projection: args[1] } : {})
    : coleccion[op.metodo](...args);
  for (const [metodo, ...resto] of op.cursor || []) resultado = resultado[metodo](...sustituir(resto, params));
  return resultado && typeof resultado.toArray === 'function' ? resultado.toArray() : resultado;
}

// --- Generación del texto para mongosh --------------------------------------------
const IDENTIFICADOR = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function envolver(abre, items, cierra, nivel, conEspacios) {
  const linea = conEspacios ? `${abre} ${items.join(', ')} ${cierra}` : `${abre}${items.join(', ')}${cierra}`;
  if (linea.length <= 78 && !linea.includes('\n')) return linea;
  const sangria = '  '.repeat(nivel + 1);
  return `${abre}\n${items.map((i) => sangria + i).join(',\n')}\n${'  '.repeat(nivel)}${cierra}`;
}

function aShell(valor, nivel = 0) {
  if (valor instanceof Param) return valor.negado ? `-${valor.nombre}` : valor.nombre;
  if (valor === null || valor === undefined) return 'null';
  if (valor instanceof Date) return `ISODate("${valor.toISOString()}")`;
  if (typeof valor === 'string') return JSON.stringify(valor);
  if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor);
  if (Array.isArray(valor)) {
    if (!valor.length) return '[]';
    return envolver('[', valor.map((v) => aShell(v, nivel + 1)), ']', nivel, false);
  }
  const items = Object.entries(valor).map(([k, v]) => {
    // { fecha: fecha } se escribe { fecha } (propiedad abreviada de JavaScript)
    if (v instanceof Param && !v.negado && v.nombre === k && IDENTIFICADOR.test(k)) return k;
    return `${IDENTIFICADOR.test(k) ? k : JSON.stringify(k)}: ${aShell(v, nivel + 1)}`;
  });
  return items.length ? envolver('{', items, '}', nivel, true) : '{}';
}

// db.productos.find({...}, {...}).sort({...})
function aMongosh(op) {
  const base = `db.${op.coleccion}.${op.metodo}(`;
  const args = op.args.map((a) => aShell(a, 0));
  const unaLinea = `${base}${args.join(', ')})`;
  let texto;
  if (!args.length) texto = `${base})`;
  else if (unaLinea.length <= 78 && !unaLinea.includes('\n')) texto = unaLinea;
  else if (args.length === 1) texto = `${base}${args[0]})`; // insertOne({ ... }) / aggregate([ ... ])
  else texto = `${base}\n${args.map((a) => '  ' + a.replace(/\n/g, '\n  ')).join(',\n')}\n)`;
  for (const [metodo, ...resto] of op.cursor || []) texto += `.${metodo}(${resto.map((a) => aShell(a, 0)).join(', ')})`;
  return texto;
}

// Nombres de los parámetros usados por una consulta, en orden de aparición
function nombresDeParametros(valor, encontrados = []) {
  if (valor instanceof Param) {
    if (!encontrados.includes(valor.nombre)) encontrados.push(valor.nombre);
  } else if (Array.isArray(valor)) {
    valor.forEach((v) => nombresDeParametros(v, encontrados));
  } else if (valor && typeof valor === 'object' && !(valor instanceof Date)) {
    Object.values(valor).forEach((v) => nombresDeParametros(v, encontrados));
  }
  return encontrados;
}

// Texto completo de una consulta: `const` de ejemplo para cada parámetro + las operaciones.
function textoConsulta(consulta) {
  const ops = consulta.operaciones(consulta.ejemplo);
  const nombres = nombresDeParametros(ops.map((o) => o.args));
  const lineas = nombres.map((nombre) => `const ${nombre} = ${aShell(consulta.ejemplo[nombre])};`);
  if (lineas.length) lineas.push('');
  ops.forEach((op) => {
    if (op.comentario) lineas.push(`// ${op.comentario}`);
    lineas.push(`${aMongosh(op)};`);
  });
  return lineas.join('\n');
}

module.exports = { consultas, ejecutar, aMongosh, aShell, textoConsulta, filtroCatalogo, P, PN, Param };
