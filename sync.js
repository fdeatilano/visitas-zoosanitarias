/* Copia de seguridad: sincronización con Google (Apps Script) y copia manual en archivo. */
const Sync = (() => {
  let running = false;

  // Quita espacios y saltos de línea que se cuelan al pegar en el iPad.
  function cleanUrl(u) { return String(u || '').replace(/\s+/g, ''); }
  function validUrl(u) { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u); }

  async function config() {
    return { url: await DB.getSetting('cloudUrl', ''), token: await DB.getSetting('cloudToken', '') };
  }

  async function call(payload) {
    const cfg = await config();
    const url = cleanUrl(cfg.url), token = cfg.token;
    if (!url) throw new Error('No se ha configurado la copia en Google');
    if (!validUrl(url)) throw new Error('La URL no es válida: debe ser https://script.google.com/macros/s/…/exec');
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...payload, token })
      });
    } catch (e) {
      throw new Error(navigator.onLine === false ? 'Sin conexión a Internet'
        : 'No se puede conectar con Google. Compruebe que la URL es exactamente la de la implementación (termina en /exec) y que el acceso es «Cualquier usuario».');
    }
    let data;
    try { data = await res.json(); }
    catch (e) { throw new Error(`Google ha respondido algo inesperado (código ${res.status}). Revise que la URL sea la de «Aplicación web».`); }
    if (!data.ok) throw new Error(data.error || 'Error del servidor');
    return data;
  }

  function summary(insp) {
    const s = { C: 0, M: 0, D: 0, NA: 0 };
    Object.entries(insp.answers || {}).forEach(([k, a]) => {
      if (a.na) s.NA++;
      else if (k === 'SIGE') s.sige = { SI: 'Sí', NO: 'No', ELAB: 'En elaboración' }[a.v] || '';
      else if (k === 'D2') s.presvet = a.v || '';
      else if (s[a.v] !== undefined) s[a.v]++;
    });
    s.nDef = (insp.deficiencias || []).filter(d => d.text.trim()).length;
    s.nMej = (insp.mejoras || []).filter(d => d.text.trim()).length;
    return s;
  }

  async function pending() {
    const farms = (await DB.all('farms')).filter(f => f.syncedAt !== f.updatedAt);
    const insps = (await DB.all('inspections')).filter(i => i.syncedAt !== i.updatedAt);
    return { farms, insps, count: farms.length + insps.length };
  }

  /* Envía a Google todo lo que haya cambiado desde la última sincronización. */
  async function run({ silent = true } = {}) {
    if (running) return { skipped: true };
    const { url } = await config();
    if (!url || !navigator.onLine) return { skipped: true };
    running = true;
    let sent = 0;
    try {
      const { farms, insps } = await pending();
      for (const f of farms) {
        const { syncedAt, ...clean } = f;
        await call({ action: 'putFarm', farm: clean });
        await DB.put('farms', { ...f, syncedAt: f.updatedAt });
        sent++;
      }
      for (const i of insps) {
        const { syncedAt, ...clean } = i;
        const photos = await DB.byIndex('photos', 'inspectionId', i.id);
        const pdf = i.status === 'finalizada' ? await DB.get('pdfs', i.id) : null;
        await call({
          action: 'putInspection', inspection: clean, photos,
          pdfBase64: pdf ? await blobToBase64(pdf.blob) : null, summary: summary(i)
        });
        // Releer por si se modificó durante el envío
        const cur = await DB.get('inspections', i.id);
        if (cur && cur.updatedAt === i.updatedAt) await DB.put('inspections', { ...cur, syncedAt: i.updatedAt });
        sent++;
      }
      await DB.setSetting('lastCloudSync', new Date().toISOString());
      return { sent };
    } catch (e) {
      if (!silent) throw e;
      console.warn('Sincronización pendiente:', e);
      return { error: e.message, sent };
    } finally {
      running = false;
      window.dispatchEvent(new Event('sync-status'));
    }
  }

  /* Descarga de Google lo que falte o sea más reciente en el dispositivo. */
  async function restoreFromCloud(onProgress) {
    const list = await call({ action: 'list' });
    const total = list.farms.length + list.inspections.length;
    let done = 0, restored = 0;
    for (const f of list.farms) {
      const local = await DB.get('farms', f.id);
      const { farm } = await call({ action: 'get', kind: 'farm', id: f.id });
      if (farm && (!local || (farm.updatedAt || 0) > (local.updatedAt || 0))) {
        await DB.put('farms', { ...farm, syncedAt: farm.updatedAt }); restored++;
      }
      onProgress && onProgress(++done, total);
    }
    for (const it of list.inspections) {
      const local = await DB.get('inspections', it.id);
      if (local && local.status === 'finalizada') { onProgress && onProgress(++done, total); continue; }
      const r = await call({ action: 'get', kind: 'insp', id: it.id });
      const insp = r.inspection;
      if (insp && (!local || (insp.updatedAt || 0) > (local.updatedAt || 0))) {
        await DB.put('inspections', { ...insp, syncedAt: insp.updatedAt });
        for (const p of (await DB.byIndex('photos', 'inspectionId', insp.id))) await DB.del('photos', p.id);
        for (const p of (r.photos || [])) await DB.put('photos', p);
        if (r.pdfBase64) await DB.put('pdfs', { inspectionId: insp.id, blob: base64ToBlob(r.pdfBase64, 'application/pdf') });
        restored++;
      }
      onProgress && onProgress(++done, total);
    }
    const merged = await mergeFarmsByRega();
    return { restored, total, merged };
  }

  // ---------- Copia manual en archivo ----------
  async function exportFile() {
    const pdfs = [];
    for (const p of await DB.all('pdfs')) pdfs.push({ inspectionId: p.inspectionId, base64: await blobToBase64(p.blob) });
    // No se exportan el PIN, la clave ni la identidad del dispositivo (cada dispositivo conserva la suya)
    const settings = (await DB.all('settings')).filter(s => !['pinHash', 'cloudToken', 'deviceId', 'deviceCode'].includes(s.key) && !s.key.startsWith('numSeq-'));
    const data = {
      app: 'visitas-zoosanitarias', backupVersion: 1, createdAt: new Date().toISOString(),
      farms: await DB.all('farms'), inspections: await DB.all('inspections'),
      photos: await DB.all('photos'), pdfs, settings
    };
    await DB.setSetting('lastFileBackup', data.createdAt);
    const name = 'copia-visitas-zoo-' + data.createdAt.slice(0, 10) + '.json';
    return new File([JSON.stringify(data)], name, { type: 'application/json' });
  }

  async function importFile(file) {
    const data = JSON.parse(await file.text());
    if (data.app !== 'visitas-zoosanitarias') throw new Error('El archivo no es una copia de esta aplicación');
    let n = 0;
    for (const f of data.farms || []) {
      const l = await DB.get('farms', f.id);
      if (!l || (f.updatedAt || 0) >= (l.updatedAt || 0)) { await DB.put('farms', f); n++; }
    }
    for (const i of data.inspections || []) {
      const l = await DB.get('inspections', i.id);
      if (l && l.status === 'finalizada') continue; // un informe finalizado nunca se sobrescribe
      if (!l || (i.updatedAt || 0) >= (l.updatedAt || 0)) {
        await DB.put('inspections', i); n++;
        for (const p of (data.photos || []).filter(p => p.inspectionId === i.id)) await DB.put('photos', p);
        const pdf = (data.pdfs || []).find(p => p.inspectionId === i.id);
        if (pdf) await DB.put('pdfs', { inspectionId: i.id, blob: base64ToBlob(pdf.base64, 'application/pdf') });
      }
    }
    for (const s of data.settings || []) {
      if (['deviceId', 'deviceCode'].includes(s.key) || s.key.startsWith('numSeq-')) continue;
      if (!(await DB.get('settings', s.key))) await DB.put('settings', s);
    }
    const merged = await mergeFarmsByRega();
    return { imported: n, merged };
  }

  return { run, call, pending, restoreFromCloud, exportFile, importFile, summary, cleanUrl, validUrl };
})();

/* ---------- Unión de explotaciones duplicadas (mismo REGA) ----------
   Puede ocurrir cuando la misma explotación se da de alta por separado en el iPad y en el iPhone.
   - Se conserva una ficha (la creada primero) y se completa con los datos más recientes de las demás.
   - Las inspecciones de las fichas duplicadas pasan a la ficha conservada (historial unificado).
   - Las fichas duplicadas no se borran: quedan marcadas «mergedInto» para que la unión también
     llegue a Google y a los demás dispositivos y no vuelvan a aparecer al restaurar. */
const regaKey = r => String(r || '').toUpperCase().replace(/[\s.\-_/]/g, '');

async function mergeFarmsByRega() {
  const farms = await DB.all('farms');
  const byId = Object.fromEntries(farms.map(f => [f.id, f]));
  const now = Date.now();
  let merged = 0;
  const changedInsp = new Map();
  const relink = async (fromId, toId) => {
    for (const i of await DB.byIndex('inspections', 'farmId', fromId)) {
      i.farmId = toId; i.updatedAt = now; changedInsp.set(i.id, i);
    }
  };

  // 1) Grupos de fichas activas con el mismo REGA
  const groups = {};
  farms.filter(f => !f.mergedInto && regaKey(f.rega)).forEach(f => (groups[regaKey(f.rega)] ||= []).push(f));
  for (const list of Object.values(groups)) {
    if (list.length < 2) continue;
    list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id));
    const keep = list[0];
    const newestFirst = [...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    // El REGA se conserva el de la ficha original (normalizado); el resto, el dato más reciente no vacío
    const fields = ['titular', 'nif', 'direccion', 'municipio', 'provincia', 'telefono', 'email', 'especie', 'observaciones'];
    const result = { ...keep };
    fields.forEach(k => { const src = newestFirst.find(f => String(f[k] || '').trim()); if (src) result[k] = src[k]; });
    const obs = [...new Set(list.map(f => String(f.observaciones || '').trim()).filter(Boolean))];
    if (obs.length > 1) result.observaciones = obs.join('\n');
    result.rega = String(keep.rega || '').toUpperCase().replace(/\s+/g, '');
    result.lastVisit = list.map(f => f.lastVisit || '').sort().pop() || keep.lastVisit;
    result.updatedAt = now;
    await DB.put('farms', result);
    byId[keep.id] = result;
    for (const dup of list.slice(1)) {
      await DB.put('farms', { ...dup, mergedInto: keep.id, updatedAt: now });
      byId[dup.id] = { ...dup, mergedInto: keep.id };
      await relink(dup.id, keep.id);
      merged++;
    }
  }

  // 2) Inspecciones que apuntan a fichas ya unidas anteriormente (p. ej. llegadas en una restauración)
  const finalTarget = id => { let f = byId[id], n = 0; while (f && f.mergedInto && n++ < 10) f = byId[f.mergedInto]; return f ? f.id : id; };
  for (const f of Object.values(byId)) if (f.mergedInto) await relink(f.id, finalTarget(f.id));

  for (const i of changedInsp.values()) await DB.put('inspections', i);
  return merged;
}

function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
function base64ToBlob(b64, type) {
  const bin = atob(b64); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}
