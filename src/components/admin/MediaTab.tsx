import React from "react";

/** Atalhos de conteúdo: o banco de imagens e a prévia do currículo em PDF. */
export default function MediaTab({
  language,
  onOpenImageBank,
  onOpenPdfPreview,
}: {
  language: "pt" | "en";
  onOpenImageBank: () => void;
  onOpenPdfPreview: () => void;
}) {
  const t = (pt: string, en: string) => (language === "en" ? en : pt);
  return (
    <div className="pn-row-actions">
      <button type="button" className="pn-button" onClick={onOpenImageBank}>
        {t("Banco de Imagens", "Image Bank")}
      </button>
      <button type="button" className="pn-button" onClick={onOpenPdfPreview}>
        {t("Currículo em PDF", "Résumé as PDF")}
      </button>
    </div>
  );
}
