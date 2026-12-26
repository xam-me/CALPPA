(() => {
  const { CARRERAS, materia, detectarCarrera, calcular, buscar, electivasRepetidas, pendientes, previasFaltantes, leerArchivos } = window.CALPPA;

const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const VERSION_TERMINOS = '2026-12-14', CLAVE = 'calppa-datos';
const GUARDADOS = 'calppa-guardados', ENVIOS = 'calppa-envios';
const TIPOS_PPA = ['PPA', 'PPAC', 'PPASC'], NOMBRE_PPA = { PPA: 'P.P.A.', PPAC: 'P.P.A.C.', PPASC: 'P.P.A.S.C.' };
let tipo = 'PPA';
const guardado = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

const vacio = () => ({ alumno: { registro: '', nombre: '' }, filas: [], base: null, ppaDoc: null });
let estado = vacio(), pasos = [], ingreso = '', sigue = 1;
const copia = o => JSON.parse(JSON.stringify(o));
// carrera de un histórico: la guardada, o la que se deduce de sus materias
const carreraDe = e => CARRERAS[e.carrera] ? e.carrera : detectarCarrera(e.filas);
const rotulo = c => `(${c}) ${CARRERAS[c].nombre}`;

function guardar() { guardado.set(CLAVE, estado); }
// ---------- Históricos guardados (en este equipo) ----------
const firma = e => JSON.stringify([e.alumno.registro, e.filas.map(f => [f.sigla, f.periodo, f.nota])]);
// número único por histórico (dos pueden crearse en el mismo milisegundo y uno borraría al otro)
let ultimoGid = 0;
const nuevoGid = () => ultimoGid = Math.max(Date.now(), ultimoGid + 1);
function guardarActual() {
  if (!estado.filas.length) return;
  estado.gid ||= nuevoGid();
  const resto = (guardado.get(GUARDADOS) || []).filter(g => g.gid !== estado.gid && firma(g) !== firma(estado));
  guardado.set(GUARDADOS, [copia(estado), ...resto].slice(0, 10));
}
function pintarGuardados() {
  const otros = (guardado.get(GUARDADOS) || []).filter(g => g.gid !== estado.gid);
  const lista = estado.filas.length ? [{ ...estado, abierto: true }, ...otros] : otros;
  $('cuantos').textContent = lista.length ? `(${lista.length})` : '';
  $('guardados-lista').innerHTML = lista.map(g => {
    const p = calcular(g.filas).ppa, suya = carreraDe(g);
    const toca = g.abierto ? '' : ' role="button" tabindex="0" title="Toca para abrir este histórico"';
    return `<article data-gid="${g.gid || ''}" class="${g.abierto ? 'abierto' : ''}"${toca}>
      <b>${esc(g.alumno.nombre || 'Sin nombre')}</b><br>Registro: ${esc(g.alumno.registro || '—')}<br>
      <small>${rotulo(suya)}</small><br><strong>P.P.A. ${p === null ? '—' : p.toFixed(2)}</strong>
      ${g.abierto ? '<div><em>Abierto ahora</em><button type="button" class="eliminar">Eliminar</button></div>' : ''}</article>`;
  }).join('') || '<p>Aquí aparecerán tus históricos.</p>';
}

function cambiar(fn) { pasos.push(copia(estado)); if (pasos.length > 100) pasos.shift(); fn(); guardar(); pintar(); }
const nivelDe = (s, c) => { const m = materia(s, c); return m?.electiva ? 'E' + m.electiva : m?.sem === 10 ? '' : m?.sem || ''; };
const nueva = f => ({ ...f, id: sigue++, orig: f.nota });

// ---------- Pantalla ----------
function pintar() {
  const { filas, base } = estado, mia = carreraDe(estado);
  $('carrera').value = mia; $('carrera').disabled = !!estado.deArchivo;
  $('registro').value = estado.alumno.registro; $('nombre').value = estado.alumno.nombre;
  // lo que salió del histórico no se puede editar
  for (const k of ['registro', 'nombre']) $(k).readOnly = !!(estado.deArchivo && estado.alumno[k]);
  $('agregar').hidden = !estado.deArchivo;
  $('ingreso').textContent = ingreso ? `Ingreso: ${ingreso}` : '';
  const r = calcular(filas, tipo, mia), fmt = v => v === null ? '—' : v.toFixed(2);
  $('ppa').textContent = `${NOMBRE_PPA[tipo]} ${fmt(r.ppa)}`;
  for (const t of TIPOS_PPA) $('v-' + t).textContent = fmt(calcular(filas, t, mia).ppa);
  $('creditos').textContent = r.cr ? `${r.cr} créditos · redondeado: ${Math.round(r.ppa)}` : '';
  let cmp = '';
  const antes = base && calcular(base, tipo, mia).ppa;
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
    const clase = (f.nota === null ? '' : cambiada ? 'cambiada' : f.nota >= 51 ? 'aprobada' : 'reprobada') + (f.dudosa ? ' dudosa' : '');
    return `<tr data-id="${f.id}"><td>${esc(f.nivel)}</td><td>${esc((f.carrera || mia).replace('-', ' - '))}</td>
      <td>${esc(f.sigla)}${f.sigla ? ' - ' : ''}${esc(f.nombre.toUpperCase())}
        <small>${f.cr > 0 ? esc(f.cr) + ' créditos' : '⚠ sin créditos: quítala y agrégala de nuevo'}${f.ins ? ' · inscrita' : ''}${f.dudosa ? ' · <b class="ajena">⚠ revisa la nota</b>' : ''}<span class="per">${f.periodo ? ' · ' + esc(f.periodo) : ''}</span></small></td>
      <td>${f.agregada ? selectorPeriodo(f) : esc(f.periodo)}</td>
      <td class="nota ${clase}"><input type="number" min="0" max="100" inputmode="numeric" value="${f.nota ?? ''}" placeholder="${f.dudosa ? '?' : 'INS'}" aria-label="Nota de ${esc(f.nombre)}"></td>
      <td class="cq"><span class="grip" title="Arrastra para mover" aria-label="Mover ${esc(f.nombre)}">⠿</span><button class="quitar" title="Quitar materia" aria-label="Quitar ${esc(f.nombre)}">✕</button></td></tr>`;
  }).join('');
  $('vacio').hidden = filas.length > 0;
  $('deshacer').disabled = !pasos.length;
  $('restablecer').disabled = !base;
  $('fijar').hidden = !filas.length;

  const avisos = electivasRepetidas(filas, mia).map(e =>
    `Ya tienes ${e.siglas.length} electivas de nivel ${e.nivel} (${e.siglas.join(' y ')}). Recuerda: para graduarte necesitas 4 electivas, <b>una de cada nivel</b>.`);
  if (filas.some(f => f.cr <= 0)) avisos.push('Hay materias sin créditos: no entran en el cálculo.');
  if (estado.revisar) avisos.unshift(`${esc(estado.revisar)} <button type="button" class="enlace ya-revise">Ya revisé</button>`);
  $('avisos').innerHTML = avisos.map(a => `<div class="aviso">⚠ ${a}</div>`).join('');
  pintarFaltan();
  pintarGuardados();
}

function pintarFaltan() {
  const p = pendientes(estado.filas, carreraDe(estado));
  let h = `<p>Tienes <b>${p.aprobadas}</b> de <b>${p.total}</b> materias aprobadas.</p>`;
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

// ---------- Semestres: elegir el semestre de una materia y moverla ----------
const clave = p => { const m = /^(\d)-(\d{4})$/.exec(p || ''); return m ? +m[2] * 10 + +m[1] : 0; };
const esVerano = p => /^3-/.test(p || '');
const enSemestre = (filas, p) => filas.filter(f => f.periodo === p).length;
const tope = p => /^[12]-/.test(p || '') ? 8 : 2; // 1-AAAA y 2-AAAA: 8 materias; 3, 4 y 5: 2
const lleno = (filas, p) => !!clave(p) && enSemestre(filas, p) >= tope(p);
const siguiente = p => { const [s, y] = p.split('-').map(Number); return s < 5 ? `${s + 1}-${y}` : `1-${y + 1}`; };
// Último semestre cursado que aún tiene lugar (si está lleno, pasa al siguiente).
function semestreLibre() {
  const usados = estado.filas.map(f => f.periodo).filter(clave).sort((a, b) => clave(a) - clave(b));
  const hoy = new Date(), m = hoy.getMonth() + 1; // ene-feb verano del año anterior; hasta jun 1.º; hasta dic 2.º
  let p = usados.at(-1) || (clave(ingreso) ? ingreso : `${m < 7 ? 1 : 2}-${hoy.getFullYear()}`);
  while (lleno(estado.filas, p)) p = siguiente(p);
  return p;
}
// Semestres desde que ingresó hasta el actual (1 = primer semestre, 2 = segundo, 3 = verano).
function semestresPosibles() {
  const usados = estado.filas.map(f => f.periodo).filter(clave);
  const desde = clave(ingreso) || Math.min(...usados.map(clave), clave('1-' + (new Date().getFullYear() - 1)));
  const hasta = Math.max(...usados.map(clave), new Date().getFullYear() * 10 + 3);
  const lista = [];
  for (let y = Math.floor(desde / 10); y <= Math.floor(hasta / 10); y++)
    for (const s of [1, 2, 3]) if (y * 10 + s >= desde && y * 10 + s <= hasta) lista.push(`${s}-${y}`);
  return lista;
}
function selectorPeriodo(f) {
  const ops = semestresPosibles(); if (f.periodo && !ops.includes(f.periodo)) ops.push(f.periodo);
  return `<select class="sel-per" aria-label="Semestre de ${esc(f.nombre)}">${f.periodo ? '' : '<option value="">Semestre…</option>'}${ops.map(p =>
    `<option value="${p}"${p === f.periodo ? ' selected' : ''}>${p}${esVerano(p) ? ' (verano)' : ''}</option>`).join('')}</select>`;
}
// Mueve la materia a la posición «idx» (contada sin ella) y le pone el semestre que corresponde a ese lugar.
function moverA(id, idx, periodo) {
  cambiar(() => {
    const f = estado.filas.find(x => x.id === id), resto = estado.filas.filter(x => x.id !== id);
    f.periodo = periodo; resto.splice(idx, 0, f); estado.filas = resto;
  });
  document.querySelector(`#filas tr[data-id="${id}"]`)?.scrollIntoView({ block: 'center' });
}
function cambiarPeriodo(id, p) {
  const resto = estado.filas.filter(x => x.id !== id);
  if (lleno(resto, p)) { alert(`En ${p} solo puede haber ${tope(p)} materias, y ya hay ${tope(p)}.`); return pintar(); }
  let ultimo = -1; // al final de las materias de ese semestre; si no hay, después de las de semestres anteriores
  resto.forEach((x, i) => { if (x.periodo === p) ultimo = i; });
  if (ultimo < 0) resto.forEach((x, i) => { if (clave(x.periodo) && clave(x.periodo) < clave(p)) ultimo = i; });
  moverA(id, ultimo + 1, p);
}
// Soltar entre dos materias: toma el semestre de la de arriba. Si arriba es verano y ya está completo, el de abajo.
function periodoEnLugar(resto, idx, actual) {
  const arriba = resto[idx - 1], abajo = resto[idx];
  let p = (arriba || abajo || { periodo: actual }).periodo;
  if (arriba && lleno(resto, p)) p = abajo && abajo.periodo !== p ? abajo.periodo : null;
  if (p && lleno(resto, p)) p = null;
  return p;
}
// Arrastre con el dedo (o el mouse) desde el asa ⠿
let arrastre = null;
$('filas').addEventListener('pointerdown', e => {
  const asa = e.target.closest('.grip'); if (!asa) return;
  const tr = asa.closest('tr'); asa.setPointerCapture(e.pointerId);
  arrastre = { id: +tr.dataset.id, tr, idx: null, asa };
  tr.classList.add('arrastrando'); e.preventDefault();
});
$('filas').addEventListener('pointermove', e => {
  if (!arrastre) return;
  const filas = [...$('filas').children].filter(t => t !== arrastre.tr);
  let idx = filas.findIndex(t => { const r = t.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
  if (idx < 0) idx = filas.length;
  arrastre.idx = idx;
  filas.forEach(t => t.classList.remove('dest-arriba', 'dest-abajo'));
  (filas[idx] || filas[idx - 1])?.classList.add(filas[idx] ? 'dest-arriba' : 'dest-abajo');
  const alto = window.visualViewport?.height || innerHeight; // acerca el borde para seguir bajando o subiendo
  if (e.clientY > alto - 70) scrollBy(0, 14); else if (e.clientY < 70) scrollBy(0, -14);
});
function soltar(e) {
  if (!arrastre) return;
  const { id, tr, idx } = arrastre; arrastre = null;
  tr.classList.remove('arrastrando'); $('filas').querySelectorAll('.dest-arriba,.dest-abajo').forEach(t => t.classList.remove('dest-arriba', 'dest-abajo'));
  if (idx === null || e.type === 'pointercancel') return;
  const resto = estado.filas.filter(x => x.id !== id), f = estado.filas.find(x => x.id === id);
  if (estado.filas.indexOf(f) === idx) return; // quedó en el mismo lugar
  const p = periodoEnLugar(resto, idx, f.periodo);
  if (!p) return alert('Ese semestre ya está completo. Suéltala en otro lugar.');
  moverA(id, idx, p);
}
$('filas').addEventListener('pointerup', soltar); $('filas').addEventListener('pointercancel', soltar);

// ---------- Cambios ----------
$('filas').addEventListener('change', e => {
  if (e.target.matches('.sel-per')) return cambiarPeriodo(+e.target.closest('tr').dataset.id, e.target.value);
  if (!e.target.matches('input')) return;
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
  const q = $('buscar').value.trim(), mia = carreraDe(estado);
  opciones = q ? [...buscar(q, mia), null] : [];
  $('sugerencias').hidden = !opciones.length;
  $('sugerencias').innerHTML = opciones.map((m, i) => `<li data-i="${i}" class="${i === activa ? 'activa' : ''}">` +
    (m ? `<b>${m.sigla}</b> ${m.nombre} <small>· ${m.cr} cr · ${m.electiva ? 'electiva nivel ' + m.electiva : m.sem === 10 ? 'graduación' : m.opcional ? 'técnico superior' : m.sem + '° sem.'}${m.otra ? ` · <span class="ajena">de ${CARRERAS[m.otra].corto}</span>` : ''}</small>`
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

let porAgregar = null, ajena = null;
function agregar(sigla, nombre, cr, nota, carrera) {
  const mia = carreraDe(estado), m = materia(sigla, mia);
  if (m && m.de !== mia) { // es de otra carrera: un solo aviso, y el estudiante decide
    ajena = { sigla, nombre, cr, nota, carrera: m.de };
    $('o-texto').innerHTML = `<b>${esc(sigla)} - ${esc(nombre)}</b> es de la carrera <b>${esc(rotulo(m.de))}</b>.<br>Tu carrera es ${esc(rotulo(mia))}.`;
    $('o-pista').hidden = !!estado.deArchivo;
    $('d-otra').returnValue = ''; return $('d-otra').showModal();
  }
  const faltan = previasFaltantes(sigla, estado.filas, mia);
  if (!faltan.length) return poner([{ sigla, nombre, cr, nota, carrera: m ? mia : carrera }]);
  porAgregar = [...faltan.map(x => ({ sigla: x.sigla, nombre: x.nombre, cr: x.cr, nota: null })), { sigla, nombre, cr, nota }];
  $('p-texto').innerHTML = `Para poder agregar <b>${esc(sigla)} - ${esc(nombre)}</b> te falta aprobar:`;
  $('p-lista').innerHTML = faltan.map(x => `<li>${x.sigla} - ${esc(x.nombre)}</li>`).join('');
  $('d-previas').returnValue = ''; $('d-previas').showModal();
}
$('d-previas').addEventListener('close', () => {
  if ($('d-previas').returnValue === 'si') poner(porAgregar);
  porAgregar = null;
});
$('d-otra').addEventListener('close', () => {
  if ($('d-otra').returnValue === 'si') poner([ajena]);
  ajena = null;
});
function poner(materias) { // todas juntas: un solo «Deshacer» las quita
  const desde = estado.filas.length, mia = carreraDe(estado);
  cambiar(() => {
    estado.carrera = mia;
    materias.forEach(({ sigla, nombre, cr, nota, carrera = mia }) => estado.filas.push({ ...nueva({ sigla, nombre, cr, periodo: semestreLibre(), carrera,
      nivel: nivelDe(sigla, carrera), nota, ins: nota === null }), agregada: true }));
  });
  if (electivasRepetidas(estado.filas, mia).some(e => materias.some(m => e.siglas.includes(m.sigla)))) $('avisos').scrollIntoView({ block: 'center' });
  else $('filas').children[desde].querySelector('input').focus(); // (el semestre se elige en la lista) // lleva a la primera materia nueva para poner la nota
}
// Al armar a mano se puede elegir la carrera; las materias que también son de ella pasan a sus créditos y nivel.
$('carrera').addEventListener('change', e => cambiar(() => {
  const antes = carreraDe(estado), nueva_ = estado.carrera = e.target.value;
  for (const f of estado.filas) {
    const m = materia(f.sigla, nueva_);
    if (m?.de === nueva_) Object.assign(f, { carrera: nueva_, cr: m.cr, nivel: nivelDe(m.sigla, nueva_) });
    else if (!m && f.carrera === antes) f.carrera = nueva_;
  }
}));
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
  const sigla = $('m-sigla').value.trim().toUpperCase(), nota = $('m-nota').value, m = materia(sigla, carreraDe(estado));
  agregar(sigla, m?.nombre || $('m-nombre').value.trim(), m?.cr || +$('m-cr').value, nota === '' ? null : Math.round(+nota), !m && $('m-otra').checked ? 'otra' : undefined);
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
    if (!seLeyoBien(res)) return alert(res.porFoto && !res.filas.length && res.alumno.ppa != null ? SIN_SIGLAS : MAL_LEIDO);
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
// En el celular se usa la cámara del propio teléfono: enfoca sola y saca la foto en máxima calidad.
const enCelular = matchMedia('(pointer: coarse)').matches;
function sumarFoto(foto) {
  fotos.push(foto); $('n-fotos').textContent = `${fotos.length} foto(s) tomada(s)`; $('cam-leer').disabled = false;
}
$('foto-nativa').onchange = e => { for (const f of e.target.files) sumarFoto(f); e.target.value = ''; };
$('camara').onclick = async () => {
  fotos = []; $('n-fotos').textContent = '0 fotos tomadas'; $('cam-leer').disabled = true;
  $('video').hidden = enCelular;
  if (enCelular) return $('d-camara').showModal();
  try {
    flujo = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 2160 } } });
    $('video').srcObject = flujo; $('d-camara').showModal();
  } catch {
    apagar();
    alert('No se pudo abrir la cámara (revisa el permiso). Puedes elegir o tomar una foto desde el siguiente botón.');
    $('archivo').click();
  }
};
$('cam-foto').onclick = () => {
  if (enCelular) return $('foto-nativa').click();
  const v = $('video'); if (!v.videoWidth) return;
  const c = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight });
  c.getContext('2d').drawImage(v, 0, 0);
  c.toBlob(sumarFoto, 'image/jpeg', 0.95);
};
$('cam-cerrar').onclick = () => $('d-camara').close();
$('cam-leer').onclick = () => { const f = fotos; $('d-camara').close(); leer(f); };
$('d-camara').addEventListener('close', apagar);

// ---------- Uso de lo leído ----------
$('avisos').addEventListener('click', e => {
  if (e.target.closest('.ya-revise')) cambiar(() => { delete estado.revisar; estado.filas.forEach(f => f.dudosa = false); });
});
// El celular muestra la hoja ancha (como en la universidad): los controles y las ventanas
// se ajustan a la parte que se está viendo.
function visible() {
  const v = window.visualViewport, escala = v?.scale || 1, ancho = v?.width || innerWidth, alto = v?.height || innerHeight;
  for (const [k, valor] of Object.entries({ visible: ancho + 'px', pantalla: ancho * escala + 'px', alto: alto * escala + 'px',
    vx: (v?.offsetLeft || 0) + 'px', vy: (v?.offsetTop || 0) + 'px', k: 1 / escala }))
    document.documentElement.style.setProperty('--' + k, valor);
}
window.visualViewport?.addEventListener('resize', visible); window.visualViewport?.addEventListener('scroll', visible);
addEventListener('resize', visible); visible();
const MAL_LEIDO = 'No se logran leer bien los datos.\n\nToma la foto bien enfocada, derecha y con buena luz, donde se lean las siglas y las notas. También puedes subir una captura de pantalla o el PDF original.';

const SIN_SIGLAS = 'No veo las siglas de las materias (ej.: MAT101). Deben verse la materia y su nota en la misma imagen.\n\nSi es la página de la universidad en el celular, aleja con dos dedos hasta verlas juntas y haz captura de pantalla.';

// Una foto se acepta si se leyó la mayoría de las notas; lo que haya quedado dudoso se marca para revisar.
function seLeyoBien({ filas }) {
  const conNota = filas.filter(f => !f.ins);
  return filas.length > 0 && conNota.filter(f => f.nota === null).length <= conNota.length * 0.3;
}
// ¿Hay algo que el estudiante deba comprobar en lo leído de una foto?
function porRevisar({ alumno, filas, porFoto }) {
  if (!porFoto) return '';
  const avisos = [], dudosas = filas.filter(f => f.dudosa).length;
  if (dudosas) avisos.push(`Revisa ${dudosas === 1 ? 'la nota marcada' : `las ${dudosas} notas marcadas`} en amarillo.`);
  const { ppa } = calcular(filas);
  if (alumno.ppa != null && ppa !== null && Math.abs(ppa - alumno.ppa) >= 1)
    avisos.push(`Tu histórico dice P.P.A. ${alumno.ppa}, pero con lo leído sale ${ppa.toFixed(2)}: faltan materias (sube las demás fotos juntas) o hay una nota mal leída.`);
  if (!alumno.nombre || !alumno.registro) avisos.push('No se leyó tu nombre o registro: puedes escribirlos.');
  return avisos.join(' ');
}
function usar({ alumno, filas, carrera, porFoto }) {
  guardarActual(); // el histórico anterior queda en «Históricos guardados»
  const revisar = porRevisar({ alumno, filas, porFoto });
  const nuevas = filas.map(f => ({ ...nueva({ sigla: f.sigla, nombre: f.nombre, cr: f.cr, periodo: f.periodo, nota: f.nota,
    ins: porFoto ? f.ins : f.nota === null, nivel: nivelDe(f.sigla, f.carrera) || f.nivel || '', carrera: f.carrera }), dudosa: !!(porFoto && f.dudosa) }));
  ingreso = alumno.ingreso || '';
  cambiar(() => {
    estado = { alumno: { registro: alumno.registro || '', nombre: alumno.nombre || '' },
      filas: nuevas, carrera, base: copia(nuevas), ppaDoc: alumno.ppa ?? null, ppacDoc: alumno.ppac ?? null, revisar, deArchivo: true, gid: nuevoGid() };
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
async function enviar(archivos, { alumno, filas, carrera }) {
  if (!conServidor) return;
  try {
    const cuerpo = JSON.stringify({ terminos: VERSION_TERMINOS, registro: alumno.registro, nombre: alumno.nombre,
      carrera: rotulo(carrera), ppa: calcular(filas).ppa?.toFixed(2),
      materias: filas.map(({ sigla, nombre, periodo, nota }) => ({ sigla, nombre, periodo, nota })),
      archivos: await Promise.all(archivos.slice(0, 6).map(reducir)) });
    const r = await fetch('api/envios', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: cuerpo });
    if (!r.ok) throw new Error(`el servidor respondió ${r.status}`);
    guardado.set(ENVIOS, [...(guardado.get(ENVIOS) || []), await r.json()]);
  } catch (e) { console.warn('No se guardó la copia:', e.message); }
}

// ---------- Términos y datos ----------
function mostrar(pantalla) { // 'app' (la de entrada), 'completos' (términos) o 'ayuda'
  for (const id of ['completos', 'ayuda', 'app']) $(id).hidden = id !== pantalla;
  if (pantalla === 'app') pintar();
  scrollTo(0, 0);
}
for (const b of document.querySelectorAll('.ver-terminos')) b.onclick = () => mostrar('completos');
$('volver').onclick = () => mostrar('app');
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
  try { for (const k of [CLAVE, GUARDADOS]) localStorage.removeItem(k); } catch {}
  guardado.set(ENVIOS, quedan);
  if (quedan.length) alert('Se borró de este equipo, pero no se pudo completar el borrado. Vuelve a intentarlo más tarde o escribe al contacto de los términos.');
  location.reload();
};

$('fallo').remove();
const previo = guardado.get(CLAVE);
if (previo?.filas) { estado = previo; sigue = 1 + Math.max(0, ...[...estado.filas, ...(estado.base || [])].map(f => f.id)); }
mostrar('app');
})();
