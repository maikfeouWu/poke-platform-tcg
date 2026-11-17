// scripts/cambiar-admin.js — Cambia el correo y/o la contraseña de la cuenta administradora
// en una base que YA tiene datos. (Los datos de ejemplo, con la cuenta administradora, solo se
// cargan la primera vez: cambiar ADMIN_EMAIL o ADMIN_PASSWORD después no modifica la base.)
//
//   cd backend
//   ADMIN_EMAIL=nuevo@correo.cl ADMIN_PASSWORD='una-clave-larga' npm run admin:set
//
// Para la base de MongoDB Atlas (la del sitio en línea), agrega la cadena de conexión:
//   MONGODB_URI='mongodb+srv://...' ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:set
//
// - Si defines solo uno de los dos (ADMIN_EMAIL o ADMIN_PASSWORD), cambia solo ese dato.
// - Las variables también se pueden poner en backend/.env.
// - Si hay más de un administrador, indica cuál cambiar con su correo actual:
//     npm run admin:set -- --desde etienne.admin@mokatcg.cl
// - La contraseña debe tener 8 caracteres o más; para una más corta (solo demos) agrega --permitir-clave-corta.
// - La contraseña nunca se muestra ni se guarda en claro: queda con hash bcrypt.
// - Las sesiones ya iniciadas siguen valiendo hasta que venza su token (2 horas).

const { conectar, cerrar } = require('../db');
const { EMAIL_RE } = require('../utils/validar');
const { sincronizarAdmin } = require('../seed/admin');

function opcion(nombre) {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function leerDatos() {
  const email = process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.trim().toLowerCase() : undefined;
  const password = process.env.ADMIN_PASSWORD || undefined;
  if (!email && !password) {
    throw new Error('Define ADMIN_EMAIL y/o ADMIN_PASSWORD. Ejemplo:\n  ADMIN_EMAIL=nuevo@correo.cl ADMIN_PASSWORD=una-clave-larga npm run admin:set');
  }
  if (email && (!EMAIL_RE.test(email) || email.length > 160)) {
    throw new Error('ADMIN_EMAIL no tiene un formato de email válido.');
  }
  if (password !== undefined) {
    if (password.length < 8 && !process.argv.includes('--permitir-clave-corta')) {
      throw new Error('ADMIN_PASSWORD debe tener al menos 8 caracteres (o agrega --permitir-clave-corta, solo para demos).');
    }
    if (Buffer.byteLength(password, 'utf8') > 72) throw new Error('ADMIN_PASSWORD no puede superar los 72 bytes.');
  }
  return { email, password };
}

(async () => {
  try {
    const { email, password } = leerDatos();
    await conectar();
    const r = await sincronizarAdmin({ email, password, desde: opcion('--desde') });
    console.log(`[admin] Listo: la cuenta administradora (id ${r.id}) ahora usa el correo ${r.email}` + (r.cambioClave ? ' y la contraseña nueva.' : ' (la contraseña no cambió).'));
  } catch (err) {
    console.error('[admin] Error:', err.message);
    process.exitCode = 1;
  } finally {
    await cerrar().catch(() => {});
  }
})();
