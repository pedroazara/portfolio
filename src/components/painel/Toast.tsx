import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

export interface ToastInput {
  message: string;
  /** No máximo duas: "Desfazer", "Abrir", "Foi hoje". */
  actions?: ToastAction[];
  tone?: "error";
}

type Notify = (toast: ToastInput) => void;

const ToastContext = createContext<Notify>(() => {});

/** Mostra um aviso no rodapé do painel. Um novo substitui o anterior. */
export function useToast(): Notify {
  return useContext(ToastContext);
}

const DURATION_MS = 5000;
const DURATION_WITH_ACTION_MS = 8000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<(ToastInput & { id: number }) | null>(null);
  const [paused, setPaused] = useState(false);
  const counter = useRef(0);

  const notify = useCallback<Notify>((input) => {
    counter.current += 1;
    setPaused(false);
    setToast({ ...input, id: counter.current });
  }, []);

  useEffect(() => {
    if (!toast || paused) return;
    const id = setTimeout(
      () => setToast((current) => (current?.id === toast.id ? null : current)),
      toast.actions?.length ? DURATION_WITH_ACTION_MS : DURATION_MS,
    );
    return () => clearTimeout(id);
  }, [toast, paused]);

  const run = async (action: ToastAction) => {
    const id = toast?.id;
    setToast((current) => (current?.id === id ? null : current));
    await action.onClick();
  };

  return (
    <ToastContext.Provider value={notify}>
      {children}
      {/* Cada aviso já é status (educado) ou alert: a região não repete o papel. */}
      <div className="pn-toast-region">
        {toast && (
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            className={`pn-toast${toast.tone === "error" ? " pn-toast-error" : ""}`}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
          >
            <span className="pn-toast-message">{toast.message}</span>
            <span className="pn-toast-actions">
              {toast.actions?.slice(0, 2).map((action) => (
                <button key={action.label} type="button" className="pn-toast-action" onClick={() => void run(action)}>
                  {action.label}
                </button>
              ))}
              <button
                type="button"
                className="pn-icon-button"
                aria-label="Fechar aviso"
                onClick={() => setToast(null)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </span>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
