import React, { useId, useRef, useState } from "react";
import { Pencil, RefreshCw, Trash2 } from "lucide-react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import { todayKey } from "../../lib/dailyUpdates";
import { formatDayMonth, instantDay } from "../../lib/painelCalendar";
import {
  updateWorkspaceProject,
  type AdminWorkspaceProject,
  type WorkspaceProjectUpdate,
} from "../../lib/workspaceProjectsService";

interface Props {
  project: AdminWorkspaceProject;
  onReload: () => Promise<void>;
}

type Editor = { id: string; body: string; original: string; version: string | null };
type DeleteTarget = { id: string; body: string; version: string | null };

const KIND_LABEL: Partial<Record<WorkspaceProjectUpdate["kind"], string>> = {
  decision: "Decisão",
  blocker: "Impedimento",
};

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** "23 dez · 14:05", no mesmo formato de data do resto do painel (dia em São Paulo). */
function logDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${formatDayMonth(instantDay(value), todayKey())} · ${clock.format(date)}`;
}

/**
 * O Registro do projeto (o antigo diário): o que aconteceu, mais novo em
 * cima. A concorrência é a do acompanhamento antigo, copiada sem mudar:
 * toda escrita leva o `updated_at` conhecido; depois de um conflito,
 * "Recarregar dados" mantém o rascunho, e salvar junta com a versão nova.
 */
export default function ProjectLog({ project, onReload }: Props) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [busy, setBusy] = useState("");
  const pending = useRef(false);
  const [error, setError] = useState("");
  // Só muda depois que o servidor confirma uma escrita; protege uma segunda
  // ação enquanto a recarga do pai ainda não chegou à tela.
  const [confirmed, setConfirmed] = useState<AdminWorkspaceProject | null>(null);
  const current =
    confirmed && confirmed.id === project.id && Date.parse(confirmed.updated_at) > Date.parse(project.updated_at)
      ? confirmed
      : project;
  const updates = current.updates ?? [];
  const visible = [...updates].sort((a, b) => b.created_at.localeCompare(a.created_at));
  // Versão do rascunho novo: zera ao recarregar depois de um conflito.
  const draftVersion = useRef<string | null>(null);

  async function save(patch: Pick<AdminWorkspaceProject, "updates">, key: string, after: () => void, version = current.updated_at) {
    if (pending.current) return;
    pending.current = true;
    setBusy(key);
    setError("");
    try {
      const saved = await updateWorkspaceProject(current.id, patch, version);
      setConfirmed(saved);
      after();
      try {
        await onReload();
      } catch {
        setError("A alteração foi salva, mas não deu para atualizar a lista. Recarregue os dados para continuar.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não deu para salvar. Tente de novo.");
    } finally {
      pending.current = false;
      setBusy("");
    }
  }

  async function reload() {
    if (pending.current) return;
    pending.current = true;
    setBusy("reload");
    try {
      await onReload();
      setError("");
      draftVersion.current = null;
      setEditor((value) => (value ? { ...value, version: null } : value));
      setDeleteTarget((value) => (value ? { ...value, version: null } : value));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não deu para atualizar os dados.");
    } finally {
      pending.current = false;
      setBusy("");
    }
  }

  function add(event: React.FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || pending.current) return;
    const entry: WorkspaceProjectUpdate = {
      id: crypto.randomUUID(),
      body,
      kind: "progress",
      resolved: false,
      created_at: new Date().toISOString(),
    };
    const version = draftVersion.current ?? current.updated_at;
    draftVersion.current = version;
    void save({ updates: [...updates, entry] }, "add", () => {
      setDraft("");
      draftVersion.current = null;
    }, version);
  }

  function submitEditor(event: React.FormEvent) {
    event.preventDefault();
    if (!editor || !editor.body.trim() || pending.current) return;
    const previous = updates.find((entry) => entry.id === editor.id);
    // Depois de recarregar um conflito, um registro apagado não volta calado.
    if (!previous) {
      setError("Este registro foi excluído em outra sessão. Copie seu rascunho e crie um novo registro, se necessário.");
      return;
    }
    // Sem edição no texto, vale o texto mais novo (não sobrescreve outra aba).
    const body = editor.body === editor.original ? previous.body : editor.body.trim();
    void save(
      { updates: updates.map((entry) => (entry.id === editor.id ? { ...entry, body } : entry)) },
      "editor",
      () => setEditor(null),
      editor.version ?? current.updated_at,
    );
  }

  function remove() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    void save(
      { updates: updates.filter((entry) => entry.id !== target.id) },
      "delete",
      () => setDeleteTarget(null),
      target.version ?? current.updated_at,
    );
  }

  const errorContent = error ? (
    <div className="pn-alert" role="alert">
      <span>{error}</span>
      <button type="button" className="pn-link" onClick={() => void reload()} disabled={Boolean(busy)}>
        <RefreshCw size={14} aria-hidden="true" /> {busy === "reload" ? "Recarregando…" : "Recarregar dados"}
      </button>
    </div>
  ) : null;

  return (
    <section className="pn-section" aria-labelledby={`${id}-title`} aria-busy={Boolean(busy)}>
      <h2 id={`${id}-title`} className="pn-section-title">
        Registro
      </h2>
      <form className="pn-log-form" onSubmit={add}>
        <textarea
          aria-label="O que aconteceu?"
          placeholder="O que aconteceu?"
          rows={2}
          maxLength={5000}
          value={draft}
          disabled={busy === "add"}
          onChange={(event) => setDraft(event.target.value)}
        />
        {/* Só aparece com texto: vazio, um botão apagado parece quebrado. */}
        {(draft.trim() || busy === "add") && (
          <button type="submit" className="pn-button pn-button-primary" disabled={Boolean(busy)}>
            {busy === "add" ? "Salvando…" : "Registrar"}
          </button>
        )}
      </form>
      {!editor && !deleteTarget && errorContent}
      {visible.length > 0 && (
        <ol className="pn-log">
          {visible.map((entry) => (
            <li key={entry.id} className="pn-log-entry" data-resolved={entry.resolved || undefined}>
              <div className="pn-log-head">
                <time className="pn-mono" dateTime={entry.created_at}>
                  {logDate(entry.created_at)}
                </time>
                {KIND_LABEL[entry.kind] && (
                  <span className="pn-log-kind">
                    {KIND_LABEL[entry.kind]}
                    {entry.kind === "blocker" && entry.resolved ? " resolvido" : ""}
                  </span>
                )}
                <span className="pn-log-actions">
                  {entry.kind === "blocker" && (
                    <button
                      type="button"
                      className="pn-meta-button"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        void save(
                          {
                            updates: updates.map((value) =>
                              value.id === entry.id ? { ...value, resolved: !value.resolved } : value,
                            ),
                          },
                          entry.id,
                          () => {},
                        )
                      }
                    >
                      {entry.resolved ? "Reabrir impedimento" : "Marcar como resolvido"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="pn-icon-button"
                    disabled={Boolean(busy)}
                    aria-label={`Editar registro: ${entry.body.slice(0, 60)}`}
                    onClick={() => {
                      setError("");
                      setEditor({ id: entry.id, body: entry.body, original: entry.body, version: current.updated_at });
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="pn-icon-button"
                    disabled={Boolean(busy)}
                    aria-label={`Excluir registro: ${entry.body.slice(0, 60)}`}
                    onClick={() => {
                      setError("");
                      setDeleteTarget({ id: entry.id, body: entry.body, version: current.updated_at });
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </span>
              </div>
              <p className="pn-log-body">{entry.body}</p>
            </li>
          ))}
        </ol>
      )}
      {editor && (
        <WorkspaceDialog title="Editar registro" onClose={() => !pending.current && setEditor(null)}>
          <form className="pn-form" onSubmit={submitEditor}>
            <label className="pn-field">
              <span>O que aconteceu?</span>
              <textarea
                data-autofocus
                required
                rows={5}
                maxLength={5000}
                disabled={Boolean(busy)}
                value={editor.body}
                onChange={(event) => setEditor({ ...editor, body: event.target.value })}
              />
            </label>
            {errorContent}
            <div className="pn-dialog-footer">
              <button type="button" className="pn-button" disabled={Boolean(busy)} onClick={() => setEditor(null)}>
                Cancelar
              </button>
              <button type="submit" className="pn-button pn-button-primary" disabled={Boolean(busy) || !editor.body.trim()}>
                {busy === "editor" ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
      {deleteTarget && (
        <WorkspaceDialog title="Excluir registro?" onClose={() => !pending.current && setDeleteTarget(null)}>
          <div className="pn-form">
            <blockquote className="pn-log-quote">{deleteTarget.body}</blockquote>
            {errorContent}
            <div className="pn-dialog-footer">
              <button data-autofocus type="button" className="pn-button" disabled={Boolean(busy)} onClick={() => setDeleteTarget(null)}>
                Cancelar
              </button>
              <button type="button" className="pn-button pn-button-danger" disabled={Boolean(busy)} onClick={remove}>
                {busy === "delete" ? "Excluindo…" : "Excluir"}
              </button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </section>
  );
}
