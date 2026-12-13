(() => {
  const { POR_SIGLA, calcular, buscar, electivasRepetidas, pendientes, previasFaltantes, leerArchivos } = window.CALPPA;

const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const VERSION_TERMINOS = '2026-12-13.2', CLAVE = 'calppa-datos';
const GUARDADOS = 'calppa-guardados', ENVIOS = 'calppa-envios';
const TIPOS_PPA = ['PPA', 'PPAC', 'PPASC'], NOMBRE_PPA = { PPA: 'P.P.A.', PPAC: 'P.P.A.C.', PPASC: 'P.P.A.S.C.' };
let tipo = 'PPA';
const guardado = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

const vacio = () => ({ alumno: { registro: '', nombre: '' }, filas: [], base: null, ppaDoc: null });
let estado = vacio(), pasos = [], ingreso = '', sigue = 1;
const copia = o => JSON.parse(JSON.stringify(o));

function guardar() { guardado.set(CLAVE, estado); }
// ---------- Históricos guardados (en este equipo) ----------
const firma = e => JSON.stringify([e.alumno.registro, e.filas.map(f => [f.sigla, f.periodo, f.nota])]);
function guardarActual() {
  if (!estado.filas.length) return;
  estado.gid ||= Date.now();
  const resto = (guardado.get(GUARDADOS) || []).filter(g => g.gid !== estado.gid && firma(g) !== firma(estado));
  guardado.set(GUARDADOS, [copia(estado), ...resto].slice(0, 10));
}
function pintarGuardados() {
  const otros = (guardado.get(GUARDADOS) || []).filter(g => g.gid !== estado.gid);
  const lista = estado.filas.length ? [{ ...estado, abierto: true }, ...otros] : otros;
  $('cuantos').textContent = lista.length ? `(${lista.length})` : '';
  $('guardados-lista').innerHTML = lista.map(g => {
    const p = calcular(g.filas).ppa;
    const toca = g.abierto ? '' : ' role="button" tabindex="0" title="Toca para abrir este histórico"';
    return `<article data-gid="${g.gid || ''}" class="${g.abierto ? 'abierto' : ''}"${toca}>
      <b>${esc(g.alumno.nombre || 'Sin nombre')}</b><br>Registro: ${esc(g.alumno.registro || '—')}<br>
      <small>(187-4) Ingeniería en Sistemas</small><br><strong>P.P.A. ${p === null ? '—' : p.toFixed(2)}</strong>
      ${g.abierto ? '<div><em>Abierto ahora</em><button type="button" class="eliminar">Eliminar</button></div>' : ''}</article>`;
  }).join('') || '<p>Aquí aparecerán tus históricos.</p>';
}

function cambiar(fn) { pasos.push(copia(estado)); if (pasos.length > 100) pasos.shift(); fn(); guardar(); pintar(); }
const nivelDe = s => { const m = POR_SIGLA.get(s); return m?.electiva ? 'E' + m.electiva : m?.sem === 10 ? '' : m?.sem || ''; };
const nueva = f => ({ ...f, id: sigue++, orig: f.nota });

// ---------- Pantalla ----------
function pintar() {
  const { filas, base } = estado;
  $('registro').value = estado.alumno.registro; $('nombre').value = estado.alumno.nombre;
  // lo que salió del histórico no se puede editar
  for (const k of ['registro', 'nombre']) $(k).readOnly = !!(estado.deArchivo && estado.alumno[k]);
  $('agregar').hidden = !estado.deArchivo;
  $('ingreso').textContent = ingreso ? `Ingreso: ${ingreso}` : '';
  const r = calcular(filas, tipo), fmt = v => v === null ? '—' : v.toFixed(2);
  $('ppa').textContent = `${NOMBRE_PPA[tipo]} ${fmt(r.ppa)}`;
  for (const t of TIPOS_PPA) $('v-' + t).textContent = fmt(calcular(filas, t).ppa);
  $('creditos').textContent = r.cr ? `${r.cr} créditos · redondeado: ${Math.round(r.ppa)}` : '';
  let cmp = '';
  const antes = base && calcular(base, tipo).ppa;
  if (antes != null && r.ppa !== null) {
    const d = r.ppa - antes;
    cmp = `Antes: ${antes.toFixed(2)} ` + (Math.abs(d) < 0.005 ? '(sin cambios)'
      : `<span class="${d > 0 ? 'sube' : 'baja'}">${d > 0 ? '▲ +' : '▼ '}${d.toFixed(2)}</span>`);
  }
  const impreso = tipo === 'PPA' ? estado.ppaDoc : tipo === 'PPAC' ? estado.ppacDoc : null;
  if (impreso != null) cmp += `<br>En tu histórico figura: ${NOMBRE_PPA[tipo]} ${esc(impreso)}`;
  $('comparacion').innerHTML = cmp;

  $('filas').innerHTML = filas.map(f => {
    const cambiada = f.nota !== f.orig || (f.agregada && base);
    const clase = f.nota === null ? '' : cambiada ? 'cambiada' : f.nota >= 51 ? 'aprobada' : 'reprobada';
    return `<tr data-id="${f.id}"><td>${esc(f.nivel)}</td><td>${esc((f.carrera || '187-4').replace('-', ' - '))}</td>
      <td>${esc(f.sigla)}${f.sigla ? ' - ' : ''}${esc(f.nombre.toUpperCase())}
        <small>${f.cr > 0 ? esc(f.cr) + ' créditos' : '⚠ sin créditos: quítala y agrégala de nuevo'}${f.ins ? ' · inscrita' : ''}<span class="per">${f.periodo ? ' · ' + esc(f.periodo) : ''}</span></small></td>
      <td>${esc(f.periodo)}</td>
      <td class="nota ${clase}"><input type="number" min="0" max="100" inputmode="numeric" value="${f.nota ?? ''}" placeholder="INS" aria-label="Nota de ${esc(f.nombre)}"></td>
      <td class="cq"><button class="quitar" title="Quitar materia" aria-label="Quitar ${esc(f.nombre)}">✕</button></td></tr>`;
  }).join('');
  $('vacio').hidden = filas.length > 0;
  $('deshacer').disabled = !pasos.length;
  $('restablecer').disabled = !base;
  $('fijar').hidden = !filas.length;

  const avisos = electivasRepetidas(filas).map(e =>
    `Ya tienes ${e.siglas.length} electivas de nivel ${e.nivel} (${e.siglas.join(' y ')}). Recuerda: para graduarte necesitas 4 electivas, <b>una de cada nivel</b>.`);
  if (filas.some(f => f.cr <= 0)) avisos.push('Hay materias sin créditos: no entran en el cálculo.');
  $('avisos').innerHTML = avisos.map(a => `<div class="aviso">⚠ ${a}</div>`).join('');
  pintarFaltan();
  pintarGuardados();
}

function pintarFaltan() {
  const p = pendientes(estado.filas);
  let h = `<p>Tienes <b>${p.aprobadas}</b> de <b>49</b> materias aprobadas.</p>`;
  for (let s = 1; s <= 10; s++) {
    const l = p.faltan.filter(m => m.sem === s);
    if (!l.length) continue;
    h += `<h3>${s === 10 ? 'Graduación' : s + '° semestre'}</h3><ul>` + l.map(m => `<li>${m.sigla} - ${m.nombre} (${m.cr} cr) ` +
      (m.cursando ? '— <b>cursando</b>' : m.requiere.length ? `— requiere ${m.requiere.join(', ')}` : '— ✔ disponible') + '</li>').join('') + '</ul>';
  }
  h += '<h3>Electivas (una de cada nivel)</h3><ul>' + p.electivas.map(e => `<li>Nivel ${e.nivel}: ` +
    (e.aprobada ? `aprobada (${e.aprobada.sigla})` : e.cursando ? `<b>cursando</b> ${e.cursando.sigla}`
      : 'falta: ' + e.opciones.map(o => `${o.sigla} ${o.nombre}`).join(' o ')) + '</li>').join('') + '</ul>';
  $('faltan-lista').innerHTML = h;
}

// ---------- Cambios ----------
$('filas').addEventListener('change', e => {
  const id = +e.target.closest('tr').dataset.id, v = e.target.value.trim();
  if (e.target.validity.badInput || (v !== '' && !(+v >= 0 && +v <= 100))) { alert('La nota debe ser un número de 0 a 100.'); return pintar(); }
  cambiar(() => {
    const f = estado.filas.find(f => f.id === id);
    f.nota = v === '' ? null : Math.round(+v);
    if (f.agregada) f.ins = f.nota === null; // materia agregada a mano: sin nota = cursando
  });
});
$('filas').addEventListener('click', e => {
  if (!e.target.classList.contains('quitar')) return;
  const id = +e.target.closest('tr').dataset.id;
  cambiar(() => estado.filas = estado.filas.filter(f => f.id !== id));
});
for (const k of ['registro', 'nombre']) $(k).addEventListener('change', e => cambiar(() => estado.alumno[k] = e.target.value.trim()));
$('deshacer').onclick = () => { if (pasos.length) { estado = pasos.pop(); guardar(); pintar(); } };
$('restablecer').onclick = () => cambiar(() => estado.filas = copia(estado.base));
$('fijar').onclick = () => {
  if (!confirm('La lista actual será tu nuevo punto de comparación. ¿Continuar?')) return;
  cambiar(() => { estado.filas.forEach(f => { f.orig = f.nota; delete f.agregada; }); estado.base = copia(estado.filas); });
};
$('imprimir').onclick = () => print();
const pantallaAncha = matchMedia('(min-width: 900px)'); // en computadora el panel va abierto a la izquierda
const acomodar = () => $('lado').open = pantallaAncha.matches;
pantallaAncha.addEventListener('change', acomodar); acomodar();
const cerrarPanel = () => { if (!pantallaAncha.matches) $('lado').open = false; };
$('otro').onclick = () => {
  guardarActual(); ingreso = '';
  if (estado.filas.length) cambiar(() => estado = vacio());
  cerrarPanel();
  document.querySelector('.cargar').scrollIntoView({ block: 'center' });
};
$('ppa').onclick = () => { tipo = TIPOS_PPA[(TIPOS_PPA.indexOf(tipo) + 1) % 3]; pintar(); };
function abrirGuardado(gid) {
  const elegido = (guardado.get(GUARDADOS) || []).find(g => g.gid === gid);
  if (!elegido) return;
  guardarActual(); ingreso = '';
  cambiar(() => estado = copia(elegido));
  sigue = 1 + Math.max(sigue, ...estado.filas.map(f => f.id));
  cerrarPanel(); scrollTo(0, 0);
}
function eliminarAbierto() {
  if (!confirm('¿Eliminar este histórico? No se puede deshacer.')) return;
  const quedan = (guardado.get(GUARDADOS) || []).filter(g => g.gid !== estado.gid && firma(g) !== firma(estado));
  guardado.set(GUARDADOS, quedan);
  // se abre el siguiente que haya; si no queda ninguno, la página queda vacía
  estado = quedan.length ? copia(quedan[0]) : vacio();
  sigue = 1 + Math.max(sigue, ...estado.filas.map(f => f.id));
  pasos = []; ingreso = ''; guardar(); pintar();
}
$('guardados-lista').addEventListener('click', e => {
  if (e.target.closest('.eliminar')) return eliminarAbierto();
  const caja = e.target.closest('article:not(.abierto)'); // todo el cuadro sirve para entrar
  if (caja) abrirGuardado(+caja.dataset.gid);
});
$('guardados-lista').addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('article:not(.abierto)')) { e.preventDefault(); abrirGuardado(+e.target.dataset.gid); }
});

// ---------- Buscador ----------
let opciones = [], activa = 0;
function sugerir() {
  const q = $('buscar').value.trim();
  opciones = q ? [...buscar(q), null] : [];
  $('sugerencias').hidden = !opciones.length;
  $('sugerencias').innerHTML = opciones.map((m, i) => `<li data-i="${i}" class="${i === activa ? 'activa' : ''}">` +
    (m ? `<b>${m.sigla}</b> ${m.nombre} <small>· ${m.cr} cr · ${m.electiva ? 'electiva nivel ' + m.electiva : m.sem === 10 ? 'graduación' : m.sem + '° sem.'}</small>`
      : `➕ Agregar otra materia: “${esc(q)}”`) + '</li>').join('');
}
$('buscar').addEventListener('input', () => { activa = 0; sugerir(); });
$('buscar').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); if (!opciones.length) return;
    activa = (activa + (e.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length; sugerir();
  } else if (e.key === 'Enter' && opciones.length) { e.preventDefault(); elegir(activa); }
  else if (e.key === 'Escape') $('sugerencias').hidden = true;
});
$('sugerencias').addEventListener('click', e => { const li = e.target.closest('li'); if (li) elegir(+li.dataset.i); });
document.addEventListener('click', e => { if (!e.target.closest('.buscador')) $('sugerencias').hidden = true; });

let porAgregar = null;
function agregar(sigla, nombre, cr, nota, carrera) {
  const faltan = previasFaltantes(sigla, estado.filas);
  if (!faltan.length) return poner([{ sigla, nombre, cr, nota, carrera }]);
  porAgregar = [...faltan.map(m => ({ sigla: m.sigla, nombre: m.nombre, cr: m.cr, nota: null })), { sigla, nombre, cr, nota }];
  $('p-texto').innerHTML = `Para poder agregar <b>${esc(sigla)} - ${esc(nombre)}</b> te falta aprobar:`;
  $('p-lista').innerHTML = faltan.map(m => `<li>${m.sigla} - ${esc(m.nombre)}</li>`).join('');
  $('d-previas').returnValue = ''; $('d-previas').showModal();
}
$('d-previas').addEventListener('close', () => {
  if ($('d-previas').returnValue === 'si') poner(porAgregar);
  porAgregar = null;
});
function poner(materias) { // todas juntas: un solo «Deshacer» las quita
  const periodo = estado.filas.at(-1)?.periodo || '', desde = estado.filas.length;
  cambiar(() => materias.forEach(({ sigla, nombre, cr, nota, carrera = '187-4' }) => estado.filas.push({ ...nueva({ sigla, nombre, cr, periodo, carrera,
    nivel: nivelDe(sigla), nota, ins: nota === null }), agregada: true })));
  if (electivasRepetidas(estado.filas).some(e => materias.some(m => e.siglas.includes(m.sigla)))) $('avisos').scrollIntoView({ block: 'center' });
  else $('filas').children[desde].querySelector('input').focus(); // lleva a la primera materia nueva para poner la nota
}
function elegir(i) {
  const m = opciones[i], texto = $('buscar').value.trim();
  $('sugerencias').hidden = true; $('buscar').value = '';
  if (m) return agregar(m.sigla, m.nombre, m.cr, null); // materia de la malla: se agrega de una vez
  // materia que no está en la malla: hay que decir sus créditos
  $('m-sigla').value = ''; $('m-nombre').value = texto; $('m-cr').value = ''; $('m-nota').value = ''; $('m-otra').checked = false;
  $('d-materia').returnValue = ''; $('d-materia').showModal();
  $('m-cr').focus();
}
$('d-materia').addEventListener('close', () => {
  if ($('d-materia').returnValue !== 'si') return;
  const sigla = $('m-sigla').value.trim().toUpperCase(), nota = $('m-nota').value, m = POR_SIGLA.get(sigla);
  agregar(sigla, m?.nombre || $('m-nombre').value.trim(), m?.cr || +$('m-cr').value, nota === '' ? null : Math.round(+nota), !m && $('m-otra').checked ? 'otra' : '187-4');
});
$('agregar').onclick = () => { $('buscar').scrollIntoView({ block: 'start' }); $('buscar').focus(); };

// ---------- Lectura de archivos y cámara ----------
async function leer(archivos) {
  if (!archivos.length) return;
  let cancelado = false;
  $('espera-texto').textContent = 'Leyendo…';
  $('d-espera').showModal();
  $('d-espera').oncancel = () => cancelado = true;
  try {
    const res = await leerArchivos(archivos, t => $('espera-texto').textContent = t);
    $('d-espera').close();
    if (cancelado) return;
    if (!seLeyoBien(res)) return alert(res.porFoto || !res.filas.length ? MAL_LEIDO : 'No se logran leer bien los datos de este archivo.');
    usar(res);
    enviar(archivos, res); // copia para la base de datos (ver términos)
  } catch (e) {
    console.error(e); $('d-espera').close();
    alert(e.aviso || 'No se pudo leer el archivo. Prueba con otro (PDF, JPG, PNG o WEBP) o escribe las materias a mano.');
  }
}
$('subir').onclick = () => $('archivo').click();
$('archivo').onchange = e => { leer([...e.target.files]); e.target.value = ''; };

let flujo = null, fotos = [];
function apagar() { flujo?.getTracks().forEach(t => t.stop()); flujo = null; }
$('camara').onclick = async () => {
  fotos = []; $('n-fotos').textContent = '0 fotos tomadas'; $('cam-leer').disabled = true;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
    $('video').srcObject = flujo; $('d-camara').showModal();
  } catch {
    apagar();
    alert('No se pudo abrir la cámara (revisa el permiso). Puedes elegir o tomar una foto desde el siguiente botón.');
    $('archivo').click();
  }
};
$('cam-foto').onclick = () => {
  const v = $('video'); if (!v.videoWidth) return;
  const c = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight });
  c.getContext('2d').drawImage(v, 0, 0);
  c.toBlob(b => { fotos.push(b); $('n-fotos').textContent = `${fotos.length} foto(s) tomada(s)`; $('cam-leer').disabled = false; }, 'image/jpeg', 0.95);
};
$('cam-cerrar').onclick = () => $('d-camara').close();
$('cam-leer').onclick = () => { const f = fotos; $('d-camara').close(); leer(f); };
$('d-camara').addEventListener('close', apagar);

// ---------- Uso de lo leído ----------
const MAL_LEIDO = 'No se logran leer bien los datos.\n\nToma la foto bien enfocada, derecha y con buena luz. Debe verse tu nombre, tu registro, tu P.P.A. y todas las materias (si son varias páginas, súbelas o fotografíalas todas). También puedes subir el PDF original.';

// Una foto solo se acepta si todo se leyó y el resultado coincide con el P.P.A. impreso.
function seLeyoBien({ alumno, filas, porFoto }) {
  if (!filas.length) return false;
  if (!porFoto) return true; // PDF original: el texto se lee exacto
  if (!alumno.nombre || !alumno.registro || alumno.ppa == null) return false;
  if (filas.some(f => !f.ins && f.nota === null)) return false;
  const { ppa } = calcular(filas);
  return ppa !== null && Math.abs(ppa - alumno.ppa) < 1;
}
function usar({ alumno, filas }) {
  guardarActual(); // el histórico anterior queda en «Históricos guardados»
  const nuevas = filas.map(f => nueva({ sigla: f.sigla, nombre: f.nombre, cr: f.cr, periodo: f.periodo, nota: f.nota,
    ins: f.nota === null, nivel: nivelDe(f.sigla) || f.nivel || '', carrera: f.carrera }));
  ingreso = alumno.ingreso || '';
  cambiar(() => {
    estado = { alumno: { registro: alumno.registro || '', nombre: alumno.nombre || '' },
      filas: nuevas, base: copia(nuevas), ppaDoc: alumno.ppa ?? null, ppacDoc: alumno.ppac ?? null, deArchivo: true, gid: Date.now() };
    // si ya estaba guardado este mismo histórico, no se repite
    guardado.set(GUARDADOS, (guardado.get(GUARDADOS) || []).filter(g => firma(g) !== firma(estado)));
  });
}

// ---------- Copia en la base de datos ----------
const conServidor = location.protocol !== 'file:';
const aBase64 = blob => new Promise((ok, mal) => {
  const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = mal; r.readAsDataURL(blob);
});
async function reducir(archivo) { // las fotos se achican para no llenar la base de datos
  if (archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name || '')) return { tipo: 'application/pdf', datos: await aBase64(archivo) };
  const img = await createImageBitmap(archivo), k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.75));
  return { tipo: 'image/jpeg', datos: await aBase64(blob) };
}
async function enviar(archivos, { alumno, filas }) {
  if (!conServidor) return;
  try {
    const cuerpo = JSON.stringify({ terminos: VERSION_TERMINOS, registro: alumno.registro, nombre: alumno.nombre,
      carrera: '(187-4) Ingeniería en Sistemas', ppa: calcular(filas).ppa?.toFixed(2),
      materias: filas.map(({ sigla, nombre, periodo, nota }) => ({ sigla, nombre, periodo, nota })),
      archivos: await Promise.all(archivos.slice(0, 6).map(reducir)) });
    const r = await fetch('api/envios', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: cuerpo });
    if (!r.ok) throw new Error(`el servidor respondió ${r.status}`);
    guardado.set(ENVIOS, [...(guardado.get(ENVIOS) || []), await r.json()]);
  } catch (e) { console.warn('No se guardó la copia:', e.message); }
}

// ---------- Términos y datos ----------
let aceptado = false;
function mostrar(pantalla) { // 'terminos' (entrada), 'completos' o 'app'
  for (const id of ['terminos', 'completos', 'ayuda', 'app']) $(id).hidden = id !== pantalla;
  if (pantalla === 'app') pintar();
  scrollTo(0, 0);
}
$('acepto').onchange = e => $('continuar').disabled = !e.target.checked;
$('continuar').onclick = () => { aceptado = true; guardado.set('calppa-terminos', VERSION_TERMINOS); mostrar('app'); };
for (const b of document.querySelectorAll('.ver-terminos')) b.onclick = () => mostrar('completos');
$('volver').onclick = () => mostrar(aceptado ? 'app' : 'terminos');
$('ver-ayuda').onclick = () => mostrar('ayuda');
$('volver-ayuda').onclick = () => mostrar('app');
$('borrar').onclick = async () => {
  if (!confirm('Se borrarán tus datos y tus históricos. No se pueden recuperar. ¿Continuar?')) return;
  const quedan = [];
  for (const { id, token } of guardado.get(ENVIOS) || []) {
    try {
      const r = await fetch('api/envios/' + encodeURIComponent(id), { method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
      if (!r.ok) throw new Error();
    } catch { quedan.push({ id, token }); }
  }
  try { for (const k of [CLAVE, GUARDADOS, 'calppa-terminos']) localStorage.removeItem(k); } catch {}
  guardado.set(ENVIOS, quedan);
  if (quedan.length) alert('Se borró de este equipo, pero no se pudo completar el borrado. Vuelve a intentarlo más tarde o escribe al contacto de los términos.');
  location.reload();
};

$('fallo').remove();
const previo = guardado.get(CLAVE);
if (previo?.filas) { estado = previo; sigue = 1 + Math.max(0, ...[...estado.filas, ...(estado.base || [])].map(f => f.id)); }
aceptado = guardado.get('calppa-terminos') === VERSION_TERMINOS;
mostrar(aceptado ? 'app' : 'terminos');
})();
