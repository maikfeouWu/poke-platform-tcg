// consultas/sql.js — Lee las 13 consultas SQL originales de la Etapa 1
// (database/relacional/03_consultas_crud.sql) y las entrega por número.
//
// Se usa para (a) mostrar el SQL junto a su versión MongoDB en la documentación y
// (b) ejecutar EXACTAMENTE ese SQL en la verificación de equivalencia.

const fs = require('fs');
const path = require('path');

const RUTA_SQL = path.join(__dirname, '..', '..', 'database', 'relacional', '03_consultas_crud.sql');

function leerConsultasSQL() {
  const consultas = new Map();
  let n = null;
  let lineas = [];
  const cerrar = () => {
    if (n === null) return;
    // Se descartan los comentarios (-- ...) y queda solo la sentencia
    const sentencia = lineas.filter((l) => !l.trimStart().startsWith('--')).join('\n').trim();
    consultas.set(n, sentencia);
  };
  for (const linea of fs.readFileSync(RUTA_SQL, 'utf8').split('\n')) {
    const cabecera = /^-- (\d+)\) /.exec(linea);
    if (cabecera) {
      cerrar();
      n = Number(cabecera[1]);
      lineas = [];
    } else if (n !== null) {
      lineas.push(linea);
    }
  }
  cerrar();
  return consultas;
}

module.exports = { leerConsultasSQL, RUTA_SQL };
