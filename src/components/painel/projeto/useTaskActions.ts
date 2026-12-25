import { useMemo, useRef, useState } from "react";
import { deleteTask, type AdminTask, type TaskStatus } from "../../../lib/adminToolsService";
import type { LiveEvent } from "../../../lib/googleAgendaService";
import { linkTaskPatch, moveTo, unlinkTaskPatch } from "../../../lib/painelTasks";
import { dayPhrase } from "../../../lib/painelToday";
import { toggleStep, type NoteLine } from "../../../lib/taskNotes";
import type { AdminWorkspaceProject, WorkspaceProjectUpdate } from "../../../lib/workspaceProjectsService";
import { doneToast } from "../doneToast";
import { moveTaskToProject } from "../taskProject";
import { useToast } from "../Toast";
import type { ProjectWriter } from "./useProjectWriter";
import { useStoredDraft } from "./useStoredDraft";

export const COLUMN_LABEL: Record<TaskStatus, string> = { todo: "A fazer", doing: "Fazendo", done: "Feitas" };

type Shown = Partial<Pick<AdminTask, "status" | "notes" | "due_date" | "updated_at">>;

const message = (cause: unknown, fallback = "Não deu para salvar. Tente de novo.") =>
  cause instanceof Error && cause.message ? cause.message : fallback;

/**
 * Tudo o que ele faz com uma tarefa dentro do projeto. A tela muda na hora
 * (`shown`), e volta ao que está gravado se a escrita falhar. O gravador nunca
 * lê o que só está na tela.
 */
export function useTaskActions(
  writer: ProjectWriter,
  tasks: AdminTask[],
  projects: AdminWorkspaceProject[],
  dropTask: (id: string) => void,
  today: string,
  reservation: (task: AdminTask) => LiveEvent | null,
) {
  const notify = useToast();
  const [ahead, setAhead] = useState<Record<string, { token: number; patch: Shown }>>({});
  const token = useRef(0);
  const [openId, setOpenId] = useState<string | null>(null);
  // "O que deu?": as tarefas que acabaram de ser concluídas, com a resposta em rascunho.
  const [results, setResults] = useStoredDraft<Record<string, string>>(`${writer.project.id}:deu`, {}, (value) =>
    Object.values(value).every((text) => !text.trim()),
  );
  const resultsRef = useRef(results);
  resultsRef.current = results;
  const saveResults = (next: Record<string, string>) => {
    resultsRef.current = next;
    setResults(next);
  };
  /** Uma pergunta sem resposta some na próxima ação; uma resposta começada fica. */
  const answered = () => Object.fromEntries(Object.entries(resultsRef.current).filter(([, text]) => text.trim()));
  const settle = () => {
    if (Object.values(resultsRef.current).some((text) => !text.trim())) saveResults(answered());
  };
  const forget = (id: string) => {
    const { [id]: _gone, ...rest } = resultsRef.current;
    saveResults(rest);
  };

  const shown = useMemo(
    () => tasks.map((task) => (ahead[task.id] ? { ...task, ...ahead[task.id].patch } : task)),
    [tasks, ahead],
  );

  /** Mostra já, grava na fila e, se falhar, desfaz na tela e avisa. */
  const apply = async (id: string, patch: Shown, build: Parameters<ProjectWriter["writeTask"]>[1]) => {
    const mine = ++token.current;
    setAhead((current) => ({ ...current, [id]: { token: mine, patch: { ...current[id]?.patch, ...patch } } }));
    try {
      return await writer.writeTask(id, build);
    } catch (cause) {
      notify({ message: message(cause), tone: "error" });
      return null;
    } finally {
      setAhead((current) => {
        if (current[id]?.token !== mine) return current;
        const { [id]: _done, ...rest } = current;
        return rest;
      });
    }
  };

  const restore = (id: string, from: TaskStatus, before: Pick<AdminTask, "status" | "position">) => {
    forget(id);
    return apply(id, { status: before.status }, (latest) =>
      latest.status === from ? { status: before.status, position: before.position } : null,
    ).then(() => undefined);
  };

  /** Muda de coluna. Só o cartão movido é gravado, no fim da coluna nova: o quadro de Ideias não se mexe. */
  const move = async (task: AdminTask, status: TaskStatus) => {
    if (task.status === status) return;
    const reserved = status === "done" ? reservation(task) : null;
    const rest = answered();
    delete rest[task.id];
    saveResults(status === "done" ? { ...rest, [task.id]: "" } : rest);
    setOpenId(null);
    let before: Pick<AdminTask, "status" | "position"> = task;
    const saved = await apply(task.id, { status, updated_at: new Date().toISOString() }, (latest, all) => {
      before = { status: latest.status, position: latest.position };
      return latest.status === status ? null : { status, position: moveTo(all, latest, status).position };
    });
    if (!saved) {
      if (status === "done" && !resultsRef.current[task.id]?.trim()) forget(task.id);
      return;
    }
    const undo = { label: "Desfazer", onClick: () => restore(task.id, status, before) };
    if (status === "done") return notify(doneToast(reserved, today, undo));
    notify({
      message:
        task.status === "done"
            ? "Tarefa reaberta"
            : status === "doing"
              ? `Agora: ${task.title}`
              : "Tarefa em A fazer",
      actions: [undo],
    });
  };

  const setDate = async (task: AdminTask, day: string | null) => {
    settle();
    let before: string | null = task.due_date;
    const saved = await apply(task.id, { due_date: day }, (latest) => {
      before = latest.due_date;
      return { due_date: day };
    });
    if (!saved || before === day) return;
    notify({
      message: day ? `Tarefa para ${dayPhrase(day, today)}` : "Tarefa sem data",
      actions: [
        { label: "Desfazer", onClick: () => apply(task.id, { due_date: before }, () => ({ due_date: before })).then(() => undefined) },
      ],
    });
  };

  const tick = (task: AdminTask, step: NoteLine) => {
    settle();
    return apply(task.id, { notes: toggleStep(task.notes, step) }, (latest) => ({ notes: toggleStep(latest.notes, step) }));
  };

  const editNotes = (task: AdminTask, change: (notes: string | null) => string | null) =>
    apply(task.id, { notes: change(task.notes) }, (latest) => ({ notes: change(latest.notes) }));

  const unlink = async (task: AdminTask) => {
    settle();
    try {
      await writer.writeProject((latest) => (latest.task_ids.includes(task.id) ? unlinkTaskPatch(latest, task.id) : null));
      setOpenId(null);
      notify({
        message: "Tarefa tirada do projeto. Ela continua em Ideias.",
        actions: [
          {
            label: "Desfazer",
            onClick: () =>
              writer.writeProject((latest) => linkTaskPatch(latest, task.id)).then(
                () => undefined,
                (cause) => notify({ message: message(cause), tone: "error" }),
              ),
          },
        ],
      });
    } catch (cause) {
      notify({ message: message(cause), tone: "error" });
    }
  };

  const changeProject = async (task: AdminTask, projectId: string) => {
    const target = projects.find((project) => project.id === projectId);
    if (!target) return;
    try {
      await writer.enqueue(() =>
        moveTaskToProject(
          projects.map((project) => (project.id === writer.projectRef.current.id ? writer.projectRef.current : project)),
          task.id,
          projectId,
        ),
      );
      await writer.reload().catch(() => undefined);
      setOpenId(null);
      notify({ message: `Tarefa em ${target.title}` });
    } catch (cause) {
      notify({ message: message(cause), tone: "error" });
      await writer.reload().catch(() => undefined);
    }
  };

  const remove = async (task: AdminTask) => {
    try {
      await writer.enqueue(() => deleteTask(task.id));
      setOpenId(null);
      forget(task.id);
      dropTask(task.id);
      notify({ message: "Tarefa excluída" });
      // O vínculo órfão já é ignorado; tirar do projeto é só arrumação.
      await writer
        .writeProject((latest) => (latest.task_ids.includes(task.id) ? unlinkTaskPatch(latest, task.id) : null))
        .catch(() => undefined);
    } catch (cause) {
      notify({ message: message(cause, "Não deu para excluir. Tente de novo."), tone: "error" });
    }
  };

  const saveResult = async (task: AdminTask) => {
    const text = resultsRef.current[task.id]?.trim();
    if (!text) return;
    const entry: WorkspaceProjectUpdate = {
      id: crypto.randomUUID(),
      body: `${task.title}: ${text}`,
      kind: "progress",
      resolved: false,
      created_at: new Date().toISOString(),
      task_title: task.title,
    };
    try {
      await writer.writeProject((latest) => ({ updates: [...(latest.updates ?? []), entry] }));
      forget(task.id);
      notify({ message: "Resultado guardado no caderno" });
    } catch (cause) {
      notify({ message: message(cause), tone: "error" });
      // Num conflito, a próxima tentativa já parte da versão nova; o texto fica.
      await writer.reload().catch(() => undefined);
    }
  };

  return {
    tasks: shown,
    openId,
    open: (id: string | null) => {
      settle();
      setOpenId(id);
    },
    results,
    answer: (id: string, text: string) => saveResults({ ...resultsRef.current, [id]: text }),
    dismissResult: forget,
    saveResult,
    move,
    setDate,
    tick,
    editNotes,
    unlink,
    changeProject,
    remove,
  };
}

export type TaskActions = ReturnType<typeof useTaskActions>;
