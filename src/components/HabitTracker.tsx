import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, MoreHorizontal } from "lucide-react";
import ConfirmDialog from "./painel/ConfirmDialog";
import Menu from "./painel/Menu";
import {
  AdminHabit,
  AdminHabitLog,
  listHabits,
  createHabit,
  deleteHabit,
  listHabitLogs,
  setHabitLog,
  todayKey,
} from "../lib/adminToolsService";

/** Quantos dias cada hábito mostra: a última semana, terminando hoje. */
const DAYS_SHOWN = 7;

function recentDays(today: string, count: number): string[] {
  const now = new Date(`${today}T12:00:00`);
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(now);
    day.setDate(now.getDate() - count + index + 1);
    return todayKey(day);
  });
}

/** A sequência vale até ontem enquanto hoje não foi marcado; o número para em 365. */
function streakOf(marked: Set<string>, today: string): number {
  const now = new Date(`${today}T12:00:00`);
  const start = marked.has(today) ? 0 : 1;
  let streak = 0;
  for (let index = start; index < start + 365; index++) {
    const day = new Date(now);
    day.setDate(now.getDate() - index);
    if (!marked.has(todayKey(day))) break;
    streak++;
  }
  return streak;
}

function habitStart(habit: AdminHabit): string {
  const created = new Date(habit.created_at);
  return Number.isNaN(created.getTime()) ? "1970-01-01" : todayKey(created);
}

const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** "qui 17": três letras e o número, para não confundir os dois "q" e os três "s". */
const dayHeader = (day: string) => {
  const date = new Date(`${day}T12:00:00`);
  return { weekday: WEEKDAY_SHORT[date.getDay()], number: date.getDate() };
};
const dateLabel = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });

/**
 * Os hábitos, no diálogo aberto pelo "editar" do Hoje: o campo "+ Hábito",
 * uma linha por hábito com os últimos 7 dias em círculos (o de hoje com o
 * acento) e "N dias seguidos" em cinza. Excluir fica no menu ⋯.
 */
export default function HabitTracker() {
  const [habits, setHabits] = useState<AdminHabit[]>([]);
  const [logs, setLogs] = useState<AdminHabitLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newHabit, setNewHabit] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<AdminHabit | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [today, setToday] = useState(() => todayKey());
  const pendingWrites = useRef(new Set<string>());
  const creating = useRef(false);
  const deleting = useRef<string | null>(null);
  const days = useMemo(() => recentDays(today, DAYS_SHOWN), [today]);
  const historyStart = useMemo(() => recentDays(today, 366)[0], [today]);

  const loadHabits = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [habitList, logList] = await Promise.all([listHabits(), listHabitLogs(historyStart)]);
      setHabits(habitList);
      setLogs(logList);
    } catch (err) {
      setError((err as Error).message || "Os hábitos não carregaram.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayKey()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    void loadHabits();
  }, [historyStart]);

  const markedByHabit = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const log of logs) {
      if (!map.has(log.habit_id)) map.set(log.habit_id, new Set());
      map.get(log.habit_id)!.add(log.log_date);
    }
    return map;
  }, [logs]);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = newHabit.trim();
    if (!name || creating.current) return;
    creating.current = true;
    setIsCreating(true);
    setError(null);
    try {
      const created = await createHabit(name);
      setHabits((prev) => [...prev, created]);
      setNewHabit("");
    } catch (err) {
      setError((err as Error).message || "Não deu para criar o hábito. Tente de novo.");
    } finally {
      creating.current = false;
      setIsCreating(false);
    }
  };

  const toggle = async (habit: AdminHabit, day: string) => {
    const key = `${habit.id}:${day}`;
    if (pendingWrites.current.has(key) || deleting.current === habit.id || day > today || day < habitStart(habit))
      return;
    const isMarked = markedByHabit.get(habit.id)?.has(day) ?? false;
    pendingWrites.current.add(key);
    setPending(new Set(pendingWrites.current));
    setError(null);
    setLogs((prev) =>
      isMarked
        ? prev.filter((log) => !(log.habit_id === habit.id && log.log_date === day))
        : [...prev, { habit_id: habit.id, log_date: day }],
    );
    try {
      await setHabitLog(habit.id, day, !isMarked);
    } catch (err) {
      setError((err as Error).message || "Não deu para marcar o dia. Tente de novo.");
      setLogs((prev) => {
        const withoutDay = prev.filter((log) => !(log.habit_id === habit.id && log.log_date === day));
        return isMarked ? [...withoutDay, { habit_id: habit.id, log_date: day }] : withoutDay;
      });
    } finally {
      pendingWrites.current.delete(key);
      setPending(new Set(pendingWrites.current));
    }
  };

  const confirmDelete = async () => {
    if (
      !pendingDelete ||
      deleting.current ||
      [...pendingWrites.current].some((key) => key.startsWith(`${pendingDelete.id}:`))
    )
      return;
    const id = pendingDelete.id;
    deleting.current = id;
    setDeletingId(id);
    setPendingDelete(null);
    setError(null);
    try {
      await deleteHabit(id);
      setHabits((prev) => prev.filter((habit) => habit.id !== id));
      setLogs((prev) => prev.filter((log) => log.habit_id !== id));
    } catch (err) {
      setError((err as Error).message || "Não deu para excluir o hábito. Tente de novo.");
    } finally {
      deleting.current = null;
      setDeletingId(null);
    }
  };

  if (isLoading)
    return (
      <p className="pn-quiet" role="status">
        Carregando…
      </p>
    );

  return (
    <div className="pn-habits">
      <form className="pn-add" onSubmit={handleCreate}>
        <input
          aria-label="Nome do novo hábito"
          placeholder="+ Hábito"
          value={newHabit}
          maxLength={200}
          autoComplete="off"
          enterKeyHint="done"
          aria-busy={isCreating || undefined}
          onChange={(event) => setNewHabit(event.target.value)}
        />
      </form>

      {error && (
        <p role="alert" className="pn-error">
          {error}{" "}
          <button
            type="button"
            className="pn-link"
            onClick={() => void loadHabits()}
            disabled={isCreating || pending.size > 0 || Boolean(deletingId)}
          >
            Tentar de novo
          </button>
        </p>
      )}

      {habits.length === 0 ? (
        <p className="pn-quiet">Nenhum hábito.</p>
      ) : (
        <div className="pn-habit-table">
          {/* As iniciais dos dias, uma vez só, alinhadas com os círculos. */}
          <div className="pn-habit-row pn-habit-head" aria-hidden="true">
            <span className="pn-habit-name" />
            <span className="pn-habit-days">
              {days.map((day) => (
                <span key={day} className="pn-habit-day" data-today={day === today || undefined}>
                  <span>{dayHeader(day).weekday}</span>
                  <span className="pn-habit-day-num">{dayHeader(day).number}</span>
                </span>
              ))}
            </span>
            <span className="pn-habit-more" />
          </div>
          <ul className="pn-list">
            {habits.map((habit) => {
              const marked = markedByHabit.get(habit.id) ?? new Set<string>();
              const start = habitStart(habit);
              const streak = streakOf(marked, today);
              const busy = deletingId === habit.id;
              const hasPending = [...pending].some((key) => key.startsWith(`${habit.id}:`));
              return (
                <li key={habit.id} className="pn-habit-row">
                  <span className="pn-habit-name">
                    <span className="pn-habit-title">{habit.name}</span>
                    {streak > 0 && (
                      <span className="pn-habit-streak">
                        {streak}
                        {streak === 365 ? "+" : ""} {streak === 1 ? "dia seguido" : "dias seguidos"}
                      </span>
                    )}
                  </span>
                  <span className="pn-habit-days">
                    {days.map((day) => {
                      const isMarked = marked.has(day);
                      const notStarted = day < start;
                      const name = dateLabel.format(new Date(`${day}T12:00:00`));
                      return (
                        <button
                          key={day}
                          type="button"
                          className="pn-habit-mark"
                          data-today={day === today || undefined}
                          data-done={isMarked || undefined}
                          aria-label={`${habit.name}, ${name}${notStarted ? ", antes da criação" : ""}`}
                          aria-pressed={isMarked}
                          aria-busy={pending.has(`${habit.id}:${day}`) || undefined}
                          disabled={busy || notStarted}
                          onClick={() => void toggle(habit, day)}
                        >
                          <span className="pn-check-mark" aria-hidden="true">
                            {isMarked && <Check size={12} strokeWidth={3} />}
                          </span>
                        </button>
                      );
                    })}
                  </span>
                  <span className="pn-habit-more">
                    <Menu
                      label={`Mais ações: ${habit.name}`}
                      buttonClassName="pn-icon-button"
                      disabled={busy || hasPending || Boolean(deletingId)}
                      items={[{ label: "Excluir", onSelect: () => setPendingDelete(habit) }]}
                    >
                      <MoreHorizontal size={16} aria-hidden="true" />
                    </Menu>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {pendingDelete && (
        <ConfirmDialog
          title="Excluir hábito?"
          confirmLabel="Excluir"
          danger
          onConfirm={confirmDelete}
          onClose={() => setPendingDelete(null)}
        >
          <p>“{pendingDelete.name}” e todo o histórico dele saem de vez.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
