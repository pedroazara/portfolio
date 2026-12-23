import { useCallback, useEffect, useState } from "react";
import {
  ADMIN_WORKSPACE_CHANGED_EVENT,
  AdminHabit,
  listHabitLogs,
  listHabits,
  setHabitLog,
  todayKey,
} from "../lib/adminToolsService";
import { coalesce } from "../lib/coalesce";

/** Até onde a sequência é lida: além disso aparece como "60d". */
const HISTORY_DAYS = 60;

/** O dia `count` dias antes de `day` (AAAA-MM-DD). */
function dayBefore(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date - count)).toISOString().slice(0, 10);
}

/**
 * Hábitos de hoje para os chips do Hoje: a lista e o que já teve check-in
 * hoje, com marcar/desmarcar (`toggle` rejeita se a gravação falhar). Usa o mesmo dia local do
 * acompanhamento de hábitos e se atualiza quando o painel muda em outro lugar.
 */
export function useTodayHabits() {
  const [habits, setHabits] = useState<AdminHabit[]>([]);
  const [done, setDone] = useState<Set<string>>(() => new Set());
  /** Dias marcados antes de hoje, por hábito, para a sequência ("3d"). */
  const [history, setHistory] = useState<Map<string, Set<string>>>(() => new Map());
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [today, setToday] = useState(() => todayKey());

  const load = useCallback(async () => {
    const day = todayKey();
    setToday(day);
    try {
      const [list, logs] = await Promise.all([listHabits(), listHabitLogs(dayBefore(day, HISTORY_DAYS))]);
      setHabits(list);
      setDone(new Set(logs.filter((log) => log.log_date === day).map((log) => log.habit_id)));
      const past = new Map<string, Set<string>>();
      for (const log of logs) {
        if (log.log_date >= day) continue;
        const days = past.get(log.habit_id) ?? new Set<string>();
        days.add(log.log_date);
        past.set(log.habit_id, days);
      }
      setHistory(past);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    // Vários avisos seguidos (uma escrita em lote) viram uma leitura só.
    const changed = coalesce(refresh);
    window.addEventListener(ADMIN_WORKSPACE_CHANGED_EVENT, changed);
    const timer = window.setInterval(() => {
      if (todayKey() !== today) refresh();
    }, 60_000);
    return () => {
      changed.cancel();
      window.removeEventListener(ADMIN_WORKSPACE_CHANGED_EVENT, changed);
      window.clearInterval(timer);
    };
  }, [load, today]);

  const toggle = async (habitId: string) => {
    if (pending.has(habitId)) return;
    const wasDone = done.has(habitId);
    const flip = (current: Set<string>) => {
      const next = new Set(current);
      if (wasDone) next.delete(habitId);
      else next.add(habitId);
      return next;
    };
    setPending((current) => new Set(current).add(habitId));
    setDone(flip);
    try {
      await setHabitLog(habitId, today, !wasDone);
    } catch (err) {
      // Desfaz a marcação otimista.
      setDone((current) => {
        const next = new Set(current);
        if (wasDone) next.add(habitId);
        else next.delete(habitId);
        return next;
      });
      setError(err instanceof Error ? err.message : String(err));
      // Quem chamou mostra o aviso: o chip volta, mas não em silêncio.
      throw err;
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(habitId);
        return next;
      });
    }
  };

  /** Dias seguidos até hoje (hoje conta se marcado; senão vale até ontem). */
  const streak = (habitId: string): number => {
    const days = history.get(habitId);
    let count = done.has(habitId) ? 1 : 0;
    if (!days) return count;
    for (let back = 1; back <= HISTORY_DAYS; back++) {
      if (!days.has(dayBefore(today, back))) break;
      count++;
    }
    return count;
  };

  return { habits, done, pending, loading, error, toggle, reload: load, streak };
}

export type TodayHabitsState = ReturnType<typeof useTodayHabits>;
