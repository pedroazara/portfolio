import React from "react";
import { Link } from "react-router-dom";
import { Check, Pencil } from "lucide-react";
import { kindLabel, type DailyUpdate } from "../../lib/dailyUpdates";
import type { AdminHabit } from "../../lib/adminToolsService";
import type { ScheduleStatus } from "../../lib/studyPlan";
import SessionRuler from "./SessionRuler";

export interface SideDeadline {
  id: string;
  title: string;
  /** "venceu 20 dez", "15 jan". */
  when: string;
  late: boolean;
  href: string;
}

interface QuietLineProps {
  tips: DailyUpdate[];
  notices: DailyUpdate[];
  /** Abre uma dica, ou todos os avisos de remarcação de uma vez. */
  onOpen: (updates: DailyUpdate[]) => void;
  habits: AdminHabit[];
  habitsDone: Set<string>;
  habitsPending: Set<string>;
  habitStreak?: (id: string) => number;
  onToggleHabit: (id: string) => void;
  onOpenHabits: () => void;
  /** Em outro dia os hábitos (que são de hoje) saem do painel. */
  showHabits?: boolean;
  /** "Sapê: 12 de 30 sessões", ou nulo sem plano. */
  sape: string | null;
  /** A situação de cada sessão, na ordem, para a régua. */
  sessionMarks?: ScheduleStatus[];
  sessionsDone?: number;
  sapeHref: string;
  deadlines?: SideDeadline[];
}

/**
 * A coluna ao lado da lista do dia: Estudo (a régua das 30 sessões),
 * Hábitos, Próximos prazos e as Dicas. Cada bloco é um rótulo mono com uma
 * régua fina, sem cartão. Nada aqui cobra: tudo é um toque.
 */
export default function QuietLine({
  tips,
  notices,
  onOpen,
  habits,
  habitsDone,
  habitsPending,
  habitStreak,
  onToggleHabit,
  onOpenHabits,
  showHabits = true,
  sape,
  sessionMarks = [],
  sessionsDone = 0,
  sapeHref,
  deadlines = [],
}: QuietLineProps) {
  return (
    <aside className="pn-side" aria-label="Ao lado do dia">
      {notices.length > 0 && (
        <div className="pn-side-group pn-side-notice">
          <button type="button" className="pn-flag pn-flag-button" onClick={() => onOpen(notices)}>
            Plano remarcado
          </button>
        </div>
      )}
      {sape && (
        <section className="pn-side-group" aria-labelledby="pn-side-estudo">
          <h2 id="pn-side-estudo" className="pn-kicker">
            Estudo
            {sessionMarks.length > 0 && (
              <span className="pn-kicker-aside" aria-hidden="true">
                {sessionsDone}/{sessionMarks.length}
              </span>
            )}
          </h2>
          {sessionMarks.length > 0 && <SessionRuler marks={sessionMarks} />}
          <Link className="pn-side-link" to={sapeHref}>
            {sape}
          </Link>
        </section>
      )}
      {showHabits && (
        <section className="pn-side-group" role="group" aria-label="Hábitos de hoje">
          <h2 className="pn-kicker">
            Hábitos
            {habits.length > 0 && (
              <button
                type="button"
                className="pn-kicker-aside pn-kicker-button"
                aria-label="Editar hábitos"
                title="Editar hábitos"
                onClick={onOpenHabits}
              >
                <Pencil size={14} aria-hidden="true" />
              </button>
            )}
          </h2>
          {habits.length > 0 ? (
            <div className="pn-side-habits">
              {habits.map((habit) => {
                const streak = habitStreak?.(habit.id) ?? 0;
                return (
                  <button
                    key={habit.id}
                    type="button"
                    className="pn-habit-chip"
                    aria-pressed={habitsDone.has(habit.id)}
                    disabled={habitsPending.has(habit.id)}
                    onClick={() => onToggleHabit(habit.id)}
                  >
                    <span className="pn-habit-box" aria-hidden="true">
                      {habitsDone.has(habit.id) && <Check size={10} strokeWidth={3} />}
                    </span>
                    {habit.name}
                    {streak > 1 && (
                      <span className="pn-habit-run" aria-hidden="true">
                        {streak}d
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <button type="button" className="pn-side-link" onClick={onOpenHabits}>
              Criar hábitos
            </button>
          )}
        </section>
      )}
      {deadlines.length > 0 && (
        <section className="pn-side-group" aria-labelledby="pn-side-prazos">
          <h2 id="pn-side-prazos" className="pn-kicker">
            Próximos prazos
          </h2>
          <ul className="pn-side-list">
            {deadlines.map((deadline) => (
              <li key={deadline.id}>
                <span className={deadline.late ? "pn-flag" : "pn-side-when pn-mono"}>{deadline.when}</span>
                <Link className="pn-side-item" to={deadline.href}>
                  {deadline.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tips.length > 0 && (
        <section className="pn-side-group" aria-labelledby="pn-side-dicas">
          <h2 id="pn-side-dicas" className="pn-kicker">
            Dicas do dia
          </h2>
          <ul className="pn-side-list">
            {tips.map((tip) => (
              <li key={tip.id}>
                <button
                  type="button"
                  className="pn-tip"
                  data-read={tip.read_at ? true : undefined}
                  onClick={() => onOpen([tip])}
                >
                  <span className="pn-tip-kind">
                    {kindLabel(tip.kind)}
                    <span className="pn-sr-only">:</span>
                  </span>{" "}
                  <span className="pn-tip-title">{tip.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
