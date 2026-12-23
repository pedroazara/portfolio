import React, { useId, useRef, useState } from "react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import { createNote, deleteNote, type AdminNote } from "../../lib/adminToolsService";
import { useToast } from "./Toast";

/** Primeira linha não vazia da ideia, para listas de uma linha. */
export function ideaHeadline(note: Pick<AdminNote, "title" | "content">): string {
  return note.title?.trim() || note.content.split("\n").find((line) => line.trim())?.trim() || "Ideia sem texto";
}

/** "⌘ K" no Mac, "Ctrl K" no resto. */
export function shortcutLabel(): string {
  if (typeof navigator === "undefined") return "Ctrl K";
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    "";
  return /mac|iphone|ipad/i.test(platform) ? "⌘ K" : "Ctrl K";
}

interface IdeaFieldProps {
  /** Foco ao abrir (dentro do diálogo de captura). */
  autoFocus?: boolean;
  /** Mostra "Ctrl K" no canto do campo, no desktop. */
  shortcutHint?: boolean;
  /** Sem o aviso "Ideia guardada": quem usa (o diálogo) já mostra o Desfazer. */
  quiet?: boolean;
  onSaved?: (note: AdminNote) => void;
  onUndone?: (note: AdminNote) => void;
}

/** Apaga a ideia recém-guardada. Lança se não der. */
export async function undoIdea(note: AdminNote, onUndone?: (note: AdminNote) => void) {
  await deleteNote(note.id);
  onUndone?.(note);
}

/**
 * O campo "Anotar uma ideia": Enter (ou o botão Guardar, que aparece com
 * texto) guarda, Shift+Enter quebra a linha.
 * O campo esvazia na hora (dá para emendar a próxima ideia enquanto a
 * anterior grava) e devolve o texto se a gravação falhar.
 */
export function IdeaField({ autoFocus, shortcutHint, quiet = false, onSaved, onUndone }: IdeaFieldProps) {
  const notify = useToast();
  const errorId = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);

  const save = async () => {
    const content = text.trim();
    if (!content || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    setText("");
    try {
      const note = await createNote({ content });
      onSaved?.(note);
      if (!quiet) {
        notify({
          message: "Ideia guardada",
          actions: [
            {
              label: "Desfazer",
              onClick: async () => {
                try {
                  await undoIdea(note, onUndone);
                } catch {
                  notify({ message: "Não deu para desfazer. A ideia continua guardada.", tone: "error" });
                }
              },
            },
          ],
        });
      }
    } catch {
      setText((now) => (now.trim() ? `${content}\n${now}` : content));
      setError("Não deu para guardar. O texto continua aqui.");
    } finally {
      savingRef.current = false;
      setSaving(false);
      field.current?.focus();
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (event.repeat) return;
    void save();
  };

  return (
    <div className="pn-idea-field">
      <div className="pn-idea-box">
        <textarea
          ref={field}
          rows={1}
          aria-label="Anotar uma ideia"
          aria-keyshortcuts={shortcutHint ? "Control+K Meta+K" : undefined}
          placeholder="Anotar uma ideia"
          value={text}
          maxLength={4000}
          aria-busy={saving}
          enterKeyHint="done"
          aria-describedby={error ? errorId : undefined}
          data-autofocus={autoFocus ? true : undefined}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {text.trim() ? (
          <button
            type="button"
            className="pn-idea-save"
            // O mouse não tira o foco do campo: dá para seguir digitando.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void save()}
          >
            Guardar
          </button>
        ) : (
          shortcutHint && (
            <kbd className="pn-kbd" aria-hidden="true">
              {shortcutLabel()}
            </kbd>
          )
        )}
      </div>
      {error && (
        <p id={errorId} role="alert" className="pn-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** Ctrl K ou o (+): anota várias ideias seguidas sem sair da tela. */
export function IdeaCaptureDialog({ onClose }: { onClose: () => void }) {
  const [saved, setSaved] = useState<AdminNote[]>([]);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [undoError, setUndoError] = useState("");
  const drop = (note: AdminNote) => setSaved((current) => current.filter((item) => item.id !== note.id));
  // Sem aviso no rodapé: cada linha guardada tem o seu Desfazer, um só por ideia.
  const undo = async (note: AdminNote) => {
    setUndoing(note.id);
    setUndoError("");
    try {
      await undoIdea(note, drop);
    } catch {
      setUndoError("Não deu para desfazer. A ideia continua guardada.");
    } finally {
      setUndoing(null);
    }
  };
  return (
    <WorkspaceDialog title="Anotar" onClose={onClose}>
      <div className="pn-dialog-body">
        <IdeaField
          autoFocus
          quiet
          onSaved={(note) => setSaved((current) => [note, ...current])}
          onUndone={drop}
        />
        {saved.length > 0 && (
          <section aria-labelledby="pn-saved-now" className="pn-saved-now">
            <h3 id="pn-saved-now">Guardadas agora</h3>
            <ul>
              {saved.map((note) => (
                <li key={note.id}>
                  <span className="pn-saved-text">{ideaHeadline(note)}</span>
                  <button
                    type="button"
                    className="pn-link pn-saved-undo"
                    aria-label={`Desfazer: ${ideaHeadline(note)}`}
                    disabled={undoing === note.id}
                    onClick={() => void undo(note)}
                  >
                    Desfazer
                  </button>
                </li>
              ))}
            </ul>
            {undoError && (
              <p role="alert" className="pn-error">
                {undoError}
              </p>
            )}
          </section>
        )}
        <div className="pn-dialog-footer">
          <button type="button" className="pn-button" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </WorkspaceDialog>
  );
}
