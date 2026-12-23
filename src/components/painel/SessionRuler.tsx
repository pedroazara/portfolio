import React from "react";
import type { ScheduleStatus } from "../../lib/studyPlan";

/**
 * A régua das sessões do plano: uma marca por sessão, na largura toda.
 * Feitas sobem em violeta, a de hoje é a mais alta, atrasadas ficam em
 * âmbar e as próximas, baixas e cinzas. A cada cinco, uma marca de
 * referência no pé. Decoração com leitura: o texto ao lado diz o número.
 */
export default function SessionRuler({ marks, size = "small" }: { marks: ScheduleStatus[]; size?: "small" | "large" }) {
  if (!marks.length) return null;
  return (
    <span className="pn-ruler" data-size={size} aria-hidden="true">
      {marks.map((status, index) => (
        <span key={index} className="pn-ruler-mark" data-status={status} data-major={(index + 1) % 5 === 0 || undefined} />
      ))}
    </span>
  );
}
