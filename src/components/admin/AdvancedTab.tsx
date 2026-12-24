import React, { useRef, useState } from "react";
import { createManualBackup } from "../../lib/backupService";
import { Loader2 } from "lucide-react";
import { ResumeData } from "../../types";
import ConfirmDialog from "../painel/ConfirmDialog";
import WorkspaceDialog from "./WorkspaceDialog";
import { parseResumeData } from "../../lib/contentSchema";

/**
 * Avançado: cópia local em JSON (exportar e importar) e a zona de perigo
 * (restaurar o modelo, limpar tudo). Importar e as duas ações perigosas só
 * rodam depois de um backup na nuvem; se o backup falhar, nada muda e o
 * diálogo diz.
 */
export default function AdvancedTab({
  language,
  resumeData,
  onRestore,
  onResetToTemplate,
  onClearAll,
}: {
  language: "pt" | "en";
  resumeData: ResumeData;
  onRestore: (data: ResumeData) => void;
  onResetToTemplate: () => void;
  onClearAll: () => void;
}) {
  const t = (pt: string, en: string) => (language === "en" ? en : pt);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingJson, setPendingJson] = useState<ResumeData | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [importError, setImportError] = useState("");
  const [dangerAction, setDangerAction] = useState<"reset" | "clear" | null>(null);
  const [fileError, setFileError] = useState("");
  const [importing, setImporting] = useState(false);

  const handleExportJSON = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(resumeData, null, 2));
    const anchor = document.createElement("a");
    anchor.setAttribute("href", dataStr);
    const userName = (resumeData.profile.name || "curriculo").toLowerCase().replace(/\s+/g, "_");
    anchor.setAttribute("download", `curriculo_portfolio_${userName}.json`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = parseResumeData(JSON.parse(event.target?.result as string));
        if (json && json.profile && Array.isArray(json.projects)) {
          setPendingJson(json as ResumeData);
          setConfirmText("");
          setImportError("");
          setFileError("");
        } else {
          setFileError(t("Arquivo JSON inválido. Verifique o formato.", "Invalid JSON structure."));
        }
      } catch (err) {
        setFileError(t("Erro ao ler o arquivo JSON.", "Error reading JSON file."));
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  /** Como as ações perigosas: backup na nuvem primeiro; se falhar, nada é importado. */
  const handleConfirmImport = async () => {
    if (importing || !pendingJson) return;
    if (confirmText.trim().toUpperCase() !== "CONFIRMAR") {
      setImportError(t("Digite 'CONFIRMAR' para prosseguir.", "Please type CONFIRMAR to proceed."));
      return;
    }
    setImporting(true);
    setImportError("");
    try {
      await createManualBackup();
    } catch (err) {
      console.error("Erro ao criar backup de segurança:", err);
      setImportError(
        t(
          "Não deu para criar o backup antes. Nada foi importado.",
          "Could not create the backup first. Nothing was imported.",
        ),
      );
      return;
    } finally {
      setImporting(false);
    }
    onRestore(pendingJson);
    setPendingJson(null);
  };

  /** Backup na nuvem primeiro; se falhar, rejeita e nada é apagado. */
  const handleConfirmDanger = async () => {
    if (!dangerAction) return;
    try {
      await createManualBackup();
    } catch (err) {
      console.error("Erro ao criar backup de segurança:", err);
      throw new Error(
        t(
          "Não deu para criar o backup antes. Nada foi mudado.",
          "Could not create the backup first. Nothing was changed.",
        ),
      );
    }
    if (dangerAction === "reset") onResetToTemplate();
    if (dangerAction === "clear") onClearAll();
  };

  return (
    <div className="pn-advanced">
      <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".json" hidden />

      <div className="pn-advanced-group">
        <h3 className="pn-subtitle">{t("Cópia local (.json)", "Local copy (.json)")}</h3>
        <div className="pn-row-actions">
          <button type="button" className="pn-button" onClick={handleExportJSON}>
            {t("Exportar JSON", "Export JSON")}
          </button>
          <button type="button" className="pn-button" onClick={() => fileInputRef.current?.click()}>
            {t("Importar JSON", "Import JSON")}
          </button>
        </div>
        {fileError && (
          <p role="alert" className="pn-error">
            {fileError}
          </p>
        )}
      </div>

      <div className="pn-advanced-group pn-danger-zone">
        <h3 className="pn-subtitle">{t("Zona de perigo", "Danger zone")}</h3>
        <p className="pn-quiet">
          {t(
            "Sobrescrevem todo o conteúdo do portfólio. Antes, o estado atual vira um backup na nuvem.",
            "These overwrite all portfolio content. The current state is backed up to the cloud first.",
          )}
        </p>
        <div className="pn-row-actions">
          <button type="button" className="pn-button pn-button-danger" onClick={() => setDangerAction("reset")}>
            {t("Restaurar modelo padrão", "Reset to template")}
          </button>
          <button type="button" className="pn-button pn-button-danger" onClick={() => setDangerAction("clear")}>
            {t("Limpar tudo", "Clear all")}
          </button>
        </div>
      </div>

      {pendingJson && (
        <WorkspaceDialog
          title={t("Importar e sobrescrever?", "Import and overwrite?")}
          onClose={() => {
            if (!importing) setPendingJson(null);
          }}
        >
          <form
            className="pn-form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleConfirmImport();
            }}
          >
            <p>
              {t(
                "O arquivo substitui todo o conteúdo do portfólio. Antes, o estado atual vira um backup na nuvem.",
                "The file replaces all portfolio content. The current state is backed up to the cloud first.",
              )}
            </p>
            <label className="pn-field">
              <span>{t("Digite CONFIRMAR", "Type CONFIRMAR")}</span>
              <input
                data-autofocus
                className="pn-mono"
                value={confirmText}
                autoComplete="off"
                onChange={(e) => {
                  setConfirmText(e.target.value);
                  setImportError("");
                }}
              />
            </label>
            {importError && (
              <p role="alert" className="pn-error">
                {importError}
              </p>
            )}
            <div className="pn-dialog-footer">
              <button type="button" className="pn-button" disabled={importing} onClick={() => setPendingJson(null)}>
                {t("Cancelar", "Cancel")}
              </button>
              <button type="submit" className="pn-button pn-button-danger-solid" disabled={importing}>
                {importing && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                {t("Importar", "Import")}
              </button>
            </div>
          </form>
        </WorkspaceDialog>
      )}

      {dangerAction && (
        <ConfirmDialog
          language={language}
          title={dangerAction === "reset" ? t("Restaurar o modelo padrão?", "Reset to template?") : t("Limpar todo o conteúdo?", "Clear all content?")}
          confirmLabel={dangerAction === "reset" ? t("Restaurar modelo", "Reset") : t("Limpar tudo", "Clear all")}
          danger
          onConfirm={handleConfirmDanger}
          onClose={() => setDangerAction(null)}
        >
          <p>
            {dangerAction === "reset"
              ? t("Todo o conteúdo vira o modelo padrão do portfólio.", "All content becomes the portfolio's default template.")
              : t("Perfil, projetos, experiências e o resto do conteúdo são apagados.", "Profile, projects, experience and the rest of the content are erased.")}{" "}
            {t("Antes, o estado atual vira um backup na nuvem.", "The current state is backed up to the cloud first.")}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
