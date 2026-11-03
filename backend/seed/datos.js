// seed/datos.js — Datos de ejemplo de Moka Tcg (equivalen a database/relacional/02_seed.sql
// de la Etapa 1, pero ya transformados al modelo de documentos de la Etapa 2).
//
// Para cambiar las fotos de ejemplo: edita las `imagen_url` de este archivo y
// vuelve a cargar los datos con `npm run seed:reset`. (También puedes cambiarlas
// desde el panel de administración: con MongoDB los cambios quedan guardados en
// la base de datos, sin pasos extra.)

const img = (color, texto, fondo = 'f1ead9') => `https://placehold.co/400x560/${color}/${fondo}?text=${texto}`;

const usuarios = [
  { _id: 1, nombre: 'Valentina Rojas Muñoz', email: 'valentina.rojas@mail.com', direccion_envio: 'Av. Providencia 1650, depto. 402, Providencia', rol: 'cliente' },
  { _id: 2, nombre: 'Etienne Araya', email: 'etienne.admin@mokatcg.cl', direccion_envio: 'Bodega Central, Viña del Mar', rol: 'administrador' },
];

const expansiones = [
  { _id: 1, nombre_set: 'Obsidiana Llameante', fecha_lanzamiento: new Date('2023-08-11T00:00:00Z') },
  { _id: 2, nombre_set: 'Fuerzas Paradójicas', fecha_lanzamiento: new Date('2024-03-22T00:00:00Z') },
  { _id: 3, nombre_set: 'Evoluciones Prismáticas', fecha_lanzamiento: new Date('2025-01-17T00:00:00Z') },
  { _id: 4, nombre_set: 'Escarlata y Púrpura Base', fecha_lanzamiento: new Date('2023-03-31T00:00:00Z') },
];

// --- SINGLES: `id_expansion` se convierte en el sub-documento `expansion`
//     { id_expansion, nombre_set } al sembrar (referencia extendida).
const singles = [
  { _id: 1, nombre: 'Charizard ex #199/165', precio_actual: 78500, cantidad_disponible: 6, imagen_url: img('c1443b', 'Charizard+ex'), descripcion: 'Carta especial de la expansión Obsidiana Llameante. Ilustración a página completa, muy buscada por coleccionistas.', precio_sugerido: 81200, condicion: 'NM', rareza: 'EX', acabado: 'Foil', idioma: 'EN', id_expansion: 1 },
  { _id: 2, nombre: 'Gardevoir ex #86', precio_actual: 46900, cantidad_disponible: 11, imagen_url: img('4fb8ac', 'Gardevoir+ex', '14141a'), descripcion: 'Pieza clave para mazos de sicoataque en formato estándar.', precio_sugerido: 45600, condicion: 'NM', rareza: 'EX', acabado: 'Foil', idioma: 'EN', id_expansion: 2 },
  { _id: 3, nombre: 'Umbreon VMAX (Alt Art) #095', precio_actual: 312000, cantidad_disponible: 2, imagen_url: img('23232e', 'Umbreon+VMAX', 'cf9d40'), descripcion: 'Alternate art de altísima demanda, tirada limitada en Evoluciones Prismáticas.', precio_sugerido: 328500, condicion: 'MP', rareza: 'Alt Art', acabado: 'Reverse', idioma: 'JP', id_expansion: 3 },
  { _id: 4, nombre: 'Pikachu VMAX #044', precio_actual: 29400, cantidad_disponible: 15, imagen_url: img('cf9d40', 'Pikachu+VMAX', '14141a'), descripcion: 'Ideal para empezar una colección de la mascota de la franquicia.', precio_sugerido: 27900, condicion: 'NM', rareza: 'Full Art', acabado: 'Non-Foil', idioma: 'EN', id_expansion: 1 },
  { _id: 5, nombre: 'Lugia VSTAR (Alt Art) #188', precio_actual: 187300, cantidad_disponible: 3, imagen_url: img('1b1b23', 'Lugia+VSTAR', 'e9e4d6'), descripcion: 'Carta insignia de Escarlata y Púrpura Base, altísima demanda competitiva.', precio_sugerido: 195000, condicion: 'DMG', rareza: 'Alt Art', acabado: 'Foil', idioma: 'JP', id_expansion: 4 },
  { _id: 6, nombre: 'Mew ex (Gold) #232', precio_actual: 142000, cantidad_disponible: 4, imagen_url: img('cf9d40', 'Mew+ex', '1b1b23'), descripcion: 'Versión dorada especial, número secreto de colección.', precio_sugerido: 149900, condicion: 'NM', rareza: 'Hyper Rare', acabado: 'Foil', idioma: 'EN', id_expansion: 1 },
  { _id: 7, nombre: 'Rayquaza VMAX (Alt Art) #111', precio_actual: 264800, cantidad_disponible: 1, imagen_url: img('4fb8ac', 'Rayquaza+VMAX', '1b1b23'), descripcion: 'Una de las alternate art más cotizadas de Fuerzas Paradójicas.', precio_sugerido: 271000, condicion: 'NM', rareza: 'Alt Art', acabado: 'Foil', idioma: 'EN', id_expansion: 2 },
  { _id: 8, nombre: 'Giratina VSTAR (Alt Art) #131', precio_actual: 298500, cantidad_disponible: 0, imagen_url: img('23232e', 'Giratina+VSTAR', 'c1443b'), descripcion: 'Pieza de vitrina, tirada muy limitada.', precio_sugerido: 305500, condicion: 'NM', rareza: 'Alt Art', acabado: 'Foil', idioma: 'ES', id_expansion: 3 },
  { _id: 9, nombre: 'Pidgey #016/091', precio_actual: 490, cantidad_disponible: 40, imagen_url: img('1b1b23', 'Pidgey', 'e7e0f2'), descripcion: 'Carta común de relleno, ideal para completar la colección base.', precio_sugerido: 450, condicion: 'NM', rareza: 'Comunes', acabado: 'Non-Foil', idioma: 'EN', id_expansion: 2 },
  { _id: 10, nombre: 'Pikachu Promo (Liga de Entrenadores)', precio_actual: 12900, cantidad_disponible: 7, imagen_url: img('733C9E', 'Pikachu+Promo', 'ffffff'), descripcion: 'Carta promocional de torneo, no se vende en sobres — solo se entrega en eventos oficiales.', precio_sugerido: 13500, condicion: 'NM', rareza: 'Promo Card', acabado: 'Foil', idioma: 'EN', id_expansion: 3 },
];

const sellados = [
  { _id: 11, nombre: 'Booster Box · Evoluciones Prismáticas', precio_actual: 189900, cantidad_disponible: 8, imagen_url: img('cf9d40', 'Booster+Box', '14141a'), descripcion: '36 sobres sellados de fábrica, edición en inglés.', precio_sugerido: 199900, tipo_caja: 'Booster Box', idioma: 'EN' },
  { _id: 12, nombre: 'Elite Trainer Box · Fuerzas Paradójicas', precio_actual: 54900, cantidad_disponible: 12, imagen_url: img('4fb8ac', 'ETB', '14141a'), descripcion: 'Incluye 9 sobres, dados, fichas y una carta promo exclusiva.', precio_sugerido: 56900, tipo_caja: 'Elite Trainer Box', idioma: 'ES' },
  { _id: 13, nombre: 'Bundle · Obsidiana Llameante (6 sobres)', precio_actual: 39900, cantidad_disponible: 20, imagen_url: img('23232e', 'Bundle', 'e9e4d6'), descripcion: 'Bundle de iniciación con 6 sobres y accesorios básicos.', precio_sugerido: 41500, tipo_caja: 'Bundle', idioma: 'JP' },
];

const accesorios = [
  { _id: 14, nombre: 'Deck Box Ultra Pro', precio_actual: 8900, cantidad_disponible: 35, imagen_url: img('1b1b23', 'Deck+Box', 'cf9d40'), descripcion: 'Caja rígida para 100 cartas en fundas, cierre magnético.', tipo_accesorio: 'Deck Box', marca: 'Ultra Pro' },
  { _id: 15, nombre: 'Micas Toploader (x25)', precio_actual: 11400, cantidad_disponible: 40, imagen_url: img('1b1b23', 'Toploaders', '4fb8ac'), descripcion: 'Pack de 25 micas rígidas 3x4", protección premium.', tipo_accesorio: 'Toploader', marca: 'Ultra Pro' },
  { _id: 16, nombre: 'Carpeta Archivadora 9-Pocket', precio_actual: 15900, cantidad_disponible: 18, imagen_url: img('23232e', 'Carpeta', 'e9e4d6'), descripcion: 'Álbum de 360 cartas, bolsillos de carga lateral.', tipo_accesorio: 'Carpeta', marca: 'Vault X' },
  { _id: 17, nombre: 'Dados Competitivos (set x6)', precio_actual: 5900, cantidad_disponible: 50, imagen_url: img('23232e', 'Dados', 'cf9d40'), descripcion: 'Set de 6 dados acrílicos para contar daño y efectos.', tipo_accesorio: 'Dados', marca: 'Moka Tcg' },
];

// --- Orden de ejemplo (equivale a ORDEN_COMPRA 1 + 5 filas de DETALLE_ORDEN).
//     Los ítems se "congelan" (nombre + precio_historico) al sembrar.
const ordenes = [
  {
    _id: 1,
    id_usuario: 1,
    fecha: new Date('2025-06-15T14:30:00Z'),
    estado: 'pagado',
    metodo_envio: 'estandar',
    items: [
      { id_producto: 1, cantidad: 1 },
      { id_producto: 5, cantidad: 1 },
      { id_producto: 11, cantidad: 1 },
      { id_producto: 14, cantidad: 1 },
      { id_producto: 15, cantidad: 1 },
    ],
  },
];

module.exports = { usuarios, expansiones, singles, sellados, accesorios, ordenes };
