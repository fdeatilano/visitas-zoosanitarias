/* Visitas Zoosanitarias — lógica de la interfaz */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const view = () => $('#view');
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const S = { insp: null, photos: [], farm: null, pdfFile: null, unlocked: false, hiddenAt: 0 };

function toast(msg, ms = 2500) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms);
}
function setTitle(t, back) {
  $('#top-title').textContent = t || 'Visitas Zoosanitarias';
  $('#save-state').textContent = '';
  const b = $('#btn-back'); b.hidden = !back; b.onclick = () => { location.hash = back; };
}
async function sha256(data) {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : await data.arrayBuffer();
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ======================================================================
// Ajustes
// ======================================================================
async function getSettings() {
  return {
    vetNombre: await DB.getSetting('vetNombre', ''),
    vetColegiado: await DB.getSetting('vetColegiado', ''),
    vetEmail: await DB.getSetting('vetEmail', ''),
    numPrefix: await DB.getSetting('numPrefix', 'VZ'),
    zootecnia: await DB.getSetting('zootecnia', DEFAULT_ZOOTECNIA),
    presvet: await DB.getSetting('presvet', DEFAULT_PRESVET),
    logo: await DB.getSetting('logo', null),
    pinHash: await DB.getSetting('pinHash', null),
    cloudUrl: await DB.getSetting('cloudUrl', ''),
    cloudToken: await DB.getSetting('cloudToken', ''),
    lastCloudSync: await DB.getSetting('lastCloudSync', null),
    lastFileBackup: await DB.getSetting('lastFileBackup', null),
    cloudSheetUrl: await DB.getSetting('cloudSheetUrl', '')
  };
}

/* Identificación del dispositivo: cada iPad/iPhone tiene un código propio que forma parte
   del número de informe, de modo que dos dispositivos nunca generan el mismo número. */
async function deviceInfo() {
  let id = await DB.getSetting('deviceId', null);
  let code = await DB.getSetting('deviceCode', null);
  if (!id) { id = uid(); await DB.setSetting('deviceId', id); }
  if (!code) {
    const ua = navigator.userAgent;
    const type = /iPhone/.test(ua) ? 'P' : (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) ? 'A' : 'X';
    code = type + Math.floor(Math.random() * 10);
    await DB.setSetting('deviceCode', code);
  }
  return { id, code };
}
/* ¿Hay informes de OTRO dispositivo con el mismo código que este? (p. ej. tras restaurar) */
async function deviceCodeConflict() {
  const { id, code } = await deviceInfo();
  return (await DB.all('inspections')).some(i => i.device === code && i.deviceId && i.deviceId !== id);
}
const activeFarms = async () => (await DB.all('farms')).filter(f => !f.mergedInto);

async function nextNumber(preview = false) {
  const prefix = await DB.getSetting('numPrefix', 'VZ');
  const { code } = await deviceInfo();
  const year = new Date().getFullYear();
  const key = `numSeq-${code}-${year}`;
  let n = (await DB.getSetting(key, 0)) + 1;
  const used = new Set((await DB.all('inspections')).map(i => i.numero));
  const fmt = k => `${prefix}-${code}-${year}-${String(k).padStart(4, '0')}`;
  while (used.has(fmt(n))) n++;
  if (!preview) await DB.setSetting(key, n);
  return fmt(n);
}

async function logoDataUrl() {
  const custom = await DB.getSetting('logo', null);
  if (custom) return custom;
  const blob = await (await fetch('img/logo.jpg')).blob();
  return new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
}

// ======================================================================
// Router
// ======================================================================
const routes = [
  [/^#?\/?$/, renderHome],
  [/^#\/farms$/, renderFarms],
  [/^#\/farm\/new(\?then=insp)?$/, m => renderFarmEdit(null, !!m[1])],
  [/^#\/farm\/([\w]+)$/, m => renderFarmEdit(m[1])],
  [/^#\/new$/, renderNewInspection],
  [/^#\/insp\/(\w+)\/(\w+)$/, m => renderEditor(m[1], m[2])],
  [/^#\/report\/(\w+)$/, m => renderReport(m[1])],
  [/^#\/history$/, renderHistory],
  [/^#\/settings$/, renderSettings]
];
async function route() {
  if (!S.unlocked && (await DB.getSetting('pinHash', null))) return renderLock();
  S.unlocked = true;
  const h = location.hash || '#/';
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) { window.scrollTo(0, 0); try { await fn(m); } catch (e) { console.error(e); view().innerHTML = `<div class="card error">Error: ${esc(e.message)}</div>`; } return; }
  }
  location.hash = '#/';
}

// ======================================================================
// Bloqueo con PIN
// ======================================================================
function renderLock() {
  setTitle('Acceso protegido');
  $('#save-state').textContent = '';
  view().innerHTML = `
    <div class="lock">
      <img src="img/logo.png" alt="" class="lock-logo">
      <h2>Introduzca su PIN</h2>
      <input type="password" inputmode="numeric" pattern="[0-9]*" id="pin" class="pin-input" maxlength="8" autocomplete="off">
      <button class="btn primary big" id="pin-ok">Entrar</button>
      <p class="muted" id="pin-msg"></p>
    </div>`;
  const go = async () => {
    const h = await sha256('vz:' + $('#pin').value);
    if (h === await DB.getSetting('pinHash')) { S.unlocked = true; route(); }
    else { $('#pin-msg').textContent = 'PIN incorrecto'; $('#pin').value = ''; }
  };
  $('#pin-ok').onclick = go;
  $('#pin').onkeydown = e => { if (e.key === 'Enter') go(); };
  setTimeout(() => $('#pin').focus(), 100);
}
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) S.hiddenAt = Date.now();
  else if (S.hiddenAt && Date.now() - S.hiddenAt > 5 * 60 * 1000 && await DB.getSetting('pinHash', null)) {
    S.unlocked = false; route();
  }
});

// ======================================================================
// Inicio
// ======================================================================
async function renderHome() {
  setTitle();
  const [insps, farms, st, pend] = await Promise.all([liveInsps(), activeFarms(), getSettings(), Sync.pending()]);
  const drafts = insps.filter(i => i.status !== 'finalizada').sort((a, b) => b.updatedAt - a.updatedAt);
  const recent = insps.filter(i => i.status === 'finalizada').sort((a, b) => (b.finalizedAt || 0) - (a.finalizedAt || 0)).slice(0, 5);
  const daysSince = d => d ? Math.floor((Date.now() - new Date(d)) / 86400000) : Infinity;
  let backupWarn = '';
  if (!st.cloudUrl && daysSince(st.lastFileBackup) > 7 && insps.length)
    backupWarn = `<div class="card warn">⚠️ No hay copia en Google configurada y la última copia manual ${st.lastFileBackup ? 'es de hace ' + daysSince(st.lastFileBackup) + ' días' : 'no existe'}. <a href="#/settings">Hacer copia de seguridad</a></div>`;
  else if (st.cloudUrl && pend.count)
    backupWarn = `<div class="card info">☁️ ${pend.count} elemento(s) pendientes de copiar a Google. Se enviarán automáticamente al haber conexión. <button class="btn small" id="sync-now">Sincronizar ahora</button></div>`;

  if (await deviceCodeConflict()) backupWarn += `<div class="card warn">⚠️ Otro dispositivo usa el mismo código de numeración que este. Cámbielo en <a href="#/settings">Ajustes</a> para evitar números de informe repetidos.</div>`;
  if (!st.vetNombre) backupWarn += `<div class="card warn">Configure sus datos de veterinario en <a href="#/settings">Ajustes</a> para que se rellenen automáticamente en cada informe.</div>`;

  view().innerHTML = `
    <div class="home">
      ${backupWarn}
      <div class="home-actions">
        <a class="tile primary" href="#/new"><span class="tile-ico">＋</span>Nueva inspección</a>
        <a class="tile" href="#/farms"><span class="tile-ico">🏠</span>Explotaciones <small>${farms.length}</small></a>
        <a class="tile" href="#/history"><span class="tile-ico">🗂</span>Historial <small>${insps.length}</small></a>
        <a class="tile" href="#/settings"><span class="tile-ico">⚙︎</span>Ajustes y copias</a>
      </div>
      ${drafts.length ? `<h2>Inspecciones en curso</h2><div class="list">${drafts.map(inspRow).join('')}</div>` : ''}
      ${recent.length ? `<h2>Últimos informes finalizados</h2><div class="list">${recent.map(inspRow).join('')}</div>` : ''}
    </div>`;
  const b = $('#sync-now'); if (b) b.onclick = async () => { b.disabled = true; await doSync(false); renderHome(); };
}

function inspRow(i) {
  const href = i.status === 'finalizada' ? `#/report/${i.id}` : `#/insp/${i.id}/datos`;
  const s = Sync.summary(i);
  return `<a class="row" href="${href}">
    <div class="row-main"><strong>${esc(i.datos.titular || '(sin titular)')}</strong>
      <span class="muted">${i.datos.rega ? 'REGA ' + esc(i.datos.rega) : '<span class="badge mid">REGA pendiente</span>'} · Nº ${esc(i.numero)}</span></div>
    <div class="row-side"><span>${fmtDate(i.fecha)}</span>
      <span class="badge ${i.status === 'finalizada' ? 'ok' : 'draft'}">${i.status === 'finalizada' ? 'Finalizada' : 'Borrador'}</span>
      ${s.D ? `<span class="badge bad">${s.D} def.</span>` : ''}${s.M ? `<span class="badge mid">${s.M} mej.</span>` : ''}
      ${i.syncedAt === i.updatedAt ? '<span class="badge cloud" title="Copiado en Google">☁︎</span>' : ''}</div>
    ${i.status !== 'finalizada' ? `<button class="row-del" data-del-insp="${i.id}" aria-label="Eliminar borrador" title="Eliminar borrador">🗑</button>` : ''}</a>`;
}

/* Inspecciones visibles (las eliminadas se conservan solo como marca para sincronizar el borrado) */
const liveInsps = async () => (await DB.all('inspections')).filter(i => !i.deleted);

/* Elimina un borrador. Los informes finalizados no se pueden eliminar (custodia mínima de 3 años).
   Se borran respuestas, fotos y firmas; queda una marca mínima «eliminada» para que el borrado
   llegue a Google y no reaparezca al restaurar en este u otro dispositivo. */
async function deleteDraft(id) {
  const i = await DB.get('inspections', id);
  if (!i || i.deleted) return false;
  if (i.status === 'finalizada') { alert('Los informes finalizados no se pueden eliminar: deben conservarse un mínimo de 3 años.'); return false; }
  if (!confirm(`¿Eliminar el borrador ${i.numero}${i.datos?.titular ? ' de ' + i.datos.titular : ''}?\n\nSe borrarán sus respuestas, fotos y firmas. Esta acción no se puede deshacer.`)) return false;
  if (S.insp && S.insp.id === id) { clearTimeout(saveTimer); S.dirty = false; S.insp = null; S.photos = []; }
  for (const p of await DB.byIndex('photos', 'inspectionId', id)) await DB.del('photos', p.id);
  const now = Date.now();
  await DB.put('inspections', {
    id, farmId: i.farmId, numero: i.numero, fecha: i.fecha, device: i.device, deviceId: i.deviceId,
    datos: { titular: i.datos?.titular || '', nif: i.datos?.nif || '', rega: i.datos?.rega || '', vetNombre: i.datos?.vetNombre || '' },
    status: 'eliminada', deleted: true, createdAt: i.createdAt, deletedAt: now, updatedAt: now, syncedAt: i.syncedAt
  });
  toast('Borrador eliminado');
  Sync.run();
  return true;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-del-insp]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (await deleteDraft(b.dataset.delInsp)) route();
}, true);

// ======================================================================
// Explotaciones
// ======================================================================
function farmMatches(f, q) {
  q = norm(q).trim(); if (!q) return true;
  return [f.titular, f.rega, f.nif, f.municipio].some(v => norm(v).includes(q));
}
async function renderFarms() {
  setTitle('Explotaciones', '#/');
  const [farms, insps] = await Promise.all([activeFarms(), liveInsps()]);
  farms.sort((a, b) => norm(a.titular).localeCompare(norm(b.titular)));
  const stats = {};
  insps.forEach(i => { const s = stats[i.farmId] ||= { n: 0, last: '' }; s.n++; if (i.fecha > s.last) s.last = i.fecha; });
  view().innerHTML = `
    <div class="toolbar">
      <input type="search" id="q" class="search" placeholder="Buscar por REGA, titular o NIF/CIF…">
      <a class="btn primary" href="#/farm/new">＋ Nueva explotación</a>
    </div>
    <div class="list" id="farm-list"></div>`;
  const draw = () => {
    const q = $('#q').value;
    const list = farms.filter(f => farmMatches(f, q));
    $('#farm-list').innerHTML = list.length ? list.map(f => `
      <a class="row" href="#/farm/${f.id}">
        <div class="row-main"><strong>${esc(f.titular)}</strong>
        <span class="muted">${regaLabel(f)} · ${esc(f.nif)} · ${esc(f.municipio)}</span>${f.especie ? `<span class="muted small">${esc(f.especie)}</span>` : ''}</div>
        <div class="row-side"><span class="muted">${stats[f.id]?.n || 0} visita(s)</span>${stats[f.id]?.last ? `<span>Última: ${fmtDate(stats[f.id].last)}</span>` : ''}</div>
      </a>`).join('') : `<p class="empty">No hay explotaciones${q ? ' que coincidan' : ' registradas'}.</p>`;
  };
  $('#q').oninput = draw; draw();
}

const regaLabel = f => f.rega ? `REGA ${esc(f.rega)}` : '<span class="badge mid">REGA pendiente</span>';

const FARM_FIELDS = [
  ['titular', 'Nombre del titular o razón social', 'text', true],
  ['nif', 'NIF / CIF', 'text', true],
  ['rega', 'Código REGA (si no lo tiene, puede completarlo en la visita)', 'text', false],
  ['direccion', 'Dirección', 'text'],
  ['municipio', 'Municipio', 'text'],
  ['provincia', 'Provincia', 'text'],
  ['telefono', 'Teléfono de contacto (WhatsApp)', 'tel'],
  ['email', 'Correo electrónico', 'email'],
  ['especie', 'Especie o actividad principal', 'text'],
  ['observaciones', 'Observaciones', 'textarea']
];

async function renderFarmEdit(id, thenInsp) {
  const farm = id ? await DB.get('farms', id) : { id: uid(), createdAt: Date.now() };
  if (!farm) { location.hash = '#/farms'; return; }
  if (farm.mergedInto) { location.hash = '#/farm/' + farm.mergedInto; return; }
  setTitle(id ? farm.titular : 'Nueva explotación', thenInsp ? '#/new' : '#/farms');
  const insps = id ? (await DB.byIndex('inspections', 'farmId', id)).filter(i => !i.deleted).sort((a, b) => b.fecha.localeCompare(a.fecha)) : [];
  view().innerHTML = `
    <div class="card">
      <h2>${id ? 'Ficha de la explotación' : 'Alta de explotación'}</h2>
      <div class="grid2">
        ${FARM_FIELDS.map(([k, label, type, req]) => `
          <label class="field ${type === 'textarea' ? 'full' : ''}"><span>${label}${req ? ' *' : ''}</span>
          ${type === 'textarea' ? `<textarea name="${k}" rows="3">${esc(farm[k])}</textarea>`
            : `<input name="${k}" type="${type}" value="${esc(farm[k])}" ${k === 'rega' ? 'autocapitalize="characters"' : ''}>`}</label>`).join('')}
      </div>
      <div class="actions">
        <button class="btn primary big" id="save-farm">${thenInsp ? 'Guardar y crear inspección' : 'Guardar'}</button>
        ${id ? `<button class="btn big" id="new-insp">＋ Nueva inspección</button>` : ''}
      </div>
    </div>
    ${id ? `<h2>Historial de visitas</h2><div class="list">${insps.length ? insps.map(inspRow).join('') : '<p class="empty">Sin visitas registradas.</p>'}</div>` : ''}`;

  const collect = () => { const o = {}; FARM_FIELDS.forEach(([k]) => { o[k] = $(`[name=${k}]`).value.trim(); }); o.rega = o.rega.toUpperCase(); o.nif = o.nif.toUpperCase(); return o; };
  const save = async () => {
    const d = collect();
    if (!d.titular || !d.nif) { toast('Titular y NIF/CIF son obligatorios'); return null; }
    const dup = d.rega ? (await activeFarms()).find(f => f.id !== farm.id && regaKey(f.rega) === regaKey(d.rega)) : null;
    if (dup) {
      if (confirm(`Ya existe una explotación con el REGA ${d.rega} (${dup.titular}).\n\n¿Abrir esa ficha?`)) location.hash = '#/farm/' + dup.id;
      return null;
    }
    const rec = { ...farm, ...d, updatedAt: Date.now() };
    await DB.put('farms', rec); toast('Explotación guardada'); Sync.run();
    return rec;
  };
  $('#save-farm').onclick = async () => {
    const rec = await save(); if (!rec) return;
    if (thenInsp) { const i = await createInspection(rec); location.hash = `#/insp/${i.id}/datos`; }
    else if (!id) location.hash = `#/farm/${rec.id}`;
  };
  const ni = $('#new-insp');
  if (ni) ni.onclick = async () => { const rec = await save(); if (rec) { const i = await createInspection(rec); location.hash = `#/insp/${i.id}/datos`; } };
}

// ======================================================================
// Nueva inspección
// ======================================================================
async function renderNewInspection() {
  setTitle('Nueva inspección', '#/');
  const farms = (await activeFarms()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  view().innerHTML = `
    <div class="card">
      <h2>¿Qué explotación va a visitar?</h2>
      <div class="toolbar">
        <input type="search" id="q" class="search" placeholder="Buscar por REGA, titular o NIF/CIF…" autofocus>
        <a class="btn primary" href="#/farm/new?then=insp">＋ Dar de alta nueva</a>
      </div>
      <div class="list" id="farm-list"></div>
    </div>`;
  const draw = () => {
    const list = farms.filter(f => farmMatches(f, $('#q').value)).slice(0, 50);
    $('#farm-list').innerHTML = list.length ? list.map(f => `
      <button class="row" data-id="${f.id}">
        <div class="row-main"><strong>${esc(f.titular)}</strong><span class="muted">${regaLabel(f)} · ${esc(f.nif)} · ${esc(f.municipio)}</span>${f.especie ? `<span class="muted small">${esc(f.especie)}</span>` : ''}</div>
        <div class="row-side"><span class="btn small primary">Iniciar ›</span></div>
      </button>`).join('') : '<p class="empty">No se encontró ninguna explotación. Puede darla de alta.</p>';
    $$('#farm-list [data-id]').forEach(b => b.onclick = async () => {
      const f = farms.find(x => x.id === b.dataset.id);
      const i = await createInspection(f);
      location.hash = `#/insp/${i.id}/datos`;
    });
  };
  $('#q').oninput = draw; draw();
}

async function createInspection(farm) {
  const st = await getSettings();
  const prev = (await DB.byIndex('inspections', 'farmId', farm.id)).filter(i => !i.deleted).sort((a, b) => b.createdAt - a.createdAt)[0];
  const now = Date.now();
  const dev = await deviceInfo();
  const insp = {
    id: uid(), farmId: farm.id, numero: await nextNumber(), fecha: today(), status: 'borrador',
    device: dev.code, deviceId: dev.id,
    formVersion: FORM_DEF.version, formDef: JSON.parse(JSON.stringify(FORM_DEF)),
    datos: { titular: farm.titular, nif: farm.nif, rega: farm.rega, vetNombre: st.vetNombre, vetColegiado: st.vetColegiado },
    clasificacion: prev ? JSON.parse(JSON.stringify(prev.clasificacion || { selected: [], otra: '' })) : { selected: [], otra: '' },
    answers: {}, deficiencias: [], mejoras: [], recomendaciones: '', firmas: {},
    visited: {}, createdAt: now, updatedAt: now
  };
  await DB.put('inspections', insp);
  return insp;
}

// ======================================================================
// Editor de inspección
// ======================================================================
function sectionsOf(def) {
  return [
    { id: 'datos', label: '1. Datos identificativos' },
    { id: 'clasif', label: '2. Clasificación zootécnica' },
    ...def.blocks.map(b => ({ id: b.id, label: `3${b.id}. ${b.short}` })),
    { id: 'sige', label: '4. SIGE' },
    { id: 'hallazgos', label: '5. Hallazgos y plan de acción' },
    { id: 'firmas', label: 'Validación y firmas' },
    { id: 'resumen', label: 'Revisión y PDF' }
  ];
}

function sectionStatus(insp, sec) {
  const def = insp.formDef, ans = insp.answers || {};
  const answered = c => { const a = ans[c.id]; return a && (a.na || a.v); };
  switch (sec) {
    case 'datos': { const d = insp.datos; const n = ['titular', 'nif', 'rega', 'vetNombre', 'vetColegiado'].filter(k => (d[k] || '').trim()).length + (insp.numero ? 1 : 0) + (insp.fecha ? 1 : 0); return n === 7 ? 'done' : n ? 'partial' : 'empty'; }
    case 'clasif': return (insp.clasificacion.selected.length || insp.clasificacion.otra.trim()) ? 'done' : 'empty';
    case 'sige': return answered(def.sige.criterion) ? 'done' : 'empty';
    case 'hallazgos': return insp.visited?.hallazgos ? 'done' : 'empty';
    case 'firmas': { const n = ['vet', 'titular'].filter(k => insp.firmas?.[k]?.img).length; return n === 2 ? 'done' : n ? 'partial' : 'empty'; }
    case 'resumen': return insp.status === 'finalizada' ? 'done' : 'empty';
    default: {
      const b = def.blocks.find(x => x.id === sec); if (!b) return 'empty';
      const n = b.criteria.filter(answered).length;
      return n === b.criteria.length ? 'done' : n ? 'partial' : 'empty';
    }
  }
}
function missingItems(insp) {
  const out = [];
  sectionsOf(insp.formDef).forEach(s => {
    if (['firmas', 'resumen'].includes(s.id)) return;
    if (sectionStatus(insp, s.id) !== 'done') out.push(s);
  });
  return out;
}
const hasSignatures = insp => !!(insp.firmas?.vet?.img || insp.firmas?.titular?.img);

// ---------- 5.1 / 5.2 automáticos ----------
// Cada criterio «Deficiente» genera un punto en 5.1 y cada «Mejorable» uno en 5.2, con el epígrafe y sus
// observaciones. El texto se actualiza solo al cambiar las observaciones, salvo que el punto se haya editado
// a mano en el apartado 5. Si el criterio deja de ser mejorable/deficiente, el punto automático desaparece.
const findingText = (c, obs) => `${c.text.replace(/\.$/, '')}${obs ? ': ' + obs : '.'}`;
function syncFindings(insp) {
  if (!insp || insp.status === 'finalizada' || hasSignatures(insp)) return false;
  const crits = allCriteria(insp.formDef).filter(c => c.type === 'cmd');
  const order = Object.fromEntries(crits.map((c, i) => [c.id, i]));
  const before = JSON.stringify([insp.deficiencias, insp.mejoras, insp.findingsSkip]);
  const photoRefs = new Set((S.photos || []).map(p => p.ref));
  for (const [key, val] of [['deficiencias', 'D'], ['mejoras', 'M']]) {
    let list = insp[key] ||= [];
    // Puntos antiguos creados con el botón «Añadir a…»: se vinculan a su criterio.
    for (const it of list) {
      if (it.critId) continue;
      const c = crits.find(c => { const base = c.text.replace(/\.$/, ''); return it.text === base + '.' || it.text.startsWith(base + ': '); });
      if (c && !list.some(o => o.critId === c.id)) {
        // Si el texto es el que generaba el botón con unas observaciones anteriores (vacías o más cortas), pasa a ser automático.
        const base = c.text.replace(/\.$/, ''), obsNow = (insp.answers[c.id]?.obs || '').trim();
        const old = it.text === base + '.' ? '' : it.text.slice(base.length + 2);
        it.critId = c.id; it.edited = !obsNow.startsWith(old);
      }
    }
    const skip = insp.findingsSkip ||= {};
    for (const k of Object.keys(skip)) { const [cid, v] = k.split('|'); const a = insp.answers[cid]; if (!a || a.na || a.v !== v) delete skip[k]; }
    const want = crits.filter(c => { const a = insp.answers[c.id]; return a && !a.na && a.v === val && !skip[c.id + '|' + val]; });
    const wantIds = new Set(want.map(c => c.id));
    // Quita los automáticos cuyo criterio ya no tiene esa valoración (los editados a mano o con fotos se conservan).
    list = list.filter(it => !it.critId || wantIds.has(it.critId) || it.edited || photoRefs.has('def:' + it.id));
    for (const c of want) {
      const text = findingText(c, (insp.answers[c.id].obs || '').trim());
      const it = list.find(o => o.critId === c.id);
      if (!it) list.push({ id: uid(), critId: c.id, text });
      else if (!it.edited) it.text = text;
    }
    // Orden: primero los vinculados, en el orden del formulario; después los añadidos a mano.
    const linked = list.filter(it => it.critId).sort((a, b) => (order[a.critId] ?? 1e9) - (order[b.critId] ?? 1e9));
    insp[key] = [...linked, ...list.filter(it => !it.critId)];
  }
  return JSON.stringify([insp.deficiencias, insp.mejoras, insp.findingsSkip]) !== before;
}

let saveTimer = null;
function scheduleSave() {
  $('#save-state').textContent = 'Guardando…';
  S.dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}
async function saveNow() {
  clearTimeout(saveTimer);
  if (!S.insp || !S.dirty) return;
  S.dirty = false;
  syncFindings(S.insp);
  S.insp.updatedAt = Date.now();
  await DB.put('inspections', S.insp);
  $('#save-state').textContent = '✓ Guardado';
  updateNavStatus();
}
window.addEventListener('pagehide', saveNow);

function updateNavStatus() {
  if (!S.insp) return;
  $$('.secnav [data-sec]').forEach(a => { a.dataset.status = sectionStatus(S.insp, a.dataset.sec); });
}

async function renderEditor(id, sec) {
  if (!S.insp || S.insp.id !== id) {
    await saveNow();
    S.insp = await DB.get('inspections', id);
    S.photos = S.insp ? await DB.byIndex('photos', 'inspectionId', id) : [];
    if (syncFindings(S.insp)) { S.dirty = true; await saveNow(); }
  }
  const insp = S.insp;
  if (!insp || insp.deleted) { S.insp = null; location.hash = '#/'; return; }
  if (insp.status === 'finalizada') { location.hash = '#/report/' + id; return; }
  const secs = sectionsOf(insp.formDef);
  const idx = secs.findIndex(s => s.id === sec);
  if (idx < 0) { location.hash = `#/insp/${id}/datos`; return; }
  if (sec === 'hallazgos' && !insp.visited?.hallazgos) { insp.visited = { ...insp.visited, hallazgos: true }; scheduleSave(); }
  setTitle(`${insp.numero} · ${insp.datos.titular}`, '#/');
  $('#save-state').textContent = '✓ Guardado';
  const locked = hasSignatures(insp) && sec !== 'firmas' && sec !== 'resumen';
  const prev = secs[idx - 1], next = secs[idx + 1];

  view().innerHTML = `
    <div class="editor">
      <nav class="secnav">${secs.map(s => `<a href="#/insp/${id}/${s.id}" data-sec="${s.id}" class="${s.id === sec ? 'active' : ''}" data-status="${sectionStatus(insp, s.id)}"><i></i>${esc(s.label)}</a>`).join('')}
        <button class="secnav-del" data-del-insp="${id}">🗑 Eliminar borrador</button></nav>
      <section class="secbody">
        ${locked ? `<div class="card warn">🔒 Hay firmas recogidas: el formulario está bloqueado para evitar cambios tras la firma. <button class="btn small" id="unlock-sigs">Borrar firmas y editar</button></div>` : ''}
        <div class="sec-progress">Apartado ${idx + 1} de ${secs.length} · ${secs.filter(s => sectionStatus(insp, s.id) === 'done').length} completos</div>
        <div id="secbody" class="${locked ? 'locked' : ''}"></div>
        <div class="pager">
          ${prev ? `<a class="btn big" href="#/insp/${id}/${prev.id}">‹ <span class="long">${esc(prev.label)}</span><span class="short">Anterior</span></a>` : '<span></span>'}
          ${next ? `<a class="btn big primary" href="#/insp/${id}/${next.id}"><span class="long">${esc(next.label)}</span><span class="short">Siguiente</span> ›</a>` : ''}
        </div>
      </section>
    </div>`;
  const body = $('#secbody');
  const renderers = { datos: secDatos, clasif: secClasif, sige: secSige, hallazgos: secHallazgos, firmas: secFirmas, resumen: secResumen };
  await (renderers[sec] || secBlock)(body, sec);
  if (locked) $$('input,textarea,select,button', body).forEach(e => { e.disabled = true; });
  const u = $('#unlock-sigs');
  if (u) u.onclick = () => {
    if (!confirm('Se borrarán las firmas recogidas y deberán firmar de nuevo. ¿Continuar?')) return;
    insp.firmas = {}; scheduleSave(); renderEditor(id, sec);
  };
  $('.secnav .active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

// ---------- 1. Datos ----------
function secDatos(body) {
  const insp = S.insp, L = insp.formDef.s1Labels;
  const f = (k, v, type = 'text', extra = '') => `<label class="field ${k === 'rega' && !v ? 'pending' : ''}"><span>${L[k]}</span><input data-k="${k}" type="${type}" value="${esc(v)}" ${extra}></label>`;
  body.innerHTML = `<div class="card"><h2>${esc(insp.formDef.s1Title)}</h2>
    ${!insp.datos.rega ? '<div class="card warn">Esta explotación no tiene código REGA registrado. Escríbalo aquí: se guardará también en la ficha de la explotación.</div>' : ''}
    <div class="grid2">
      ${f('titular', insp.datos.titular)}${f('nif', insp.datos.nif)}${f('rega', insp.datos.rega, 'text', 'autocapitalize="characters" placeholder="ES000000000000"')}
      ${f('vetNombre', insp.datos.vetNombre)}${f('vetColegiado', insp.datos.vetColegiado)}
      ${f('numero', insp.numero)}${f('fecha', insp.fecha, 'date')}
    </div>
    <p class="muted">Los datos de la explotación proceden de su ficha y los del veterinario de Ajustes. Puede corregirlos para este informe.</p></div>`;
  $$('input', body).forEach(inp => inp.oninput = async () => {
    const k = inp.dataset.k;
    if (k === 'numero') insp.numero = inp.value.trim();
    else if (k === 'fecha') insp.fecha = inp.value;
    else insp.datos[k] = inp.value;
    scheduleSave();
  });
  // REGA introducido durante la visita: se normaliza y se guarda también en la ficha de la explotación
  $('[data-k=rega]', body).onchange = async e => {
    const v = e.target.value.toUpperCase().replace(/[\s.\-]/g, '');
    e.target.value = v; insp.datos.rega = v; scheduleSave();
    e.target.closest('.field').classList.toggle('pending', !v);
    if (!v) return;
    if (!/^ES\d{12}$/.test(v)) toast('Revise el código: el REGA suele tener el formato ES + 12 cifras', 4000);
    const farm = await DB.get('farms', insp.farmId);
    const other = (await activeFarms()).find(x => x.id !== insp.farmId && regaKey(x.rega) === regaKey(v));
    if (other) { alert(`Atención: el REGA ${v} ya está asignado a otra explotación (${other.titular}). Compruebe que es correcto.`); return; }
    if (!farm || regaKey(farm.rega) === regaKey(v)) return;
    if (!farm.rega || confirm(`¿Guardar también el REGA ${v} en la ficha de la explotación?\n(Ahora tiene ${farm.rega})`)) {
      farm.rega = v; farm.updatedAt = Date.now(); await DB.put('farms', farm); toast('REGA guardado también en la ficha de la explotación');
    }
  };
  $('[data-k=numero]', body).onchange = async e => {
    const v = e.target.value.trim();
    const dup = (await DB.all('inspections')).find(i => i.id !== insp.id && i.numero === v);
    if (!v || dup) { toast(v ? 'Ese número de informe ya existe' : 'El número es obligatorio'); e.target.value = insp.numero = await nextNumber(); scheduleSave(); }
  };
}

// ---------- 2. Clasificación ----------
async function secClasif(body) {
  const insp = S.insp, opts = await DB.getSetting('zootecnia', DEFAULT_ZOOTECNIA);
  const all = [...new Set([...opts, ...insp.clasificacion.selected])];
  body.innerHTML = `<div class="card"><h2>${esc(insp.formDef.s2Title)}</h2>
    <p class="muted">Seleccione una o varias clasificaciones. Las opciones se configuran en Ajustes.</p>
    <div class="chips">${all.map(o => `<button class="chip ${insp.clasificacion.selected.includes(o) ? 'on' : ''}" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>
    <label class="field full"><span>Otra / detalle</span><input id="clas-otra" value="${esc(insp.clasificacion.otra)}"></label></div>`;
  $$('.chip', body).forEach(c => c.onclick = () => {
    const o = c.dataset.o, sel = insp.clasificacion.selected;
    const i = sel.indexOf(o); if (i >= 0) sel.splice(i, 1); else sel.push(o);
    c.classList.toggle('on'); scheduleSave();
  });
  $('#clas-otra', body).oninput = e => { insp.clasificacion.otra = e.target.value; scheduleSave(); };
}

// ---------- 3. Bloques de criterios ----------
async function secBlock(body, sec) {
  const b = S.insp.formDef.blocks.find(x => x.id === sec);
  const presvet = await DB.getSetting('presvet', DEFAULT_PRESVET);
  body.innerHTML = `<div class="card"><h2>${esc(S.insp.formDef.s3Title)}</h2><h3>${esc(b.title)}</h3>
    <div class="crits">${b.criteria.map(c => critHtml(c, presvet)).join('')}</div></div>`;
  bindCrits(body, presvet);
}
async function secSige(body) {
  const s = S.insp.formDef.sige;
  body.innerHTML = `<div class="card"><h2>${esc(s.title)} <span class="muted">${esc(s.subtitle)}</span></h2>
    <div class="crits">${critHtml(s.criterion, [])}</div></div>`;
  bindCrits(body, []);
}

function critHtml(c, presvet) {
  const a = S.insp.answers[c.id] || {};
  const opts = c.type === 'cmd' ? CMD_OPTIONS : c.type === 'yesno' ? YESNO_OPTIONS : c.type === 'sige' ? SIGE_OPTIONS : presvet.map(p => ({ v: p, label: p }));
  const cls = a.na ? 'sel-NA' : (c.type === 'cmd' && a.v) ? 'sel-' + a.v : (a.v === 'NO' && c.type !== 'sige') ? 'sel-D' : '';
  const photos = S.photos.filter(p => p.ref === c.id);
  return `<div class="crit ${cls}" id="crit-${c.id}">
    <div class="crit-text"><span class="crit-id">${c.id}</span> ${esc(c.text)} ${c.cond ? `<b>${esc(c.cond)}</b>` : ''}${c.bold ? `<b>${esc(c.bold)}</b>` : ''}</div>
    <div class="opts">
      ${opts.map(o => `<button class="opt opt-${esc(o.v)} ${!a.na && a.v === o.v ? 'on' : ''}" data-act="ans" data-id="${c.id}" data-v="${esc(o.v)}">${esc(o.label)}</button>`).join('')}
      ${c.type === 'presvet' ? `<input class="opt-input" data-act="presvet-free" data-id="${c.id}" placeholder="Otro valor…" value="${esc(presvet.includes(a.v) ? '' : a.v || '')}">` : ''}
      ${c.cond ? `<button class="opt opt-na ${a.na ? 'on' : ''}" data-act="na" data-id="${c.id}">No aplica</button>` : ''}
    </div>
    <textarea class="obs" data-act="obs" data-id="${c.id}" rows="1" placeholder="Observaciones…">${esc(a.obs)}</textarea>
    <div class="photo-row">${photos.map(photoThumb).join('')}
      <button class="btn small" data-act="addphoto" data-ref="${c.id}">📷 Foto</button>
      ${c.type === 'cmd' && !a.na && a.v === 'D' ? `<span class="auto-note bad">↳ Se incluye en 5.1 Deficiencias</span>` : ''}
      ${c.type === 'cmd' && !a.na && a.v === 'M' ? `<span class="auto-note mid">↳ Se incluye en 5.2 Puntos de mejora</span>` : ''}
    </div>
  </div>`;
}
function photoThumb(p) {
  return `<span class="thumb"><img src="${p.dataUrl}" data-act="viewphoto" data-pid="${p.id}" alt="">
    <button class="thumb-x" data-act="delphoto" data-pid="${p.id}" aria-label="Eliminar foto">✕</button></span>`;
}

function bindCrits(body, presvet) {
  const insp = S.insp;
  const crit = id => allCriteria(insp.formDef).find(c => c.id === id);
  const rerender = id => {
    const el = $('#crit-' + id, body);
    const tmp = document.createElement('div'); tmp.innerHTML = critHtml(crit(id), presvet);
    el.replaceWith(tmp.firstElementChild); bindCrits(body, presvet);
  };
  $$('[data-act]', body).forEach(el => {
    const id = el.dataset.id, act = el.dataset.act;
    if (el._bound) return; el._bound = true;
    const a = () => (insp.answers[id] ||= {});
    if (act === 'ans') el.onclick = () => { const x = a(); x.na = false; x.v = x.v === el.dataset.v ? '' : el.dataset.v; scheduleSave(); rerender(id); };
    if (act === 'na') el.onclick = () => { const x = a(); x.na = !x.na; scheduleSave(); rerender(id); };
    if (act === 'obs') { autoGrow(el); el.oninput = () => { a().obs = el.value; autoGrow(el); scheduleSave(); }; }
    if (act === 'presvet-free') el.onchange = () => { const x = a(); x.na = false; x.v = el.value.trim(); scheduleSave(); rerender(id); };
    if (act === 'addphoto') el.onclick = () => pickPhotos(el.dataset.ref, () => rerender(el.dataset.ref));
    if (act === 'delphoto') el.onclick = () => deletePhoto(el.dataset.pid, () => { const p = el.closest('.crit'); if (p) rerender(p.id.slice(5)); });
    if (act === 'viewphoto') el.onclick = () => viewPhoto(el.dataset.pid);
  });
}
function autoGrow(t) { t.style.height = 'auto'; t.style.height = Math.max(44, t.scrollHeight + 2) + 'px'; }

// ---------- Fotografías ----------
let photoCb = null, photoRef = null;
function pickPhotos(ref, cb) { photoRef = ref; photoCb = cb; $('#photo-input').value = ''; $('#photo-input').click(); }
$('#photo-input').onchange = async e => {
  const files = [...e.target.files];
  for (const f of files) {
    const dataUrl = await resizeImage(f, 1600, 0.75);
    const p = { id: uid(), inspectionId: S.insp.id, ref: photoRef, dataUrl, caption: '', createdAt: Date.now() };
    await DB.put('photos', p); S.photos.push(p);
  }
  if (files.length) { scheduleSave(); toast(files.length + ' foto(s) añadida(s)'); }
  photoCb && photoCb();
};
async function resizeImage(file, max, q) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  } finally { URL.revokeObjectURL(url); }
}
async function deletePhoto(pid, cb) {
  if (!confirm('¿Eliminar esta fotografía?')) return;
  await DB.del('photos', pid); S.photos = S.photos.filter(p => p.id !== pid); scheduleSave(); cb && cb();
}
function viewPhoto(pid) {
  const p = S.photos.find(x => x.id === pid); if (!p) return;
  const ro = !S.insp || S.insp.status === 'finalizada' || hasSignatures(S.insp);
  const ov = $('#overlay');
  ov.innerHTML = `<div class="modal photo-modal"><img src="${p.dataUrl}" alt="">
    <label class="field full"><span>Pie de foto</span><input id="cap" value="${esc(p.caption)}" ${ro ? 'disabled' : ''}></label>
    <div class="actions"><button class="btn primary big" id="cap-ok">Cerrar</button></div></div>`;
  ov.classList.add('open');
  $('#cap-ok').onclick = async () => { if (!ro) { p.caption = $('#cap').value.trim(); await DB.put('photos', p); scheduleSave(); } ov.classList.remove('open'); ov.innerHTML = ''; };
}

// ---------- 5. Hallazgos ----------
function secHallazgos(body) {
  const insp = S.insp, def = insp.formDef;
  if (syncFindings(insp)) scheduleSave();
  const flagged = allCriteria(def).filter(c => { const a = insp.answers[c.id]; return a && !a.na && (a.v === 'M' || a.v === 'D'); });
  const tag = it => !it.critId ? '' : `<div class="item-tag"><a href="#/insp/${insp.id}/${allCriteria(def).find(c => c.id === it.critId)?.block || ''}">${esc(it.critId)}</a>
    ${it.edited ? `editado a mano · <button class="linkish" data-reset="${it.id}">↻ volver al texto del criterio</button>` : 'se actualiza con las observaciones del criterio'}</div>`;
  const listHtml = (key, withPhotos, ph) => `
    <div class="items" data-list="${key}">
      ${insp[key].map((it, i) => `<div class="item"><span class="item-n">${i + 1}</span>
        <div class="item-body">${tag(it)}<textarea data-k="${key}" data-i="${i}" rows="2" placeholder="${ph}">${esc(it.text)}</textarea>
        ${withPhotos ? `<div class="photo-row">${S.photos.filter(p => p.ref === 'def:' + it.id).map(photoThumb).join('')}<button class="btn small" data-addphoto="def:${it.id}">📷 Foto</button></div>` : ''}</div>
        <button class="icon-btn danger" data-del="${key}" data-i="${i}" aria-label="Eliminar">🗑</button></div>`).join('')}
      <button class="btn" data-add="${key}">＋ Añadir</button>
    </div>`;
  body.innerHTML = `<div class="card"><h2>${esc(def.s5Title)}</h2>
    ${flagged.length ? `<div class="flagged"><strong>Criterios valorados como mejorables o deficientes:</strong>
      <ul>${flagged.map(c => `<li class="${insp.answers[c.id].v === 'D' ? 'bad' : 'mid'}"><a href="#/insp/${insp.id}/${c.block === 'SIGE' ? 'sige' : c.block}">${c.id}</a> ${esc(c.text)} — <b>${insp.answers[c.id].v === 'D' ? 'Deficiente' : 'Mejorable'}</b>
        ${(insp.answers[c.id].obs || '').trim() ? `<div class="flag-obs"><span>Observaciones:</span> ${esc(insp.answers[c.id].obs.trim())}</div>` : '<div class="flag-obs none">Sin observaciones</div>'}</li>`).join('')}</ul></div>` : ''}
    <h3>${esc(def.s51Title)}</h3>${listHtml('deficiencias', true, 'Describa la deficiencia…')}
    <h3>${esc(def.s52Title)}</h3>${listHtml('mejoras', false, 'Punto de mejora comprometido…')}
    <h3>${esc(def.s53Title)}</h3>
    <textarea id="recom" class="big-text" rows="8" placeholder="Recomendaciones del veterinario…">${esc(insp.recomendaciones)}</textarea></div>`;
  $$('textarea[data-k]', body).forEach(t => {
    autoGrow(t);
    t.oninput = () => { const it = insp[t.dataset.k][+t.dataset.i]; it.text = t.value; autoGrow(t); scheduleSave(); };
    // Al editar a mano un punto automático, deja de sobrescribirse con las observaciones del criterio.
    t.onchange = () => {
      const it = insp[t.dataset.k][+t.dataset.i]; if (!it.critId || it.edited) return;
      it.edited = true; scheduleSave();
      const tg = t.previousElementSibling; // se actualiza la etiqueta sin redibujar, para no perder el foco
      if (tg?.classList.contains('item-tag')) { const x = document.createElement('div'); x.innerHTML = tag(it); tg.replaceWith(x.firstElementChild); bindReset(); }
    };
  });
  const bindReset = () => $$('[data-reset]', body).forEach(b => b.onclick = () => {
    const it = [...insp.deficiencias, ...insp.mejoras].find(x => x.id === b.dataset.reset); if (!it) return;
    it.edited = false; syncFindings(insp); scheduleSave(); secHallazgos(body);
  });
  bindReset();
  $$('[data-add]', body).forEach(b => b.onclick = () => { insp[b.dataset.add].push({ id: uid(), text: '' }); scheduleSave(); secHallazgos(body); const ts = $$(`textarea[data-k=${b.dataset.add}]`, body); ts[ts.length - 1]?.focus(); });
  $$('[data-del]', body).forEach(b => b.onclick = async () => {
    const list = insp[b.dataset.del], it = list[+b.dataset.i];
    if (it.text.trim() && !confirm(it.critId ? `¿Eliminar este punto?\n\nSe generó porque el criterio ${it.critId} está valorado como ${b.dataset.del === 'deficiencias' ? 'deficiente' : 'mejorable'}. No volverá a añadirse mientras mantenga esa valoración.` : '¿Eliminar este elemento?')) return;
    if (it.critId) (insp.findingsSkip ||= {})[it.critId + '|' + (b.dataset.del === 'deficiencias' ? 'D' : 'M')] = true;
    for (const p of S.photos.filter(p => p.ref === 'def:' + it.id)) await DB.del('photos', p.id);
    S.photos = S.photos.filter(p => p.ref !== 'def:' + it.id);
    list.splice(+b.dataset.i, 1); scheduleSave(); secHallazgos(body);
  });
  $$('[data-addphoto]', body).forEach(b => b.onclick = () => pickPhotos(b.dataset.addphoto, () => secHallazgos(body)));
  $$('[data-act=delphoto]', body).forEach(b => b.onclick = () => deletePhoto(b.dataset.pid, () => secHallazgos(body)));
  $$('[data-act=viewphoto]', body).forEach(b => b.onclick = () => viewPhoto(b.dataset.pid));
  $('#recom', body).oninput = e => { insp.recomendaciones = e.target.value; scheduleSave(); };
}

// ---------- Validación y firmas ----------
function secFirmas(body) {
  const insp = S.insp, def = insp.formDef, missing = missingItems(insp);
  insp.firmas ||= {};
  const box = (who, title, defName) => {
    const f = insp.firmas[who];
    return `<div class="sigbox">
      <h3>${esc(title)}</h3>
      ${f?.img ? `<img class="sig-img" src="${f.img}" alt="Firma"><p>Fdo.: <b>${esc(f.nombre)}</b><br>Fecha: ${fmtDate(f.fecha)}</p>
        <button class="btn" data-clear="${who}">Borrar firma</button>`
        : `<label class="field"><span>Nombre del firmante (Fdo.)</span><input data-name="${who}" value="${esc(defName)}"></label>
        <button class="btn primary big" data-sign="${who}" ${missing.length ? 'disabled' : ''}>✍️ Firmar</button>`}
    </div>`;
  };
  body.innerHTML = `<div class="card legal"><h2>${esc(def.validationTitle)}</h2>
    <p class="legal-text"><i>${esc(def.validationText)}</i></p><p><b>${esc(def.custodyText)}</b></p></div>
    ${missing.length ? `<div class="card warn">Para recoger las firmas, complete antes: ${missing.map(s => `<a href="#/insp/${insp.id}/${s.id}">${esc(s.label)}</a>`).join(', ')}.</div>` : ''}
    <div class="sigs">${box('vet', def.sigVetTitle, insp.datos.vetNombre)}${box('titular', def.sigOwnerTitle, insp.datos.titular)}</div>`;
  $$('[data-sign]', body).forEach(b => b.onclick = () => {
    const who = b.dataset.sign, nombre = $(`[data-name=${who}]`, body).value.trim();
    if (!nombre) { toast('Indique el nombre del firmante'); return; }
    openSignaturePad(who === 'vet' ? def.sigVetTitle : def.sigOwnerTitle, nombre, img => {
      insp.firmas[who] = { img, nombre, fecha: today(), inspectionId: insp.id, at: Date.now() };
      scheduleSave(); secFirmas(body);
      if (insp.firmas.vet?.img && insp.firmas.titular?.img) toast('Firmas completas. Pase a «Revisión y PDF» para finalizar.', 4000);
    });
  });
  $$('[data-clear]', body).forEach(b => b.onclick = () => { if (confirm('¿Borrar esta firma?')) { delete insp.firmas[b.dataset.clear]; scheduleSave(); secFirmas(body); } });
}

function openSignaturePad(title, nombre, onOk) {
  const ov = $('#overlay');
  ov.innerHTML = `<div class="modal sig-modal">
    <h3>${esc(title)}</h3><p class="muted">Firme con el dedo o lápiz dentro del recuadro · ${esc(nombre)}</p>
    <div class="rotate-hint">↻ Gire el teléfono en horizontal para tener más espacio de firma.</div>
    <div class="canvas-wrap"><canvas id="sigc"></canvas></div>
    <div class="actions"><button class="btn big" id="sig-clear">Borrar</button><span class="spacer"></span>
    <button class="btn big" id="sig-cancel">Cancelar</button><button class="btn big primary" id="sig-ok">Aceptar firma</button></div></div>`;
  ov.classList.add('open');
  const c = $('#sigc'), dpr = window.devicePixelRatio || 1;
  const ctx = c.getContext('2d');
  let w = 0, h = 0;
  // Ajusta el lienzo al espacio disponible (proporción fija 2,56:1 como el recuadro del PDF)
  // y conserva lo ya firmado si se gira el dispositivo.
  const layout = () => {
    const prevImg = dirty ? c.toDataURL() : null;
    const wrap = $('.canvas-wrap', ov);
    const availW = Math.min(wrap.clientWidth || window.innerWidth - 48, 1000);
    const availH = Math.max(120, (wrap.clientHeight > 50 ? wrap.clientHeight : window.innerHeight * 0.5));
    w = Math.floor(Math.min(availW, availH * 2.56)); h = Math.round(w / 2.56);
    c.style.width = w + 'px'; c.style.height = h + 'px'; c.width = w * dpr; c.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0a1f5c'; ctx.fillStyle = '#0a1f5c';
    if (prevImg) { const im = new Image(); im.onload = () => ctx.drawImage(im, 0, 0, w, h); im.src = prevImg; }
  };
  let drawing = false, last = null, dirty = false;
  layout();
  const onResize = () => setTimeout(layout, 150);
  window.addEventListener('resize', onResize);
  const pos = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure || 0.5 }; };
  c.onpointerdown = e => { drawing = true; last = pos(e); c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, Math.PI * 2); ctx.fill(); dirty = true; };
  c.onpointermove = e => {
    if (!drawing) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    evs.forEach(ev => { const p = pos(ev); ctx.lineWidth = e.pointerType === 'pen' ? 1 + p.p * 2.5 : 2.4; ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; });
  };
  c.onpointerup = c.onpointercancel = () => { drawing = false; };
  const close = () => { window.removeEventListener('resize', onResize); ov.classList.remove('open'); ov.innerHTML = ''; };
  $('#sig-clear').onclick = () => { ctx.clearRect(0, 0, w, h); dirty = false; };
  $('#sig-cancel').onclick = close;
  $('#sig-ok').onclick = () => {
    if (!dirty) { toast('El recuadro está vacío'); return; }
    const out = document.createElement('canvas'); out.width = 800; out.height = Math.round(800 / 2.56);
    const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height); o.drawImage(c, 0, 0, out.width, out.height);
    onOk(out.toDataURL('image/jpeg', 0.9)); close();
  };
}

// ---------- Revisión y finalización ----------
function secResumen(body) {
  const insp = S.insp, s = Sync.summary(insp), missing = missingItems(insp);
  const sigOk = insp.firmas?.vet?.img && insp.firmas?.titular?.img;
  const nPhotos = S.photos.length;
  body.innerHTML = `<div class="card"><h2>Revisión del informe</h2>
    <div class="stats">
      <div class="stat ok"><b>${s.C}</b>Correctos</div><div class="stat mid"><b>${s.M}</b>Mejorables</div>
      <div class="stat bad"><b>${s.D}</b>Deficientes</div><div class="stat"><b>${s.NA}</b>No aplica</div>
      <div class="stat"><b>${s.nDef}</b>Deficiencias</div><div class="stat"><b>${s.nMej}</b>Puntos de mejora</div><div class="stat"><b>${nPhotos}</b>Fotos</div>
    </div>
    <ul class="checklist">
      ${sectionsOf(insp.formDef).filter(x => x.id !== 'resumen').map(x => { const st = sectionStatus(insp, x.id); return `<li class="${st}"><a href="#/insp/${insp.id}/${x.id}">${esc(x.label)}</a> — ${st === 'done' ? 'completo' : st === 'partial' ? 'incompleto' : 'pendiente'}</li>`; }).join('')}
    </ul>
    <div class="actions">
      <button class="btn big" id="preview">👁 Vista previa del PDF</button>
      <button class="btn big primary" id="finalize" ${missing.length || !sigOk ? 'disabled' : ''}>✔︎ Finalizar y generar PDF</button>
    </div>
    ${missing.length || !sigOk ? `<p class="muted">Para finalizar deben estar completos todos los apartados y recogidas las dos firmas.</p>` : '<p class="muted">Al finalizar, el informe y las firmas quedarán bloqueados y no podrán modificarse.</p>'}
    <hr><button class="btn danger" data-del-insp="${insp.id}">🗑 Eliminar este borrador</button></div>`;
  $('#preview', body).onclick = async () => {
    const blob = await buildReportPdf(insp, S.photos, await logoDataUrl());
    openBlob(blob);
  };
  $('#finalize', body).onclick = finalizeInspection;
}

async function finalizeInspection() {
  const insp = S.insp;
  if (!confirm(`¿Finalizar el informe ${insp.numero}?\n\nUna vez finalizado no podrá modificarse.`)) return;
  const btn = $('#finalize'); btn.disabled = true; btn.textContent = 'Generando PDF…';
  try {
    if (insp.firmas.vet.inspectionId !== insp.id || insp.firmas.titular.inspectionId !== insp.id) throw new Error('Las firmas no corresponden a esta inspección. Bórrelas y firme de nuevo.');
    const blob = await buildReportPdf(insp, S.photos, await logoDataUrl());
    insp.pdfHash = await sha256(blob);
    await DB.put('pdfs', { inspectionId: insp.id, blob, createdAt: Date.now() });
    insp.status = 'finalizada'; insp.finalizedAt = Date.now();
    S.dirty = true; await saveNow();
    const farm = await DB.get('farms', insp.farmId);
    if (farm) { farm.lastVisit = insp.fecha; await DB.put('farms', farm); }
    toast('Informe finalizado');
    Sync.run();
    location.hash = '#/report/' + insp.id;
  } catch (e) {
    alert('No se pudo finalizar: ' + e.message); btn.disabled = false; btn.textContent = '✔︎ Finalizar y generar PDF';
  }
}

function openBlob(blob) {
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank');
  if (!w) location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ======================================================================
// Informe finalizado: ver y compartir
// ======================================================================
const pdfName = i => `Informe ${i.numero} - ${i.datos.titular}.pdf`.replace(/[\\/:*?"<>|]/g, '_');

async function renderReport(id) {
  const insp = await DB.get('inspections', id);
  if (!insp) { location.hash = '#/'; return; }
  if (insp.status !== 'finalizada') { location.hash = `#/insp/${id}/datos`; return; }
  S.insp = null;
  const [farm, pdf, st, photos] = await Promise.all([DB.get('farms', insp.farmId), DB.get('pdfs', id), getSettings(), DB.byIndex('photos', 'inspectionId', id)]);
  S.pdfFile = pdf ? new File([pdf.blob], pdfName(insp), { type: 'application/pdf' }) : null;
  setTitle(`Informe ${insp.numero}`, farm ? '#/farm/' + farm.id : '#/history');
  const s = Sync.summary(insp);
  const ans = insp.answers || {};
  const label = (c, a) => a.na ? 'No aplica' : c.type === 'cmd' ? ({ C: 'Correcto', M: 'Mejorable', D: 'Deficiente' }[a.v] || '—') : c.type === 'yesno' ? ({ SI: 'Sí', NO: 'No' }[a.v] || '—') : c.type === 'sige' ? ({ SI: 'Sí', NO: 'No', ELAB: 'En elaboración' }[a.v] || '—') : (a.v || '—');
  view().innerHTML = `
    <div class="card">
      <div class="report-head"><div><h2>${esc(insp.datos.titular)}</h2>
        <p class="muted">REGA ${esc(insp.datos.rega)} · NIF ${esc(insp.datos.nif)} · Visita ${fmtDate(insp.fecha)}<br>
        Finalizado el ${new Date(insp.finalizedAt).toLocaleString('es-ES')} · 🔒 bloqueado ${insp.syncedAt === insp.updatedAt ? '· ☁︎ copiado en Google' : ''}</p></div>
        <div class="stats mini"><div class="stat ok"><b>${s.C}</b>Corr.</div><div class="stat mid"><b>${s.M}</b>Mej.</div><div class="stat bad"><b>${s.D}</b>Def.</div></div></div>
      ${S.pdfFile ? `
      <div class="share-grid">
        <button class="tile" id="open-pdf"><span class="tile-ico">📄</span>Ver PDF</button>
        <div class="share-card"><h3>Enviar al ganadero por WhatsApp</h3>
          <label class="field"><span>Teléfono</span><input id="wa-phone" type="tel" value="${esc(farm?.telefono || '')}"></label>
          <button class="btn primary big" id="share-wa">Compartir PDF…</button>
          <p class="muted small">Se abrirá la hoja de compartir del iPad: elija <b>WhatsApp</b> y el contacto. El teléfono se copia al portapapeles para buscarlo.</p></div>
        <div class="share-card"><h3>Enviar copia al veterinario por correo</h3>
          <label class="field"><span>Correo</span><input id="mail-to" type="email" value="${esc(st.vetEmail)}"></label>
          <button class="btn primary big" id="share-mail">Compartir PDF…</button>
          <p class="muted small">Elija <b>Mail</b> en la hoja de compartir; la dirección se copia al portapapeles.</p></div>
      </div>
      <p class="muted small">Huella SHA-256 del PDF: <code>${esc(insp.pdfHash)}</code></p>` : '<div class="card warn">No se encuentra el PDF en este dispositivo.</div>'}
    </div>
    <div class="card"><h2>Respuestas registradas</h2>
      <table class="answers">${allCriteria(insp.formDef).map(c => { const a = ans[c.id] || {}; const l = label(c, a); return `<tr class="${a.v === 'D' && !a.na ? 'bad' : a.v === 'M' && !a.na ? 'mid' : ''}"><td>${c.id}</td><td>${esc(c.text)}${a.obs ? `<div class="muted small">${esc(a.obs)}</div>` : ''}</td><td><b>${esc(l)}</b></td></tr>`; }).join('')}</table>
      ${insp.deficiencias.length ? `<h3>Deficiencias</h3><ul>${insp.deficiencias.map(d => `<li>${esc(d.text)}</li>`).join('')}</ul>` : ''}
      ${insp.mejoras.length ? `<h3>Puntos de mejora</h3><ul>${insp.mejoras.map(d => `<li>${esc(d.text)}</li>`).join('')}</ul>` : ''}
      ${insp.recomendaciones ? `<h3>Recomendaciones PRESVET</h3><p class="pre">${esc(insp.recomendaciones)}</p>` : ''}
      <p class="muted small">${photos.length} fotografía(s) · Formulario versión ${esc(insp.formVersion)}</p>
    </div>`;
  if (!S.pdfFile) return;
  $('#open-pdf').onclick = () => openBlob(S.pdfFile);
  const share = (text, clip) => {
    if (clip) navigator.clipboard?.writeText(clip).catch(() => {});
    if (navigator.canShare && navigator.canShare({ files: [S.pdfFile] })) {
      navigator.share({ files: [S.pdfFile], title: S.pdfFile.name, text }).catch(e => { if (e.name !== 'AbortError') toast('No se pudo compartir: ' + e.message); });
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(S.pdfFile); a.download = S.pdfFile.name; a.click();
      toast('Este navegador no permite compartir archivos: se ha descargado el PDF.');
    }
  };
  const msg = `Informe de visita zoosanitaria ${insp.numero} (${fmtDate(insp.fecha)}) – ${insp.datos.titular}`;
  $('#share-wa').onclick = () => share(msg, $('#wa-phone').value.trim());
  $('#share-mail').onclick = () => share(msg, $('#mail-to').value.trim());
}

// ======================================================================
// Historial
// ======================================================================
async function renderHistory() {
  setTitle('Historial de inspecciones', '#/');
  const all = (await liveInsps()).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.createdAt - a.createdAt);
  view().innerHTML = `
    <div class="card filters">
      <input type="search" id="q" class="search" placeholder="REGA, titular, NIF o nº de informe…">
      <label>Desde <input type="date" id="from"></label><label>Hasta <input type="date" id="to"></label>
      <select id="status"><option value="">Todos los estados</option><option value="finalizada">Finalizadas</option><option value="borrador">Borradores</option></select>
    </div>
    <p class="muted" id="count"></p><div class="list" id="hist"></div>`;
  const draw = () => {
    const q = norm($('#q').value).trim(), from = $('#from').value, to = $('#to').value, stt = $('#status').value;
    const list = all.filter(i => (!q || [i.datos.titular, i.datos.rega, i.datos.nif, i.numero].some(v => norm(v).includes(q)))
      && (!from || i.fecha >= from) && (!to || i.fecha <= to) && (!stt || i.status === stt));
    $('#count').textContent = list.length + ' inspección(es)';
    $('#hist').innerHTML = list.map(inspRow).join('') || '<p class="empty">Sin resultados.</p>';
  };
  ['q', 'from', 'to', 'status'].forEach(k => { $('#' + k).oninput = draw; });
  draw();
}

// ======================================================================
// Ajustes, seguridad y copias
// ======================================================================
async function renderSettings() {
  setTitle('Ajustes', '#/');
  const st = await getSettings();
  const pend = await Sync.pending();
  let storage = '';
  try {
    const e = await navigator.storage?.estimate?.();
    const p = await navigator.storage?.persisted?.();
    if (e) storage = `${(e.usage / 1048576).toFixed(1)} MB usados${p ? ' · almacenamiento persistente ✔︎' : ' · ⚠️ almacenamiento no persistente (instale la app en la pantalla de inicio)'}`;
  } catch { }
  const nextNum = await nextNumber(true);
  const dev = await deviceInfo();
  const conflict = await deviceCodeConflict();
  view().innerHTML = `
    <div class="card"><h2>Datos del veterinario</h2><div class="grid2">
      <label class="field"><span>Nombre del veterinario actuante</span><input data-s="vetNombre" value="${esc(st.vetNombre)}"></label>
      <label class="field"><span>Nº de colegiado y provincia</span><input data-s="vetColegiado" value="${esc(st.vetColegiado)}"></label>
      <label class="field"><span>Correo predeterminado para copias</span><input data-s="vetEmail" type="email" value="${esc(st.vetEmail)}"></label>
      <label class="field"><span>Prefijo de numeración</span><input data-s="numPrefix" value="${esc(st.numPrefix)}"></label>
      <label class="field"><span>Código de este dispositivo (1-4 letras/cifras)</span><input id="dev-code" value="${esc(dev.code)}" maxlength="4" autocapitalize="characters"></label>
    </div><p class="muted">Próximo número de informe: <b>${esc(nextNum)}</b> (prefijo-dispositivo-año-secuencia). El código de dispositivo evita que el iPad y el iPhone generen el mismo número; cada dispositivo debe tener uno distinto (por ejemplo «A» en el iPad y «P» en el iPhone).</p>
    ${conflict ? '<div class="card warn">⚠️ Hay informes de otro dispositivo con este mismo código. Cámbielo para no repetir números.</div>' : ''}
    <div class="logo-row"><img src="${st.logo || 'img/logo.png'}" alt="Logotipo" class="logo-prev">
      <button class="btn" id="logo-change">Cambiar logotipo</button>${st.logo ? '<button class="btn" id="logo-reset">Restaurar original</button>' : ''}</div></div>

    <div class="card"><h2>Opciones del formulario</h2><div class="grid2">
      <label class="field"><span>Clasificación zootécnica (una por línea)</span><textarea data-list="zootecnia" rows="8">${esc(st.zootecnia.join('\n'))}</textarea></label>
      <label class="field"><span>Riesgo sanitario PRESVET (una por línea)</span><textarea data-list="presvet" rows="8">${esc(st.presvet.join('\n'))}</textarea></label>
    </div></div>

    <div class="card"><h2>☁︎ Copia de seguridad en Google</h2>
      <p class="muted">Se guarda automáticamente en su Google Drive (hoja de cálculo + PDF + datos completos) cuando hay conexión. Instrucciones de instalación en el README.</p>
      <div class="grid2">
        <label class="field"><span>URL del servicio (Apps Script)</span><input id="cloud-url" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(st.cloudUrl)}" placeholder="https://script.google.com/macros/s/…/exec"></label>
        <label class="field"><span>Clave de acceso</span><input data-s="cloudToken" type="password" value="${esc(st.cloudToken)}"></label>
      </div>
      <p>Pendientes de copiar: <b>${pend.count}</b> · Última sincronización: ${st.lastCloudSync ? new Date(st.lastCloudSync).toLocaleString('es-ES') : 'nunca'}
      ${st.cloudSheetUrl ? ` · <a href="${esc(st.cloudSheetUrl)}" target="_blank" rel="noopener">Abrir hoja de cálculo</a>` : ''}</p>
      <div class="actions"><button class="btn" id="cloud-test">Probar conexión</button><button class="btn primary" id="cloud-sync">Sincronizar ahora</button><button class="btn" id="cloud-restore">Restaurar desde Google</button></div>
      <p id="cloud-msg" class="muted"></p></div>

    <div class="card"><h2>Importar explotaciones</h2>
      <p class="muted">Carga su lista de explotaciones desde un archivo CSV (Excel › Guardar como › CSV). Columnas reconocidas: Titular, NIF/CIF, REGA, Dirección, Código postal, Municipio, Provincia, Teléfono, Email, Especie, Observaciones. Se crea <b>una explotación por cada código REGA</b>; si una fila tiene varios REGA (separados por coma o «;» entre comillas) se crean varias. Las filas sin REGA se importan con el REGA pendiente para completarlo en la visita. Si se vuelve a importar, no se duplican: solo se completan los datos que falten.</p>
      <div class="actions"><button class="btn primary" id="farm-import">Importar CSV de explotaciones</button></div>
      <p id="farm-import-msg" class="muted"></p></div>

    <div class="card"><h2>Copia manual en archivo</h2>
      <p class="muted">Genera un archivo con todos los datos, fotos, firmas y PDF. Guárdelo en Archivos › iCloud Drive o Google Drive. Última copia: ${st.lastFileBackup ? new Date(st.lastFileBackup).toLocaleString('es-ES') : 'nunca'}.</p>
      <div class="actions"><button class="btn primary" id="bk-export">Exportar copia</button><button class="btn" id="bk-import">Restaurar desde archivo</button></div></div>

    <div class="card"><h2>Seguridad</h2>
      <p class="muted">${st.pinHash ? 'El acceso está protegido con PIN (se solicita al abrir y tras 5 minutos en segundo plano).' : 'Recomendado: proteja el acceso con un PIN, ya que la app contiene datos personales de los titulares.'}</p>
      <div class="actions"><button class="btn" id="pin-set">${st.pinHash ? 'Cambiar PIN' : 'Establecer PIN'}</button>${st.pinHash ? '<button class="btn" id="pin-del">Quitar PIN</button><button class="btn" id="lock-now">Bloquear ahora</button>' : ''}</div>
      <p class="muted small">${storage}</p></div>`;

  $$('[data-s]').forEach(i => i.onchange = async () => { await DB.setSetting(i.dataset.s, i.value.trim()); toast('Guardado'); if (i.dataset.s === 'numPrefix') renderSettings(); });
  $('#cloud-url').onchange = async e => {
    const v = Sync.cleanUrl(e.target.value); e.target.value = v;
    await DB.setSetting('cloudUrl', v);
    $('#cloud-msg').textContent = !v || Sync.validUrl(v) ? '' : '⚠️ La URL no parece correcta: debe empezar por https://script.google.com/macros/s/ y terminar en /exec (sin espacios ni mayúsculas cambiadas).';
    toast('Guardado');
  };
  $('#dev-code').onchange = async e => {
    const v = e.target.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,4}$/.test(v)) { toast('Use de 1 a 4 letras o cifras'); e.target.value = dev.code; return; }
    await DB.setSetting('deviceCode', v); toast('Código de dispositivo guardado'); renderSettings();
  };
  $$('[data-list]').forEach(t => t.onchange = async () => { await DB.setSetting(t.dataset.list, t.value.split('\n').map(s => s.trim()).filter(Boolean)); toast('Opciones guardadas'); });
  $('#logo-change').onclick = () => { $('#logo-input').value = ''; $('#logo-input').click(); };
  $('#logo-input').onchange = async e => { const f = e.target.files[0]; if (!f) return; await DB.setSetting('logo', await resizeImage(f, 600, 0.9)); renderSettings(); };
  if ($('#logo-reset')) $('#logo-reset').onclick = async () => { await DB.del('settings', 'logo'); renderSettings(); };

  const msg = t => { $('#cloud-msg').textContent = t; };
  $('#cloud-test').onclick = async () => {
    msg('Conectando…');
    try { const r = await Sync.call({ action: 'ping' }); await DB.setSetting('cloudSheetUrl', r.sheetUrl); msg('✔︎ Conexión correcta.'); }
    catch (e) { msg('✖ ' + e.message); }
  };
  $('#cloud-sync').onclick = async () => { msg('Sincronizando…'); try { const r = await Sync.run({ silent: false }); msg(r.skipped ? 'Sin conexión o sin configurar.' : `✔︎ ${r.sent} elemento(s) copiados.`); } catch (e) { msg('✖ ' + e.message); } };
  $('#cloud-restore').onclick = async () => {
    if (!confirm('Se descargarán de Google las explotaciones e inspecciones que falten o sean más recientes. Los informes finalizados del dispositivo no se modifican. ¿Continuar?')) return;
    try { const r = await Sync.restoreFromCloud((d, t) => msg(`Restaurando ${d}/${t}…`)); msg(`✔︎ Restaurados ${r.restored} elemento(s) de ${r.total}.${r.merged ? ` Se han unido ${r.merged} explotación(es) duplicada(s) por REGA.` : ''}`); doSync(); }
    catch (e) { msg('✖ ' + e.message); }
  };
  $('#bk-export').onclick = async () => {
    const file = await Sync.exportFile();
    if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: file.name }).catch(() => {});
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); }
  };
  $('#farm-import').onclick = () => { $('#csv-input').value = ''; $('#csv-input').click(); };
  $('#csv-input').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const m = $('#farm-import-msg'); m.textContent = 'Importando…';
    try {
      const r = await importFarmsCSV(await readTextFile(f));
      m.textContent = `✔︎ ${r.created} explotaciones creadas, ${r.updated} completadas, ${r.skipped} ya existían sin cambios${r.noTitular ? `, ${r.noTitular} filas sin titular omitidas` : ''}. ${r.pending} quedan con el REGA pendiente.`;
      doSync();
    } catch (err) { m.textContent = '✖ ' + err.message; }
  };
  $('#bk-import').onclick = () => { $('#backup-input').value = ''; $('#backup-input').click(); };
  $('#backup-input').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (!confirm('Se incorporarán los datos de la copia. Los informes finalizados existentes no se sobrescriben. ¿Continuar?')) return;
    try {
      const r = await Sync.importFile(f);
      alert(`Copia restaurada: ${r.imported} registro(s) importados.${r.merged ? `\nSe han unido ${r.merged} explotación(es) duplicada(s) por REGA.` : ''}`);
      renderSettings(); doSync();
    } catch (err) { alert('Error: ' + err.message); }
  };
  $('#pin-set').onclick = async () => {
    const p1 = prompt('Nuevo PIN (4 a 8 cifras):'); if (p1 === null) return;
    if (!/^\d{4,8}$/.test(p1)) { alert('El PIN debe tener entre 4 y 8 cifras.'); return; }
    if (prompt('Repita el PIN:') !== p1) { alert('Los PIN no coinciden.'); return; }
    await DB.setSetting('pinHash', await sha256('vz:' + p1)); toast('PIN establecido'); renderSettings();
  };
  if ($('#pin-del')) $('#pin-del').onclick = async () => { if (confirm('¿Quitar la protección con PIN?')) { await DB.del('settings', 'pinHash'); renderSettings(); } };
  if ($('#lock-now')) $('#lock-now').onclick = () => { S.unlocked = false; route(); };
}

// ======================================================================
// Importación de explotaciones desde CSV (una explotación por código REGA)
// ======================================================================
async function readTextFile(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1252').decode(buf); } // CSV guardado por Excel en ANSI
}

function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

const CSV_COLUMNS = {
  titular: ['titular', 'razon social', 'nombre fiscal', 'nombre'],
  nif: ['nif', 'cif', 'dni'],
  rega: ['rega'],
  direccion: ['direccion', 'calle', 'domicilio'],
  cp: ['codigo postal', 'cp'],
  municipio: ['municipio', 'ciudad', 'localidad', 'poblacion'],
  provincia: ['provincia'],
  telefono: ['telefono', 'movil', 'tlf'],
  email: ['email', 'correo', 'e-mail'],
  especie: ['especie', 'actividad'],
  observaciones: ['observaciones', 'notas']
};

async function importFarmsCSV(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error('El archivo no tiene filas de datos');
  const head = rows[0].map(h => norm(h).trim());
  const col = {};
  for (const [k, names] of Object.entries(CSV_COLUMNS)) {
    const idx = head.findIndex((h, i) => names.some(n => h === n || h.startsWith(n + ' ') || h.includes(n)) && !Object.values(col).includes(i));
    if (idx >= 0) col[k] = idx;
  }
  if (col.titular === undefined) throw new Error('No se encuentra la columna del titular (Titular / Nombre fiscal)');
  const farms = await activeFarms();
  const byRega = new Map(farms.filter(f => f.rega).map(f => [regaKey(f.rega), f]));
  const noRegaByNif = new Map(farms.filter(f => !f.rega && f.nif).map(f => [regaKey(f.nif), f]));
  const res = { created: 0, updated: 0, skipped: 0, noTitular: 0, pending: 0 };
  const now = Date.now();
  for (const r of rows.slice(1)) {
    const g = k => (col[k] !== undefined ? String(r[col[k]] || '').trim() : '');
    const data = {
      titular: g('titular'), nif: g('nif').toUpperCase(),
      direccion: [g('direccion'), g('cp')].filter(Boolean).join(', '),
      municipio: g('municipio'), provincia: g('provincia'), telefono: g('telefono'),
      email: g('email'), especie: g('especie'), observaciones: g('observaciones')
    };
    if (!data.titular) { res.noTitular++; continue; }
    const regas = g('rega').toUpperCase().split(/[;,|\/\s]+/).map(s => s.replace(/[.\-]/g, '')).filter(Boolean);
    for (const rega of (regas.length ? regas : [''])) {
      const existing = rega ? byRega.get(regaKey(rega)) : (data.nif ? noRegaByNif.get(regaKey(data.nif)) : null);
      if (existing) {
        let changed = false;
        for (const [k, v] of Object.entries(data)) if (v && !String(existing[k] || '').trim()) { existing[k] = v; changed = true; }
        if (changed) { existing.updatedAt = now; await DB.put('farms', existing); res.updated++; } else res.skipped++;
      } else {
        const farm = { id: uid(), ...data, rega, createdAt: now, updatedAt: now };
        await DB.put('farms', farm); res.created++;
        if (rega) byRega.set(regaKey(rega), farm); else if (data.nif) noRegaByNif.set(regaKey(data.nif), farm);
      }
      if (!rega) res.pending++;
    }
  }
  return res;
}

// ======================================================================
// Conectividad, sincronización y arranque
// ======================================================================
async function doSync(silent = true) {
  const r = await Sync.run({ silent });
  if (!silent && r.error) toast('Sincronización: ' + r.error);
}
function updateNet() {
  const n = $('#net-state');
  n.textContent = navigator.onLine ? '' : 'Sin conexión';
  n.className = 'net-state' + (navigator.onLine ? '' : ' off');
}
window.addEventListener('online', () => { updateNet(); doSync(); });
window.addEventListener('offline', updateNet);
window.addEventListener('hashchange', async () => { await saveNow(); route(); });

(async function start() {
  updateNet();
  try { await navigator.storage?.persist?.(); } catch { }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
  // Migración: añade «Muy alto» a la lista PRESVET ya guardada en Ajustes (una sola vez).
  try {
    if (!(await DB.getSetting('presvetMuyAlto', false))) {
      const pv = await DB.getSetting('presvet', null);
      if (Array.isArray(pv) && !pv.some(x => /^muy alto$/i.test(x))) {
        const i = pv.findIndex(x => /^alto$/i.test(x));
        pv.splice(i >= 0 ? i + 1 : pv.length, 0, 'Muy alto');
        await DB.setSetting('presvet', pv);
      }
      await DB.setSetting('presvetMuyAlto', true);
    }
  } catch (e) { console.warn('presvet', e); }
  await route();
  doSync();
  setInterval(() => doSync(), 5 * 60 * 1000);
})();
