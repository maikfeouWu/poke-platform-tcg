// seed/admin.js — Deja la cuenta administradora con el correo y/o la contraseña indicados.
// Lo usan:
//   - scripts/cambiar-admin.js  (npm run admin:set)
//   - server.js, al arrancar con ADMIN_SYNC=true (para quien no puede correr comandos)

const bcrypt = require('bcryptjs');
const config = require('../config');
const { col } = require('../db');

// Devuelve { id, email, cambioClave }. Lanza Error con un mensaje claro si no se puede.
async function sincronizarAdmin({ email, password, desde } = {}) {
  if (!email && password === undefined) throw new Error('No hay ningún dato que cambiar.');

  const filtro = { rol: 'administrador' };
  if (desde) filtro.email = String(desde).trim().toLowerCase();
  const admins = await col('usuarios').find(filtro, { projection: { _id: 1, email: 1 } }).sort({ _id: 1 }).toArray();
  if (admins.length === 0) {
    throw new Error(desde ? `No hay un administrador con el correo ${desde}.` : 'No hay ningún usuario administrador en la base.');
  }
  if (admins.length > 1) {
    throw new Error('Hay más de un administrador; indica cuál cambiar con --desde <correo actual>:\n  ' + admins.map((a) => a.email).join('\n  '));
  }
  const admin = admins[0];

  if (email && email !== admin.email && (await col('usuarios').findOne({ email, _id: { $ne: admin._id } }, { projection: { _id: 1 } }))) {
    throw new Error(`El correo ${email} ya lo usa otra cuenta.`);
  }

  const cambios = {};
  if (email) cambios.email = email;
  if (password !== undefined) cambios.password_hash = await bcrypt.hash(password, config.bcryptRounds);
  try {
    await col('usuarios').updateOne({ _id: admin._id }, { $set: cambios });
  } catch (err) {
    if (err.code === 11000) throw new Error('ese correo ya está en uso.');
    throw err;
  }
  return { id: admin._id, email: email || admin.email, cambioClave: password !== undefined };
}

module.exports = { sincronizarAdmin };
