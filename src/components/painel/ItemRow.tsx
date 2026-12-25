import React, { useState } from "react";
import { Check } from "lucide-react";

/**
 * Quem acabou de ser marcado: a linha feita costuma nascer de novo (sai da
 * lista dos pendentes e entra na dos feitos), então a marca fica aqui, pelo
 * nome, por um instante, e a linha nova faz o ✓ se desenhar.
 */
const justToggled = new Map<string, number>();
const JUST_MS = 2500;

interface ItemRowProps {
  done?: boolean;
  /** Sem `onToggle` a linha não tem ○ (compromisso, prazo): a coluna fica vazia. */
  onToggle?: () => void;
  /** "Concluir Sessão 7 · Condutância", "Desmarcar …". */
  toggleLabel?: string;
  busy?: boolean;
  /**
   * A coluna de hora, fixa: "09:00", "dia", "1h30", "—". Leva à esquerda a
   * barra do tipo (a mesma do calendário). Sem ela a linha não tem a coluna.
   */
  time?: React.ReactNode;
  /** A coluna de hora no acento (o "hoje" do plano). */
  timeAccent?: boolean;
  /**
   * "end": a hora vai para a direita, em mono, e à esquerda fica só a barra
   * do tipo — todo título começa no mesmo x. É a lista do dia, que está em
   * ordem de fazer e não de horário. `timeEnd` é o fim ("–15:30"), que sai
   * no estreito.
   * "lead": a linha do tempo do dia — a hora fica na coluna do ○ (que um
   * compromisso não tem), centrada como os círculos, com o fim embaixo
   * (`timeEnd`, sem traço); a barra do tipo vira o ponto na régua.
   */
  timeAt?: "start" | "end" | "lead";
  timeEnd?: string;
  title: React.ReactNode;
  /** Etiqueta na mesma linha do título: "atrasada · seg 21". */
  flag?: React.ReactNode;
  /** Segunda linha discreta, só quando existe. */
  sub?: React.ReactNode;
  /** Etiqueta à direita: nome curto do projeto. */
  meta?: string;
  /** Nome completo do projeto, para o title da etiqueta. */
  metaTitle?: string;
  /** Número discreto à direita, em mono: a duração no plano ("1h30"). */
  aside?: string;
  /** Botões à direita (o Data): com mouse, por cima da etiqueta, ao apontar. */
  actions?: React.ReactNode;
  /** Texto extra embaixo do título (os detalhes de uma leitura). */
  children?: React.ReactNode;
  late?: boolean;
  /** Estudo, compromisso, tarefa ou prazo: a cor da barra da coluna de hora. */
  kind?: string;
  /** "doing": o ○ vira ◐. */
  status?: "doing";
  /** Apagada: o compromisso de hoje que já acabou. */
  dim?: boolean;
  /** Na linha do tempo de hoje: já passou, está acontecendo ou vem depois. */
  tempo?: "passou" | "agora" | "vem";
}

/**
 * Uma linha da lista do dia e do plano, em grade fixa: ○ | hora | título |
 * etiqueta (no plano); na lista do dia, ○ | barra | título | etiqueta | hora;
 * na linha do tempo, hora | ponto na régua | título. O ○ é o único controle
 * de concluir; em andamento é ◐, feito é ✓. O nome do botão diz o que ele faz ("Concluir …"/"Desmarcar …").
 */
export default function ItemRow({
  done = false,
  onToggle,
  toggleLabel,
  busy = false,
  time,
  timeAccent = false,
  timeAt = "start",
  timeEnd,
  title,
  flag,
  sub,
  meta,
  metaTitle,
  aside,
  actions,
  children,
  late = false,
  kind,
  status,
  dim = false,
  tempo,
}: ItemRowProps) {
  const name = toggleLabel?.replace(/^(Concluir|Desmarcar) /, "");
  // Lido uma vez, ao nascer: a animação não volta a cada nova renderização.
  const [fresh] = useState(() => Boolean(name && (justToggled.get(name) ?? 0) > Date.now() - JUST_MS));
  const [toggledHere, setToggledHere] = useState(false);
  const check = (
    <button
      type="button"
      className="pn-check"
      aria-label={toggleLabel}
      aria-busy={busy || undefined}
      // aria-disabled em vez de disabled: o foco fica no botão enquanto grava.
      aria-disabled={busy || undefined}
      onClick={() => {
        if (busy) return;
        if (name) {
          const now = Date.now();
          justToggled.forEach((at, key) => at < now - JUST_MS && justToggled.delete(key));
          justToggled.set(name, now);
        }
        setToggledHere(true);
        onToggle();
      }}
    >
      <span className="pn-check-mark" aria-hidden="true">
        {done && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );
  return (
    <li
      className="pn-item pn-row"
      data-done={done || undefined}
      data-just-done={(done && (fresh || toggledHere)) || undefined}
      data-late={late || undefined}
      data-kind={kind}
      data-status={!done && status ? status : undefined}
      data-timed={time !== undefined || undefined}
      data-dim={dim || undefined}
      data-lead={timeAt === "lead" || undefined}
      data-tempo={tempo}
    >
      {timeAt === "lead" ? (
        <span className="pn-row-lead pn-mono">
          <span className="pn-row-hora">{time}</span>
          {timeEnd && <span className="pn-row-hora pn-row-hora-fim">{timeEnd}</span>}
        </span>
      ) : onToggle ? (
        check
      ) : (
        <span className="pn-check pn-check-none" aria-hidden="true" />
      )}
      {time !== undefined &&
        (timeAt !== "start" ? (
          <span className="pn-row-time pn-row-bar" aria-hidden="true" />
        ) : (
          <span className="pn-row-time pn-mono" data-accent={timeAccent || undefined}>
            {time}
          </span>
        ))}
      {/* Tarefa com horário reservado: a hora ocupa a coluna do ○, que vem junto do título. */}
      {timeAt === "lead" && onToggle && check}
      <div className="pn-item-body">
        <div className="pn-item-line">
          <span className="pn-item-title">{title}</span>
          {/* O ◐ diz "em andamento" à vista; o leitor de tela ouve a palavra. */}
          {!done && status === "doing" && <span className="pn-sr-only">fazendo</span>}
          {flag && <span className="pn-item-flag">{flag}</span>}
        </div>
        {sub && <div className="pn-item-sub">{sub}</div>}
        {children}
      </div>
      {meta && (
        <span className="pn-item-meta pn-pill" title={metaTitle && metaTitle !== meta ? metaTitle : undefined}>
          {meta}
        </span>
      )}
      {aside && <span className="pn-item-aside pn-mono">{aside}</span>}
      {timeAt === "end" && time && (
        <span className="pn-item-when pn-mono">
          {time}
          {timeEnd && <span className="pn-item-when-end">{timeEnd}</span>}
        </span>
      )}
      {actions && <div className="pn-item-actions">{actions}</div>}
    </li>
  );
}
