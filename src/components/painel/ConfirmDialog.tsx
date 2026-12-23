import React, { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import WorkspaceDialog from "../admin/WorkspaceDialog";

interface ConfirmDialogProps {
  title: string;
  /** O que acontece, em uma ou duas frases. */
  children: React.ReactNode;
  confirmLabel: string;
  /** Ação que apaga ou sobrescreve: o botão vai na cor de erro. */
  danger?: boolean;
  /** Se rejeitar, o diálogo fica aberto e mostra o erro. */
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
  /** Ajustes segue o idioma do site; o resto do painel é só em português. */
  language?: "pt" | "en";
}

/**
 * Confirmação do painel, no mesmo diálogo dos outros. Enquanto a ação
 * roda, o botão espera e o diálogo não fecha; se ela falhar, o erro fica
 * no próprio diálogo, em vez de sumir com ele.
 */
export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
  language = "pt",
}: ConfirmDialogProps) {
  const en = language === "en";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);

  const confirm = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : en ? "It did not work. Try again." : "Não deu certo. Tente de novo.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <WorkspaceDialog
      title={title}
      onClose={() => {
        if (!busyRef.current) onClose();
      }}
    >
      <div className="pn-dialog-body">
        <div className="pn-confirm-text">{children}</div>
        {error && (
          <p role="alert" className="pn-error">
            {error}
          </p>
        )}
        <div className="pn-dialog-footer">
          <button type="button" className="pn-button" data-autofocus disabled={busy} onClick={onClose}>
            {en ? "Cancel" : "Cancelar"}
          </button>
          <button
            type="button"
            className={`pn-button ${danger ? "pn-button-danger-solid" : "pn-button-primary"}`}
            disabled={busy}
            onClick={() => void confirm()}
          >
            {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </WorkspaceDialog>
  );
}
