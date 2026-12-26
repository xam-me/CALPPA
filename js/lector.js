(() => {
  const { CARRERAS, materia, detectarCarrera } = window.CALPPA;
// Lee el histórico DENTRO del navegador: nada se envía a ningún servidor.
const base = new URL('vendor/', document.baseURI).href;
const enArchivo = location.protocol === 'file:'; // abierto con doble clic
const cargar = src => new Promise((ok, mal) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => { s.remove(); mal(new Error('No se pudo cargar ' + src)); };
  document.head.append(s);
});
const SIGLA = /\b([A-Z]{3})[ ]?([0-9OIl]{3})\b/;
// Foto borrosa: si la sigla salió mal, se busca la materia por el parecido de su nombre
const sinTilde = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const pares = t => { const r = new Map(); for (let i = 0; i < t.length - 1; i++) r.set(t.slice(i, i + 2), (r.get(t.slice(i, i + 2)) || 0) + 1); return r; };
const parecido = (a, b) => { let c = 0; for (const [k, v] of a) c += Math.min(v, b.get(k) || 0); return 2 * c / Math.max(1, a.size + b.size); };
let _noms;
function porNombre(txt) {
  const t = sinTilde(txt.split(/\s+[1-4]\s*-\s*20\d\d/)[0]);
  if (t.length < 8) return null;
  _noms ||= [...new Set(Object.values(CARRERAS).flatMap(c => [...c.porSigla.values()]).filter(m => !/^E/.test(m.sigla.slice(2, 3)) || true).map(m => m.sigla))]
    .map(sg => ({ sg, p: pares(sinTilde(materia(sg).nombre)) }));
  const q = pares(t); let mejor = null, v = 0;
  for (const n of _noms) { const x = parecido(q, n.p); if (x > v) { v = x; mejor = n.sg; } }
  return v >= 0.6 ? mejor : null;
}
const fixSigla = m => m[1] + m[2].replace(/O/g, '0').replace(/[Il]/g, '1');

async function leerArchivos(archivos, avisar) {
  const res = { alumno: {}, filas: [] };
  let trabajador;
  const ocr = async () => trabajador ||= await crearOCR(avisar);
  try {
    for (const a of archivos) {
      if (a.type === 'application/pdf' || /\.pdf$/i.test(a.name || '')) await leerPDF(a, res, ocr, avisar);
      else await leerImagen(await aCanvas(a), res, await ocr(), avisar);
    }
  } finally { await trabajador?.terminate(); }
  // quita filas repetidas (p. ej. dos fotos que se solapan)
  const vistas = new Map();
  for (const f of res.filas) {
    const k = f.sigla + '|' + f.periodo, antes = vistas.get(k);
    if (!antes || (antes.dudosa && !f.dudosa)) vistas.set(k, f);
  }
  res.filas = [...vistas.values()];
  ponerCarrera(res);
  return res;
}

// Decide la carrera del histórico y toma nombre y créditos de la malla que corresponde.
function ponerCarrera(res) {
  res.carrera = detectarCarrera(res.filas);
  for (const f of res.filas) {
    // en fotos, el último número (187-4 / 187-5) puede leerse mal: mandan las siglas propias de cada carrera
    if (res.porFoto && (!f.carrera || CARRERAS[f.carrera])) {
      const en = Object.values(CARRERAS).filter(c => c.porSigla.has(f.sigla) || c.alias[f.sigla]);
      f.carrera = en.length === 1 ? en[0].codigo : res.carrera;
    }
    f.carrera ||= res.carrera;
    const m = materia(f.sigla, f.carrera);
    if (m) Object.assign(f, { nombre: m.nombre, cr: m.cr, nivel: f.nivel || (m.sem === 10 ? '' : m.sem || '') });
  }
}

async function leerPDF(archivo, res, ocr, avisar) {
  avisar('Leyendo el PDF…');
  if (!window.pdfjsLib) await cargar(base + 'pdf.min.js');
  const pdfjs = window.pdfjsLib;
  // con doble clic el navegador no permite procesos aparte: se carga en la misma página
  if (enArchivo && !window.pdfjsWorker) await cargar(base + 'pdf.worker.min.js');
  pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
  const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), isEvalSupported: false });
  const doc = await tarea.promise;
  try {
    const sinTexto = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pag = await doc.getPage(n);
      const items = (await pag.getTextContent()).items.filter(i => i.str.trim())
        .map(i => ({ t: i.str.trim(), x: i.transform[4], y: i.transform[5] }));
      if (items.length > 5) { extraerDeItems(items, res); continue; }
      sinTexto.push(pag);
    }
    // PDF escaneado (son fotos): solo si no se encontró nada como texto, se lee con OCR
    for (const pag of res.filas.length ? [] : sinTexto) {
      const vp = pag.getViewport({ scale: 2.5 });
      const c = lienzo(vp.width, vp.height);
      await pag.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      await leerImagen(c, res, await ocr(), avisar);
    }
  } finally { await tarea.destroy(); }
}

function extraerDeItems(items, res) {
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  datosAlumno(lineas(items), res.alumno);
  const titulos = items.filter(i => /^[A-Z]{3}\d{3}\s*-/.test(i.t));
  for (const s of titulos) {
    const fila = items.filter(i => i.y <= s.y + 4 && i.y >= s.y - 18).sort((a, b) => a.x - b.x);
    const [, sigla, nombre] = s.t.match(/^([A-Z]{3}\d{3})\s*-\s*(.*)$/);
    const nota = [...fila].reverse().find(i => i.x > s.x && /^(\d{1,3}|INS)$/.test(i.t));
    const nivel = fila.find(i => i.x < s.x && /^\d{1,2}$/.test(i.t));
    const periodo = fila.find(i => /^\d\s*-\s*\d{4}$/.test(i.t));
    const carrera = fila.find(i => /^\d{3}\s*-\s*\d$/.test(i.t))?.t.replace(/\s/g, '');
    res.filas.push({ ...armar(sigla, nombre, nota?.t, periodo?.t, nivel?.t), carrera: carrera || '' });
  }
}
function lineas(items) {
  const l = [];
  for (const i of items) {
    const u = l[l.length - 1];
    if (u && Math.abs(u.y - i.y) < 3) u.partes.push(i); else l.push({ y: i.y, partes: [i] });
  }
  return l.map(x => x.partes.sort((a, b) => a.x - b.x).map(p => p.t).join(' '));
}

function armar(sigla, nombre, nota, periodo, nivel) {
  const ins = /^INS/i.test(nota || '');
  const num = !ins && /^\d{1,3}$/.test(nota || '') && +nota <= 100 ? +nota : null;
  return { sigla, nombre: (nombre || sigla).trim(), cr: 0,
    periodo: (periodo || '').replace(/\s/g, ''), nivel: nivel || '', nota: num, ins,
    dudosa: !ins && num === null };
}

function datosAlumno(textos, al) {
  for (let i = 0; i < textos.length; i++) {
    const t = textos[i];
    const reg = t.match(/^\W{0,3}(\d{8,10})\b/);
    if (reg && !al.registro) {
      al.registro = reg[1];
      for (const linea of textos.slice(i + 1, i + 4)) {
        const sig = linea.match(/^[^A-ZÁÉÍÓÚÑ]{0,3}([A-ZÁÉÍÓÚÑ]{2,}(?: [A-ZÁÉÍÓÚÑ]{2,}){1,6})/);
        if (sig && !/SEMESTRE|INGRESO|NIVEL|CARRERA|MATERIA|INGENIER|ESTUDIANTE/.test(sig[1])) { al.nombre = sig[1].replace(/\s+P[PR][A4].*$/, ''); break; }
      }
    }
    const ing = t.match(/Ingreso\s*:?\s*(\d)\s*-\s*(\d{4})/i);
    if (ing) al.ingreso = ing[1] + '-' + ing[2];
    const ppa = t.match(/P\s?[.,]?\s?P\s?[.,]?\s?A(?![.,]?\s?[CESce])[.,]?\s*:?\s*(\d{2,3}(?:\.\d+)?)/);
    if (ppa) al.ppa = +ppa[1];
    const ppac = t.match(/P\s?[.,]?\s?P\s?[.,]?\s?A\s?[.,]?\s?C[.,]?\s*:?\s*(\d{2,3}(?:\.\d+)?)/);
    if (ppac) al.ppac = +ppac[1];
  }
}

// ---------- Fotos e imágenes ----------
async function crearOCR(avisar) {
  avisar('Preparando el lector de fotos (la primera vez tarda un poco)…');
  if (enArchivo) throw Object.assign(new Error('sin servidor'), { aviso:
    'Las fotos no se pueden leer abriendo index.html con doble clic. Usa PROBAR_EN_WINDOWS.bat o publica el sitio. El PDF original sí se puede leer.' });
  if (!window.Tesseract) await cargar(base + 'tess/tesseract.min.js');
  return window.Tesseract.createWorker('spa', 1, {
    workerPath: base + 'tess/worker.min.js', corePath: base + 'tess', langPath: base + 'tess', workerBlobURL: false });
}
const lienzo = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
// Si la foto incluye fondo oscuro (mesa, borde del monitor), busca la parte clara: la hoja o la pantalla.
function zonaClara(img) {
  const w = 300, h = Math.max(1, Math.round(img.height * w / img.width)), c = lienzo(w, h), g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, filas = new Array(h).fill(0), cols = new Array(w).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1 > 105) { filas[y]++; cols[x]++; }
  }
  const tramo = (v, minimo) => { // el tramo claro más largo, tolerando cortes pequeños (cabeceras de color)
    const hueco = Math.round(v.length * 0.08);
    let mejor = [0, v.length - 1], largo = 0, ini = -1, fin = -1;
    for (let i = 0; i <= v.length; i++) {
      if (v[i] > minimo) { if (ini < 0 || i - fin > hueco) ini = i; fin = i; if (fin - ini > largo) { largo = fin - ini; mejor = [ini, fin]; } }
    }
    return mejor;
  };
  const [y0, y1] = tramo(filas, w * 0.25), [x0, x1] = tramo(cols, h * 0.2);
  const area = (x1 - x0) * (y1 - y0) / (w * h);
  if (area > 0.92 || area < 0.12) return { x: 0, y: 0, w: img.width, h: img.height };
  const k = img.width / w, x = Math.max(0, (x0 - 3) * k), y = Math.max(0, (y0 - 3) * k);
  return { x, y, w: Math.min(img.width - x, (x1 - x0 + 7) * k), h: Math.min(img.height - y, (y1 - y0 + 7) * k) };
}
async function aCanvas(archivo) {
  const img = await createImageBitmap(archivo), z = zonaClara(img);
  // ancho suficiente para que las letras pequeñas se lean, sin pasarse de memoria en el celular
  const k = Math.min(Math.min(2800, Math.max(2400, z.w)) / z.w, Math.sqrt(9e6 / (z.w * z.h)));
  const c = lienzo(z.w * k, z.h * k), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, z.x, z.y, z.w, z.h, 0, 0, c.width, c.height);
  img.close();
  return c;
}
// Quita sombras y reflejos: compara cada punto con el brillo de su alrededor y deja texto negro sobre blanco.
function limpiarFoto(c, nitido) {
  const chico = lienzo(Math.ceil(c.width / 28), Math.ceil(c.height / 28)), cg = chico.getContext('2d');
  cg.imageSmoothingQuality = 'high'; cg.drawImage(c, 0, 0, chico.width, chico.height);
  const fondo = lienzo(c.width, c.height), fg = fondo.getContext('2d');
  fg.imageSmoothingQuality = 'high'; fg.drawImage(chico, 0, 0, c.width, c.height);
  const o = lienzo(c.width, c.height), og = o.getContext('2d');
  og.drawImage(c, 0, 0);
  const img = og.getImageData(0, 0, o.width, o.height), d = img.data, b = fg.getImageData(0, 0, o.width, o.height).data;
  // foto borrosa: «máscara de enfoque» (a cada punto se le resta su versión difuminada para marcar los bordes de las letras)
  let s = null;
  if (nitido) {
    const m = lienzo(Math.ceil(c.width / 5), Math.ceil(c.height / 5)), mg = m.getContext('2d');
    mg.imageSmoothingQuality = 'high'; mg.drawImage(c, 0, 0, m.width, m.height);
    const g2 = lienzo(c.width, c.height).getContext('2d'); g2.imageSmoothingQuality = 'high'; g2.drawImage(m, 0, 0, c.width, c.height);
    s = g2.getImageData(0, 0, c.width, c.height).data;
  }
  for (let i = 0; i < d.length; i += 4) {
    const fondo = Math.max(40, b[i] * 0.3 + b[i + 1] * 0.6 + b[i + 2] * 0.1);
    let v = (d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1) / fondo;
    if (s) v += 2.2 * (v - (s[i] * 0.3 + s[i + 1] * 0.6 + s[i + 2] * 0.1) / fondo);
    d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, (v - 0.55) * 700));
  }
  og.putImageData(img, 0, 0);
  return o;
}
const rotar90 = (c, veces) => {
  const o = lienzo(c.height, c.width), g = o.getContext('2d');
  g.translate(o.width / 2, o.height / 2); g.rotate(veces * Math.PI / 2); g.drawImage(c, -c.width / 2, -c.height / 2);
  return o;
};

// Las notas están en casillas de color con letra blanca: se ubica esa columna y se lee casilla por casilla.
function columnaNotas(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const desde = Math.floor(c.width * 0.6), tramos = [];
  for (let y = 0; y < c.height; y += 6) {
    let ini = -1, mejor = null;
    for (let x = desde; x <= c.width; x += 3) {
      const i = (y * c.width + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
      const pinta = x < c.width && Math.max(r, g, b) - Math.min(r, g, b) > 60 &&
        ((g > r + 40 && g > b + 20) || (r > g + 70 && r > b + 50));
      if (pinta && ini < 0) ini = x;
      if (!pinta && ini >= 0) { if (!mejor || x - ini > mejor.w) mejor = { x: ini, w: x - ini }; ini = -1; }
    }
    if (mejor && mejor.w > c.width * 0.04) tramos.push(mejor);
  }
  if (!tramos.length) return null;
  const mediana = k => tramos.map(t => t[k]).sort((p, q) => p - q)[tramos.length >> 1];
  return { x: mediana('x'), w: mediana('w') };
}
function recorte(c, b, alto, segunUz) { // letra blanca -> negra, fondo de color -> blanco, recortado a las cifras
  const m = Math.round(Math.min(b.w, b.h) * 0.06) + 2;
  const t = lienzo(b.w - 2 * m, b.h - 2 * m), g = t.getContext('2d');
  g.drawImage(c, b.x + m, b.y + m, t.width, t.height, 0, 0, t.width, t.height);
  const img = g.getImageData(0, 0, t.width, t.height), d = img.data;
  let x0 = t.width, x1 = -1, y0 = t.height, y1 = -1;
  const claros = new Uint8Array(d.length / 4);
  for (let i = 0; i < claros.length; i++) claros[i] = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const orden = claros.slice().sort(), fondo = orden[orden.length >> 1], letra = orden[Math.floor(orden.length * 0.985)];
  const corte = segunUz ? fondo + Math.max(30, letra - fondo) * 0.45 : 0;
  for (let i = 0; i < d.length; i += 4) {
    const v = 255 - Math.max(0, Math.min(255, segunUz ? (claros[i / 4] - corte) * 6 + 128 : (claros[i / 4] - 70) * 1.7));
    d[i] = d[i + 1] = d[i + 2] = v;
    if (v < 140) {
      const x = (i / 4) % t.width, y = Math.floor(i / 4 / t.width);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  g.putImageData(img, 0, 0);
  if (x1 < 0) return t;
  const w = x1 - x0 + 5, h = y1 - y0 + 5, esc = alto / h, borde = Math.round(alto * 0.4);
  const o = lienzo(w * esc + 2 * borde, alto + 2 * borde), og = o.getContext('2d');
  og.fillStyle = '#fff'; og.fillRect(0, 0, o.width, o.height);
  og.imageSmoothingQuality = 'high';
  og.drawImage(t, x0 - 2, y0 - 2, w, h, borde, borde, w * esc, alto);
  return o;
}

function inclinacion(ls) {
  const v = ls.filter(l => l.baseline.x1 - l.baseline.x0 > 150)
    .map(l => (l.baseline.y1 - l.baseline.y0) / (l.baseline.x1 - l.baseline.x0)).sort((a, b) => a - b);
  return v[v.length >> 1] || 0;
}
function girar(c, angulo) {
  const o = lienzo(c.width, c.height), g = o.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height);
  g.translate(c.width / 2, c.height / 2); g.rotate(angulo); g.drawImage(c, -c.width / 2, -c.height / 2);
  return o;
}

// Una pasada de lectura: «texto» se usa para las letras y «c» (a color) para las notas.
async function analizar(texto, c, w, avisar, modo) {
  const res = { alumno: {}, filas: [] };
  await w.setParameters({ tessedit_pageseg_mode: modo, tessedit_char_whitelist: '' });
  let { data } = await w.recognize(texto);
  const giro = inclinacion(data.lines);
  if (Math.abs(giro) > 0.004) { // foto torcida: se endereza y se lee otra vez
    avisar('Enderezando la foto…');
    c = girar(c, -Math.atan(giro)); texto = girar(texto, -Math.atan(giro));
    ({ data } = await w.recognize(texto));
  }
  const ls = data.lines.map(l => ({ t: l.text.trim(), y: (l.bbox.y0 + l.bbox.y1) / 2, h: l.bbox.y1 - l.bbox.y0,
    pend: (l.baseline.y1 - l.baseline.y0) / Math.max(1, l.baseline.x1 - l.baseline.x0),
    x: (l.bbox.x0 + l.bbox.x1) / 2, palabras: l.words.map(p => ({ t: p.text, x: p.bbox.x0, y: (p.bbox.y0 + p.bbox.y1) / 2 })) }))
    .sort((a, b) => a.y - b.y);
  datosAlumno(ls.map(l => l.t), res.alumno);
  const palabras = ls.flatMap(l => l.palabras);
  const titulos = [];
  for (const l of ls) {
    const m = l.t.match(SIGLA);
    if (m && materia(fixSigla(m))) titulos.push({ sigla: fixSigla(m), l, resto: l.t.slice(m.index + m[0].length) });
    else {
      const k = l.t.search(/\s[-–—]\s/), sg = k > 0 && porNombre(l.t.slice(k + 2));
      if (sg) titulos.push({ sigla: sg, l, resto: l.t.slice(k + 2), difusa: true });
      else if (m) titulos.push({ sigla: fixSigla(m), l, resto: l.t.slice(m.index + m[0].length) });
    }
  }
  const col = columnaNotas(c);
  const saltos = titulos.slice(1).map((t, i) => t.l.y - titulos[i].l.y).filter(v => v > 0).sort((a, b) => a - b);
  const alto = saltos[saltos.length >> 1] || c.width * 0.055;
  // inclinación típica de la foto
  const pends = titulos.map(t => t.l.pend).sort((a, b) => a - b), pend = pends[pends.length >> 1] || 0;
  await w.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789' });
  for (const [i, t] of titulos.entries()) {
    avisar(`Leyendo materia ${i + 1} de ${titulos.length}…`);
    const yEn = x => t.l.y + pend * (x - t.l.x);
    const enFila = (p, a = -0.3, b = 0.6) => p.y > yEn(p.x) + alto * a && p.y < yEn(p.x) + alto * b;
    const der = palabras.filter(p => p.x > c.width * 0.7 && enFila(p)).map(p => p.t);
    let nota = der.find(p => /^(INS|1NS|IN5)$/i.test(p)) ? 'INS' : undefined, insegura = false;
    if (!nota && col) {
      const cy = yEn(col.x + col.w / 2) + alto * 0.16;
      const banda = { x: col.x, y: cy - alto * 0.25, w: col.w, h: alto * 0.5 };
      if (banda.y >= 0 && banda.y + banda.h <= c.height)
      {
        // se lee varias veces (distinto tamaño y contraste); vale lo que coincida, si no, se pide revisarla
        const lect = [];
        for (const [tam, segunUz] of [[48, false], [34, false], [40, true], [56, true]]) {
          const v = (await w.recognize(recorte(c, banda, tam, segunUz))).data.text.replace(/\D/g, '');
          if (v && +v <= 100) lect.push(v);
          if (lect.length === 2 && lect[0] === lect[1] && lect[0].length > 1) break;
        }
        const veces = v => lect.filter(x => x === v).length;
        // una nota de una sola cifra es rara: si algún intento vio dos, casi siempre es la buena
        nota = [...lect].sort((a, b) => (b.length > 1) - (a.length > 1) || veces(b) - veces(a) || b.length - a.length)[0];
        insegura = !nota || veces(nota) < 2 || nota.length < 2;
      }
    }
    if (!nota) nota = der.find(p => /^\d{1,3}$/.test(p));
    const per = palabras.filter(p => enFila(p)).map(p => p.t).find(p => /^[1-4]-20\d\d$/.test(p))
      || t.l.t.match(/\b[1-4]\s*-\s*20\d\d\b/)?.[0];
    const nombre = t.resto.replace(/^[\s\-–—:]+/, '').split(/\s+[1-4]\s*-\s*20\d\d/)[0];
    const fila = armar(t.sigla, nombre, nota, per);
    // fila cortada por el borde de la foto: la nota no es de fiar
    if (!fila.ins && yEn(col ? col.x : c.width * 0.8) + alto * 0.4 > c.height) insegura = true;
    if (insegura || t.difusa) fila.dudosa = true;
    // carrera de la fila; solo se acepta otra si se ve claramente distinta (no un dígito mal leído)
    const otra = palabras.filter(p => enFila(p)).map(p => p.t).join(' ').match(/\b(\d{3})\s*-\s*([0-9])\b/);
    const rara = otra && [...otra[1]].filter((d, k) => d !== '187'[k]).length > 1;
    fila.carrera = !otra ? '' : rara ? `${otra[1]}-${otra[2]}` : CARRERAS['187-' + otra[2]] ? '187-' + otra[2] : '';
    if (!materia(fila.sigla) && fila.nota === null && !fila.ins) continue; // basura leída como sigla
    res.filas.push(fila);
  }
  return res;
}
const puntos = r => r.filas.length + 2 * r.filas.filter(f => !f.dudosa).length + ['nombre', 'registro', 'ppa'].filter(k => r.alumno[k] != null).length;
const completo = r => r.filas.length && !r.filas.some(f => f.dudosa) && r.alumno.nombre && r.alumno.registro && r.alumno.ppa != null;

async function leerImagen(c, res, w, avisar) {
  res.porFoto = true;
  avisar('Leyendo la imagen…');
  let mejor = await analizar(c, c, w, avisar, '3');
  const probar = async (texto, color, modo) => {
    const r = await analizar(texto, color, w, avisar, modo);
    const [gana, otro] = puntos(r) > puntos(mejor) ? [r, mejor] : [mejor, r];
    // lo que uno no leyó y el otro sí, se completa
    for (const k in otro.alumno) gana.alumno[k] ??= otro.alumno[k];
    for (const f of gana.filas) {
      const g = otro.filas.find(x => x.sigla === f.sigla && (!x.periodo || !f.periodo || x.periodo === f.periodo));
      if (g && f.dudosa && !g.dudosa) Object.assign(f, { nota: g.nota, ins: g.ins, dudosa: false });
      if (g) f.periodo ||= g.periodo;
    }
    mejor = gana;
  };
  const conocidas = () => mejor.filas.filter(f => materia(f.sigla)).length;
  if (!completo(mejor)) { // segundo intento sin sombras ni reflejos
    avisar('Mejorando la foto y leyendo otra vez…');
    const limpia = limpiarFoto(c);
    await probar(limpia, c, '3');
    if (!conocidas()) await probar(limpia, c, '6');
    if (!conocidas()) { avisar('Foto borrosa: reforzando las letras…'); await probar(limpiarFoto(c, true), c, '3'); }
    for (const veces of [1, 3]) { // foto de costado
      if (conocidas()) break;
      avisar('Probando la foto girada…');
      const color = rotar90(c, veces);
      await probar(limpiarFoto(color), color, '3');
    }
  }
  for (const k in mejor.alumno) res.alumno[k] ??= mejor.alumno[k];
  res.filas.push(...mejor.filas);
}
  Object.assign(window.CALPPA ||= {}, { leerArchivos });
})();
