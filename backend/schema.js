// schema.js — Modelo de documentos de Moka Tcg (Etapa 2, NoSQL / MongoDB).
//
// Es la ÚNICA fuente de verdad del modelo: db.js la usa para crear las
// colecciones con validación $jsonSchema + índices, las rutas reutilizan ENUMS
// para validar la entrada, y `npm run docs:mongosh` la exporta a un script de
// mongosh (database/mongodb/01_esquema_e_indices.mongodb.js).
//
// Decisiones de modelado (detalle en docs/MODELO_NOSQL.md):
//  - PRODUCTO + CARTA_SINGLE + PRODUCTO_SELLADO + ACCESORIO  ->  colección `productos`
//    (patrón polimórfico: un campo discriminador `tipo_producto` y los atributos
//    propios de cada subtipo en el mismo documento).
//  - EXPANSION se mantiene como colección propia y se "referencia extendidamente"
//    dentro de cada single: { expansion: { id_expansion, nombre_set } }.
//  - ORDEN_COMPRA + DETALLE_ORDEN  ->  colección `ordenes` con `items` EMBEBIDOS
//    (cada ítem congela nombre y precio: precio_historico) y datos del cliente.
//  - USUARIO se mantiene en `usuarios` (ahora con password_hash).
//  - `counters` entrega ids numéricos secuenciales (equivalente a AUTOINCREMENT).

const ENUMS = {
  rol: ['cliente', 'administrador'],
  tipo_producto: ['single', 'sellado', 'accesorio'],
  condicion: ['NM', 'LP', 'MP', 'DMG'],
  acabado: ['Foil', 'Non-Foil', 'Reverse'],
  idioma: ['EN', 'ES', 'JP'],
  estado: ['pendiente', 'pagado', 'enviado', 'cancelado'],
  metodo_envio: ['estandar', 'retiro'],
};

const num = { bsonType: 'number' };
const texto = (max, min = 1) => ({ bsonType: 'string', minLength: min, maxLength: max });
const textoONulo = (max) => ({ bsonType: ['string', 'null'], maxLength: max });

const usuarios = {
  validador: {
    bsonType: 'object',
    required: ['_id', 'nombre', 'email', 'password_hash', 'rol', 'creado_en'],
    properties: {
      _id: num,
      nombre: texto(120),
      email: { bsonType: 'string', maxLength: 160, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' },
      password_hash: { bsonType: 'string' },
      direccion_envio: textoONulo(220),
      rol: { enum: ENUMS.rol },
      creado_en: { bsonType: 'date' },
    },
  },
  indices: [
    { key: { email: 1 }, options: { name: 'uq_usuarios_email', unique: true } },
  ],
};

const expansiones = {
  validador: {
    bsonType: 'object',
    required: ['_id', 'nombre_set'],
    properties: {
      _id: num,
      nombre_set: texto(120),
      fecha_lanzamiento: { bsonType: ['date', 'null'] },
    },
  },
  indices: [
    { key: { nombre_set: 1 }, options: { name: 'uq_expansiones_nombre', unique: true } },
  ],
};

const productos = {
  validador: {
    bsonType: 'object',
    required: ['_id', 'nombre', 'precio_actual', 'cantidad_disponible', 'tipo_producto'],
    properties: {
      _id: num,
      nombre: texto(160),
      precio_actual: { bsonType: 'number', minimum: 1 },
      cantidad_disponible: { bsonType: 'number', minimum: 0 },
      tipo_producto: { enum: ENUMS.tipo_producto },
      imagen_url: textoONulo(255),
      imagen_reverso_url: textoONulo(255),
      imagen_miniatura_url: textoONulo(255),
      descripcion: textoONulo(2000),
      precio_sugerido: { bsonType: ['number', 'null'], minimum: 1 },
      descuento_coleccionista: { bsonType: 'number', minimum: 0, maximum: 100 },
      // --- atributos de single
      condicion: { enum: ENUMS.condicion },
      rareza: texto(30),
      acabado: { enum: ENUMS.acabado },
      idioma: { enum: ENUMS.idioma },
      expansion: {
        bsonType: 'object',
        required: ['id_expansion', 'nombre_set'],
        properties: { id_expansion: num, nombre_set: texto(120) },
      },
      // --- atributos de sellado
      tipo_caja: texto(40),
      // --- atributos de accesorio
      tipo_accesorio: texto(40),
      marca: textoONulo(60),
    },
    // Cada subtipo exige sus propios campos (equivale a las tablas hijas).
    oneOf: [
      {
        properties: { tipo_producto: { enum: ['single'] } },
        required: ['condicion', 'rareza', 'acabado', 'idioma', 'expansion'],
      },
      {
        properties: { tipo_producto: { enum: ['sellado'] } },
        required: ['tipo_caja', 'idioma'],
      },
      {
        properties: { tipo_producto: { enum: ['accesorio'] } },
        required: ['tipo_accesorio'],
      },
    ],
  },
  indices: [
    { key: { tipo_producto: 1, precio_actual: 1 }, options: { name: 'ix_productos_tipo_precio' } },
    { key: { 'expansion.id_expansion': 1 }, options: { name: 'ix_productos_expansion' } },
    { key: { cantidad_disponible: 1 }, options: { name: 'ix_productos_stock' } },
  ],
};

const ordenes = {
  validador: {
    bsonType: 'object',
    required: ['_id', 'cliente', 'fecha', 'estado', 'metodo_envio', 'items', 'subtotal', 'costo_envio', 'total'],
    properties: {
      _id: num,
      cliente: {
        bsonType: 'object',
        required: ['id_usuario', 'nombre', 'email'],
        properties: { id_usuario: num, nombre: texto(120), email: texto(160) },
      },
      fecha: { bsonType: 'date' },
      estado: { enum: ENUMS.estado },
      metodo_envio: { enum: ENUMS.metodo_envio },
      direccion_envio: textoONulo(220),
      telefono: textoONulo(30),
      items: {
        bsonType: 'array',
        minItems: 1,
        maxItems: 50,
        items: {
          bsonType: 'object',
          required: ['id_producto', 'nombre', 'tipo_producto', 'cantidad', 'precio_historico'],
          properties: {
            id_producto: num,
            nombre: texto(160),
            tipo_producto: { enum: ENUMS.tipo_producto },
            cantidad: { bsonType: 'number', minimum: 1 },
            precio_historico: { bsonType: 'number', minimum: 1 },
          },
        },
      },
      subtotal: { bsonType: 'number', minimum: 0 },
      costo_envio: { bsonType: 'number', minimum: 0 },
      total: { bsonType: 'number', minimum: 0 },
      pago: {
        bsonType: 'object',
        properties: { metodo: texto(30), referencia: texto(60), aprobado_en: { bsonType: 'date' } },
      },
    },
  },
  indices: [
    { key: { 'cliente.id_usuario': 1, fecha: -1 }, options: { name: 'ix_ordenes_cliente_fecha' } },
    { key: { 'items.id_producto': 1 }, options: { name: 'ix_ordenes_producto' } },
    { key: { fecha: -1 }, options: { name: 'ix_ordenes_fecha' } },
  ],
};

// Nombre de colección -> definición (orden de creación)
const COLECCIONES = { usuarios, expansiones, productos, ordenes };

module.exports = { ENUMS, COLECCIONES };
