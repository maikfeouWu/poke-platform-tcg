// =====================================================================
// Moka Tcg — Esquema NoSQL (Etapa 2): colecciones, validación e índices
// GENERADO por `npm run docs:mongosh` (backend/scripts/export-mongosh.js). No editar a mano.
//
// Uso:  mongosh "<MONGODB_URI>" --file 01_esquema_e_indices.mongodb.js
// Es idempotente: si la colección existe, actualiza su validador (collMod) y
// asegura los índices. El servidor Node hace lo mismo al arrancar (db.js).
//
// Modelo (detalle en docs/MODELO_NOSQL.md):
//   usuarios      <- USUARIO
//   expansiones   <- EXPANSION
//   productos     <- PRODUCTO + CARTA_SINGLE + PRODUCTO_SELLADO + ACCESORIO (polimórfica)
//   ordenes       <- ORDEN_COMPRA + DETALLE_ORDEN (líneas embebidas)
//   counters      <- ids numéricos secuenciales (equivale a AUTOINCREMENT)
// =====================================================================

db = db.getSiblingDB("moka_tcg");

function aplicarEsquema(nombre, validador, indices) {
  const opciones = { validator: { $jsonSchema: validador }, validationLevel: "strict", validationAction: "error" };
  if (db.getCollectionNames().includes(nombre)) db.runCommand({ collMod: nombre, ...opciones });
  else db.createCollection(nombre, opciones);
  indices.forEach(([clave, opcionesIndice]) => db.getCollection(nombre).createIndex(clave, opcionesIndice));
}

// ---------------------------------------------------------------------
// usuarios
// ---------------------------------------------------------------------
aplicarEsquema(
  "usuarios",
  {
    bsonType: "object",
    required: ["_id", "nombre", "email", "password_hash", "rol", "creado_en"],
    properties: {
      _id: { bsonType: "number" },
      nombre: { bsonType: "string", minLength: 1, maxLength: 120 },
      email: {
        bsonType: "string",
        maxLength: 160,
        pattern: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$"
      },
      password_hash: { bsonType: "string" },
      direccion_envio: { bsonType: ["string", "null"], maxLength: 220 },
      rol: { enum: ["cliente", "administrador"] },
      creado_en: { bsonType: "date" }
    }
  },
  [[{ email: 1 }, { name: "uq_usuarios_email", unique: true }]]
);

// ---------------------------------------------------------------------
// expansiones
// ---------------------------------------------------------------------
aplicarEsquema(
  "expansiones",
  {
    bsonType: "object",
    required: ["_id", "nombre_set"],
    properties: {
      _id: { bsonType: "number" },
      nombre_set: { bsonType: "string", minLength: 1, maxLength: 120 },
      fecha_lanzamiento: { bsonType: ["date", "null"] }
    }
  },
  [[{ nombre_set: 1 }, { name: "uq_expansiones_nombre", unique: true }]]
);

// ---------------------------------------------------------------------
// productos
// ---------------------------------------------------------------------
aplicarEsquema(
  "productos",
  {
    bsonType: "object",
    required: ["_id", "nombre", "precio_actual", "cantidad_disponible", "tipo_producto"],
    properties: {
      _id: { bsonType: "number" },
      nombre: { bsonType: "string", minLength: 1, maxLength: 160 },
      precio_actual: { bsonType: "number", minimum: 1 },
      cantidad_disponible: { bsonType: "number", minimum: 0 },
      tipo_producto: { enum: ["single", "sellado", "accesorio"] },
      imagen_url: { bsonType: ["string", "null"], maxLength: 255 },
      imagen_reverso_url: { bsonType: ["string", "null"], maxLength: 255 },
      imagen_miniatura_url: { bsonType: ["string", "null"], maxLength: 255 },
      descripcion: { bsonType: ["string", "null"], maxLength: 2000 },
      precio_sugerido: { bsonType: ["number", "null"], minimum: 1 },
      descuento_coleccionista: { bsonType: "number", minimum: 0, maximum: 100 },
      condicion: { enum: ["NM", "LP", "MP", "DMG"] },
      rareza: { bsonType: "string", minLength: 1, maxLength: 30 },
      acabado: { enum: ["Foil", "Non-Foil", "Reverse"] },
      idioma: { enum: ["EN", "ES", "JP"] },
      expansion: {
        bsonType: "object",
        required: ["id_expansion", "nombre_set"],
        properties: {
          id_expansion: { bsonType: "number" },
          nombre_set: { bsonType: "string", minLength: 1, maxLength: 120 }
        }
      },
      tipo_caja: { bsonType: "string", minLength: 1, maxLength: 40 },
      tipo_accesorio: { bsonType: "string", minLength: 1, maxLength: 40 },
      marca: { bsonType: ["string", "null"], maxLength: 60 }
    },
    oneOf: [
      {
        properties: { tipo_producto: { enum: ["single"] } },
        required: ["condicion", "rareza", "acabado", "idioma", "expansion"]
      },
      {
        properties: { tipo_producto: { enum: ["sellado"] } },
        required: ["tipo_caja", "idioma"]
      },
      {
        properties: { tipo_producto: { enum: ["accesorio"] } },
        required: ["tipo_accesorio"]
      }
    ]
  },
  [
    [{ tipo_producto: 1, precio_actual: 1 }, { name: "ix_productos_tipo_precio" }],
    [{ "expansion.id_expansion": 1 }, { name: "ix_productos_expansion" }],
    [{ cantidad_disponible: 1 }, { name: "ix_productos_stock" }]
  ]
);

// ---------------------------------------------------------------------
// ordenes
// ---------------------------------------------------------------------
aplicarEsquema(
  "ordenes",
  {
    bsonType: "object",
    required: [
      "_id",
      "cliente",
      "fecha",
      "estado",
      "metodo_envio",
      "items",
      "subtotal",
      "costo_envio",
      "total"
    ],
    properties: {
      _id: { bsonType: "number" },
      cliente: {
        bsonType: "object",
        required: ["id_usuario", "nombre", "email"],
        properties: {
          id_usuario: { bsonType: "number" },
          nombre: { bsonType: "string", minLength: 1, maxLength: 120 },
          email: { bsonType: "string", minLength: 1, maxLength: 160 }
        }
      },
      fecha: { bsonType: "date" },
      estado: { enum: ["pendiente", "pagado", "enviado", "cancelado"] },
      metodo_envio: { enum: ["estandar", "retiro"] },
      direccion_envio: { bsonType: ["string", "null"], maxLength: 220 },
      telefono: { bsonType: ["string", "null"], maxLength: 30 },
      items: {
        bsonType: "array",
        minItems: 1,
        maxItems: 50,
        items: {
          bsonType: "object",
          required: ["id_producto", "nombre", "tipo_producto", "cantidad", "precio_historico"],
          properties: {
            id_producto: { bsonType: "number" },
            nombre: { bsonType: "string", minLength: 1, maxLength: 160 },
            tipo_producto: { enum: ["single", "sellado", "accesorio"] },
            cantidad: { bsonType: "number", minimum: 1 },
            precio_historico: { bsonType: "number", minimum: 1 }
          }
        }
      },
      subtotal: { bsonType: "number", minimum: 0 },
      costo_envio: { bsonType: "number", minimum: 0 },
      total: { bsonType: "number", minimum: 0 },
      pago: {
        bsonType: "object",
        properties: {
          metodo: { bsonType: "string", minLength: 1, maxLength: 30 },
          referencia: { bsonType: "string", minLength: 1, maxLength: 60 },
          aprobado_en: { bsonType: "date" }
        }
      }
    }
  },
  [
    [{ "cliente.id_usuario": 1, fecha: -1 }, { name: "ix_ordenes_cliente_fecha" }],
    [{ "items.id_producto": 1 }, { name: "ix_ordenes_producto" }],
    [{ fecha: -1 }, { name: "ix_ordenes_fecha" }]
  ]
);

// ---------------------------------------------------------------------
// Resultado
// ---------------------------------------------------------------------
db.getCollectionNames().forEach((n) => {
  print(n + ": " + db.getCollection(n).getIndexes().map((i) => i.name).join(", "));
});
