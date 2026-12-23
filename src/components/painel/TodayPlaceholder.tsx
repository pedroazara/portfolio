import React from "react";
import { todayKey } from "../../lib/dailyUpdates";
import { formatDayTitle } from "../../lib/painelCalendar";
import { IdeaField } from "./IdeaCapture";

/** Lugar do Hoje até a tela completa chegar: o dia e o campo de ideia. */
export default function TodayPlaceholder({ onOpenHabits }: { onOpenHabits: () => void }) {
  return (
    <div className="pn-page">
      <IdeaField shortcutHint />
      <h1 className="pn-title">{formatDayTitle(todayKey())}</h1>
      <p className="pn-quiet">
        <button type="button" className="pn-link" onClick={onOpenHabits}>
          Hábitos
        </button>
      </p>
    </div>
  );
}
