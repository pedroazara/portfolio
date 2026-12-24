import React, { useState } from "react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import { deleteTask, updateTask, type AdminTask } from "../../lib/adminToolsService";
import type { AdminWorkspaceProject } from "../../lib/workspaceProjectsService";
import { projectNickname, projectOfTask } from "../../lib/painelTasks";
import { dayPhrase, nextDaysFrom } from "../../lib/painelToday";
import DateMenu from "./DateMenu";
import { useToday } from "./useToday";

interface TaskDialogProps {
  task: AdminTask;
  projects: AdminWorkspaceProject[];
  datesSupported: boolean;
  onClose: () => void;
  onSaved: (task: AdminTask) => void;
  onDeleted: (task: AdminTask) => void;
  /** Liga a tarefa a outro projeto (ou a nenhum). Lança se não der. */
  onProject: (task: AdminTask, projectId: string | null) => Promise<void>;
}

/** O diálogo "Tarefa": Título, Notas, Data, Projeto · Salvar, Cancelar, Excluir. */
export default function TaskDialog({
  task,
  projects,
  datesSupported,
  onClose,
  onSaved,
  onDeleted,
  onProject,
}: TaskDialogProps) {
  const today = useToday();
  const currentProject = projectOfTask(projects, task.id);
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? "");
  const [due, setDue] = useState(task.due_date ?? "");
  const [projectId, setProjectId] = useState(currentProject?.id ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const choices = projects.filter((project) => project.status !== "completed" || project.id === currentProject?.id);

  const close = () => {
    if (!saving) onClose();
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;
    setSaving(true);
    setError("");
    try {
      let saved = task;
      const patch: Parameters<typeof updateTask>[1] = {};
      if (cleanTitle !== task.title) patch.title = cleanTitle;
      if ((notes.trim() || null) !== task.notes) patch.notes = notes.trim() || null;
      if (datesSupported && (due || null) !== task.due_date) patch.due_date = due || null;
      if (Object.keys(patch).length) {
        saved = await updateTask(task.id, patch);
        onSaved(saved);
      }
      if (projectId !== (currentProject?.id ?? "")) await onProject(saved, projectId || null);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Não deu para salvar. Tente de novo.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await deleteTask(task.id);
      onDeleted(task);
      // O vínculo órfão já é ignorado; tirar do projeto é só arrumação.
      if (currentProject) await onProject(task, null).catch(() => undefined);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Não deu para excluir. Tente de novo.");
      setSaving(false);
    }
  };

  return (
    <WorkspaceDialog title="Tarefa" onClose={close}>
      <form className="pn-form" onSubmit={(event) => void save(event)}>
        <label className="pn-field">
          <span>Título</span>
          <input
            data-autofocus
            required
            maxLength={300}
            autoComplete="off"
            value={title}
            disabled={saving}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="pn-field">
          <span>Notas</span>
          <textarea rows={4} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} />
        </label>
        <div className="pn-field-row">
          {datesSupported && (
            // O mesmo menu Data das linhas (Hoje · Amanhã · os próximos dias · Escolher dia), não o campo nativo.
            <div className="pn-field">
              <span aria-hidden="true">Data</span>
              <DateMenu
                field
                today={today}
                weekFrom={nextDaysFrom(today)}
                value={due || null}
                itemLabel={title.trim() || task.title}
                label="Data da tarefa"
                display={due ? dayPhrase(due, today) : "Sem data"}
                disabled={saving}
                alignStart
                onPick={(day) => setDue(day ?? "")}
              />
            </div>
          )}
          <label className="pn-field">
            <span>Projeto</span>
            <select value={projectId} disabled={saving} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">Sem projeto</option>
              {choices.map((project) => (
                <option key={project.id} value={project.id} title={project.title}>
                  {projectNickname(project.title, 24)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && (
          <p role="alert" className="pn-error">
            {error}
          </p>
        )}
        <div className="pn-dialog-footer pn-dialog-footer-split">
          <button
            type="button"
            className="pn-button pn-button-danger"
            disabled={saving}
            onClick={() => void remove()}
          >
            {confirmDelete ? "Excluir de vez" : "Excluir"}
          </button>
          <span className="pn-dialog-footer-end">
            <button type="button" className="pn-button" disabled={saving} onClick={close}>
              Cancelar
            </button>
            <button type="submit" className="pn-button pn-button-primary" disabled={saving || !title.trim()}>
              {saving ? "Salvando…" : "Salvar"}
            </button>
          </span>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
