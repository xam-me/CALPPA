# CALPPA – Calculadora de PPA (sitio no oficial, UAGRM)

Sitio web con un pequeño servidor (`servidor.py`) que guarda en una base de datos una copia de cada histórico subido.

## Probar en tu computadora (antes de subir)
1. **Extrae** el .zip (clic derecho → Extraer todo).
2. Doble clic en `PROBAR_EN_WINDOWS.bat` (necesita Python). Deja la ventana negra abierta.
3. Sitio: http://localhost:8000 · Panel: http://localhost:8000/admin (usuario `admin`, contraseña `prueba-calppa`).

Los datos de prueba se guardan en `calppa_pruebas.db`, en tu carpeta de usuario (fuera del proyecto).
Con doble clic en `index.html` la página abre, pero **no guarda nada** y no lee fotos.

## Publicar

### 1. Base de datos (Neon)
1. Entra a neon.com y crea una cuenta gratis.
2. Crea un proyecto llamado `calppa`.
3. Pulsa **Connect** y copia la dirección que empieza con `postgresql://`. **Es secreta: no la subas a GitHub ni la compartas.**

### 2. GitHub
1. Crea un repositorio (botón **New**), mejor **Private**.
2. Pulsa **uploading an existing file**, abre la carpeta `calppa`, selecciona todo lo que está dentro y arrástralo.
3. Pulsa **Commit changes**.

### 3. Render
1. **New +** → **Web Service** (ya no es Static Site) → elige el repositorio.
2. **Language:** Python 3
3. **Build Command:** `pip install -r requirements.txt`
4. **Start Command:** `python -u servidor.py`
5. **Instance Type:** Free
6. En **Environment Variables** agrega:
   - `DATABASE_URL` = la dirección de Neon
   - `ADMIN_CLAVE` = una contraseña tuya, larga (mínimo 10 caracteres)
7. Crea el servicio.

Tu sitio: `https://TU-NOMBRE.onrender.com`
Tu panel: `https://TU-NOMBRE.onrender.com/admin` (usuario `admin`, contraseña la de `ADMIN_CLAVE`).

## Cosas que debes saber
- El plan gratis de Render se duerme tras 15 minutos sin visitas; la siguiente tarda cerca de un minuto en abrir.
- No uses la base de datos gratis de Render: se vence a los 30 días.
- Los datos de los estudiantes son privados: no compartas la contraseña y borra lo que ya no necesites.

## Cambiar algo
- Materias y créditos: `js/datos.js`
- Textos y términos: `index.html` (si cambias los términos, cambia la fecha y `VERSION_TERMINOS` en `js/app.js`)
- Colores: `estilos.css`

## Librerías incluidas
PDF.js y Tesseract.js (licencia Apache 2.0, ver `vendor/`).
