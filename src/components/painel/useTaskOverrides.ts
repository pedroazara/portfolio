import { useCallback, useMemo, useState } from "react";
import type { AdminTask } from "../../lib/adminToolsService";
import { mergeTasks } from "../../lib/painelToday";
import type { TaskMove } from "../../lib/painelTasks";

/**
 * As tarefas do casco com as escritas desta tela por cima, até o banco
 * trazer uma versão igual ou mais nova (mesma regra do Hoje).
 */
export function useTaskOverrides(base: AdminTask[]) {
  const [overrides, setOverrides] = useState<Map<string, AdminTask>>(() => new Map());
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const tasks = useMemo(() => mergeTasks(base, overrides, removed), [base, overrides, removed]);

  /** Guarda a versão que o banco devolveu. */
  const keep = useCallback((task: AdminTask) => {
    setOverrides((current) => new Map(current).set(task.id, task));
    setRemoved((current) => {
      if (!current.has(task.id)) return current;
      const next = new Set(current);
      next.delete(task.id);
      return next;
    });
  }, []);

  /** Mostra já o movimento; `undo` volta ao que estava se a escrita falhar. */
  const preview = useCallback(
    (moves: TaskMove[], current: AdminTask[]) => {
      const now = new Date().toISOString();
      const before = new Map<string, AdminTask | undefined>();
      setOverrides((map) => {
        const next = new Map(map);
        for (const move of moves) {
          const task = current.find((item) => item.id === move.id);
          if (!task) continue;
          before.set(move.id, map.get(move.id));
          next.set(move.id, { ...task, status: move.status, position: move.position, updated_at: now });
        }
        return next;
      });
      return () =>
        setOverrides((map) => {
          const next = new Map(map);
          for (const [id, previous] of before) {
            if (previous) next.set(id, previous);
            else next.delete(id);
          }
          return next;
        });
    },
    [],
  );

  /** Some da tela (excluída aqui). */
  const drop = useCallback((id: string) => {
    setRemoved((current) => new Set(current).add(id));
  }, []);

  return { tasks, keep, preview, drop };
}
