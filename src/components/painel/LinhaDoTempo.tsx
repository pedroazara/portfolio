import React, { useLayoutEffect, useMemo, useRef } from "react";
import type { CalendarEntry } from "../../lib/painelCalendar";
import {
  estadoNoTempo,
  horaDe,
  posicaoDaBarra,
  yDaBarra,
  type EstadoNoTempo,
  type GeometriaDaLinha,
  type ItemComHora,
} from "../../lib/painelTempo";
import { useNowMinutes } from "./useNow";

/** Uma hora da régua some quando o rótulo de agora passa por cima dela (como no calendário do iPhone). */
const COBRE_PX = 12;
/** Um intervalo livre longo abre um pouco de espaço entre as linhas (até 18 px): a barra tem onde descer. */
const folgaPx = (minutos: number) => Math.round(Math.max(0, Math.min(18, ((minutos - 30) / 60) * 6)));

interface LinhaDoTempoProps {
  /** Compromissos de dia inteiro e prazos: no topo, com "dia" na coluna das horas. */
  diaInteiro: CalendarEntry[];
  /** Os compromissos com hora, em ordem: a linha do tempo. */
  comHora: ItemComHora[];
  /** Só no dia de hoje há barra de agora e o que já passou fica apagado. */
  hoje: boolean;
  render: (entry: CalendarEntry, tempo?: EstadoNoTempo) => React.ReactNode;
}

/**
 * A parte da lista do dia que tem hora, que é a própria linha do tempo: as
 * horas em mono à esquerda, uma régua fina com um ponto por compromisso e,
 * no dia de hoje, a barra de agora entre os itens na proporção do tempo (o
 * compromisso que está acontecendo é cortado na fração já decorrida). O que
 * já passou fica acima da barra, apagado. A barra desce sozinha: o relógio
 * é lido aqui, e a cada minuto só a barra (por transform) e o estado das
 * poucas linhas com hora mudam — o resto da lista não se refaz.
 */
export default function LinhaDoTempo(props: LinhaDoTempoProps) {
  // O relógio só existe no dia de hoje (outro dia não anda de minuto em minuto).
  return props.hoje ? <ComRelogio {...props} /> : <Linhas {...props} now={null} />;
}

function ComRelogio(props: LinhaDoTempoProps) {
  const now = useNowMinutes();
  return <Linhas {...props} now={now} />;
}

function Linhas({ diaInteiro, comHora, render, now }: LinhaDoTempoProps & { now: number | null }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const reguaRef = useRef<HTMLSpanElement>(null);
  const passouRef = useRef<HTMLSpanElement>(null);
  const barraRef = useRef<HTMLDivElement>(null);
  const posicionada = useRef(false);
  const estados = comHora.map((item) => estadoNoTempo(item, now));
  const chave = estados.join();
  const horarios = useMemo(() => comHora.map(({ inicio, fim }) => ({ inicio, fim })), [comHora]);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || !comHora.length) return;
    const place = () => {
      const rows = Array.from(box.querySelectorAll<HTMLElement>(":scope > .pn-list > li[data-tempo]"));
      if (!rows.length) return;
      // O tempo livre entre um compromisso e o próximo vira um respiro proporcional.
      let fimAnterior = -Infinity;
      rows.forEach((row, index) => {
        const item = comHora[index];
        if (!item) return;
        const folga = index === 0 ? 0 : folgaPx(item.inicio - fimAnterior);
        row.style.marginTop = folga ? `${folga}px` : "";
        fimAnterior = Math.max(fimAnterior, item.fim);
      });
      // offsetTop, não getBoundingClientRect: o painel que surge está em escala.
      const horas = rows.map((row) => Array.from(row.querySelectorAll<HTMLElement>(".pn-row-hora")));
      const linhas: GeometriaDaLinha[] = rows.map((row, index) => {
        const hora = horas[index][0];
        return {
          topo: row.offsetTop,
          base: row.offsetTop + row.offsetHeight,
          ponto: row.offsetTop + (hora ? hora.offsetTop + hora.offsetHeight / 2 : 22),
        };
      });
      const topo = linhas[0].topo;
      const fim = linhas[linhas.length - 1].base;
      const regua = reguaRef.current;
      if (regua) {
        regua.style.top = `${topo}px`;
        regua.style.height = `${fim - topo}px`;
      }
      const barra = barraRef.current;
      if (now === null || !barra) return;
      const posicao = posicaoDaBarra(horarios, now);
      if (!posicao) return;
      const y = yDaBarra(posicao, linhas);
      // Na primeira vez a barra nasce no lugar; depois desliza (o transition do CSS).
      if (!posicionada.current) barra.style.transition = "none";
      barra.style.transform = `translateY(${y.toFixed(1)}px)`;
      barra.dataset.y = y.toFixed(1);
      if (!posicionada.current) {
        void barra.offsetHeight;
        barra.style.transition = "";
        posicionada.current = true;
      }
      const passou = passouRef.current;
      if (passou) {
        passou.style.top = `${topo}px`;
        passou.style.height = `${fim - topo}px`;
        passou.style.transform = `scaleY(${Math.max(0, Math.min(1, (y - topo) / Math.max(1, fim - topo))).toFixed(4)})`;
      }
      horas.forEach((list, index) =>
        list.forEach((hora) => {
          const centro = linhas[index].topo + hora.offsetTop + hora.offsetHeight / 2;
          hora.toggleAttribute("data-coberta", Math.abs(centro - y) < COBRE_PX);
        }),
      );
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    return () => observer.disconnect();
    // `chave`: o estado das linhas muda a altura delas (a que passou fica mais baixa).
  }, [now, horarios, comHora, chave]);

  if (!diaInteiro.length && !comHora.length) return null;
  const hoje = now !== null;
  return (
    <div className="pn-tempo" ref={boxRef} data-hoje={hoje || undefined}>
      <ul className="pn-list">
        {diaInteiro.map((entry) => render(entry))}
        {comHora.map(({ entry }, index) => render(entry, hoje ? estados[index] : "vem"))}
      </ul>
      {comHora.length > 0 && (
        <>
          <span className="pn-tempo-regua" ref={reguaRef} aria-hidden="true" />
          {hoje && <span className="pn-tempo-passou" ref={passouRef} aria-hidden="true" />}
        </>
      )}
      {hoje && comHora.length > 0 && (
        <div className="pn-agora" ref={barraRef} aria-hidden="true">
          <span className="pn-agora-linha">
            <span className="pn-agora-brilho" />
          </span>
          <span className="pn-agora-ponto" />
          <span className="pn-agora-hora pn-mono">{horaDe(now)}</span>
        </div>
      )}
    </div>
  );
}
