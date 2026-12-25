import { useCallback, useEffect, useRef, useState } from "react";
import { updateTask, type AdminTask } from "../../../lib/adminToolsService";
import {
  updateWorkspaceProject,
  type AdminWorkspaceProject,
  type WorkspaceProjectFields,
} from "../../../lib/workspaceProjectsService";

type ProjectPatch = Partial<WorkspaceProjectFields>;
type TaskPatch = Parameters<typeof updateTask>[1];

const newer = <T extends { updated_at: string }>(a: T | undefined, b: T): T =>
  a && Date.parse(a.updated_at) > Date.parse(b.updated_at) ? a : b;

/**
 * Um gravador só para o projeto aberto. O caderno, as tarefas, os links e o
 * objetivo escrevem na mesma linha do banco, que recusa uma versão velha;
 * com um gravador por bloco, a tela entrava em conflito com ela mesma.
 *
 * As escritas entram numa fila, na ordem em que foram pedidas, e nenhuma é
 * descartada. Cada uma monta o que grava a partir da versão mais nova que
 * esta tela conhece, nunca da que estava desenhada quando o botão foi
 * apertado. Um conflito de verdade (outra aba) continua chegando a quem
 * chamou, que guarda o rascunho e oferece "Recarregar dados".
 */
export function useProjectWriter(
  project: AdminWorkspaceProject,
  tasks: AdminTask[],
  keepTask: (task: AdminTask) => void,
  onReload: () => Promise<void>,
) {
  const [confirmed, setConfirmed] = useState<AdminWorkspaceProject>();
  const current = newer(confirmed?.id === project.id ? confirmed : undefined, project);
  const projectRef = useRef(current);
  projectRef.current = newer(projectRef.current.id === current.id ? projectRef.current : undefined, current);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const savedTasks = useRef(new Map<string, AdminTask>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [writing, setWriting] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  const enqueue = useCallback(<T,>(action: () => Promise<T>): Promise<T> => {
    setWriting((count) => count + 1);
    const run = queue.current.then(action, action);
    queue.current = run.catch(() => undefined);
    return run.finally(() => {
      if (mounted.current) setWriting((count) => count - 1);
    });
  }, []);

  const latestTask = useCallback((id: string): AdminTask | undefined => {
    const shown = tasksRef.current.find((task) => task.id === id);
    return shown ? newer(savedTasks.current.get(id), shown) : undefined;
  }, []);

  /** Recebe a versão que outro caminho gravou (o "Mover para tarefas", o diálogo). */
  const adopt = useCallback((saved: AdminWorkspaceProject) => {
    projectRef.current = newer(projectRef.current, saved);
    if (mounted.current) setConfirmed(saved);
  }, []);

  /** Grava o projeto. `build` devolve null quando não há o que mudar. */
  const writeProject = useCallback(
    (build: (latest: AdminWorkspaceProject) => ProjectPatch | null) =>
      enqueue(async () => {
        const latest = projectRef.current;
        const patch = build(latest);
        if (!patch) return latest;
        const saved = await updateWorkspaceProject(latest.id, patch, latest.updated_at);
        adopt(saved);
        return saved;
      }),
    [adopt, enqueue],
  );

  /** Grava uma tarefa. Sem mudança, não escreve: uma escrita à toa faria uma feita antiga parecer de hoje. */
  const writeTask = useCallback(
    (id: string, build: (latest: AdminTask, all: AdminTask[]) => TaskPatch | null) =>
      enqueue(async () => {
        const latest = latestTask(id);
        if (!latest) throw new Error("Esta tarefa não existe mais. Recarregue os dados.");
        const all = tasksRef.current.map((task) => latestTask(task.id) ?? task);
        const patch = build(latest, all);
        const changed =
          patch && (Object.keys(patch) as (keyof TaskPatch)[]).some((key) => (patch[key] ?? null) !== (latest[key] ?? null));
        if (!changed) return latest;
        const saved = await updateTask(id, patch);
        savedTasks.current.set(id, saved);
        keepTask(saved);
        return saved;
      }),
    [enqueue, keepTask, latestTask],
  );

  /** Cria uma tarefa na vez dela, com as posições mais novas. */
  const createTask = useCallback(
    (create: (all: AdminTask[]) => Promise<AdminTask>) =>
      enqueue(async () => {
        const task = await create(tasksRef.current.map((item) => latestTask(item.id) ?? item));
        savedTasks.current.set(task.id, task);
        keepTask(task);
        return task;
      }),
    [enqueue, keepTask, latestTask],
  );

  /** Relê tudo depois de um conflito; a fila espera a leitura terminar. */
  const reload = useCallback(() => enqueue(onReload), [enqueue, onReload]);

  /** Sair do painel espera a fila esvaziar (o mesmo aviso que os Rascunhos usam). */
  useEffect(() => {
    const beforeLeave = (event: Event) => {
      (event as CustomEvent<{ pending: Promise<unknown>[] }>).detail.pending.push(
        // Um instante para os campos que gravam ao sair entrarem na fila.
        Promise.resolve().then(() => queue.current),
      );
    };
    window.addEventListener("admin-workspace-before-leave", beforeLeave);
    return () => window.removeEventListener("admin-workspace-before-leave", beforeLeave);
  }, []);

  return { project: current, projectRef, writing: writing > 0, enqueue, adopt, latestTask, writeProject, writeTask, createTask, reload };
}

export type ProjectWriter = ReturnType<typeof useProjectWriter>;
