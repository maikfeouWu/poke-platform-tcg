// =====================================================================
// Moka Tcg — Datos de ejemplo (Etapa 2, MongoDB)
// GENERADO por `npm run docs:mongosh` (backend/scripts/export-mongosh.js). No editar a mano.
//
// Equivale a database/relacional/02_seed.sql. También se cargan con `npm run seed`.
// Contraseñas de ejemplo: administrador "Admin123!", cliente "Cliente123!"
// (guardadas con bcrypt; cámbialas en cualquier despliegue real).
//
// ATENCIÓN: borra el contenido actual de estas colecciones antes de insertar.
// Ejecútalo solo en una base de pruebas.
// =====================================================================

db = db.getSiblingDB("moka_tcg");

["usuarios", "expansiones", "productos", "ordenes", "counters"].forEach((n) => db.getCollection(n).deleteMany({}));

db.usuarios.insertMany([
  {
    _id: 1,
    nombre: "Valentina Rojas Muñoz",
    email: "valentina.rojas@mail.com",
    direccion_envio: "Av. Providencia 1650, depto. 402, Providencia",
    rol: "cliente",
    password_hash: "$2b$10$vV1Z2LiBIZsYhUD4P9cB7OMPVltUHlg.RLVblTEXmT16jOURr1MBW",
    creado_en: ISODate("2025-06-01T12:00:00.000Z")
  },
  {
    _id: 2,
    nombre: "Etienne Araya",
    email: "etienne.admin@mokatcg.cl",
    direccion_envio: "Bodega Central, Viña del Mar",
    rol: "administrador",
    password_hash: "$2b$10$LAh87qxYvjtu9r2jElkJ0.THeu.7DgAz.HELM94k4XD/wkBONuWmu",
    creado_en: ISODate("2025-06-01T12:00:00.000Z")
  }
]);

db.expansiones.insertMany([
  {
    _id: 1,
    nombre_set: "Obsidiana Llameante",
    fecha_lanzamiento: ISODate("2023-08-11T00:00:00.000Z")
  },
  {
    _id: 2,
    nombre_set: "Fuerzas Paradójicas",
    fecha_lanzamiento: ISODate("2024-03-22T00:00:00.000Z")
  },
  {
    _id: 3,
    nombre_set: "Evoluciones Prismáticas",
    fecha_lanzamiento: ISODate("2025-01-17T00:00:00.000Z")
  },
  {
    _id: 4,
    nombre_set: "Escarlata y Púrpura Base",
    fecha_lanzamiento: ISODate("2023-03-31T00:00:00.000Z")
  }
]);

db.productos.insertMany([
  {
    _id: 1,
    nombre: "Charizard ex #199/165",
    precio_actual: 78500,
    cantidad_disponible: 6,
    imagen_url: "https://placehold.co/400x560/c1443b/f1ead9?text=Charizard+ex",
    descripcion: "Carta especial de la expansión Obsidiana Llameante. Ilustración a página completa, muy buscada por coleccionistas.",
    precio_sugerido: 81200,
    condicion: "NM",
    rareza: "EX",
    acabado: "Foil",
    idioma: "EN",
    tipo_producto: "single",
    expansion: { id_expansion: 1, nombre_set: "Obsidiana Llameante" }
  },
  {
    _id: 2,
    nombre: "Gardevoir ex #86",
    precio_actual: 46900,
    cantidad_disponible: 11,
    imagen_url: "https://placehold.co/400x560/4fb8ac/14141a?text=Gardevoir+ex",
    descripcion: "Pieza clave para mazos de sicoataque en formato estándar.",
    precio_sugerido: 45600,
    condicion: "NM",
    rareza: "EX",
    acabado: "Foil",
    idioma: "EN",
    tipo_producto: "single",
    expansion: { id_expansion: 2, nombre_set: "Fuerzas Paradójicas" }
  },
  {
    _id: 3,
    nombre: "Umbreon VMAX (Alt Art) #095",
    precio_actual: 312000,
    cantidad_disponible: 2,
    imagen_url: "https://placehold.co/400x560/23232e/cf9d40?text=Umbreon+VMAX",
    descripcion: "Alternate art de altísima demanda, tirada limitada en Evoluciones Prismáticas.",
    precio_sugerido: 328500,
    condicion: "MP",
    rareza: "Alt Art",
    acabado: "Reverse",
    idioma: "JP",
    tipo_producto: "single",
    expansion: { id_expansion: 3, nombre_set: "Evoluciones Prismáticas" }
  },
  {
    _id: 4,
    nombre: "Pikachu VMAX #044",
    precio_actual: 29400,
    cantidad_disponible: 15,
    imagen_url: "https://placehold.co/400x560/cf9d40/14141a?text=Pikachu+VMAX",
    descripcion: "Ideal para empezar una colección de la mascota de la franquicia.",
    precio_sugerido: 27900,
    condicion: "NM",
    rareza: "Full Art",
    acabado: "Non-Foil",
    idioma: "EN",
    tipo_producto: "single",
    expansion: { id_expansion: 1, nombre_set: "Obsidiana Llameante" }
  },
  {
    _id: 5,
    nombre: "Lugia VSTAR (Alt Art) #188",
    precio_actual: 187300,
    cantidad_disponible: 3,
    imagen_url: "https://placehold.co/400x560/1b1b23/e9e4d6?text=Lugia+VSTAR",
    descripcion: "Carta insignia de Escarlata y Púrpura Base, altísima demanda competitiva.",
    precio_sugerido: 195000,
    condicion: "DMG",
    rareza: "Alt Art",
    acabado: "Foil",
    idioma: "JP",
    tipo_producto: "single",
    expansion: { id_expansion: 4, nombre_set: "Escarlata y Púrpura Base" }
  },
  {
    _id: 6,
    nombre: "Mew ex (Gold) #232",
    precio_actual: 142000,
    cantidad_disponible: 4,
    imagen_url: "https://placehold.co/400x560/cf9d40/1b1b23?text=Mew+ex",
    descripcion: "Versión dorada especial, número secreto de colección.",
    precio_sugerido: 149900,
    condicion: "NM",
    rareza: "Hyper Rare",
    acabado: "Foil",
    idioma: "EN",
    tipo_producto: "single",
    expansion: { id_expansion: 1, nombre_set: "Obsidiana Llameante" }
  },
  {
    _id: 7,
    nombre: "Rayquaza VMAX (Alt Art) #111",
    precio_actual: 264800,
    cantidad_disponible: 1,
    imagen_url: "https://placehold.co/400x560/4fb8ac/1b1b23?text=Rayquaza+VMAX",
    descripcion: "Una de las alternate art más cotizadas de Fuerzas Paradójicas.",
    precio_sugerido: 271000,
    condicion: "NM",
    rareza: "Alt Art",
    acabado: "Foil",
    idioma: "EN",
    tipo_producto: "single",
    expansion: { id_expansion: 2, nombre_set: "Fuerzas Paradójicas" }
  },
  {
    _id: 8,
    nombre: "Giratina VSTAR (Alt Art) #131",
    precio_actual: 298500,
    cantidad_disponible: 0,
    imagen_url: "https://placehold.co/400x560/23232e/c1443b?text=Giratina+VSTAR",
    descripcion: "Pieza de vitrina, tirada muy limitada.",
    precio_sugerido: 305500,
    condicion: "NM",
    rareza: "Alt Art",
    acabado: "Foil",
    idioma: "ES",
    tipo_producto: "single",
    expansion: { id_expansion: 3, nombre_set: "Evoluciones Prismáticas" }
  },
  {
    _id: 9,
    nombre: "Pidgey #016/091",
    precio_actual: 490,
    cantidad_disponible: 40,
    imagen_url: "https://placehold.co/400x560/1b1b23/e7e0f2?text=Pidgey",
    descripcion: "Carta común de relleno, ideal para completar la colección base.",
    precio_sugerido: 450,
    condicion: "NM",
    rareza: "Comunes",
    acabado: "Non-Foil",
    idioma: "EN",
    tipo_producto: "single",
    expansion: { id_expansion: 2, nombre_set: "Fuerzas Paradójicas" }
  },
  {
    _id: 10,
    nombre: "Pikachu Promo (Liga de Entrenadores)",
    precio_actual: 12900,
    cantidad_disponible: 7,
    imagen_url: "https://placehold.co/400x560/733C9E/ffffff?text=Pikachu+Promo",
    descripcion: "Carta promocional de torneo, no se vende en sobres — solo se entrega en eventos oficiales.",
    precio_sugerido: 13500,
    condicion: "NM",
    rareza: "Promo Card",
    acabado: "Foil",
    idioma: "EN",
    tipo_producto: "single",
    expansion: { id_expansion: 3, nombre_set: "Evoluciones Prismáticas" }
  },
  {
    _id: 11,
    nombre: "Booster Box · Evoluciones Prismáticas",
    precio_actual: 189900,
    cantidad_disponible: 8,
    imagen_url: "https://placehold.co/400x560/cf9d40/14141a?text=Booster+Box",
    descripcion: "36 sobres sellados de fábrica, edición en inglés.",
    precio_sugerido: 199900,
    tipo_caja: "Booster Box",
    idioma: "EN",
    tipo_producto: "sellado"
  },
  {
    _id: 12,
    nombre: "Elite Trainer Box · Fuerzas Paradójicas",
    precio_actual: 54900,
    cantidad_disponible: 12,
    imagen_url: "https://placehold.co/400x560/4fb8ac/14141a?text=ETB",
    descripcion: "Incluye 9 sobres, dados, fichas y una carta promo exclusiva.",
    precio_sugerido: 56900,
    tipo_caja: "Elite Trainer Box",
    idioma: "ES",
    tipo_producto: "sellado"
  },
  {
    _id: 13,
    nombre: "Bundle · Obsidiana Llameante (6 sobres)",
    precio_actual: 39900,
    cantidad_disponible: 20,
    imagen_url: "https://placehold.co/400x560/23232e/e9e4d6?text=Bundle",
    descripcion: "Bundle de iniciación con 6 sobres y accesorios básicos.",
    precio_sugerido: 41500,
    tipo_caja: "Bundle",
    idioma: "JP",
    tipo_producto: "sellado"
  },
  {
    _id: 14,
    nombre: "Deck Box Ultra Pro",
    precio_actual: 8900,
    cantidad_disponible: 35,
    imagen_url: "https://placehold.co/400x560/1b1b23/cf9d40?text=Deck+Box",
    descripcion: "Caja rígida para 100 cartas en fundas, cierre magnético.",
    tipo_accesorio: "Deck Box",
    marca: "Ultra Pro",
    tipo_producto: "accesorio"
  },
  {
    _id: 15,
    nombre: "Micas Toploader (x25)",
    precio_actual: 11400,
    cantidad_disponible: 40,
    imagen_url: "https://placehold.co/400x560/1b1b23/4fb8ac?text=Toploaders",
    descripcion: "Pack de 25 micas rígidas 3x4\", protección premium.",
    tipo_accesorio: "Toploader",
    marca: "Ultra Pro",
    tipo_producto: "accesorio"
  },
  {
    _id: 16,
    nombre: "Carpeta Archivadora 9-Pocket",
    precio_actual: 15900,
    cantidad_disponible: 18,
    imagen_url: "https://placehold.co/400x560/23232e/e9e4d6?text=Carpeta",
    descripcion: "Álbum de 360 cartas, bolsillos de carga lateral.",
    tipo_accesorio: "Carpeta",
    marca: "Vault X",
    tipo_producto: "accesorio"
  },
  {
    _id: 17,
    nombre: "Dados Competitivos (set x6)",
    precio_actual: 5900,
    cantidad_disponible: 50,
    imagen_url: "https://placehold.co/400x560/23232e/cf9d40?text=Dados",
    descripcion: "Set de 6 dados acrílicos para contar daño y efectos.",
    tipo_accesorio: "Dados",
    marca: "Moka Tcg",
    tipo_producto: "accesorio"
  }
]);

db.ordenes.insertMany([
  {
    _id: 1,
    cliente: {
      id_usuario: 1,
      nombre: "Valentina Rojas Muñoz",
      email: "valentina.rojas@mail.com"
    },
    fecha: ISODate("2025-06-15T14:30:00.000Z"),
    estado: "pagado",
    metodo_envio: "estandar",
    direccion_envio: "Av. Providencia 1650, depto. 402, Providencia",
    items: [
      {
        id_producto: 1,
        nombre: "Charizard ex #199/165",
        tipo_producto: "single",
        cantidad: 1,
        precio_historico: 78500
      },
      {
        id_producto: 5,
        nombre: "Lugia VSTAR (Alt Art) #188",
        tipo_producto: "single",
        cantidad: 1,
        precio_historico: 187300
      },
      {
        id_producto: 11,
        nombre: "Booster Box · Evoluciones Prismáticas",
        tipo_producto: "sellado",
        cantidad: 1,
        precio_historico: 189900
      },
      {
        id_producto: 14,
        nombre: "Deck Box Ultra Pro",
        tipo_producto: "accesorio",
        cantidad: 1,
        precio_historico: 8900
      },
      {
        id_producto: 15,
        nombre: "Micas Toploader (x25)",
        tipo_producto: "accesorio",
        cantidad: 1,
        precio_historico: 11400
      }
    ],
    subtotal: 476000,
    costo_envio: 4990,
    total: 480990,
    pago: {
      metodo: "simulado",
      referencia: "SIM-000001",
      aprobado_en: ISODate("2025-06-15T14:30:00.000Z")
    }
  }
]);

// Contadores: el próximo id de cada colección continúa la secuencia
db.counters.insertMany([
  { _id: "usuarios", seq: 2 },
  { _id: "expansiones", seq: 4 },
  { _id: "productos", seq: 17 },
  { _id: "ordenes", seq: 1 }
]);
