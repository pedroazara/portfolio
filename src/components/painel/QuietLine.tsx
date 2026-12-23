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
  /** "Sapê: 12/30 · 8 dias de reserva", ou nulo sem plano. */
  sape: string | null;
  sapeHref: string;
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
  sape,
  sapeHref,
}: QuietLineProps) {
  return (
    <div className="pn-quiet-line">
      {tips.length > 0 && (
        <div className="pn-quiet-group">
          {tips.map((tip) => (
            <button
              key={tip.id}
              type="button"
              className="pn-quiet-link"
              data-read={tip.read_at ? true : undefined}
              onClick={() => onOpen([tip])}
            >
              {kindLabel(tip.kind)}: {tip.title}
            </button>
          ))}
        </div>
      )}
      <div className="pn-quiet-group" role="group" aria-label="Hábitos de hoje">
        {habits.length > 0 ? (
          <>
            <span className="pn-quiet-label" aria-hidden="true">
              Hábitos
            </span>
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
            <button type="button" className="pn-quiet-link" aria-label="Editar hábitos" onClick={onOpenHabits}>
              editar
            </button>
          </>
        ) : (
          <button type="button" className="pn-quiet-link" onClick={onOpenHabits}>
            Hábitos
          </button>
        )}
      </div>
      {sape && (
        <div className="pn-quiet-group">
          <Link className="pn-quiet-link pn-mono-digits" to={sapeHref}>
            {sape}
          </Link>
        </div>
      )}
      {notices.length > 0 && (
        <div className="pn-quiet-group">
          <button type="button" className="pn-quiet-link pn-quiet-strong" onClick={() => onOpen(notices)}>
            Plano remarcado
          </button>
        </div>
      )}
    </div>
  );
}
