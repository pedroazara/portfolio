/* LumeN · tutorial de primeiro uso.
   Abre sozinho na primeira vez e pelo botão de ajuda. Cada passo aponta a parte da tela
   em que a pessoa age, mostra um desenho animado do que fazer e marca as tarefas sozinho,
   olhando o estado do próprio painel. O tutorial nunca move o motor nem inicia nada. */
(function () {
  'use strict';

  var CHAVE = 'lumen-tutorial';
  var $ = function (id) { return document.getElementById(id); };
  var f = function (x) { return String(Math.round(x * 10) / 10); };

  // ---------- o estado do painel (variáveis do app.js) ----------
  function E() {
    var e = { detector: false, motor: false, pos: null, tem3d: false, cima: false, varrendo: false, pontos: 0, zoom: false, ini: 0 };
    try { e.detector = !!connected; } catch (x) {}
    try { e.motor = !!(motor && motor.connected); e.pos = e.motor ? +motor.pos : null; } catch (x) {}
    try { e.tem3d = !!v3; e.cima = !!(v3 && v3.aberto()); } catch (x) {}
    try { e.varrendo = !!scanRunning; } catch (x) {}
    try { e.pontos = points.length; } catch (x) {}
    try { e.zoom = !!zoomX; } catch (x) {}
    try { e.ini = inicio() || 0; } catch (x) {}
    return e;
  }
  function grau(x) { return String(Math.round(x * 10) / 10).replace('.', ',') + '°'; }
  function temSimulado() { return !!document.querySelector('#m-port option[value="SIMULADOR"]'); }

  // ---------- os passos ----------
  var PASSOS = [
    { arte: 'A', centro: true,
      titulo: function () { return 'Bem-vindo ao LumeN'; },
      texto: function () { return 'O LumeN gira a amostra e mede a luz que ela reflete. No <b>ângulo de Brewster</b> a reflexão quase some, e dele sai o índice de refração: <b>n = tan θ<sub>B</sub></b>.'; },
      dica: function () { return 'Você aprende fazendo, na própria tela. São 6 passos, uns 2 minutos.'; } },

    { arte: 'B', centro: true, n: 1, auto: 900,
      titulo: function () { return 'Prepare a bancada'; },
      texto: function (e) { return 'Ligue o laser em polarização <b>p</b> e gire a amostra à mão até o <b>' + grau(e.ini) + '</b> da escala. É dessa posição que o motor parte.'; },
      tarefas: function (e) { return [{ id: 'bancada', tipo: 'manual', texto: 'Laser ligado e amostra em ' + grau(e.ini) }]; } },

    { arte: 'C', alvo: '#card-con', n: 2, auto: 1500,
      titulo: function () { return 'Conecte o detector e o motor'; },
      texto: function () { return 'O detector conecta sozinho. Para o motor, escolha a porta do Arduino na lista e clique em <b>Conectar</b>.'; },
      tarefas: function () {
        return [
          { id: 'det', tipo: 'estado', texto: 'Detector encontrado', ok: function (e) { return e.detector; } },
          { id: 'mot', tipo: 'estado', texto: 'Motor conectado', ok: function (e) { return e.motor; } }
        ];
      },
      dica: function (e, c) {
        var d = [];
        if (!e.motor && temSimulado()) d.push('Sem o Arduino aqui? <button class="link" type="button" data-tut="simulado">Usar o motor simulado</button> para praticar.');
        if (!e.detector && Date.now() - c.entrou > 8000) d.push('O detector não apareceu? Confira o cabo USB do PM16.');
        return d.join('<br>');
      } },

    { arte: 'D', alvo: '#card-pos', n: 3, auto: 1700,
      titulo: function () { return 'Leve a amostra a um ângulo'; },
      texto: function (e) {
        return e.tem3d ? 'Role o mouse sobre o desenho para vê-lo de cima. Depois clique num ângulo da escala: a amostra vai até lá.'
          : 'Use os botões de ±1° ou digite um ângulo e clique em <b>Ir para θ</b>.';
      },
      tarefas: function (e) {
        var t = [];
        if (e.tem3d) t.push({ id: 'cima', tipo: 'acao', texto: 'Ver o aparelho de cima', ok: function (e) { return e.cima; } });
        t.push({ id: 'mover', tipo: 'acao', texto: 'Mover a amostra', ok: function (e, c) {
          if (e.pos == null) return false;
          if (c.pos == null) { c.pos = e.pos; return false; }
          return Math.abs(e.pos - c.pos) > 0.5;
        } });
        return t;
      },
      dica: function (e) {
        if (!e.motor) return 'Conecte o motor para praticar este passo.';
        return e.tem3d ? 'A bolinha âmbar marca o ângulo inicial. Os botões de ±1° e ±0,1° fazem o ajuste fino.' : '';
      } },

    { arte: 'E', alvo: '#card-measure', n: 4, auto: 900,
      titulo: function () { return 'Faça uma varredura'; },
      texto: function () { return 'Escolha início, fim e passo e clique em <b>Iniciar varredura</b>. O motor percorre a faixa e o detector mede a potência em cada ângulo.'; },
      tarefas: function () {
        return [{ id: 'varrer', tipo: 'acao', texto: 'Iniciar a varredura', ok: function (e, c) { return e.varrendo || e.pontos > c.pontos + 1; } }];
      },
      dica: function (e) {
        if (!e.detector || !e.motor) return 'Para medir é preciso o detector e o motor conectados.';
        if (e.varrendo) return '';
        return 'Para treinar, use uma faixa curta: <button class="link" type="button" data-tut="faixa">preencher 45° a 65°</button>.';
      } },

    { arte: 'F', alvo: '.col-res', lado: 'esquerda', n: 5,
      titulo: function (e) { return e.varrendo ? 'Medindo…' : 'Leia o resultado'; },
      texto: function (e) {
        if (e.varrendo) return 'Cada ponto medido entra no gráfico. A barra âmbar do índice de refração se completa junto com a varredura.';
        var th = $('theta-result').textContent, n = $('n-result').textContent;
        if (e.pontos >= 4 && th && th !== '—') return 'O ajuste de Fresnel acha o mínimo da curva: é o ângulo de Brewster. Sua medida: <b>θ<sub>B</sub> = ' + th + '</b> e <b>n = ' + n + '</b>.';
        return 'Os pontos medidos entram no gráfico. O ajuste de Fresnel acha o mínimo da curva, que é o ângulo de Brewster, e calcula o índice n.';
      },
      tarefas: function () {
        return [
          { id: 'fim', tipo: 'estado', texto: 'Varredura concluída', ok: function (e) { return !e.varrendo && e.pontos >= 4; },
            extra: function (e) { return e.varrendo ? ($('s-est').textContent || '') : ''; } },
          { id: 'zoom', tipo: 'acao', texto: 'Dar zoom: role o mouse sobre o gráfico', ok: function (e) { return e.zoom; } }
        ];
      },
      dica: function () { return 'Dois cliques no gráfico mostram tudo de novo. <b>Refinar em torno do mínimo</b> repete a medida com passo menor.'; } },

    { arte: 'G', alvo: '#card-data', n: 6,
      titulo: function () { return 'Guarde os dados e encerre'; },
      texto: function (e) { return '<b>CSV</b> salva todos os pontos num arquivo. Antes de desconectar, clique em <b>Voltar ao ' + grau(e.ini) + '</b>: a próxima medida parte do mesmo ponto.'; },
      tarefas: function (e) {
        return e.pontos ? [{ id: 'csv', tipo: 'acao', opcional: true, texto: 'Exportar o CSV', ok: function () { return csvClicado; } }] : [];
      } },

    { arte: 'H', centro: true,
      titulo: function () { return 'Pronto'; },
      texto: function () { return 'Você já sabe medir com o LumeN. Para rever este tutorial, clique no <b>?</b> no canto de cima.'; } }
  ];

  // ---------- desenhos animados (360 × 170) ----------
  function rp(g, n) {
    var t = g * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), r = Math.sqrt(n * n - s * s), x = (n * n * c - r) / (n * n * c + r);
    return x * x;
  }
  var N_AM = 1.515, RP_MAX = rp(75, N_AM), TH_B = Math.atan(N_AM) * 180 / Math.PI;
  // curva de Rp entre 30° e 75°, dentro da caixa (x0, y0 embaixo, largura, altura)
  function curva(x0, yb, w, h) {
    var d = '', g;
    for (g = 30; g <= 75; g++) d += (g === 30 ? 'M' : 'L') + f(x0 + w * (g - 30) / 45) + ' ' + f(yb - h * rp(g, N_AM) / RP_MAX);
    return d;
  }
  function A(nome, cls, ox, oy) {
    return ' class="' + (cls ? cls + ' ' : '') + 'an" style="animation-name:' + nome + (ox != null ? ';transform-origin:' + ox + 'px ' + oy + 'px' : '') + '"';
  }
  function onda(nome, x, y, cls) { return '<circle' + A(nome, 'onda' + (cls ? ' ' + cls : ''), x, y) + ' cx="' + x + '" cy="' + y + '" r="5"/>'; }
  function cursor(nome) { return '<g' + A(nome, 'cur su') + '><path d="M0 0v14.5l3.9-3.4 2.7 6 2.5-1.1-2.7-5.9h5.2z"/></g>'; }
  // escala da amostra, de 0° (embaixo) a 90° (à esquerda), como na vista de cima do painel
  function escala(cx, cy, r) {
    var s = '<path class="l2" d="M' + cx + ' ' + (cy + r) + 'A' + r + ' ' + r + ' 0 0 1 ' + (cx - r) + ' ' + cy + '"/>', a, k, x, y, ri;
    for (a = 0; a <= 90; a += 10) {
      k = a * Math.PI / 180; x = -Math.sin(k); y = Math.cos(k); ri = a % 30 === 0 ? r - 9 : r - 5;
      s += '<line class="l' + (a % 30 === 0 ? '' : ' fino') + '" x1="' + f(cx + r * x) + '" y1="' + f(cy + r * y) + '" x2="' + f(cx + ri * x) + '" y2="' + f(cy + ri * y) + '"/>';
      if (a % 30 === 0) s += '<text class="t3" text-anchor="middle" x="' + f(cx + (r + 11) * x) + '" y="' + f(cy + (r + 11) * y + 3.5) + '">' + a + '</text>';
    }
    return s;
  }
  function svg(d, miolo, ciclo) {
    return '<svg viewBox="0 0 360 170" style="--d:' + d + 's" aria-hidden="true">' +
      (ciclo ? '<g class="an" style="animation-name:tut-ciclo">' + miolo + '</g>' : miolo) + '</svg>';
  }

  var CENAS = {
    // A · a amostra gira, o detector acompanha em 2θ e a luz refletida some no ângulo de Brewster
    A: function () {
      var xb = f(206 + 134 * (TH_B - 30) / 45);
      return svg(5.2,
        '<circle class="disco" cx="110" cy="80" r="40"/>' +
        '<rect class="s" x="96" y="146" width="28" height="18" rx="4"/><text class="t3" x="130" y="158.5">laser</text>' +
        '<line class="feixe" x1="110" y1="146" x2="110" y2="80"/>' +
        '<g' + A('tA-braco', 'vai', 110, 80) + '><line' + A('tA-refl', 'feixe vai') + ' x1="110" y1="80" x2="110" y2="126"/><rect class="s" x="100" y="124" width="20" height="20" rx="4"/></g>' +
        '<g' + A('tA-amostra', 'vai', 110, 80) + '><line class="tr" x1="110" y1="80" x2="110" y2="110"/><rect class="az" x="88" y="77" width="44" height="6" rx="1.5"/></g>' +
        '<text class="t3" x="156" y="83.5">amostra</text>' +
        '<path class="l2" d="M206 30V132H342"/><text class="t3" x="210" y="23">luz refletida</text><text class="t3" x="342" y="146" text-anchor="end">ângulo</text>' +
        '<path class="curva leve" d="' + curva(206, 132, 134, 92) + '"/>' +
        '<line class="tb" x1="' + xb + '" y1="44" x2="' + xb + '" y2="132"/><text class="ta" x="' + xb + '" y="39" text-anchor="middle">θB</text>' +
        '<circle' + A('tA-ponto', 'pt vai') + ' cx="0" cy="0" r="4.6"/>', false);
    },
    // B · laser ligado em polarização p e a amostra girada à mão até o zero
    B: function () {
      var t = '', a, k, x, y, ri;
      for (a = 0; a < 360; a += 15) {
        k = a * Math.PI / 180; x = -Math.sin(k); y = Math.cos(k); ri = a % 45 === 0 ? 37 : 40;
        t += '<line class="l fino" x1="' + f(180 + 45 * x) + '" y1="' + f(66 + 45 * y) + '" x2="' + f(180 + ri * x) + '" y2="' + f(66 + ri * y) + '"/>';
      }
      return svg(8,
        '<circle class="disco" cx="180" cy="66" r="45"/>' + t +
        '<rect class="s" x="166" y="146" width="28" height="18" rx="4"/><circle' + A('tB-led') + ' cx="173.5" cy="155" r="3"/><text class="t3" x="200" y="158.5">laser</text>' +
        '<line' + A('tB-feixe', 'feixe') + ' pathLength="1" stroke-dasharray="1" x1="180" y1="146" x2="180" y2="66"/>' +
        '<g' + A('tB-pol') + '><path class="l" d="M166 134H194M170.5 130.5l-4.5 3.5 4.5 3.5M189.5 130.5l4.5 3.5-4.5 3.5"/><text class="tt" x="200" y="137.5">p</text></g>' +
        '<g' + A('tB-agulha', 'su', 180, 66) + '><line class="ag" x1="180" y1="66" x2="180" y2="103"/><rect class="az" x="158" y="63" width="44" height="6" rx="1.5"/></g>' +
        '<g' + A('tB-giro') + '><path class="l" d="M216.8 106.9A55 55 0 0 1 187.7 120.5M193.1 116.1L187.7 120.5L194.1 123.8"/><text class="t3" x="226" y="118">à mão</text></g>' +
        onda('tB-onda', 180, 111, 'a') +
        '<text' + A('tB-zero', 'tt', 163, 121) + ' x="172" y="125" text-anchor="end">0°</text>', true);
    },
    // C · o detector aparece sozinho; a porta do Arduino e o botão Conectar
    C: function () {
      return svg(7.5,
        '<rect class="cxb" x="64" y="12" width="232" height="146" rx="12"/><text class="tt" x="80" y="34">Conectar</text>' +
        '<rect class="cx" x="78" y="44" width="204" height="26" rx="7"/>' + onda('tC-detOnda', 92, 57) +
        '<circle' + A('tC-det') + ' cx="92" cy="57" r="4"/><text x="104" y="60.5">Detector</text><text' + A('tC-pm', 't3') + ' x="272" y="60.5" text-anchor="end">PM16</text>' +
        '<rect class="cx" x="78" y="76" width="204" height="26" rx="7"/>' + onda('tC-motOnda', 92, 89) +
        '<circle' + A('tC-mot') + ' cx="92" cy="89" r="4"/><text x="104" y="92.5">Motor</text><text' + A('tC-porta', 't3') + ' x="272" y="92.5" text-anchor="end">conectado</text>' +
        '<rect' + A('tC-sel', 'cx') + ' x="78" y="114" width="124" height="30" rx="7"/><text class="t3" x="89" y="132.5">Arduino</text><path class="l fino" d="M185 127l4 4 4-4"/>' +
        '<g' + A('tC-btn', '', 246, 129) + '><rect class="bp" x="210" y="114" width="72" height="30" rx="7"/><text class="tw" x="246" y="132.5" text-anchor="middle">Conectar</text></g>' +
        onda('tC-ondaSel', 150, 129) + onda('tC-ondaBtn', 246, 129) + cursor('tC-cur'), true);
    },
    // D · rolar o mouse mostra de cima; um clique na escala leva a amostra ao ângulo
    D: function () {
      return svg(8,
        '<rect class="s" x="22" y="42" width="28" height="44" rx="14"/><rect' + A('tD-roda', 'az') + ' x="34" y="50" width="4" height="9" rx="2"/><text class="t3" x="36" y="102" text-anchor="middle">role</text>' +
        '<g' + A('tD-disco', 'su', 196, 80) + '><circle class="disco" cx="196" cy="80" r="52"/>' +
        '<g' + A('tD-escala') + '>' + escala(196, 80, 52) + '</g>' +
        '<g' + A('tD-agulha', 'su', 196, 80) + '><line class="ag" x1="196" y1="80" x2="196" y2="120"/><rect class="az" x="176" y="77" width="40" height="6" rx="1.5"/></g>' +
        '<circle class="am" cx="196" cy="132" r="4.6"/></g>' +
        '<text class="tl" x="272" y="62">AMOSTRA · θ</text><text' + A('tD-v0', 'tg') + ' x="272" y="84">0,0°</text><text' + A('tD-v1', 'tg') + ' x="272" y="84">40,0°</text>' +
        onda('tD-onda', 162.7, 124.4) + cursor('tD-cur'), true);
    },
    // E · início, fim e passo; Iniciar varredura; o motor percorre a faixa
    E: function () {
      return svg(8.5,
        '<rect class="cxb" x="14" y="10" width="196" height="150" rx="12"/>' +
        '<text class="tl" x="28" y="30">Início</text><rect' + A('tE-c1', 'cx') + ' x="26" y="34" width="80" height="24" rx="6"/><text' + A('tE-v1') + ' x="36" y="50">45°</text>' +
        '<text class="tl" x="120" y="30">Fim</text><rect' + A('tE-c2', 'cx') + ' x="118" y="34" width="80" height="24" rx="6"/><text' + A('tE-v2') + ' x="128" y="50">65°</text>' +
        '<text class="tl" x="28" y="74">Passo</text><rect' + A('tE-c3', 'cx') + ' x="26" y="78" width="80" height="24" rx="6"/><text' + A('tE-v3') + ' x="36" y="94">1°</text>' +
        '<g' + A('tE-btn', '', 112, 123) + '><rect class="bp" x="26" y="110" width="172" height="26" rx="7"/><path d="M66 118.5v9l7-4.5z" fill="#fff"/><text class="tw" x="80" y="126.5">Iniciar varredura</text></g>' +
        '<rect class="linha" x="26" y="144" width="172" height="5" rx="2.5"/><rect' + A('tE-barra', 'tampa', 26, 146) + ' x="26" y="144" width="172" height="5" rx="2.5"/>' +
        escala(290, 72, 46) +
        '<g' + A('tE-agulha', '', 290, 72) + '><line class="ag" x1="290" y1="72" x2="290" y2="108"/><rect class="az" x="272" y="69" width="36" height="6" rx="1.5"/></g>' +
        '<circle class="am" cx="290" cy="118" r="4.4"/>' +
        onda('tE-onda', 112, 124) + cursor('tE-cur'), true);
    },
    // F · os pontos entram no gráfico, o ajuste acha o mínimo e saem θB e n
    F: function () {
      var p = '', i, g, x, y, xb = f(44 + 182 * (TH_B - 30) / 45);
      for (i = 0; i < 13; i++) {
        g = 30 + 3.75 * i; x = f(44 + 182 * (g - 30) / 45); y = f(136 - 100 * rp(g, N_AM) / RP_MAX);
        p += '<circle' + A('tF-p' + i, 'pt', x, y) + ' cx="' + x + '" cy="' + y + '" r="3.6"/>';
      }
      return svg(9.5,
        '<path class="l2" d="M44 22V136H232"/>' +
        '<path' + A('tF-curva', 'curva') + ' pathLength="1" stroke-dasharray="1" d="' + curva(44, 136, 182, 100) + '"/>' + p +
        '<line' + A('tF-marca', 'tb', xb, 30) + ' x1="' + xb + '" y1="30" x2="' + xb + '" y2="136"/>' +
        '<text' + A('tF-tag', 'ta') + ' x="' + xb + '" y="25" text-anchor="middle">θB</text>' +
        '<text class="t3" x="232" y="150" text-anchor="end">ângulo</text>' +
        '<g' + A('tF-k1') + '><rect class="cx" x="250" y="30" width="96" height="46" rx="8"/><text class="tl" x="260" y="46">Ângulo de Brewster</text><text class="tg" x="260" y="67">56,6°</text></g>' +
        '<g' + A('tF-k2') + '><rect class="cx" x="250" y="88" width="96" height="46" rx="8"/><rect class="tampa" x="258" y="88" width="80" height="3" rx="1.5"/><text class="tl" x="260" y="104">Índice de refração</text><text class="tg" x="260" y="125">1,515</text></g>', true);
    },
    // G · exportar o CSV e voltar a amostra ao ângulo inicial
    G: function () {
      var linhas = '', i;
      for (i = 0; i < 5; i++) linhas += '<rect class="linha" x="26" y="' + (56 + 18 * i) + '" width="' + (i % 2 ? 118 : 142) + '" height="8" rx="4"/>';
      return svg(9,
        '<rect class="cxb" x="14" y="14" width="166" height="142" rx="12"/><text class="tt" x="26" y="36">Pontos medidos</text>' + linhas +
        '<g' + A('tG-btn1', '', 153, 32) + '><rect class="bp" x="134" y="22" width="38" height="20" rx="6"/><text class="tw" x="153" y="35.5" text-anchor="middle">CSV</text></g>' +
        '<g' + A('tG-arq', 'su', 205, 109) + '><path class="s" d="M193 92h16l9 9v25h-25z"/><path class="l" d="M209 92v9h9"/><text class="tl" x="205.5" y="120" text-anchor="middle">csv</text></g>' +
        escala(290, 62, 42) +
        '<g' + A('tG-agulha', 'su', 290, 62) + '><line class="ag" x1="290" y1="62" x2="290" y2="95"/><rect class="az" x="273" y="59" width="34" height="6" rx="1.5"/></g>' +
        onda('tG-zero', 290, 104, 'a') + '<circle class="am" cx="290" cy="104" r="4.4"/>' +
        '<rect class="cx" x="244" y="134" width="92" height="24" rx="7"/><text x="290" y="149.5" text-anchor="middle">Voltar ao 0°</text>' +
        onda('tG-onda1', 153, 32) + onda('tG-onda2', 290, 146) + cursor('tG-cur'), true);
    },
    // H · concluído; o tutorial fica no botão de ajuda
    H: function () {
      var r = '', a, k;
      for (a = 0; a < 360; a += 45) { k = (a + 22) * Math.PI / 180; r += '<line class="raio" x1="' + f(180 + 44 * Math.cos(k)) + '" y1="' + f(84 + 44 * Math.sin(k)) + '" x2="' + f(180 + 52 * Math.cos(k)) + '" y2="' + f(84 + 52 * Math.sin(k)) + '"/>'; }
      return svg(6.5,
        '<g' + A('tH-raios', '', 180, 84) + '>' + r + '</g>' +
        '<circle' + A('tH-circ', 'traco') + ' pathLength="1" cx="180" cy="84" r="33" transform="rotate(-90 180 84)"/>' +
        '<path' + A('tH-visto', 'traco') + ' pathLength="1" d="M165 85l10.5 10.5L196 73"/>' +
        onda('tH-ondaAj', 322, 30) +
        '<g' + A('tH-ajuda', '', 322, 30) + '><circle class="cx" cx="322" cy="30" r="13"/><text class="tt" x="322" y="34" text-anchor="middle">?</text></g>', true);
    }
  };

  // quadros-chave que dependem da curva de Fresnel: o ponto que percorre a curva, o brilho
  // do feixe refletido e a entrada de cada ponto medido
  function gerarCss() {
    var i, p, r, kA = '', kR = '', css = '', a0;
    for (i = 0; i <= 15; i++) {
      p = i / 15; r = rp(30 + 45 * p, N_AM) / RP_MAX;
      kA += f(p * 100) + '%{transform:translate(' + f(206 + 134 * p) + 'px,' + f(132 - 92 * r) + 'px)}';
      kR += f(p * 100) + '%{opacity:' + (0.08 + 0.92 * Math.sqrt(r)).toFixed(2) + '}';
    }
    css += '@keyframes tA-ponto{' + kA + '}@keyframes tA-refl{' + kR + '}';
    for (i = 0; i < 13; i++) {
      a0 = 4 + 4 * i;
      css += '@keyframes tF-p' + i + '{0%,' + a0 + '%{opacity:0;transform:scale(.2)}' + (a0 + 2) + '%{opacity:1;transform:scale(1.5)}' + (a0 + 4) + '%,100%{opacity:1;transform:scale(1)}}';
    }
    return css;
  }

  // ---------- montagem ----------
  var raiz, veu, foco, card, elArte, elN, elTit, elTxt, elTar, elDica, elPontos, bVoltar, bProx;
  var aberto = false, atual = 0, feitas = [], ctx = {}, relogio = 0, espera = 0, ultimaPos = '', csvClicado = false;

  function montar() {
    if (raiz) return;
    raiz = document.createElement('div');
    raiz.id = 'tut'; raiz.className = 'tut'; raiz.hidden = true;
    raiz.innerHTML = '<div class="tut-veu"></div><div class="tut-foco"></div>' +
      '<section class="tut-card" role="dialog" aria-label="Tutorial do LumeN">' +
      '<button class="tut-sair" type="button" title="Sair do tutorial" aria-label="Sair do tutorial"><svg class="ic"><use href="#i-x"/></svg></button>' +
      '<div class="tut-conteudo"><div class="tut-arte"></div><div class="tut-corpo">' +
      '<div class="tut-n"></div><h2></h2><p class="tut-texto" aria-live="polite"></p><ul class="tut-tarefas"></ul><p class="tut-dica"></p>' +
      '<div class="tut-pe"><div class="tut-pontos"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '<button class="btn tut-voltar" type="button"></button><button class="btn tut-prox" type="button"></button></div>' +
      '</div></div></section>';
    document.body.appendChild(raiz);
    var q = function (s) { return raiz.querySelector(s); };
    veu = q('.tut-veu'); foco = q('.tut-foco'); card = q('.tut-card'); elArte = q('.tut-arte'); elN = q('.tut-n');
    elTit = q('h2'); elTxt = q('.tut-texto'); elTar = q('.tut-tarefas'); elDica = q('.tut-dica'); elPontos = q('.tut-pontos');
    bVoltar = q('.tut-voltar'); bProx = q('.tut-prox');
    var st = document.createElement('style'); st.textContent = gerarCss(); document.head.appendChild(st);

    bProx.onclick = function () { visto(); if (atual >= PASSOS.length - 1) fechar(); else mostrar(atual + 1); };
    bVoltar.onclick = function () { if (atual === 0) fechar(); else mostrar(atual - 1); };
    q('.tut-sair').onclick = fechar;
    card.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-tut]'), m = ev.target.closest('button.tut-t');
      if (a) acao(a.dataset.tut);
      if (m) { feitas[atual][m.dataset.id] = !feitas[atual][m.dataset.id]; pintar(E()); }
    });
    window.addEventListener('resize', function () { if (aberto) posicionar(true); });
    document.addEventListener('scroll', function () { if (aberto) posicionar(false); }, true);
    var csv = $('csv'); if (csv) csv.addEventListener('click', function () { csvClicado = true; });
  }

  // atalhos que o tutorial oferece: só preenchem campos, quem clica em Conectar ou Iniciar é a pessoa
  function acao(qual) {
    if (qual === 'simulado') {
      var s = $('m-port');
      if (s && !s.disabled && temSimulado()) { s.value = 'SIMULADOR'; s.dispatchEvent(new Event('change', { bubbles: true })); }
    } else if (qual === 'faixa') {
      [['s-start', 45], ['s-end', 65], ['s-step', 1]].forEach(function (c) {
        var el = $(c[0]);
        if (el && !el.disabled) { el.value = c[1]; el.dispatchEvent(new Event('input', { bubbles: true })); }
      });
    }
  }

  function por(el, html) { if (el.__h !== html) { el.__h = html; el.innerHTML = html; } }

  function feita(t, e) {
    var m = feitas[atual];
    if (t.tipo === 'estado') return !!t.ok(e, ctx);
    if (!m[t.id] && t.ok && t.ok(e, ctx)) m[t.id] = true;
    return !!m[t.id];
  }

  // atualiza o cartão conforme o estado do painel: textos, tarefas e botões
  function pintar(e) {
    var p = PASSOS[atual], lista = p.tarefas ? p.tarefas(e) : [], chave = '', pend = false, vez = false, i, t, li, ok;
    por(elTit, p.titulo(e, ctx));
    por(elTxt, p.texto(e, ctx));
    por(elDica, p.dica ? p.dica(e, ctx) : '');
    for (i = 0; i < lista.length; i++) chave += lista[i].id + ':' + lista[i].tipo + '|';
    if (elTar.__k !== chave) {
      elTar.__k = chave;
      elTar.innerHTML = lista.map(function (t) {
        var miolo = '<i><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg></i><span></span><small></small>';
        return '<li>' + (t.tipo === 'manual' ? '<button class="tut-t" type="button" data-id="' + t.id + '">' + miolo + '</button>' : '<div class="tut-t" data-id="' + t.id + '">' + miolo + '</div>') + '</li>';
      }).join('');
    }
    for (i = 0; i < lista.length; i++) {
      t = lista[i]; li = elTar.children[i].firstChild; ok = feita(t, e);
      if (ctx.antes[t.id] === undefined) ctx.antes[t.id] = ok;
      if (ok && !ctx.antes[t.id]) ctx.mudou = true;
      if (!ok && !t.opcional) pend = true;
      li.classList.toggle('feita', ok);
      li.classList.toggle('vez', !ok && !vez);
      if (!ok) vez = true;
      por(li.children[1], t.texto);
      por(li.children[2], t.extra ? t.extra(e) : '');
    }
    bProx.textContent = atual === PASSOS.length - 1 ? 'Concluir' : atual === 0 ? 'Começar' : pend ? 'Pular' : 'Próximo';
    bProx.classList.toggle('btn-primary', !pend);
    // tudo feito agora há pouco: segue sozinho para o passo seguinte
    if (p.auto && !pend && ctx.mudou && !ctx.foi) {
      ctx.foi = true;
      bProx.style.setProperty('--t', p.auto + 'ms'); bProx.classList.add('tut-indo');
      espera = setTimeout(function () { if (aberto && PASSOS[atual] === p) mostrar(atual + 1); }, p.auto);
    }
  }

  function mostrar(i, primeira) {
    clearTimeout(espera); espera = 0;
    atual = Math.max(0, Math.min(PASSOS.length - 1, i));
    var p = PASSOS[atual], e = E();
    ctx = { pos: e.pos, pontos: e.pontos, entrou: Date.now(), antes: {}, mudou: false, foi: false };
    if (!feitas[atual]) feitas[atual] = {};
    var trocar = function () {
      bProx.classList.remove('tut-indo');
      raiz.classList.toggle('centro', !!p.centro);
      elArte.innerHTML = CENAS[p.arte]();
      elN.textContent = p.n ? 'Passo ' + p.n + ' de 6' : '';
      bVoltar.textContent = atual === 0 ? 'Agora não' : 'Voltar';
      [].forEach.call(elPontos.children, function (d, k) {
        d.className = p.n === k + 1 ? 'on' : (p.n ? k + 1 < p.n : atual > 0) ? 'ja' : '';
      });
      pintar(e);
      if (!p.centro) { var el = document.querySelector(p.alvo); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      posicionar(true);
      card.classList.remove('troca');
    };
    if (primeira) trocar(); else { card.classList.add('troca'); setTimeout(trocar, 160); }
  }

  // ---------- recorte sobre a parte da vez e lugar do cartão ----------
  function topoUtil() {
    var b = document.querySelector('.appbar');
    return b ? Math.max(0, b.getBoundingClientRect().bottom) : 0;
  }
  function retangulo(p) {
    if (p.centro) return null;
    var el = document.querySelector(p.alvo);
    if (!el) return null;
    var r = el.getBoundingClientRect(), m = 6, topo = topoUtil();
    var x1 = Math.max(4, r.left - m), y1 = Math.max(topo + 4, r.top - m), x2 = Math.min(innerWidth - 4, r.right + m), y2 = Math.min(innerHeight - 4, r.bottom + m);
    if (x2 - x1 < 24 || y2 - y1 < 24) return null;
    return { x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) };
  }
  // contorno do recorte, com os cantos arredondados (sempre o mesmo número de pontos, para a transição)
  function furo(x1, y1, x2, y2) {
    var r = Math.min(14, (x2 - x1) / 2, (y2 - y1) / 2), pts = [], i, a;
    [[x1 + r, y1 + r, 180], [x2 - r, y1 + r, 270], [x2 - r, y2 - r, 0], [x1 + r, y2 - r, 90]].forEach(function (c) {
      for (i = 0; i <= 4; i++) { a = (c[2] + 22.5 * i) * Math.PI / 180; pts.push(f(c[0] + r * Math.cos(a)) + 'px ' + f(c[1] + r * Math.sin(a)) + 'px'); }
    });
    pts.push(pts[0]);
    return pts;
  }
  function posicionar(forcar) {
    var p = PASSOS[atual], r = retangulo(p), W = innerWidth, H = innerHeight, topo = topoUtil(), g = 16;
    raiz.classList.toggle('centro', !r);
    var cw = card.offsetWidth, ch = card.offsetHeight;
    var chave = (r ? [r.x, r.y, r.w, r.h].join(',') : 'c') + '|' + W + 'x' + H + '|' + cw + 'x' + ch;
    if (!forcar && chave === ultimaPos) return;
    ultimaPos = chave;
    var x1, y1, x2, y2, x, y, cabe = false;
    if (r) { x1 = r.x; y1 = r.y; x2 = r.x + r.w; y2 = r.y + r.h; } else { x1 = W / 2 - 1; x2 = x1 + 2; y1 = H / 2 - 1; y2 = y1 + 2; }
    foco.style.left = x1 + 'px'; foco.style.top = y1 + 'px'; foco.style.width = (x2 - x1) + 'px'; foco.style.height = (y2 - y1) + 'px';
    veu.style.clipPath = 'polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ' + furo(x1, y1, x2, y2).join(', ') + ')';
    if (!r) { x = (W - cw) / 2; y = Math.max(topo + 12, (H - ch) / 2); }
    else {
      (p.lado === 'esquerda' ? ['e', 'd'] : ['d', 'e']).forEach(function (l) {
        if (cabe) return;
        if (l === 'd' && x2 + g + cw <= W - 10) { x = x2 + g; cabe = true; }
        if (l === 'e' && x1 - g - cw >= 10) { x = x1 - g - cw; cabe = true; }
      });
      if (cabe) y = Math.max(topo + 10, Math.min(y1, H - ch - 10));
      else {
        x = Math.max(10, Math.min(x1, W - cw - 10));
        if (y2 + g + ch <= H - 10) y = y2 + g;
        else if (y1 - g - ch >= topo + 10) y = y1 - g - ch;
        else { x = W - cw - 14; y = H - ch - 14; } // não cabe ao lado: fica no canto, sobre parte do alvo
      }
    }
    card.style.transform = 'translate(' + Math.round(Math.max(10, x)) + 'px,' + Math.round(Math.max(topo + 8, y)) + 'px)';
  }

  // ---------- abrir e fechar ----------
  function visto() { try { localStorage.setItem(CHAVE, '1'); } catch (e) {} }
  function abrir() {
    montar();
    [].forEach.call(document.querySelectorAll('dialog[open]'), function (d) { d.close(); });
    feitas = []; csvClicado = false; ultimaPos = '';
    aberto = true;
    raiz.hidden = false; raiz.classList.add('inicio');
    document.body.classList.add('tut-on');
    mostrar(0, true);
    void raiz.offsetWidth; // aplica a posição inicial antes de ligar as transições
    raiz.classList.add('on');
    setTimeout(function () { raiz.classList.remove('inicio'); }, 60);
    clearInterval(relogio);
    relogio = setInterval(function () { if (aberto) { pintar(E()); posicionar(false); } }, 200);
  }
  function fechar() {
    if (!aberto) return;
    visto();
    aberto = false;
    clearInterval(relogio); clearTimeout(espera);
    raiz.classList.remove('on');
    document.body.classList.remove('tut-on');
    setTimeout(function () { if (!aberto) { raiz.hidden = true; elArte.innerHTML = ''; } }, 260);
  }

  window.Tutorial = { abrir: abrir, fechar: fechar };

  var botao = $('tut-abrir');
  if (botao) botao.onclick = function () { var d = $('dlg-help'); if (d && d.open) d.close(); abrir(); };

  // primeira vez neste computador: o tutorial abre sozinho
  var primeira = false;
  try { primeira = !localStorage.getItem(CHAVE); } catch (e) {}
  if (primeira) setTimeout(function () { if (!aberto && !document.querySelector('dialog[open]')) abrir(); }, 900);
})();
