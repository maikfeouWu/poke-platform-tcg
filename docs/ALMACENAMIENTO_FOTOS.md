# Almacenamiento de fotos (Entrega 3 — Control 3)

Resumen de la decisión y guía de uso del servicio adicional. El análisis completo (carga, alternativas, matriz y sensibilidad) está en el informe del Control 3: [`docs/control3/`](control3/) (`informe_control3.pdf` y su fuente LaTeX). Las cifras se recalculan con:

```bash
cd backend
npm run control3:calcular     # imprime las tablas y escribe docs/control3/calculos.json y tablas.tex
```

## Decisión

- **Necesidad elegida:** fotos de producto (6.000 cartas × 2 fotos × 500 KB = 6 GB).
- **Servicio:** almacenamiento de objetos con **Cloudflare R2** (API compatible con S3).
- **Costo mensual estimado** (miniaturas activadas): USD 0 en el escenario base y USD 0,79 en la variante (catálogo × 10), contra un presupuesto de USD 15.
- **Puntaje de la matriz:** R2 4,65 · B2 3,90 · S3 3,40 · Cloudinary 1,90 · propio 1,65.

## Dónde está en el código

| Archivo | Qué hace |
|---|---|
| `backend/servicios/almacenamiento.js` | Única pieza que sabe dónde se guardan los archivos: `guardar`, `eliminar`, `urlPublica`, `claveDesdeUrl`. Dos proveedores: `local` (disco, se sirve en `/media`) y `s3` (R2, S3, B2, MinIO). |
| `backend/servicios/sigv4.js` | Firma de peticiones AWS SigV4 con `node:crypto` (sin el SDK de AWS). |
| `backend/servicios/imagenes.js` | Validación por bytes (JPEG, PNG, WebP), miniatura (WebP de 300 px con `sharp`, opcional), guardado, reemplazo y borrado de archivos antiguos. |
| `backend/routes/productos.js` | `PUT` y `DELETE /api/productos/:id/imagenes/:lado`. |
| `backend/scripts/control3-calcular.js` | Calculadora verificable de carga, costos y matriz. |
| `backend/test/almacenamiento.test.js` | 12 pruebas sin internet (`npm run test:almacenamiento`). |

Las claves de archivo tienen la forma `productos/<id>/<lado>-<hash>.<ext>` (y `miniatura-<hash>.webp`); el hash sale del contenido, así que un archivo nunca cambia y se cachea como inmutable.

## Puesta en marcha con Cloudflare R2

1. En Cloudflare: **R2** → crear el bucket `moka-fotos`.
2. En el bucket → **Settings** → activar el acceso público (dominio `r2.dev`) o conectar un dominio propio (recomendado, ver «Cambiar de proveedor»). Anotar la URL pública.
3. **R2** → **Manage API tokens** → crear un token con permiso de *Object Read & Write* solo para ese bucket. Anotar *Access Key ID*, *Secret Access Key* y la URL de la cuenta (`https://<ID-DE-CUENTA>.r2.cloudflarestorage.com`).
4. En Render → servicio → **Environment**, definir:

| Variable | Valor |
|---|---|
| `STORAGE_PROVIDER` | `s3` |
| `STORAGE_S3_ENDPOINT` | `https://<ID-DE-CUENTA>.r2.cloudflarestorage.com` |
| `STORAGE_S3_BUCKET` | `moka-fotos` |
| `STORAGE_S3_REGION` | `auto` |
| `STORAGE_S3_ACCESS_KEY_ID` / `STORAGE_S3_SECRET_ACCESS_KEY` | las del token |
| `STORAGE_PUBLIC_URL` | URL pública del bucket (sin `/` final) |

5. Redesplegar. En **Administración → Productos** subir una foto y comprobar que el catálogo la muestra; la URL debe empezar con `STORAGE_PUBLIC_URL`.

Con `STORAGE_PROVIDER=local` (valor por defecto) las fotos van a `backend/uploads/` y se sirven en `/media`. Sirve para desarrollar, pero en Render el disco se borra en cada despliegue.

## Cuándo reevaluar (umbrales)

| Hecho | Valor |
|---|---|
| Se agotan las lecturas gratuitas de R2 (10 millones al mes) | 125.000 sesiones al mes (8,45 × el tráfico de la tarjeta) |
| El costo en R2 supera los USD 15 | unas 618.000 sesiones al mes |
| B2 ahorra más de USD 5 al mes frente a R2 | unos 631 GB almacenados |
| Miniatura de 100 KB en lugar de 40 KB | S3 sube a USD 6,54; R2 sigue en USD 0 |

## Cambiar de proveedor sin tocar código

1. Crear el bucket en el proveedor nuevo y copiar los archivos del bucket antiguo (ambos hablan S3), por ejemplo con `rclone sync origen:moka-fotos destino:moka-fotos`.
2. Cambiar las variables `STORAGE_S3_*` en Render. Para Amazon S3, agregar `STORAGE_S3_PATH_STYLE=false` y poner la región real.
3. **Si las fotos se sirven desde un dominio propio** (por ejemplo `fotos.mitienda.cl`), basta apuntar el dominio al bucket nuevo: las URL guardadas en MongoDB siguen siendo válidas y no hay nada más que hacer.
4. **Si se usaba la URL pública del proveedor** (`*.r2.dev`), hay que cambiar `STORAGE_PUBLIC_URL` y reescribir el prefijo de las URL guardadas. Con `mongosh` (reemplazar `vieja` y `nueva`):

```js
const vieja = 'https://pub-XXXX.r2.dev';
const nueva = 'https://fotos.mitienda.cl';
const cambiar = (campo) => ({
  $cond: [{ $eq: [{ $type: `$${campo}` }, 'string'] },
    { $replaceOne: { input: `$${campo}`, find: vieja, replacement: nueva } },
    `$${campo}`],
});
db.productos.updateMany({}, [{ $set: {
  imagen_url: cambiar('imagen_url'),
  imagen_reverso_url: cambiar('imagen_reverso_url'),
  imagen_miniatura_url: cambiar('imagen_miniatura_url'),
} }]);
```

Si `STORAGE_PUBLIC_URL` cambia sin reescribir las URL, la aplicación sigue mostrando las fotos antiguas (siguen existiendo en la URL vieja), pero ya no reconoce esos archivos como propios y no los borra al reemplazarlos.

## Qué está probado y qué no

- Probado sin internet: firma SigV4 contra el ejemplo oficial de AWS, proveedor `local`, proveedor `s3` contra un servidor simulado, validación por bytes, reemplazo y borrado, y respuesta 502 cuando el servicio falla.
- **No probado contra una cuenta real de R2** (requiere crear el bucket y las claves). Los costos son estimaciones con los precios oficiales consultados el 16 de noviembre de 2026; los precios pueden cambiar.
