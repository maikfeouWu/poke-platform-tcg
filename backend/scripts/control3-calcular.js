#!/usr/bin/env node
// scripts/control3-calcular.js — Calculadora del Control 3 (selección de un servicio en la nube).
//
//   cd backend && npm run control3:calcular
//
// Reproduce TODOS los números del informe (docs/control3/): estimación de carga, costo mensual de
// cada alternativa para el escenario base y la variante, matriz de decisión y umbrales. Así cada
// cálculo se puede verificar y cambiar un supuesto es editar un valor de este archivo y volver a
// correrlo. No necesita dependencias ni internet: los precios están escritos abajo con la página
// oficial de la que salieron y la fecha de consulta.
//
// Escribe en docs/control3/:  calculos.json  y  tablas.tex (tablas que el informe LaTeX incluye).

'use strict';
const fs = require('node:fs');
const path = require('node:path');

// ------------------------------------------------------------------------------------------------
// 1. Tarjeta del escenario (enunciado del Control 3). TODAS las cifras del informe salen de aquí
//    o de los supuestos de la sección 2.
// ------------------------------------------------------------------------------------------------
const TARJETA = {
  usuariosRegistrados: 3000,
  activosPorDia: 400,
  factorLanzamiento: 8, // el día de lanzamiento de una expansión la carga se multiplica por 8
  cartasSueltas: 6000,
  fotosPorCarta: 2, // anverso y reverso
  kbPorFoto: 500,
  ordenesPorMes: 1200,
  presupuestoUsd: 15, // sin contar hosting
  factorVariante: 10, // la tienda asociada publica su stock: el catálogo crece 10 veces
};

// ------------------------------------------------------------------------------------------------
// 2. Supuestos propios (cada uno se justifica en el informe, sección 3)
// ------------------------------------------------------------------------------------------------
const SUPUESTOS = {
  diasPorMes: 30,
  lanzamientosPorMes: 1, // peor mes: un día de lanzamiento
  sesionesPorActivoYDia: 1,
  paginasDeListadoPorSesion: 3, // el catálogo muestra 24 productos por página ("Cargar más")
  tarjetasPorPagina: 24, // = POR_PAGINA en frontend/js/catalogo.js
  fichasPorSesion: 4, // el usuario abre 4 fichas; cada una baja anverso y reverso a tamaño completo
  kbMiniatura: 40, // WebP de 300 px; la prueba con una imagen de ruido (peor caso) dio 38,7 KB
  porcentajeCatalogoNuevoPorMes: 5, // cartas nuevas o con foto cambiada cada mes
  horasDeLaVentanaDeLanzamiento: 4, // el tráfico del día de lanzamiento se concentra en 4 horas
};

// ------------------------------------------------------------------------------------------------
// 3. Precios oficiales (USD). Consultados el 2026-11-16.
// ------------------------------------------------------------------------------------------------
const PRECIOS = {
  fecha: '2026-11-16',
  r2: { fuente: 'https://developers.cloudflare.com/r2/pricing/', gbGratis: 10, usdGbMes: 0.015, usdMillonClaseA: 4.5, usdMillonClaseB: 0.36, claseAGratis: 1e6, claseBGratis: 10e6, egresoUsdGb: 0 },
  s3: { fuente: 'https://aws.amazon.com/s3/pricing/', usdGbMes: 0.023, usdMilPut: 0.005, usdMilGet: 0.0004, egresoGbGratis: 100, egresoUsdGb: 0.09 },
  b2: { fuente: 'https://www.backblaze.com/cloud-storage/pricing', gbGratis: 10, usdTbMes: 6.95, egresoGratisVecesAlmacenado: 3, egresoUsdGb: 0.01 },
  cloudinary: {
    fuente: 'https://cloudinary.com/documentation/pricing',
    // 1 crédito = 1 GB almacenado = 1 GB de ancho de banda = 1.000 transformaciones
    planes: [{ nombre: 'Free', creditos: 25, usd: 0 }, { nombre: 'Plus', creditos: 225, usd: 99 }, { nombre: 'Advanced', creditos: 600, usd: 249 }, { nombre: 'Advanced Extra', creditos: 1350, usd: 549 }],
  },
  render: { fuente: 'https://render.com/pricing y https://render.com/docs/outbound-bandwidth', usdGbDiscoMes: 0.25, egresoGbIncluidoHobby: 5, egresoUsdGb: 0.15, bloqueDiscoGb: 10 },
};

// ------------------------------------------------------------------------------------------------
// 4. Estimación de carga
// ------------------------------------------------------------------------------------------------
const MB_POR_GB = 1000; // como en el ejemplo del enunciado: 6.000 x 2 x 0,5 MB = 6 GB

function cargaDe({ factorCatalogo, kbListado }) {
  const T = TARJETA; const S = SUPUESTOS;
  const cartas = T.cartasSueltas * factorCatalogo;
  const fotos = cartas * T.fotosPorCarta;
  const gbOriginales = (fotos * T.kbPorFoto) / 1000 / MB_POR_GB; // KB -> MB -> GB
  const gbMiniaturas = kbListado ? (cartas * S.kbMiniatura) / 1000 / MB_POR_GB : 0;
  const gbAlmacenados = gbOriginales + gbMiniaturas;

  const imgsListado = S.paginasDeListadoPorSesion * S.tarjetasPorPagina;
  const imgsFichas = S.fichasPorSesion * T.fotosPorCarta;
  const mbPorSesion = (imgsListado * (kbListado || T.kbPorFoto)) / 1000 + (imgsFichas * T.kbPorFoto) / 1000;
  const sesionesDiaNormal = T.activosPorDia * S.sesionesPorActivoYDia;
  const sesionesDiaLanzamiento = sesionesDiaNormal * T.factorLanzamiento;
  const sesionesMes = (S.diasPorMes - S.lanzamientosPorMes) * sesionesDiaNormal + S.lanzamientosPorMes * sesionesDiaLanzamiento;
  const gbTransferidosMes = (sesionesMes * mbPorSesion) / MB_POR_GB;
  const getsPorSesion = imgsListado + imgsFichas;
  const getsMes = sesionesMes * getsPorSesion;

  const cartasNuevasMes = (cartas * S.porcentajeCatalogoNuevoPorMes) / 100;
  const putsMes = cartasNuevasMes * T.fotosPorCarta + (kbListado ? cartasNuevasMes : 0);

  const gbDiaLanzamiento = (sesionesDiaLanzamiento * mbPorSesion) / MB_POR_GB;
  const solicitudesPorSegundoPico = (sesionesDiaLanzamiento / S.horasDeLaVentanaDeLanzamiento) * getsPorSesion / 3600;
  const mbitPorSegundoPico = ((gbDiaLanzamiento * MB_POR_GB * 8) / (S.horasDeLaVentanaDeLanzamiento * 3600));

  return {
    cartas, fotos, gbOriginales, gbMiniaturas, gbAlmacenados, imgsListado, imgsFichas, mbPorSesion,
    sesionesDiaNormal, sesionesDiaLanzamiento, sesionesMes, gbTransferidosMes, getsPorSesion, getsMes,
    cartasNuevasMes, putsMes, gbDiaLanzamiento, solicitudesPorSegundoPico, mbitPorSegundoPico,
    cargaInicialPuts: fotos + (kbListado ? cartas : 0),
  };
}

// P1 = sin optimizar (el listado baja las fotos originales de 500 KB)
// P2 = con miniaturas (el listado baja la miniatura de 40 KB; es lo que implementa el proyecto)
const CASOS = {
  'base-P1': cargaDe({ factorCatalogo: 1, kbListado: 0 }),
  'base-P2': cargaDe({ factorCatalogo: 1, kbListado: SUPUESTOS.kbMiniatura }),
  'variante-P1': cargaDe({ factorCatalogo: TARJETA.factorVariante, kbListado: 0 }),
  'variante-P2': cargaDe({ factorCatalogo: TARJETA.factorVariante, kbListado: SUPUESTOS.kbMiniatura }),
};

// ------------------------------------------------------------------------------------------------
// 5. Costo mensual de cada alternativa (USD)
// ------------------------------------------------------------------------------------------------
const mas = (x) => Math.max(0, x);
const redondear = (x) => Math.round(x * 100) / 100;

const ALTERNATIVAS = {
  propio: {
    nombre: 'Propio: archivos en el disco del backend (Render)',
    costo(c) {
      const p = PRECIOS.render;
      const gbDisco = Math.ceil(c.gbAlmacenados / p.bloqueDiscoGb) * p.bloqueDiscoGb;
      const disco = gbDisco * p.usdGbDiscoMes;
      const egreso = mas(c.gbTransferidosMes - p.egresoGbIncluidoHobby) * p.egresoUsdGb;
      return { almacenamiento: disco, solicitudes: 0, transferencia: egreso, total: disco + egreso, nota: `disco de ${gbDisco} GB` };
    },
  },
  s3: {
    nombre: 'Amazon S3 (Estándar, us-east-1)',
    costo(c) {
      const p = PRECIOS.s3;
      const almacenamiento = c.gbAlmacenados * p.usdGbMes;
      const solicitudes = (c.putsMes / 1000) * p.usdMilPut + (c.getsMes / 1000) * p.usdMilGet;
      const transferencia = mas(c.gbTransferidosMes - p.egresoGbGratis) * p.egresoUsdGb;
      return { almacenamiento, solicitudes, transferencia, total: almacenamiento + solicitudes + transferencia };
    },
  },
  r2: {
    nombre: 'Cloudflare R2 (Estándar)',
    costo(c) {
      const p = PRECIOS.r2;
      const almacenamiento = mas(c.gbAlmacenados - p.gbGratis) * p.usdGbMes;
      const solicitudes = (mas(c.putsMes - p.claseAGratis) / 1e6) * p.usdMillonClaseA + (mas(c.getsMes - p.claseBGratis) / 1e6) * p.usdMillonClaseB;
      const transferencia = c.gbTransferidosMes * p.egresoUsdGb;
      return { almacenamiento, solicitudes, transferencia, total: almacenamiento + solicitudes + transferencia };
    },
  },
  b2: {
    nombre: 'Backblaze B2',
    costo(c) {
      const p = PRECIOS.b2;
      const almacenamiento = mas(c.gbAlmacenados - p.gbGratis) * (p.usdTbMes / 1000);
      const egresoGratis = p.egresoGratisVecesAlmacenado * c.gbAlmacenados;
      const transferencia = mas(c.gbTransferidosMes - egresoGratis) * p.egresoUsdGb;
      return { almacenamiento, solicitudes: 0, transferencia, total: almacenamiento + transferencia };
    },
  },
  cloudinary: {
    nombre: 'Cloudinary (plan que cubra los créditos)',
    costo(c, { miniaturasTransformadas }) {
      // créditos = GB almacenados + GB entregados + miles de transformaciones únicas (una miniatura por carta)
      const transformaciones = miniaturasTransformadas ? c.cartas : 0;
      const creditos = c.gbOriginales + c.gbTransferidosMes + transformaciones / 1000;
      const plan = PRECIOS.cloudinary.planes.find((pl) => pl.creditos >= creditos) || PRECIOS.cloudinary.planes.at(-1);
      return { almacenamiento: 0, solicitudes: 0, transferencia: 0, total: plan.usd, nota: `${creditos.toFixed(1)} créditos -> plan ${plan.nombre}` };
    },
  },
};

const COSTOS = {};
for (const [id, alt] of Object.entries(ALTERNATIVAS)) {
  COSTOS[id] = {};
  for (const [caso, c] of Object.entries(CASOS)) {
    const r = alt.costo(c, { miniaturasTransformadas: caso.endsWith('P2') });
    COSTOS[id][caso] = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? redondear(v) : v]));
  }
}

// ------------------------------------------------------------------------------------------------
// 6. Matriz de decisión. Los pesos suman 100 y se fijaron ANTES de puntuar.
// ------------------------------------------------------------------------------------------------
const CRITERIOS = [
  { id: 'costo', nombre: 'Costo mensual (con miniaturas, base y variante)', peso: 25 },
  { id: 'riesgo', nombre: 'Previsibilidad del costo (sin miniaturas, base y variante)', peso: 15 },
  { id: 'gratis', nombre: 'Límites del plan gratuito', peso: 15 },
  { id: 'stack', nombre: 'Integración con el stack (Node, Express, Render)', peso: 10 },
  { id: 'seguridad', nombre: 'Seguridad', peso: 15 },
  { id: 'proveedor', nombre: 'Dependencia del proveedor', peso: 10 },
  { id: 'latencia', nombre: 'Región y latencia (usuarios en Chile)', peso: 10 },
];
if (CRITERIOS.reduce((a, c) => a + c.peso, 0) !== 100) throw new Error('Los pesos deben sumar 100');

// Regla objetiva para los dos criterios de costo: puntaje según el peor mes (USD).
const puntajePorCosto = (usd) => (usd <= 2 ? 5 : usd <= 5 ? 4 : usd <= 15 ? 3 : usd <= 30 ? 2 : 1);
const peor = (id, casos) => Math.max(...casos.map((k) => COSTOS[id][k].total));

// Criterios cualitativos (1 = malo, 5 = muy bueno). La justificación de cada nota está en el informe.
const NOTAS = {
  propio:     { gratis: 1, stack: 4, seguridad: 2, proveedor: 3, latencia: 1 },
  s3:         { gratis: 2, stack: 5, seguridad: 5, proveedor: 4, latencia: 3 },
  r2:         { gratis: 5, stack: 5, seguridad: 4, proveedor: 4, latencia: 4 },
  b2:         { gratis: 4, stack: 4, seguridad: 4, proveedor: 4, latencia: 2 },
  cloudinary: { gratis: 1, stack: 4, seguridad: 3, proveedor: 1, latencia: 4 },
};

const MATRIZ = {};
for (const id of Object.keys(ALTERNATIVAS)) {
  const notas = {
    costo: puntajePorCosto(peor(id, ['base-P2', 'variante-P2'])),
    riesgo: puntajePorCosto(peor(id, ['base-P1', 'variante-P1'])),
    ...NOTAS[id],
  };
  const total = CRITERIOS.reduce((a, c) => a + (c.peso * notas[c.id]) / 100, 0);
  MATRIZ[id] = { notas, total: redondear(total) };
}
const ranking = Object.entries(MATRIZ).sort((a, b) => b[1].total - a[1].total).map(([id]) => id);

// ------------------------------------------------------------------------------------------------
// 7. Sensibilidad y umbrales
// ------------------------------------------------------------------------------------------------
const base2 = CASOS['base-P2']; const var2 = CASOS['variante-P2'];
const R2 = PRECIOS.r2; const B2 = PRECIOS.b2;
const getsPorSesion = base2.getsPorSesion;
const umbrales = {
  // Con cuántas sesiones al mes R2 deja de ser gratis en lecturas (Clase B) y con cuántas supera el presupuesto.
  sesionesMesR2ClaseBGratis: Math.floor(R2.claseBGratis / getsPorSesion),
  factorSobreBaseClaseBGratis: redondear(Math.floor(R2.claseBGratis / getsPorSesion) / base2.sesionesMes),
  sesionesMesR2SuperaPresupuesto: Math.floor((R2.claseBGratis + ((TARJETA.presupuestoUsd - COSTOS.r2['variante-P2'].almacenamiento) / R2.usdMillonClaseB) * 1e6) / getsPorSesion),
  // Diferencia R2 - B2 en almacenamiento: desde cuántos GB la diferencia pasa de USD 5 al mes.
  gbAlmacenadosDondeB2AhorraUsd5: redondear(R2.gbGratis + 5 / (R2.usdGbMes - B2.usdTbMes / 1000)),
  // S3: con cuántos GB transferidos se acaba el cupo gratis de 100 GB (y a cuántas sesiones corresponde con miniaturas).
  sesionesMesS3EgresoGratisAgotado: Math.floor((PRECIOS.s3.egresoGbGratis * MB_POR_GB) / base2.mbPorSesion),
  // Si la miniatura pesara 100 KB en vez de 40: transferencia y costo en S3.
  miniatura100kb: (() => {
    const c = { ...base2, mbPorSesion: (base2.imgsListado * 100) / 1000 + (base2.imgsFichas * TARJETA.kbPorFoto) / 1000 };
    c.gbTransferidosMes = (c.sesionesMes * c.mbPorSesion) / MB_POR_GB;
    return { gbTransferidosMes: redondear(c.gbTransferidosMes), s3: redondear(ALTERNATIVAS.s3.costo(c).total), r2: redondear(ALTERNATIVAS.r2.costo(c).total), b2: redondear(ALTERNATIVAS.b2.costo(c).total) };
  })(),
  presupuestoUsd: TARJETA.presupuestoUsd,
};

// ------------------------------------------------------------------------------------------------
// 8. Salida
// ------------------------------------------------------------------------------------------------
const f = (n, d = 0) => Number(n).toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = (n) => `USD ${f(n, 2)}`;

const resultado = { tarjeta: TARJETA, supuestos: SUPUESTOS, precios: PRECIOS, casos: CASOS, costos: COSTOS, criterios: CRITERIOS, matriz: MATRIZ, ranking, umbrales };

const salida = path.join(__dirname, '..', '..', 'docs', 'control3');
fs.mkdirSync(salida, { recursive: true });
fs.writeFileSync(path.join(salida, 'calculos.json'), `${JSON.stringify(resultado, null, 2)}\n`);

// --- tablas.tex: se incluyen con \input en el informe -----------------------------------------------
const tex = (s) => String(s).replace(/[&%$#_{}]/g, (c) => `\\${c}`);
const filas = (arr) => arr.map((r) => `${r.map(tex).join(' & ')} \\\\`).join('\n');
const c1 = CASOS['base-P1']; const c2 = CASOS['base-P2']; const v1 = CASOS['variante-P1']; const v2 = CASOS['variante-P2'];

let t = '% GENERADO por backend/scripts/control3-calcular.js — no editar a mano.\n';
t += '\\newcommand{\\TablaCarga}{\n\\begin{tabularx}{\\textwidth}{@{}Xrrrr@{}}\n\\toprule\n\\textbf{Magnitud} & \\textbf{Base sin miniaturas} & \\textbf{Base con miniaturas} & \\textbf{Variante sin} & \\textbf{Variante con} \\\\\n\\midrule\n';
t += `${filas([
  ['Cartas en el catálogo', f(c1.cartas), f(c2.cartas), f(v1.cartas), f(v2.cartas)],
  ['Fotos originales (500 KB)', f(c1.fotos), f(c2.fotos), f(v1.fotos), f(v2.fotos)],
  ['GB almacenados', f(c1.gbAlmacenados, 2), f(c2.gbAlmacenados, 2), f(v1.gbAlmacenados, 2), f(v2.gbAlmacenados, 2)],
  ['MB por sesión', f(c1.mbPorSesion, 2), f(c2.mbPorSesion, 2), f(v1.mbPorSesion, 2), f(v2.mbPorSesion, 2)],
  ['Sesiones al mes', f(c1.sesionesMes), f(c2.sesionesMes), f(v1.sesionesMes), f(v2.sesionesMes)],
  ['GB transferidos al mes', f(c1.gbTransferidosMes, 1), f(c2.gbTransferidosMes, 1), f(v1.gbTransferidosMes, 1), f(v2.gbTransferidosMes, 1)],
  ['Lecturas (GET) al mes', f(c1.getsMes), f(c2.getsMes), f(v1.getsMes), f(v2.getsMes)],
  ['Escrituras (PUT) al mes', f(c1.putsMes), f(c2.putsMes), f(v1.putsMes), f(v2.putsMes)],
  ['GB el día de lanzamiento', f(c1.gbDiaLanzamiento, 1), f(c2.gbDiaLanzamiento, 1), f(v1.gbDiaLanzamiento, 1), f(v2.gbDiaLanzamiento, 1)],
  ['Pico: lecturas por segundo', f(c1.solicitudesPorSegundoPico, 1), f(c2.solicitudesPorSegundoPico, 1), f(v1.solicitudesPorSegundoPico, 1), f(v2.solicitudesPorSegundoPico, 1)],
  ['Pico: Mbit/s', f(c1.mbitPorSegundoPico, 1), f(c2.mbitPorSegundoPico, 1), f(v1.mbitPorSegundoPico, 1), f(v2.mbitPorSegundoPico, 1)],
])}\n\\bottomrule\n\\end{tabularx}\n}\n\n`;

t += '\\newcommand{\\TablaCostos}{\n\\begin{tabularx}{\\textwidth}{@{}Xrrrr@{}}\n\\toprule\n\\textbf{Alternativa (USD al mes)} & \\textbf{Base sin min.} & \\textbf{Base con min.} & \\textbf{Variante sin} & \\textbf{Variante con} \\\\\n\\midrule\n';
t += `${filas(Object.entries(ALTERNATIVAS).map(([id, a]) => [a.nombre, ...['base-P1', 'base-P2', 'variante-P1', 'variante-P2'].map((k) => f(COSTOS[id][k].total, 2))]))}\n\\bottomrule\n\\end{tabularx}\n}\n\n`;

t += '\\newcommand{\\TablaMatriz}{\n\\begin{tabularx}{\\textwidth}{@{}Xr' + 'c'.repeat(Object.keys(ALTERNATIVAS).length) + '@{}}\n\\toprule\n\\textbf{Criterio} & \\textbf{Peso} & ' + Object.keys(ALTERNATIVAS).map((id) => `\\textbf{${tex({ propio: 'Propio', s3: 'S3', r2: 'R2', b2: 'B2', cloudinary: 'Cloudinary' }[id])}}`).join(' & ') + ' \\\\\n\\midrule\n';
t += `${filas(CRITERIOS.map((c) => [c.nombre, `${c.peso}%`, ...Object.keys(ALTERNATIVAS).map((id) => String(MATRIZ[id].notas[c.id]))]))}\n\\midrule\n`;
t += `\\textbf{Total ponderado (de 5)} & 100\\% & ${Object.keys(ALTERNATIVAS).map((id) => `\\textbf{${f(MATRIZ[id].total, 2)}}`).join(' & ')} \\\\\n\\bottomrule\n\\end{tabularx}\n}\n`;
fs.writeFileSync(path.join(salida, 'tablas.tex'), t);

// --- Consola -----------------------------------------------------------------------------------------
const linea = (txt = '') => console.log(txt);
linea('=== Carga (GB = 1.000 MB, como en el enunciado) ===');
for (const [k, c] of Object.entries(CASOS)) {
  linea(`${k.padEnd(12)} almacenado ${f(c.gbAlmacenados, 2)} GB | sesiones/mes ${f(c.sesionesMes)} | ${f(c.mbPorSesion, 2)} MB/sesión | transferido ${f(c.gbTransferidosMes, 1)} GB/mes | GET ${f(c.getsMes)} | PUT ${f(c.putsMes)} | pico ${f(c.solicitudesPorSegundoPico, 1)} req/s y ${f(c.mbitPorSegundoPico, 1)} Mbit/s | día de lanzamiento ${f(c.gbDiaLanzamiento, 1)} GB`);
}
linea('\n=== Costo mensual (USD) ===');
for (const [id, a] of Object.entries(ALTERNATIVAS)) {
  linea(`${a.nombre.padEnd(52)} ${['base-P1', 'base-P2', 'variante-P1', 'variante-P2'].map((k) => `${k}: ${f(COSTOS[id][k].total, 2).padStart(7)}`).join(' | ')}`);
}
linea(`\nPresupuesto: ${usd(TARJETA.presupuestoUsd)} al mes (sin hosting)`);
linea('\n=== Matriz (total ponderado sobre 5) ===');
for (const id of ranking) linea(`${ALTERNATIVAS[id].nombre.padEnd(52)} ${f(MATRIZ[id].total, 2)}   notas: ${JSON.stringify(MATRIZ[id].notas)}`);
linea('\n=== Umbrales ===');
linea(JSON.stringify(umbrales, null, 2));
linea(`\nEscrito: ${path.relative(process.cwd(), path.join(salida, 'calculos.json'))} y tablas.tex`);
