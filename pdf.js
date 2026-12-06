/* Generación del informe PDF reproduciendo el modelo de referencia (jsPDF, sin conexión). */
async function buildReportPdf(insp, photos, logoDataUrl) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const def = insp.formDef;
  const PW = 210, PH = 297, L = 18, R = 192, W = R - L, BOTTOM = 278;
  const BLUE = [47, 84, 150], GREEN = [84, 98, 52], GREY = [242, 242, 242];
  let y = 0;

  const font = (style = 'normal', size = 9, color = [0, 0, 0]) => {
    doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color);
  };
  const lh = size => size * 0.42; // altura de línea en mm
  const newPage = () => { doc.addPage(); y = 20; };
  const ensure = h => { if (y + h > BOTTOM) newPage(); };

  // Texto enriquecido (segmentos normal/negrita) con ajuste de línea
  function richLines(segments, maxW, size) {
    const words = [];
    segments.forEach(seg => (seg.t || '').split(/\s+/).filter(Boolean).forEach(w => words.push({ w, s: seg.s || 'normal' })));
    const lines = []; let cur = []; let curW = 0;
    words.forEach(word => {
      font(word.s, size);
      const ww = doc.getTextWidth(word.w), sp = doc.getTextWidth(' ');
      if (cur.length && curW + sp + ww > maxW) { lines.push(cur); cur = []; curW = 0; }
      curW += (cur.length ? sp : 0) + ww; cur.push(word);
    });
    if (cur.length) lines.push(cur);
    return lines;
  }
  function drawRich(lines, x, yy, size, color) {
    lines.forEach((line, i) => {
      let xx = x;
      line.forEach((word, j) => {
        font(word.s, size, color);
        doc.text(word.w, xx, yy + i * lh(size) * 1.25);
        xx += doc.getTextWidth(word.w) + (j < line.length - 1 ? doc.getTextWidth(' ') : 0);
      });
    });
    return lines.length * lh(size) * 1.25;
  }
  function paragraph(text, style, size, x = L, w = W, color) {
    font(style, size, color);
    const lines = doc.splitTextToSize(text, w);
    lines.forEach(line => { ensure(lh(size) * 1.3); doc.text(line, x, y); y += lh(size) * 1.3; });
  }
  function heading(text, size = 9.5, indent = 0) {
    ensure(14);
    y += 4;
    font('bold', size);
    const lines = doc.splitTextToSize(text, W - indent);
    doc.text(lines, L + indent, y);
    y += lines.length * lh(size) * 1.3 + 2;
  }

  // Numeración de fotografías en orden de aparición
  const crits = allCriteria(def);
  const order = [...crits.map(c => c.id), ...(insp.deficiencias || []).map(d => 'def:' + d.id), 'general'];
  const sortedPhotos = [...photos].sort((a, b) => order.indexOf(a.ref) - order.indexOf(b.ref) || a.createdAt - b.createdAt);
  const photoNum = {}; sortedPhotos.forEach((p, i) => { photoNum[p.id] = i + 1; });
  const photosFor = ref => sortedPhotos.filter(p => p.ref === ref).map(p => photoNum[p.id]);
  const fotoRef = nums => nums.length ? ` (Ver foto${nums.length > 1 ? 's' : ''} n.º ${nums.join(', ')})` : '';

  // ---------- Cabecera ----------
  y = 12;
  if (logoDataUrl) {
    const fmt = logoDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    doc.addImage(logoDataUrl, fmt, L + 4, y, 34, 35);
  }
  doc.setDrawColor(...GREEN); doc.setLineWidth(0.7);
  doc.rect(75, y + 12, 113, 11);
  font('normal', 14, [40, 40, 40]);
  doc.text(def.title, 75 + 113 / 2, y + 19.5, { align: 'center' });
  y = 56;

  // ---------- 1. Datos identificativos ----------
  font('bold', 9.5); doc.text(def.s1Title, L + 4, y); y += 4;
  const rows = [
    ['titular', insp.datos.titular], ['nif', insp.datos.nif], ['rega', insp.datos.rega],
    ['vetNombre', insp.datos.vetNombre], ['vetColegiado', insp.datos.vetColegiado],
    ['numero', insp.numero], ['fecha', fmtDate(insp.fecha)]
  ];
  doc.setDrawColor(0); doc.setLineWidth(0.2);
  const labW = 62, rowH = 9, tX = L - 4, tW = W + 8;
  rows.forEach(([k, v]) => {
    doc.setFillColor(...GREY); doc.rect(tX, y, labW, rowH, 'FD');
    doc.rect(tX + labW, y, tW - labW, rowH);
    font('bold', 8.5); doc.text(def.s1Labels[k], tX + 2, y + 5.8);
    font('normal', 9.5);
    doc.text(doc.splitTextToSize(String(v || ''), tW - labW - 4)[0] || '', tX + labW + 2, y + 5.8);
    y += rowH;
  });
  y += 6;

  // ---------- 2. Clasificación zootécnica ----------
  heading(def.s2Title);
  const clas = [...(insp.clasificacion?.selected || [])];
  if (insp.clasificacion?.otra) clas.push(insp.clasificacion.otra);
  (clas.length ? clas : ['']).forEach(c => { ensure(6); font('normal', 9); doc.text('•', L + 8, y); doc.text(doc.splitTextToSize(c, W - 16), L + 13, y); y += 5.5; });

  // ---------- 3. Evaluación ----------
  heading(def.s3Title);
  const colX = [130, 151, 172], colW = 21;

  function tableHeader(cols) {
    ensure(20);
    doc.setFillColor(...BLUE); doc.rect(L, y, W, 9, 'F');
    font('bold', 8.5, [255, 255, 255]);
    doc.text('Criterio Evaluado', L + 3, y + 5.8);
    cols.forEach((c, i) => {
      const parts = doc.splitTextToSize(c, colW - 1);
      doc.text(parts, colX[i] + colW / 2, y + (parts.length > 1 ? 4 : 5.8), { align: 'center' });
    });
    y += 14;
  }

  function criterionRow(c) {
    const a = (insp.answers || {})[c.id] || {};
    const segs = [{ t: c.text }];
    if (c.cond) segs.push({ t: c.cond, s: 'bold' });
    if (c.bold) segs.push({ t: c.bold, s: 'bold' });
    const lines = richLines(segs, colX[0] - L - 6, 8.5);
    const obs = (a.obs || '') + fotoRef(photosFor(c.id));
    font('italic', 8);
    const obsLines = obs.trim() ? doc.splitTextToSize('Observaciones: ' + obs.trim(), W - 6) : [];
    const h = Math.max(lines.length * lh(8.5) * 1.25, 4) + (obsLines.length ? obsLines.length * lh(8) * 1.25 + 1.5 : 0) + 4;
    ensure(h);
    const top = y;
    drawRich(lines, L + 3, y, 8.5);
    const mark = (i, sel, prefix = '') => {
      font(sel ? 'bold' : 'normal', 9, sel ? [0, 0, 0] : [60, 60, 60]);
      doc.text(prefix + (sel ? '[ X ]' : '[   ]'), colX[i] + colW / 2, top, { align: 'center' });
    };
    if (a.na) {
      font('italic', 8.5, [80, 80, 80]);
      doc.text('No aplica', colX[1] + colW / 2, top, { align: 'center' });
    } else if (c.type === 'cmd') {
      ['C', 'M', 'D'].forEach((v, i) => mark(i, a.v === v));
    } else if (c.type === 'sige') {
      ['SI', 'NO', 'ELAB'].forEach((v, i) => mark(i, a.v === v));
    } else if (c.type === 'yesno') {
      mark(0, a.v === 'SI', 'Sí '); mark(2, a.v === 'NO', 'No ');
    } else if (c.type === 'presvet') {
      font('bold', 9);
      doc.text(doc.splitTextToSize(a.v || '', 3 * colW - 2), colX[1] + colW / 2, top, { align: 'center' });
    }
    y += lines.length * lh(8.5) * 1.25 + 1;
    if (obsLines.length) {
      font('italic', 8, [70, 70, 70]);
      doc.text(obsLines, L + 3, y + 1.5);
      y += obsLines.length * lh(8) * 1.25 + 1.5;
    }
    y += 0.5;
    doc.setDrawColor(225); doc.setLineWidth(0.15); doc.line(L, y, R, y);
    y += 5;
  }

  def.blocks.forEach(b => {
    ensure(45); // no dejar el título del bloque solo al final de la página
    heading(b.title, 9);
    tableHeader(['Correcto', 'Mejorable', 'Deficiente']);
    b.criteria.forEach(criterionRow);
    y += 3;
  });

  // ---------- 4. SIGE ----------
  ensure(30);
  y += 4; font('bold', 9.5); doc.text(def.sige.title, L, y);
  const tw = doc.getTextWidth(def.sige.title + ' ');
  font('bold', 9.5, [90, 90, 90]); doc.text(def.sige.subtitle, L + tw, y); y += 6;
  tableHeader(['Sí', 'No', 'En elaboración']);
  criterionRow(def.sige.criterion);

  // ---------- 5. Hallazgos ----------
  heading(def.s5Title);
  function bulletList(items, emptyText) {
    const list = items.length ? items : [{ text: emptyText }];
    list.forEach(it => {
      font('normal', 9);
      const lines = doc.splitTextToSize(it.text, W - 18);
      ensure(lines.length * lh(9) * 1.3 + 3);
      doc.text('•', L + 8, y);
      doc.text(lines, L + 13, y);
      y += lines.length * lh(9) * 1.3 + 2.5;
    });
  }
  heading(def.s51Title, 9, 4);
  bulletList((insp.deficiencias || []).filter(d => d.text.trim()).map(d => ({ text: d.text.trim() + fotoRef(photosFor('def:' + d.id)) })), 'No se registran deficiencias.');
  heading(def.s52Title, 9, 4);
  bulletList((insp.mejoras || []).filter(d => d.text.trim()).map(d => ({ text: d.text.trim() })), 'No se registran puntos de mejora.');
  heading(def.s53Title, 9, 4);
  if ((insp.recomendaciones || '').trim()) {
    insp.recomendaciones.trim().split(/\n+/).forEach(p => { paragraph(p, 'normal', 9, L + 4, W - 4); y += 1.5; });
  } else paragraph('—', 'normal', 9, L + 4);

  // ---------- Validación y firmas ----------
  if (y > 150) newPage(); else y += 6;
  heading(def.validationTitle);
  paragraph(def.validationText, 'italic', 8.8, L + 4, W - 6);
  y += 3;
  paragraph(def.custodyText, 'bold', 8.8, L, W);
  y += 8;
  ensure(70);
  const sigCols = [{ x: L + 2, who: 'vet', title: def.sigVetTitle }, { x: L + 92, who: 'titular', title: def.sigOwnerTitle }];
  const sy = y;
  sigCols.forEach(col => {
    const f = (insp.firmas || {})[col.who];
    let yy = sy;
    font('bold', 9);
    const t = doc.splitTextToSize(col.title, 80);
    doc.text(t, col.x, yy); yy += 2 * 4.5 + 2;
    if (f && f.img && f.inspectionId === insp.id) doc.addImage(f.img, 'JPEG', col.x + 8, yy, 64, 25);
    yy += 30;
    font('bold', 9); doc.text('Fdo.:', col.x, yy);
    font('normal', 9); doc.text(f?.nombre || '', col.x + 10, yy - 0.8);
    doc.setDrawColor(0); doc.setLineWidth(0.3); doc.line(col.x + 9, yy + 0.5, col.x + 84, yy + 0.5);
    yy += 10;
    font('normal', 9);
    doc.text('Fecha:  ' + (f?.fecha ? fmtDate(f.fecha).replace(/\//g, ' / ') : '______ / ______ / ______'), col.x, yy);
  });
  y = sy + 60;

  // ---------- Anexo fotográfico ----------
  if (sortedPhotos.length) {
    newPage();
    heading('ANEXO FOTOGRÁFICO');
    const critName = {}; crits.forEach(c => { critName[c.id] = c.id + '. ' + c.text; });
    const defIdx = {}; (insp.deficiencias || []).forEach((d, i) => { defIdx['def:' + d.id] = 'Deficiencia ' + (i + 1) + ': ' + d.text; });
    const cw = 84;
    for (let i = 0; i < sortedPhotos.length; i++) {
      const p = sortedPhotos[i];
      const dims = await imgSize(p.dataUrl);
      const ph = Math.min(80, cw * dims.h / dims.w), pw = ph * dims.w / dims.h;
      const col = i % 2;
      if (col === 0) ensure(ph + 22);
      const x = L + col * (cw + 2);
      doc.addImage(p.dataUrl, 'JPEG', x + (cw - pw) / 2, y, pw, ph);
      font('bold', 8); doc.text('Foto n.º ' + photoNum[p.id], x, y + ph + 4);
      font('normal', 7.5, [60, 60, 60]);
      const cap = [critName[p.ref] || defIdx[p.ref] || 'General', p.caption].filter(Boolean).join(' — ');
      doc.text(doc.splitTextToSize(cap, cw).slice(0, 3), x, y + ph + 8);
      if (col === 1 || i === sortedPhotos.length - 1) y += ph + 22;
    }
  }

  // ---------- Pie de página ----------
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    font('normal', 8.5, [90, 90, 90]);
    doc.text('Página ' + i, PW / 2, PH - 10, { align: 'center' });
    font('normal', 7, [140, 140, 140]);
    doc.text('Informe n.º ' + insp.numero, L, PH - 10);
  }
  return doc.output('blob');
}

function imgSize(src) {
  return new Promise(res => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res({ w: 4, h: 3 }); i.src = src; });
}
function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
