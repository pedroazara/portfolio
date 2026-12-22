'use strict';
// LumeN · equipamento simulado da demonstração no navegador.
//
// Responde às chamadas /api/... do painel com o mesmo formato do servidor em Go
// (api.go, stage.go, simfw.go, meter.go e scan.go). Carregar antes do app.js.
//
// Não há relógio em segundo plano: a cada pedido, a simulação avança até o instante
// atual em passos de 10 ms, os mesmos do firmware simulado. Assim ela não depende dos
// temporizadores, que o navegador atrasa quando a aba fica escondida.
(function () {
  const PORTA = 'SIMULADOR';
  const FIRMWARE = 'BREWSTER-THETA2THETA 1.0 (simulador)';
  const ACELERACAO = 6;   // quantas vezes a varredura corre mais rápido que no aparelho
  const DT = 0.01;        // passo da simulação (s)
  const LEITURA = 0.003;  // duração de uma leitura do detector (s)
  const LIGANDO = 1200;   // o Uno reiniciando ao abrir a porta (ms)

  class Falha extends Error {
    constructor(msg, codigo = 400) { super(msg); this.codigo = codigo; }
  }
  const ocupado = msg => new Falha(msg, 409);
  const espera = ms => new Promise(ok => setTimeout(ok, ms));
  const ERROS = {
    NOT_HOMED: "o motor ainda não tem referência: faça o homing ou 'Definir zero'",
    LIMIT: 'ângulo fora dos limites configurados (min/max)',
    NO_SWITCH: "não há fim de curso configurado (SET home 1) — use 'Definir zero'",
  };

  // ---------------------------------------------------------------- motor
  const CFG_PADRAO = {spd: 3200 * 112 / 36 / 360, vmax: 5, acc: 2, hspd: 3, hang: 0, min: -5, max: 85, bl: 0.5, hdir: -1, inv: 0, home: 0};
  const st = {connected: false, port: '', simulated: false, firmware: '', target: 0, busy: '', error: ''};
  let cfg = {...CFG_PADRAO}, passos = 0, homed = false, enabled = false;
  let mov = null;     // movimento em andamento
  let conexao = 0;    // muda a cada conexão, para descartar a que foi cancelada

  const graus = () => passos / cfg.spd;
  const emPassos = d => Math.round(d * cfg.spd);
  const pos4 = () => Number(graus().toFixed(4));
  const cfgTexto = () => {
    const c = {};
    for (const k in cfg) c[k] = k === 'spd' ? cfg[k].toFixed(5) : k === 'hdir' || k === 'inv' || k === 'home' ? String(cfg[k]) : cfg[k].toFixed(3);
    return c;
  };
  function estadoMotor() {
    return {connected: st.connected, port: st.port, simulated: st.simulated, firmware: st.firmware, pos: pos4(), target: st.target,
      moving: !!mov, homed, switch: false, enabled, busy: st.busy, error: st.error, cfg: st.port ? cfgTexto() : {}};
  }

  function ligarMotor(angulo) {
    Object.assign(st, {connected: true, port: PORTA, simulated: true, firmware: FIRMWARE, busy: '', error: ''});
    cfg = {...CFG_PADRAO}; homed = enabled = true; mov = null;
    passos = emPassos(angulo); st.target = pos4();
  }
  function conferirLivre() {
    if (!st.connected) throw new Falha('motor não conectado');
    if (st.busy) throw ocupado('o motor está ocupado (' + st.busy + ')');
  }
  function falharMotor(msg) { st.error = msg; throw new Falha(msg); }
  const foraDosLimites = d => d < cfg.min - 1e-4 || d > cfg.max + 1e-4;

  // chega ao destino sempre subindo, para compensar a folga das correias
  function iniciarMovimento(destino, busy, tag) {
    const trechos = destino < graus() && cfg.bl > 0 && tag === 'DONE'
      ? [[destino - cfg.bl, cfg.vmax], [destino, cfg.vmax * 0.5]] : [[destino, cfg.vmax]];
    mov = {destino, tag, trechos, v: 0, parar: false};
    st.busy = busy; st.error = ''; enabled = true;
  }
  function terminarMovimento(tag) {
    mov = null; st.busy = ''; st.target = pos4();
    if (tag === 'HOMED') homed = true;
  }
  // um passo de 10 ms da rampa trapezoidal
  function passoMotor() {
    const m = mov, sinal = (x, s) => s < 0 ? -x : x;
    let falta = m.trechos[0][0] - graus();
    if (m.parar) {
      if (m.v <= 1e-6) return terminarMovimento('STOPPED');
      m.v = Math.max(0, m.v - cfg.acc * DT);
      passos += emPassos(sinal(m.v * DT, falta));
      return;
    }
    if (Math.abs(falta) < 0.5 / cfg.spd) {
      m.trechos.shift(); m.v = 0;
      if (!m.trechos.length) { passos = emPassos(m.destino); return terminarMovimento(m.tag); }
      falta = m.trechos[0][0] - graus();
    }
    if (Math.abs(falta) <= m.v * m.v / (2 * cfg.acc)) m.v = Math.max(m.v - cfg.acc * DT, Math.sqrt(2 * cfg.acc / cfg.spd));
    else m.v = Math.min(m.trechos[0][1], m.v + cfg.acc * DT);
    passos += emPassos(sinal(Math.min(Math.abs(falta), Math.max(m.v * DT, 1 / cfg.spd)), falta));
  }

  function mover(deg) {
    conferirLivre();
    if (deg === null) falharMotor('ângulo inválido');
    if (!homed) falharMotor(ERROS.NOT_HOMED);
    if (foraDosLimites(deg)) falharMotor(ERROS.LIMIT);
    iniciarMovimento(deg, 'indo para ' + deg.toFixed(2) + '°', 'DONE');
  }
  function avancarEmPassos(delta) {
    if (!delta) throw new Falha('ângulo inválido');
    conferirLivre();
    if (homed && foraDosLimites(graus() + delta)) falharMotor(ERROS.LIMIT);
    iniciarMovimento(graus() + delta, 'ajuste fino', 'DONE');
  }
  function procurarFimDeCurso() {
    conferirLivre();
    if (!cfg.home) falharMotor(ERROS.NO_SWITCH);
    iniciarMovimento(cfg.hang, 'homing', 'HOMED');
    homed = false;
  }
  function definirZero(deg) {
    conferirLivre();
    st.error = ''; passos = emPassos(deg); homed = true; st.target = pos4();
  }
  function habilitar(on) {
    conferirLivre();
    st.error = ''; enabled = on;
    if (!on) homed = false; // solto, o motor perde a referência
  }
  function pararMotor() {
    if (!st.connected) throw new Falha('motor não conectado');
    if (!mov) return;
    if (st.busy === 'homing') terminarMovimento('STOPPED');
    else mov.parar = true;
  }
  function configurar(vals) {
    conferirLivre();
    const chaves = Object.keys(vals).sort();
    for (const k of chaves) if (!(k in CFG_PADRAO)) throw new Falha('configuração inválida: chave "' + k + '"');
    if ('min' in vals && 'max' in vals && vals.min >= vals.max) throw new Falha('configuração inválida: min deve ser menor que max');
    st.error = '';
    for (const k of chaves) {
      let x = vals[k];
      if ((['spd', 'vmax', 'acc', 'hspd'].includes(k) && x <= 0) || (k === 'bl' && x < 0)) throw new Falha('configuração inválida (' + k + '): configuração inválida');
      if (k === 'hdir') x = x < 0 ? -1 : 1;
      if (k === 'inv' || k === 'home') x = x ? 1 : 0;
      if (k === 'spd') homed = false; // muda a escala: a referência deixa de valer
      cfg[k] = x;
    }
    st.target = pos4();
  }
  async function conectarMotor(porta) {
    if (!String(porta || '').trim()) throw new Falha('escolha a porta do Arduino');
    await desconectarMotor();
    if (porta !== PORTA) throw new Falha('não foi possível abrir ' + porta);
    const esta = ++conexao;
    await espera(LIGANDO);
    if (esta !== conexao) throw new Falha('motor não conectado');
    ligarMotor(0);
  }
  async function desconectarMotor() {
    conexao++;
    if (!st.connected) return;
    if (mov) { mov.parar = true; await espera(300); avancar(); }
    mov = null; st.busy = ''; st.connected = false;
    if (varr.running) encerrarVarredura('Interrompida');
  }

  // ------------------------------------------------------------- detector
  const DISPOSITIVO = {resource: 'SIM::PM16', model: 'PM16-121 (simulado)', serial: 'SIM0001', sensor: 'PM16-121', sensor_serial: 'SIM0001'};
  const SEM_DISPOSITIVO = {resource: '', model: '', serial: '', sensor: '', sensor_serial: ''};
  let detector = true, lambda = 632.8;

  function rp(grausTheta, n) {
    const t = grausTheta * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), r = Math.sqrt(n * n - s * s);
    const x = (n * n * c - r) / (n * n * c + r);
    return x * x;
  }
  const normal = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  // lâmina de n = 1,515 em polarização p: 1 mW · Rp(θ) + 15 nW de fundo, com 0,3 % de ruído
  function ler() { return (1e-3 * rp(st.connected ? graus() : 45, 1.515) + 15e-9) * (1 + 0.003 * normal()); }
  function lerN(n) {
    const v = Array.from({length: n}, ler), media = v.reduce((a, b) => a + b, 0) / n;
    return [media, n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - media) ** 2, 0) / (n - 1)) : 0];
  }
  function estadoDetector() {
    return {connected: detector, connecting: !detector, device: detector ? DISPOSITIVO : SEM_DISPOSITIVO, driver: 'simulador', driver_error: '', error: '',
      phase: 'Procurando o PM16…', simulated: true, wavelength_nm: detector ? lambda : 0, wl_max: detector ? 1100 : 0, wl_min: detector ? 400 : 0};
  }
  function reconectarDetector() {
    detector = false;
    setTimeout(() => { detector = true; lambda = 632.8; }, 50);
  }

  // ------------------------------------------------------------ varredura
  const varr = {id: 0, running: false, phase: '', index: 0, total: 0, points: [], error: '', config: {start: 0, end: 0, step: 0, settle_ms: 0, n: 0}};
  let alvos = [], etapa = '', resta = 0, pararVarr = false;

  function estadoVarredura(desde) {
    return {...varr, points: varr.points.slice(Math.max(0, desde))};
  }
  function calcularAlvos(c) {
    const t = [], k = Math.floor((c.end - c.start) / c.step + 1e-9);
    for (let i = 0; i <= k; i++) t.push(Math.round((c.start + i * c.step) * 1e6) / 1e6);
    if (c.end - t[t.length - 1] > 1e-6) t.push(c.end);
    return t;
  }
  function iniciarVarredura(b) {
    const c = {start: b.start ?? NaN, end: b.end ?? NaN, step: b.step ?? NaN, settle_ms: b.settle_ms ?? 0, n: b.n ?? 0};
    if (!Object.values(c).every(x => typeof x === 'number') || !Number.isInteger(c.settle_ms) || !Number.isInteger(c.n)) throw new Falha('parâmetros inválidos');
    if (!st.connected) throw ocupado('motor não conectado');
    if (!homed) throw ocupado(ERROS.NOT_HOMED);
    if (c.settle_ms < 0 || c.settle_ms > 20000) throw ocupado('assentamento: de 0 a 20000 ms');
    if (c.n < 1 || c.n > 500) throw ocupado('leituras por ponto: de 1 a 500');
    if (isNaN(c.start) || isNaN(c.end) || isNaN(c.step)) throw ocupado('parâmetros inválidos');
    if (!(c.start < c.end)) throw ocupado('o ângulo inicial deve ser menor que o final');
    if (c.step < 0.01 - 1e-9 || c.step > 30) throw ocupado('passo deve ficar entre 0,01° e 30°');
    if (c.start < cfg.min - 1e-4 || c.end > cfg.max + 1e-4) throw ocupado('faixa fora dos limites do motor (' + cfg.min.toFixed(1) + '° a ' + cfg.max.toFixed(1) + '°)');
    const t = calcularAlvos(c);
    if (t.length > 2000) throw ocupado('varredura com ' + t.length + ' pontos — aumente o passo (máx. 2000)');
    if (!detector) throw ocupado('PM16 não conectado');
    if (varr.running) throw ocupado('já existe uma varredura em andamento');
    if (st.busy) throw ocupado('espere o motor parar');
    alvos = t; etapa = 'proximo'; pararVarr = false;
    Object.assign(varr, {id: varr.id + 1, running: true, phase: 'Iniciando', index: 0, total: t.length, points: [], error: '', config: c});
  }
  function encerrarVarredura(fase, erro) { varr.running = false; varr.phase = fase; varr.error = erro || ''; etapa = ''; }
  function pararVarredura() {
    if (!varr.running) return;
    pararVarr = true;
    if (mov) mov.parar = true;
  }
  // um passo de 10 ms da varredura: mover, assentar, medir. "quando" é o instante simulado (ms)
  function passoVarredura(quando) {
    if (etapa === 'movendo') {
      if (mov) return;
      if (pararVarr) return encerrarVarredura('Interrompida');
      etapa = 'assentando'; resta = varr.config.settle_ms / 1000;
      varr.phase = 'Assentando em ' + graus().toFixed(2) + '°';
    }
    if (etapa === 'assentando') {
      if (pararVarr) return encerrarVarredura('Interrompida');
      if (resta > 1e-9) { resta -= DT; return; }
      etapa = 'medindo'; resta = varr.config.n * LEITURA;
      varr.phase = 'Medindo em ' + graus().toFixed(2) + '°';
    }
    if (etapa === 'medindo') {
      if (resta > 1e-9) { resta -= DT; return; }
      if (!detector) return encerrarVarredura('Erro', 'PM16 não conectado');
      const [media, desvio] = lerN(varr.config.n);
      varr.points.push({angle_deg: pos4(), commanded_deg: alvos[varr.index], power_w: media, std_w: desvio, n: varr.config.n, time: horaLocal(quando)});
      varr.index++;
      etapa = 'proximo';
    }
    if (etapa === 'proximo') {
      if (pararVarr) return encerrarVarredura('Interrompida');
      if (varr.index >= alvos.length) return encerrarVarredura('Concluída');
      const alvo = alvos[varr.index];
      varr.phase = 'Movendo para ' + alvo.toFixed(2) + '°';
      iniciarMovimento(alvo, 'indo para ' + alvo.toFixed(2) + '°', 'DONE');
      etapa = 'movendo';
    }
  }
  // instante no formato RFC 3339 com o fuso local, como no Go
  function horaLocal(ms) {
    const d = new Date(ms), f = -d.getTimezoneOffset(), p = x => String(Math.floor(x)).padStart(2, '0');
    const local = new Date(ms + f * 60000).toISOString().slice(0, 19);
    return local + (f ? (f < 0 ? '-' : '+') + p(Math.abs(f) / 60) + ':' + p(Math.abs(f) % 60) : 'Z');
  }

  // ---------------------------------------------------------------- tempo
  let ultimo = performance.now(), sobra = 0; // sobra: tempo simulado ainda sem completar um passo (s)
  function avancar() {
    const agora = performance.now(), relogio = Date.now();
    let real = (agora - ultimo) / 1000; // tempo real ainda por simular
    ultimo = agora;
    while (mov || varr.running) {
      const ritmo = varr.running ? ACELERACAO : 1, custo = (DT - sobra) / ritmo;
      if (real < custo) { sobra += real * ritmo; return; }
      real -= custo; sobra = 0;
      if (mov) passoMotor();
      if (varr.running) passoVarredura(relogio - real * 1000);
    }
    sobra = 0;
  }

  // ---------------------------------------------------------------- rotas
  function motorLivre() { if (varr.running) throw ocupado('pare a varredura antes'); }
  const okMotor = () => ({ok: true, state: estadoMotor()});
  const numero = x => typeof x === 'number' && isFinite(x) ? x : null;

  const GET = {
    '/api/status': () => estadoDetector(),
    '/api/connect': () => { reconectarDetector(); return estadoDetector(); },
    '/api/power': async (_, q) => {
      const n = Math.max(1, Math.min(500, parseInt(q.get('n'), 10) || 1));
      await espera(n * LEITURA * 1000);
      avancar();
      if (!detector) return {ok: false, error: 'PM16 não conectado'};
      const [media, desvio] = lerN(n);
      return {ok: true, power_w: media, std_w: desvio, n, t: Date.now()};
    },
    '/api/motor/ports': () => [{port: PORTA, name: 'motor simulado (sem Arduino)'}],
    '/api/motor/state': () => estadoMotor(),
    '/api/scan/state': (_, q) => estadoVarredura(parseInt(q.get('since'), 10) || 0),
  };
  const comando = f => b => { motorLivre(); f(b || {}); return okMotor(); };
  const POST = {
    '/api/wavelength': b => {
      const nm = b && numero(b.nm);
      if (nm === null || nm === undefined) throw new Falha('comprimento de onda inválido');
      if (!detector) throw new Falha('PM16 não conectado');
      if (nm < 400 || nm > 1100) throw new Falha('comprimento de onda inválido');
      lambda = nm;
      return {ok: true, wavelength_nm: nm};
    },
    '/api/motor/connect': async b => { pararVarredura(); await conectarMotor(b && b.port); return okMotor(); },
    '/api/motor/disconnect': async () => { pararVarredura(); await desconectarMotor(); return okMotor(); },
    '/api/motor/move': comando(b => mover(numero(b.deg))),
    '/api/motor/jog': comando(b => avancarEmPassos(numero(b.delta))),
    '/api/motor/home': comando(() => procurarFimDeCurso()),
    '/api/motor/zero': comando(b => definirZero(numero(b.deg) || 0)),
    '/api/motor/enable': comando(b => habilitar(b.on === true)),
    '/api/motor/stop': () => { pararVarredura(); pararMotor(); return {ok: true}; },
    '/api/motor/config': b => {
      const vals = {};
      if (!b || typeof b !== 'object') throw new Falha('configuração inválida');
      for (const k in b) { // como no Go, null vira 0
        if (b[k] !== null && typeof b[k] !== 'number') throw new Falha('configuração inválida');
        vals[k] = b[k] || 0;
      }
      motorLivre(); configurar(vals);
      return okMotor();
    },
    '/api/scan/start': b => {
      if (!b) throw new Falha('corpo vazio');
      iniciarVarredura(b);
      return {ok: true, scan: estadoVarredura(0)};
    },
    '/api/scan/stop': () => { pararVarredura(); return {ok: true}; },
  };

  function responder(codigo, corpo) {
    return new Response(JSON.stringify(corpo), {status: codigo, headers: {'Content-Type': 'application/json'}});
  }
  async function atender(url, metodo, texto) {
    const rota = url.pathname;
    try {
      avancar();
      if (GET[rota]) return responder(200, await GET[rota](null, url.searchParams));
      if (!POST[rota]) return responder(404, {ok: false, error: 'rota desconhecida'});
      if (metodo !== 'POST') return responder(405, {ok: false, error: 'use POST'});
      let corpo = null;
      if (texto) try { corpo = JSON.parse(texto); } catch (e) { throw new Falha('parâmetros inválidos'); }
      return responder(200, await POST[rota](corpo));
    } catch (e) {
      if (!(e instanceof Falha)) throw e;
      return responder(e.codigo, {ok: false, error: e.message});
    }
  }

  const fetchDaRede = window.fetch.bind(window);
  window.fetch = async function (pedido, opcoes) {
    const eRequest = pedido instanceof Request;
    const url = new URL(eRequest ? pedido.url : pedido, document.baseURI);
    if (url.origin !== location.origin || !/^\/api(\/|$)/.test(url.pathname)) return fetchDaRede(pedido, opcoes);
    const metodo = ((opcoes && opcoes.method) || (eRequest ? pedido.method : 'GET')).toUpperCase();
    const corpo = opcoes && opcoes.body != null ? String(opcoes.body) : eRequest ? await pedido.clone().text() : '';
    return atender(url, metodo, corpo);
  };

  // Ao abrir, o motor já está conectado no ângulo inicial que o visitante escolheu antes, se houver.
  let inicial = 0;
  try {
    const i = JSON.parse(localStorage.getItem('lumen-desenho') || '{}').inicio;
    if (i >= CFG_PADRAO.min && i <= CFG_PADRAO.max) inicial = i;
  } catch (e) {}
  ligarMotor(inicial);

  // Duração da varredura (s) no ritmo da demonstração, para a estimativa mostrada no painel.
  window.LumenSimulador = {
    duracao(c, pontos) {
      const ida = d => d * cfg.spd * DT; // o motor simulado dá quase sempre um pulso por passo de 10 ms
      return (ida(Math.abs(c.start - graus())) + pontos * (ida(c.step) + c.settle_ms / 1000 + c.n * LEITURA)) / ACELERACAO;
    },
  };
})();
