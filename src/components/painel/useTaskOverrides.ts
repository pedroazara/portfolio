import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  // As criadas nesta tela entram mesmo sem par no banco; as outras, não
  // (uma tarefa apagada em outro lugar some, em vez de virar fantasma).
  const [created, setCreated] = useState<Set<string>>(() => new Set());
  const baseIds = useRef(new Set<string>());
  baseIds.current = new Set(base.map((task) => task.id));
  // Quando o banco já traz a criada, ela deixa de ser "criada aqui": se um
  // agente a apagar depois, ela some como as outras.
  useEffect(() => {
    setCreated((current) => {
      if (!current.size) return current;
      const ids = new Set(base.map((task) => task.id));
      const next = new Set([...current].filter((id) => !ids.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [base]);
  const tasks = useMemo(() => mergeTasks(base, overrides, removed, created), [base, overrides, removed, created]);
  const overridesRef = useRef(overrides);
  overridesRef.current = overrides;

  /** Guarda a versão que o banco devolveu. */
  const keep = useCallback((task: AdminTask) => {
    if (!baseIds.current.has(task.id)) {
      setCreated((current) => (current.has(task.id) ? current : new Set(current).add(task.id)));
    }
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
      // O que havia antes, lido fora do atualizador (que deve ser puro: o
      // StrictMode o roda duas vezes).
      const before = new Map<string, AdminTask | undefined>();
      for (const move of moves) {
        if (current.some((item) => item.id === move.id)) before.set(move.id, overridesRef.current.get(move.id));
      }
      setOverrides((map) => {
        const next = new Map(map);
        for (const move of moves) {
          const task = current.find((item) => item.id === move.id);
          if (!task) continue;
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
