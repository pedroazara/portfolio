import React from "react";
import { Link } from "react-router-dom";
import { kindLabel, type DailyUpdate } from "../../lib/dailyUpdates";
import type { AdminHabit } from "../../lib/adminToolsService";

interface QuietLineProps {
  tips: DailyUpdate[];
  notices: DailyUpdate[];
  /** Abre uma dica, ou todos os avisos de remarcação de uma vez. */
  onOpen: (updates: DailyUpdate[]) => void;
  habits: AdminHabit[];
  habitsDone: Set<string>;
  habitsPending: Set<string>;
  onToggleHabit: (id: string) => void;
  onOpenHabits: () => void;
  /** Em outro dia os hábitos (que são de hoje) saem da linha. */
  showHabits?: boolean;
  /** "Sapê: 12 de 30 sessões", ou nulo sem plano. */
  sape: string | null;
  /** Sessões feitas e o total, para a régua de marcas ao lado da linha. */
  sapeCount?: { done: number; total: number } | null;
  sapeHref: string;
}

/** Uma marca por sessão do plano: as feitas em violeta. */
function SessionTicks({ done, total }: { done: number; total: number }) {
  if (!total) return null;
  return (
    <span className="pn-ticks" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => (
        <span key={index} data-done={index < done || undefined} data-major={(index + 1) % 5 === 0 || undefined} />
      ))}
    </span>
  );
}

/**
 * A linha discreta embaixo da lista: a dica do dia, os hábitos de hoje, a
 * Sapê e o aviso de plano remarcado. Nada aqui cobra: tudo é um toque.
 */
export default function QuietLine({
  tips,
  notices,
  onOpen,
  habits,
  habitsDone,
  habitsPending,
  onToggleHabit,
  onOpenHabits,
  showHabits = true,
  sape,
  sapeCount,
  sapeHref,
}: QuietLineProps) {
  return (
    <div className="pn-quiet-line">
      {notices.length > 0 && (
        <div className="pn-quiet-group pn-quiet-notice">
          <span className="pn-quiet-label" aria-hidden="true">
            Aviso
          </span>
          <div className="pn-quiet-items">
            <button type="button" className="pn-quiet-link pn-quiet-strong" onClick={() => onOpen(notices)}>
              Plano remarcado
            </button>
          </div>
        </div>
      )}
      {tips.length > 0 && (
        <div className="pn-quiet-group">
          <span className="pn-quiet-label" aria-hidden="true">
            Dicas do dia
          </span>
          <div className="pn-quiet-items pn-quiet-tips">
            {tips.map((tip) => (
              <button
                key={tip.id}
                type="button"
                className="pn-quiet-link pn-tip"
                data-read={tip.read_at ? true : undefined}
                onClick={() => onOpen([tip])}
              >
                <span className="pn-tip-kind">
                  {kindLabel(tip.kind)}
                  <span className="pn-sr-only">:</span>
                </span>{" "}
                <span className="pn-tip-title">{tip.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {showHabits && (
      <div className="pn-quiet-group" role="group" aria-label="Hábitos de hoje">
        <span className="pn-quiet-label" aria-hidden="true">
          Hábitos
        </span>
        {habits.length > 0 ? (
          <div className="pn-quiet-items">
            {habits.map((habit) => (
              <button
                key={habit.id}
                type="button"
                className="pn-habit-chip"
                aria-pressed={habitsDone.has(habit.id)}
                disabled={habitsPending.has(habit.id)}
                onClick={() => onToggleHabit(habit.id)}
              >
                {habit.name}
              </button>
            ))}
            <button type="button" className="pn-quiet-link pn-quiet-edit" aria-label="Editar hábitos" onClick={onOpenHabits}>
              editar
            </button>
          </div>
        ) : (
          <div className="pn-quiet-items">
            <button type="button" className="pn-quiet-link pn-quiet-edit" onClick={onOpenHabits}>
              Criar hábitos
            </button>
          </div>
        )}
      </div>
      )}
      {sape && (
        <div className="pn-quiet-group">
          <span className="pn-quiet-label" aria-hidden="true">
            Estudo
          </span>
          <div className="pn-quiet-items pn-quiet-sape">
            <Link className="pn-quiet-link pn-mono-digits" to={sapeHref}>
              {sape}
            </Link>
            {sapeCount && <SessionTicks done={sapeCount.done} total={sapeCount.total} />}
          </div>
        </div>
      )}
    </div>
  );
}
