import React, { useRef, useState } from "react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import { createNote, deleteNote, type AdminNote } from "../../lib/adminToolsService";
import { useToast } from "./Toast";

/** Primeira linha não vazia da ideia, para listas de uma linha. */
export function ideaHeadline(note: Pick<AdminNote, "title" | "content">): string {
  return note.title?.trim() || note.content.split("\n").find((line) => line.trim())?.trim() || "Ideia sem texto";
}

interface IdeaFieldProps {
  /** Foco ao abrir (dentro do diálogo de captura). */
  autoFocus?: boolean;
  /** Mostra "Ctrl K" no canto do campo, no desktop. */
  shortcutHint?: boolean;
  onSaved?: (note: AdminNote) => void;
  onUndone?: (note: AdminNote) => void;
}

/**
 * O campo "Anotar uma ideia": Enter guarda, Shift+Enter quebra a linha.
 * Grava em admin_notes e avisa com "Ideia guardada · Desfazer".
 */
export function IdeaField({ autoFocus, shortcutHint, onSaved, onUndone }: IdeaFieldProps) {
  const notify = useToast();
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
    try {
      const note = await createNote({ content });
      setText("");
      onSaved?.(note);
      notify({
        message: "Ideia guardada",
        actions: [
          {
            label: "Desfazer",
            onClick: async () => {
              try {
                await deleteNote(note.id);
                onUndone?.(note);
              } catch {
                notify({ message: "Não deu para desfazer. A ideia continua guardada.", tone: "error" });
              }
            },
          },
        ],
      });
    } catch {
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
    void save();
  };

  return (
    <div className="pn-idea-field">
      <div className="pn-idea-box">
        <textarea
          ref={field}
          rows={1}
          aria-label="Anotar uma ideia"
          placeholder="Anotar uma ideia"
          value={text}
          maxLength={4000}
          aria-busy={saving}
          aria-describedby={error ? "pn-idea-error" : undefined}
          data-autofocus={autoFocus ? true : undefined}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {shortcutHint && !text && (
          <kbd className="pn-kbd" aria-hidden="true">
            Ctrl K
          </kbd>
        )}
      </div>
      {error && (
        <p id="pn-idea-error" role="alert" className="pn-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** Ctrl K ou o (+): anota várias ideias seguidas sem sair da tela. */
export function IdeaCaptureDialog({ onClose }: { onClose: () => void }) {
  const [saved, setSaved] = useState<AdminNote[]>([]);
  return (
    <WorkspaceDialog title="Anotar" onClose={onClose}>
      <div className="pn-dialog-body">
        <IdeaField
          autoFocus
          onSaved={(note) => setSaved((current) => [note, ...current])}
          onUndone={(note) => setSaved((current) => current.filter((item) => item.id !== note.id))}
        />
        {saved.length > 0 && (
          <section aria-labelledby="pn-saved-now" className="pn-saved-now">
            <h3 id="pn-saved-now">Guardadas agora</h3>
            <ul>
              {saved.map((note) => (
                <li key={note.id}>{ideaHeadline(note)}</li>
              ))}
            </ul>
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
