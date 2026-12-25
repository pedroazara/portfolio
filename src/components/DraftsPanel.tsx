import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Lead from "./painel/Lead";
import { Plus, Trash2, Download, Loader2 } from "lucide-react";
import { useToday } from "./painel/useToday";
import { formatarInstante } from "../lib/painelDate";
import { draftsLead } from "../lib/painelLead";
import ArticleContentEditor from "./ArticleContentEditor";
import MarkdownRenderer from "./MarkdownRenderer";
import ConfirmDialog from "./painel/ConfirmDialog";
import { AdminDraft, listDrafts, createDraft, updateDraft, deleteDraft } from "../lib/adminToolsService";

type DraftPatch = Partial<Pick<AdminDraft, "title" | "content" | "tags">>;
type SaveState = "pending" | "saving" | "saved" | "error";
const AUTOSAVE_DELAY_MS = 1200;

/** "14:31": a hora do último salvamento, no rodapé do editor. */
function clockOf(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function wordCount(text: string): number { return text.trim() ? text.trim().split(/\s+/).length : 0; }

/**
 * Rascunhos: a lista à esquerda (em cima no celular) e o editor. Todo
 * rascunho abre no modo escrever, inclusive o que veio de "Escrever sobre
 * isso"; a prévia fica a um toque.
 */
export default function DraftsPanel({ requestedId }: { requestedId?: string | null }) {
  const today = useToday();
  const [drafts, setDrafts] = useState<AdminDraft[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<"edit" | "preview" | "split">("edit");
  const [pendingDelete, setPendingDelete] = useState<AdminDraft | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});
  const pending = useRef(new Map<string, DraftPatch>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const saving = useRef(new Map<string, Promise<void>>());
  const failed = useRef(new Set<string>());
  const deleting = useRef(new Set<string>());
  const appliedRequestedId = useRef<string | null>(null);

  // Merge title, text and tags; never let an older request overwrite a newer edit.
  const saveDraft = useCallback(async function save(id: string): Promise<void> {
    if (saving.current.has(id)) return saving.current.get(id);
    const patch = pending.current.get(id);
    if (!patch) return;
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    pending.current.delete(id);
    failed.current.delete(id);
    setSaveStates((prev) => ({ ...prev, [id]: "saving" }));
    const request = updateDraft(id, patch)
      .then((updated) => {
        if (!failed.current.size) setError(null);
        setDrafts((prev) => prev.map((draft) => draft.id === id ? { ...draft, updated_at: updated.updated_at } : draft));
        setSaveStates((prev) => ({ ...prev, [id]: pending.current.has(id) ? "pending" : "saved" }));
      })
      .catch((err: Error) => {
        pending.current.set(id, { ...patch, ...pending.current.get(id) });
        failed.current.add(id);
        setSaveStates((prev) => ({ ...prev, [id]: "error" }));
        setError(err.message || "Não deu para salvar o rascunho. Tente de novo.");
      })
      .finally(() => {
        saving.current.delete(id);
        if (pending.current.has(id) && !failed.current.has(id)) void save(id);
      });
    saving.current.set(id, request);
    return request;
  }, []);

  useEffect(() => {
    if (!requestedId) { appliedRequestedId.current = null; return; }
    if (appliedRequestedId.current === requestedId) return;
    const requested = drafts.find((draft) => draft.id === requestedId);
    if (!requested) return;
    appliedRequestedId.current = requestedId;
    setSelectedId(requestedId);
    setTagsText(requested.tags.join(", "));
    setView("edit");
    setQuery("");
  }, [requestedId, drafts]);

  // Rascunhos criados fora daqui (Ideias → "Virar rascunho") entram na
  // lista sem recarregar, para o "Abrir" achar o rascunho.
  useEffect(() => {
    const onCreated = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; item?: AdminDraft }>).detail;
      if (detail?.type !== "draft" || !detail.item?.id) return;
      const item = detail.item;
      setDrafts((prev) => (prev.some((draft) => draft.id === item.id) ? prev : [item, ...prev]));
    };
    // Mudado pelo post de um projeto: a lista acompanha, menos se ele estiver escrevendo aqui.
    const onUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; item?: AdminDraft }>).detail;
      const item = detail?.type === "draft" ? detail.item : undefined;
      if (!item?.id || pending.current.has(item.id) || saving.current.has(item.id)) return;
      setDrafts((prev) => prev.map((draft) => (draft.id === item.id ? item : draft)));
    };
    const onRemoved = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; id?: string }>).detail;
      if (detail?.type !== "draft" || !detail.id) return;
      const id = detail.id;
      setDrafts((prev) => prev.filter((draft) => draft.id !== id));
      setSelectedId((current) => (current === id ? null : current));
    };
    window.addEventListener("admin-workspace-entry-created", onCreated);
    window.addEventListener("admin-workspace-entry-updated", onUpdated);
    window.addEventListener("admin-workspace-entry-removed", onRemoved);
    return () => {
      window.removeEventListener("admin-workspace-entry-created", onCreated);
      window.removeEventListener("admin-workspace-entry-updated", onUpdated);
      window.removeEventListener("admin-workspace-entry-removed", onRemoved);
    };
  }, []);

  const [loadFailed, setLoadFailed] = useState(false);
  const loadDrafts = useCallback(() => {
    listDrafts().then((list) => {
      setLoadFailed(false);
      setDrafts(list); setSelectedId(list[0]?.id ?? null); setTagsText(list[0]?.tags.join(", ") ?? "");
    }).catch(() => setLoadFailed(true)).finally(() => setIsLoading(false));
  }, []);
  useEffect(() => {
    loadDrafts();
  }, [loadDrafts]);

  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (pending.current.size || saving.current.size) {
        [...pending.current.keys()].forEach((id) => { void saveDraft(id); });
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      timers.current.forEach(clearTimeout);
      pending.current.forEach((_, id) => { void saveDraft(id); });
    };
  }, [saveDraft]);

  useEffect(() => {
    const beforeLeave = (event: Event) => {
      const detail = (event as CustomEvent<{ pending: Promise<void>[] }>).detail;
      if (!detail?.pending) return;
      detail.pending.push((async () => {
        let ids = [...new Set([...pending.current.keys(), ...saving.current.keys()])];
        while (ids.length) {
          await Promise.all(ids.map((id) => saveDraft(id)));
          if (failed.current.size) throw new Error("Há rascunhos que ainda não foram salvos.");
          ids = [...new Set([...pending.current.keys(), ...saving.current.keys()])];
        }
        if (failed.current.size) throw new Error("Há rascunhos que ainda não foram salvos.");
      })());
    };
    window.addEventListener("admin-workspace-before-leave", beforeLeave);
    return () => window.removeEventListener("admin-workspace-before-leave", beforeLeave);
  }, [saveDraft]);

  const selected = drafts.find((draft) => draft.id === selectedId) ?? null;
  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("pt-BR");
    return drafts.filter((draft) => `${draft.title} ${draft.content} ${draft.tags.join(" ")}`.toLocaleLowerCase("pt-BR").includes(term))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }, [drafts, query]);
  const state = selected ? saveStates[selected.id] ?? "saved" : "saved";
  const words = selected ? wordCount(selected.content) : 0;

  const selectDraft = (draft: AdminDraft) => { setSelectedId(draft.id); setTagsText(draft.tags.join(", ")); setView("edit"); };
  const editSelected = (patch: DraftPatch) => {
    if (!selected || deleting.current.has(selected.id)) return;
    const id = selected.id;
    setDrafts((prev) => prev.map((draft) => draft.id === id ? { ...draft, ...patch } : draft));
    pending.current.set(id, { ...pending.current.get(id), ...patch });
    failed.current.delete(id);
    setSaveStates((prev) => ({ ...prev, [id]: "pending" }));
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => { void saveDraft(id); }, AUTOSAVE_DELAY_MS));
  };
  const handleCreate = async () => {
    if (isCreating) return;
    setIsCreating(true); setError(null);
    try {
      const created = await createDraft({});
      setDrafts((prev) => [created, ...prev]); setSelectedId(created.id); setTagsText(""); setQuery(""); setView("edit");
    } catch (err) { setError((err as Error).message); }
    finally { setIsCreating(false); }
  };
  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    if (deleting.current.has(id)) return;
    deleting.current.add(id);
    let retained: DraftPatch = { title: pendingDelete.title, content: pendingDelete.content, tags: pendingDelete.tags };
    setPendingDelete(null); clearTimeout(timers.current.get(id)); pending.current.delete(id);
    try {
      await saving.current.get(id);
      retained = { ...retained, ...pending.current.get(id) };
      pending.current.delete(id);
      await deleteDraft(id);
      failed.current.delete(id);
      timers.current.delete(id);
      setSaveStates((prev) => { const next = { ...prev }; delete next[id]; return next; });
      setDrafts((prev) => prev.filter((draft) => draft.id !== id));
      if (selectedId === id) {
        const next = drafts.find((draft) => draft.id !== id);
        setSelectedId(next?.id ?? null); setTagsText(next?.tags.join(", ") ?? ""); setView("edit");
      }
    } catch (err) {
      pending.current.set(id, { ...retained, ...pending.current.get(id) });
      failed.current.add(id);
      setSaveStates((prev) => ({ ...prev, [id]: "error" }));
      setError((err as Error).message);
    } finally { deleting.current.delete(id); }
  };
  const exportDraft = () => {
    if (!selected) return;
    const content = `# ${selected.title || "Sem título"}\n\n${selected.content}\n`;
    const objectUrl = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = `${selected.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "rascunho"}.md`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  };

  const latest = drafts.reduce<string | null>((max, draft) => (!max || draft.updated_at > max ? draft.updated_at : max), null);
  const head = (
    <header className="pn-page-head">
      <h1 className="pn-title">Rascunhos</h1>
      <button type="button" onClick={handleCreate} disabled={isCreating || isLoading} className="pn-button pn-button-primary">
        {isCreating ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
        Novo rascunho
      </button>
      {!isLoading && !loadFailed && <Lead text={draftsLead(drafts.length, latest ? formatarInstante(latest, today) : null)} />}
    </header>
  );

  if (isLoading) {
    return (
      <div className="pn-drafts pn-page">
        {head}
        <p className="pn-quiet pn-loading"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Carregando…</p>
      </div>
    );
  }

  const modes = (
    <div className="pn-segmented" role="group" aria-label="Modo">
      <button type="button" onClick={() => setView("edit")} aria-pressed={view === "edit"}>Escrever</button>
      <button type="button" onClick={() => setView("preview")} aria-pressed={view === "preview"}>Prévia</button>
      <button type="button" className="pn-mode-split" onClick={() => setView("split")} aria-pressed={view === "split"}>Lado a lado</button>
    </div>
  );
  const fileTools = selected && (
    <>
      <button type="button" className="pn-button" onClick={exportDraft}>
        <Download size={14} aria-hidden="true" />
        Exportar .md
      </button>
      <button type="button" className="pn-button pn-button-icon" onClick={() => setPendingDelete(selected)} aria-label="Excluir rascunho" title="Excluir rascunho">
        <Trash2 size={15} aria-hidden="true" />
      </button>
    </>
  );

  return (
    <div className="pn-drafts pn-page">
      {head}
      {error && (
        <div role="alert" className="pn-alert pn-alert-row">
          <span>{error}</span>
          {failed.current.size > 0 && (
            <button type="button" className="pn-link" onClick={() => { setError(null); [...failed.current].forEach((id) => { void saveDraft(id); }); }}>
              Tentar de novo
            </button>
          )}
        </div>
      )}
      {drafts.length === 0 && loadFailed ? (
        <p role="alert" className="pn-alert pn-alert-row">
          <span>Rascunhos não carregaram</span>
          <button type="button" className="pn-link" onClick={loadDrafts}>
            Tentar de novo
          </button>
        </p>
      ) : drafts.length === 0 ? (
        <p className="pn-quiet pn-empty-box"><span>Nenhum rascunho.</span></p>
      ) : (
        <div className="pn-drafts-layout">
          <div className="pn-draft-side">
            <input
              type="search"
              className="pn-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar"
              aria-label="Buscar rascunhos"
            />
            <ul className="pn-draft-list" aria-label="Rascunhos">
              {visible.map((draft) => (
                <li key={draft.id}>
                  <button type="button" className="pn-draft-row" onClick={() => selectDraft(draft)} aria-pressed={draft.id === selectedId}>
                    <span className="pn-draft-title">{draft.title || "Sem título"}</span>
                    <span className="pn-draft-sub">
                      <span className="pn-mono">{formatarInstante(draft.updated_at, today)}</span>
                      {draft.tags.slice(0, 2).map((tag) => <span key={tag} className="pn-draft-tag">{tag}</span>)}
                      {saveStates[draft.id] === "error" && <span className="pn-draft-unsaved"> · não salvo</span>}
                    </span>
                  </button>
                </li>
              ))}
              {visible.length === 0 && <li className="pn-quiet pn-empty">Nada encontrado.</li>}
            </ul>
          </div>
          {selected ? (
            <section className="pn-draft-editor" aria-label="Rascunho aberto">
              {view === "preview" ? (
                <>
                  <div className="pn-editor-bar">
                    {modes}
                    <div className="pn-editor-tools">{fileTools}</div>
                  </div>
                  <div className="pn-draft-preview">
                    <h2 className="pn-draft-heading">{selected.title || "Sem título"}</h2>
                    {selected.tags.length > 0 && (
                      <p className="pn-draft-tags">
                        {selected.tags.map((tag) => <span key={tag} className="pn-pill">{tag}</span>)}
                      </p>
                    )}
                    {selected.content ? (
                      <MarkdownRenderer content={selected.content} className="pn-prose" />
                    ) : (
                      <p className="pn-quiet">
                        Sem texto.{" "}
                        <button type="button" className="pn-link" onClick={() => setView("edit")}>Escrever</button>
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div className="pn-draft-write">
                  <label className="pn-sr-only" htmlFor="draft-title">Título do rascunho</label>
                  <input id="draft-title" className="pn-draft-title-input" value={selected.title} onChange={(event) => editSelected({ title: event.target.value })} placeholder="Título" />
                  <label className="pn-sr-only" htmlFor="draft-tags">Tags separadas por vírgulas</label>
                  <input id="draft-tags" className="pn-draft-tags-input" value={tagsText} onChange={(event) => { setTagsText(event.target.value); editSelected({ tags: [...new Set(event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean))] }); }} placeholder="marcas, separadas por vírgula" />
                  <ArticleContentEditor
                    key={selected.id}
                    value={selected.content}
                    onChange={(content) => editSelected({ content })}
                    label=""
                    articleTitle={selected.title}
                    rows={16}
                    toolbar={{ start: modes, end: fileTools, sideBySide: view === "split" }}
                  />
                </div>
              )}
              <div className="pn-draft-foot">
                <span className="pn-mono">{words} {words === 1 ? "palavra" : "palavras"}</span>
                <span role="status" className="pn-mono" data-state={state}>
                  {state === "saving" ? "salvando…" : state === "pending" ? "alterações pendentes" : state === "error" ? "não salvo · tente de novo" : `salvo${clockOf(selected.updated_at) ? ` ${clockOf(selected.updated_at)}` : ""}`}
                </span>
              </div>
            </section>
          ) : (
            <p className="pn-quiet pn-empty">Escolha um rascunho.</p>
          )}
        </div>
      )}
      {pendingDelete && (
        <ConfirmDialog title="Excluir rascunho?" confirmLabel="Excluir" danger onConfirm={confirmDelete} onClose={() => setPendingDelete(null)}>
          <p>“{pendingDelete.title || "Sem título"}” será removido de vez.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
