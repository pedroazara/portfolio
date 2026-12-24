import type { AdminNote, AdminTask, TaskStatus } from "./adminToolsService";
import type { AdminWorkspaceProject, WorkspaceProjectFields } from "./workspaceProjectsService";
import { shiftDay } from "./dailyUpdates";
import { daysBetween, formatDayMonth, formatShortDay, instantDay } from "./painelCalendar";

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

// ------------------------------------------------------------------ ideias


/** Título (a primeira linha não vazia) e o resto do texto de uma ideia. */
export function splitIdea(note: Pick<AdminNote, "title" | "content">): { title: string; rest: string } {
  const lines = note.content.split("\n");
  const first = lines.findIndex((line) => line.trim());
  if (note.title?.trim()) return { title: note.title.trim(), rest: note.content.trim() };
  if (first < 0) return { title: "Ideia sem texto", rest: "" };
  return { title: lines[first].trim(), rest: lines.slice(first + 1).join("\n").trim() };
}

/** Mais novas em cima; as de mais de `days` dias vão para "Mais antigas". */
export function ideaGroups(
  notes: AdminNote[],
  today: string,
  days = 14,
): { recent: AdminNote[]; older: AdminNote[] } {
  const limit = shiftDay(today, -days);
  const sorted = [...notes].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const day = (note: AdminNote) => instantDay(note.created_at) || today;
  return {
    recent: sorted.filter((note) => day(note) >= limit),
    older: sorted.filter((note) => day(note) < limit),
  };
}

/** Busca sem acento e sem caixa no título e no texto. */
export function searchIdeas(notes: AdminNote[], query: string): AdminNote[] {
  const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return notes;
  return notes.filter((note) => {
    const text = fold(`${note.title ?? ""} ${note.content}`);
    return words.every((word) => text.includes(word));
  });
}

// --------------------------------------------------------------- projetos

/** As tarefas do projeto que ainda existem (ids órfãos somem). */
export function projectTasks(project: Pick<AdminWorkspaceProject, "task_ids">, tasks: AdminTask[]): AdminTask[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return project.task_ids.flatMap((id) => {
    const task = byId.get(id);
    return task ? [task] : [];
  });
}

/** Pendentes por data (sem data no fim), depois as feitas, mais novas primeiro. */
export function sortProjectTasks(tasks: AdminTask[]): AdminTask[] {
  const rank = (task: AdminTask) => (task.status === "done" ? 2 : task.due_date ? 0 : 1);
  return [...tasks].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank) return byRank;
    if (a.status === "done") return b.updated_at.localeCompare(a.updated_at);
    if (a.due_date && b.due_date && a.due_date !== b.due_date) return a.due_date.localeCompare(b.due_date);
    if (a.status !== b.status) return a.status === "doing" ? -1 : 1;
    return a.position - b.position || a.created_at.localeCompare(b.created_at);
  });
}

/**
 * A próxima tarefa do projeto: a primeira pendente na ordem por data. O
 * `next_task_id` antigo é ignorado (não há mais onde escolhê-lo, e uma
 * escolha velha passaria na frente do prazo).
 */
export function nextProjectTask(
  project: Pick<AdminWorkspaceProject, "task_ids">,
  tasks: AdminTask[],
): AdminTask | undefined {
  return sortProjectTasks(projectTasks(project, tasks)).find((task) => task.status !== "done");
}

/** O projeto em que a tarefa está. */
export function projectOfTask(projects: AdminWorkspaceProject[], taskId: string): AdminWorkspaceProject | undefined {
  return projects.find((project) => project.task_ids.includes(taskId));
}

/** Liga a tarefa ao projeto. */
export function linkTaskPatch(
  project: Pick<AdminWorkspaceProject, "task_ids">,
  taskId: string,
): Pick<WorkspaceProjectFields, "task_ids"> {
  return { task_ids: Array.from(new Set([...project.task_ids, taskId])) };
}

/** Desliga a tarefa; se era a próxima, zera a próxima no mesmo patch. */
export function unlinkTaskPatch(
  project: Pick<AdminWorkspaceProject, "task_ids" | "next_task_id">,
  taskId: string,
): Partial<Pick<WorkspaceProjectFields, "task_ids" | "next_task_id">> {
  return {
    task_ids: project.task_ids.filter((id) => id !== taskId),
    ...(project.next_task_id === taskId ? { next_task_id: null } : {}),
  };
}

/**
 * O prazo numa linha: "venceu 20 dez", "vence hoje", "sex 25" até 6 dias,
 * "15 jan" depois.
 */
export function dueLabel(due: string, today: string): string {
  if (due === today) return "vence hoje";
  if (due < today) return `venceu ${formatDayMonth(due, today)}`;
  return daysBetween(today, due).length - 1 <= 6 ? formatShortDay(due) : formatDayMonth(due, today);
}

export interface LegacyTaskDraft {
  /** Id do item no checklist ou na etapa, para tirar de lá depois. */
  sourceId: string;
  source: "checklist" | "milestone";
  title: string;
  due_date: string | null;
  status: TaskStatus;
}

/** Todos os itens do checklist e das etapas antigos, para a lista só de leitura. */
export function legacyItems(project: Pick<AdminWorkspaceProject, "checklist_items" | "milestones">): LegacyTaskDraft[] {
  return [
    ...(project.milestones ?? []).map((item) => ({
      sourceId: item.id,
      source: "milestone" as const,
      title: item.title,
      due_date: item.due_date,
      status: (item.completed ? "done" : "todo") as TaskStatus,
    })),
    ...(project.checklist_items ?? []).map((item) => ({
      sourceId: item.id,
      source: "checklist" as const,
      title: item.title,
      due_date: item.due_date,
      status: (item.completed ? "done" : "todo") as TaskStatus,
    })),
  ];
}

/**
 * Os itens antigos que viram tarefa: só os pendentes. Um item feito há meses
 * viraria uma tarefa "feita hoje" (o dia de uma feita sem data é o
 * `updated_at`) e encheria o Hoje e as Feitas; os feitos vão para o Registro.
 */
export function legacyAsTasks(project: Pick<AdminWorkspaceProject, "checklist_items" | "milestones">): LegacyTaskDraft[] {
  return legacyItems(project).filter((item) => item.status !== "done");
}

/** Os itens antigos já feitos, que entram numa linha do Registro. */
export function legacyDone(project: Pick<AdminWorkspaceProject, "checklist_items" | "milestones">): LegacyTaskDraft[] {
  return legacyItems(project).filter((item) => item.status === "done");
}

/** "Do checklist antigo, já feito: Soldar os conectores; Etapa: Protótipo montado." */
export function legacyDoneBody(done: Pick<LegacyTaskDraft, "source" | "title">[]): string {
  const body = `Do checklist antigo, já feito: ${done
    .map((item) => `${item.source === "milestone" ? "Etapa: " : ""}${item.title}`)
    .join("; ")}.`;
  return body.length > 5000 ? `${body.slice(0, 4999)}…` : body;
}

/**
 * O patch que tira do projeto os itens já convertidos (e os feitos, que viram
 * uma linha do Registro, `entry`) e liga as tarefas criadas. Itens que
 * surgiram depois (outra aba) ficam onde estão.
 */
export function legacyMovedPatch(
  project: Pick<AdminWorkspaceProject, "task_ids" | "checklist_items" | "milestones" | "updates">,
  moved: { sourceId: string; source: "checklist" | "milestone"; taskId: string }[],
  done: Pick<LegacyTaskDraft, "sourceId" | "source" | "title">[] = [],
  entry?: { id: string; created_at: string },
): Pick<WorkspaceProjectFields, "task_ids" | "checklist_items" | "milestones"> & Partial<Pick<WorkspaceProjectFields, "updates">> {
  const gone = [...moved, ...done];
  const checklist = new Set(gone.filter((item) => item.source === "checklist").map((item) => item.sourceId));
  const milestones = new Set(gone.filter((item) => item.source === "milestone").map((item) => item.sourceId));
  const keptMilestones = (project.milestones ?? []).filter((item) => !milestones.has(item.id));
  const keptIds = new Set(keptMilestones.map((item) => item.id));
  return {
    task_ids: Array.from(new Set([...project.task_ids, ...moved.map((item) => item.taskId)])),
    milestones: keptMilestones,
    checklist_items: (project.checklist_items ?? [])
      .filter((item) => !checklist.has(item.id))
      .map((item) => (item.milestone_id && !keptIds.has(item.milestone_id) ? { ...item, milestone_id: null } : item)),
    ...(done.length && entry
      ? {
          updates: [
            ...(project.updates ?? []),
            { id: entry.id, body: legacyDoneBody(done), kind: "progress" as const, resolved: false, created_at: entry.created_at },
          ],
        }
      : {}),
  };
}

const STATUS_RANK: Record<AdminWorkspaceProject["status"], number> = { active: 0, planned: 1, paused: 2, completed: 3 };

/** A lista de projetos: abertos (em andamento, planejados, em pausa; por prazo) e concluídos. */
export function splitProjects(projects: AdminWorkspaceProject[]): {
  open: AdminWorkspaceProject[];
  completed: AdminWorkspaceProject[];
} {
  const byDue = (a: AdminWorkspaceProject, b: AdminWorkspaceProject) =>
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    (a.due_date && b.due_date ? a.due_date.localeCompare(b.due_date) : a.due_date ? -1 : b.due_date ? 1 : 0) ||
    a.title.localeCompare(b.title, "pt-BR");
  return {
    open: projects.filter((project) => project.status !== "completed").sort(byDue),
    completed: projects
      .filter((project) => project.status === "completed")
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
  };
}

/**
 * O apelido de um projeto para as etiquetas: o que vem antes de " — " ou
 * ":" ("TCC — metalocenos no bifenileno" → "TCC"), com no máximo 22
 * caracteres, cortado entre palavras.
 */
export function shortProjectName(title: string, max = 22): string {
  const head = title.split(/\s+[—–-]\s+|:\s/)[0].trim() || title.trim();
  if (head.length <= max) return head;
  const cut = head.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 4 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * O apelido de etiqueta e de seletor (até 14 caracteres): "TCC", "Estação",
 * "Sensor de café". Vem antes de " — " ou ":"; se ainda for comprido, ficam
 * as palavras inteiras que cabem, sem reticências (lê como apelido, não como
 * corte). Uma palavra só maior que isso é cortada com reticências.
 */
export function projectNickname(title: string, max = 14): string {
  const head = title.split(/\s+[—–-]\s+|:\s/)[0].trim() || title.trim();
  if (head.length <= max) return head;
  const words = head.split(/\s+/);
  let fit = "";
  for (const word of words) {
    const next = fit ? `${fit} ${word}` : word;
    if (next.length > max) break;
    fit = next;
  }
  // Não termina em preposição solta ("Bancada de").
  fit = fit.replace(/\s+(de|da|do|das|dos|e|a|o|em|no|na|para)$/i, "");
  return fit || `${head.slice(0, max - 1).trimEnd()}…`;
}
