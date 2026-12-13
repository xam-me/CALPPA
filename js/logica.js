(() => {
  const { MALLA, POR_SIGLA } = window.CALPPA;

// PPA: todas las materias · PPAC: solo las de la carrera · PPASC: sin las notas cero
const CARRERA = '187-4';
function calcular(filas, tipo = 'PPA') {
  let suma = 0, cr = 0;
  for (const f of filas) {
    if (f.nota === null || !(f.cr > 0)) continue; // INS sin nota esperada no cuenta
    if (tipo === 'PPAC' && (f.carrera || CARRERA) !== CARRERA) continue;
    if (tipo === 'PPASC' && f.nota === 0) continue;
    suma += f.cr * f.nota; cr += f.cr;
  }
  return { suma, cr, ppa: cr ? suma / cr : null };
}

// ---------- Buscador tolerante a errores ----------
const ROMANOS = { i: '1', ii: '2', iii: '3' };
const limpiar = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9 ]+/g, ' ').trim();
const palabras = t => limpiar(t).split(/\s+/).filter(Boolean).map(p => ROMANOS[p] || p);
const VACIAS = new Set(['de', 'la', 'el', 'a', 'y', 'para', 'del', 'los', 'las', 'en']);

function distancia(a, b) { // Damerau-Levenshtein
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function parecido(q, p) {
  if (/^\d+$/.test(q)) return q === p ? 1 : 0;
  if (p === q) return 1;
  if (p.startsWith(q)) return 0.9;
  const largo = Math.max(q.length, Math.min(p.length, q.length + 1));
  const d = Math.min(distancia(q, p), distancia(q, p.slice(0, q.length)) + 0.5);
  const permitido = q.length <= 3 ? 0 : q.length <= 5 ? 1.5 : 2.5;
  return d <= permitido ? 0.85 * (1 - d / largo) : 0;
}
function buscar(consulta, max = 7) {
  const q = palabras(consulta).filter(p => !VACIAS.has(p));
  if (!q.length) return [];
  const sigla = limpiar(consulta).replace(/ /g, '');
  return MALLA.map(m => {
    const s = m.sigla.toLowerCase();
    if (sigla.length >= 3 && s.startsWith(sigla)) return { m, p: 2 };
    if (sigla.length === 6 && /\d{3}$/.test(sigla) && distancia(sigla, s) <= 1) return { m, p: 1.5 };
    const pal = palabras(m.nombre).filter(p => !VACIAS.has(p));
    const puntos = q.map(x => Math.max(0, ...pal.map(p => parecido(x, p))));
    if (puntos.some(v => v === 0)) return { m, p: 0 };
    return { m, p: puntos.reduce((a, b) => a + b, 0) / q.length - pal.length * 0.005 };
  }).filter(r => r.p > 0.3).sort((a, b) => b.p - a.p).slice(0, max).map(r => r.m);
}

// ---------- Electivas y materias que faltan ----------
function electivasRepetidas(filas) {
  const niveles = {};
  for (const f of filas) {
    const m = POR_SIGLA.get(f.sigla);
    if (m?.electiva) (niveles[m.electiva] ||= new Set()).add(f.sigla);
  }
  return Object.entries(niveles).filter(([, s]) => s.size > 1).map(([n, s]) => ({ nivel: +n, siglas: [...s] }));
}
function pendientes(filas) {
  // "Aprobada" se decide con la nota real del histórico; una nota esperada en una INS no aprueba.
  const aprob = new Set(), curso = new Set();
  for (const f of filas) {
    if (f.ins) curso.add(f.sigla);
    else if (f.nota !== null && f.nota >= 51) aprob.add(f.sigla);
  }
  const faltan = MALLA.filter(m => !m.electiva && !aprob.has(m.sigla)).map(m => ({
    ...m, cursando: curso.has(m.sigla), requiere: m.pre.filter(p => !aprob.has(p)) }));
  const electivas = [1, 2, 3, 4].map(n => {
    const op = MALLA.filter(m => m.electiva === n);
    return { nivel: n, opciones: op, aprobada: op.find(m => aprob.has(m.sigla)), cursando: op.find(m => curso.has(m.sigla)) };
  });
  return { faltan, electivas, aprobadas: MALLA.filter(m => !m.electiva && aprob.has(m.sigla)).length
    + electivas.filter(e => e.aprobada).length };
}
// Materias previas (en cadena) que no están aprobadas ni en la lista esperando nota.
function previasFaltantes(sigla, filas) {
  const tiene = new Set(filas.filter(f => f.nota === null || f.nota >= 51).map(f => f.sigla));
  const faltan = [], vistas = new Set();
  const revisar = s => {
    for (const p of POR_SIGLA.get(s)?.pre || []) {
      if (tiene.has(p) || vistas.has(p)) continue;
      vistas.add(p); revisar(p); faltan.push(POR_SIGLA.get(p));
    }
  };
  revisar(sigla);
  return faltan; // primero las que se cursan antes
}

  Object.assign(window.CALPPA ||= {}, { calcular, limpiar, buscar, electivasRepetidas, pendientes, previasFaltantes });
})();
