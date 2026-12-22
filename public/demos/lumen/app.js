'use strict';
// LumeN · painel do refratômetro de Brewster (PM16 + eixo θ–2θ)

const $ = id => document.getElementById(id);
const KEY = 'brewster-pm16-real-v1';
const nf = (x, d) => x.toLocaleString('pt-BR', {minimumFractionDigits: d, maximumFractionDigits: d});
const ic = n => '<svg class="ic"><use href="#i-' + n + '"/></svg>';
const ptNum = t => String(t || '').replace(/(\d)\.(\d)/g, '$1,$2'); // 51.60° -> 51,60°
const escapeHtml = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

let points = [];
try { points = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { points = []; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(points)); } catch (e) {} }

function fmtP(w) {
  if (w == null || !isFinite(w)) return '—';
  const a = Math.abs(w);
  let v, u;
  if (a < 1e-6) { v = w * 1e9; u = 'nW'; }
  else if (a < 1e-3) { v = w * 1e6; u = 'µW'; }
  else if (a < 1) { v = w * 1e3; u = 'mW'; }
  else { v = w; u = 'W'; }
  const av = Math.abs(v), d = av >= 100 ? 1 : av >= 10 ? 2 : 3;
  return nf(v, d) + ' ' + u;
}
function unitFor(maxW) {
  const a = Math.abs(maxW);
  if (a < 1e-6) return [1e9, 'nW'];
  if (a < 1e-3) return [1e6, 'µW'];
  if (a < 1) return [1e3, 'mW'];
  return [1, 'W'];
}

// ---------- utilidades de interface ----------
function toast(text, kind) {
  const t = document.createElement('div');
  t.className = 'toast' + (kind ? ' ' + kind : '');
  t.textContent = text;
  $('toasts').appendChild(t);
  setTimeout(() => t.remove(), kind === 'err' ? 6000 : 3200);
}
function flash(btn, txt) {
  const span = btn.querySelector('span') || btn, o = span.textContent;
  span.textContent = txt; setTimeout(() => span.textContent = o, 1200);
}
function setTag(el, kind, text) { el.className = 'tag ' + kind; el.textContent = text; }
function notice(kind, html) { return '<div class="notice ' + kind + '">' + html + '</div>'; }
function ponto(id, kind) { $(id).className = 'ponto' + (kind && kind !== 'off' ? ' ' + kind : ''); }
function setHtml(el, html) { if (el._h !== html) { el._h = html; el.innerHTML = html; } } // só mexe se mudou

// tudo fica numa tela só; "mostrar" destaca o cartão em que está o controle
let v3 = null;
function reveal(id, focusId) {
  const c = $(id), d = c.closest('details');
  if (d) d.open = true;
  c.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  c.classList.add('flash');
  setTimeout(() => c.classList.remove('flash'), 1500);
  if (focusId) setTimeout(() => { const el = $(focusId); if (el && !el.disabled) el.focus({preventScroll: true}); }, 250);
}
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

// tema
$('theme').onclick = () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  if (v3) v3.tema();
  try { localStorage.setItem('lumen-tema', t); } catch (e) {}
};
$('help').onclick = () => $('dlg-help').showModal();

// abas da medição
function selectTab(name) {
  document.querySelectorAll('.seg [role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === name ? 'true' : 'false'));
  $('tab-scan').hidden = name !== 'scan';
  $('tab-manual').hidden = name !== 'manual';
}
document.querySelectorAll('.seg [role=tab]').forEach(b => b.onclick = () => selectTab(b.dataset.tab));

// ---------- detector (PM16) ----------
let connected = false, paused = false, busy = false, serverDown = false;
let meter = {}, meterWas = null;

function renderStatus(s) {
  meter = s; serverDown = false;
  connected = !!s.connected;
  const d = s.device || {}, wl = s.wavelength_nm > 0 ? nf(Math.round(s.wavelength_nm * 10) / 10, 1) + ' nm' : '';
  if (s.connected) {
    ponto('dot-meter', 'ok');
    $('sum-meter').textContent = d.model || 'PM16';
    $('card-meter').title = wl ? 'λ = ' + wl : '';
    setHtml($('conn-msg'), '');
  } else if (s.connecting && !s.driver_error) {
    ponto('dot-meter', 'run');
    $('sum-meter').textContent = 'procurando…';
    setHtml($('conn-msg'), '');
  } else {
    ponto('dot-meter', 'err');
    $('sum-meter').textContent = 'não encontrado';
    let err = String(s.driver_error || s.error || 'Sem resposta do medidor').trim().replace(/[.\s]*$/, '.');
    err = err.charAt(0).toUpperCase() + err.slice(1);
    setHtml($('conn-msg'), notice('err', escapeHtml(err) + ' <button type="button" class="link" data-acao="reconectar">Reconectar</button>'));
  }
  $('card-meter').classList.toggle('done', connected);
  meterWas = connected;

  $('d-model').textContent = d.model || '—';
  $('d-serial').textContent = d.serial || '—';
  $('d-sensor').textContent = d.sensor ? d.sensor + (d.sensor_serial ? ' · ' + d.sensor_serial : '') : '—';
  $('d-driver').textContent = s.driver || '—';
  if (s.wavelength_nm > 0 && document.activeElement !== $('wl')) $('wl').value = Math.round(s.wavelength_nm * 10) / 10;
  $('wl-range').textContent = s.wl_max > 0 ? '(' + Math.round(s.wl_min) + ' a ' + Math.round(s.wl_max) + ' nm)' : '';
  updateScanButtons();
}

async function getStatus(path = '/api/status') {
  try {
    const r = await fetch(path, {cache: 'no-store'});
    renderStatus(await r.json());
  } catch (e) {
    connected = false; serverDown = true;
    ponto('dot-meter', 'err'); $('sum-meter').textContent = 'sem resposta';
    setHtml($('conn-msg'), notice('err', 'Programa fechado. Abra o LumeN de novo.'));
    meterWas = false;
  }
}
$('reconnect').onclick = async () => {
  ponto('dot-meter', 'run'); $('sum-meter').textContent = 'reconectando…';
  await getStatus('/api/connect');
};
$('wl-btn').onclick = async () => {
  const nm = parseFloat($('wl').value);
  $('wl-err').textContent = '';
  try {
    const r = await fetch('/api/wavelength', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({nm})});
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    $('wl').value = Math.round(j.wavelength_nm * 10) / 10;
    flash($('wl-btn'), 'Aplicado ✓');
    getStatus();
  } catch (e) { $('wl-err').textContent = 'Comprimento de onda não aplicado: ' + e.message; }
};
$('wl').addEventListener('keydown', e => { if (e.key === 'Enter') $('wl-btn').click(); });

// ---------- leitura ao vivo ----------
let hist = [];
async function poll() {
  if (!paused && !busy) {
    busy = true;
    try {
      const r = await fetch('/api/power?n=1', {cache: 'no-store'});
      const j = await r.json();
      if (j.ok) {
        if (!connected) getStatus();
        connected = true;
        $('live').textContent = fmtP(j.power_w);
        $('live').classList.remove('stale');
        hist.push(j.power_w); if (hist.length > 160) hist.shift();
        drawSpark();
      } else {
        if (connected) getStatus();
        connected = false;
        $('live').classList.add('stale');
      }
    } catch (e) {
      connected = false; $('live').classList.add('stale');
    }
    busy = false;
  }
  setTimeout(poll, connected ? 200 : 1500);
}
setInterval(() => { if (!connected) getStatus(); }, 1000);
$('pause').onclick = () => { // um clique na leitura pausa ou continua
  paused = !paused;
  $('pause').classList.toggle('pausado', paused);
  $('pause').title = paused ? 'Leitura pausada. Clique para continuar.' : 'Leitura ao vivo do detector. Clique para pausar.';
  $('live').classList.toggle('stale', paused);
};
$('conn-msg').addEventListener('click', e => { if (e.target.closest('[data-acao="reconectar"]')) $('reconnect').click(); });

function drawSpark() {
  const svg = $('spark');
  if (hist.length < 2) { svg.innerHTML = ''; return; }
  let mn = Math.min(...hist), mx = Math.max(...hist);
  if (mx - mn < 1e-15) { mx += 1e-12; mn -= 1e-12; }
  const pad = (mx - mn) * 0.12; mn -= pad; mx += pad;
  const xy = hist.map((v, i) => (i / (160 - 1) * 400).toFixed(1) + ',' + (110 - (v - mn) / (mx - mn) * 110).toFixed(1));
  const lastX = ((hist.length - 1) / 159 * 400).toFixed(1);
  svg.innerHTML = '<polygon points="0,110 ' + xy.join(' ') + ' ' + lastX + ',110"/><polyline points="' + xy.join(' ') + '"/>';
}

// ---------- registrar ponto (manual) ----------
const REC_HTML = ic('dot') + '<span>Registrar ponto</span>';
async function record() {
  $('form-error').textContent = '';
  const angle = parseFloat($('angle').value);
  const n = Math.max(1, Math.min(500, parseInt($('navg').value) || 20));
  if (!isFinite(angle) || angle < 0 || angle > 90) { $('form-error').textContent = 'Informe um ângulo entre 0° e 90°.'; return; }
  if (!connected) { $('form-error').textContent = 'O detector não está conectado.'; return; }
  if (motor.moving || motor.busy || scanRunning) { $('form-error').textContent = 'Espere o motor parar.'; return; }
  const btn = $('record'); btn.disabled = true; btn.innerHTML = ic('dot') + '<span>Medindo ' + n + ' leituras…</span>';
  while (busy) await new Promise(r => setTimeout(r, 20));
  busy = true;
  try {
    const r = await fetch('/api/power?n=' + n, {cache: 'no-store'});
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'leitura falhou');
    points.push({angle_deg: motor.connected && motor.homed ? motor.pos : angle, power_w: j.power_w, std_w: j.std_w, n: j.n, time: new Date().toISOString()});
    save(); refresh();
    const adv = parseFloat($('advance').value) || 0;
    if (adv && motor.connected && motor.homed) motorAction('/api/motor/jog', {delta: adv});
    else if (adv) $('angle').value = Math.round((angle + adv) * 100) / 100;
  } catch (e) { $('form-error').textContent = 'Ponto não registrado: ' + e.message; }
  busy = false;
  btn.disabled = false; btn.innerHTML = REC_HTML;
  $('angle').focus(); $('angle').select();
}
$('record').onclick = record;
['angle', 'advance', 'navg'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); record(); } }));
$('angle').addEventListener('input', updateDial);

$('undo').onclick = () => { if (points.length) { points.pop(); save(); refresh(); } };
$('clear').onclick = () => { if (!points.length) return; $('clear-n').textContent = points.length; $('dlg-clear').showModal(); };
$('clear-cancel').onclick = () => $('dlg-clear').close();
$('clear-csv').onclick = () => exportCsv();
$('clear-ok').onclick = () => { points = []; save(); refresh(); $('dlg-clear').close(); toast('Pontos apagados.'); };

// ---------- ajuste de Fresnel ----------
function Rp(thDeg, n) {
  const t = thDeg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  const r = Math.sqrt(n * n - s * s);
  const rp = (n * n * c - r) / (n * n * c + r);
  return rp * rp;
}
function fitFor(n, xs, ys) {
  const m = xs.map(x => Rp(x, n));
  const N = m.length, mx = m.reduce((a, b) => a + b, 0) / N, my = ys.reduce((a, b) => a + b, 0) / N;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < N; i++) { sxx += (m[i] - mx) ** 2; sxy += (m[i] - mx) * (ys[i] - my); syy += (ys[i] - my) ** 2; }
  if (sxx <= 0) return null;
  const g = sxy / sxx, o = my - g * mx;
  if (!(g > 0)) return null;
  let e = 0; for (let i = 0; i < N; i++) e += (ys[i] - (g * m[i] + o)) ** 2;
  return {n, g, o, rmse: Math.sqrt(e / N), r2: syy > 0 ? 1 - e / syy : NaN};
}
function fresnelFit(pts) {
  if (pts.length < 4) return null;
  const xs = pts.map(p => p.angle_deg), ys = pts.map(p => p.power_w);
  let best = null;
  for (let n = 1.02; n <= 3.0; n += 0.002) { const f = fitFor(n, xs, ys); if (f && (!best || f.rmse < best.rmse)) best = f; }
  if (!best) return null;
  let a = Math.max(1.01, best.n - 0.004), b = best.n + 0.004;
  const gr = (Math.sqrt(5) - 1) / 2, err = n => { const f = fitFor(n, xs, ys); return f ? f.rmse : Infinity; };
  for (let k = 0; k < 60; k++) { const c = b - gr * (b - a), d = a + gr * (b - a); if (err(c) < err(d)) b = d; else a = c; }
  const f = fitFor((a + b) / 2, xs, ys) || best;
  f.theta = Math.atan(f.n) * 180 / Math.PI;
  const amin = Math.min(...xs), amax = Math.max(...xs);
  f.inside = f.theta >= amin && f.theta <= amax;
  f.near = pts.filter(p => Math.abs(p.angle_deg - f.theta) <= 5).length;
  return f;
}

// ---------- resultado, gráfico e tabela ----------
let lastFit = null, lastSorted = [];
function refresh() {
  const sorted = [...points].sort((a, b) => a.angle_deg - b.angle_deg);
  const fit = fresnelFit(sorted);
  lastFit = fit; lastSorted = sorted;
  drawChart(sorted, fit);
  const nota = (texto, aviso) => { const el = $('theta-note'); el.textContent = texto; el.className = aviso ? 'warn' : ''; el.hidden = !texto; };
  const erro = $('rmse-result').closest('.kpi');
  erro.title = '';
  if (fit) {
    $('theta-result').textContent = nf(fit.theta, 2) + '°';
    $('n-result').textContent = nf(fit.n, 3);
    $('rmse-result').textContent = fmtP(fit.rmse);
    if (isFinite(fit.r2)) erro.title = 'RMSE do ajuste · R² = ' + nf(fit.r2, 4);
    nota(fit.inside ? '' : 'fora da faixa medida', true);
  } else if (sorted.length) {
    const mn = sorted.reduce((a, b) => b.power_w < a.power_w ? b : a);
    $('theta-result').textContent = nf(mn.angle_deg, 1) + '°';
    $('n-result').textContent = nf(Math.tan(mn.angle_deg * Math.PI / 180), 3);
    $('rmse-result').textContent = '—';
    nota('mínimo medido');
  } else {
    $('theta-result').textContent = $('n-result').textContent = $('rmse-result').textContent = '—';
    nota('');
  }
  $('kpis').classList.toggle('unsure', !!(fit ? !fit.inside : sorted.length));
  $('pt-count').textContent = points.length;
  $('empty-table').hidden = points.length > 0;
  $('tbody').innerHTML = points.map((p, i) => '<tr><td>' + (i + 1) + '</td><td>' + nf(p.angle_deg, 2) + '°</td><td>' + fmtP(p.power_w) + '</td><td>' + fmtP(p.std_w) + '</td><td>' + p.n + '</td><td class="org">' + (p.auto ? 'motor' : 'manual') + '</td><td><button data-i="' + i + '" title="Apagar este ponto" aria-label="Apagar este ponto">' + ic('x') + '</button></td></tr>').reverse().join('');
  $('tbody').querySelectorAll('button').forEach(b => b.onclick = () => { points.splice(+b.dataset.i, 1); save(); refresh(); });
  $('undo').disabled = $('clear').disabled = $('csv').disabled = !points.length;
  if (v3) v3.indice(fit ? fit.n : 1.5);
  updateScanButtons();
}

let geom = null, plotted = [], zoomX = null; // zoomX: [início, fim] em graus quando o gráfico está ampliado
function marcarZoom() { $('chart-reset').hidden = !zoomX; $('chart-wrap').classList.toggle('ampliado', !!zoomX); }
function drawChart(pts, fit) {
  const svg = $('chart'), wrap = $('chart-wrap');
  $('empty-chart').hidden = pts.length > 0;
  $('chart-tip').hidden = true;
  if (!pts.length) { svg.innerHTML = ''; geom = null; plotted = []; zoomX = null; marcarZoom(); return; }
  const W = Math.max(320, wrap.clientWidth), H = Math.max(220, wrap.clientHeight), L = 62, R = 18, T = 30, B = 46;
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  let x0 = Math.min(...pts.map(p => p.angle_deg)), x1 = Math.max(...pts.map(p => p.angle_deg));
  if (x1 - x0 < 2) { x0 -= 1; x1 += 1; }
  const xp = (x1 - x0) * 0.04; x0 -= xp; x1 += xp;
  const fx0 = x0, fx1 = x1; // a faixa inteira
  if (zoomX) { // a janela ampliada fica sempre dentro da faixa inteira
    const largo = zoomX[1] - zoomX[0];
    if (!(largo > 0) || largo >= (fx1 - fx0) * 0.999) zoomX = null;
    else { x0 = Math.max(fx0, Math.min(fx1 - largo, zoomX[0])); x1 = x0 + largo; zoomX = [x0, x1]; }
  }
  let ymax, ymin;
  if (!zoomX) {
    ymax = Math.max(...pts.map(p => p.power_w + (p.std_w || 0)));
    ymin = Math.min(0, ...pts.map(p => p.power_w));
  } else { // ampliado: o eixo vertical se ajusta ao que está na janela
    const ys = [];
    pts.forEach(p => { if (p.angle_deg >= x0 && p.angle_deg <= x1) ys.push(p.power_w + (p.std_w || 0), p.power_w - (p.std_w || 0)); });
    if (fit) for (let i = 0; i <= 60; i++) ys.push(fit.g * Rp(x0 + (x1 - x0) * i / 60, fit.n) + fit.o);
    if (!ys.length) pts.forEach(p => ys.push(p.power_w));
    ymax = Math.max(...ys); ymin = Math.min(...ys);
    const alt = ymax - ymin;
    ymin = ymin >= 0 && ymin < alt * 0.35 ? 0 : ymin - (alt * 0.08 || Math.abs(ymax) * 0.05);
  }
  if (ymax <= ymin) ymax = ymin + 1e-9;
  ymax += (ymax - ymin) * 0.08;
  const [k, u] = unitFor(ymax);
  const X = x => L + (x - x0) / (x1 - x0) * (W - L - R), Y = y => T + (1 - (y - ymin) / (ymax - ymin)) * (H - T - B);
  const nice = (span, n) => { const r = span / n, p = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 5, 10].map(m => m * p).find(m => m >= r); };
  const zero = v => Math.abs(v) < 1e-9 ? 0 : v;
  let s = '<defs><clipPath id="plot"><rect x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '"/></clipPath><clipPath id="plot-pts"><rect x="' + (L - 7) + '" y="' + (T - 7) + '" width="' + (W - L - R + 14) + '" height="' + (H - T - B + 14) + '"/></clipPath></defs>';
  const dx = nice(x1 - x0, Math.max(4, Math.min(12, Math.floor((W - L - R) / 80))));
  for (let x = Math.ceil(x0 / dx - 1e-9) * dx; x <= x1 + 1e-9; x += dx)
    s += '<line class="c-grid" x1="' + X(x) + '" x2="' + X(x) + '" y1="' + T + '" y2="' + (H - B) + '"/><text x="' + X(x) + '" y="' + (H - B + 17) + '" text-anchor="middle">' + nf(zero(x), dx < 1 ? (dx < 0.1 ? 2 : 1) : 0) + '°</text>';
  const dy = nice(ymax - ymin, Math.max(3, Math.min(7, Math.floor((H - T - B) / 52))));
  for (let y = Math.ceil(ymin / dy - 1e-9) * dy; y <= ymax + 1e-12; y += dy)
    s += '<line class="c-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(y) + '" y2="' + Y(y) + '"/><text x="' + (L - 8) + '" y="' + (Y(y) + 4) + '" text-anchor="end">' + nf(zero(y * k), dy * k < 0.1 ? 3 : dy * k < 1 ? 2 : dy * k < 10 ? 1 : 0) + '</text>';
  s += '<line class="c-axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/><line class="c-axis" x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '"/>';
  s += '<text class="c-title" x="' + (L + (W - L - R) / 2) + '" y="' + (H - 8) + '" text-anchor="middle">Ângulo de incidência θ</text>';
  s += '<text class="c-title" x="' + L + '" y="' + (T - 15) + '" text-anchor="start">Potência (' + u + ')</text>';
  if (fit) {
    let d = '';
    for (let i = 0; i <= 400; i++) { const x = x0 + (x1 - x0) * i / 400; d += (i ? 'L' : 'M') + X(x).toFixed(1) + ',' + Y(fit.g * Rp(x, fit.n) + fit.o).toFixed(1); }
    s += '<path class="c-fit" clip-path="url(#plot)" d="' + d + '"/>';
    if (fit.theta > x0 && fit.theta < x1) {
      const tx = X(fit.theta), label = 'θB = ' + nf(fit.theta, 2) + '°', tw = label.length * 7.2 + 14;
      const lx = Math.max(L + 2, Math.min(W - R - tw - 2, tx - tw / 2));
      s += '<line class="c-thb" x1="' + tx + '" x2="' + tx + '" y1="' + (T + 12) + '" y2="' + (H - B) + '"/>';
      s += '<rect class="c-thb-bg" x="' + lx + '" y="' + (T - 9) + '" width="' + tw + '" height="21" rx="6"/><text class="c-thb-tx" x="' + (lx + tw / 2) + '" y="' + (T + 6) + '" text-anchor="middle">' + label + '</text>';
    }
  }
  s += '<g id="c-cursor-slot"></g>';
  plotted = [];
  let marcas = '';
  pts.forEach(p => {
    if (zoomX && (p.angle_deg < x0 || p.angle_deg > x1)) return; // fora da janela ampliada
    const px = X(p.angle_deg), py = Y(p.power_w);
    if (p.std_w) marcas += '<line class="c-err" x1="' + px + '" x2="' + px + '" y1="' + Y(p.power_w - p.std_w) + '" y2="' + Y(p.power_w + p.std_w) + '"/>';
    marcas += '<circle class="c-pt" data-i="' + plotted.length + '" cx="' + px + '" cy="' + py + '" r="' + (pts.length > 120 ? 3 : 4.5) + '"/>';
    plotted.push({px, py, p});
  });
  s += zoomX ? '<g clip-path="url(#plot-pts)">' + marcas + '</g>' : marcas;
  svg.innerHTML = s;
  geom = {X, x0, x1, T, H, B, W, L, R, fx0, fx1};
  marcarZoom();
  drawCursor();
}
function drawCursor() {
  const slot = $('chart').querySelector('#c-cursor-slot');
  if (!slot || !geom) return;
  const show = motor.connected && motor.homed && motor.pos >= geom.x0 && motor.pos <= geom.x1;
  if (!show) { slot.innerHTML = ''; return; }
  const x = geom.X(motor.pos).toFixed(1), yb = geom.H - geom.B;
  slot.innerHTML = '<line class="c-cur" x1="' + x + '" x2="' + x + '" y1="' + geom.T + '" y2="' + yb + '"/><path class="c-cur-h" d="M' + (x - 5) + ',' + (yb + 8) + ' L' + (+x + 5) + ',' + (yb + 8) + ' L' + x + ',' + (yb + 1) + ' Z"/>';
}
// dica ao passar o mouse
(function () {
  const wrap = $('chart-wrap'), tip = $('chart-tip'), svg = $('chart');
  let cur = -1;
  const clear = () => { if (cur >= 0) { const c = svg.querySelector('circle[data-i="' + cur + '"]'); if (c) c.classList.remove('hi'); } cur = -1; tip.hidden = true; };
  wrap.addEventListener('mousemove', e => {
    if (!plotted.length || !geom || (pan && pan.moveu)) return clear();
    const r = svg.getBoundingClientRect(), sx = geom.W / r.width;
    const mx = (e.clientX - r.left) * sx, my = (e.clientY - r.top) * sx;
    let bi = -1, bd = 28 * 28;
    plotted.forEach((q, i) => { const d = (q.px - mx) ** 2 + (q.py - my) ** 2; if (d < bd) { bd = d; bi = i; } });
    if (bi < 0) return clear();
    if (bi !== cur) {
      clear(); cur = bi;
      const c = svg.querySelector('circle[data-i="' + bi + '"]'); if (c) c.classList.add('hi');
      const q = plotted[bi];
      tip.innerHTML = '<b>' + nf(q.p.angle_deg, 2) + '°</b> · ' + fmtP(q.p.power_w) + '<br>± ' + fmtP(q.p.std_w || 0) + ' · ' + q.p.n + ' leituras';
      tip.style.left = (q.px / sx) + 'px'; tip.style.top = (q.py / sx - 10) + 'px';
      tip.hidden = false;
    }
  });
  wrap.addEventListener('mouseleave', clear);
  // zoom: rolar o mouse amplia em volta do cursor, arrastar desloca, dois cliques (ou "Ver tudo") mostram tudo
  let pan = null, redes = 0;
  const redesenhar = () => { cancelAnimationFrame(redes); redes = requestAnimationFrame(() => drawChart(lastSorted, lastFit)); };
  wrap.addEventListener('wheel', e => {
    if (!geom) return;
    const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 300 : 1);
    if (!d || (d > 0 && !zoomX)) return; // já mostra tudo: a página rola como sempre
    e.preventDefault();
    const r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) * geom.W / r.width;
    const f = Math.max(0, Math.min(1, (mx - geom.L) / (geom.W - geom.L - geom.R))); // onde o cursor está, de 0 a 1
    const largo = geom.x1 - geom.x0, tudo = geom.fx1 - geom.fx0;
    const novo = Math.max(Math.min(0.2, tudo), largo * Math.exp(Math.max(-0.6, Math.min(0.6, d * 0.002))));
    if (novo >= tudo * 0.999) zoomX = null;
    else { const ini = geom.x0 + f * (largo - novo); zoomX = [ini, ini + novo]; }
    clear(); redesenhar();
  }, {passive: false});
  wrap.addEventListener('pointerdown', e => {
    if (!zoomX || !geom || e.button || e.target.closest('button')) return;
    pan = {x: e.clientX, ini: zoomX[0], moveu: false};
    try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
  });
  wrap.addEventListener('pointermove', e => {
    if (!pan || !zoomX || !geom) return;
    if (!pan.moveu && Math.abs(e.clientX - pan.x) < 3) return;
    pan.moveu = true; wrap.classList.add('pegando');
    const r = svg.getBoundingClientRect(), largo = zoomX[1] - zoomX[0];
    const ini = pan.ini - (e.clientX - pan.x) * largo / ((geom.W - geom.L - geom.R) * r.width / geom.W);
    zoomX = [ini, ini + largo]; clear(); redesenhar();
  });
  const fimPan = () => { pan = null; wrap.classList.remove('pegando'); };
  wrap.addEventListener('pointerup', fimPan);
  wrap.addEventListener('pointercancel', fimPan);
  wrap.addEventListener('dblclick', e => { if (zoomX && !e.target.closest('button')) { zoomX = null; clear(); redesenhar(); } });
  $('chart-reset').onclick = () => { zoomX = null; clear(); redesenhar(); };
  let raf = 0;
  new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => drawChart(lastSorted, lastFit)); }).observe(wrap);
})();

// ---------- CSV ----------
function exportCsv() {
  if (!points.length) { toast('Nenhum ponto para exportar.', 'err'); return false; }
  const c = v => String(v).replace('.', ',');
  let t = 'angulo_graus;potencia_W;desvio_W;n_leituras;horario;origem;angulo_pedido_graus\n';
  for (const p of [...points].sort((a, b) => a.angle_deg - b.angle_deg)) t += [c(p.angle_deg), c(p.power_w.toExponential(6)), c((p.std_w || 0).toExponential(6)), p.n, p.time, p.auto ? 'motor' : 'manual', p.commanded_deg != null ? c(p.commanded_deg) : ''].join(';') + '\n';
  const fit = fresnelFit([...points].sort((a, b) => a.angle_deg - b.angle_deg));
  if (fit) t += '\n# ajuste Fresnel;theta_B=' + c(fit.theta.toFixed(3)) + ';n=' + c(fit.n.toFixed(4)) + ';lambda_nm=' + c($('wl').value) + '\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + t], {type: 'text/csv;charset=utf-8'}));
  a.download = 'lumen-brewster-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  toast('CSV exportado: ' + a.download);
  return true;
}
$('csv').onclick = exportCsv;

// ---------- motor θ–2θ ----------
let motor = {connected: false, homed: false, moving: false, busy: ''}, motorWas = null, homedWas = null;
let scanRunning = false, scanSeen = 0, scanId = 0, pendingDisc = 0;

async function api(path, body) {
  const opt = body === undefined ? {cache: 'no-store'} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)};
  const r = await fetch(path, opt);
  let j; try { j = await r.json(); } catch (e) { throw new Error('resposta inválida do programa'); }
  if (!r.ok || j.ok === false) throw new Error(j.error || ('erro ' + r.status));
  return j;
}
function mMsg(text, kind = 'err') {
  const html = text ? notice(kind, escapeHtml(text)) : '';
  $('m-msg').innerHTML = html;
  $('cfg-msg').innerHTML = $('dlg-cfg').open ? html : '';
}
async function loadPorts() {
  const sel = $('m-port'), cur = sel.value;
  try {
    const ports = await api('/api/motor/ports');
    sel.innerHTML = ports.map(p => '<option value="' + escapeHtml(p.port) + '">' + escapeHtml(p.port + (p.name ? ' · ' + p.name : '')) + '</option>').join('');
    const ard = ports.find(p => /arduino|ch34|usb.?serial|serial.?usb|dispositivo serial|mega|uno/i.test(p.name || ''));
    sel.value = ports.some(p => p.port === cur) ? cur : (ard ? ard.port : ports[0].port);
  } catch (e) { sel.innerHTML = '<option value="">(nenhuma porta encontrada)</option>'; }
}

// esquema laser–amostra–detector
const DIAL = {cx: 110, cy: 118, r: 88};
(function initDial() {
  const {cx, cy, r} = DIAL, pt = (a, rr) => [cx + rr * Math.cos(a * Math.PI / 180), cy - rr * Math.sin(a * Math.PI / 180)];
  const a = pt(190, r), b = pt(0, r);
  $('dial-track').setAttribute('d', 'M' + a[0].toFixed(1) + ',' + a[1].toFixed(1) + ' A' + r + ',' + r + ' 0 1 1 ' + b[0].toFixed(1) + ',' + b[1].toFixed(1));
  let t = '';
  for (let d = 0; d <= 180; d += 30) { const p = pt(180 - d, r + 5), q = pt(180 - d, r + (d % 90 ? 9 : 12)); t += '<line class="d-tick" x1="' + p[0].toFixed(1) + '" y1="' + p[1].toFixed(1) + '" x2="' + q[0].toFixed(1) + '" y2="' + q[1].toFixed(1) + '"/>'; }
  $('dial-ticks').innerHTML = t;
})();
function updateDial() {
  const on = motor.connected;
  let th = on ? motor.pos : parseFloat($('angle').value);
  if (!isFinite(th)) th = 45;
  th = Math.max(-5, Math.min(90, th));
  const {cx, cy, r} = DIAL, rad = Math.PI / 180, phi = 180 - 2 * th;
  const dx = cx + r * Math.cos(phi * rad), dy = cy - r * Math.sin(phi * rad);
  $('dial').classList.toggle('off', !on);
  $('dial-sample').setAttribute('transform', 'rotate(' + (th - 90).toFixed(2) + ' ' + cx + ' ' + cy + ')');
  $('dial-det').setAttribute('transform', 'translate(' + dx.toFixed(1) + ' ' + dy.toFixed(1) + ') rotate(' + (-phi).toFixed(2) + ')');
  $('dial-out').setAttribute('x2', dx.toFixed(1)); $('dial-out').setAttribute('y2', dy.toFixed(1));
  $('dial-normal').setAttribute('x2', (cx + 34 * Math.cos((180 - th) * rad)).toFixed(1));
  $('dial-normal').setAttribute('y2', (cy - 34 * Math.sin((180 - th) * rad)).toFixed(1));
  if (v3) { v3.angulo(th, !dialVisto); dialVisto = true; }
}
let dialVisto = false;

function renderMotor(st) {
  motor = st;
  const on = st.connected, act = on && (st.moving || st.busy);
  // estado geral
  ponto('dot-motor', !on ? 'off' : st.homed ? 'ok' : 'warn');
  $('sum-motor').textContent = on ? (st.simulated ? 'simulado' : st.port) : 'desconectado';
  $('card-motor').title = on && st.firmware ? st.firmware : '';
  $('card-motor').classList.toggle('done', on);
  $('m-tip').hidden = on;
  $('m-connect').innerHTML = on ? '<span>Desconectar</span>' : '<span>Conectar</span>';
  $('m-connect').classList.toggle('btn-primary', !on);
  // ligado, o botão sobe para a linha do motor e a fileira da porta some: sobra altura para o desenho
  const fileira = document.querySelector('.row-porta'), botao = $('m-connect');
  fileira.hidden = on;
  if (on && botao.parentNode !== $('card-motor')) $('card-motor').insertBefore(botao, $('m-cfg-open'));
  else if (!on && botao.parentNode !== fileira) fileira.appendChild(botao);
  $('m-port').disabled = on; $('m-refresh').disabled = on;

  // cartão de posição
  $('card-pos').dataset.locked = on ? 'false' : 'true';
  $('stop-all').hidden = !on;
  motorWas = on;
  $('m-theta').textContent = on ? nf(st.pos, 2) + '°' : '—';
  $('m-2theta').textContent = on ? nf(2 * st.pos, 2) + '°' : '—';
  $('m-ref').hidden = !(on && !st.homed && !st.busy); // só aparece quando falta definir o zero
  if (on && !st.homed && homedWas !== false) $('zero-box').open = true;
  homedWas = on ? st.homed : null;

  const idle = on && !st.moving && !st.busy && !scanRunning;
  ['m-home', 'm-zero', 'm-release', 'k-save', 'cal-apply'].forEach(id => $(id).disabled = !idle);
  $('m-go').disabled = $('m-back').disabled = !(idle && st.homed);
  document.querySelectorAll('[data-jog]').forEach(b => b.disabled = !idle);
  $('m-stop').disabled = !on;
  $('m-stop').classList.toggle('hot', !!act || scanRunning);
  $('stop-all').classList.toggle('hot', !!act || scanRunning);
  const c = st.cfg || {};
  $('m-home').hidden = c.home !== '1';
  $('m-release').innerHTML = st.enabled === false ? ic('lock') + '<span>Travar motor</span>' : ic('unlock') + '<span>Soltar motor</span>';
  if (on && st.error) mMsg(st.error); else if (on && !$('dlg-cfg').open) mMsg('');

  // ponto a ponto
  const auto = on && st.homed;
  if (auto && !$('angle').matches(':focus')) $('angle').value = Math.round(st.pos * 100) / 100;
  $('angle').readOnly = auto;
  $('adv-label').textContent = auto ? 'Mover depois' : 'Avançar depois';

  // configuração
  const set = (id, v) => { const el = $(id); if (v !== undefined && document.activeElement !== el && !el.dataset.dirty) el.value = v; };
  set('k-spd', c.spd); set('k-vmax', c.vmax); set('k-acc', c.acc); set('k-bl', c.bl); set('k-min', c.min); set('k-max', c.max);
  set('k-home', c.home); set('k-hang', c.hang); set('k-hdir', c.hdir); set('k-hspd', c.hspd); set('k-inv', c.inv);
  if (c.min !== undefined) $('m-goto').min = c.min;
  if (c.max !== undefined) $('m-goto').max = c.max;
  if (v3) v3.limites(parseFloat(c.min), parseFloat(c.max)); // alcance do motor: segura a bolinha do ângulo inicial

  // "voltar ao ângulo inicial e desconectar"
  if (pendingDisc && on && !st.moving && !st.busy) {
    if (Math.abs(st.pos - inicio()) < 0.05) { pendingDisc = 0; motorAction('/api/motor/disconnect'); }
    else if (Date.now() - pendingDisc > 3000) pendingDisc = 0;
  }
  updateDial(); drawCursor(); updateScanButtons();
}
async function pollMotor() {
  try { renderMotor(await api('/api/motor/state')); } catch (e) {}
  setTimeout(pollMotor, motor.connected ? (motor.moving || motor.busy ? 150 : 500) : 2000);
}
async function motorAction(path, body) {
  mMsg('');
  try { const j = await api(path, body || {}); if (j.state) renderMotor(j.state); return true; }
  catch (e) { mMsg(e.message); return false; }
}
$('m-refresh').onclick = loadPorts;
$('m-connect').onclick = async () => {
  if (motor.connected) {
    if (motor.homed && Math.abs(motor.pos - inicio()) > 0.05) { $('disc-pos').textContent = 'θ = ' + nf(motor.pos, 2) + '°'; $('dlg-disc').showModal(); return; }
    return motorAction('/api/motor/disconnect');
  }
  const port = $('m-port').value;
  if (!port) { mMsg('Escolha a porta do Arduino.'); return; }
  $('m-connect').disabled = true; $('m-connect').innerHTML = '<span>Conectando…</span>';
  await motorAction('/api/motor/connect', {port});
  // o Arduino liga contando 0°: sem fim de curso, o painel avisa que ali vale o ângulo inicial
  if (motor.connected && inicio() && (motor.cfg || {}).home !== '1' && await motorAction('/api/motor/zero', {deg: inicio()}))
    toast('Motor conectado em ' + grausTxt(inicio()) + '.');
  $('m-connect').disabled = false;
  if (!motor.connected) $('m-connect').innerHTML = '<span>Conectar</span>';
};
$('disc-cancel').onclick = () => $('dlg-disc').close();
$('disc-anyway').onclick = () => { $('dlg-disc').close(); motorAction('/api/motor/disconnect'); };
$('disc-back').onclick = async () => {
  $('dlg-disc').close();
  if (await motorAction('/api/motor/move', {deg: inicio()})) { pendingDisc = Date.now(); toast('Voltando a ' + grausTxt(inicio()) + ' para desconectar.'); }
};
$('m-home').onclick = () => motorAction('/api/motor/home');
$('m-back').onclick = () => motorAction('/api/motor/move', {deg: inicio()});
$('m-zero').onclick = async () => { if (await motorAction('/api/motor/zero', {deg: parseFloat($('m-zero-deg').value) || 0})) toast('Zero definido.'); };
$('m-release').onclick = () => motorAction('/api/motor/enable', {on: motor.enabled === false});
$('m-go').onclick = () => motorAction('/api/motor/move', {deg: parseFloat($('m-goto').value)});
$('m-goto').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('m-go').disabled) $('m-go').click(); });
document.querySelectorAll('[data-jog]').forEach(b => b.onclick = () => motorAction('/api/motor/jog', {delta: parseFloat(b.dataset.jog)}));
$('m-stop').onclick = () => { pendingDisc = 0; motorAction('/api/motor/stop'); };
$('stop-all').onclick = () => $('m-stop').click();
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && motor.connected && !document.querySelector('dialog[open]')) { e.preventDefault(); $('m-stop').click(); }
});

// configuração e calibração
$('m-cfg-open').onclick = () => {
  $('dlg-cfg').showModal();
  $('cfg-msg').innerHTML = motor.connected ? '' : notice('info', 'Conecte o motor para gravar.');
};
document.querySelectorAll('.cfg-grid input,.cfg-grid select').forEach(el => el.addEventListener('input', () => el.dataset.dirty = 1));
function calcSpd() { const v = parseFloat($('c-ppr').value) * (parseFloat($('c-ratio').value) || 1) / 360; $('c-out').textContent = nf(v, 3); return v; }
$('c-ppr').onchange = $('c-ratio').oninput = calcSpd;
$('c-use').onclick = () => { $('k-spd').value = calcSpd().toFixed(5); $('k-spd').dataset.dirty = 1; $('k-spd').focus(); };
$('k-save').onclick = async () => {
  const keys = ['spd', 'vmax', 'acc', 'bl', 'min', 'max', 'home', 'hang', 'hdir', 'hspd', 'inv'], body = {};
  for (const k of keys) { const v = $('k-' + k).value; if (v !== '') body[k] = parseFloat(v); }
  try {
    const before = (motor.cfg || {}).spd;
    const j = await api('/api/motor/config', body);
    document.querySelectorAll('.cfg-grid [data-dirty]').forEach(el => delete el.dataset.dirty);
    renderMotor(j.state); flash($('k-save'), 'Salvo ✓');
    if (before !== undefined && parseFloat(before) !== body.spd) mMsg('Pulsos por grau alterado: defina o zero de novo.', 'warn');
    else mMsg('Gravado no Arduino.', 'ok');
  } catch (e) { mMsg('Configuração não salva: ' + e.message); }
};
$('cal-apply').onclick = () => {
  const cmd = parseFloat($('cal-cmd').value), real = parseFloat($('cal-real').value), cur = parseFloat((motor.cfg || {}).spd);
  if (!(cmd > 0 && real > 0 && cur > 0)) { mMsg('Informe os dois ângulos.'); return; }
  $('k-spd').value = (cur * cmd / real).toFixed(5); $('k-spd').dataset.dirty = 1;
  mMsg('Novo valor: ' + nf(cur * cmd / real, 4) + ' pulsos/grau. Salve no Arduino.', 'ok');
};

// ---------- varredura automática ----------
function scanCfg() { return {start: parseFloat($('s-start').value), end: parseFloat($('s-end').value), step: parseFloat($('s-step').value), settle_ms: parseInt($('s-settle').value) || 0, n: parseInt($('s-n').value) || 1}; }
let scanMsg = ''; // erro da última varredura: fica na linha até a faixa mudar ou outra varredura começar
function updateEstimate() {
  const c = scanCfg(), est = $('s-est');
  document.querySelectorAll('.chip').forEach(ch => ch.classList.toggle('active', Math.abs(parseFloat(ch.dataset.s) - c.step) < 1e-9));
  if (scanRunning) return; // durante a varredura a linha mostra o andamento
  const diz = (texto, ruim) => { est.textContent = texto; est.className = 'est' + (ruim ? ' bad' : ''); };
  if (scanMsg) return diz(scanMsg, true);
  if (!(c.end > c.start && c.step > 0)) return diz('O início deve ser menor que o fim.', true);
  const kk = Math.floor((c.end - c.start) / c.step + 1e-9);
  const n = kk + 1 + ((c.end - (c.start + kk * c.step)) > 1e-6 ? 1 : 0);
  const v = parseFloat((motor.cfg || {}).vmax) || 5;
  const t = window.LumenSimulador ? LumenSimulador.duracao(c, n) : n * (c.step / v + 0.15 + c.settle_ms / 1000 + c.n * 0.012) + Math.abs(c.start - (motor.pos || c.start)) / v;
  const spd = parseFloat((motor.cfg || {}).spd);
  if (spd > 0 && c.step < 1 / spd) return diz('Passo menor que a resolução do motor (' + nf(1 / spd, 3) + '°).', true);
  diz(n + ' pontos · ~' + (t < 90 ? Math.round(t) + ' s' : Math.round(t / 60) + ' min'));
}
['s-start', 's-end', 's-step', 's-settle', 's-n'].forEach(id => $(id).addEventListener('input', () => { scanMsg = ''; updateEstimate(); }));
document.querySelectorAll('.chip').forEach(ch => ch.onclick = () => { $('s-step').value = ch.dataset.s; scanMsg = ''; updateEstimate(); });

function updateScanButtons() {
  const ready = motor.connected && motor.homed && connected && !motor.busy && !motor.moving;
  const run = $('s-run');
  run.disabled = !(scanRunning || ready);
  run.innerHTML = scanRunning ? ic('stop') + '<span>Parar varredura</span>' : ic('play') + '<span>Iniciar varredura</span>';
  run.classList.toggle('is-stop', scanRunning);
  run.title = scanRunning || ready ? '' : !motor.connected ? 'Conecte o motor' : !motor.homed ? 'Defina o zero' : !connected ? 'Aguardando o detector' : 'Espere o motor parar';
  $('s-progress').classList.toggle('on', scanRunning);
  $('s-refine').disabled = scanRunning || !points.length;
  $('s-refine').hidden = !points.length;
  ['s-start', 's-end', 's-step', 's-settle', 's-n'].forEach(id => $(id).disabled = scanRunning);
  updateEstimate();
}
// a barrinha âmbar do cartão do índice vai se completando com a varredura; parada, fica cheia
function barraIndice(fracao, medindo, concluiu) {
  const k = document.querySelector('.kpi-accent');
  k.classList.toggle('medindo', !!medindo);
  k.style.setProperty('--prog', medindo ? Math.max(0, Math.min(1, fracao)) : 1);
  if (concluiu) { k.classList.remove('concluiu'); void k.offsetWidth; k.classList.add('concluiu'); }
}
async function startScan() {
  if (scanRunning) { try { await api('/api/scan/stop', {}); } catch (e) {} return; }
  try {
    const j = await api('/api/scan/start', scanCfg());
    scanRunning = true; scanSeen = 0; scanId = j.scan.id; scanMsg = '';
    $('s-bar').style.width = '0%'; barraIndice(0, true);
    $('s-est').className = 'est'; $('s-est').textContent = 'Iniciando…';
    updateScanButtons(); pollScan();
  } catch (e) { scanMsg = 'Não iniciou: ' + e.message; updateEstimate(); }
}
$('s-run').onclick = startScan;
function prepareRefine() {
  const fit = lastFit;
  let c = fit && isFinite(fit.theta) ? fit.theta : null;
  if (c == null && points.length) c = points.reduce((a, b) => b.power_w < a.power_w ? b : a).angle_deg;
  if (c == null) return;
  const lo = parseFloat((motor.cfg || {}).min), hi = parseFloat((motor.cfg || {}).max);
  const st = Math.max(0.05, Math.floor((parseFloat($('s-step').value) || 1) / 4 / 0.05) * 0.05);
  let a = c - 5, b = c + 5;
  if (isFinite(lo)) a = Math.max(lo, a);
  if (isFinite(hi)) b = Math.min(hi, b);
  $('s-start').value = (Math.round(a * 10) / 10).toFixed(1);
  $('s-end').value = (Math.round(b * 10) / 10).toFixed(1);
  $('s-step').value = st.toFixed(2);
  selectTab('scan');
  scanMsg = '';
  updateEstimate();
  reveal('card-measure');
}
$('s-refine').onclick = prepareRefine;
async function pollScan() {
  try {
    const s = await api('/api/scan/state?since=' + scanSeen);
    if (s.id !== scanId) return;
    for (const p of s.points) points.push({angle_deg: p.angle_deg, commanded_deg: p.commanded_deg, power_w: p.power_w, std_w: p.std_w, n: p.n, time: p.time, auto: true});
    if (s.points.length) { scanSeen += s.points.length; save(); refresh(); }
    $('s-bar').style.width = (s.total ? s.index / s.total * 100 : 0) + '%';
    if (s.running) { $('s-est').className = 'est'; $('s-est').textContent = s.index + ' de ' + s.total; }
    else if (s.error) scanMsg = 'Erro: ' + s.error;
    const was = scanRunning;
    scanRunning = s.running;
    barraIndice(s.total ? s.index / s.total : 0, s.running, was && !s.running && !s.error && s.total > 0 && s.index >= s.total);
    updateScanButtons();
    if (s.running) setTimeout(pollScan, 300);
    else if (was) toast(s.error ? 'Varredura interrompida: ' + s.error : 'Varredura ' + s.phase.toLowerCase() + ': ' + s.index + ' pontos.', s.error ? 'err' : '');
  } catch (e) { setTimeout(pollScan, 1000); }
}

$('meter-open').onclick = () => $('dlg-meter').showModal();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && v3 && v3.aberto() && !document.querySelector('dialog[open]')) v3.fechar(); });

// clique num ângulo da escala graduada da vista de cima
function irPelaEscala(t) {
  if (!motor.connected) { toast('Conecte o motor.', 'err'); return false; }
  if (scanRunning) { toast('Varredura em andamento.', 'err'); return false; }
  if (!motor.homed) { toast('Defina o zero primeiro.', 'err'); return false; }
  if (motor.moving || motor.busy) { toast('Espere o motor parar.', 'err'); return false; }
  const lo = parseFloat((motor.cfg || {}).min), hi = parseFloat((motor.cfg || {}).max);
  if ((isFinite(lo) && t < lo - 1e-6) || (isFinite(hi) && t > hi + 1e-6)) {
    toast('Limite do motor: ' + grausTxt(t > hi ? hi : lo) + '. Mude o θ ' + (t > hi ? 'máximo' : 'mínimo') + ' nas Configurações.', 'err');
    return false;
  }
  $('m-goto').value = t;
  motorAction('/api/motor/move', {deg: t});
  return true;
}

// ---------- desenho do aparelho: onde fica o 0° e para que lado os ângulos crescem ----------
// Vale só para o desenho (vista de cima, com o motor para cima) e fica guardado neste computador.
const ZEROS = {baixo: 90, esquerda: 0, cima: 270, direita: 180};
// para que lado se vai ao sair do zero: [no sentido horário, no anti-horário]
const LADOS = {baixo: ['para a esquerda', 'para a direita'], cima: ['para a direita', 'para a esquerda'], esquerda: ['para cima', 'para baixo'], direita: ['para baixo', 'para cima']};
let desenho = {zero: 'baixo', sentido: 'h', inicio: 0};
try {
  const d = JSON.parse(localStorage.getItem('lumen-desenho') || 'null');
  // zero: um dos quatro lados ou, se a bolinha foi arrastada, um ângulo em graus
  const zeroOk = d && (ZEROS[d.zero] !== undefined || (typeof d.zero === 'number' && isFinite(d.zero)));
  if (zeroOk && (d.sentido === 'h' || d.sentido === 'a')) desenho = {zero: d.zero, sentido: d.sentido, inicio: typeof d.inicio === 'number' && d.inicio >= 0 && d.inicio <= 90 ? d.inicio : 0};
} catch (e) {}
function aplicarDesenho(gravar) {
  const livre = typeof desenho.zero === 'number', op = $('v-sent').options, outro = $('v-zero').querySelector('[value="outro"]');
  const [h, a] = livre ? ['no sentido horário', 'no sentido anti-horário'] : LADOS[desenho.zero];
  outro.hidden = outro.disabled = !livre;
  $('v-zero').value = livre ? 'outro' : desenho.zero;
  op[0].textContent = h; op[1].textContent = a;
  $('v-sent').value = desenho.sentido;
  if (v3) { v3.orientar(livre ? desenho.zero : ZEROS[desenho.zero], desenho.sentido === 'h' ? -1 : 1); v3.inicio(inicio()); }
  if (document.activeElement !== $('v-ini')) $('v-ini').value = inicio();
  textosInicio();
  if (gravar) try { localStorage.setItem('lumen-desenho', JSON.stringify(desenho)); } catch (e) {}
}
// a escala foi girada na vista de cima
function zeroArrastado(graus) {
  desenho.zero = Object.keys(ZEROS).find(k => ZEROS[k] === graus) || graus;
  aplicarDesenho(true);
}
$('v-zero').onchange = () => { if ($('v-zero').value !== 'outro') { desenho.zero = $('v-zero').value; aplicarDesenho(true); } };
$('v-sent').onchange = () => { desenho.sentido = $('v-sent').value; aplicarDesenho(true); };

// ---------- ângulo inicial ----------
// É onde a amostra está quando o motor é conectado (o Arduino liga contando 0°, e o painel avisa
// que ali vale o ângulo inicial) e para onde ela volta antes de desconectar. Não é um novo zero:
// a escala continua contando de 0° a 90°. Na vista de cima, é a bolinha âmbar sobre a escala.
function inicio() { return desenho.inicio || 0; }
function grausTxt(g) { return nf(g, Math.abs(g - Math.round(g)) < 1e-9 ? 0 : 1) + '°'; }
function rotuloVoltar() { return inicio() ? 'Voltar a ' + grausTxt(inicio()) : 'Voltar ao 0°'; }
function textosInicio() {
  const g = grausTxt(inicio());
  $('m-back').textContent = rotuloVoltar();
  $('m-back').title = 'Volta a amostra ao ângulo inicial (' + g + ')';
  $('disc-titulo').textContent = rotuloVoltar() + ' antes de desconectar?';
  $('disc-back').textContent = rotuloVoltar() + ' e desconectar';
  $('m-tip').innerHTML = 'Deixe a amostra em <b>' + g + '</b> antes de conectar.';
}
// muda o ângulo inicial (bolinha arrastada ou campo das Configurações); devolve false se não puder agora
function mudarInicio(g) {
  g = Math.round(g * 10) / 10;
  const antes = inicio();
  if (!isFinite(g) || g < 0 || g > 90) { toast('O ângulo inicial fica entre 0° e 90°.', 'err'); return false; }
  if (g === antes) return true;
  const lo = parseFloat((motor.cfg || {}).min), hi = parseFloat((motor.cfg || {}).max);
  if (motor.connected && ((isFinite(lo) && g < lo) || (isFinite(hi) && g > hi))) { toast('O motor só vai de ' + grausTxt(lo) + ' a ' + grausTxt(hi) + '.', 'err'); return false; }
  const ligado = motor.connected && motor.homed, de = motor.pos;
  if (ligado && (scanRunning || motor.moving || motor.busy)) { toast('Espere o motor parar.', 'err'); return false; }
  desenho.inicio = g; aplicarDesenho(true);
  if (!ligado) { toast('Ângulo inicial: ' + grausTxt(g) + '.'); return true; }
  // com o motor ligado, o lugar de partida muda de nome: a posição atual muda junto, sem mover o motor
  motorAction('/api/motor/zero', {deg: de + (g - antes)}).then(ok => {
    if (ok) toast('Ângulo inicial: ' + grausTxt(g) + '. Posição atual: ' + nf(de + g - antes, 2) + '°.');
    else { desenho.inicio = antes; aplicarDesenho(true); }
  });
  return true;
}
$('v-ini').onchange = () => { if (mudarInicio(parseFloat($('v-ini').value)) === false) $('v-ini').value = inicio(); };

// ---------- início ----------
(async function init() {
  // vista 3D do aparelho (sem WebGL2, fica o esquema plano)
  try { v3 = window.Vista3D ? Vista3D.criar($('palco'), {aoFalhar: () => { v3 = null; sem3d(); }, aoEscolher: irPelaEscala, aoMudarZero: zeroArrastado, aoMudarInicio: mudarInicio}) : null; } catch (e) { v3 = null; }
  function sem3d() { $('palco').classList.add('sem3d'); $('palco-2d').hidden = false; }
  if (!v3) sem3d();
  aplicarDesenho(false);
  loadPorts(); calcSpd(); updateDial(); refresh();
  await getStatus();
  try { renderMotor(await api('/api/motor/state')); } catch (e) {}
  pollMotor(); poll();
  try { // varredura que já estava em andamento (página recarregada)
    const s = await api('/api/scan/state?since=0');
    if (s.running) { scanRunning = true; scanId = s.id; scanSeen = s.points.length; updateScanButtons(); pollScan(); }
  } catch (e) {}
})();
