import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, X } from "lucide-react";
import { createTask, type AdminTask, type TaskStatus } from "../../../lib/adminToolsService";
import { readDate } from "../../../lib/dateWords";
import { linkTaskPatch, nextPosition, TASK_ORDER } from "../../../lib/painelTasks";
import { dayPhrase, nextDaysFrom, wasDay } from "../../../lib/painelToday";
import { addLine, noteLines, noteSteps, removeLine, replaceText, splitNotes, type NoteLine } from "../../../lib/taskNotes";
import type { AdminWorkspaceProject } from "../../../lib/workspaceProjectsService";
import DateMenu from "../DateMenu";
import { useToast } from "../Toast";
import { isSubmitEnter, useAutoHeight } from "./EntryForm";
import TaskSlots, { Reservation } from "./TaskSlots";
import type { ProjectWriter } from "./useProjectWriter";
import { readDraft, useStoredDraft, writeDraft } from "./useStoredDraft";
import type { TaskAgenda } from "./useTaskAgenda";
import { COLUMN_LABEL, type TaskActions } from "./useTaskActions";

/** O que todo pedaço de tarefa precisa saber do projeto aberto. */
export interface TaskScope {
  writer: ProjectWriter;
  actions: TaskActions;
  agenda: TaskAgenda;
  projects: AdminWorkspaceProject[];
  today: string;
  datesSupported: boolean;
}

export function TaskCheck({ task, actions }: { task: AdminTask; actions: TaskActions }) {
  const done = task.status === "done";
  return (
    <button
      type="button"
      className="pn-check pn-cad-check"
      aria-label={`${done ? "Reabrir" : "Concluir"} ${task.title}`}
      aria-pressed={done}
      onClick={() => void actions.move(task, done ? "todo" : "done")}
    >
      <span className="pn-check-mark" aria-hidden="true">
        {done && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );
}

function TaskDate({ task, scope }: { task: AdminTask; scope: TaskScope }) {
  const { today, datesSupported, actions } = scope;
  if (!datesSupported || (task.status === "done" && !task.due_date)) return null;
  const late = Boolean(task.status !== "done" && task.due_date && task.due_date < today);
  return (
    <DateMenu
      today={today}
      weekFrom={nextDaysFrom(today)}
      value={task.due_date}
      itemLabel={task.title}
      display={task.due_date ? (late ? wasDay(task.due_date, today) : `até ${dayPhrase(task.due_date, today)}`) : "sem data"}
      late={late}
      quiet
      alignStart
      onPick={(day) => void actions.setDate(task, day)}
    />
  );
}

function StepCount({ task }: { task: AdminTask }) {
  const steps = noteSteps(task.notes);
  if (!steps.length) return null;
  const done = steps.filter((step) => step.done).length;
  return (
    <span className="pn-mono pn-cad-count">
      <span aria-hidden="true">
        {done}/{steps.length}
      </span>
      <span className="pn-sr-only">
        {done} de {steps.length} passos feitos
      </span>
    </span>
  );
}

export function TaskMeta({ task, scope }: { task: AdminTask; scope: TaskScope }) {
  return (
    <span className="pn-cad-meta">
      <TaskDate task={task} scope={scope} />
      <Reservation task={task} scope={scope} />
      <StepCount task={task} />
    </span>
  );
}

function Step({ task, step, actions }: { task: AdminTask; step: NoteLine; actions: TaskActions }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={step.done}
      className="pn-cad-step"
      onClick={() => void actions.tick(task, step)}
    >
      <span className="pn-cad-box" aria-hidden="true">
        {step.done && <Check size={11} strokeWidth={3} />}
      </span>
      <span>{step.label}</span>
    </button>
  );
}

/** Uma linha da lista ao lado do caderno, ou um cartão do quadro. */
export function TaskRow({ task, scope }: { task: AdminTask; scope: TaskScope }) {
  return (
    <>
      <TaskCheck task={task} actions={scope.actions} />
      <div className="pn-cad-task-body">
        <button type="button" className="pn-cad-task-title" data-open-task={task.id} onClick={() => scope.actions.open(task.id)}>
          {task.title}
        </button>
        {task.status !== "done" && <TaskMeta task={task} scope={scope} />}
      </div>
    </>
  );
}

/** A tarefa da vez: a primeira de Fazendo ou, sem nenhuma, a primeira a fazer. */
export function NowTask({ task, scope }: { task: AdminTask; scope: TaskScope }) {
  const { actions } = scope;
  const doing = task.status === "doing";
  const step = noteSteps(task.notes).find((line) => !line.done);
  const [reserving, setReserving] = useState(false);
  const reserved = Boolean(scope.agenda.reservation(task));
  return (
    <>
      <div className="pn-cad-now-main">
        <div className="pn-cad-now-head">
          <span className="pn-cad-label">
            <b>{doing ? "Agora" : "Para começar"}</b>
          </span>
          <TaskDate task={task} scope={scope} />
          <Reservation task={task} scope={scope} link />
        </div>
        <button type="button" className="pn-cad-task-title pn-cad-now-title" data-open-task={task.id} onClick={() => actions.open(task.id)}>
          {task.title}
        </button>
        <span className="pn-cad-now-step">
          {step && <Step task={task} step={step} actions={actions} />}
          <StepCount task={task} />
        </span>
      </div>
      <div className="pn-cad-now-actions">
        {!doing && (
          <button type="button" className="pn-button" onClick={() => void actions.move(task, "doing")}>
            Começar
          </button>
        )}
        {doing && !reserved && (
          <button type="button" className="pn-button" aria-expanded={reserving} onClick={() => setReserving(!reserving)}>
            Reservar horário
          </button>
        )}
        <button type="button" className="pn-button" aria-label={`Concluir ${task.title}`} onClick={() => void actions.move(task, "done")}>
          Concluir
        </button>
      </div>
      {doing && reserving && !reserved && <TaskSlots task={task} scope={scope} />}
    </>
  );
}

/** "O que deu?": depois de concluir, sem obrigar. A resposta vai para o caderno. */
export function ResultForm({ task, actions, short, autoFocus }: { task: AdminTask; actions: TaskActions; short?: boolean; autoFocus?: boolean }) {
  const text = actions.results[task.id] ?? "";
  const field = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  useAutoHeight(field, text);
  useEffect(() => {
    if (autoFocus && !window.matchMedia("(pointer: coarse)").matches) field.current?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    await actions.saveResult(task);
    setBusy(false);
  };
  return (
    <form
      ref={form}
      className="pn-cad-result"
      data-short={short || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={`deu-${task.id}`}>
        {short ? "O que deu?" : <><b>Feita.</b> {task.title}: o que deu?</>}
      </label>
      <div>
        <textarea
          ref={field}
          id={`deu-${task.id}`}
          rows={1}
          maxLength={4000}
          aria-label={`O que deu em ${task.title}?`}
          value={text}
          readOnly={busy}
          onChange={(event) => actions.answer(task.id, event.target.value)}
          onKeyDown={(event) => {
            if (isSubmitEnter(event)) {
              event.preventDefault();
              void submit();
            } else if (event.key === "Escape" && !text.trim()) actions.dismissResult(task.id);
          }}
        />
        {text.trim() && (
          <button type="submit" className="pn-button pn-button-primary" disabled={busy}>
            {busy ? "Guardando…" : "Guardar"}
          </button>
        )}
      </div>
    </form>
  );
}

interface TaskDraft {
  title?: string;
  text?: string;
  /** O texto como estava na última gravação, para trocar só ele nas notas. */
  before?: string;
}

/**
 * O cartão aberto, no lugar em que ele estava. Grava enquanto ele escreve,
 * sem Salvar nem Cancelar. O que ainda não gravou fica também neste
 * navegador, então sair no meio não perde nada. Só abrir não grava nada.
 */
export function OpenTask({ task, scope }: { task: AdminTask; scope: TaskScope }) {
  const { writer, actions, projects, today } = scope;
  const notify = useToast();
  const key = `tarefa:${task.id}`;
  const parts = splitNotes(task.notes);
  const [edit, setEditState] = useState<TaskDraft | null>(() => readDraft<TaskDraft | null>(key, null));
  const editRef = useRef(edit);
  const taskRef = useRef(task);
  taskRef.current = task;
  const timer = useRef<number | undefined>(undefined);
  const [newStep, setNewStep] = useStoredDraft(`${key}:passo`, "", (value) => !value.trim());
  const [confirming, setConfirming] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const titleField = useRef<HTMLTextAreaElement>(null);
  const textField = useRef<HTMLTextAreaElement>(null);
  const title = edit?.title ?? task.title;
  const text = edit?.text ?? parts.text;
  // Enquanto ele escreve, a lista de passos não se mexe: um endereço digitado
  // só sai do texto e vira link quando ele deixa o campo.
  const lines =
    edit?.text === undefined
      ? parts.lines
      : noteLines(task.notes).filter((line) => line.kind !== "text" && line.index >= (edit.before?.trim() ? edit.before.trimEnd().split("\n").length : 0));
  useAutoHeight(titleField, title);
  useAutoHeight(textField, text);

  const setEdit = (next: TaskDraft | null) => {
    editRef.current = next;
    setEditState(next);
    writeDraft(key, next);
  };

  /** Grava o que está no campo. `finish` devolve o campo ao que está gravado. */
  const flush = async (finish: boolean) => {
    window.clearTimeout(timer.current);
    const pending = editRef.current;
    if (!pending) return;
    await writer.writeTask(taskRef.current.id, (latest) => ({
      ...(pending.title?.trim() ? { title: pending.title.replace(/\s*\n\s*/g, " ").trim() } : {}),
      ...(pending.text === undefined ? {} : { notes: replaceText(latest.notes, pending.before ?? "", pending.text) }),
    }));
    if (editRef.current === pending) {
      if (finish) return setEdit(null);
      editRef.current = { ...pending, before: pending.text };
      setEditState(editRef.current);
      writeDraft(key, null);
    } else if (editRef.current) {
      // Ele continuou escrevendo durante a gravação: a próxima troca parte do que já foi gravado.
      setEdit({ ...editRef.current, before: pending.text ?? editRef.current.before });
    }
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  const save = (finish: boolean) =>
    flushRef.current(finish).catch((cause) => {
      const why = cause instanceof Error && cause.message ? cause.message : "Não deu para salvar.";
      notify({ message: `${why} Seu texto continua aqui.`, tone: "error" });
    });
  const saveRef = useRef(save);
  saveRef.current = save;

  const type = (change: TaskDraft) => {
    const current = editRef.current ?? {};
    const before = current.text === undefined && change.text !== undefined ? splitNotes(taskRef.current.notes).text : current.before;
    setEdit({ ...current, ...change, before });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveRef.current(false), 700);
  };

  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) root.current?.focus({ preventScroll: true });
    else titleField.current?.focus({ preventScroll: true });
    root.current?.scrollIntoView({ block: "nearest" });
    const beforeLeave = (event: Event) => {
      (event as CustomEvent<{ pending: Promise<unknown>[] }>).detail.pending.push(flushRef.current(true));
    };
    window.addEventListener("admin-workspace-before-leave", beforeLeave);
    return () => {
      window.removeEventListener("admin-workspace-before-leave", beforeLeave);
      void saveRef.current(true);
    };
  }, []);

  const close = () => {
    actions.open(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-open-task="${CSS.escape(task.id)}"]`)?.focus());
  };
  const addStep = async () => {
    const value = newStep.trim();
    if (!value) return;
    setNewStep(null);
    if (!(await actions.editNotes(taskRef.current, (notes) => addLine(notes, value)))) setNewStep(value);
  };
  const choices = projects.filter((project) => project.status !== "completed" || project.id === writer.project.id);

  return (
    <div
      ref={root}
      tabIndex={-1}
      className="pn-cad-open-task"
      role="group"
      aria-label={`Tarefa ${task.title}`}
      onKeyDown={(event) => {
        // Os menus de data fecham com o próprio Esc antes.
        if (event.key === "Escape" && !event.defaultPrevented) close();
      }}
    >
      <div className="pn-cad-open-task-head">
        <textarea
          ref={titleField}
          rows={1}
          className="pn-cad-title-field"
          maxLength={300}
          aria-label="Título"
          value={title}
          onChange={(event) => type({ title: event.target.value })}
          onBlur={() => void save(true)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
        />
        <button type="button" className="pn-icon-button" aria-label="Fechar tarefa" title="Fechar" onClick={close}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <span className="pn-cad-meta">
        <TaskDate task={task} scope={scope} />
        <Reservation task={task} scope={scope} link />
      </span>
      <textarea
        ref={textField}
        rows={1}
        aria-label="Objetivo ou detalhes"
        placeholder="Objetivo ou detalhes"
        value={text}
        onChange={(event) => type({ text: event.target.value })}
        onBlur={() => void save(true)}
      />
      {lines.length > 0 && (
        <ul className="pn-cad-steps">
          {/* A chave é a posição: gravar o texto muda o número da linha, e recriar o item perderia o clique em curso. */}
          {lines.map((line, position) => (
            <li key={position}>
              {line.kind === "step" ? (
                <Step task={task} step={line} actions={actions} />
              ) : (
                <a className="pn-link" href={line.label} target="_blank" rel="noopener noreferrer">
                  {line.label.replace(/^https?:\/\//i, "")}
                </a>
              )}
              <button
                type="button"
                className="pn-icon-button"
                aria-label={`Tirar ${line.kind === "step" ? "passo" : "link"}: ${line.label}`}
                title="Tirar"
                onClick={() => void actions.editNotes(task, (notes) => removeLine(notes, line))}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="pn-add"
        onSubmit={(event) => {
          event.preventDefault();
          void addStep();
        }}
      >
        <input
          aria-label="Novo passo ou link"
          placeholder="+ Passo ou link"
          maxLength={500}
          autoComplete="off"
          value={newStep}
          onChange={(event) => setNewStep(event.target.value)}
        />
      </form>
      <div className="pn-cad-move" role="group" aria-label="Mover para">
        {TASK_ORDER.map((status) => (
          <button key={status} type="button" aria-pressed={task.status === status} onClick={() => void actions.move(task, status)}>
            {COLUMN_LABEL[status]}
          </button>
        ))}
      </div>
      <div className="pn-cad-open-task-foot">
        {choices.length > 1 && (
          <label>
            <span className="pn-sr-only">Projeto</span>
            <select value={writer.project.id} onChange={(event) => void actions.changeProject(task, event.target.value)}>
              {choices.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="pn-link" aria-label={`Tirar ${task.title} do projeto`} onClick={() => void actions.unlink(task)}>
          Tirar do projeto
        </button>
        <button
          type="button"
          className="pn-link"
          data-danger={confirming || undefined}
          aria-label={`${confirming ? "Excluir de vez" : "Excluir"} ${task.title}`}
          onBlur={() => setConfirming(false)}
          onClick={() => (confirming ? void actions.remove(task) : setConfirming(true))}
        >
          {confirming ? "Excluir de vez" : "Excluir"}
        </button>
      </div>
    </div>
  );
}

interface NewTaskDraft {
  title: string;
  due: string;
  /** Ele disse que a palavra lida não é uma data. */
  plain?: boolean;
}
const EMPTY: NewTaskDraft = { title: "", due: "" };

/** "+ Tarefa": uma data escrita no fim ("amanhã", "dia 30") aparece antes de criar. */
export function NewTask({ scope }: { scope: TaskScope }) {
  const { writer, today, datesSupported } = scope;
  const [draft, setDraft] = useStoredDraft<NewTaskDraft>(`${writer.project.id}:tarefa`, EMPTY, (value) => !value.title.trim());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Criada mas não ligada: a próxima tentativa só liga (não duplica).
  const [created, setCreated] = useState<AdminTask | null>(null);
  const found = datesSupported && !draft.due && !draft.plain ? readDate(draft.title, today) : null;
  const due = draft.due || found?.day || "";
  const formId = `pn-new-task-${writer.project.id}`;

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const title = (found?.title ?? draft.title).trim();
    if (busy || (!created && !title)) return;
    setBusy(true);
    setError("");
    scope.actions.open(null);
    try {
      const task =
        created ??
        (await writer.createTask((all) => createTask({ title, position: nextPosition(all, "todo"), ...(due ? { due_date: due } : {}) })));
      setCreated(task);
      try {
        await writer.writeProject((latest) => linkTaskPatch(latest, task.id));
      } catch (cause) {
        const reloaded = await writer.reload().then(
          () => true,
          () => false,
        );
        throw new Error(
          reloaded
            ? `A tarefa foi criada no quadro, mas o vínculo falhou. ${cause instanceof Error ? cause.message : ""} Tente vincular de novo; a tarefa não será duplicada.`
            : "A tarefa foi criada no quadro, mas não deu para vincular nem atualizar o projeto. Atualize os projetos antes de tentar de novo; ela não será duplicada.",
        );
      }
      setCreated(null);
      setDraft(null);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Não deu para salvar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pn-cad-new-task">
      {/* O menu Data fica fora do form: o "OK" dele não pode enviar a tarefa. */}
      <div className="pn-add-row pn-project-add">
        <form id={formId} className="pn-add" onSubmit={(event) => void add(event)}>
          <input
            aria-label="Nova tarefa do projeto"
            placeholder="+ Tarefa"
            maxLength={300}
            autoComplete="off"
            value={draft.title}
            readOnly={busy || Boolean(created)}
            onChange={(event) => setDraft({ ...draft, title: event.target.value, ...(event.target.value.trim() ? {} : EMPTY) })}
          />
        </form>
        {datesSupported && !created && (
          <DateMenu
            today={today}
            weekFrom={nextDaysFrom(today)}
            value={due || null}
            itemLabel="nova tarefa"
            label="Data da nova tarefa"
            display={due ? dayPhrase(due, today) : undefined}
            icon={<CalendarDays size={15} aria-hidden="true" />}
            disabled={busy}
            onPick={(day) => setDraft({ title: found?.title ?? draft.title, due: day ?? "", plain: !day })}
          />
        )}
      </div>
      {(created || draft.title.trim()) && (
        <div className="pn-cad-new-task-foot">
          {found && (
            <button type="button" className="pn-link" onClick={() => setDraft({ ...draft, plain: true })}>
              “{found.words}” não é data
            </button>
          )}
          <button type="submit" form={formId} className="pn-button pn-button-primary" disabled={busy}>
            {busy ? "Salvando…" : created ? "Vincular tarefa criada" : "Adicionar"}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="pn-error">
          {error}
        </p>
      )}
    </div>
  );
}

export const EMPTY_COLUMN: Record<TaskStatus, string> = {
  todo: "Nada a fazer.",
  doing: "Arraste para cá o que você vai fazer agora.",
  done: "Nada feito ainda.",
};
