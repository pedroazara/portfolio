import React, { useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import ConfirmDialog from "../painel/ConfirmDialog";
import { ResumeData } from "../../types";
import { translateAllContent, TRANSLATE_ALL_STEPS, TranslateAllStep } from "../../lib/translator";

/**
 * Tradução em lote (PT → EN) dos campos curtos do portfólio. As seções a
 * traduzir só aparecem quando se abre a ferramenta.
 */
export default function TranslationTab({
  language,
  resumeData,
  onRestore,
}: {
  language: "pt" | "en";
  resumeData: ResumeData;
  onRestore: (data: ResumeData) => void;
}) {
  const t = (pt: string, en: string) => (language === "en" ? en : pt);

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(
    () => new Set(TRANSLATE_ALL_STEPS.map((s) => s.key))
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [steps, setSteps] = useState<TranslateAllStep[]>([]);
  const [errors, setErrors] = useState<{ section: string; message: string }[]>([]);
  const [runError, setRunError] = useState("");
  const [finished, setFinished] = useState(false);
  const [open, setOpen] = useState(false);

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectedSteps = TRANSLATE_ALL_STEPS.filter((s) => selectedKeys.has(s.key));

  const handleRun = async () => {
    setIsRunning(true);
    setFinished(false);
    setErrors([]);
    setSteps(selectedSteps.map((s) => ({ ...s, status: "pending" })));

    setRunError("");
    try {
      const { data, errors: runErrors } = await translateAllContent(
        resumeData,
        (key, status, error) => {
          setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, status, error } : s)));
        },
        selectedKeys
      );
      onRestore(data);
      setErrors(runErrors);
      setFinished(true);
    } catch (err) {
      // Nada foi gravado: o conteúdo continua como estava.
      setSteps([]);
      setRunError(
        `${t("A tradução parou; nada mudou.", "Translation stopped; nothing changed.")} ${err instanceof Error ? err.message : ""}`.trim(),
      );
    } finally {
      setIsRunning(false);
    }
  };

  const STATUS: Record<TranslateAllStep["status"], string> = {
    pending: t("na fila", "queued"),
    running: t("traduzindo…", "translating…"),
    done: t("feito", "done"),
    error: t("falhou", "failed"),
  };

  return (
    <div className="pn-translate">
      <button type="button" className="pn-disclosure" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <ChevronDown size={16} aria-hidden="true" className="pn-disclosure-icon" />
        {t("Traduzir para o inglês", "Translate to English")}
      </button>
      {open && (
        <div className="pn-inline-form">
          <p className="pn-quiet">
            {t(
              "Campos curtos de perfil, formação, experiências, atividades, habilidades, cursos e o título e resumo de projetos e posts. Textos longos continuam por página.",
              "Short fields of profile, education, experience, activities, skills, courses and project/post titles and summaries. Long text stays per page.",
            )}
          </p>
          <fieldset className="pn-checks">
            <legend className="pn-sr-only">{t("Seções a traduzir", "Sections to translate")}</legend>
            {TRANSLATE_ALL_STEPS.map((step) => (
              <label key={step.key} className="pn-check-row">
                <input type="checkbox" checked={selectedKeys.has(step.key)} onChange={() => toggleKey(step.key)} />
                <span>{step.label}</span>
              </label>
            ))}
          </fieldset>
          <p className="pn-quiet">
            <button type="button" className="pn-link" onClick={() => setSelectedKeys(new Set(TRANSLATE_ALL_STEPS.map((step) => step.key)))}>
              {t("Todas", "All")}
            </button>
            {" · "}
            <button type="button" className="pn-link" onClick={() => setSelectedKeys(new Set())}>
              {t("Nenhuma", "None")}
            </button>
          </p>
          <div>
            <button
              type="button"
              className="pn-button"
              onClick={() => setConfirmOpen(true)}
              disabled={isRunning || selectedSteps.length === 0}
            >
              {isRunning && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
              {isRunning ? t("Traduzindo…", "Translating…") : `${t("Traduzir", "Translate")} (${selectedSteps.length})`}
            </button>
          </div>

          {(isRunning || finished) && (
            <ul className="pn-plain-list">
              {steps.map((step) => (
                <li key={step.key} className="pn-plain-row" data-state={step.status}>
                  <span>{step.label}</span>
                  <span className={step.status === "error" ? "pn-error" : "pn-quiet"}>
                    {STATUS[step.status]}
                    {step.status === "error" && step.error ? ` · ${step.error}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {runError && (
            <p role="alert" className="pn-error">
              {runError}
            </p>
          )}
          {finished && (
            <p role="status" className="pn-quiet">
              {errors.length === 0
                ? t("Tudo traduzido.", "Everything translated.")
                : t(
                    `${steps.length - errors.length}/${steps.length} seções traduzidas; ${errors.length} ficaram como estavam.`,
                    `${steps.length - errors.length}/${steps.length} sections translated; ${errors.length} kept as they were.`,
                  )}
            </p>
          )}
        </div>
      )}

      {confirmOpen && (
        <ConfirmDialog
          language={language}
          title={t("Traduzir e sobrescrever?", "Translate and overwrite?")}
          confirmLabel={t("Traduzir", "Translate")}
          onConfirm={() => {
            void handleRun();
          }}
          onClose={() => setConfirmOpen(false)}
        >
          <p>
            {t(
              `A tradução em inglês das ${selectedSteps.length} seções marcadas é refeita, inclusive o que você editou à mão. As outras não mudam.`,
              `The English translation of the ${selectedSteps.length} checked sections is redone, including what you edited by hand. The others stay as they are.`,
            )}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
