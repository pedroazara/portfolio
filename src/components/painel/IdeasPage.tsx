import React, { useEffect, useMemo, useRef, useState } from "react";
import Lead from "./Lead";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import TasksBoard from "../TasksBoard";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import Menu from "./Menu";
import { IdeaField } from "./IdeaCapture";
import { useToast } from "./Toast";
import { useToday } from "./useToday";
import { useTaskOverrides } from "./useTaskOverrides";
import { useTaskDueDateSupport } from "../../hooks/useTaskDueDateSupport";
import {
  createDraft,
  createNote,
  createTask,
  deleteDraft,
  deleteNote,
  deleteTask,
  updateNote,
  type AdminNote,
  type AdminTask,
} from "../../lib/adminToolsService";
import {
  createWorkspaceProject,
  deleteWorkspaceProject,
  type AdminWorkspaceProject,
} from "../../lib/workspaceProjectsService";
import { ideaGroups, nextPosition, searchIdeas, splitIdea } from "../../lib/painelTasks";
import { dateMenuOptions, dayPhrase, nextDaysFrom } from "../../lib/painelToday";
import { withoutParam, type AdminHubTab } from "../../lib/adminHubTabs";
import { instantDay } from "../../lib/painelCalendar";
import { formatarData } from "../../lib/painelDate";
import { ideasLead } from "../../lib/painelLead";

/** A busca aparece quando a coluna de ideias passa disto. */
const SEARCH_FROM = 15;
/** No celular, a metade que aparece (ideias ou tarefas), lembrada na aba. */
const VIEW_KEY = "pn-ideas-view";

function readView(): "ideas" | "tasks" {
  try {
    return sessionStorage.getItem(VIEW_KEY) === "tasks" ? "tasks" : "ideas";
  } catch {
    return "ideas";
  }
}

interface IdeasPageProps {
  notes: AdminNote[];
  tasks: AdminTask[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  projects: AdminWorkspaceProject[];
  path: (tab: AdminHubTab) => string;
  requestedId: string | null;
}

type Converted = { kind: "task"; item: AdminTask } | { kind: "project"; item: AdminWorkspaceProject } | { kind: "draft"; id: string };

const errorText = (cause: unknown, fallback: string) =>
  cause instanceof Error && cause.message ? cause.message : fallback;

/**
 * Ideias: o campo de anotar, a coluna de ideias soltas e o quadro de
 * tarefas. Uma ideia vira tarefa pelo botão "Tarefa"; o menu ⋯ a transforma em
 * projeto ou rascunho, sem trocar de tela.
 */
export default function IdeasPage({ notes, tasks, loading, error, onRetry, projects, path, requestedId }: IdeasPageProps) {
  const notify = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const today = useToday();
  const datesSupported = useTaskDueDateSupport();
  const store = useTaskOverrides(tasks);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [olderOpen, setOlderOpen] = useState(false);
  const [editing, setEditing] = useState<AdminNote | null>(null);
  const [view, setView] = useState<"ideas" | "tasks">(readView);
  useEffect(() => {
    try {
      sessionStorage.setItem(VIEW_KEY, view);
    } catch {
      // Sem sessionStorage, a escolha vale só nesta tela.
    }
  }, [view]);
  // Uma tarefa pedida por ?item= está na metade das tarefas.
  useEffect(() => {
    if (requestedId) setView("tasks");
  }, [requestedId]);
  // Se a primeira escrita (a tarefa, o projeto) deu certo e a segunda (apagar
  // a ideia) falhou, o próximo clique só refaz a segunda: nada duplica.
  const converted = useRef(new Map<string, Converted>());

  const visible = useMemo(() => notes.filter((note) => !hidden.has(note.id)), [notes, hidden]);
  const searching = query.trim().length > 0;
  const groups = useMemo(() => ideaGroups(visible, today), [visible, today]);
  const found = useMemo(() => (searching ? searchIdeas(groups.recent.concat(groups.older), query) : []), [searching, groups, query]);

  const setFlag = (setter: typeof setHidden, id: string, on: boolean) =>
    setter((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const run = async (note: AdminNote, action: () => Promise<void>) => {
    if (busy.has(note.id)) return;
    setFlag(setBusy, note.id, true);
    try {
      await action();
    } finally {
      setFlag(setBusy, note.id, false);
    }
  };

  /** Recria a ideia (o desfazer de toda conversão). */
  const restore = async (note: AdminNote) => {
    await createNote({ title: note.title, content: note.content });
  };

  /**
   * O Desfazer de uma conversão: apaga primeiro o que a ideia virou e só
   * então traz a ideia de volta. Se o primeiro passo falhar, nada muda; se
   * o segundo falhar, o aviso diz que a ideia não voltou (e o texto dela).
   */
  const undoConversion = async (note: AdminNote, what: string, removeTarget: () => Promise<void>) => {
    try {
      await removeTarget();
    } catch (cause) {
      notify({ message: errorText(cause, "Não deu para desfazer. Tente de novo."), tone: "error" });
      return;
    }
    try {
      await restore(note);
    } catch {
      notify({ message: `${what} saiu, mas a ideia não voltou: “${splitIdea(note).title}”. Anote de novo.`, tone: "error" });
    }
  };

  /** Apaga a ideia depois que o destino gravou. */
  const finish = async (note: AdminNote, result: Converted) => {
    converted.current.set(note.id, result);
    setFlag(setHidden, note.id, true);
    try {
      await deleteNote(note.id);
      converted.current.delete(note.id);
    } catch (cause) {
      setFlag(setHidden, note.id, false);
      const what = result.kind === "task" ? "A tarefa" : result.kind === "project" ? "O projeto" : "O rascunho";
      throw new Error(`${what} foi ${result.kind === "task" ? "criada" : "criado"}; a ideia continua aqui. Tente de novo. ${errorText(cause, "")}`.trim());
    }
  };

  const toTask = (note: AdminNote, due: string | null = null) =>
    run(note, async () => {
      try {
        const previous = converted.current.get(note.id);
        let task: AdminTask;
        if (previous?.kind === "task") task = previous.item;
        else {
          const { title, rest } = splitIdea(note);
          task = await createTask({
            title: title.slice(0, 300),
            notes: rest || null,
            status: "todo",
            position: nextPosition(store.tasks, "todo"),
            ...(due && datesSupported ? { due_date: due } : {}),
          });
          store.keep(task);
        }
        await finish(note, { kind: "task", item: task });
        notify({
          message: task.due_date ? `Virou tarefa para ${dayPhrase(task.due_date, today)}` : "Virou tarefa",
          actions: [
            {
              label: "Desfazer",
              onClick: () =>
                undoConversion(note, "A tarefa", async () => {
                  await deleteTask(task.id);
                  store.drop(task.id);
                }),
            },
          ],
        });
      } catch (cause) {
        notify({ message: errorText(cause, "Não deu para virar tarefa."), tone: "error" });
      }
    });

  const toProject = (note: AdminNote) =>
    run(note, async () => {
      try {
        const previous = converted.current.get(note.id);
        let project: AdminWorkspaceProject;
        if (previous?.kind === "project") project = previous.item;
        else {
          const { title, rest } = splitIdea(note);
          project = await createWorkspaceProject({ title: title.slice(0, 160), goal: rest.slice(0, 2000), status: "active" });
        }
        await finish(note, { kind: "project", item: project });
        notify({
          message: "Projeto criado",
          actions: [
            { label: "Abrir", onClick: () => navigate(`${path("projetos")}?item=${encodeURIComponent(project.id)}`) },
            {
              label: "Desfazer",
              onClick: () => undoConversion(note, "O projeto", () => deleteWorkspaceProject(project.id)),
            },
          ],
        });
      } catch (cause) {
        notify({ message: errorText(cause, "Não deu para criar o projeto."), tone: "error" });
      }
    });

  const toDraft = (note: AdminNote) =>
    run(note, async () => {
      try {
        const previous = converted.current.get(note.id);
        let id: string;
        if (previous?.kind === "draft") id = previous.id;
        else {
          const draft = await createDraft({ title: splitIdea(note).title.slice(0, 200), content: note.content });
          window.dispatchEvent(new CustomEvent("admin-workspace-entry-created", { detail: { type: "draft", item: draft } }));
          id = draft.id;
        }
        await finish(note, { kind: "draft", id });
        notify({
          message: "Rascunho criado",
          actions: [
            { label: "Abrir", onClick: () => navigate(`${path("rascunhos")}?item=${encodeURIComponent(id)}`) },
            {
              label: "Desfazer",
              onClick: () =>
                undoConversion(note, "O rascunho", async () => {
                  await deleteDraft(id);
                  window.dispatchEvent(new CustomEvent("admin-workspace-entry-removed", { detail: { type: "draft", id } }));
                }),
            },
          ],
        });
      } catch (cause) {
        notify({ message: errorText(cause, "Não deu para criar o rascunho."), tone: "error" });
      }
    });

  const remove = (note: AdminNote) =>
    run(note, async () => {
      setFlag(setHidden, note.id, true);
      try {
        await deleteNote(note.id);
        notify({
          message: "Ideia excluída",
          actions: [
            {
              label: "Desfazer",
              onClick: async () => {
                try {
                  await restore(note);
                } catch (cause) {
                  notify({ message: errorText(cause, "Não deu para desfazer."), tone: "error" });
                }
              },
            },
          ],
        });
      } catch (cause) {
        setFlag(setHidden, note.id, false);
        notify({ message: errorText(cause, "Não deu para excluir."), tone: "error" });
      }
    });

  // "Virar tarefa para…": Sem data · Hoje · Amanhã · os 7 dias depois de amanhã.
  const taskDays = datesSupported ? dateMenuOptions(today, nextDaysFrom(today)) : null;
  const actions = { toTask, toProject, toDraft, remove, edit: setEditing, busy, taskDays, today };
  const list = (items: AdminNote[]) => (
    <ul className="pn-column-list">
      {items.map((note) => (
        <IdeaCard key={note.id} note={note} {...actions} />
      ))}
    </ul>
  );

  const ideasColumn = (
    <section className="pn-column pn-column-ideas" aria-labelledby="pn-col-ideias">
      <div className="pn-column-head">
        <h2 id="pn-col-ideias" className="pn-column-title">
          Ideias
        </h2>
        <span className="pn-column-count" aria-hidden="true">
          {visible.length}
        </span>
      </div>
      {visible.length > SEARCH_FROM && (
        <input
          type="search"
          className="pn-search"
          aria-label="Buscar ideias"
          placeholder="Buscar"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      {loading && !visible.length ? (
        <p className="pn-column-empty">Carregando…</p>
      ) : searching ? (
        found.length ? list(found) : <p className="pn-column-empty">Nada encontrado.</p>
      ) : (
        <>
          {groups.recent.length ? list(groups.recent) : !groups.older.length && <p className="pn-column-empty"><span>Nenhuma ideia.</span></p>}
          {groups.older.length > 0 && (
            <div className="pn-older">
              <button
                type="button"
                className="pn-disclosure"
                aria-expanded={olderOpen}
                onClick={() => setOlderOpen((value) => !value)}
              >
                <ChevronDown size={16} className="pn-disclosure-icon" aria-hidden="true" />
                Mais antigas ({groups.older.length})
              </button>
              {olderOpen && list(groups.older)}
            </div>
          )}
        </>
      )}
    </section>
  );

  return (
    <div className="pn-page pn-ideas">
      <header className="pn-page-head">
        <h1 className="pn-title">Ideias e tarefas</h1>
        <Lead
          text={ideasLead(
            visible.length,
            store.tasks.filter((task) => task.status === "todo").length,
            store.tasks.filter((task) => task.status === "doing").length,
          )}
        />
      </header>
      <IdeaField shortcutHint />
      <TasksBoard
        barStart={
          <div className="pn-segmented pn-board-switch" role="group" aria-label="Mostrar">
            <button type="button" aria-pressed={view === "ideas"} onClick={() => setView("ideas")}>
              Ideias
            </button>
            <button type="button" aria-pressed={view === "tasks"} onClick={() => setView("tasks")}>
              Tarefas
            </button>
          </div>
        }
        store={store}
        loading={loading}
        error={error}
        onRetry={onRetry}
        projects={projects}
        today={today}
        datesSupported={datesSupported}
        requestedId={requestedId}
        onRequestedClosed={() =>
          navigate({ pathname: location.pathname, search: withoutParam(location.search, "item"), hash: location.hash }, { replace: true })
        }
        ideasColumn={ideasColumn}
        view={view}
      />
      {editing && <IdeaDialog note={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

interface IdeaCardProps {
  note: AdminNote;
  busy: Set<string>;
  /** Os dias do menu "Virar tarefa para…"; sem a coluna de datas, só a seta. */
  taskDays: { label: string; day: string }[] | null;
  toTask: (note: AdminNote, due?: string | null) => void;
  toProject: (note: AdminNote) => void;
  toDraft: (note: AdminNote) => void;
  remove: (note: AdminNote) => void;
  edit: (note: AdminNote) => void;
  today: string;
}

function IdeaCard({ note, busy, taskDays, toTask, toProject, toDraft, remove, edit, today }: IdeaCardProps) {
  const { title, rest } = splitIdea(note);
  const working = busy.has(note.id);
  const created = instantDay(note.created_at);
  return (
    <li className="pn-idea" aria-busy={working || undefined}>
      <button type="button" className="pn-idea-text" onClick={() => edit(note)}>
        <span className="pn-idea-title">{title}</span>
        {rest && <span className="pn-idea-rest">{rest}</span>}
      </button>
      <div className="pn-idea-actions">
        {created && (
          <time className="pn-idea-date" dateTime={created} aria-hidden="true">
            {formatarData(created, today)}
          </time>
        )}
        {taskDays ? (
          <Menu
            label={`Virar tarefa: ${title}`}
            buttonClassName="pn-idea-task"
            heading="Virar tarefa para"
            disabled={working}
            items={[
              { label: "Sem data", onSelect: () => toTask(note, null) },
              ...taskDays.map((option, index) => ({
                label: option.label,
                separated: index === 0 || index === 2,
                onSelect: () => toTask(note, option.day),
              })),
            ]}
          >
            Tarefa
          </Menu>
        ) : (
          <button
            type="button"
            className="pn-idea-task"
            aria-label={`Virar tarefa: ${title}`}
            disabled={working}
            onClick={() => toTask(note)}
          >
            Tarefa
          </button>
        )}
        <Menu
          label={`Mais ações: ${title}`}
          buttonClassName="pn-icon-button"
          title="Mais ações"
          disabled={working}
          items={[
            { label: "Virar projeto", onSelect: () => toProject(note) },
            { label: "Virar rascunho", onSelect: () => toDraft(note) },
            { label: "Excluir", onSelect: () => remove(note), separated: true },
          ]}
        >
          <MoreHorizontal size={16} aria-hidden="true" />
        </Menu>
      </div>
    </li>
  );
}

/** Editar o texto de uma ideia. */
function IdeaDialog({ note, onClose }: { note: AdminNote; onClose: () => void }) {
  const [text, setText] = useState(note.title ? `${note.title}\n${note.content}`.trim() : note.content);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const content = text.trim();
    if (!content || saving) return;
    setSaving(true);
    setError("");
    try {
      await updateNote(note.id, { title: null, content });
      onClose();
    } catch (cause) {
      setError(errorText(cause, "Não deu para salvar. O texto continua aqui."));
      setSaving(false);
    }
  };
  return (
    <WorkspaceDialog title="Ideia" onClose={() => !saving && onClose()}>
      <form className="pn-form" onSubmit={(event) => void save(event)}>
        <label className="pn-field">
          <span>Texto</span>
          <textarea data-autofocus rows={6} maxLength={4000} value={text} disabled={saving} onChange={(event) => setText(event.target.value)} />
        </label>
        {error && (
          <p role="alert" className="pn-error">
            {error}
          </p>
        )}
        <div className="pn-dialog-footer">
          <button type="button" className="pn-button" disabled={saving} onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="pn-button pn-button-primary" disabled={saving || !text.trim()}>
            {saving ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
