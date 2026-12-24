import React, { useEffect, useMemo, useRef, useState } from "react";
import Lead from "./Lead";
import { seguirLuz, tocarLuz } from "../fx/luz";
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarDays, Check, ChevronDown, Pencil, Plus, Trash2, Unlink } from "lucide-react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import DateMenu from "./DateMenu";
import ProjectLog from "./ProjectLog";
import TaskDialog from "./TaskDialog";
import { moveTaskToProject } from "./taskProject";
import { useToast } from "./Toast";
import { useToday } from "./useToday";
import { useTaskOverrides } from "./useTaskOverrides";
import { useTaskDueDateSupport } from "../../hooks/useTaskDueDateSupport";
import type { PersonalWorkspaceData } from "../../hooks/usePersonalWorkspace";
import type { Project } from "../../types";
import { useLocalePath } from "../../lib/routes";
import { slugOf } from "../../utils/slug";
import {
  createLink,
  createTask,
  probeTaskDueDate,
  taskDueDateSupport,
  updateTask,
  type AdminLink,
  type AdminTask,
} from "../../lib/adminToolsService";
import {
  createWorkspaceProject,
  deleteWorkspaceProject,
  updateWorkspaceProject,
  WorkspaceProjectConflictError,
  type AdminWorkspaceProject,
} from "../../lib/workspaceProjectsService";
import {
  dueLabel,
  legacyAsTasks,
  legacyDone,
  legacyItems,
  legacyMovedPatch,
  linkTaskPatch,
  nextPosition,
  nextProjectTask,
  projectTasks,
  sortProjectTasks,
  splitProjects,
  unlinkTaskPatch,
} from "../../lib/painelTasks";
import { formatDayMonth } from "../../lib/painelCalendar";
import { dayPhrase, nextDaysFrom, wasDay } from "../../lib/painelToday";
import { projectsLead } from "../../lib/painelLead";

interface Props {
  projects: AdminWorkspaceProject[];
  loading: boolean;
  error: string;
  onReload: () => Promise<void>;
  workspace: PersonalWorkspaceData;
  workspaceLoading: boolean;
  workspaceError: string;
  requestedId?: string | null;
  portfolioProjects: Project[];
  portfolioLoading?: boolean;
  portfolioError?: boolean;
  requestedPortfolioId?: string | null;
  onOpenItem: (tab: "tarefas" | "links", id: string) => void;
  onSelectProject?: (id: string | null) => void;
}

type Status = AdminWorkspaceProject["status"];
const STATUSES: { value: Status; label: string }[] = [
  { value: "active", label: "Em andamento" },
  { value: "planned", label: "Planejado" },
  { value: "paused", label: "Em pausa" },
  { value: "completed", label: "Concluído" },
];
const statusLabel = (status: Status) => STATUSES.find((item) => item.value === status)?.label ?? "";

const initialForm = { title: "", goal: "", due_date: "", status: "active" as Status, portfolio_project_id: "" };

function portfolioForm(project: Project) {
  return {
    ...initialForm,
    title: project.title.slice(0, 160),
    goal: (project.description || "").slice(0, 2000),
    portfolio_project_id: project.id,
    status: project.emPlanejamento ? ("planned" as Status) : ("active" as Status),
  };
}

function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

function referenceUrl(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Projetos: uma lista de uma linha (nome · próxima tarefa · prazo) e o
 * detalhe com Tarefas, Registro e Links. A lógica frágil do painel antigo
 * (?item, ?item=new, ?portfolio=, duplicado do portfólio, ids órfãos,
 * tarefa criada sem duplicar, concorrência otimista) foi copiada como
 * estava.
 */
export default function ProjectsPage({
  projects,
  loading,
  error,
  onReload,
  workspace,
  workspaceLoading,
  workspaceError,
  requestedId,
  portfolioProjects,
  portfolioLoading = false,
  portfolioError = false,
  requestedPortfolioId,
  onOpenItem,
  onSelectProject,
}: Props) {
  const lp = useLocalePath();
  const notify = useToast();
  const today = useToday();
  const datesSupported = useTaskDueDateSupport();
  const taskStore = useTaskOverrides(workspace.tasks);
  const allTasks = taskStore.tasks;
  const [selectedId, setSelectedId] = useState<string | null>(requestedId && requestedId !== "new" ? requestedId : null);
  const [editor, setEditor] = useState<"new" | AdminWorkspaceProject | null>(null);
  const [form, setForm] = useState(initialForm);
  const [formError, setFormError] = useState("");
  const [actionError, setActionError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AdminWorkspaceProject | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [busy, setBusy] = useState("");
  const pending = useRef(false);
  const [completedOpen, setCompletedOpen] = useState(false);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const handledPortfolioRequest = useRef<string | null>(null);
  const portfolioUnavailable = portfolioLoading || portfolioError;
  const publicById = useMemo(() => new Map(portfolioProjects.map((project) => [project.id, project])), [portfolioProjects]);

  // ------------------------------------------------- ?item, ?item=new, ?portfolio= (copiado)
  useEffect(() => {
    if (requestedId === "new") {
      setSelectedId(null);
      setForm(initialForm);
      setFormError("");
      setEditor("new");
    } else setSelectedId(requestedId || null);
  }, [requestedId]);
  useEffect(() => {
    if (!requestedPortfolioId) {
      handledPortfolioRequest.current = null;
      return;
    }
    if (loading || error || portfolioUnavailable || handledPortfolioRequest.current === requestedPortfolioId) return;
    handledPortfolioRequest.current = requestedPortfolioId;
    const existing = projects.find((project) => project.portfolio_project_id === requestedPortfolioId);
    if (existing) {
      setSelectedId(existing.id);
      onSelectProject?.(existing.id);
      return;
    }
    const publicProject = publicById.get(requestedPortfolioId);
    if (!publicProject) {
      setActionError(
        "Este projeto do portfólio não está mais disponível. Você pode acompanhar outro projeto ou criar um projeto pessoal.",
      );
      return;
    }
    setSelectedId(null);
    setForm(portfolioForm(publicProject));
    setFormError("");
    setEditor("new");
  }, [requestedPortfolioId, loading, error, portfolioUnavailable, projects, publicById, onSelectProject]);

  const selected = projects.find((project) => project.id === selectedId);
  const selectedPublic = selected?.portfolio_project_id ? publicById.get(selected.portfolio_project_id) : undefined;
  const selectedProjectId = selected?.id;
  useEffect(() => {
    if (selectedProjectId) detailHeading.current?.focus();
  }, [selectedProjectId]);

  function closeDetail() {
    const previousId = selectedId;
    setSelectedId(null);
    onSelectProject?.(null);
    setActionError("");
    requestAnimationFrame(() => ((previousId && rowRefs.current.get(previousId)) || listHeading.current)?.focus());
  }
  function openProject(id: string) {
    setActionError("");
    setSelectedId(id);
    onSelectProject?.(id);
  }
  function openEditor(project?: AdminWorkspaceProject) {
    setForm(
      project
        ? {
            title: project.title,
            goal: project.goal,
            due_date: project.due_date || "",
            status: project.status,
            portfolio_project_id: project.portfolio_project_id || "",
          }
        : initialForm,
    );
    setFormError("");
    setEditor(project || "new");
  }
  function changePortfolioLink(id: string) {
    const linked = publicById.get(id);
    setForm((current) => ({
      ...current,
      portfolio_project_id: id,
      title: current.title.trim() ? current.title : (linked?.title || "").slice(0, 160),
      goal: current.goal.trim() ? current.goal : (linked?.description || "").slice(0, 2000),
    }));
  }
  function closeEditor() {
    if (!pending.current) {
      setEditor(null);
      if (editor === "new" && (requestedId === "new" || requestedPortfolioId)) onSelectProject?.(null);
    }
  }
  async function perform(key: string, action: () => Promise<void>, setError = setActionError) {
    if (pending.current) return;
    pending.current = true;
    setBusy(key);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause, "Não deu para salvar. Tente de novo."));
    } finally {
      pending.current = false;
      setBusy("");
    }
  }
  async function saveProject(event: React.FormEvent) {
    event.preventDefault();
    if (!editor) return;
    const title = form.title.trim();
    if (!title) {
      setFormError("Dê um nome ao projeto.");
      return;
    }
    const duplicate =
      form.portfolio_project_id &&
      projects.find(
        (project) =>
          project.portfolio_project_id === form.portfolio_project_id && (editor === "new" || project.id !== editor.id),
      );
    if (duplicate) {
      if (editor === "new") {
        setEditor(null);
        setSelectedId(duplicate.id);
        onSelectProject?.(duplicate.id);
        notify({ message: "Este projeto já tem um acompanhamento. Ele foi aberto para você." });
      } else
        setFormError(
          "Este projeto do portfólio já tem um acompanhamento. Escolha outro projeto ou mantenha este como pessoal.",
        );
      return;
    }
    await perform(
      "project",
      async () => {
        const input = {
          title,
          goal: form.goal.trim(),
          due_date: form.due_date || null,
          status: form.status,
          portfolio_project_id: form.portfolio_project_id || null,
        };
        const saved =
          editor === "new"
            ? await createWorkspaceProject(input)
            : await updateWorkspaceProject(editor.id, input, editor.updated_at);
        setSelectedId(saved.id);
        onSelectProject?.(saved.id);
        setEditor(null);
        notify({ message: editor === "new" ? "Projeto criado" : "Projeto salvo" });
        try {
          await onReload();
        } catch (cause) {
          setActionError(
            errorMessage(cause, "O projeto foi salvo, mas não deu para atualizar a lista. Atualize para ver a versão salva."),
          );
        }
      },
      setFormError,
    );
  }
  async function removeProject(project: AdminWorkspaceProject) {
    await perform(
      "delete",
      async () => {
        await deleteWorkspaceProject(project.id);
        await onReload();
        setDeleteTarget(null);
        closeDetail();
        notify({ message: "Projeto excluído. As tarefas e os links continuam salvos." });
      },
      setDeleteError,
    );
  }

  const { open, completed } = useMemo(() => splitProjects(projects), [projects]);

  // ------------------------------------------------------------------ lista
  if (!selected) {
    const row = (project: AdminWorkspaceProject) => {
      const next = nextProjectTask(project, allTasks);
      const late = Boolean(project.due_date && project.due_date < today && project.status !== "completed");
      const own = project.task_ids
        .map((id) => allTasks.find((task) => task.id === id))
        .filter((task): task is NonNullable<typeof task> => Boolean(task));
      const doneCount = own.filter((task) => task.status === "done").length;
      return (
        <li key={project.id}>
          <button
            type="button"
            className="pn-project-row pn-luz-host"
            data-status={project.status}
            onPointerMove={seguirLuz}
            onPointerDown={tocarLuz}
            ref={(node) => {
              if (node) rowRefs.current.set(project.id, node);
              else rowRefs.current.delete(project.id);
            }}
            onClick={() => openProject(project.id)}
          >
            <span className="pn-luz" aria-hidden="true" />
            <span className="pn-project-name">
              <span className="pn-sublinha">{project.title}</span>
              <ArrowUpRight size={16} aria-hidden="true" className="pn-project-arrow" />
            </span>
            <span className="pn-project-state" data-status={project.status}>
              <span className="pn-sr-only">, </span>
              {statusLabel(project.status).toLowerCase()}
            </span>
            {project.due_date && (
              <span className={`pn-project-due${late ? " pn-flag" : " pn-mono"}`} data-late={late || undefined}>
                <span className="pn-sr-only">, </span>
                {project.status === "completed" ? formatDayMonth(project.due_date, today) : dueLabel(project.due_date, today)}
              </span>
            )}
            {project.goal && <span className="pn-project-goal-short">{project.goal}</span>}
            <span className="pn-project-next">
              <span className="pn-project-next-label" aria-hidden="true">
                Próxima
              </span>
              <span className="pn-project-next-title">{workspaceLoading ? "" : next?.title ?? "Sem próxima tarefa"}</span>
            </span>
            {own.length > 0 && (
              <span className="pn-project-progress" aria-label={`${doneCount} de ${own.length} tarefas feitas`}>
                <span className="pn-task-ticks" aria-hidden="true">
                  {own.map((task) => (
                    <span key={task.id} data-done={task.status === "done" || undefined} data-doing={task.status === "doing" || undefined} />
                  ))}
                </span>
                <span className="pn-mono" aria-hidden="true">
                  {doneCount}/{own.length}
                </span>
              </span>
            )}
          </button>
        </li>
      );
    };
    const lead = projectsLead({
      active: open.filter((project) => project.status === "active").length,
      planned: open.filter((project) => project.status === "planned").length,
      paused: open.filter((project) => project.status === "paused").length,
      late: open.filter((project) => project.due_date && project.due_date < today).length,
    });
    return (
      <div className="pn-page pn-projects">
        <div className="pn-page-head">
          <h1 ref={listHeading} tabIndex={-1} className="pn-title">
            Projetos
          </h1>
          <button
            type="button"
            className="pn-button pn-button-primary"
            disabled={Boolean(error) || loading}
            onClick={() => openEditor()}
          >
            <Plus size={16} aria-hidden="true" />
            Novo projeto
          </button>
          {!loading && !error && <Lead text={lead} />}
        </div>
        {(error || actionError) && (
          <div className="pn-alert" role="alert">
            <span>{actionError || error}</span>
            {error && (
              <button type="button" className="pn-link" disabled={Boolean(busy)} onClick={() => void onReload()}>
                Tentar de novo
              </button>
            )}
          </div>
        )}
        {loading ? (
          <p className="pn-quiet">Carregando…</p>
        ) : (
          <>
            {open.length ? (
              <ul className="pn-project-list" aria-label="Projetos abertos">
                {open.map(row)}
              </ul>
            ) : (
              !error && <p className="pn-quiet pn-empty-box"><span>Nenhum projeto.</span></p>
            )}
            {completed.length > 0 && (
              <section className="pn-section pn-projects-completed" aria-labelledby="pn-projects-done">
                <h2 id="pn-projects-done" className="pn-section-title">
                  <button
                    type="button"
                    className="pn-disclosure"
                    aria-expanded={completedOpen}
                    onClick={() => setCompletedOpen((value) => !value)}
                  >
                    <ChevronDown size={16} className="pn-disclosure-icon" aria-hidden="true" />
                    Concluídos ({completed.length})
                  </button>
                </h2>
                {completedOpen && (
                  <ul className="pn-project-list" aria-label="Projetos concluídos">
                    {completed.map(row)}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
        {editor && (
          <ProjectEditor
            editor={editor}
            form={form}
            setForm={setForm}
            formError={formError}
            busy={busy}
            projects={projects}
            portfolioProjects={portfolioProjects}
            publicById={publicById}
            portfolioUnavailable={portfolioUnavailable}
            portfolioLoading={portfolioLoading}
            onPortfolio={changePortfolioLink}
            onClose={closeEditor}
            onSubmit={saveProject}
          />
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- detalhe
  const late = Boolean(selected.due_date && selected.due_date < today && selected.status !== "completed");
  return (
    <div className="pn-page pn-projects pn-project-detail">
      <div className="pn-detail-bar">
        <button type="button" className="pn-back" onClick={closeDetail}>
          ← Projetos
        </button>
        <span className="pn-detail-actions">
          <button type="button" className="pn-button" disabled={Boolean(busy)} onClick={() => openEditor(selected)}>
            <Pencil size={14} aria-hidden="true" /> Editar
          </button>
          <button
            type="button"
            className="pn-button pn-button-icon"
            aria-label={`Excluir projeto ${selected.title}`}
            title="Excluir projeto"
            disabled={Boolean(busy)}
            onClick={() => {
              setDeleteError("");
              setDeleteTarget(selected);
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </span>
      </div>
      <header className="pn-project-head">
        <h1 ref={detailHeading} tabIndex={-1} className="pn-title">
          {selected.title}
        </h1>
        <p className="pn-project-meta">
          <span className="pn-project-state" data-status={selected.status}>
            {statusLabel(selected.status)}
          </span>
          {selected.due_date && (
            <span className={late ? "pn-flag" : "pn-mono"} data-late={late || undefined}>
              {late ? dueLabel(selected.due_date, today) : `prazo ${formatDayMonth(selected.due_date, today)}`}
            </span>
          )}
        </p>
        {selected.goal ? (
          <p className="pn-project-goal">{selected.goal}</p>
        ) : (
          <button type="button" className="pn-link pn-project-goal-empty" onClick={() => openEditor(selected)}>
            Definir objetivo
          </button>
        )}
        {/* Vincular e trocar o vínculo ficam no Editar; aqui só o que ele usa. */}
        {selected.portfolio_project_id && (
          <section className="pn-portfolio-line" aria-label="Vínculo com o portfólio">
            {portfolioUnavailable ? (
              <span className="pn-quiet">
                {portfolioLoading ? "Carregando o projeto do site…" : "Não deu para consultar o projeto do site."}
              </span>
            ) : selectedPublic ? (
              <>
                <span className="pn-quiet">
                  No site: {selectedPublic.title} · {selectedPublic.draft ? "Rascunho" : "Publicado"}
                </span>
                {!selectedPublic.draft && (
                  <Link className="pn-link" to={lp(`/projetos/${encodeURIComponent(slugOf(selectedPublic))}`)}>
                    Ver no site
                  </Link>
                )}
                <Link className="pn-link" to={lp(`/admin/projetos/${encodeURIComponent(slugOf(selectedPublic))}`)}>
                  Editar conteúdo
                </Link>
              </>
            ) : (
              <span className="pn-quiet">Projeto do portfólio indisponível</span>
            )}
          </section>
        )}
      </header>

      {actionError && (
        <div className="pn-alert" role="alert">
          <span>{actionError}</span>
        </div>
      )}

      <ProjectTasks
        key={`tasks-${selected.id}`}
        project={selected}
        projects={projects}
        tasks={allTasks}
        taskStore={taskStore}
        loading={workspaceLoading}
        error={workspaceError}
        today={today}
        datesSupported={datesSupported}
        onReload={onReload}
      />
      <ProjectLog key={`log-${selected.id}`} project={selected} onReload={onReload} />
      <ProjectLinks
        project={selected}
        workspace={workspace}
        unavailable={workspaceLoading || Boolean(workspaceError)}
        onReload={onReload}
        onOpenLink={(id) => onOpenItem("links", id)}
      />
      <LegacyChecklist
        key={`legacy-${selected.id}`}
        project={selected}
        tasks={allTasks}
        datesSupported={datesSupported}
        today={today}
        onReload={onReload}
      />

      {editor && (
        <ProjectEditor
          editor={editor}
          form={form}
          setForm={setForm}
          formError={formError}
          busy={busy}
          projects={projects}
          portfolioProjects={portfolioProjects}
          publicById={publicById}
          portfolioUnavailable={portfolioUnavailable}
          portfolioLoading={portfolioLoading}
          onPortfolio={changePortfolioLink}
          onClose={closeEditor}
          onSubmit={saveProject}
        />
      )}
      {deleteTarget && (
        <WorkspaceDialog title="Excluir este projeto?" onClose={() => !pending.current && setDeleteTarget(null)}>
          <div className="pn-form">
            <p>
              <strong>{deleteTarget.title}</strong> e o registro dele serão excluídos. As tarefas, os links e o projeto no
              site continuam salvos.
            </p>
            {deleteError && (
              <p className="pn-error" role="alert">
                {deleteError}
              </p>
            )}
            <div className="pn-dialog-footer">
              <button data-autofocus type="button" className="pn-button" disabled={Boolean(busy)} onClick={() => setDeleteTarget(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="pn-button pn-button-danger"
                disabled={Boolean(busy)}
                onClick={() => void removeProject(deleteTarget)}
              >
                {busy === "delete" ? "Excluindo…" : "Excluir projeto"}
              </button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ editor

interface EditorProps {
  editor: "new" | AdminWorkspaceProject;
  form: typeof initialForm;
  setForm: React.Dispatch<React.SetStateAction<typeof initialForm>>;
  formError: string;
  busy: string;
  projects: AdminWorkspaceProject[];
  portfolioProjects: Project[];
  publicById: Map<string, Project>;
  portfolioUnavailable: boolean;
  portfolioLoading: boolean;
  onPortfolio: (id: string) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent) => void;
}

function ProjectEditor({
  editor,
  form,
  setForm,
  formError,
  busy,
  projects,
  portfolioProjects,
  publicById,
  portfolioUnavailable,
  portfolioLoading,
  onPortfolio,
  onClose,
  onSubmit,
}: EditorProps) {
  return (
    <WorkspaceDialog title={editor === "new" ? "Novo projeto" : "Editar projeto"} onClose={onClose}>
      <form className="pn-form" onSubmit={(event) => void onSubmit(event)}>
        <label className="pn-field">
          <span>Nome do projeto</span>
          <input
            data-autofocus
            maxLength={160}
            required
            autoComplete="off"
            value={form.title}
            disabled={Boolean(busy)}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
          />
        </label>
        <label className="pn-field">
          <span>Objetivo</span>
          <textarea
            rows={3}
            maxLength={2000}
            value={form.goal}
            disabled={Boolean(busy)}
            onChange={(event) => setForm({ ...form, goal: event.target.value })}
          />
        </label>
        <div className="pn-field-row">
          <label className="pn-field">
            <span>Prazo</span>
            <input
              type="date"
              value={form.due_date}
              disabled={Boolean(busy)}
              onChange={(event) => setForm({ ...form, due_date: event.target.value })}
            />
          </label>
          <label className="pn-field">
            <span>Situação</span>
            <select
              value={form.status}
              disabled={Boolean(busy)}
              onChange={(event) => setForm({ ...form, status: event.target.value as Status })}
            >
              {STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="pn-field">
          <span>Projeto do portfólio</span>
          <select
            value={form.portfolio_project_id}
            disabled={Boolean(busy) || portfolioUnavailable}
            onChange={(event) => onPortfolio(event.target.value)}
          >
            <option value="">Nenhum</option>
            {form.portfolio_project_id && !publicById.has(form.portfolio_project_id) && (
              <option value={form.portfolio_project_id}>
                {portfolioUnavailable ? "Carregando vínculo…" : "Projeto do portfólio indisponível"}
              </option>
            )}
            {!portfolioUnavailable &&
              portfolioProjects.map((publicProject) => {
                const inUse = projects.some(
                  (project) =>
                    project.portfolio_project_id === publicProject.id && (editor === "new" || project.id !== editor.id),
                );
                return (
                  <option key={publicProject.id} value={publicProject.id} disabled={inUse}>
                    {publicProject.title} · {inUse ? "Já em acompanhamento" : publicProject.draft ? "Rascunho" : "Publicado"}
                  </option>
                );
              })}
          </select>
        </label>
        {portfolioUnavailable && (
          <p className="pn-quiet pn-field-hint">
            {portfolioLoading ? "Carregando os projetos do site…" : "Os projetos do site estão indisponíveis no momento."}
          </p>
        )}
        {formError && (
          <p className="pn-error" role="alert">
            {formError}
          </p>
        )}
        <div className="pn-dialog-footer">
          <button type="button" className="pn-button" disabled={Boolean(busy)} onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="pn-button pn-button-primary" disabled={Boolean(busy) || !form.title.trim()}>
            {busy === "project" ? "Salvando…" : editor === "new" ? "Criar projeto" : "Salvar alterações"}
          </button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}

// ---------------------------------------------------------------- tarefas

interface ProjectTasksProps {
  project: AdminWorkspaceProject;
  projects: AdminWorkspaceProject[];
  tasks: AdminTask[];
  taskStore: ReturnType<typeof useTaskOverrides>;
  loading: boolean;
  error: string;
  today: string;
  datesSupported: boolean;
  onReload: () => Promise<void>;
}

function ProjectTasks({
  project,
  projects,
  tasks,
  taskStore,
  loading,
  error,
  today,
  datesSupported,
  onReload,
}: ProjectTasksProps) {
  const notify = useToast();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState("");
  const pending = useRef(false);
  const [formError, setFormError] = useState("");
  // Criada mas não ligada: a próxima tentativa só liga (não duplica).
  const [createdTask, setCreatedTask] = useState<AdminTask | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  // A tarefa abre aqui mesmo: fechar o diálogo deixa você no projeto.
  const [openTask, setOpenTask] = useState<AdminTask | null>(null);
  const own = sortProjectTasks(projectTasks(project, tasks));
  const openTasks = own.filter((task) => task.status !== "done");
  const doneTasks = own.filter((task) => task.status === "done");
  const unavailable = loading || Boolean(error);

  async function perform(key: string, action: () => Promise<void>, onError: (message: string) => void) {
    if (pending.current) return;
    pending.current = true;
    setBusy(key);
    try {
      await action();
    } catch (cause) {
      onError(errorMessage(cause, "Não deu para salvar. Tente de novo."));
    } finally {
      pending.current = false;
      setBusy("");
    }
  }
  const toastError = (message: string) => notify({ message, tone: "error" });

  async function addTask(event: React.FormEvent) {
    event.preventDefault();
    if (!createdTask && !title.trim()) return;
    setFormError("");
    await perform(
      "new-task",
      async () => {
        const task =
          createdTask ||
          (await createTask({
            title: title.trim(),
            position: nextPosition(tasks, "todo"),
            ...(datesSupported && due ? { due_date: due } : {}),
          }));
        setCreatedTask(task);
        taskStore.keep(task);
        try {
          await updateWorkspaceProject(project.id, linkTaskPatch(project, task.id), project.updated_at);
        } catch (cause) {
          try {
            await onReload();
          } catch (refreshCause) {
            throw new Error(
              `A tarefa foi criada no quadro, mas não deu para vincular nem atualizar o projeto. ${errorMessage(refreshCause, "Falha ao atualizar.")} Atualize os projetos antes de tentar vincular a tarefa criada; ela não será duplicada.`,
            );
          }
          throw new Error(
            `A tarefa foi criada no quadro, mas o vínculo falhou. ${errorMessage(cause, "")} Tente vincular de novo; a tarefa não será duplicada.`,
          );
        }
        setCreatedTask(null);
        setTitle("");
        setDue("");
        try {
          await onReload();
        } catch {
          // A lista volta na próxima recarga; a tarefa já está ligada.
        }
      },
      setFormError,
    );
  }

  const setStatus = (task: AdminTask, status: AdminTask["status"], position: number) =>
    perform(
      `task-${task.id}`,
      async () => {
        taskStore.keep(await updateTask(task.id, { status, position }));
      },
      toastError,
    );

  const toggle = async (task: AdminTask) => {
    const status = task.status === "done" ? "todo" : "done";
    const before = { status: task.status, position: task.position };
    if (pending.current) return;
    let saved = false;
    await perform(
      `task-${task.id}`,
      async () => {
        taskStore.keep(await updateTask(task.id, { status, position: nextPosition(tasks, status) }));
        saved = true;
      },
      toastError,
    );
    if (!saved) return;
    notify({
      message: status === "done" ? "Tarefa feita" : "Tarefa reaberta",
      actions: [{ label: "Desfazer", onClick: () => void setStatus(task, before.status, before.position) }],
    });
  };

  const setDate = async (task: AdminTask, day: string | null) => {
    const previous = task.due_date;
    if (pending.current) return;
    let saved = false;
    await perform(
      `date-${task.id}`,
      async () => {
        taskStore.keep(await updateTask(task.id, { due_date: day }));
        saved = true;
      },
      toastError,
    );
    if (!saved) return;
    notify({
      message: day ? `Tarefa para ${dayPhrase(day, today)}` : "Tarefa sem data",
      actions: [
        {
          label: "Desfazer",
          onClick: () =>
            void perform(
              `date-${task.id}`,
              async () => {
                taskStore.keep(await updateTask(task.id, { due_date: previous }));
              },
              toastError,
            ),
        },
      ],
    });
  };

  const unlink = (task: AdminTask) =>
    perform(
      `unlink-${task.id}`,
      async () => {
        await updateWorkspaceProject(project.id, unlinkTaskPatch(project, task.id), project.updated_at);
        await onReload();
        notify({ message: "Tarefa tirada do projeto. Ela continua em Ideias." });
      },
      toastError,
    );

  const row = (task: AdminTask) => {
    const done = task.status === "done";
    const lateTask = !done && Boolean(task.due_date && task.due_date < today);
    return (
      <li
        key={task.id}
        className="pn-item pn-row pn-project-task pn-luz-host"
        data-done={done || undefined}
        data-late={lateTask || undefined}
        data-status={!done && task.status === "doing" ? "doing" : undefined}
        onPointerMove={seguirLuz}
      >
        <span className="pn-luz" aria-hidden="true" />
        <button
          type="button"
          className="pn-check"
          aria-label={`${done ? "Reabrir" : "Concluir"} ${task.title}`}
          aria-pressed={done}
          aria-disabled={busy === `task-${task.id}` || undefined}
          onClick={() => void toggle(task)}
        >
          <span className="pn-check-mark" aria-hidden="true">
            {done && <Check size={12} strokeWidth={3} />}
          </span>
        </button>
        <div className="pn-item-body">
          <div className="pn-item-line">
            <button type="button" className="pn-task-title" onClick={() => setOpenTask(task)}>
              {task.title}
            </button>
            {!done && task.status === "doing" && <span className="pn-sr-only">fazendo</span>}
          </div>
        </div>
        {/* A data na mesma linha, à direita, como na lista do dia. */}
        {!done && datesSupported && task.due_date && (
          <div className="pn-task-date">
            <DateMenu
              today={today}
              weekFrom={nextDaysFrom(today)}
              value={task.due_date}
              itemLabel={task.title}
              display={lateTask ? wasDay(task.due_date, today) : dayPhrase(task.due_date, today)}
              late={lateTask}
              quiet
              disabled={busy === `date-${task.id}`}
              onPick={(day) => void setDate(task, day)}
            />
          </div>
        )}
        <div className="pn-item-actions">
          {!done && datesSupported && !task.due_date && (
            <DateMenu
              today={today}
              weekFrom={nextDaysFrom(today)}
              value={null}
              itemLabel={task.title}
              icon={<CalendarDays size={15} aria-hidden="true" />}
              disabled={busy === `date-${task.id}`}
              onPick={(day) => void setDate(task, day)}
            />
          )}
          <button
            type="button"
            className="pn-icon-button"
            aria-label={`Desvincular tarefa ${task.title}`}
            title="Tirar do projeto"
            disabled={Boolean(busy)}
            onClick={() => void unlink(task)}
          >
            <Unlink size={14} aria-hidden="true" />
          </button>
        </div>
      </li>
    );
  };

  return (
    <section className="pn-section" aria-label="Tarefas do projeto">
      <h2 className="pn-section-title">
        Tarefas
        {own.length > 0 && (
          <span className="pn-kicker-aside" aria-hidden="true">
            {doneTasks.length}/{own.length}
          </span>
        )}
      </h2>
      {unavailable ? (
        <p className="pn-quiet">{loading ? "Carregando…" : "As tarefas voltam quando a conexão voltar."}</p>
      ) : (
        <>
          {openTasks.length > 0 ? <ul className="pn-list">{openTasks.map(row)}</ul> : <p className="pn-quiet">Nada a fazer.</p>}
          {/* O menu Data fica fora do form: o "OK" dele não pode enviar a tarefa. */}
          <div className="pn-add-row pn-project-add">
            <form id={`pn-new-task-${project.id}`} className="pn-add" onSubmit={(event) => void addTask(event)}>
              <input
                aria-label="Nova tarefa do projeto"
                placeholder="+ Tarefa"
                maxLength={300}
                autoComplete="off"
                value={title}
                disabled={Boolean(createdTask) || busy === "new-task"}
                onChange={(event) => setTitle(event.target.value)}
              />
            </form>
            {datesSupported && !createdTask && (
              <DateMenu
                today={today}
                weekFrom={nextDaysFrom(today)}
                value={due || null}
                itemLabel="nova tarefa"
                label="Data da nova tarefa"
                display={due ? dayPhrase(due, today) : undefined}
                icon={<CalendarDays size={15} aria-hidden="true" />}
                disabled={busy === "new-task"}
                onPick={(day) => setDue(day ?? "")}
              />
            )}
            {(createdTask || title.trim()) && (
              <button type="submit" form={`pn-new-task-${project.id}`} className="pn-button" disabled={Boolean(busy)}>
                {busy === "new-task" ? "Salvando…" : createdTask ? "Vincular tarefa criada" : "Adicionar"}
              </button>
            )}
          </div>
          {formError && (
            <p role="alert" className="pn-error">
              {formError}
            </p>
          )}
          {doneTasks.length > 0 && (
            <div className="pn-older">
              <button
                type="button"
                className="pn-disclosure"
                aria-expanded={doneOpen}
                onClick={() => setDoneOpen((value) => !value)}
              >
                <ChevronDown size={16} className="pn-disclosure-icon" aria-hidden="true" />
                Feitas ({doneTasks.length})
              </button>
              {doneOpen && <ul className="pn-list">{doneTasks.map(row)}</ul>}
            </div>
          )}
        </>
      )}
      {openTask && (
        <TaskDialog
          task={tasks.find((task) => task.id === openTask.id) ?? openTask}
          projects={projects}
          datesSupported={datesSupported}
          onClose={() => setOpenTask(null)}
          onSaved={taskStore.keep}
          onDeleted={(task) => {
            taskStore.drop(task.id);
            notify({ message: "Tarefa excluída" });
          }}
          onProject={async (task, projectId) => {
            await moveTaskToProject(projects, task.id, projectId);
            await onReload().catch(() => undefined);
          }}
        />
      )}
    </section>
  );
}

// ------------------------------------------------------------------- links

interface ProjectLinksProps {
  project: AdminWorkspaceProject;
  workspace: PersonalWorkspaceData;
  unavailable: boolean;
  onReload: () => Promise<void>;
  onOpenLink: (id: string) => void;
}

function ProjectLinks({ project, workspace, unavailable, onReload, onOpenLink }: ProjectLinksProps) {
  const notify = useToast();
  const [picker, setPicker] = useState(false);
  const [pickerIds, setPickerIds] = useState<string[]>([]);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerError, setPickerError] = useState("");
  const pickerVersion = useRef<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [pasted, setPasted] = useState("");
  const [created, setCreated] = useState<AdminLink[]>([]);
  const links = workspace.links.filter((link) => project.link_ids.includes(link.id));
  const query = pickerQuery.trim().toLocaleLowerCase("pt-BR");
  // Os criados aqui entram já, antes de a lista do espaço recarregar.
  const known = [...created.filter((link) => !workspace.links.some((other) => other.id === link.id)), ...workspace.links];
  const options = known.filter((link) => `${link.title} ${link.url}`.toLocaleLowerCase("pt-BR").includes(query));

  /** "Colar endereço": salva o link novo em Links e já o marca para este projeto. */
  const addPasted = async () => {
    const entered = pasted.trim();
    if (!entered || busy) return;
    const url = referenceUrl(/^[a-z][a-z\d+.-]*:/i.test(entered) ? entered : `https://${entered}`);
    if (!url) {
      setPickerError("Esse endereço não parece um link. Cole um que comece com https://.");
      return;
    }
    setBusy(true);
    setPickerError("");
    try {
      const link = await createLink({ url, title: new URL(url).hostname.replace(/^www\./, "") });
      setCreated((current) => [link, ...current]);
      setPickerIds((current) => [...current, link.id]);
      setPasted("");
    } catch (cause) {
      setPickerError(errorMessage(cause, "Não deu para salvar o link. Tente de novo."));
    } finally {
      setBusy(false);
    }
  };

  const save = async (ids: string[], version: string | undefined, after: () => void, onError: (message: string) => void) => {
    if (busy) return;
    setBusy(true);
    try {
      await updateWorkspaceProject(project.id, { link_ids: ids }, version);
      await onReload();
      after();
    } catch (cause) {
      onError(errorMessage(cause, "Não deu para salvar. Tente de novo."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="pn-section" aria-label="Links do projeto">
      <div className="pn-section-head">
        <h2 className="pn-section-title">Links</h2>
        <button
          type="button"
          className="pn-link"
          disabled={busy || unavailable}
          onClick={() => {
            setPickerIds([...project.link_ids]);
            pickerVersion.current = project.updated_at;
            setPickerQuery("");
            setPickerError("");
            setPasted("");
            setPicker(true);
          }}
        >
          + Link
        </button>
      </div>
      {links.length ? (
        <ul className="pn-list">
          {links.map((link) => (
            <li key={link.id} className="pn-item pn-link-row">
              <a
                className="pn-item-body pn-item-link"
                href={referenceUrl(link.url)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Abrir link ${link.title || link.url} em nova aba`}
              >
                {link.title || link.url}
              </a>
              <div className="pn-item-actions">
                <button
                  type="button"
                  className="pn-icon-button"
                  title="Editar link"
                  aria-label={`Editar link ${link.title || link.url}`}
                  onClick={() => onOpenLink(link.id)}
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="pn-icon-button"
                  title="Tirar do projeto"
                  aria-label={`Desvincular link ${link.title || link.url}`}
                  disabled={busy}
                  onClick={() =>
                    void save(
                      project.link_ids.filter((item) => item !== link.id),
                      project.updated_at,
                      () => notify({ message: "Link tirado do projeto. Ele continua em Links." }),
                      (message) => notify({ message, tone: "error" }),
                    )
                  }
                >
                  <Unlink size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pn-quiet pn-free-word">nenhum link</p>
      )}
      {picker && (
        <WorkspaceDialog title="Adicionar links" onClose={() => !busy && setPicker(false)}>
          <form
            className="pn-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save(pickerIds, pickerVersion.current, () => setPicker(false), setPickerError);
            }}
          >
            <span className="pn-add pn-link-paste">
              <input
                data-autofocus
                type="url"
                inputMode="url"
                aria-label="Colar endereço de um link novo"
                placeholder="Colar endereço"
                value={pasted}
                disabled={busy}
                onChange={(event) => setPasted(event.target.value)}
                onKeyDown={(event) => {
                  // Enter aqui salva o link novo, não o formulário.
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  void addPasted();
                }}
              />
              {pasted.trim() && (
                <button type="button" className="pn-chip-button" disabled={busy} onClick={() => void addPasted()}>
                  Adicionar
                </button>
              )}
            </span>
            <input
              type="search"
              className="pn-search"
              aria-label="Buscar links para vincular"
              placeholder="Buscar"
              value={pickerQuery}
              onChange={(event) => setPickerQuery(event.target.value)}
            />
            <div className="pn-picker">
              {!known.length ? (
                <p className="pn-quiet">Nenhum link salvo ainda.</p>
              ) : options.length ? (
                options.map((link) => (
                  <label key={link.id} className="pn-picker-option">
                    <input
                      type="checkbox"
                      checked={pickerIds.includes(link.id)}
                      disabled={busy}
                      onChange={(event) =>
                        setPickerIds((current) =>
                          event.target.checked ? [...current, link.id] : current.filter((id) => id !== link.id),
                        )
                      }
                    />
                    <span>
                      <strong>{link.title || link.url}</strong>
                      <small>{link.url}</small>
                    </span>
                  </label>
                ))
              ) : (
                <p className="pn-quiet">Nada encontrado.</p>
              )}
            </div>
            {pickerError && (
              <p className="pn-error" role="alert">
                {pickerError}
              </p>
            )}
            <div className="pn-dialog-footer">
              <button type="button" className="pn-button" disabled={busy} onClick={() => setPicker(false)}>
                Cancelar
              </button>
              <button type="submit" className="pn-button pn-button-primary" disabled={busy}>
                {busy ? "Salvando…" : "Salvar vínculos"}
              </button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
    </section>
  );
}

// -------------------------------------------------------- checklist antigo

interface LegacyProps {
  project: AdminWorkspaceProject;
  tasks: AdminTask[];
  datesSupported: boolean;
  today: string;
  onReload: () => Promise<void>;
}

type MovedItem = { sourceId: string; source: "checklist" | "milestone"; taskId: string };

/**
 * O que já virou tarefa numa tentativa que falhou no meio. Fica no
 * localStorage (por projeto, apagado no sucesso), para valer também depois
 * de fechar a aba ou o navegador.
 */
function readMoved(projectId: string): Map<string, MovedItem> {
  try {
    const raw = JSON.parse(localStorage.getItem(`pn-legacy-moved:${projectId}`) ?? "[]") as MovedItem[];
    return new Map(
      (Array.isArray(raw) ? raw : [])
        .filter((item) => item && typeof item.sourceId === "string" && typeof item.taskId === "string")
        .map((item) => [`${item.source}:${item.sourceId}`, item]),
    );
  } catch {
    return new Map();
  }
}

function writeMoved(projectId: string, moved: Map<string, MovedItem>) {
  try {
    const key = `pn-legacy-moved:${projectId}`;
    if (moved.size) localStorage.setItem(key, JSON.stringify([...moved.values()]));
    else localStorage.removeItem(key);
  } catch {
    // Sem localStorage, vale o que está na memória desta tela.
  }
}

/**
 * O checklist e as etapas do acompanhamento antigo: só leitura, recolhidos,
 * com "Mover para tarefas". Cria uma tarefa por item pendente (com a data
 * dele), liga ao projeto e, no mesmo patch, tira os itens do checklist e põe
 * os já feitos numa linha do Registro. Se algo falhar no meio, as tarefas já
 * criadas ficam guardadas no navegador (localStorage) e a próxima tentativa
 * não as cria de novo, mesmo depois de sair do projeto, recarregar ou fechar
 * a aba.
 */
function LegacyChecklist({ project, tasks, datesSupported, today, onReload }: LegacyProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"" | "checking" | "moving">("");
  const [error, setError] = useState("");
  const moved = useRef<Map<string, MovedItem> | null>(null);
  if (moved.current === null) moved.current = readMoved(project.id);
  const items = legacyItems(project);
  if (!items.length) return null;

  const moveAll = async () => {
    if (busy) return;
    const store = moved.current!;
    const pendingItems = legacyAsTasks(project);
    const doneItems = legacyDone(project);
    setError("");
    try {
      // A data vai para a coluna se o banco a tem. Antes da sonda responder,
      // "sem coluna" mandaria a data para as notas de vez: espera a resposta.
      let dated = datesSupported;
      if (pendingItems.some((item) => item.due_date)) {
        setBusy("checking");
        dated = await probeTaskDueDate();
        if (taskDueDateSupport() === "unknown") {
          throw new Error("Não deu para confirmar o banco. Tente de novo.");
        }
      }
      setBusy("moving");
      let position = nextPosition(tasks, "todo");
      for (const item of pendingItems) {
        const key = `${item.source}:${item.sourceId}`;
        if (store.has(key)) continue;
        // Já existe no projeto uma tarefa com esse título: liga essa em vez de criar outra.
        const title = item.title.slice(0, 300);
        const existing = tasks.find((task) => project.task_ids.includes(task.id) && task.title.trim() === title.trim());
        if (existing) {
          store.set(key, { sourceId: item.sourceId, source: item.source, taskId: existing.id });
          writeMoved(project.id, store);
          continue;
        }
        const withDate = dated && item.due_date;
        const task = await createTask({
          title,
          status: "todo",
          position: position++,
          notes: item.due_date && !withDate ? `Prazo antigo: ${formatDayMonth(item.due_date, today)}` : null,
          ...(withDate ? { due_date: item.due_date } : {}),
        });
        store.set(key, { sourceId: item.sourceId, source: item.source, taskId: task.id });
        writeMoved(project.id, store);
      }
      // Só o que ainda está no checklist (outra aba pode ter mexido).
      const current = new Set(items.map((item) => `${item.source}:${item.sourceId}`));
      const list = [...store.entries()].filter(([key]) => current.has(key)).map(([, item]) => item);
      try {
        await updateWorkspaceProject(
          project.id,
          legacyMovedPatch(project, list, doneItems, { id: crypto.randomUUID(), created_at: new Date().toISOString() }),
          project.updated_at,
        );
      } catch (cause) {
        // Lê de novo para a próxima tentativa usar a versão nova do projeto.
        await onReload().catch(() => undefined);
        const why =
          cause instanceof WorkspaceProjectConflictError
            ? "porque o projeto mudou em outra aba"
            : `(${errorMessage(cause, "a gravação falhou").replace(/\.$/, "")})`;
        throw new Error(
          `As tarefas foram criadas, mas o checklist não foi atualizado ${why}. Tente de novo; as tarefas não serão duplicadas.`,
        );
      }
      store.clear();
      writeMoved(project.id, store);
      await onReload().catch(() => undefined);
      const parts = [
        list.length ? (list.length === 1 ? "1 item virou tarefa" : `${list.length} itens viraram tarefas`) : "",
        doneItems.length ? (doneItems.length === 1 ? "1 feito foi para o Registro" : `${doneItems.length} feitos foram para o Registro`) : "",
      ].filter(Boolean);
      notify({ message: parts.join(" · ") || "Checklist antigo arrumado" });
    } catch (cause) {
      setError(errorMessage(cause, "Não deu para mover. Tente de novo; o que já virou tarefa não será duplicado."));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="pn-section" aria-labelledby={`pn-legacy-${project.id}`}>
      <h2 id={`pn-legacy-${project.id}`} className="pn-section-title">
        <button type="button" className="pn-disclosure" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <ChevronDown size={16} className="pn-disclosure-icon" aria-hidden="true" />
          Checklist antigo ({items.length})
        </button>
      </h2>
      {open && (
        <>
          <ul className="pn-list pn-legacy">
            {items.map((item) => (
              <li key={`${item.source}:${item.sourceId}`} className="pn-item" data-done={item.status === "done" || undefined}>
                {/* Só leitura: sem círculo, que pareceria uma caixa de marcar. */}
                <div className="pn-item-body">
                  <span className="pn-item-title">
                    {item.status === "done" && (
                      <span className="pn-legacy-done" aria-hidden="true">
                        ✓{" "}
                      </span>
                    )}
                    {item.source === "milestone" ? "Etapa: " : ""}
                    {item.title}
                    {item.status === "done" && <span className="pn-sr-only"> (feito)</span>}
                  </span>
                </div>
                {item.due_date && <span className="pn-item-meta pn-mono">{formatDayMonth(item.due_date, today)}</span>}
              </li>
            ))}
          </ul>
          <div className="pn-legacy-actions">
            <button type="button" className="pn-button" disabled={Boolean(busy)} onClick={() => void moveAll()}>
              {busy === "checking" ? "Verificando…" : busy === "moving" ? "Movendo…" : "Mover para tarefas"}
            </button>
            {items.some((item) => item.status === "done") && (
              <span className="pn-quiet">Os itens feitos vão para o Registro.</span>
            )}
            {!datesSupported && items.some((item) => item.due_date) && (
              <span className="pn-quiet">As datas vão para as notas até o banco ter datas nas tarefas.</span>
            )}
          </div>
          {error && (
            <p role="alert" className="pn-error">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
