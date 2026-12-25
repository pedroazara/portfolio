import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { WorkspaceProjectUpdate } from "../../../lib/workspaceProjectsService";
import { isLink } from "../../../lib/taskNotes";
import { useToast } from "../Toast";
import { KINDS, kindOf, splitResult, type EntryKind } from "./entries";
import type { ProjectWriter } from "./useProjectWriter";
import { useStoredDraft } from "./useStoredDraft";

interface Draft {
  text: string;
  kind: EntryKind;
  /** Este endereço é para ficar escrito, não para ir aos Links. */
  plain?: boolean;
}

/** O campo cresce com o texto. */
export function useAutoHeight(ref: React.RefObject<HTMLTextAreaElement | null>, value: string) {
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    const fit = () => {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
    };
    fit();
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      fit();
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [ref, value]);
}

/** Com teclado de verdade, Enter guarda e Shift+Enter quebra a linha; no toque, Enter quebra a linha. */
export function isSubmitEnter(event: React.KeyboardEvent) {
  return (
    event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !window.matchMedia("(pointer: coarse)").matches
  );
}

export function SaveError({ message, busy, onReload }: { message: string; busy: boolean; onReload: () => void }) {
  return (
    <div className="pn-alert" role="alert">
      <span>{message}</span>
      <button type="button" className="pn-link" onClick={onReload} disabled={busy}>
        <RefreshCw size={14} aria-hidden="true" /> Recarregar dados
      </button>
    </div>
  );
}

interface EntryFormProps {
  writer: ProjectWriter;
  /** O registro em edição; sem ele, é a linha nova. */
  entry?: WorkspaceProjectUpdate;
  /** A frase grande é um impedimento que acabou de ser resolvido. */
  justResolved?: boolean;
  onClose?: () => void;
  /** Chamado antes de gravar uma linha nova, com o campo ainda na tela (para a animação). */
  onSaving?: (field: HTMLTextAreaElement) => void;
  onLink?: (url: string) => Promise<void>;
}

/** Onde ele escreve no caderno: uma linha nova ou uma já guardada. */
export default function EntryForm({ writer, entry, justResolved, onClose, onSaving, onLink }: EntryFormProps) {
  const notify = useToast();
  const shown = entry ? splitResult(entry) : { body: "" };
  const [draft, setDraft] = useStoredDraft<Draft>(
    `${writer.project.id}:${entry?.id ?? "nova"}`,
    { text: shown.body, kind: entry?.kind ?? "progress" },
    (value) => (entry ? false : !value.text.trim()),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  // O texto que ele viu ao abrir: se outra sessão mudou, avisa antes de gravar por cima.
  const base = useRef(entry?.body);
  // O mesmo registro em todas as tentativas: uma resposta perdida não o duplica.
  const newId = useRef(crypto.randomUUID());
  useAutoHeight(field, draft.text);
  useEffect(() => {
    if (!entry) return;
    const node = field.current;
    node?.focus();
    node?.setSelectionRange(node.value.length, node.value.length);
  }, [entry?.id]);

  const asLink = !entry && Boolean(onLink) && !draft.plain && isLink(draft.text);
  const text = draft.text.trim();
  const change = (next: Partial<Draft>) => setDraft({ ...draft, ...next });
  const close = () => {
    setDraft(null);
    onClose?.();
  };

  const save = async () => {
    if (entry) {
      const body = shown.task ? `${shown.task}: ${text}` : text;
      await writer.writeProject((latest) => {
        const updates = latest.updates ?? [];
        const previous = updates.find((item) => item.id === entry.id);
        if (!previous)
          throw new Error("Este registro foi excluído em outra sessão. Copie seu texto e crie um registro novo, se quiser.");
        if (body === entry.body && draft.kind === entry.kind) return null;
        if (previous.body !== base.current)
          throw new Error("Este registro foi alterado em outra sessão. Recarregue para continuar; seu texto fica aqui.");
        return { updates: updates.map((item) => (item.id === entry.id ? { ...item, body, kind: draft.kind } : item)) };
      });
      close();
      notify({ message: "Anotação alterada" });
      return;
    }
    if (asLink) {
      await onLink!(text);
      setDraft(null);
      return;
    }
    const created: WorkspaceProjectUpdate = {
      id: newId.current,
      body: text,
      kind: draft.kind,
      resolved: false,
      created_at: new Date().toISOString(),
    };
    if (field.current) onSaving?.(field.current);
    await writer.writeProject((latest) =>
      latest.updates?.some((item) => item.id === created.id) ? null : { updates: [...(latest.updates ?? []), created] },
    );
    newId.current = crypto.randomUUID();
    setDraft(null);
    notify({ message: kindOf(draft.kind).saved });
  };

  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!text || busy) return;
    setBusy(true);
    setError("");
    try {
      await save();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Não deu para salvar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  const reload = async () => {
    setBusy(true);
    try {
      await writer.reload();
      base.current = writer.projectRef.current.updates?.find((item) => item.id === entry?.id)?.body ?? base.current;
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não deu para atualizar os dados.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!entry || busy) return;
    setBusy(true);
    try {
      let removed = entry;
      await writer.writeProject((latest) => {
        const updates = latest.updates ?? [];
        removed = updates.find((item) => item.id === entry.id) ?? entry;
        return { updates: updates.filter((item) => item.id !== entry.id) };
      });
      close();
      notify({
        message: "Anotação apagada",
        actions: [
          {
            label: "Desfazer",
            onClick: () =>
              writer
                .writeProject((latest) =>
                  latest.updates?.some((item) => item.id === removed.id)
                    ? null
                    : { updates: [...(latest.updates ?? []), removed] },
                )
                .then(
                  () => undefined,
                  (cause) => notify({ message: cause instanceof Error ? cause.message : "Não deu para desfazer.", tone: "error" }),
                ),
          },
        ],
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não deu para apagar. Tente de novo.");
      setBusy(false);
    }
  };

  return (
    <form className="pn-cad-write" data-new={!entry || undefined} onSubmit={(event) => void submit(event)}>
      <div className="pn-cad-kinds" role="group" aria-label="Tipo da anotação">
        {KINDS.map((kind) => (
          <button
            key={kind.value}
            type="button"
            aria-pressed={draft.kind === kind.value}
            onClick={() => {
              change({ kind: kind.value });
              field.current?.focus();
            }}
          >
            {kind.label}
          </button>
        ))}
      </div>
      <textarea
        ref={field}
        rows={1}
        maxLength={5000 - (shown.task ? shown.task.length + 2 : 0)}
        aria-label={entry ? "Editar anotação" : "O que aconteceu?"}
        placeholder={justResolved && draft.kind === "progress" ? "O que resolveu?" : kindOf(draft.kind).placeholder}
        value={draft.text}
        readOnly={busy}
        onChange={(event) => change({ text: event.target.value, ...(event.target.value.trim() ? {} : { plain: false }) })}
        onKeyDown={(event) => {
          if (isSubmitEnter(event)) {
            event.preventDefault();
            void submit();
          } else if (event.key === "Escape" && entry && !busy) close();
        }}
      />
      {error && <SaveError message={error} busy={busy} onReload={() => void reload()} />}
      {(entry || text) && (
        <div className="pn-cad-write-foot">
          {asLink && (
            <button type="button" className="pn-link" onClick={() => change({ plain: true })}>
              Guardar como anotação
            </button>
          )}
          {entry && (
            <button type="button" className="pn-link pn-cad-first" disabled={busy} onClick={() => void remove()}>
              Apagar
            </button>
          )}
          {entry && (
            <button type="button" className="pn-button" disabled={busy} onClick={close}>
              Cancelar
            </button>
          )}
          <button type="submit" className="pn-button pn-button-primary" disabled={busy || !text}>
            {busy ? "Guardando…" : asLink ? "Guardar nos links" : "Guardar"}
          </button>
        </div>
      )}
    </form>
  );
}
