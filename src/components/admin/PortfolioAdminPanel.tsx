import React, { useEffect, useId, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { ResumeData } from "../../types";
import { isDevPreview } from "../../lib/devPreview";
import { connectGoogleAgenda, disconnectGoogleAgenda, fetchGoogleAgendaStatus } from "../../lib/googleAgendaService";
import { useTaskDueDateState } from "../../hooks/useTaskDueDateSupport";
import { forgetGoogleAgenda } from "../../hooks/useGoogleAgenda";
import ConfirmDialog from "../painel/ConfirmDialog";
import BackupsTab from "./BackupsTab";
import SecurityTab from "./SecurityTab";
import MediaTab from "./MediaTab";
import TranslationTab from "./TranslationTab";
import AdvancedTab from "./AdvancedTab";

/**
 * Ajustes (/admin/painel/administracao): uma página só, em seções curtas.
 * Site (modo e o que está ligado) · Backups · Conteúdo · Conta · o que o
 * casco puser como `children` (o histórico de edições) · Avançado, recolhido.
 */

export interface PortfolioAdminPanelProps {
  resumeData: ResumeData;
  isEditMode: boolean;
  onEditModeChange: (editMode: boolean) => void;
  isSaving: boolean;
  savedRecently: boolean;
  onRestore: (data: ResumeData) => void;
  onResetToTemplate: () => void;
  onClearAll: () => void;
  onOpenImageBank: () => void;
  onOpenPdfPreview: () => void;
  /** Ausente no modo de teste local, que não tem sessão para encerrar. */
  onLogout?: () => void | Promise<void>;
  language?: "pt" | "en";
  /** Seções extras antes do Avançado (o histórico de edições). */
  children?: React.ReactNode;
}

type GoogleLine = "loading" | "connected" | "disconnected" | "unconfigured" | "error";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section className="pn-settings-section" aria-labelledby={id}>
      <h2 id={id} className="pn-section-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function PortfolioAdminPanel({
  resumeData,
  isEditMode,
  onEditModeChange,
  isSaving,
  savedRecently,
  onRestore,
  onResetToTemplate,
  onClearAll,
  onOpenImageBank,
  onOpenPdfPreview,
  onLogout,
  language = "pt",
  children,
}: PortfolioAdminPanelProps) {
  const [loggingOut, setLoggingOut] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [google, setGoogle] = useState<GoogleLine>("loading");
  const [googleError, setGoogleError] = useState("");
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  // "no" só quando o banco confirmou que falta a coluna (não na falha de rede).
  const missingDueDate = useTaskDueDateState() === "no";

  useEffect(() => {
    let active = true;
    fetchGoogleAgendaStatus()
      .then((status) => {
        if (active) setGoogle(!status.configured ? "unconfigured" : status.connected ? "connected" : "disconnected");
      })
      .catch(() => {
        if (active) setGoogle("error");
      });
    return () => {
      active = false;
    };
  }, []);

  const saveStatus = isSaving
    ? "salvando…"
    : savedRecently
      ? "salvo agora"
      : isDevPreview()
        ? "salvo só neste navegador"
        : "sincronizado";

  const logout = async () => {
    if (!onLogout || loggingOut) return;
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="pn-settings">
      <Section title="Site">
        <div className="pn-settings-row">
          <div role="group" aria-label="Modo do site" className="pn-segmented">
            <button type="button" aria-pressed={!isEditMode} onClick={() => onEditModeChange(false)}>
              Pré-visualizar
            </button>
            <button type="button" aria-pressed={isEditMode} onClick={() => onEditModeChange(true)}>
              Editar
            </button>
          </div>
          <span role="status" className="pn-quiet pn-mono">
            {saveStatus}
          </span>
        </div>
        <ul className="pn-settings-facts">
          {google !== "loading" && (
            <li>
              {google === "connected" && (
                <>
                  <span>Google Agenda conectado</span> ·{" "}
                  <button
                    type="button"
                    className="pn-link"
                    aria-label="Desconectar o Google Agenda"
                    onClick={() => setConfirmDisconnect(true)}
                  >
                    Desconectar
                  </button>
                </>
              )}
              {google === "unconfigured" && "Google Agenda não configurado no servidor"}
              {google === "error" && "Google Agenda: não deu para ver o estado"}
              {google === "disconnected" && (
                <>
                  <span>Google Agenda desconectado</span> ·{" "}
                  <button
                    type="button"
                    className="pn-link"
                    onClick={() =>
                      void connectGoogleAgenda().catch((err: unknown) =>
                        setGoogleError(err instanceof Error ? err.message : "Não deu para conectar"),
                      )
                    }
                  >
                    Conectar
                  </button>
                </>
              )}
            </li>
          )}
          {googleError && (
            <li role="alert" className="pn-error">
              {googleError}
            </li>
          )}
          {missingDueDate && (
            <li>
              Rode <code className="pn-mono">supabase/tasks_due_date.sql</code> para ter datas nas tarefas
            </li>
          )}
        </ul>
      </Section>

      {confirmDisconnect && (
        <ConfirmDialog
          title="Desconectar o Google Agenda?"
          confirmLabel="Desconectar"
          onConfirm={async () => {
            await disconnectGoogleAgenda();
            forgetGoogleAgenda();
            setGoogleError("");
            setGoogle("disconnected");
          }}
          onClose={() => setConfirmDisconnect(false)}
        >
          O painel deixa de ver sua agenda neste navegador. Dá para conectar de novo quando quiser.
        </ConfirmDialog>
      )}

      <Section title="Backups">
        <BackupsTab language={language} onRestore={onRestore} resumeData={resumeData} />
      </Section>

      <Section title="Conteúdo">
        <MediaTab language={language} onOpenImageBank={onOpenImageBank} onOpenPdfPreview={onOpenPdfPreview} />
        <TranslationTab language={language} resumeData={resumeData} onRestore={onRestore} />
      </Section>

      <Section title="Conta">
        <SecurityTab language={language} />
        {onLogout && (
          <div>
            <button type="button" className="pn-button" onClick={() => void logout()} disabled={loggingOut}>
              {loggingOut && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
              Sair
            </button>
          </div>
        )}
      </Section>

      {children}

      <section className="pn-settings-section" aria-label="Avançado">
        <h2 className="pn-section-title">
          <button
            type="button"
            className="pn-disclosure pn-disclosure-title"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((open) => !open)}
          >
            <ChevronDown size={16} aria-hidden="true" className="pn-disclosure-icon" />
            Avançado
          </button>
        </h2>
        {advancedOpen && (
          <AdvancedTab
            language={language}
            resumeData={resumeData}
            onRestore={onRestore}
            onResetToTemplate={onResetToTemplate}
            onClearAll={onClearAll}
          />
        )}
      </section>
    </div>
  );
}
