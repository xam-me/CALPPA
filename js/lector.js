(() => {
  const { POR_SIGLA } = window.CALPPA;
// Lee el histórico DENTRO del navegador: nada se envía a ningún servidor.
const base = new URL('vendor/', document.baseURI).href;
const enArchivo = location.protocol === 'file:'; // abierto con doble clic
const cargar = src => new Promise((ok, mal) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => { s.remove(); mal(new Error('No se pudo cargar ' + src)); };
  document.head.append(s);
});
const SIGLA = /\b([A-Z]{3})[ ]?([0-9OIl]{3})\b/;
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
  const vistas = new Set();
  res.filas = res.filas.filter(f => { const k = f.sigla + '|' + f.periodo; return vistas.has(k) ? false : vistas.add(k); });
  return res;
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
    res.filas.push({ ...armar(sigla, nombre, nota?.t, periodo?.t, nivel?.t), carrera: carrera || '187-4' });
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
  const m = POR_SIGLA.get(sigla);
  const ins = /^INS/i.test(nota || '');
  const num = !ins && /^\d{1,3}$/.test(nota || '') && +nota <= 100 ? +nota : null;
  return { sigla, nombre: m?.nombre || (nombre || sigla).trim(), cr: m?.cr ?? 0,
    periodo: (periodo || '').replace(/\s/g, ''), nivel: nivel || (m?.sem || ''), nota: num, ins,
    dudosa: !ins && num === null };
}

function datosAlumno(textos, al) {
  for (let i = 0; i < textos.length; i++) {
    const t = textos[i];
    const reg = t.match(/^\W{0,3}(\d{8,10})\b/);
    if (reg && !al.registro) {
      al.registro = reg[1];
      const sig = (textos[i + 1] || '').match(/^[^A-ZÁÉÍÓÚÑ]{0,3}([A-ZÁÉÍÓÚÑ]{2,}(?: [A-ZÁÉÍÓÚÑ]{2,}){1,6})/);
      if (sig) al.nombre = sig[1].replace(/(\s+PPA[CSE]?)+$/, '');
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
async function aCanvas(archivo) {
  const img = await createImageBitmap(archivo);
  const ancho = Math.min(2400, Math.max(1800, img.width));
  const c = lienzo(ancho, img.height * ancho / img.width);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c;
}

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
function recorte(c, b, alto) { // letra blanca -> negra, fondo de color -> blanco, recortado a las cifras
  const m = Math.round(Math.min(b.w, b.h) * 0.06) + 2;
  const t = lienzo(b.w - 2 * m, b.h - 2 * m), g = t.getContext('2d');
  g.drawImage(c, b.x + m, b.y + m, t.width, t.height, 0, 0, t.width, t.height);
  const img = g.getImageData(0, 0, t.width, t.height), d = img.data;
  let x0 = t.width, x1 = -1, y0 = t.height, y1 = -1;
  for (let i = 0; i < d.length; i += 4) {
    const v = 255 - Math.max(0, Math.min(255, (Math.min(d[i], d[i + 1], d[i + 2]) - 70) * 1.7));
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

async function leerImagen(c, res, w, avisar) {
  res.porFoto = true;
  avisar('Leyendo la imagen…');
  await w.setParameters({ tessedit_pageseg_mode: '3', tessedit_char_whitelist: '' });
  let { data } = await w.recognize(c);
  const giro = inclinacion(data.lines);
  if (Math.abs(giro) > 0.004) { // foto torcida: se endereza y se lee otra vez
    avisar('Enderezando la foto…');
    c = girar(c, -Math.atan(giro));
    ({ data } = await w.recognize(c));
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
    if (m) titulos.push({ sigla: fixSigla(m), l, resto: l.t.slice(m.index + m[0].length) });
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
        // se lee dos veces con distinto tamaño; si no coinciden, se pide revisarla
        const lect = [];
        for (const tam of [48, 34]) lect.push((await w.recognize(recorte(c, banda, tam))).data.text.replace(/\D/g, ''));
        nota = lect[0] || lect[1];
        insegura = lect[0] !== lect[1] || nota.length < 2;
      }
    }
    if (!nota) nota = der.find(p => /^\d{1,3}$/.test(p));
    const per = palabras.filter(p => enFila(p)).map(p => p.t).find(p => /^[1-4]-20\d\d$/.test(p))
      || t.l.t.match(/\b[1-4]\s*-\s*20\d\d\b/)?.[0];
    const nombre = t.resto.replace(/^[\s\-–—:]+/, '').split(/\s+[1-4]\s*-\s*20\d\d/)[0];
    const fila = armar(t.sigla, nombre, nota, per);
    if (insegura) fila.dudosa = true;
    // carrera de la fila; solo se acepta otra si se ve claramente distinta (no un dígito mal leído)
    const otra = palabras.filter(p => enFila(p)).map(p => p.t).join(' ').match(/\b(\d{3})\s*-\s*([0-9])\b/);
    fila.carrera = otra && [...otra[1]].filter((d, k) => d !== '187'[k]).length > 1 ? `${otra[1]}-${otra[2]}` : '187-4';
    res.filas.push(fila);
  }
}
  Object.assign(window.CALPPA ||= {}, { leerArchivos });
})();
