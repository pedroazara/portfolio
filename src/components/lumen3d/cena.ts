import {
  Color, CylinderGeometry, DirectionalLight, DoubleSide, EdgesGeometry, Group, Line, LineBasicMaterial,
  LineDashedMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  NeutralToneMapping, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Raycaster, Scene, ShadowMaterial,
  SRGBColorSpace, Vector2, Vector3, WebGLRenderer, BufferGeometry, type Material,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { criarContorno } from "./contorno";
import { AJUSTES, aplicarAjustes, caixaDe, papelDe, VISTAS, type Ajuste, type Detalhe, type Papel } from "./detalhes";
import { BREWSTER, curva, graficoX, graficoY, refletancia } from "./optica";
import { carregar, type PecaSolta } from "./pecas";

export interface Cena {
  /** Ângulo da amostra escolhido por quem visita, no último capítulo. */
  angulo(graus: number): void;
  idioma(en: boolean): void;
  /** Abre um conjunto (peças separadas) ou volta ao aparelho inteiro. */
  abrir(detalhe: Detalhe | null): void;
  /** Fecha o conjunto aberto e mostra um ajuste em movimento; `null` volta a separar as peças. */
  ajustar(ajuste: Ajuste | null): void;
  /** Posição do ajuste atual, de -1 (ou 0) a 1. */
  mover(valor: number): void;
  destruir(): void;
}
interface Peca extends PecaSolta {
  no: Group; malha: Mesh; mat: MeshStandardMaterial; vidro: boolean; metal: boolean; corReal: Color; papel: Papel;
  riscos?: LineSegments<EdgesGeometry, LineBasicMaterial>;
}

const MODELO = "/demos/lumen/modelo.bin"; // o mesmo arquivo da demo do painel
const RAD = Math.PI / 180, ALTURA_FEIXE = 136.5, MOTOR_X = 83.5, METAL = "178,184,194";
/** Abaixo desta largura o texto vai para baixo do aparelho (mesmo valor no CSS). */
const LARGURA_EMPILHADA = 960;
const CONJUNTOS: Detalhe[] = ["amostra", "braco"];
/** "tecnico": peças claras com contorno, como no desenho do CAD · "real": cores das peças impressas. */
const ACABAMENTO = "tecnico" as "tecnico" | "real";
/** Duração da demonstração de um ajuste (ms). */
const DEMO = 5200;
const limitar = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const suave = (x: number) => { x = limitar(x); return x * x * (3 - 2 * x); };

// Roteiro da rolagem. `u` é a posição, em capítulos (0 a 4).
// des: desmontado · th: ângulo da amostra · fan: pórtico transparente · luz: laser
// az/el/dist/y: câmera (graus, mm) e a altura para onde ela olha
const ROTEIRO = [
  { u: 0.00, des: 0, th: 56, fan: 0, luz: 0, az: 222, el: 20, dist: 720, y: 78 },
  { u: 0.25, des: 0, th: 56, fan: 0, luz: 0, az: 212, el: 20, dist: 740, y: 78 },
  { u: 0.95, des: 1, th: 56, fan: 0, luz: 0, az: 118, el: 14, dist: 1500, y: 170 },
  { u: 1.40, des: 1, th: 56, fan: 0, luz: 0, az: 92, el: 14, dist: 1500, y: 170 },
  { u: 1.95, des: 0, th: 20, fan: 1, luz: 0, az: 64, el: 30, dist: 800, y: 62 },
  { u: 2.55, des: 0, th: 72, fan: 1, luz: 0, az: 50, el: 34, dist: 800, y: 62 },
  { u: 2.95, des: 0, th: 12, fan: 0, luz: 1, az: -72, el: 44, dist: 1180, y: 80 },
  { u: 3.60, des: 0, th: 80, fan: 0, luz: 1, az: -84, el: 50, dist: 1180, y: 80 },
  { u: 3.90, des: 0, th: BREWSTER, fan: 0, luz: 1, az: -62, el: 40, dist: 1120, y: 85 },
  { u: 4.00, des: 0, th: BREWSTER, fan: 0, luz: 1, az: -62, el: 40, dist: 1120, y: 85 },
];
type Estado = (typeof ROTEIRO)[number];
const FIM = 4;
function estadoEm(u: number): Estado {
  const i = Math.max(1, ROTEIRO.findIndex((k) => k.u > u) < 0 ? ROTEIRO.length - 1 : ROTEIRO.findIndex((k) => k.u > u));
  const a = ROTEIRO[i - 1], b = ROTEIRO[i], t = suave((u - a.u) / (b.u - a.u)), e = { ...a };
  for (const k of Object.keys(a) as (keyof Estado)[]) e[k] = a[k] + (b[k] - a[k]) * t;
  return e;
}

/**
 * Liga a cena ao HTML que o React já desenhou em `secao` (ver CenaLumen.tsx).
 *
 * A rolagem dentro da seção move o roteiro. Nada é desenhado quando a seção está
 * fora da tela nem quando nada se mexe. Rejeita se não houver WebGL 2 ou modelo.
 */
export async function criarCena(secao: HTMLElement, en: boolean, signal: AbortSignal, onDetalhe: (d: Detalhe | null) => void): Promise<Cena> {
  const um = <T extends Element>(s: string) => secao.querySelector<T>(s)!;
  const palco = um<HTMLElement>(".lumen3d-palco"), canvas = um<HTMLCanvasElement>("canvas"), girar = um<HTMLElement>(".lumen3d-vista");
  const artigos = [...secao.querySelectorAll<HTMLElement>("[data-capitulo]")];
  const leiturasT = [...secao.querySelectorAll<HTMLElement>("[data-leitura=t]")], leitura2T = um<HTMLElement>("[data-leitura='2t']");
  const graficos = [...secao.querySelectorAll<SVGElement>("[data-grafico]")].map((g) => ({
    linha: g.querySelector("[data-medida]"), ponto: g.querySelector("[data-ponto]")!,
  }));
  const calmo = matchMedia("(prefers-reduced-motion: reduce)");

  const soltas = await carregar(MODELO, signal);
  signal.throwIfAborted();

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const cena = new Scene(), camera = new PerspectiveCamera(27, 1, 20, 6000);
  const pmrem = new PMREMGenerator(renderer), ambiente = pmrem.fromScene(new RoomEnvironment(), 0.04);
  cena.environment = ambiente.texture; pmrem.dispose();
  const sol = new DirectionalLight(0xffffff, 2);
  sol.position.set(-420, 860, -260); sol.target.position.set(20, 120, 0); sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048); sol.shadow.radius = 5; sol.shadow.normalBias = 1.6; sol.shadow.bias = -0.0012;
  Object.assign(sol.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 200, far: 1900 });
  cena.add(sol, sol.target);
  const chao = new Mesh(new PlaneGeometry(4000, 4000), new ShadowMaterial());
  chao.rotation.x = -Math.PI / 2; chao.receiveShadow = true; cena.add(chao);

  // ---------- peças, presas ao grupo que as move ----------
  const grupos = Array.from({ length: 5 }, () => new Group());
  grupos[3].position.x = MOTOR_X; cena.add(...grupos);
  const pecas: Peca[] = soltas.map((s) => {
    const vidro = s.nome === "amostra", metal = s.cor.join() === METAL;
    const mat = vidro
      ? new MeshPhysicalMaterial({ transparent: true, opacity: 0.45, clearcoat: 1 })
      : new MeshStandardMaterial({ side: DoubleSide });
    const malha = new Mesh(s.geo, mat), no = new Group();
    malha.castShadow = !vidro; malha.receiveShadow = true;
    if (s.grupo === 3) malha.position.x = -MOTOR_X;
    no.add(malha); grupos[s.grupo].add(no);
    const [r, g, b] = s.cor.map((c) => c / 255);
    const papel = papelDe(s);
    if (papel.conjunto) malha.layers.enable(CONJUNTOS.indexOf(papel.conjunto) + 1);
    return { ...s, no, malha, mat, vidro, metal, papel, corReal: new Color().setRGB(r, g, b, SRGBColorSpace) };
  });

  // linha de centro, como nos desenhos técnicos
  const eixo = new Line(
    new BufferGeometry().setFromPoints([new Vector3(0, -95, 0), new Vector3(0, 462, 0)]),
    new LineDashedMaterial({ dashSize: 16, gapSize: 7, transparent: true, depthWrite: false }),
  );
  eixo.computeLineDistances(); cena.add(eixo);

  // feixe: um fio com um halo discreto em volta
  const corFeixe = new Color(), cilindro = new CylinderGeometry(1, 1, 1, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const raio = () => {
    const fio = new Mesh(cilindro, new MeshBasicMaterial({ transparent: true, toneMapped: false }));
    const halo = new Mesh(cilindro, new MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false }));
    const g = new Group(); g.add(fio, halo); cena.add(g);
    return (de: Vector3, ate: Vector3, forca: number) => {
      g.visible = forca > 0.004; if (!g.visible) return;
      const L = de.distanceTo(ate); g.position.copy(de); g.lookAt(ate);
      fio.scale.set(0.9, 0.9, L); halo.scale.set(2.6, 2.6, L);
      fio.material.opacity = forca; halo.material.opacity = forca * 0.2;
      fio.material.color.copy(corFeixe); halo.material.color.copy(corFeixe);
    };
  };
  const entrada = raio(), refletido = raio();

  // ---------- rótulos da vista desmontada ----------
  // Cada um aponta para um ponto da própria peça: o vértice mais perto do meio dela,
  // porque o centro da caixa de uma peça em L ou vazada cai no ar.
  const rotulos = [...secao.querySelectorAll<HTMLElement>("[data-peca]")].map((e) => {
    const p = pecas.filter((q) => q.nome === e.dataset.peca && !q.metal).sort((a, b) => b.geo.index!.count - a.geo.index!.count)[0];
    const v = p.geo.attributes.position, q = new Vector3(), ponto = new Vector3(); let perto = Infinity;
    for (let i = 0; i < v.count; i++) { q.set(v.getX(i), v.getY(i), v.getZ(i)); const d = q.distanceToSquared(p.meio); if (d < perto) { perto = d; ponto.copy(q); } }
    const fio = um<SVGGElement>(`[data-fio="${e.dataset.peca}"]`);
    return { e, p, ponto, linha: fio.querySelector("line")!, bola: fio.querySelector("circle")!, x: 0, y: 0, ly: 0 };
  });
  const caixaRotulos = um<HTMLElement>(".lumen3d-rotulos"), fios = um<SVGElement>(".lumen3d-fios"), P = new Vector3();
  function posicionarRotulos(forca: number, W: number, H: number) {
    caixaRotulos.style.opacity = fios.style.opacity = String(forca);
    if (forca < 0.01) return;
    const empilhado = W <= LARGURA_EMPILHADA, passo = empilhado ? 22 : 30;
    const x = empilhado ? W - 112 : Math.min(W - 150, W * 0.87);
    for (const r of rotulos) {
      r.p.malha.localToWorld(P.copy(r.ponto)).project(camera);
      r.x = (P.x + 1) / 2 * W; r.y = (1 - P.y) / 2 * H;
    }
    let anterior = -Infinity;
    for (const r of [...rotulos].sort((a, b) => a.y - b.y)) {
      anterior = r.ly = Math.max(r.y, anterior + passo, 60);
      r.e.style.transform = `translate(${x}px,${r.ly - 10}px)`;
      r.bola.setAttribute("cx", String(r.x)); r.bola.setAttribute("cy", String(r.y));
      for (const [k, v] of [["x1", r.x], ["y1", r.y], ["x2", x - 8], ["y2", r.ly]] as const) r.linha.setAttribute(k, String(v));
    }
  }

  // ---------- conjuntos que se abrem ----------
  const contorno = criarContorno(renderer);
  const pontos = CONJUNTOS.map((d) => ({
    d, e: um<HTMLElement>(`[data-abrir="${d}"]`), caixa: caixaDe(pecas, d), grupo: grupos[VISTAS[d].grupo],
    ref: pecas.find((p) => p.nome === VISTAS[d].ref)!.destino, malhas: pecas.filter((p) => p.papel.conjunto === d).map((p) => p.malha),
  }));
  const controle = um<HTMLInputElement>("[data-mover]");
  let detalhe: Detalhe | null = null, mostrado: Detalhe = "amostra", ajuste: Ajuste | null = null, uAoAbrir = 0;
  let foco = 0, aberto = 1, demo = 1, alvoAjuste = 0, sobre: Detalhe | null = null;
  const valor: Record<Ajuste, number> = { posicao: 0, inclinacao: 0, grampo: 0, altura: 0, lateral: 0 };

  // Os botões acompanham o aparelho: o do porta-amostras à esquerda dele, o do braço à direita.
  function posicionarBotoes(forca: number, W: number) {
    for (const r of pontos) {
      r.e.style.opacity = String(forca); // ao fechar um detalhe, o botão recebe o foco antes de reaparecer: escondê-lo agora perderia o foco
      const voltando = !detalhe && foco > 0 && document.activeElement === r.e;
      r.e.style.visibility = forca < 0.05 && !voltando ? "hidden" : "visible";
      if (forca < 0.05) continue;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity; const { min, max } = r.caixa;
      for (let i = 0; i < 8; i++) {
        r.grupo.localToWorld(P.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)).project(camera);
        x0 = Math.min(x0, P.x); x1 = Math.max(x1, P.x); y0 = Math.min(y0, -P.y);
      }
      const largura = r.e.offsetWidth, px = (x: number) => (x + 1) / 2 * W;
      const altura = r.e.offsetHeight, semLado = r.d === "braco" && px(x1) + 6 + largura > W;
      const x = limitar(r.d === "amostra" ? px(x0) - largura - 6 : px(x1) + 6, 0, W - largura);
      r.e.style.transform = `translate(${x.toFixed(1)}px,${Math.max(56, (y0 + 1) / 2 * palco.clientHeight - (semLado ? altura + 12 : 0)).toFixed(1)}px)`;
    }
  }
  const raioClique = new Raycaster(), ponteiro = new Vector2();
  function conjuntoSob(e: PointerEvent): Detalhe | null {
    if (forcaContorno < 0.5) return null;
    const r = girar.getBoundingClientRect();
    ponteiro.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    raioClique.setFromCamera(ponteiro, camera);
    const perto = pontos.map((c) => ({ d: c.d, h: raioClique.intersectObjects(c.malhas, false)[0]?.distance ?? Infinity })).sort((a, b) => a.h - b.h)[0];
    return perto.h < Infinity ? perto.d : null;
  }
  function abrir(d: Detalhe | null) {
    if (d === detalhe) return;
    detalhe = d; ajuste = null; demo = 1; alvoAjuste = 0; sobre = null; alvoX = alvoY = 0;
    if (d) { mostrado = d; uAoAbrir = alvoU; if (foco < 0.01) aberto = 0; }
    pintar();
  }

  // ---------- acabamento e tema ----------
  function pintar() {
    const css = getComputedStyle(secao), escuro = document.documentElement.classList.contains("dark"), tec = ACABAMENTO === "tecnico";
    corFeixe.set(css.getPropertyValue("--feixe").trim()); contorno.cor(css.getPropertyValue("--fio").trim());
    eixo.material.color.set(css.getPropertyValue("--fio").trim());
    cena.environmentIntensity = escuro ? 0.5 : tec ? 0.95 : 0.75;
    sol.intensity = tec ? (escuro ? 0.9 : 1.1) : escuro ? 1.9 : 2.1;
    chao.material.opacity = escuro ? 0.5 : 0.16;
    for (const p of pecas) {
      // no desenho técnico, o que o ajuste move fica em violeta
      const anda = ajuste && (p.papel.move.has(ajuste) || p.papel.giro?.ajuste === ajuste);
      if (tec) p.mat.color.set(anda ? (escuro ? "#6a55b8" : "#cdbff8") : p.vidro ? "#9d86f0" : escuro ? "#343a52" : "#f4f4fa"); else p.mat.color.copy(p.corReal);
      p.mat.metalness = p.metal && !tec ? 0.85 : 0;
      p.mat.roughness = tec ? 0.95 : p.vidro ? 0.05 : p.metal ? 0.34 : 0.62;
      if (tec && !p.riscos) {
        p.riscos = new LineSegments(new EdgesGeometry(p.geo, 32), new LineBasicMaterial({ transparent: true }));
        p.malha.add(p.riscos);
        Object.assign(p.mat, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      }
      if (p.riscos) { p.riscos.visible = tec; p.riscos.material.color.set(escuro ? "#a0a6bf" : "#40445e"); }
    }
    pedir();
  }

  // ---------- rolagem, arrasto e quadros ----------
  let alvoU = 0, u = 0, thEscolhido = BREWSTER, thLivre = BREWSTER, abertura = 1, ingles = en;
  let giroX = 0, giroY = 0, alvoX = 0, alvoY = 0, quadro = 0, antes = 0, visivel = true;
  let pego: { x: number; y: number; gx: number; gy: number; andou: boolean } | null = null, forcaContorno = 0;
  const grau = (x: number) => `${ingles ? x.toFixed(1) : x.toFixed(1).replace(".", ",")}°`;
  function lerRolagem() {
    const curso = secao.offsetHeight - palco.offsetHeight, topo = parseFloat(getComputedStyle(palco).top) || 0;
    alvoU = limitar((topo - secao.getBoundingClientRect().top) / Math.max(1, curso)) * FIM;
  }
  function pedir() { if (visivel && !quadro) quadro = requestAnimationFrame(desenhar); }

  function desenhar(agora: number) {
    quadro = 0;
    const dt = antes ? Math.min(50, agora - antes) : 16; let mexe = false;
    const seguir = (v: number, alvo: number, tau: number, eps: number) => {
      if (calmo.matches || Math.abs(alvo - v) < eps) return alvo;
      mexe = true; return v + (alvo - v) * (1 - Math.exp(-dt / tau));
    };
    u = seguir(u, alvoU, 130, 0.0004);
    giroX = seguir(giroX, alvoX, 110, 0.02); giroY = seguir(giroY, alvoY, 110, 0.02);
    thLivre = seguir(thLivre, thEscolhido, 90, 0.01);
    if (abertura < 1) { abertura = Math.min(1, abertura + dt / 2200); mexe = true; }

    foco = seguir(foco, detalhe ? 1 : 0, 190, 0.002);
    aberto = seguir(aberto, ajuste ? 0 : 1, 190, 0.002);
    if (ajuste && demo < 1) {
      demo = Math.min(1, demo + dt / DEMO); mexe = true;
      alvoAjuste = AJUSTES[ajuste].min < 0 ? Math.sin(demo * 2 * Math.PI) : Math.sin(demo * Math.PI) ** 2;
      controle.value = String(alvoAjuste);
    }
    for (const k of Object.keys(valor) as Ajuste[]) valor[k] = seguir(valor[k], k === ajuste ? alvoAjuste : 0, 90, 0.001);

    const s = estadoEm(u), f = suave(foco), vista = VISTAS[mostrado], ponto = pontos.find((c) => c.d === mostrado)!;
    s.th += (thLivre - s.th) * suave((u - 3.72) / 0.16);
    const intro = 1 - abertura, des = Math.max(s.des, suave(intro) * 0.8);
    s.az += intro ** 2 * 70; s.dist += suave(intro) * 500; s.y += suave(intro) * 60;

    for (const p of pecas) {
      const doConjunto = p.papel.conjunto === mostrado, portico = p.nome === "portico" || p.nome === "retentores";
      p.no.position.copy(p.destino).multiplyScalar(suave((des - p.q) / 0.7));
      if (doConjunto) p.no.position.addScaledVector(p.destino, f * aberto).addScaledVector(ponto.ref, -f * aberto);
      aplicarAjustes(p.no, p, valor);
      // com um conjunto aberto, o resto do aparelho some
      const some = doConjunto ? 0 : limitar(foco * 1.6), fan = portico ? s.fan : 0, opaco = some < 0.01 && fan < 0.01;
      p.no.visible = some < 0.99;
      p.mat.transparent = p.vidro || !opaco; p.mat.opacity = (p.vidro ? 0.45 : 1 - 0.88 * fan) * (1 - some);
      p.mat.depthWrite = some < 0.5 && fan < 0.5; p.malha.castShadow = !p.vidro && some < 0.5 && fan < 0.5;
      if (p.riscos) p.riscos.material.opacity = (1 - 0.7 * fan) * (1 - some);
    }
    // o CAD foi salvo com a amostra a 56° e o braço a 112°
    grupos[1].rotation.y = (s.th - 56) * RAD;
    grupos[2].rotation.y = (2 * s.th - 112) * RAD;
    grupos[3].rotation.y = s.th * 113 / 36 * RAD;
    const recuo = 260 * (1 - suave(s.luz * 1.25));
    grupos[4].visible = s.luz > 0.01; grupos[4].position.z = -recuo;
    eixo.material.opacity = suave(des * 1.6 - 0.5) * 0.8 * (1 - f); eixo.visible = eixo.material.opacity > 0.01;
    chao.visible = foco < 0.5;
    chao.position.y = -12.5 - 75 * suave(des / 0.7);

    const R = refletancia(s.th), liga = suave((s.luz - 0.75) / 0.25) * (1 - limitar(foco * 2)), a2 = 2 * s.th * RAD, centro = new Vector3(0, ALTURA_FEIXE, 0);
    entrada(new Vector3(0, ALTURA_FEIXE, -214 - recuo), centro, liga);
    refletido(centro, new Vector3(-Math.sin(a2) * 54, ALTURA_FEIXE, -Math.cos(a2) * 54), liga * Math.min(1, Math.sqrt(R / 0.05)));

    // em telas largas o aparelho fica à direita do texto; nas estreitas, acima dele
    const W = palco.clientWidth, H = palco.clientHeight, empilhado = W <= LARGURA_EMPILHADA, dpr = Math.min(devicePixelRatio, 2);
    if (!W || !H) return;
    if (canvas.width !== Math.floor(W * dpr) || canvas.height !== Math.floor(H * dpr)) { renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); }
    camera.aspect = W / H;
    const util = empilhado ? W / (H * 0.62) : W * 0.62 / H, folga = Math.max(empilhado ? 1.45 : 1, (empilhado ? 1.6 : 1.05) / util);
    const mira = new Vector3(s.des * 20, s.y, -95 * s.luz);
    if (f > 0) { // a vista do conjunto acompanha o giro dele; a câmera vai pelo caminho mais curto
      const giroGrupo = ponto.grupo.rotation.y / RAD, a = suave(aberto);
      const alvoCamera = vista.fechado[0].clone().lerp(vista.aberto[0], a).applyAxisAngle(new Vector3(0, 1, 0), ponto.grupo.rotation.y);
      mira.lerp(alvoCamera, f);
      s.az += ((((vista.az - giroGrupo - s.az) % 360) + 540) % 360 - 180) * f;
      s.el += (vista.el - s.el) * f; s.dist += (vista.fechado[1] + (vista.aberto[1] - vista.fechado[1]) * a - s.dist) * f;
    }
    const el = limitar(s.el + giroY, 2, 85) * RAD, az = (s.az + giroX) * RAD;
    camera.position.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).multiplyScalar(s.dist * folga).add(mira);
    camera.lookAt(mira);
    camera.setViewOffset(W, H, empilhado ? W * 0.17 * s.des : -W * 0.17, empilhado ? H * 0.17 : 0, W, H);
    renderer.render(cena, camera);
    // os contornos aparecem com o aparelho montado e parado: na abertura e no fim
    forcaContorno = (abertura < 1 ? 0 : Math.max(1 - suave(u / 0.3), suave((u - 3.85) / 0.15))) * (1 - limitar(foco * 3));
    const brilho = (d: Detalhe) => forcaContorno * (sobre === d ? 1 : 0.6);
    contorno.desenhar(cena, camera, W, H, dpr, [brilho("amostra"), brilho("braco")]);
    posicionarBotoes(forcaContorno, W);
    posicionarRotulos(abertura < 1 ? 0 : suave((s.des - 0.85) / 0.15), W, H);

    artigos.forEach((a, i) => {
      const d = u - i, chega = i === 0 ? 1 : suave((d + 0.3) / 0.22);
      const op = (1 - limitar(foco * 2)) * chega * (i === FIM ? 1 : 1 - suave((d - (i === 0 ? 0.15 : 0.5)) / 0.18));
      a.style.opacity = String(op); a.style.visibility = op < 0.02 ? "hidden" : "visible";
      a.style.setProperty("--desce", `${((1 - op) * (d < 0 ? 18 : -18)).toFixed(1)}px`);
    });
    for (const e of leiturasT) e.textContent = grau(s.th);
    leitura2T.textContent = grau(2 * s.th);
    for (const g of graficos) {
      g.linha?.setAttribute("d", curva(12, Math.max(12.01, s.th)));
      g.ponto.setAttribute("cx", String(graficoX(s.th))); g.ponto.setAttribute("cy", String(graficoY(R)));
    }

    antes = mexe ? agora : 0;
    if (mexe) pedir();
  }

  const fim = new AbortController(), opcoes = { signal: fim.signal }, passivo = { signal: fim.signal, passive: true };
  addEventListener("scroll", () => {
    const antesU = alvoU; lerRolagem();
    if (!pego && alvoU !== antesU) alvoX = alvoY = 0;
    // rolar a página é sair do detalhe
    if (detalhe && Math.abs(alvoU - uAoAbrir) > 0.12) { abrir(null); onDetalhe(null); }
    pedir();
  }, passivo);
  girar.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    pego = { x: e.clientX, y: e.clientY, gx: alvoX, gy: alvoY, andou: false }; girar.setPointerCapture(e.pointerId); girar.dataset.arrastando = "";
  }, opcoes);
  girar.addEventListener("pointermove", (e) => {
    if (!pego) {
      const novo = e.pointerType === "mouse" ? conjuntoSob(e) : null;
      if (novo !== sobre) { sobre = novo; girar.style.cursor = novo ? "pointer" : ""; pedir(); }
      return;
    }
    if (Math.hypot(e.clientX - pego.x, e.clientY - pego.y) > 5) pego.andou = true;
    alvoX = pego.gx + (e.clientX - pego.x) * 0.35; alvoY = limitar(pego.gy + (e.clientY - pego.y) * 0.25, -30, 50); pedir();
  }, opcoes);
  girar.addEventListener("pointerup", (e) => {
    if (!pego || pego.andou || detalhe) return;
    const d = conjuntoSob(e);
    if (d) { girar.style.cursor = ""; abrir(d); onDetalhe(d); }
  }, opcoes);
  for (const r of pontos) {
    const realcar = (d: Detalhe | null) => () => { sobre = d; pedir(); };
    for (const tipo of ["pointerenter", "focus"]) r.e.addEventListener(tipo, realcar(r.d), opcoes);
    for (const tipo of ["pointerleave", "blur"]) r.e.addEventListener(tipo, realcar(null), opcoes);
  }
  for (const tipo of ["pointerup", "pointercancel"] as const) girar.addEventListener(tipo, () => { pego = null; delete girar.dataset.arrastando; }, opcoes);

  const tema = new MutationObserver(pintar);
  tema.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  const tamanho = new ResizeObserver(() => { lerRolagem(); pedir(); });
  tamanho.observe(palco);
  const tela = new IntersectionObserver(([x]) => { visivel = x.isIntersecting; if (visivel) { lerRolagem(); pedir(); } });
  tela.observe(secao);

  // quem chega pelo topo vê o aparelho se montar; no meio da página, a cena já começa no lugar
  lerRolagem(); u = alvoU;
  if (!calmo.matches && u < 0.05) abertura = 0;
  pintar();

  return {
    angulo(graus) { thEscolhido = graus; pedir(); },
    idioma(valor) { ingles = valor; pedir(); },
    abrir,
    ajustar(novo) {
      ajuste = novo; alvoAjuste = 0; demo = novo && !calmo.matches ? 0 : 1;
      if (novo) { controle.min = String(AJUSTES[novo].min); controle.value = "0"; }
      pintar();
    },
    mover(x) { demo = 1; alvoAjuste = x; pedir(); },
    destruir() {
      fim.abort(); tema.disconnect(); tamanho.disconnect(); tela.disconnect();
      visivel = false; cancelAnimationFrame(quadro);
      cena.traverse((o) => {
        const m = o as Partial<Mesh>;
        m.geometry?.dispose(); for (const x of [m.material].flat() as (Material | undefined)[]) x?.dispose();
      });
      contorno.destruir(); ambiente.dispose(); sol.dispose(); renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
