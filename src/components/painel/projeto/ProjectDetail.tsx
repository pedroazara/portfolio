import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Pencil } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import type { PersonalWorkspaceData } from "../../../hooks/usePersonalWorkspace";
import { createLink } from "../../../lib/adminToolsService";
import { formatDayMonth } from "../../../lib/painelCalendar";
import { dueLabel, nextProjectTask, projectColumn, projectTasks } from "../../../lib/painelTasks";
import type { AdminWorkspaceProject, WorkspaceProjectUpdate } from "../../../lib/workspaceProjectsService";
import { useToast } from "../Toast";
import type { useTaskOverrides } from "../useTaskOverrides";
import LegacyChecklist from "./LegacyChecklist";
import Notebook from "./Notebook";
import NotebookHistory from "./NotebookHistory";
import ProjectBoard from "./ProjectBoard";
import ProjectLinks from "./ProjectLinks";
import { errorMessage, statusLabel } from "./shared";
import { NewTask, NowTask, OpenTask, ResultForm, TaskRow, type TaskScope } from "./TaskParts";
import { useProjectWriter } from "./useProjectWriter";
import ProjectPost, { usePostDraft } from "./ProjectPost";
import { useTaskActions } from "./useTaskActions";
import { useTaskAgenda } from "./useTaskAgenda";

/** `&vista=quadro` ou `&vista=post` no endereço: o Voltar do navegador fecha a vista, não o projeto. */
const VIEW_PARAM = "vista";
const NEXT_SHOWN = 6;

const narrowQuery = "(max-width: 640px)";
const useNarrow = () =>
  useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(narrowQuery);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => window.matchMedia(narrowQuery).matches,
  );

interface Props {
  key?: React.Key;
  project: AdminWorkspaceProject;
  projects: AdminWorkspaceProject[];
  taskStore: ReturnType<typeof useTaskOverrides>;
  workspace: PersonalWorkspaceData;
  loading: boolean;
  error: string;
  actionError: string;
  today: string;
  datesSupported: boolean;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onReload: () => Promise<void>;
  onBack: () => void;
  onEdit: (project: AdminWorkspaceProject) => void;
  onOpenLink: (id: string) => void;
  onOpenDraft: (id: string) => void;
  /** A linha do projeto do site, quando há vínculo. */
  children?: React.ReactNode;
}

/**
 * O projeto aberto: a folha do caderno (o que aconteceu por último, a linha
 * para escrever e a tarefa de agora), o que vem depois ao lado e o
 * histórico embaixo. "Abrir quadro" troca a lista pelas três colunas.
 */
export default function ProjectDetail(props: Props) {
  const { projects, taskStore, workspace, loading, error, actionError, today, datesSupported, headingRef, onReload } = props;
  const notify = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const narrow = useNarrow();
  const reload = useRef(onReload);
  reload.current = onReload;
  const stableReload = useCallback(() => reload.current(), []);
  const writer = useProjectWriter(props.project, taskStore.tasks, taskStore.keep, stableReload);
  const { project } = writer;
  const agenda = useTaskAgenda(today);
  const actions = useTaskActions(writer, taskStore.tasks, projects, taskStore.drop, today, agenda.reservation);
  const post = usePostDraft(project.id);
  const scope: TaskScope = { writer, actions, agenda, projects, today, datesSupported };
  const [editing, setEditing] = useState<string | null>(null);
  const view = new URLSearchParams(location.search).get(VIEW_PARAM);
  const board = view === "quadro";
  const writing = view === "post";
  const ready = !loading && !error;

  const openView = (name: "quadro" | "post") => {
    const params = new URLSearchParams(location.search);
    params.set("item", project.id);
    params.set(VIEW_PARAM, name);
    navigate({ search: `?${params}` }, { state: { fromView: view ?? "caderno" } });
  };
  const closeView = () => {
    // Aberta daqui, fechar é voltar; aberta por um endereço direto, só troca a tela.
    if ((location.state as { fromView?: string } | null)?.fromView) return void navigate(-1);
    const params = new URLSearchParams(location.search);
    params.delete(VIEW_PARAM);
    navigate({ search: `?${params}` }, { replace: true });
  };
  const toggleBoard = () => (board ? closeView() : openView("quadro"));
  const lastView = useRef(view);
  useEffect(() => {
    const before = lastView.current;
    if (before === view) return;
    lastView.current = view;
    actions.open(null);
    setEditing(null);
    // O post foca o próprio título; ao sair dele, o foco volta ao botão que o abriu.
    const target = before === "post" ? "[data-post-open]" : "[data-board-toggle]";
    if (!writing) document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }, [view]);

  const say = (message: string, undo?: () => Promise<unknown>) =>
    notify({
      message,
      actions: undo && [
        {
          label: "Desfazer",
          onClick: () =>
            undo().then(
              () => undefined,
              (cause) => notify({ message: errorMessage(cause, "Não deu para desfazer."), tone: "error" }),
            ),
        },
      ],
    });
  const fail = (cause: unknown) => notify({ message: errorMessage(cause, "Não deu para salvar. Tente de novo."), tone: "error" });

  const setResolved = (id: string, resolved: boolean) =>
    writer.writeProject((latest) => ({
      updates: (latest.updates ?? []).map((entry) => (entry.id === id ? { ...entry, resolved } : entry)),
    }));
  const resolve = async (entry: WorkspaceProjectUpdate) => {
    const resolved = !entry.resolved;
    try {
      await setResolved(entry.id, resolved);
      say(resolved ? "Impedimento resolvido" : "Impedimento reaberto", () => setResolved(entry.id, !resolved));
    } catch (cause) {
      fail(cause);
      await writer.reload().catch(() => undefined);
    }
  };

  // Um endereço sozinho no caderno vai para os Links. Se ele já existe lá (ou
  // foi criado numa tentativa que falhou depois), usa o mesmo.
  const createdLinks = useRef(new Map<string, string>());
  const saveLink = async (address: string) => {
    const known = workspace.links.find((link) => link.url === address)?.id ?? createdLinks.current.get(address);
    const id = known ?? (await createLink({ url: address, title: new URL(address).hostname.replace(/^www\./, "") })).id;
    createdLinks.current.set(address, id);
    await writer.writeProject((latest) => (latest.link_ids.includes(id) ? null : { link_ids: [...latest.link_ids, id] }));
    say("Guardado nos links");
  };

  const finish = async () => {
    const before = project.status;
    try {
      await writer.writeProject(() => ({ status: "completed" }));
      say("Projeto concluído", () => writer.writeProject(() => ({ status: before })));
    } catch (cause) {
      fail(cause);
    }
  };

  const own = projectTasks(project, actions.tasks);
  const now = nextProjectTask(project, actions.tasks);
  const next = [...projectColumn(project, actions.tasks, "doing"), ...projectColumn(project, actions.tasks, "todo")].filter(
    (task) => task.id !== now?.id,
  );
  const shownNext = next.filter((task, index) => index < NEXT_SHOWN || task.id === actions.openId);
  // No quadro com espaço, a pergunta fica no próprio cartão, em Feitas.
  const asked = !ready || (board && !narrow) ? [] : own.filter((task) => task.status === "done" && actions.results[task.id] !== undefined);
  const blocked = (project.updates ?? []).some((entry) => entry.kind === "blocker" && !entry.resolved);
  const late = Boolean(project.due_date && project.due_date < today && project.status !== "completed");
  const written = Boolean(project.updates?.length);

  if (writing)
    return <ProjectPost project={project} state={post} today={today} onBack={closeView} onOpenDraft={props.onOpenDraft} />;

  return (
    <div className="pn-cad">
      <div className="pn-detail-bar">
        <button type="button" className="pn-back" onClick={props.onBack}>
          ← Projetos
        </button>
        <div className="pn-cad-bar-actions">
          <button type="button" className="pn-button" data-post-open onClick={() => openView("post")}>
            {post[0].blocks || post[0].draftId ? "Continuar post" : "Escrever post"}
          </button>
          <button type="button" className="pn-button" onClick={() => props.onEdit(project)}>
            <Pencil size={14} aria-hidden="true" /> Editar
          </button>
        </div>
      </div>
      <header className="pn-cad-head">
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="pn-title">
            {project.title}
          </h1>
          <span className="pn-project-state" data-status={project.status}>
            {statusLabel(project.status)}
          </span>
          {project.due_date && (
            <span className={late ? "pn-flag" : "pn-mono"} data-late={late || undefined}>
              {late ? dueLabel(project.due_date, today) : `prazo ${formatDayMonth(project.due_date, today)}`}
            </span>
          )}
        </div>
        {/* Sem nada anotado, o objetivo é a frase da folha. */}
        {written && project.goal && !board && <p className="pn-cad-goal">{project.goal}</p>}
        {props.children}
      </header>
      {actionError && (
        <div className="pn-alert" role="alert">
          <span>{actionError}</span>
        </div>
      )}

      <div className="pn-cad-layout" data-board={board || undefined}>
        <Notebook writer={writer} today={today} board={board} editing={editing} onEdit={setEditing} onResolve={(entry) => void resolve(entry)} onLink={saveLink}>
          {asked.map((task) => (
            <div key={task.id} className="pn-cad-foot pn-cad-foot-ask">
              <ResultForm task={task} actions={actions} autoFocus />
            </div>
          ))}
          {!board && ready && now && (
            <section className="pn-cad-foot pn-cad-now" aria-label="Agora" data-task={now.id}>
              {actions.openId === now.id ? <OpenTask key={now.id} task={now} scope={scope} /> : <NowTask task={now} scope={scope} />}
            </section>
          )}
          {!board && ready && !now && own.length > 0 && !blocked && project.status !== "completed" && (
            <div className="pn-cad-foot pn-cad-now">
              <p className="pn-cad-now-main">Todas as tarefas feitas.</p>
              <button type="button" className="pn-button" onClick={() => void finish()}>
                Encerrar projeto
              </button>
            </div>
          )}
        </Notebook>

        {board ? (
          ready ? (
            <ProjectBoard scope={scope} onClose={toggleBoard} />
          ) : (
            <p className="pn-quiet">{loading ? "Carregando…" : "As tarefas voltam quando a conexão voltar."}</p>
          )
        ) : (
          <>
            <aside className="pn-cad-side">
              <section aria-label="Tarefas do projeto">
                <div className="pn-cad-side-head">
                  <h2>{next.length ? "Depois" : "Tarefas"}</h2>
                  {ready && own.length > 0 && (
                    <button type="button" className="pn-link" data-board-toggle onClick={toggleBoard}>
                      Abrir quadro
                    </button>
                  )}
                </div>
                {!ready ? (
                  <p className="pn-quiet">{loading ? "Carregando…" : "As tarefas voltam quando a conexão voltar."}</p>
                ) : (
                  <>
                    <ul>
                      {shownNext.map((task) => (
                        <li key={task.id} className="pn-cad-row" data-task={task.id} data-status={task.status}>
                          {actions.openId === task.id ? <OpenTask key={task.id} task={task} scope={scope} /> : <TaskRow task={task} scope={scope} />}
                        </li>
                      ))}
                    </ul>
                    {next.length > shownNext.length && (
                      <button type="button" className="pn-link pn-cad-more" onClick={toggleBoard}>
                        Mais {next.length - shownNext.length} no quadro
                      </button>
                    )}
                    <NewTask scope={scope} />
                  </>
                )}
              </section>
              <ProjectLinks writer={writer} workspace={workspace} unavailable={!ready} onOpenLink={props.onOpenLink} />
              <LegacyChecklist writer={writer} tasks={taskStore.tasks} datesSupported={datesSupported} today={today} />
            </aside>
            <NotebookHistory writer={writer} today={today} editing={editing} onEdit={setEditing} onResolve={(entry) => void resolve(entry)} />
          </>
        )}
      </div>
    </div>
  );
}
