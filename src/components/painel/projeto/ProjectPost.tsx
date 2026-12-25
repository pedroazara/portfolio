import React, { useEffect, useRef, useState } from "react";
import { createDraft, listDrafts, updateDraft, type AdminDraft } from "../../../lib/adminToolsService";
import { formatDayMonth, instantDay } from "../../../lib/painelCalendar";
import { blockFrom, POST_SECTIONS, postMarkdown, type PostBlock } from "../../../lib/projectPost";
import type { AdminWorkspaceProject } from "../../../lib/workspaceProjectsService";
import { useToast } from "../Toast";
import { kindOf, newestFirst } from "./entries";
import EntryText from "./EntryText";
import { useAutoHeight } from "./EntryForm";
import { errorMessage } from "./shared";
import { useStoredDraft } from "./useStoredDraft";

interface PostDraft {
  /** Ausente: ele ainda não mexeu, e o post começa pelo objetivo do projeto. */
  blocks?: PostBlock[];
  /** O rascunho criado em Rascunhos, e o texto que foi para lá. */
  draftId?: string;
  saved?: string;
}

const NOTHING: PostDraft = {};
const storageKey = (projectId: string) => `${projectId}:post`;
export const usePostDraft = (projectId: string) =>
  useStoredDraft<PostDraft>(storageKey(projectId), NOTHING, (value) => !value.blocks && !value.draftId);

interface Props {
  project: AdminWorkspaceProject;
  state: ReturnType<typeof usePostDraft>;
  today: string;
  onBack: () => void;
  onOpenDraft: (id: string) => void;
}

/**
 * O post do projeto: à esquerda o texto por seções, à direita o caderno para
 * puxar. Fica neste navegador até ele guardar; aí vira um rascunho comum em
 * Rascunhos, onde continua a edição.
 */
export default function ProjectPost({ project, state: [draft, setDraft], today, onBack, onOpenDraft }: Props) {
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const [changedThere, setChangedThere] = useState(false);
  const [error, setError] = useState("");
  const [focusId, setFocusId] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);

  const blocks = draft.blocks ?? (project.goal.trim() ? [{ id: "objetivo", section: 1, text: project.goal }] : []);
  const text = postMarkdown(blocks);
  const latest = useRef({ draft, blocks });
  latest.current = { draft, blocks };
  const change = (next: PostBlock[]) => {
    const value = { ...latest.current.draft, blocks: next };
    latest.current = { draft: value, blocks: next };
    setDraft(value);
  };
  const edit = (id: string, patch: Partial<PostBlock>) =>
    change(latest.current.blocks.map((block) => (block.id === id ? { ...block, ...patch } : block)));

  const entries = newestFirst(project.updates).reverse();
  // O rascunho pode ter sido apagado ou continuado em Rascunhos desde a última vez.
  const [editedThere, setEditedThere] = useState(false);
  useEffect(() => {
    const id = draft.draftId;
    if (!id) return;
    let alive = true;
    listDrafts().then(
      (list) => {
        const { draft: now, blocks: current } = latest.current;
        if (!alive || now.draftId !== id) return;
        const found = list.find((item) => item.id === id);
        if (found) return setEditedThere(found.content !== now.saved);
        const value = { blocks: current };
        latest.current.draft = value;
        setDraft(value);
      },
      () => undefined, // Sem resposta não dá para saber: fica como está, e o Guardar confere de novo.
    );
    return () => {
      alive = false;
    };
  }, []);

  const used = new Set(blocks.map((block) => block.from));
  const decisions = entries.filter((entry) => entry.kind === "decision" && !used.has(entry.id));
  const pull = (list: typeof entries) => change([...latest.current.blocks, ...list.map((entry) => blockFrom(entry, crypto.randomUUID()))]);
  const remove = (block: PostBlock) => {
    const index = latest.current.blocks.findIndex((item) => item.id === block.id);
    change(latest.current.blocks.filter((item) => item.id !== block.id));
    notify({
      message: "Tirado do post",
      actions: [
        {
          label: "Desfazer",
          onClick: () => {
            const now = latest.current.blocks;
            if (!now.some((item) => item.id === block.id)) change([...now.slice(0, index), block, ...now.slice(index)]);
          },
        },
      ],
    });
  };

  const save = async (asNew = false) => {
    if (busy || !text) return;
    setBusy(true);
    setError("");
    setChangedThere(false);
    try {
      const { draftId, saved } = latest.current.draft;
      const existing = draftId && !asNew ? (await listDrafts()).find((item) => item.id === draftId) : undefined;
      // Ele já continuou o texto em Rascunhos: gravar por cima perderia essa parte.
      if (existing && existing.content !== saved && existing.content !== text) {
        setChangedThere(true);
        return;
      }
      const stored: AdminDraft = existing
        ? await updateDraft(existing.id, { content: text })
        : await createDraft({ title: project.title.slice(0, 200), content: text });
      window.dispatchEvent(
        new CustomEvent(existing ? "admin-workspace-entry-updated" : "admin-workspace-entry-created", { detail: { type: "draft", item: stored } }),
      );
      const value = { ...latest.current.draft, blocks: latest.current.blocks, draftId: stored.id, saved: text };
      latest.current.draft = value;
      setDraft(value);
      setEditedThere(false);
    } catch (cause) {
      setError(`${errorMessage(cause, "Não deu para guardar.")} Seu texto continua aqui.`);
    } finally {
      setBusy(false);
    }
  };

  const inDrafts = Boolean(draft.draftId);
  const current = inDrafts && draft.saved === text && !editedThere;
  return (
    <div className="pn-cad">
      <div className="pn-detail-bar">
        <button type="button" className="pn-back" onClick={onBack}>
          ← {project.title}
        </button>
        <button type="button" className="pn-button pn-button-primary" disabled={busy || !text || current} onClick={() => void save()}>
          {busy ? "Guardando…" : "Guardar em Rascunhos"}
        </button>
      </div>
      <header className="pn-cad-head">
        <h1 ref={heading} tabIndex={-1} className="pn-title">
          Post: {project.title}
        </h1>
        <p className="pn-cad-post-state">
          <span role="status">{current ? "Guardado em Rascunhos" : editedThere ? "Você continuou este texto em Rascunhos" : inDrafts ? "Mudou depois de guardar" : "Ainda não guardado em Rascunhos"}</span>
          {inDrafts && (
            <button type="button" className="pn-link" onClick={() => onOpenDraft(draft.draftId!)}>
              Abrir em Rascunhos
            </button>
          )}
        </p>
      </header>
      {error && (
        <div className="pn-alert" role="alert">
          <span>{error}</span>
        </div>
      )}
      {changedThere && (
        <div className="pn-alert" role="alert">
          <span>Você mexeu nesse texto em Rascunhos. Para não apagar o que escreveu lá, não gravei por cima.</span>
          <button type="button" className="pn-link" onClick={() => void save(true)}>
            Guardar como outro rascunho
          </button>
        </div>
      )}
      <div className="pn-cad-post">
        <section className="pn-cad-post-text" aria-label="Texto do post">
          {POST_SECTIONS.map((title, section) => {
            const own = blocks.filter((block) => block.section === section);
            return own.length ? (
              <React.Fragment key={title}>
                <h2>{title}</h2>
                {own.map((block) => (
                  <Paragraph
                    key={block.id}
                    block={block}
                    autoFocus={block.id === focusId}
                    onText={(value) => edit(block.id, { text: value })}
                    onSection={(value) => edit(block.id, { section: value })}
                    onRemove={() => remove(block)}
                  />
                ))}
              </React.Fragment>
            ) : null;
          })}
          <button
            type="button"
            className="pn-link pn-cad-more"
            onClick={() => {
              const id = crypto.randomUUID();
              setFocusId(id);
              change([...latest.current.blocks, { id, section: 0, text: "" }]);
            }}
          >
            + Parágrafo
          </button>
        </section>
        <section aria-label="Do caderno">
          <div className="pn-cad-side-head">
            <h2>Do caderno</h2>
            {decisions.length > 0 && (
              <button type="button" className="pn-link" onClick={() => pull(decisions)}>
                {decisions.length > 1 ? `Puxar as ${decisions.length} decisões` : "Puxar a decisão"}
              </button>
            )}
          </div>
          {!entries.length && <p className="pn-quiet">Nada anotado ainda.</p>}
          <ul>
            {entries.map((entry) => {
              const day = instantDay(entry.created_at);
              return (
                <li key={entry.id} className="pn-cad-pull">
                  <div>
                    <span className="pn-cad-label">
                      {formatDayMonth(day, today)}
                      {entry.kind !== "progress" && <b>{kindOf(entry.kind).label}</b>}
                    </span>
                    <p>
                      <EntryText>{entry.body}</EntryText>
                    </p>
                  </div>
                  {used.has(entry.id) ? (
                    <span className="pn-mono">no post</span>
                  ) : (
                    <button type="button" className="pn-link" aria-label={`Puxar: ${entry.body.slice(0, 60)}`} onClick={() => pull([entry])}>
                      Puxar
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

interface ParagraphProps {
  key?: React.Key;
  block: PostBlock;
  autoFocus: boolean;
  onText: (text: string) => void;
  onSection: (section: number) => void;
  onRemove: () => void;
}

function Paragraph({ block, autoFocus, onText, onSection, onRemove }: ParagraphProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  useAutoHeight(field, block.text);
  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);
  const section = POST_SECTIONS[block.section];
  return (
    <div className="pn-cad-paragraph">
      <textarea
        ref={field}
        rows={1}
        aria-label={`Parágrafo em ${section}`}
        placeholder="Escreva aqui"
        value={block.text}
        onChange={(event) => onText(event.target.value)}
      />
      <div>
        <select aria-label="Seção do parágrafo" value={block.section} onChange={(event) => onSection(Number(event.target.value))}>
          {POST_SECTIONS.map((title, index) => (
            <option key={title} value={index}>
              {title}
            </option>
          ))}
        </select>
        <button type="button" className="pn-link" onClick={onRemove}>
          Tirar
        </button>
      </div>
    </div>
  );
}
