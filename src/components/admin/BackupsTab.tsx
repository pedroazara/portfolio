import React, { useEffect, useState } from "react";
import { Download, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { ResumeData } from "../../types";
import { BackupEntry, listBackups, createManualBackup, deleteBackup } from "../../lib/backupService";
import {
  FullBackupEntry, listFullBackups, createFullBackup, downloadFullBackup, restoreFullBackup, deleteFullBackup,
} from "../../lib/fullBackupService";
import ConfirmDialog from "../painel/ConfirmDialog";

/** O backup do estado atual, feito antes de restaurar, falhou: nada foi restaurado. */
class SafetyBackupError extends Error {}

/** Uma cópia específica, identificada para restaurar ou apagar. */
type BackupRef = { kind: "light"; entry: BackupEntry } | { kind: "full"; entry: FullBackupEntry };

/** Quantos backups a lista mostra antes do "Ver todos". */
const SHOWN = 5;

const refKey = (ref: BackupRef) => (ref.kind === "light" ? `light-${ref.entry.id}` : `full-${ref.entry.name}`);
const refDate = (ref: BackupRef) => ref.entry.createdAt ?? "";

/**
 * Backups, numa lista só: os completos (.zip, conteúdo e imagens) e os só de
 * conteúdo (.json, um automático por dia), do mais novo para o mais antigo.
 */
export default function BackupsTab({
  language,
  onRestore,
  resumeData,
}: {
  language: "pt" | "en";
  onRestore: (data: ResumeData) => void;
  resumeData: ResumeData;
}) {
  const t = (pt: string, en: string) => (language === "en" ? en : pt);

  const [showAll, setShowAll] = useState(false);

  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const [fullBackups, setFullBackups] = useState<FullBackupEntry[]>([]);
  const [isLoadingFull, setIsLoadingFull] = useState(false);
  const [isCreatingFull, setIsCreatingFull] = useState(false);
  const [fullProgress, setFullProgress] = useState("");
  const [downloadingFullName, setDownloadingFullName] = useState<string | null>(null);

  const [error, setError] = useState("");
  const [restoringKey, setRestoringKey] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupRef | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BackupRef | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const loadBackups = async () => {
    setIsLoading(true);
    setError("");
    try {
      setBackups(await listBackups());
    } catch (err) {
      console.error("Erro ao listar backups:", err);
      setError(t("Não deu para carregar o histórico de backups.", "Could not load backup history."));
    } finally {
      setIsLoading(false);
    }
  };

  const loadFullBackups = async () => {
    setIsLoadingFull(true);
    setError("");
    try {
      setFullBackups(await listFullBackups());
    } catch (err) {
      console.error("Erro ao listar backups completos:", err);
      setError(t("Não deu para carregar os backups completos.", "Could not load full backups."));
    } finally {
      setIsLoadingFull(false);
    }
  };

  useEffect(() => {
    loadBackups();
    loadFullBackups();
  }, []);

  const handleCreateBackup = async () => {
    setIsCreating(true);
    setError("");
    try {
      await createManualBackup();
      await loadBackups();
    } catch (err) {
      console.error("Erro ao criar backup manual:", err);
      setError(t("Não deu para criar o backup agora.", "Could not create the backup right now."));
    } finally {
      setIsCreating(false);
    }
  };

  const handleCreateFullBackup = async () => {
    setIsCreatingFull(true);
    setError("");
    try {
      await createFullBackup(resumeData, setFullProgress);
      await loadFullBackups();
    } catch (err) {
      console.error("Erro ao criar backup completo:", err);
      setError(t("Não deu para criar o backup completo agora.", "Could not create the full backup right now."));
    } finally {
      setIsCreatingFull(false);
      setFullProgress("");
    }
  };

  const handleDownload = (entry: BackupEntry) => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(entry.data, null, 2));
    const anchor = document.createElement("a");
    anchor.setAttribute("href", dataStr);
    const stamp = new Date(entry.createdAt).toISOString().slice(0, 16).replace(/[T:]/g, "-");
    anchor.setAttribute("download", `backup_portfolio_${stamp}.json`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleDownloadFull = async (entry: FullBackupEntry) => {
    setDownloadingFullName(entry.name);
    setError("");
    try {
      const blob = await downloadFullBackup(entry.name);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = entry.name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Erro ao baixar backup completo:", err);
      setError(t("Não deu para baixar este backup.", "Could not download this backup."));
    } finally {
      setDownloadingFullName(null);
    }
  };

  /** Rejeita com a causa, para o diálogo de confirmação mostrar e continuar aberto. */
  const handleRestore = async (pending: BackupRef) => {
    const key = refKey(pending);
    setRestoringKey(key);
    setError("");
    try {
      // Guarda o estado atual antes de sobrescrever, para que a restauração
      // em si também seja reversível. Se não der, não restaura.
      try {
        await createManualBackup();
      } catch (err) {
        console.error("Erro ao guardar o estado atual:", err);
        throw new SafetyBackupError(
          t(
            "Não deu para guardar o estado atual antes. Nada foi restaurado.",
            "Could not save the current state first. Nothing was restored.",
          ),
        );
      }
      // O backup novo aparece na lista: prova do "antes, o estado atual vira um backup".
      void loadBackups();

      if (pending.kind === "light") {
        onRestore(pending.entry.data);
      } else {
        const data = await restoreFullBackup(pending.entry.name, setFullProgress);
        onRestore(data);
      }
    } catch (err) {
      console.error("Erro ao restaurar backup:", err);
      if (err instanceof SafetyBackupError) throw err;
      throw new Error(t("Não deu para restaurar este backup.", "Could not restore this backup."));
    } finally {
      setRestoringKey(null);
      setFullProgress("");
    }
  };

  const handleDelete = async (pending: BackupRef) => {
    const key = refKey(pending);
    setDeletingKey(key);
    setError("");
    try {
      if (pending.kind === "light") {
        await deleteBackup(pending.entry.id);
        setBackups((prev) => prev.filter((b) => b.id !== pending.entry.id));
      } else {
        await deleteFullBackup(pending.entry.name);
        setFullBackups((prev) => prev.filter((b) => b.name !== pending.entry.name));
      }
    } catch (err) {
      console.error("Erro ao apagar backup:", err);
      throw new Error(t("Não deu para apagar este backup.", "Could not delete this backup."));
    } finally {
      setDeletingKey(null);
    }
  };

  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(language === "en" ? "en-US" : "pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));

  const approxSizeKb = (data: ResumeData) => Math.max(1, Math.round(JSON.stringify(data).length / 1024));
  const formatBytes = (bytes: number) =>
    bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

  const all: BackupRef[] = [
    ...fullBackups.map((entry) => ({ kind: "full" as const, entry })),
    ...backups.map((entry) => ({ kind: "light" as const, entry })),
  ].sort((a, b) => refDate(b).localeCompare(refDate(a)));
  const list = showAll ? all : all.slice(0, SHOWN);
  const loadingAny = isLoading || isLoadingFull;
  const when = (ref: BackupRef) => (ref.entry.createdAt ? formatDate(ref.entry.createdAt) : ref.kind === "full" ? ref.entry.name : "");

  return (
    <div className="pn-backups">
      <div className="pn-row-actions">
        <button type="button" className="pn-button" onClick={() => void handleCreateFullBackup()} disabled={isCreatingFull}>
          {isCreatingFull && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
          {isCreatingFull ? fullProgress || t("Criando…", "Creating…") : t("Criar backup completo", "Create full backup")}
        </button>
        <button type="button" className="pn-button" onClick={() => void handleCreateBackup()} disabled={isCreating}>
          {isCreating ? t("Criando…", "Creating…") : t("Só o conteúdo", "Content only")}
        </button>
      </div>
      <p className="pn-quiet">
        {t(
          "Completo (.zip): conteúdo e imagens, criado ao entrar (1 por dia). Só conteúdo (.json): um automático por dia.",
          "Full (.zip): content and images, created on sign-in (once a day). Content only (.json): one automatic per day.",
        )}
      </p>

      {error && (
        <p role="alert" className="pn-error">
          {error}
        </p>
      )}

      {loadingAny && !all.length ? (
        <p className="pn-quiet pn-loading">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> {t("Carregando…", "Loading…")}
        </p>
      ) : !all.length ? (
        <p className="pn-quiet pn-empty-box"><span>{t("Nenhum backup.", "No backups.")}</span></p>
      ) : (
        <ul className="pn-plain-list">
          {list.map((ref) => {
            const key = refKey(ref);
            const date = when(ref);
            const size = ref.kind === "full" ? formatBytes(ref.entry.sizeBytes) : `${approxSizeKb(ref.entry.data)} KB`;
            return (
              <li key={key} className="pn-plain-row">
                <div className="pn-plain-main">
                  <span className="pn-mono">{date}</span>
                  <span className="pn-quiet">
                    {ref.kind === "full" ? ".zip" : ".json"}
                    {ref.kind === "light" && ` · ${ref.entry.source === "manual" ? t("manual", "manual") : t("automático", "automatic")}`}
                    {` · ${size}`}
                  </span>
                </div>
                <div className="pn-plain-actions">
                  <button
                    type="button"
                    className="pn-icon-button"
                    onClick={() => (ref.kind === "full" ? void handleDownloadFull(ref.entry) : handleDownload(ref.entry))}
                    disabled={ref.kind === "full" && downloadingFullName === ref.entry.name}
                    aria-label={`${t("Baixar backup de", "Download backup from")} ${date}`}
                    title={t("Baixar", "Download")}
                  >
                    {ref.kind === "full" && downloadingFullName === ref.entry.name ? (
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Download size={16} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="pn-icon-button"
                    onClick={() => setPendingRestore(ref)}
                    disabled={restoringKey === key}
                    aria-label={`${t("Restaurar backup de", "Restore backup from")} ${date}`}
                    title={t("Restaurar", "Restore")}
                  >
                    {restoringKey === key ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    className="pn-icon-button"
                    onClick={() => setPendingDelete(ref)}
                    disabled={deletingKey === key}
                    aria-label={`${t("Apagar backup de", "Delete backup from")} ${date}`}
                    title={t("Apagar", "Delete")}
                  >
                    {deletingKey === key ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {all.length > SHOWN && (
        <button type="button" className="pn-link" onClick={() => setShowAll((value) => !value)}>
          {showAll ? t("Ver menos", "Show fewer") : `${t("Ver todos", "Show all")} (${all.length})`}
        </button>
      )}

      {pendingRestore && (
        <ConfirmDialog
          language={language}
          title={t("Restaurar este backup?", "Restore this backup?")}
          confirmLabel={t("Restaurar", "Restore")}
          danger
          onConfirm={() => handleRestore(pendingRestore)}
          onClose={() => setPendingRestore(null)}
        >
          <p>
            {pendingRestore.kind === "full"
              ? t(
                  `Todo o conteúdo e as imagens voltam à versão de ${when(pendingRestore)}. Pode levar um tempo.`,
                  `All content and images go back to the ${when(pendingRestore)} version. This may take a while.`,
                )
              : t(
                  `Todo o conteúdo volta à versão de ${when(pendingRestore)}.`,
                  `All content goes back to the ${when(pendingRestore)} version.`,
                )}{" "}
            {t("Antes, o estado atual vira um backup.", "The current state is backed up first.")}
          </p>
          {fullProgress && <p className="pn-quiet">{fullProgress}</p>}
        </ConfirmDialog>
      )}

      {pendingDelete && (
        <ConfirmDialog
          language={language}
          title={t("Apagar este backup?", "Delete this backup?")}
          confirmLabel={t("Apagar", "Delete")}
          danger
          onConfirm={() => handleDelete(pendingDelete)}
          onClose={() => setPendingDelete(null)}
        >
          <p>
            {t(
              `O backup de ${when(pendingDelete)} sai da nuvem. Não dá para desfazer.`,
              `The ${when(pendingDelete)} backup is deleted from the cloud. This cannot be undone.`,
            )}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
