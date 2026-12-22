/* LumeN · vista 3D do aparelho.
   Desenha o modelo real (modelo.bin, tirado do CAD) com WebGL2, sem bibliotecas: peças em tons
   de cinza com contorno, sombra leve e o feixe do laser como uma linha fina em âmbar.
   Rolar o mouse sobre o quadro inclina a câmera até a vista de cima, onde aparece a escala
   graduada da AMOSTRA (θ): o ponteiro segue a normal da amostra e um clique numa marca pede
   aquele ângulo. O braço do detector acompanha em 2θ.
   Onde fica o 0° e para que lado os ângulos crescem vêm da página (orientar): em 0°, a amostra
   e o braço apontam para o laser.
   Grupos do modelo: 0 fixo · 1 amostra (θ) · 2 braço do detector (2θ) · 3 polia do motor · 4 laser. */
(function () {
  'use strict';

  var HB = 136.5;          // altura do feixe (mm)
  var CHAO = -12;          // plano da mesa (mm)
  var MOTOR_X = 83.5;      // eixo do motor (mm)
  var POSE_T = 56, POSE_2T = 112; // ângulos em que o CAD foi salvo
  var R_DET = 56;          // distância do eixo ao sensor (mm)
  var R_ESC = 230;         // raio da escala graduada da amostra (mm): um arco largo, por fora do aparelho
  var FOV = 27 * Math.PI / 180;
  var CENTRO = [0, 70, 0];
  var ALVO = [-2, 66, -4]; // para onde a câmera olha, em perspectiva
  // Vista de cima, com o motor para cima no quadro. O que o aparelho ocupa a partir do eixo (mm):
  var AP_ESQ = 118, AP_DIR = 118, AP_CIMA = 152, AP_BAIXO = 82;

  // ---------- matrizes 4×4 (coluna-maior) ----------
  function ident() { var o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; }
  function mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  function persp(fovy, asp, n, f) {
    var t = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
    o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o;
  }
  function ortho(l, r, b, t, n, f) {
    var o = new Float32Array(16);
    o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
    o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1; return o;
  }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function look(eye, tgt, up) {
    var z = norm(sub(eye, tgt)), x = norm(cross(up, z)), y = cross(z, x), o = new Float32Array(16);
    o[0] = x[0]; o[4] = x[1]; o[8] = x[2]; o[12] = -dot(x, eye);
    o[1] = y[0]; o[5] = y[1]; o[9] = y[2]; o[13] = -dot(y, eye);
    o[2] = z[0]; o[6] = z[1]; o[10] = z[2]; o[14] = -dot(z, eye); o[15] = 1; return o;
  }
  // giro em torno do eixo vertical que passa por (px, pz); ângulo em graus
  function rotY(graus, px, pz) {
    var a = graus * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), o = ident();
    o[0] = c; o[8] = s; o[2] = -s; o[10] = c;
    o[12] = px - (c * px + s * pz); o[14] = pz - (-s * px + c * pz); return o;
  }
  // cilindro unitário (raio 1, de z = 0 a z = 1) levado de A a B com raio r
  function tubo(A, B, r) {
    var z = sub(B, A), zn = norm(z), ref = Math.abs(zn[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    var x = norm(cross(ref, zn)), y = cross(zn, x), o = ident();
    o[0] = x[0] * r; o[1] = x[1] * r; o[2] = x[2] * r;
    o[4] = y[0] * r; o[5] = y[1] * r; o[6] = y[2] * r;
    o[8] = z[0]; o[9] = z[1]; o[10] = z[2];
    o[12] = A[0]; o[13] = A[1]; o[14] = A[2]; return o;
  }

  // ---------- shaders ----------
  var SOMBRA = [
    'float sombra(vec4 lp, float ndl){',
    '  vec3 p = lp.xyz / lp.w * 0.5 + 0.5;',
    '  if (p.z > 1.0 || p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 1.0;',
    '  float bias = 0.0010 + 0.0030 * (1.0 - ndl);',
    '  vec2 tx = 1.0 / vec2(textureSize(uSh, 0));',
    '  float s = 0.0;',
    '  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)',
    '    s += texture(uSh, vec3(p.xy + vec2(float(i), float(j)) * tx * 1.3, p.z - bias));',
    '  return s / 9.0;',
    '}'
  ].join('\n');

  // A cena é desenhada com duas saídas: a cor e, à parte, a normal de cada ponto
  // (alfa 1 = peça do aparelho, 0 = chão, 0,5 = feixe). Delas saem os contornos.
  var VS_MODELO = '#version 300 es\n' +
    'layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aCor;\n' +
    'uniform mat4 uVP, uM, uLVP; out vec3 vN, vW, vC; out vec4 vL;\n' +
    'void main(){ vec4 w = uM * vec4(aPos / 80.0, 1.0); vW = w.xyz; vN = mat3(uM) * aNor; vC = aCor; vL = uLVP * w; gl_Position = uVP * w; }';
  var FS_MODELO = '#version 300 es\nprecision highp float; precision highp sampler2DShadow;\n' +
    'in vec3 vN, vW, vC; in vec4 vL; layout(location=0) out vec4 o; layout(location=1) out vec4 oN;\n' +
    'uniform sampler2DShadow uSh; uniform vec3 uOlho, uLuz, uTinta; uniform vec2 uTom;\n' + SOMBRA + '\n' +
    'void main(){\n' +
    '  vec3 N = normalize(vN), V = normalize(uOlho - vW);\n' +
    '  if (dot(N, V) < 0.0) N = -N;\n' +
    // tons de cinza: da cor original da peça só se usa a claridade
    '  float lum = dot(vC, vec3(0.30, 0.59, 0.11));\n' +
    '  vec3 base = uTinta * mix(uTom.x, uTom.y, smoothstep(0.05, 0.85, lum));\n' +
    '  float ndl = max(dot(N, uLuz), 0.0);\n' +
    '  float sh = sombra(vL, ndl);\n' +
    '  float luz = 0.76 + 0.08 * N.y + 0.22 * ndl * mix(0.55, 1.0, sh);\n' +
    '  o = vec4(base * luz, 1.0);\n' +
    '  oN = vec4(N * 0.5 + 0.5, 1.0);\n' +
    '}';
  var VS_PROF = '#version 300 es\nlayout(location=0) in vec3 aPos; uniform mat4 uVP, uM; void main(){ gl_Position = uVP * uM * vec4(aPos / 80.0, 1.0); }';
  var FS_PROF = '#version 300 es\nprecision highp float; void main(){}';

  var VS_CHAO = '#version 300 es\nlayout(location=0) in vec2 aP; uniform mat4 uVP, uLVP; uniform float uY; out vec3 vW; out vec4 vL;\n' +
    'void main(){ vec4 w = vec4(aP.x, uY, aP.y, 1.0); vW = w.xyz; vL = uLVP * w; gl_Position = uVP * w; }';
  var FS_CHAO = '#version 300 es\nprecision highp float; precision highp sampler2DShadow;\n' +
    'in vec3 vW; in vec4 vL; layout(location=0) out vec4 o; layout(location=1) out vec4 oN;\n' +
    'uniform sampler2DShadow uSh; uniform vec3 uLuz, uFundo;\n' + SOMBRA + '\n' +
    'void main(){\n' +
    '  float sh = sombra(vL, uLuz.y);\n' +
    '  float f = smoothstep(150.0, 330.0, length(vW.xz));\n' +
    '  o = vec4(uFundo * mix(mix(0.89, 1.0, sh), 1.0, f), 1.0);\n' +
    '  oN = vec4(0.5, 1.0, 0.5, 0.0);\n' +
    '}';
  // feixe: um tubo fino e opaco; "uSome" faz a ponta sumir no fundo
  var VS_FEIXE = '#version 300 es\nlayout(location=0) in vec3 aP; uniform mat4 uVP, uM; out float vT; void main(){ vT = aP.z; gl_Position = uVP * uM * vec4(aP, 1.0); }';
  var FS_FEIXE = '#version 300 es\nprecision highp float; in float vT; layout(location=0) out vec4 o; layout(location=1) out vec4 oN;\n' +
    'uniform vec3 uCor, uFundo; uniform float uK, uSome;\n' +
    'void main(){ o = vec4(mix(uFundo, uCor, uK * mix(1.0, 1.0 - vT, uSome)), 1.0); oN = vec4(0.0, 0.0, 0.0, 0.5); }';
  // traços por cima da imagem pronta (escala, ponteiro)
  var FS_LINHA = '#version 300 es\nprecision highp float; out vec4 o; uniform vec4 uCor; void main(){ o = vec4(uCor.rgb * uCor.a, uCor.a); }';
  // imagem final: reduz o quadro maior (suaviza) e risca os contornos onde a
  // profundidade ou a normal mudam de repente
  var VS_TELA = '#version 300 es\nlayout(location=0) in vec2 aP; out vec2 vU; void main(){ vU = aP * 0.5 + 0.5; gl_Position = vec4(aP, 0.0, 1.0); }';
  var FS_TELA = '#version 300 es\nprecision highp float;\n' +
    'in vec2 vU; out vec4 o;\n' +
    'uniform sampler2D uCor, uNor, uProf; uniform vec2 uPx, uSub; uniform float uEsp, uForca, uN, uF; uniform vec3 uLinha;\n' +
    'const vec2 D[4] = vec2[4](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0));\n' +
    'const vec2 S[4] = vec2[4](vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0), vec2(1.0, 1.0));\n' +
    'float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uN * uF / (uF + uN - z * (uF - uN)); }\n' +
    'float borda(vec2 uv){\n' +
    '  vec4 n0 = texture(uNor, uv); float d0 = lin(texture(uProf, uv).r), m0 = step(0.75, n0.a), e = 0.0;\n' +
    '  for (int i = 0; i < 4; i++) {\n' +
    '    vec2 u1 = uv + D[i] * uPx * uEsp;\n' +
    '    vec4 n1 = texture(uNor, u1); float m1 = step(0.75, n1.a);\n' +
    '    if (m0 != m1) { if ((m0 > 0.5 ? n1.a : n0.a) < 0.25) e = 1.0; }\n' + // peça contra o chão: silhueta
    '    else if (m0 > 0.5) {\n' +
    '      float d1 = lin(texture(uProf, u1).r);\n' +
    '      float dd = abs(d1 - d0) / min(d0, d1);\n' +
    '      float nn = dot(n0.xyz * 2.0 - 1.0, n1.xyz * 2.0 - 1.0);\n' +
    '      e = max(e, max(smoothstep(0.008, 0.014, dd), 1.0 - smoothstep(0.55, 0.82, nn)));\n' +
    '    }\n' +
    '  }\n' +
    '  return e;\n' +
    '}\n' +
    'void main(){\n' +
    '  vec3 acc = vec3(0.0);\n' +
    '  for (int i = 0; i < 4; i++) { vec2 uv = vU + S[i] * uSub; acc += mix(texture(uCor, uv).rgb, uLinha, borda(uv) * uForca); }\n' +
    '  o = vec4(acc * 0.25, 1.0);\n' +
    '}';
  function programa(gl, vs, fs) {
    function comp(tipo, src) {
      var s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, comp(gl.VERTEX_SHADER, vs)); gl.attachShader(p, comp(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var nome = gl.getActiveUniform(p, i).name; u[nome] = gl.getUniformLocation(p, nome); }
    return { p: p, u: u };
  }

  function lerModelo(buf) {
    var dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x44334d4c) throw new Error('modelo.bin inválido');
    var n = dv.getUint32(8, true), o = 12, partes = [];
    for (var i = 0; i < n; i++) {
      var grupo = dv.getUint32(o, true), transp = dv.getUint32(o + 4, true), nv = dv.getUint32(o + 8, true), ni = dv.getUint32(o + 12, true); o += 16;
      var verts = new Uint8Array(buf, o, nv * 12); o += nv * 12;
      var idx = new Uint16Array(buf.slice(o, o + ni * 2)); o += ni * 2 + (ni % 2) * 2;
      partes.push({ grupo: grupo, transp: !!transp, verts: verts, idx: idx });
    }
    return partes;
  }

  function criar(palco, opcoes) {
    opcoes = opcoes || {};
    var canvas = document.createElement('canvas');
    canvas.className = 'v3-canvas';
    canvas.setAttribute('aria-label', 'O aparelho na posição atual');
    var gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    var pModelo, pProf, pChao, pFeixe, pLinha, pTela;
    try {
      pModelo = programa(gl, VS_MODELO, FS_MODELO); pProf = programa(gl, VS_PROF, FS_PROF); pChao = programa(gl, VS_CHAO, FS_CHAO);
      pFeixe = programa(gl, VS_FEIXE, FS_FEIXE); pLinha = programa(gl, VS_FEIXE, FS_LINHA); pTela = programa(gl, VS_TELA, FS_TELA);
    } catch (err) { if (window.console) console.warn('LumeN 3D:', err); return null; }

    function vaoDe(dados, tam) {
      var v = gl.createVertexArray(); gl.bindVertexArray(v);
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dados), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, tam, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null); return v;
    }
    var E = 1400, vChao = vaoDe([-E, -E, E, -E, -E, E, E, E], 2), vQuad = vaoDe([-1, -1, 1, -1, -1, 1, 1, 1], 2);
    var cil = [], SEG = 12;
    for (var i = 0; i <= SEG; i++) { var a = i / SEG * 2 * Math.PI; cil.push(Math.cos(a), Math.sin(a), 0, Math.cos(a), Math.sin(a), 1); }
    var vCil = vaoDe(cil, 3), nCil = (SEG + 1) * 2;
    // traços refeitos a cada quadro (arco, ponteiro, marcas)
    var vDin = gl.createVertexArray(), bDin = gl.createBuffer();
    gl.bindVertexArray(vDin); gl.bindBuffer(gl.ARRAY_BUFFER, bDin); gl.bufferData(gl.ARRAY_BUFFER, 8192, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    // escala graduada (refeita quando os limites mudam)
    var vEsc = gl.createVertexArray(), bEsc = gl.createBuffer(), nEsc = 0, marcas = [];
    gl.bindVertexArray(vEsc); gl.bindBuffer(gl.ARRAY_BUFFER, bEsc);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

    // mapa de sombras (unidade de textura 0)
    var TS = 2048, texS = gl.createTexture(), fbS = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texS);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, TS, TS, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbS);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texS, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);

    // quadro maior com cor, normais e profundidade (unidades 1, 2 e 3): dele saem os contornos
    var fb = gl.createFramebuffer(), tCor = gl.createTexture(), tNor = gl.createTexture(), tProf = gl.createTexture(), fbW = 0, fbH = 0;
    function prepTex(unidade, tx, filtro) {
      gl.activeTexture(gl.TEXTURE0 + unidade); gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtro); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtro);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    prepTex(1, tCor, gl.LINEAR); prepTex(2, tNor, gl.NEAREST); prepTex(3, tProf, gl.NEAREST);
    function alocar(w, h) {
      if (w === fbW && h === fbH) return;
      fbW = w; fbH = h;
      gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.activeTexture(gl.TEXTURE3); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.activeTexture(gl.TEXTURE0);
    }
    alocar(4, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tCor, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, tNor, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tProf, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    var inteiro = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!inteiro) return null;
    gl.useProgram(pTela.p); gl.uniform1i(pTela.u.uCor, 1); gl.uniform1i(pTela.u.uNor, 2); gl.uniform1i(pTela.u.uProf, 3);

    // só agora a página ganha os elementos da vista
    palco.insertBefore(canvas, palco.firstChild);
    function el(tag, cls, html) { var x = document.createElement(tag); x.className = cls; if (html) x.innerHTML = html; palco.appendChild(x); return x; }
    var escala = el('div', 'v3-escala');
    var dica = el('p', 'v3-dica');
    var tip = el('div', 'v3-tip'); tip.hidden = true;
    var alternar = el('button', 'v3-alternar', '<svg viewBox="0 0 16 16"><path d="M2 11.5a6 6 0 0 1 12 0z"/><path d="M8 5.5v2M4.2 7.3l1.3 1.4M11.8 7.3l-1.3 1.4"/></svg>');
    alternar.type = 'button';
    // bolinha que marca o ângulo inicial na escala: um clique leva a amostra até ele; arrastá-la pela escala muda o ângulo
    var pino = el('button', 'v3-zero'); pino.type = 'button'; pino.tabIndex = -1;
    pino.setAttribute('aria-label', 'Ângulo inicial: clique para levar a amostra até ele, arraste pela escala para mudar');

    var LUZ = norm([-0.42, 0.86, -0.36]);
    var LVP = mul(ortho(-260, 260, -260, 260, 200, 1500), look([CENTRO[0] + LUZ[0] * 800, CENTRO[1] + LUZ[1] * 800, CENTRO[2] + LUZ[2] * 800], CENTRO, [0, 1, 0]));

    // cores tiradas do tema da página: cinzas, contorno escuro e o feixe em âmbar
    var fundo, escuro, tinta, marca, traco, AMBAR = [0.96, 0.70, 0.0];
    function lerTema() {
      var m = /(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(getComputedStyle(palco).backgroundColor || '');
      fundo = m ? [m[1] / 255, m[2] / 255, m[3] / 255] : [0.96, 0.97, 0.99];
      escuro = fundo[0] + fundo[1] + fundo[2] < 1.2;
      tinta = escuro ? [0.80, 0.85, 0.93] : [0.16, 0.22, 0.33];
      traco = escuro ? [0.70, 0.77, 0.88] : [0.19, 0.26, 0.37];
      marca = escuro ? [0.55, 0.70, 0.97] : [0.04, 0.24, 0.57];
    }
    lerTema();

    var partes = [], cam = null;
    var est = { theta: 0, alvo: 0, n: 1.5, zero: 90, sent: -1, az: 228, el: 26, dist: 720, p: 0, pAlvo: 0, min: 0, max: 90, ini: 0, iniArrasta: false, lmin: -1e9, lmax: 1e9, pxGrau: 3, hover: null, destino: null, destinoT: 0, pronto: false, arrasta: null, zeroArrasta: false, quadro: 0, t: 0, animando: false };

    // Ângulos no plano da mesa, vistos de cima com o motor para cima: 0 aponta para a esquerda,
    // 90 para baixo, 180 para a direita e 270 para cima (crescem no sentido anti-horário).
    // est.zero é para onde a amostra e o braço apontam em 0° (de onde vem o laser); est.sent diz
    // se os ângulos da máquina crescem no anti-horário (+1) ou no horário (-1).
    function dirPlano(g) { var a = g * Math.PI / 180; return [-Math.sin(a), -Math.cos(a)]; }
    // direção de quem girou "a" (rad) a partir do zero: a normal da amostra fica em dirDe(θ)
    // e o braço do detector em dirDe(2θ)
    function dirDe(a) { return dirPlano(est.zero + est.sent * a * 180 / Math.PI); }
    // câmera em perspectiva: o feixe entra de lado e o braço gira para a frente do desenho
    function azPadrao() { return ((est.sent > 0 ? 222 : 318) - est.zero + 720) % 360; }
    est.az = azPadrao();
    // O que a vista de cima precisa mostrar: o aparelho e o arco da escala com os números.
    // A leitura de θ fica no canto de cima à esquerda e a dica no de baixo à direita; se a escala
    // ou o aparelho caírem ali, o quadro abre espaço.
    var topo = { L: 400, A: 400, X: 0, Z: 0, chave: '' }, vis = null; // vis: o enquadramento mostrado, que desliza até topo
    // Enquanto a bolinha do zero é arrastada, a câmera acompanha a escala: fica a DESL mm do eixo,
    // para o lado do meio da escala, com um zoom só, que serve para o zero em qualquer direção.
    // Perto do ponto de partida ela ainda está no enquadramento de antes, para o arrasto começar sem tranco.
    var DESL = 75, arr = null;
    function iniciarArrasto() {
      var meio = (est.min + est.max) / 2, rb = R_ESC + 40, hu = 0, hv = 0;
      var cantos = [[-AP_ESQ, AP_CIMA], [AP_DIR, AP_CIMA], [-AP_ESQ, -AP_BAIXO], [AP_DIR, -AP_BAIXO]];
      for (var al = 0; al < 360; al += 5) {
        var c = dirPlano(al + est.sent * meio), cu = c[1] * DESL, cv = c[0] * DESL;
        cantos.forEach(function (p) { hu = Math.max(hu, Math.abs(p[0] - cu)); hv = Math.max(hv, Math.abs(p[1] - cv)); });
        for (var g = est.min - 4; g <= est.max + 1e-6; g += 3) {
          var d = dirPlano(al + est.sent * g);
          hu = Math.max(hu, Math.abs(d[1] * rb - cu)); hv = Math.max(hv, Math.abs(d[0] * rb - cv));
        }
      }
      arr = { de: est.zero, antes: { L: topo.L, A: topo.A, X: topo.X, Z: topo.Z }, L: 2 * hu, A: 2 * hv, meio: meio };
    }
    function enquadrarArrasto() {
      var c = dirPlano(est.zero + est.sent * arr.meio), w = Math.min(1, Math.abs(((est.zero - arr.de + 540) % 360) - 180) / 40);
      var para = { L: arr.L, A: arr.A, X: c[0] * DESL, Z: c[1] * DESL };
      w = w * w * (3 - 2 * w);
      ['L', 'A', 'X', 'Z'].forEach(function (k) { topo[k] = arr.antes[k] + (para[k] - arr.antes[k]) * w; });
      topo.chave = ''; // ao soltar, o enquadramento normal é refeito
    }
    function enquadrar(cw, alt) {
      var chave = [cw, alt, est.min, est.max, est.zero, est.sent].join();
      if (chave === topo.chave) return;
      topo.chave = chave;
      var pts = [[-AP_ESQ, AP_CIMA], [AP_DIR, AP_CIMA], [-AP_ESQ, -AP_BAIXO], [AP_DIR, -AP_BAIXO]], rb = R_ESC + 40; // [direita, cima] em mm
      for (var g = est.min - 4; g <= est.max + 1e-6; g += 1) { var d = dirDe(g * Math.PI / 180); pts.push([d[1] * rb, d[0] * rb]); }
      var u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      pts.forEach(function (p) { u0 = Math.min(u0, p[0]); u1 = Math.max(u1, p[0]); v0 = Math.min(v0, p[1]); v1 = Math.max(v1, p[1]); });
      for (var passada = 0; passada < 2; passada++) {
        var s = Math.min(cw / (u1 - u0), alt / (v1 - v0)), uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, emCima = false, emBaixo = false;
        pts.forEach(function (p) {
          var x = cw / 2 + (p[0] - uc) * s, y = alt / 2 - (p[1] - vc) * s;
          if (x < 158 && y < 74) emCima = true;
          if (x > cw - 195 && y > alt - 48) emBaixo = true;
        });
        if (passada || (!emCima && !emBaixo)) break;
        if (emCima) v1 += 76 / s;
        if (emBaixo) v0 -= 50 / s;
      }
      topo.L = u1 - u0; topo.A = v1 - v0; topo.Z = (u0 + u1) / 2; topo.X = (v0 + v1) / 2;
    }
    function fazerEscala() {
      var t = [], rad = Math.PI / 180;
      function quad(a, r0, r1, w) {
        var d = dirDe(a), px = d[1] * w / 2, pz = -d[0] * w / 2;
        var A = [d[0] * r0 + px, d[1] * r0 + pz], B = [d[0] * r0 - px, d[1] * r0 - pz], C = [d[0] * r1 + px, d[1] * r1 + pz], D = [d[0] * r1 - px, d[1] * r1 - pz];
        t.push(A[0], HB, A[1], B[0], HB, B[1], C[0], HB, C[1], B[0], HB, B[1], D[0], HB, D[1], C[0], HB, C[1]);
      }
      for (var g = Math.ceil(est.min); g <= Math.floor(est.max); g++) {
        var dez = g % 10 === 0, cinco = g % 5 === 0;
        quad(g * rad, R_ESC, R_ESC + (dez ? 15 : cinco ? 10.5 : 6.5), dez ? 1.5 : cinco ? 1.1 : 0.8);
      }
      for (var s = est.min; s < est.max - 1e-6; s += 1) { // linha de base
        var a0 = s * rad, a1 = Math.min(s + 1, est.max) * rad, d0 = dirDe(a0), d1 = dirDe(a1), r0 = R_ESC - 1.2, r1 = R_ESC;
        t.push(d0[0] * r0, HB, d0[1] * r0, d0[0] * r1, HB, d0[1] * r1, d1[0] * r1, HB, d1[1] * r1, d0[0] * r0, HB, d0[1] * r0, d1[0] * r1, HB, d1[1] * r1, d1[0] * r0, HB, d1[1] * r0);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, bEsc); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(t), gl.STATIC_DRAW); nEsc = t.length / 3;
      escala.innerHTML = ''; marcas = [];
      for (var k = Math.ceil(est.min / 10) * 10; k <= est.max; k += 10) {
        var sp = document.createElement('span'); sp.textContent = k + '°'; escala.appendChild(sp);
        var dd = dirDe((k === 0 ? -3.4 : k) * rad); // o 0° fica logo acima do feixe, que passa bem ali
        marcas.push({ e: sp, P: [dd[0] * (R_ESC + 27), HB, dd[1] * (R_ESC + 27)] });
      }
    }
    fazerEscala();

    fetch(opcoes.modelo || 'modelo.bin').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
      lerModelo(buf).forEach(function (p) {
        if (p.grupo === 4) return; // o módulo do laser fica fora do quadro
        var v = gl.createVertexArray(); gl.bindVertexArray(v);
        var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, p.verts, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 12, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 12, 6);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.UNSIGNED_BYTE, true, 12, 9);
        var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.idx, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        partes.push({ grupo: p.grupo, transp: p.transp, vao: v, n: p.idx.length });
      });
      est.pronto = true; palco.classList.add('v3-pronto'); pedir();
    }).catch(function (err) { palco.classList.add('v3-erro'); if (opcoes.aoFalhar) opcoes.aoFalhar(err); });

    function tamanho() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(palco.clientWidth * dpr)), h = Math.max(1, Math.round(palco.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    }
    function marcar() {
      var cima = est.pAlvo > 0.5;
      palco.classList.toggle('de-cima', cima);
      dica.innerHTML = cima ? 'Clique num ângulo<br>Arraste a escala' : 'Role para ver de cima';
      alternar.title = cima ? 'Voltar à vista em perspectiva' : 'Ver de cima, com a escala graduada';
      alternar.setAttribute('aria-label', alternar.title); alternar.setAttribute('aria-pressed', cima ? 'true' : 'false');
      pino.tabIndex = cima ? 0 : -1;
      if (!cima) { tip.hidden = true; est.hover = null; canvas.style.cursor = ''; }
    }
    marcar();

    function desenhar() {
      est.quadro = 0;
      if (!est.pronto || !palco.offsetParent) return;
      // as transições andam pelo relógio, não pela contagem de quadros
      var agora = performance.now(), dt = est.animando ? Math.min(80, agora - est.t) : 16; est.t = agora;
      var anima = false, dp = est.pAlvo - est.p;
      if (Math.abs(dp) > 0.002) { est.p += dp * (1 - Math.exp(-dt / 105)); anima = true; } else est.p = est.pAlvo;
      var e = est.p * est.p * (3 - 2 * est.p);
      tamanho();
      var W = canvas.width, Hh = canvas.height, alt = Math.max(1, palco.clientHeight), dpr = Hh / alt;
      palco.style.setProperty('--p', e.toFixed(3));

      var dif = est.alvo - est.theta;
      if (Math.abs(dif) > 0.004) { est.theta += dif * (1 - Math.exp(-dt / 65)); anima = true; } else est.theta = est.alvo;
      if (est.destino != null && (Math.abs(est.theta - est.destino) < 0.08 || performance.now() - est.destinoT > 25000)) est.destino = null;
      var th = est.theta, rad = Math.PI / 180;
      var M = [ident(), rotY(est.zero + est.sent * th - POSE_T, 0, 0), rotY(est.zero + est.sent * 2 * th - POSE_2T, 0, 0), rotY(est.sent * th * 113 / 36, MOTOR_X, 0)];

      // câmera: de perspectiva (e = 0) até a vista de cima (e = 1), com o motor para cima.
      // De cima, o quadro pega a escala inteira, como num transferidor.
      var prop = W / Hh, tg = Math.tan(FOV / 2);
      if (est.zeroArrasta && arr) enquadrarArrasto(); else enquadrar(Math.max(1, palco.clientWidth), alt);
      if (!vis) vis = { L: topo.L, A: topo.A, X: topo.X, Z: topo.Z };
      ['L', 'A', 'X', 'Z'].forEach(function (k) {
        var dq = topo[k] - vis[k];
        if (Math.abs(dq) > 0.4 && e > 0.01) { vis[k] += dq * (1 - Math.exp(-dt / 120)); anima = true; } else vis[k] = topo[k];
      });
      var d0 = est.dist * (prop < 1.25 ? 1.25 / prop : 1), d1 = Math.max(vis.L / (2 * tg * prop), vis.A / (2 * tg)), dist = d0 + (d1 - d0) * e;
      var azG = est.az + (((180 - est.az + 540) % 360) - 180) * e, elG = est.el + (88.8 - est.el) * e;
      var alvo = [ALVO[0] + (vis.X - ALVO[0]) * e, ALVO[1] + (HB - ALVO[1]) * e, ALVO[2] + (vis.Z - ALVO[2]) * e], az = azG * rad, elr = elG * rad;
      var olho = [alvo[0] + dist * Math.cos(elr) * Math.cos(az), alvo[1] + dist * Math.sin(elr), alvo[2] + dist * Math.cos(elr) * Math.sin(az)];
      var Vw = look(olho, alvo, [0, 1, 0]), VP = mul(persp(FOV, prop, 40, 4000), Vw);
      cam = { olho: olho, r: [Vw[0], Vw[4], Vw[8]], u: [Vw[1], Vw[5], Vw[9]], f: [-Vw[2], -Vw[6], -Vw[10]], t: tg, prop: prop };
      var pxMm = alt / (2 * dist * tg); // pixels de tela por milímetro, na altura do alvo
      est.pxGrau = R_ESC * pxMm * Math.PI / 180;

      var a2 = 2 * th * rad, dDet = dirDe(a2), tapado = Math.abs(2 * th) < 15;
      var O = [0, HB, 0], pDet = [dDet[0] * R_DET, HB, dDet[1] * R_DET], dLaser = dirDe(0), fimEntrada = tapado ? [dLaser[0] * (R_DET + 16), HB, dLaser[1] * (R_DET + 16)] : O;
      // refletância de Fresnel (polarização p): o feixe refletido quase some no ângulo de Brewster
      var ci = Math.cos(th * rad), sn = Math.sin(th * rad) / est.n, ct = Math.sqrt(Math.max(0, 1 - sn * sn));
      var rp = (est.n * ci - ct) / (est.n * ci + ct), forca = 0.3 + 0.7 * Math.sqrt(Math.min(1, rp * rp / 0.2));

      // 1) sombras
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbS); gl.viewport(0, 0, TS, TS);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2.0, 4.0);
      gl.useProgram(pProf.p); gl.uniformMatrix4fv(pProf.u.uVP, false, LVP);
      partes.forEach(function (p) { gl.uniformMatrix4fv(pProf.u.uM, false, M[p.grupo]); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.n, gl.UNSIGNED_SHORT, 0); });
      gl.disable(gl.POLYGON_OFFSET_FILL);

      // 2) a cena, num quadro maior que a tela: cor numa saída, normais e profundidade em outras
      var ss = Math.max(1, Math.min(2, Math.sqrt(5e6 / (W * Hh)))), fw = Math.round(W * ss), fh = Math.round(Hh * ss);
      alocar(fw, fh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, fw, fh);
      gl.clearBufferfv(gl.COLOR, 0, new Float32Array([fundo[0], fundo[1], fundo[2], 1]));
      gl.clearBufferfv(gl.COLOR, 1, new Float32Array([0.5, 0.5, 0.5, 0]));
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texS);

      gl.useProgram(pChao.p);
      gl.uniformMatrix4fv(pChao.u.uVP, false, VP); gl.uniformMatrix4fv(pChao.u.uLVP, false, LVP); gl.uniform1f(pChao.u.uY, CHAO);
      gl.uniform3fv(pChao.u.uLuz, LUZ); gl.uniform3fv(pChao.u.uFundo, fundo); gl.uniform1i(pChao.u.uSh, 0);
      gl.bindVertexArray(vChao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.useProgram(pModelo.p);
      gl.uniformMatrix4fv(pModelo.u.uVP, false, VP); gl.uniformMatrix4fv(pModelo.u.uLVP, false, LVP);
      gl.uniform3fv(pModelo.u.uOlho, olho); gl.uniform3fv(pModelo.u.uLuz, LUZ); gl.uniform1i(pModelo.u.uSh, 0);
      // parte fixa mais clara; o que gira (amostra e braço do detector), um tom abaixo
      var fixo = escuro ? [0.24, 0.42] : [0.70, 0.97], movel = escuro ? [0.36, 0.60] : [0.50, 0.84], vidro = escuro ? [0.55, 0.75] : [0.90, 0.99];
      partes.forEach(function (p) {
        var gira = p.grupo === 1 || p.grupo === 2;
        gl.uniform2fv(pModelo.u.uTom, p.transp ? vidro : gira ? movel : fixo);
        gl.uniform3fv(pModelo.u.uTinta, p.transp ? [0.80, 0.91, 1.0] : gira ? [0.93, 0.96, 1.0] : [1, 1, 1]);
        gl.uniformMatrix4fv(pModelo.u.uM, false, M[p.grupo]); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.n, gl.UNSIGNED_SHORT, 0);
      });

      // feixe: um tubo fino em âmbar
      var rf = Math.max(0.9, 0.85 / pxMm);
      gl.useProgram(pFeixe.p); gl.bindVertexArray(vCil);
      gl.uniformMatrix4fv(pFeixe.u.uVP, false, VP); gl.uniform3fv(pFeixe.u.uCor, AMBAR); gl.uniform3fv(pFeixe.u.uFundo, fundo);
      function raio(A, B, k, some) {
        gl.uniform1f(pFeixe.u.uK, k); gl.uniform1f(pFeixe.u.uSome, some || 0);
        gl.uniformMatrix4fv(pFeixe.u.uM, false, tubo(A, B, rf)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, nCil);
      }
      raio(fimEntrada, [dLaser[0] * (R_ESC + 130), HB, dLaser[1] * (R_ESC + 130)], 1, 1 - e); // em perspectiva, some antes de sair do quadro
      if (!tapado) raio(O, pDet, forca);

      // 3) imagem final na tela: reduz o quadro maior e risca os contornos
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, Hh);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(pTela.p);
      gl.uniform2f(pTela.u.uPx, 1 / fw, 1 / fh); gl.uniform2f(pTela.u.uSub, 0.25 / W, 0.25 / Hh);
      gl.uniform1f(pTela.u.uEsp, 0.55 * dpr * ss); gl.uniform1f(pTela.u.uForca, escuro ? 0.8 : 0.88); gl.uniform3fv(pTela.u.uLinha, traco);
      gl.uniform1f(pTela.u.uN, 40); gl.uniform1f(pTela.u.uF, 4000);
      gl.bindVertexArray(vQuad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // 4) por cima, só na vista de cima: escala graduada da amostra, arco de θ e ponteiro preso a ela
      if (e > 0.01) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(pLinha.p); gl.uniformMatrix4fv(pLinha.u.uVP, false, VP); gl.uniformMatrix4fv(pLinha.u.uM, false, ident());
        var din = function (pts, c, alfa) {
          if (alfa <= 0.003 || pts.length > 2040) return;
          gl.bindVertexArray(vDin); gl.bindBuffer(gl.ARRAY_BUFFER, bDin); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(pts));
          gl.uniform4f(pLinha.u.uCor, c[0], c[1], c[2], alfa); gl.drawArrays(gl.TRIANGLE_STRIP, 0, pts.length / 3);
        };
        var faixa = function (r0, r1, a0, a1) {
          var pts = [], n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (3 * rad)));
          for (var i = 0; i <= n; i++) { var d = dirDe(a0 + (a1 - a0) * i / n); pts.push(d[0] * r0, HB, d[1] * r0, d[0] * r1, HB, d[1] * r1); }
          return pts;
        };
        var risco = function (a, r0, r1, w) {
          var d = dirDe(a), px = d[1] * w / 2, pz = -d[0] * w / 2;
          return [d[0] * r0 + px, HB, d[1] * r0 + pz, d[0] * r0 - px, HB, d[1] * r0 - pz, d[0] * r1 + px, HB, d[1] * r1 + pz, d[0] * r1 - px, HB, d[1] * r1 - pz];
        };
        gl.bindVertexArray(vEsc); gl.uniform4f(pLinha.u.uCor, tinta[0], tinta[1], tinta[2], 0.92 * e); gl.drawArrays(gl.TRIANGLES, 0, nEsc);
        var aT = th * rad; // direção da normal da amostra
        din(faixa(R_ESC - 6, R_ESC - 2.6, 0, aT), AMBAR, e);
        din(risco(aT, 30, R_ESC - 10, 1.0), tinta, 0.6 * e); // haste do ponteiro, do porta-amostras até a escala
        var dd = dirDe(aT), qx = dd[1] * 3.6, qz = -dd[0] * 3.6; // ponta do ponteiro
        din([dd[0] * (R_ESC - 1.2), HB, dd[1] * (R_ESC - 1.2), dd[0] * (R_ESC - 10.5) + qx, HB, dd[1] * (R_ESC - 10.5) + qz, dd[0] * (R_ESC - 10.5) - qx, HB, dd[1] * (R_ESC - 10.5) - qz], tinta, e);
        if (est.destino != null) din(risco(est.destino * rad, R_ESC - 2, R_ESC + 17, 1.5), marca, 0.5 * e);
        if (est.hover != null) {
          din(risco(est.hover * rad, 30, R_ESC - 2, 1.0), marca, 0.3 * e);
          din(risco(est.hover * rad, R_ESC - 2, R_ESC + 19, 2.0), marca, e);
        }
        gl.disable(gl.BLEND);
        // números da escala
        var cw = palco.clientWidth;
        var pousar = function (elem, P) {
          var x = VP[0] * P[0] + VP[4] * P[1] + VP[8] * P[2] + VP[12], y = VP[1] * P[0] + VP[5] * P[1] + VP[9] * P[2] + VP[13], w = VP[3] * P[0] + VP[7] * P[1] + VP[11] * P[2] + VP[15];
          elem.style.transform = 'translate(' + ((x / w * 0.5 + 0.5) * cw).toFixed(1) + 'px,' + ((0.5 - y / w * 0.5) * alt).toFixed(1) + 'px) translate(-50%,-50%)';
        };
        marcas.forEach(function (m) { pousar(m.e, m.P); });
        var dIni = dirDe(est.ini * rad); pousar(pino, [dIni[0] * R_ESC, HB, dIni[1] * R_ESC]); // a bolinha do ângulo inicial, sobre a escala
      }
      gl.bindVertexArray(null);
      est.animando = anima;
      if (anima || est.arrasta) pedir();
    }
    function pedir() { if (!est.quadro) est.quadro = requestAnimationFrame(desenhar); }

    // ângulo sob o cursor, na escala (só na vista de cima)
    // ponto do plano do feixe que está sob o cursor: [x, z] em mm
    function planoSob(ev) {
      if (!cam) return null;
      var b = canvas.getBoundingClientRect(), nx = (ev.clientX - b.left) / b.width * 2 - 1, ny = 1 - (ev.clientY - b.top) / b.height * 2;
      var d = [0, 1, 2].map(function (i) { return cam.f[i] + cam.r[i] * nx * cam.t * cam.prop + cam.u[i] * ny * cam.t; });
      if (d[1] > -1e-6) return null;
      var k = (HB - cam.olho[1]) / d[1];
      return [cam.olho[0] + d[0] * k, cam.olho[2] + d[2] * k];
    }
    function escolha(ev) {
      if (est.p < 0.9 || est.zeroArrasta || est.iniArrasta) return null;
      var p = planoSob(ev);
      if (!p) return null;
      var x = p[0], z = p[1], r = Math.hypot(x, z);
      if (r < R_ESC - 22 || r > R_ESC + 40) return null;
      // ângulo da amostra para o qual a normal apontaria aqui
      var t = est.sent * (Math.atan2(-x, -z) * 180 / Math.PI - est.zero); t = ((t + 180) % 360 + 360) % 360 - 180;
      if (t < est.min - 2 || t > est.max + 2) return null;
      var passo = est.pxGrau >= 5 ? 0.5 : 1; // marcas muito juntas: de grau em grau
      return Math.max(est.min, Math.min(est.max, Math.round(t / passo) * passo));
    }
    function irPara(v) { est.pAlvo = v; marcar(); pedir(); }

    // rolar o mouse troca de vista, em qualquer sentido: o primeiro movimento do gesto vale como "ir"
    var roda = { t: 0, g: 1, de: 0, fim: 0 }, baixo = null;
    palco.addEventListener('wheel', function (ev) {
      if (ev.ctrlKey) return;
      ev.preventDefault();
      var d = ev.deltaY * (ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 300 : 1), agora = performance.now();
      if (!d) return;
      if (agora - roda.t > 260) { roda.g = d > 0 ? 1 : -1; roda.de = est.pAlvo < 0.5 ? 0 : 1; }
      roda.t = agora;
      est.pAlvo = Math.max(0, Math.min(1, est.pAlvo + d * roda.g * 0.0035 * (roda.de ? -1 : 1)));
      clearTimeout(roda.fim);
      roda.fim = setTimeout(function () { irPara(Math.abs(est.pAlvo - roda.de) > 0.18 ? 1 - roda.de : roda.de); }, 180);
      marcar(); pedir();
    }, { passive: false });
    canvas.addEventListener('pointerdown', function (ev) {
      if (est.pAlvo > 0.5) {
        baixo = [ev.clientX, ev.clientY, est.p >= 0.9 && !ev.button && escolha(ev) != null]; // [x, y, começou sobre a escala]
        if (baixo[2]) { try { canvas.setPointerCapture(ev.pointerId); } catch (e) {} }
        return;
      }
      est.arrasta = [ev.clientX, ev.clientY]; canvas.setPointerCapture(ev.pointerId); canvas.classList.add('pegando');
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (est.arrasta) {
        est.az = (est.az + (ev.clientX - est.arrasta[0]) * 0.5 + 360) % 360;
        est.el = Math.max(4, Math.min(80, est.el + (ev.clientY - est.arrasta[1]) * 0.4));
        est.arrasta = [ev.clientX, ev.clientY]; pedir(); return;
      }
      if (giro) { girar(ev); return; }
      if (baixo && baixo[2] && Math.hypot(ev.clientX - baixo[0], ev.clientY - baixo[1]) >= 6) {
        giro = { x: baixo[0], y: baixo[1], soma: 0, de: est.zero }; baixo = null;
        iniciarArrasto(); est.zeroArrasta = true; est.hover = null; est.destino = null;
        palco.classList.add('girando'); canvas.style.cursor = 'grabbing';
        girar(ev); return;
      }
      if (est.p < 0.9) return;
      var t = escolha(ev);
      if (t !== est.hover) { est.hover = t; pedir(); }
      canvas.style.cursor = t == null ? 'default' : 'pointer';
      if (t == null) { tip.hidden = true; return; }
      var b = palco.getBoundingClientRect();
      tip.hidden = false; tip.textContent = 'Ir para ' + String(t).replace('.', ',') + '°';
      tip.style.left = Math.max(44, Math.min(b.width - 44, ev.clientX - b.left)) + 'px'; tip.style.top = (ev.clientY - b.top) + 'px';
    });
    function soltar() { est.arrasta = null; canvas.classList.remove('pegando'); }
    canvas.addEventListener('pointerup', function (ev) {
      if (est.arrasta) { soltar(); return; }
      if (giro) { fimGiro(false); baixo = null; return; }
      if (baixo && Math.hypot(ev.clientX - baixo[0], ev.clientY - baixo[1]) < 6) {
        var t = escolha(ev);
        if (t != null && opcoes.aoEscolher && opcoes.aoEscolher(t) !== false) { est.destino = t; est.destinoT = performance.now(); pedir(); }
      }
      baixo = null;
    });
    canvas.addEventListener('pointercancel', function () { soltar(); fimGiro(true); baixo = null; });
    canvas.addEventListener('pointerleave', function () { if (est.hover != null) { est.hover = null; pedir(); } tip.hidden = true; });
    alternar.addEventListener('click', function () { irPara(est.pAlvo > 0.5 ? 0 : 1); });

    // ângulo de um ponto do plano: em volta do eixo (alfaDe) e contado na escala (naEscala)
    function alfaDe(p) { return Math.atan2(-p[0], -p[1]) * 180 / Math.PI; }
    function naEscala(p) { var t = est.sent * (alfaDe(p) - est.zero); return ((t + 180) % 360 + 360) % 360 - 180; }
    function grausTxt(g) { return String(Math.round(g * 10) / 10).replace('.', ',') + '°'; }
    function avisar(texto, x, y) {
      var b = palco.getBoundingClientRect();
      tip.hidden = false; tip.textContent = texto;
      var meia = tip.offsetWidth / 2 + 4;
      tip.style.left = Math.max(meia, Math.min(b.width - meia, x - b.left)) + 'px'; tip.style.top = Math.max(40, y - b.top) + 'px';
    }
    function mudarZero(g) { est.zero = ((g % 360) + 360) % 360; est.hover = null; est.destino = null; fazerEscala(); pedir(); }

    // Girar o goniômetro: arrastar a escala em volta do aparelho muda onde o zero fica no desenho,
    // e a câmera acompanha. O giro soma o quanto o cursor andou em volta do eixo, de evento em evento:
    // assim a câmera pode se mexer durante o arrasto sem que isso conte como giro.
    var NOMES = { 0: 'Zero à esquerda', 90: 'Zero embaixo', 180: 'Zero à direita', 270: 'Zero em cima' };
    var giro = null;
    function girar(ev) {
      var a = planoSob({ clientX: giro.x, clientY: giro.y }), b = planoSob(ev);
      giro.x = ev.clientX; giro.y = ev.clientY;
      if (a && b) {
        giro.soma += ((alfaDe(b) - alfaDe(a) + 540) % 360) - 180;
        var g = Math.round((giro.de + giro.soma) / 5) * 5; // de 5 em 5 graus
        if (((g - est.zero) % 360 + 360) % 360 !== 0) mudarZero(g);
      }
      avisar(NOMES[est.zero] || 'Zero aqui', ev.clientX, ev.clientY - 6);
    }
    function fimGiro(cancelou) {
      if (!giro) return;
      var g = giro; giro = null; palco.classList.remove('girando'); canvas.style.cursor = ''; tip.hidden = true;
      est.zeroArrasta = false;
      if (cancelou) mudarZero(g.de);
      est.az = azPadrao(); pedir();
      if (!cancelou && est.zero !== g.de && opcoes.aoMudarZero) opcoes.aoMudarZero(est.zero);
    }

    // A bolinha marca o ângulo inicial: um clique leva a amostra até ele; arrastá-la pela escala
    // escolhe outro ângulo (de grau em grau, dentro da escala e do alcance do motor).
    var gesto = null;
    function iniValido(t) {
      var lo = Math.max(est.min, Math.ceil(est.lmin - 1e-6)), hi = Math.min(est.max, Math.floor(est.lmax + 1e-6));
      return Math.max(lo, Math.min(hi, Math.round(t)));
    }
    function fixarInicio(novo, antes) {
      if (novo !== antes && opcoes.aoMudarInicio && opcoes.aoMudarInicio(novo) === false) { est.ini = antes; pedir(); }
    }
    pino.addEventListener('pointerenter', function () {
      if (gesto || est.p < 0.9) return;
      var r = pino.getBoundingClientRect(); avisar('Início em ' + grausTxt(est.ini) + ' · arraste pela escala', r.left + r.width / 2, r.top);
    });
    pino.addEventListener('pointerleave', function () { if (!gesto) tip.hidden = true; });
    pino.addEventListener('pointerdown', function (ev) {
      if (est.p < 0.9 || ev.button) return;
      gesto = { x: ev.clientX, y: ev.clientY, mexeu: false, antes: est.ini };
      try { pino.setPointerCapture(ev.pointerId); } catch (e) {}
      ev.preventDefault();
    });
    pino.addEventListener('pointermove', function (ev) {
      if (!gesto) return;
      if (!gesto.mexeu) {
        if (Math.hypot(ev.clientX - gesto.x, ev.clientY - gesto.y) < 5) return;
        gesto.mexeu = true; est.iniArrasta = true; est.hover = null; pino.classList.add('pegando');
      }
      var p = planoSob(ev);
      if (!p) return;
      var t = naEscala(p);
      if (t < (est.min + est.max) / 2 - 180) t += 360; // fora da escala, vale a ponta mais próxima
      var novo = iniValido(t);
      if (novo !== est.ini) { est.ini = novo; pedir(); }
      avisar('Início em ' + grausTxt(est.ini), ev.clientX, ev.clientY - 6);
    });
    function fimGesto(cancelou) {
      if (!gesto) return;
      var g = gesto; gesto = null; pino.classList.remove('pegando'); tip.hidden = true;
      if (g.mexeu) {
        est.iniArrasta = false;
        if (cancelou) { est.ini = g.antes; pedir(); } else fixarInicio(est.ini, g.antes);
      } else if (!cancelou && opcoes.aoEscolher && opcoes.aoEscolher(est.ini) !== false) { est.destino = est.ini; est.destinoT = performance.now(); pedir(); }
    }
    pino.addEventListener('pointerup', function () { fimGesto(false); });
    pino.addEventListener('pointercancel', function () { fimGesto(true); });
    pino.addEventListener('keydown', function (ev) {
      if (est.p < 0.9) return;
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (opcoes.aoEscolher) opcoes.aoEscolher(est.ini); return; }
      var passo = ev.key === 'ArrowLeft' || ev.key === 'ArrowDown' ? -1 : ev.key === 'ArrowRight' || ev.key === 'ArrowUp' ? 1 : 0;
      if (!passo) return;
      ev.preventDefault();
      var antes = est.ini, novo = iniValido(est.ini + passo);
      if (novo !== antes) { est.ini = novo; pedir(); fixarInicio(novo, antes); }
    });
    if (window.ResizeObserver) new ResizeObserver(pedir).observe(palco);
    window.addEventListener('resize', pedir);

    return {
      // theta em graus; primeiro = true põe o ângulo sem transição
      angulo: function (theta, primeiro) { if (!isFinite(theta)) return; if (primeiro) est.theta = theta; est.alvo = theta; pedir(); },
      indice: function (n) { if (n > 1 && Math.abs(n - est.n) > 0.0005) { est.n = n; pedir(); } },
      // alcance do motor: a escala vai sempre de 0° a 90°; o alcance só segura a bolinha do ângulo inicial
      limites: function (mn, mx) { if (isFinite(mn) && isFinite(mx) && mx > mn) { est.lmin = mn; est.lmax = mx; } },
      // ângulo inicial, marcado pela bolinha
      inicio: function (g) { if (isFinite(g) && !est.iniArrasta && g !== est.ini) { est.ini = g; pedir(); } },
      // zero: para onde a amostra e o braço apontam em 0° (0 esquerda, 90 baixo, 180 direita, 270 cima,
      // na vista de cima); sentido: +1 se os ângulos crescem no anti-horário, -1 no horário
      orientar: function (zero, sentido) {
        var s = sentido < 0 ? -1 : 1;
        if (!isFinite(zero) || est.zeroArrasta || (zero === est.zero && s === est.sent)) return;
        est.zero = ((zero % 360) + 360) % 360; est.sent = s; est.az = azPadrao(); est.el = 26; est.hover = null; est.destino = null; tip.hidden = true;
        fazerEscala(); pedir();
      },
      tema: function () { lerTema(); pedir(); },
      abrir: function () { irPara(1); }, fechar: function () { irPara(0); },
      aberto: function () { return est.pAlvo > 0.5; },
      atualizar: pedir
    };
  }

  window.Vista3D = { criar: criar };
})();
