import React, { useEffect, useMemo, useRef, useState } from "react";
import Lead from "./Lead";
import { seguirLuz, tocarLuz } from "../fx/luz";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronDown, Plus } from "lucide-react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import ProjectDetail from "./projeto/ProjectDetail";
import { errorMessage, STATUSES, statusLabel } from "./projeto/shared";
import { useToast } from "./Toast";
import { useToday } from "./useToday";
import { useTaskOverrides } from "./useTaskOverrides";
import { useTaskDueDateSupport } from "../../hooks/useTaskDueDateSupport";
import type { PersonalWorkspaceData } from "../../hooks/usePersonalWorkspace";
import type { Project } from "../../types";
import { useLocalePath } from "../../lib/routes";
import { slugOf } from "../../utils/slug";
import {
  createWorkspaceProject,
  deleteWorkspaceProject,
  updateWorkspaceProject,
  type AdminWorkspaceProject,
} from "../../lib/workspaceProjectsService";
import { dueLabel, nextProjectTask, splitProjects } from "../../lib/painelTasks";
import { formatDayMonth } from "../../lib/painelCalendar";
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
  onOpenItem: (tab: "tarefas" | "links" | "rascunhos", id: string) => void;
  onSelectProject?: (id: string | null, options?: { push?: boolean }) => void;
}

type Status = AdminWorkspaceProject["status"];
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

/**
 * Projetos: a lista de cartões e o projeto aberto (`projeto/ProjectDetail`). A lógica frágil do painel antigo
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
    // Uma parada nova no histórico: o Voltar do navegador volta para a lista.
    onSelectProject?.(id, { push: true });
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

  // ---------------------------------------------------------------- projeto aberto
  return (
    <div className="pn-page pn-projects">
      <ProjectDetail
        key={selected.id}
        project={selected}
        projects={projects}
        taskStore={taskStore}
        workspace={workspace}
        loading={workspaceLoading}
        error={workspaceError}
        actionError={actionError}
        today={today}
        datesSupported={datesSupported}
        headingRef={detailHeading}
        onReload={onReload}
        onBack={closeDetail}
        onEdit={openEditor}
        onOpenLink={(id) => onOpenItem("links", id)}
        onOpenDraft={(id) => onOpenItem("rascunhos", id)}
      >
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
      </ProjectDetail>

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
          onDelete={(project) => {
            setEditor(null);
            setDeleteError("");
            setDeleteTarget(project);
          }}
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
  /** Só num projeto que já existe. */
  onDelete?: (project: AdminWorkspaceProject) => void;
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
  onDelete,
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
        <div className={`pn-dialog-footer${editor !== "new" && onDelete ? " pn-dialog-footer-split" : ""}`}>
          {editor !== "new" && onDelete && (
            <button type="button" className="pn-button pn-button-danger" disabled={Boolean(busy)} onClick={() => onDelete(editor)}>
              Excluir projeto
            </button>
          )}
          <span className="pn-dialog-footer-end">
          <button type="button" className="pn-button" disabled={Boolean(busy)} onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="pn-button pn-button-primary" disabled={Boolean(busy) || !form.title.trim()}>
            {busy === "project" ? "Salvando…" : editor === "new" ? "Criar projeto" : "Salvar alterações"}
          </button>
          </span>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
