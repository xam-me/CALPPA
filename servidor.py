"""CALPPA: entrega el sitio y guarda en la base de datos los históricos que se suben.

En tu computadora usa SQLite (archivo calppa_pruebas.db en tu carpeta de usuario).
En Render usa Postgres: variables DATABASE_URL y ADMIN_CLAVE.
"""
import base64, hashlib, hmac, html, json, mimetypes, os, secrets, sqlite3, threading, time, webbrowser
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

RAIZ = Path(__file__).resolve().parent
URL_BD = os.environ.get('DATABASE_URL', '')
EN_RENDER = 'RENDER' in os.environ
CLAVE = os.environ.get('ADMIN_CLAVE', '')
PUERTO = int(os.environ.get('PORT', 8000))
BD_LOCAL = Path(os.environ.get('CALPPA_BD', Path.home() / 'calppa_pruebas.db'))
MAX_CUERPO = 8 * 1024 * 1024
MAX_TOTAL = 900 * 1024 * 1024  # tope de archivos guardados
BOLIVIA = timezone(timedelta(hours=-4))
TIPOS = {'application/pdf': (b'%PDF', 'pdf'), 'image/jpeg': (b'\xff\xd8\xff', 'jpg'),
         'image/png': (b'\x89PNG', 'png'), 'image/webp': (b'RIFF', 'webp')}
HAY_BD = bool(URL_BD) or not EN_RENDER  # en Render, sin Postgres no se guarda (el disco se borra)


# ---------- Base de datos ----------
def consulta(sql, datos=(), *, leer=False):
    if URL_BD:
        import psycopg
        with psycopg.connect(URL_BD, connect_timeout=20) as con:
            cur = con.execute(sql.replace('?', '%s'), datos)
            return cur.fetchall() if leer else cur.rowcount
    con = sqlite3.connect(BD_LOCAL, timeout=20)
    try:
        with con:
            con.execute('PRAGMA foreign_keys = ON')
            cur = con.execute(sql, datos)
            return cur.fetchall() if leer else cur.rowcount
    finally:
        con.close()


def crear_tablas():
    binario = 'BYTEA' if URL_BD else 'BLOB'
    consulta('''CREATE TABLE IF NOT EXISTS envios (
        id TEXT PRIMARY KEY, token TEXT NOT NULL, creado TEXT NOT NULL, registro TEXT, nombre TEXT,
        carrera TEXT, ppa TEXT, terminos TEXT, materias TEXT)''')
    consulta(f'''CREATE TABLE IF NOT EXISTS archivos (
        id TEXT PRIMARY KEY, envio TEXT NOT NULL REFERENCES envios(id) ON DELETE CASCADE,
        nombre TEXT, tipo TEXT, tam INTEGER, datos {binario} NOT NULL)''')


# ---------- Límites contra abusos ----------
_usos, _candado = {}, threading.Lock()


def permitido(clave, maximo, segundos, anotar=True):
    with _candado:
        ahora = time.time()
        lista = [t for t in _usos.get(clave, []) if ahora - t < segundos]
        ok = len(lista) < maximo
        if anotar and ok:
            lista.append(ahora)
        _usos[clave] = lista
        return ok


def huella(token):
    return hashlib.sha256(token.encode()).hexdigest()


def texto(valor, largo):
    return str(valor or '')[:largo].replace('\x00', '')


def ficha():
    return hmac.new(CLAVE.encode(), b'borrar', 'sha256').hexdigest()


class Sitio(SimpleHTTPRequestHandler):
    timeout = 60
    server_version = 'CALPPA'
    sys_version = ''

    def ip(self):
        return self.headers.get('X-Forwarded-For', self.client_address[0]).split(',')[0].strip()

    def responder(self, codigo, cuerpo=b'', tipo='text/plain; charset=utf-8', extra=()):
        if isinstance(cuerpo, str):
            cuerpo = cuerpo.encode()
        self.send_response(codigo)
        for k, v in (('Content-Type', tipo), ('Content-Length', str(len(cuerpo))), ('Cache-Control', 'no-store'), *extra):
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(cuerpo)

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()

    def leer_json(self):
        largo = int(self.headers.get('Content-Length') or 0)
        if not 0 < largo <= MAX_CUERPO or not (self.headers.get('Content-Type') or '').startswith('application/json'):
            raise ValueError('pedido no válido')
        dato = json.loads(self.rfile.read(largo))
        if not isinstance(dato, dict):
            raise ValueError('pedido no válido')
        return dato

    # ----- archivos del sitio (solo estos se pueden ver) -----
    def estatico(self):
        ruta = urlsplit(self.path).path
        ruta = 'index.html' if ruta == '/' else ruta.lstrip('/')
        archivo = (RAIZ / ruta).resolve()
        publico = archivo in (RAIZ / 'index.html', RAIZ / 'estilos.css') or any(
            archivo.is_relative_to(RAIZ / c) for c in ('js', 'vendor', 'ayuda'))
        if not publico or not archivo.is_file():
            return self.responder(404, 'No existe')
        tipo = {'.js': 'text/javascript; charset=utf-8', '.html': 'text/html; charset=utf-8',
                '.css': 'text/css; charset=utf-8', '.gz': 'application/gzip'}.get(archivo.suffix) \
            or mimetypes.guess_type(archivo.name)[0] or 'application/octet-stream'
        self.send_response(200)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(archivo.stat().st_size))
        self.send_header('Cache-Control', 'public, max-age=86400' if 'vendor' in ruta else 'no-cache')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(archivo.read_bytes())

    def do_HEAD(self):
        self.estatico()

    def do_GET(self):
        ruta = urlsplit(self.path).path
        if ruta == '/admin' or ruta.startswith('/admin/'):
            return self.admin(ruta)
        self.estatico()

    # ----- recibir un histórico -----
    def do_POST(self):
        ruta = urlsplit(self.path).path
        if ruta == '/admin/borrar':
            return self.admin_borrar()
        if ruta != '/api/envios':
            return self.responder(404, 'No existe')
        if not HAY_BD:
            return self.responder(503, 'Base de datos no configurada')
        if not permitido('envio:' + self.ip(), 20, 3600) or not permitido('envios', 300, 3600):
            return self.responder(429, 'Demasiados envíos, intenta más tarde')
        try:
            d = self.leer_json()
            if not d.get('terminos'):
                raise ValueError('falta aceptar los términos')
            archivos = []
            for a in d.get('archivos', [])[:6]:
                datos = base64.b64decode(a['datos'], validate=True)
                firma, ext = TIPOS[a['tipo']]
                if not datos.startswith(firma):
                    raise ValueError('el archivo no es del tipo indicado')
                archivos.append((a['tipo'], ext, datos))
            if not archivos:
                raise ValueError('sin archivos')
            usado = consulta('SELECT COALESCE(SUM(tam), 0) FROM archivos', leer=True)[0][0]
            if usado + sum(len(a[2]) for a in archivos) > MAX_TOTAL:
                return self.responder(507, 'Base de datos llena')
            ident, token = secrets.token_hex(12), secrets.token_urlsafe(24)
            consulta('INSERT INTO envios VALUES (?,?,?,?,?,?,?,?,?)', (
                ident, huella(token), datetime.now(BOLIVIA).strftime('%Y-%m-%d %H:%M'),
                texto(d.get('registro'), 20), texto(d.get('nombre'), 100), texto(d.get('carrera'), 60),
                texto(d.get('ppa'), 10), texto(d.get('terminos'), 20),
                json.dumps(d.get('materias', [])[:200], ensure_ascii=False)[:60000]))
            for n, (tipo, ext, datos) in enumerate(archivos, 1):
                consulta('INSERT INTO archivos VALUES (?,?,?,?,?,?)', (
                    secrets.token_hex(12), ident, f'historico-{n}.{ext}', tipo, len(datos), datos))
        except (ValueError, KeyError, TypeError, json.JSONDecodeError):
            return self.responder(400, 'Pedido no válido')
        self.responder(201, json.dumps({'id': ident, 'token': token}), 'application/json')

    # ----- el estudiante borra lo suyo -----
    def do_DELETE(self):
        ruta = urlsplit(self.path).path
        if not ruta.startswith('/api/envios/') or not HAY_BD:
            return self.responder(404, 'No existe')
        try:
            token = str(self.leer_json()['token'])
        except (ValueError, KeyError):
            return self.responder(400, 'Pedido no válido')
        ident = ruta.rsplit('/', 1)[1]
        if consulta('SELECT 1 FROM envios WHERE id = ? AND token = ?', (ident, huella(token)), leer=True):
            consulta('DELETE FROM archivos WHERE envio = ?', (ident,))
            consulta('DELETE FROM envios WHERE id = ?', (ident,))
        self.responder(200, 'Borrado')

    # ----- panel del administrador -----
    def autorizado(self):
        if len(CLAVE) < 10:
            self.responder(503, 'Configura la variable ADMIN_CLAVE (mínimo 10 caracteres).')
            return False
        cab = self.headers.get('Authorization', '')
        fallos = 'fallo:' + self.ip()
        if not permitido(fallos, 10, 900, anotar=False) or not permitido('fallos', 100, 900, anotar=False):
            self.responder(429, 'Demasiados intentos. Espera 15 minutos.')
            return False
        try:
            _, clave = base64.b64decode(cab.removeprefix('Basic ')).decode().split(':', 1)
        except (ValueError, UnicodeDecodeError):
            clave = ''
        if cab and hmac.compare_digest(clave.encode(), CLAVE.encode()):
            return True
        if cab:
            permitido(fallos, 10, 900)
            permitido('fallos', 100, 900)
        self.responder(401, 'Se necesita la contraseña', extra=[('WWW-Authenticate', 'Basic realm="CALPPA admin", charset="UTF-8"')])
        return False

    def admin(self, ruta):
        if not self.autorizado():
            return
        if not HAY_BD:
            return self.responder(503, 'Falta la variable DATABASE_URL.')
        if ruta.startswith('/admin/archivo/'):
            fila = consulta('SELECT a.nombre, a.tipo, a.datos, e.registro FROM archivos a JOIN envios e ON e.id = a.envio WHERE a.id = ?',
                            (ruta.rsplit('/', 1)[1],), leer=True)
            if not fila:
                return self.responder(404, 'No existe')
            nombre, tipo, datos, registro = fila[0]
            nombre = quote(f"{registro or 'sin-registro'}-{nombre}")
            return self.responder(200, bytes(datos), tipo, [('Content-Disposition', f"attachment; filename*=UTF-8''{nombre}")])
        q = parse_qs(urlsplit(self.path).query).get('q', [''])[0].strip().lower()
        envios = consulta('SELECT id, creado, registro, nombre, carrera, ppa, materias FROM envios ORDER BY creado DESC', leer=True)
        archivos = {}
        for ident, envio, nombre in consulta('SELECT id, envio, nombre FROM archivos ORDER BY nombre', leer=True):
            archivos.setdefault(envio, []).append((ident, nombre))
        personas = len({e[2] or e[3] or e[0] for e in envios})
        if q:
            envios = [e for e in envios if q in f'{e[2]} {e[3]}'.lower()]
        e_ = html.escape
        tarjetas = ''
        for ident, creado, registro, nombre, carrera, ppa, materias in envios[:500]:
            try:
                filas = ''.join(f"<tr><td>{e_(str(m.get('sigla', '')))}</td><td>{e_(str(m.get('nombre', '')))}</td>"
                                f"<td>{e_(str(m.get('periodo', '')))}</td><td>{'INS' if m.get('nota') is None else e_(str(m['nota']))}</td></tr>"
                                for m in json.loads(materias))
            except (ValueError, AttributeError):
                filas = ''
            enlaces = ' '.join(f'<a href="/admin/archivo/{a}">⬇ {e_(n)}</a>' for a, n in archivos.get(ident, []))
            tarjetas += f'''<article><b>{e_(nombre or 'Sin nombre')}</b><br>Registro: {e_(registro or '—')} · {e_(carrera or '')}<br>
                <small>{e_(creado)} (hora de Bolivia) · P.P.A. {e_(ppa or '—')}</small><p>{enlaces}</p>
                <details><summary>Materias leídas</summary><table>{filas}</table></details>
                <form method="post" action="/admin/borrar" onsubmit="return confirm('¿Borrar este registro y sus archivos?')">
                <input type="hidden" name="id" value="{e_(ident)}"><input type="hidden" name="ficha" value="{ficha()}"><button>Borrar</button></form></article>'''
        pagina = f'''<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>CALPPA – Administrador</title><style>body{{font-family:system-ui,Arial;max-width:760px;margin:auto;padding:16px}}
            article{{border:1px solid #ccc;border-radius:8px;padding:12px;margin:10px 0;overflow-wrap:anywhere}}a{{margin-right:12px}}
            td{{padding:2px 8px 2px 0;font-size:13px}}input,button{{font:inherit;padding:8px}}form{{margin-top:8px}}</style>
            <h1>Quiénes usaron CALPPA</h1><p><b>{personas}</b> persona(s) · los 500 registros más recientes</p>
            <form><input name="q" value="{e_(q)}" placeholder="Buscar nombre o registro"> <button>Buscar</button></form>
            {tarjetas or '<p>Todavía no hay registros.</p>'}'''
        self.responder(200, pagina, 'text/html; charset=utf-8')

    def admin_borrar(self):
        if not self.autorizado() or not HAY_BD:
            return
        largo = min(int(self.headers.get('Content-Length') or 0), 2000)
        campos = parse_qs(self.rfile.read(largo).decode())
        # la «ficha» impide que otra página web borre registros usando tu sesión
        if not hmac.compare_digest(campos.get('ficha', [''])[0].encode(), ficha().encode()):
            return self.responder(403, 'No permitido')
        ident = campos.get('id', [''])[0]
        consulta('DELETE FROM archivos WHERE envio = ?', (ident,))
        consulta('DELETE FROM envios WHERE id = ?', (ident,))
        self.send_response(303)
        self.send_header('Location', '/admin')
        self.send_header('Content-Length', '0')
        self.end_headers()


if __name__ == '__main__':
    local = not (URL_BD or EN_RENDER or 'PORT' in os.environ)
    if local and not CLAVE:
        CLAVE = 'prueba-calppa'
    if HAY_BD:
        crear_tablas()
    else:
        print('AVISO: sin DATABASE_URL no se guardará ningún histórico.')
    servidor = ThreadingHTTPServer(('127.0.0.1' if local else '0.0.0.0', PUERTO), Sitio)
    if local:
        print(f'Sitio:  http://localhost:{PUERTO}\nPanel:  http://localhost:{PUERTO}/admin   (usuario: admin, contraseña: {CLAVE})\n'
              f'Datos:  {BD_LOCAL}')
        if os.environ.get('CALPPA_ABRIR'):
            webbrowser.open(f'http://localhost:{PUERTO}')
    servidor.serve_forever()
