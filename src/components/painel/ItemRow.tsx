import React from "react";
import { Check } from "lucide-react";

interface ItemRowProps {
  done?: boolean;
  /** Sem `onToggle` a linha não tem ○ (compromisso, prazo): só um espaço do mesmo tamanho. */
  onToggle?: () => void;
  /** "Concluir Sessão 7 · Condutância", "Desmarcar …". */
  toggleLabel?: string;
  busy?: boolean;
  /** Antes do título: a hora do compromisso. */
  lead?: React.ReactNode;
  title: React.ReactNode;
  /** Segunda linha discreta: "atrasada · era de ter 22", "fazendo". */
  sub?: React.ReactNode;
  /** Palavra cinza à direita: "1h30", "Google", nome do projeto. */
  meta?: string;
  /** Botões à direita (o Data). */
  actions?: React.ReactNode;
  /** Texto extra embaixo do título (os detalhes de uma leitura). */
  children?: React.ReactNode;
  late?: boolean;
  /** Estudo, compromisso, tarefa ou prazo: o marcador da linha sem ○. */
  kind?: string;
}

/**
 * Uma linha da lista do dia e do plano. O ○ à esquerda é o único controle
 * de concluir; feito, vira ✓ e o texto fica cinza. O nome do botão diz o
 * que ele faz ("Concluir …"/"Desmarcar …"), sem aria-pressed por cima.
 */
export default function ItemRow({
  done = false,
  onToggle,
  toggleLabel,
  busy = false,
  lead,
  title,
  sub,
  meta,
  actions,
  children,
  late = false,
  kind,
}: ItemRowProps) {
  return (
    <li className="pn-item" data-done={done || undefined} data-late={late || undefined} data-kind={kind}>
      {onToggle ? (
        <button
          type="button"
          className="pn-check"
          aria-label={toggleLabel}
          aria-busy={busy || undefined}
          // aria-disabled em vez de disabled: o foco fica no botão enquanto grava.
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onToggle();
          }}
        >
          <span className="pn-check-mark" aria-hidden="true">
            {done && <Check size={12} strokeWidth={3} />}
          </span>
        </button>
      ) : (
        <span className="pn-check pn-check-none" aria-hidden="true" />
      )}
      <div className="pn-item-body">
        <div className="pn-item-line">
          {lead && <span className="pn-item-lead pn-mono">{lead}</span>}
          <span className="pn-item-title">{title}</span>
        </div>
        {sub && <div className="pn-item-sub">{sub}</div>}
        {children}
      </div>
      {meta && <span className={`pn-item-meta${/^\d/.test(meta) ? " pn-mono" : ""}`}>{meta}</span>}
      {actions && <div className="pn-item-actions">{actions}</div>}
    </li>
  );
}
