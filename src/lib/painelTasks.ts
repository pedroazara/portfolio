import type { AdminTask, TaskStatus } from "./adminToolsService";

/**
 * Regras puras do quadro de tarefas (Ideias) e das tarefas de projeto.
 * Nada aqui grava: as telas aplicam o resultado.
 */

export const TASK_ORDER: TaskStatus[] = ["todo", "doing", "done"];

/** Próxima posição livre no fim de uma coluna. */
export function nextPosition(tasks: AdminTask[], status: TaskStatus): number {
  return tasks.filter((task) => task.status === status).reduce((max, task) => Math.max(max, task.position + 1), 0);
}

/** A coluna, na ordem do quadro. */
export function columnTasks(tasks: AdminTask[], status: TaskStatus): AdminTask[] {
  return tasks
    .filter((task) => task.status === status)
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
}

/** As feitas mais recentes primeiro, para a seção recolhida "Feitas". */
export function recentDone(tasks: AdminTask[], limit = 20): AdminTask[] {
  return tasks
    .filter((task) => task.status === "done")
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.position - a.position)
    .slice(0, limit);
}

export interface TaskMove {
  id: string;
  status: TaskStatus;
  position: number;
}

/** Mudar de coluna pelas setas ou pelo ○: só o cartão movido, no fim da coluna nova. */
export function moveTo(tasks: AdminTask[], task: AdminTask, status: TaskStatus): TaskMove {
  return { id: task.id, status, position: nextPosition(tasks.filter((item) => item.id !== task.id), status) };
}

function statusOf(id: string, tasks: AdminTask[]): TaskStatus | undefined {
  if (id.startsWith("column:")) return TASK_ORDER.find((status) => id === `column:${status}`);
  return tasks.find((task) => task.id === id)?.status;
}

/**
 * O que gravar quando um cartão é solto em `overId` (outro cartão ou
 * `column:<status>`). A coluna Feitas nunca é renumerada: soltar nela grava
 * só o cartão movido, no fim, e reordenar dentro dela não faz nada. Cada
 * escrita muda o `updated_at`, e regravar feitas antigas as faria parecer
 * concluídas hoje.
 */
export function planDrop(tasks: AdminTask[], activeId: string, overId: string): TaskMove[] {
  if (activeId === overId) return [];
  const item = tasks.find((task) => task.id === activeId);
  const source = statusOf(activeId, tasks);
  const target = statusOf(overId, tasks);
  if (!item || !source || !target) return [];
  if (target === "done") return source === "done" ? [] : [moveTo(tasks, item, "done")];

  const columns = new Map<TaskStatus, AdminTask[]>(
    (["todo", "doing"] as TaskStatus[]).map((status) => [status, columnTasks(tasks, status)]),
  );
  const targetList = columns.get(target)!;
  const sourceIndex = source === target ? targetList.findIndex((task) => task.id === activeId) : -1;
  const overIndex = targetList.findIndex((task) => task.id === overId);
  if (source !== "done") columns.set(source, columns.get(source)!.filter((task) => task.id !== activeId));
  const list = columns.get(target)!;
  let insert = list.length;
  if (overIndex !== -1) {
    insert = list.findIndex((task) => task.id === overId);
    if (sourceIndex !== -1 && sourceIndex < overIndex) insert += 1;
  }
  list.splice(insert, 0, { ...item, status: target });

  const moves: TaskMove[] = [];
  for (const status of new Set<TaskStatus>([source, target])) {
    if (status === "done") continue;
    columns.get(status)!.forEach((task, position) => {
      const original = tasks.find((entry) => entry.id === task.id)!;
      if (original.status !== status || original.position !== position) moves.push({ id: task.id, status, position });
    });
  }
  return moves;
}

/** Aplica os movimentos numa cópia da lista. */
export function applyMoves(tasks: AdminTask[], moves: TaskMove[]): AdminTask[] {
  const byId = new Map(moves.map((move) => [move.id, move]));
  return tasks.map((task) => {
    const move = byId.get(task.id);
    return move ? { ...task, status: move.status, position: move.position } : task;
  });
}
