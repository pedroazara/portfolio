import React from "react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import HabitTracker from "../HabitTracker";

/** Os hábitos completos (criar, marcar dias, sequência), por cima do Hoje. */
export default function HabitsDialog({ onClose }: { onClose: () => void }) {
  return (
    <WorkspaceDialog title="Hábitos" onClose={onClose}>
      <div className="pn-dialog-body">
        <HabitTracker />
      </div>
    </WorkspaceDialog>
  );
}
