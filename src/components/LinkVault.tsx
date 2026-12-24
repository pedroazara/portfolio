import React, { useEffect, useMemo, useRef, useState } from "react";
import Lead from "./painel/Lead";
import { Plus, Trash2, Pencil, Copy, Check, Loader2 } from "lucide-react";
import WorkspaceDialog from "./admin/WorkspaceDialog";
import ConfirmDialog from "./painel/ConfirmDialog";
import { AdminLink, listLinks, createLink, updateLink, deleteLink } from "../lib/adminToolsService";
import { linksLead } from "../lib/painelLead";


function safeUrl(value: string): string | null {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch { return null; }
}

function domainOf(value: string): string {
  try { return new URL(value).hostname.replace(/^www\./, ""); }
  catch { return value; }
}

export default function LinkVault({ requestedId }: { requestedId?: string | null }) {
  const [links, setLinks] = useState<AdminLink[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editing, setEditing] = useState<AdminLink | null>(null);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [pendingDelete, setPendingDelete] = useState<AdminLink | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const appliedRequestedId = useRef<string | null>(null);

  useEffect(() => {
    if (!requestedId) { appliedRequestedId.current = null; return; }
    if (appliedRequestedId.current === requestedId) return;
    const link = links.find((item) => item.id === requestedId);
    if (!link) return;
    appliedRequestedId.current = requestedId;
    setQuery(""); setActiveTag(null);
    setEditing(link); setUrl(link.url); setTitle(link.title);
    setNotes(link.notes || ""); setTagsInput(link.tags.join(", "));
    setFormError(null); setIsFormOpen(true);
  }, [requestedId, links]);

  useEffect(() => {
    listLinks().then((list) => setLinks((current) => [...current, ...list.filter((link) => !current.some((existing) => existing.id === link.id))]))
      .catch((err: Error) => setError(err.message)).finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    const onCaptured = (event: Event) => {
      const detail = (event as CustomEvent<{ type: string; item: AdminLink }>).detail;
      if (detail?.type !== "link") return;
      setLinks((prev) => prev.some((link) => link.id === detail.item.id) ? prev : [detail.item, ...prev]);
    };
    window.addEventListener("admin-workspace-entry-created", onCaptured);
    return () => window.removeEventListener("admin-workspace-entry-created", onCaptured);
  }, []);

  useEffect(() => {
    if (!copiedId) return;
    const timer = setTimeout(() => setCopiedId(null), 2000);
    return () => clearTimeout(timer);
  }, [copiedId]);

  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("pt-BR");
    return links.filter((link) => (!activeTag || link.tags.includes(activeTag)) && `${link.title} ${link.url} ${link.notes ?? ""} ${link.tags.join(" ")}`.toLocaleLowerCase("pt-BR").includes(term))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [links, query, activeTag]);

  const openNew = () => {
    setEditing(null); setUrl(""); setTitle(""); setNotes(""); setTagsInput(""); setFormError(null); setIsFormOpen(true);
  };
  const openEdit = (link: AdminLink) => {
    setEditing(link); setUrl(link.url); setTitle(link.title); setNotes(link.notes || ""); setTagsInput(link.tags.join(", ")); setFormError(null); setIsFormOpen(true);
  };
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const enteredUrl = url.trim();
    const normalizedUrl = safeUrl(/^[a-z][a-z\d+.-]*:/i.test(enteredUrl) ? enteredUrl : `https://${enteredUrl}`);
    if (!normalizedUrl || !title.trim()) { setFormError("Adicione um título e um endereço válido, começando com https://."); return; }
    const payload = { url: normalizedUrl, title: title.trim(), notes: notes.trim() || null, tags: [...new Set(tagsInput.split(",").map((tag) => tag.trim()).filter(Boolean))] };
    setIsSaving(true); setFormError(null);
    try {
      if (editing) {
        const updated = await updateLink(editing.id, payload);
        setLinks((prev) => prev.map((link) => link.id === updated.id ? updated : link));
      } else {
        const created = await createLink(payload);
        setLinks((prev) => [created, ...prev]);
        setQuery(""); setActiveTag(null);
      }
      setIsFormOpen(false);
    } catch (err) { setFormError((err as Error).message); }
    finally { setIsSaving(false); }
  };
  /** Rejeita se a exclusão falhar: o diálogo fica aberto com o erro, perto do clique. */
  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    await deleteLink(id);
    setLinks((prev) => prev.filter((link) => link.id !== id));
    if (activeTag && !links.some((link) => link.id !== id && link.tags.includes(activeTag))) setActiveTag(null);
  };
  const copyLink = async (link: AdminLink) => {
    try { await navigator.clipboard.writeText(link.url); setCopiedId(link.id); }
    catch { setError("Não deu para copiar o endereço. Você pode copiá-lo ao editar o link."); }
  };

  const tagCount = new Set(links.flatMap((link) => link.tags)).size;
  const head = (
    <header className="pn-page-head">
      <h1 className="pn-title">Links</h1>
      <button type="button" onClick={openNew} disabled={isLoading} className="pn-button pn-button-primary">
        <Plus size={16} aria-hidden="true" />
        Salvar link
      </button>
      {!isLoading && <Lead text={linksLead(links.length, tagCount)} />}
    </header>
  );

  if (isLoading) {
    return (
      <div className="pn-links pn-page">
        {head}
        <p className="pn-quiet pn-loading"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Carregando…</p>
      </div>
    );
  }

  const filtered = Boolean(query.trim() || activeTag);
  return (
    <div className="pn-links pn-page">
      {head}
      <div className="pn-toolbar">
        {links.length > 0 && (
          <input
            type="search"
            className="pn-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar"
            aria-label="Buscar links"
          />
        )}
      </div>
      {activeTag && (
        <p className="pn-quiet pn-filter-line">
          Tag: <strong>{activeTag}</strong> ·{" "}
          <button type="button" className="pn-link" onClick={() => setActiveTag(null)}>
            Todas
          </button>
        </p>
      )}
      {error && <p role="alert" className="pn-error">{error}</p>}
      {links.length === 0 ? (
        <p className="pn-quiet pn-empty-box"><span>Nenhum link.</span></p>
      ) : visible.length === 0 ? (
        <p className="pn-quiet pn-empty">
          Nada encontrado.{" "}
          {filtered && (
            <button type="button" className="pn-link" onClick={() => { setQuery(""); setActiveTag(null); }}>
              Limpar filtros
            </button>
          )}
        </p>
      ) : (
        <ul className="pn-link-list">
          {visible.map((link) => {
            const href = safeUrl(link.url) ?? undefined;
            return (
              <li key={link.id} className="pn-link-row">
                <div className="pn-link-main">
                  <a
                    className="pn-link-title"
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-describedby={link.notes ? `link-note-${link.id}` : undefined}
                  >
                    {link.title}
                  </a>
                  <span className="pn-link-domain pn-mono">{domainOf(link.url)}</span>
                  {link.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="pn-tag"
                      aria-pressed={activeTag === tag}
                      onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                    >
                      {tag}
                    </button>
                  ))}
                  {link.notes && (
                    <span id={`link-note-${link.id}`} className="pn-link-note">
                      {link.notes}
                    </span>
                  )}
                </div>
                <div className="pn-link-actions">
                  <button
                    type="button"
                    className="pn-icon-button"
                    onClick={() => void copyLink(link)}
                    aria-label={copiedId === link.id ? "Link copiado" : `Copiar link: ${link.title}`}
                    title="Copiar endereço"
                  >
                    {copiedId === link.id ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                  </button>
                  <button type="button" className="pn-icon-button" onClick={() => openEdit(link)} aria-label={`Editar link: ${link.title}`} title="Editar">
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="pn-icon-button" onClick={() => setPendingDelete(link)} aria-label={`Excluir link: ${link.title}`} title="Excluir">
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {isFormOpen && (
        <WorkspaceDialog title={editing ? "Editar link" : "Novo link"} onClose={() => { if (!isSaving) setIsFormOpen(false); }}>
          <form onSubmit={handleSubmit} className="pn-form">
            <label className="pn-field">
              <span>Endereço do link</span>
              <input data-autofocus required value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://" inputMode="url" />
            </label>
            <label className="pn-field">
              <span>Título</span>
              <input required value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="pn-field">
              <span>Notas</span>
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
            </label>
            <label className="pn-field">
              <span>Tags</span>
              <input value={tagsInput} onChange={(event) => setTagsInput(event.target.value)} placeholder="Separadas por vírgula" />
            </label>
            {formError && <p role="alert" className="pn-error">{formError}</p>}
            <div className="pn-dialog-footer">
              <button type="button" className="pn-button" disabled={isSaving} onClick={() => setIsFormOpen(false)}>Cancelar</button>
              <button type="submit" className="pn-button pn-button-primary" disabled={isSaving}>
                {isSaving && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                {isSaving ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
      {pendingDelete && (
        <ConfirmDialog title="Excluir link?" confirmLabel="Excluir" danger onConfirm={confirmDelete} onClose={() => setPendingDelete(null)}>
          <p>“{pendingDelete.title}” sai da lista e dos projetos que o usam.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
