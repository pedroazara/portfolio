import React, { useEffect, useId, useRef, useState } from "react";
import type { Language } from "../../lib/translations";
import { ArrowDown, Plus, X } from "lucide-react";
import { irAoConteudo } from "./irAoConteudo";
import LogoLumen from "./LogoLumen";
import { BREWSTER, curva, graficoX } from "./optica";
import type { Cena } from "./cena";
import type { Ajuste, Detalhe } from "./detalhes";
import "./cenaLumen.css";

interface CenaLumenProps {
  language: Language;
  /** Sem WebGL 2 ou sem o modelo: a página volta a mostrar a capa. */
  onFalha: () => void;
  /** O que some e o que entra ao ir para o conteúdo: o topo da página (com a cena) e o artigo. */
  topoRef: React.RefObject<HTMLElement | null>;
  leituraRef: React.RefObject<HTMLElement | null>;
}

// As peças nomeadas na vista desmontada; o código é o de `pecas.ts`.
const PECAS: [string, string, string][] = [
  ["bloco", "Porta-amostras", "Sample holder"], ["amostra", "Amostra", "Sample"],
  ["detector", "Fotodetector", "Photodetector"], ["braco", "Braço, 2θ", "Arm, 2θ"],
  ["portico", "Pórtico", "Gantry"], ["poliaBraco", "Polia do braço", "Arm pulley"],
  ["poliaAmostra", "Polia da amostra", "Sample pulley"], ["motor", "Motor NEMA 17", "NEMA 17 motor"], ["base", "Base", "Base"],
];

type Texto = [pt: string, en: string];
// O texto resume a seção 3.2 do artigo, que tem a explicação completa.
const DETALHES: Record<Detalhe, { nome: Texto; resumo: Texto; ajustes: { id: Ajuste; nome: Texto; texto: Texto }[] }> = {
  amostra: {
    nome: ["Porta-amostras", "Sample holder"],
    resumo: ["Segura a lâmina com a face no eixo de rotação e bem na vertical. Escolha um ajuste para ver o movimento.", "Holds the plate with its face on the rotation axis and vertical. Pick an adjustment to see it move."],
    ajustes: [
      { id: "posicao", nome: ["Frente e trás", "Back and forth"], texto: ["Um parafuso move o carro no trilho, 0,5 mm por volta, até a face da lâmina ficar sobre o eixo.", "A screw moves the carriage along the rail, 0.5 mm per turn, until the face of the plate sits on the axis."] },
      { id: "inclinacao", nome: ["Inclinação", "Tilt"], texto: ["O bloco gira num pino na altura do feixe, cerca de 1,4° por volta. Uma mola tira a folga.", "The block turns on a pin at beam height, about 1.4° per turn. A spring removes the play."] },
      { id: "grampo", nome: ["Grampo de mola", "Spring clamp"], texto: ["Puxe o botão, troque a lâmina e solte. Quem aperta o vidro é a mola, não a mão.", "Pull the knob, change the plate and let go. The spring clamps the glass, not your hand."] },
    ],
  },
  braco: {
    nome: ["Braço e detector", "Arm and detector"],
    resumo: ["Gira o dobro da amostra para o detector acompanhar o feixe refletido. Escolha um ajuste para ver o movimento.", "Turns twice as far as the sample so the detector follows the reflected beam. Pick an adjustment to see it move."],
    ajustes: [
      { id: "altura", nome: ["Altura", "Height"], texto: ["O botão de cima sobe e desce o detector, 0,7 mm por volta, num curso de 20 mm.", "The top knob moves the detector up and down, 0.7 mm per turn, over a 20 mm range."] },
      { id: "lateral", nome: ["Lateral", "Sideways"], texto: ["Outro botão desloca o detector até 3 mm para cada lado, para centralizar o feixe.", "Another knob shifts the detector up to 3 mm each way, to center the beam."] },
    ],
  },
};
const PREVIA = curva(0, 80);

/**
 * O LumeN em 3D no topo da página do projeto, movido pela rolagem.
 *
 * Aqui fica só o HTML e o texto. O desenho (three.js) está em `cena.ts`, num
 * pacote à parte que só esta página baixa, e escreve direto nos elementos
 * marcados com `data-*`: passar cada quadro pelo React seria caro à toa.
 */
export default function CenaLumen({ language, onFalha, topoRef, leituraRef }: CenaLumenProps) {
  const en = language === "en";
  const t = (pt: string, ingles: string) => (en ? ingles : pt);
  const secaoRef = useRef<HTMLElement>(null);
  const cenaRef = useRef<Cena | null>(null);
  const atual = useRef({ en, onFalha });
  atual.current = { en, onFalha };
  const [pronta, setPronta] = useState(false);
  const [angulo, setAngulo] = useState(Number(BREWSTER.toFixed(1)));

  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [ajuste, setAjuste] = useState<Ajuste | null>(null);
  const idAngulo = useId();
  const tituloRef = useRef<HTMLParagraphElement>(null);

  // `avisar` é falso quando foi a própria cena que abriu ou fechou (clique no aparelho, rolagem).
  const mostrar = (d: Detalhe | null, avisar = true) => {
    setDetalhe(d); setAjuste(null);
    if (avisar) cenaRef.current?.abrir(d);
  };
  const fechar = () => {
    const botao = detalhe && secaoRef.current?.querySelector<HTMLElement>(`[data-abrir="${detalhe}"]`);
    mostrar(null);
    // o botão só volta a aceitar foco quando reaparece
    if (botao) { botao.style.visibility = "visible"; botao.focus({ preventScroll: true }); }
  };
  const escolherAjuste = (a: Ajuste | null) => { setAjuste(a); cenaRef.current?.ajustar(a); };
  useEffect(() => { if (detalhe) tituloRef.current?.focus({ preventScroll: true }); }, [detalhe]);

  useEffect(() => {
    const controle = new AbortController();
    import("./cena")
      .then(({ criarCena }) => criarCena(secaoRef.current!, atual.current.en, controle.signal, (d) => mostrar(d, false)))
      .then((cena) => {
        if (controle.signal.aborted) return cena.destruir();
        cenaRef.current = cena;
        cena.idioma(atual.current.en);
        setPronta(true);
      })
      .catch((erro) => {
        if (controle.signal.aborted) return;
        console.warn("Cena 3D do LumeN:", erro);
        atual.current.onFalha();
      });
    return () => { controle.abort(); cenaRef.current?.destruir(); cenaRef.current = null; };
  }, []);

  useEffect(() => { cenaRef.current?.idioma(en); }, [en]);

  const grafico = (comTraco: boolean) => (
    <svg
      data-grafico viewBox="0 0 320 156" role="img" className="lumen3d-grafico"
      aria-label={t("Luz refletida por ângulo: cai a zero em 56,3 graus", "Reflected light by angle: drops to zero at 56.3 degrees")}
    >
      <line className="lumen3d-eixo" x1="8" x2="312" y1="132" y2="132" />
      <path className="lumen3d-previa" d={PREVIA} />
      <line className="lumen3d-brewster" x1={graficoX(BREWSTER)} x2={graficoX(BREWSTER)} y1="24" y2="132" />
      <text className="lumen3d-tb" x={graficoX(BREWSTER)} y="16" textAnchor="middle">{t("56,3°", "56.3°")}</text>
      <text x="8" y="16">{t("Luz refletida (teoria)", "Reflected light (theory)")}</text>
      <text x="8" y="151">0°</text>
      <text x="312" y="151" textAnchor="end">90°</text>
      {comTraco && <path data-medida className="lumen3d-medida" />}
      <circle data-ponto className="lumen3d-ponto" r="5" />
    </svg>
  );

  return (
    <section ref={secaoRef} className="lumen3d no-print" data-detalhe={detalhe || undefined} onKeyDown={(e) => { if (e.key === "Escape" && detalhe) fechar(); }} data-pronta={pronta || undefined} aria-label={t("O LumeN em 3D", "LumeN in 3D")}>
      <div className="lumen3d-palco">
        <div className="lumen3d-vista" aria-hidden="true">
          <canvas />
          <svg className="lumen3d-fios">
            {PECAS.map(([codigo]) => <g key={codigo} data-fio={codigo}><line /><circle r="3" /></g>)}
          </svg>
          <div className="lumen3d-rotulos">
            {PECAS.map(([codigo, pt, ingles]) => <span key={codigo} data-peca={codigo}>{t(pt, ingles)}</span>)}
          </div>
        </div>

        <button type="button" className="lumen3d-pular" onClick={() => { if (topoRef.current && leituraRef.current) void irAoConteudo(topoRef.current, leituraRef.current); }}>{t("Ir ao conteúdo", "Skip to content")}<ArrowDown aria-hidden="true" /></button>

        {(Object.keys(DETALHES) as Detalhe[]).map((d) => (
          <button key={d} type="button" data-abrir={d} className="lumen3d-abrir" onClick={() => mostrar(d)}>
            <Plus aria-hidden="true" />{t(...DETALHES[d].nome)}
          </button>
        ))}

        <div className="lumen3d-detalhe" hidden={!detalhe}>
          {detalhe && (
            <>
              <p ref={tituloRef} tabIndex={-1} className="lumen3d-titulo">{t(...DETALHES[detalhe].nome)}</p>
              <p>{t(...DETALHES[detalhe].resumo)}</p>
              <ul>
                {DETALHES[detalhe].ajustes.map((a) => (
                  <li key={a.id}>
                    <button type="button" aria-pressed={ajuste === a.id} onClick={() => escolherAjuste(a.id)}>{t(...a.nome)}</button>
                  </li>
                ))}
              </ul>
              <p className="lumen3d-explica" aria-live="polite">{ajuste && t(...DETALHES[detalhe].ajustes.find((a) => a.id === ajuste)!.texto)}</p>
            </>
          )}
          <label className="lumen3d-mover" hidden={!ajuste}>
            <span>{t("Mover", "Move")}</span>
            <input data-mover type="range" min="-1" max="1" step="0.01" defaultValue="0" onInput={(e) => cenaRef.current?.mover(Number(e.currentTarget.value))} />
          </label>
          <div className="lumen3d-acoes">
            {ajuste && <button type="button" onClick={() => escolherAjuste(null)}>{t("Separar as peças", "Take it apart")}</button>}
            <button type="button" onClick={fechar}><X aria-hidden="true" />{t("Fechar", "Close")}</button>
          </div>
        </div>

        <div className="lumen3d-textos">
          <div data-capitulo>
            <LogoLumen />
            <p>{t("Um goniômetro que mede o índice de refração de uma lâmina de vidro usando um motor só.", "A goniometer that measures the refractive index of a glass plate with a single motor.")}</p>
            <p className="lumen3d-dica">{t("Role para desmontar, arraste para girar ou clique num contorno para abrir.", "Scroll to take it apart, drag to turn it, or click an outline to open it.")}</p>
          </div>
          <div data-capitulo>
            <p className="lumen3d-titulo">{t("A estrutura sai da impressora 3D", "The structure is 3D printed")}</p>
            <p>{t("A amostra e o detector giram no mesmo centro. O eixo da amostra, de 8 mm, passa por dentro do rotor oco do braço.", "The sample and the detector turn around the same center. The 8 mm sample shaft runs through the arm's hollow rotor.")}</p>
          </div>
          <div data-capitulo>
            <p className="lumen3d-titulo">{t("Um motor, dois ângulos", "One motor, two angles")}</p>
            <p>{t("Duas correias saem da mesma polia. A maior gira a amostra; a menor gira o braço, que anda o dobro.", "Two belts leave the same pulley. The longer one turns the sample; the shorter one turns the arm, which moves twice as far.")}</p>
            <dl className="lumen3d-leitura">
              <div><dt>{t("Amostra, θ", "Sample, θ")}</dt><dd data-leitura="t" /></div>
              <div><dt>{t("Detector, 2θ", "Detector, 2θ")}</dt><dd data-leitura="2t" /></div>
            </dl>
          </div>
          <div data-capitulo>
            <p className="lumen3d-titulo">{t("O reflexo some em 56,3°", "The reflection vanishes at 56.3°")}</p>
            <p>{t("É o ângulo de Brewster. A tangente dele é o índice de refração do vidro: 1,50.", "This is Brewster's angle. Its tangent is the refractive index of the glass: 1.50.")}</p>
            {grafico(true)}
          </div>
          <div data-capitulo>
            <p className="lumen3d-titulo">{t("Agora gire você", "Now you turn it")}</p>
            <div className="lumen3d-angulo">
              <label htmlFor={idAngulo}>{t("Ângulo da amostra", "Sample angle")}</label>
              <output htmlFor={idAngulo} data-leitura="t" />
              <input
                id={idAngulo} type="range" min="10" max="80" step="0.1" value={angulo}
                onChange={(e) => { const v = Number(e.target.value); setAngulo(v); cenaRef.current?.angulo(v); }}
              />
            </div>
            {grafico(false)}
          </div>
        </div>
      </div>
    </section>
  );
}
