import { useState } from "react";
import type { StudyPlanState } from "../../hooks/useStudyPlan";
import type { StudyScheduleItem, StudySession } from "../../lib/studyPlan";
import { studiedOnFor, studyDoneMessage, studyItemName } from "../../lib/painelToday";
import { useToast } from "./Toast";

/**
 * O ○ de uma sessão ou leitura, igual no Hoje e no Plano. Feito grava o
 * dia planejado quando ele já passou e avisa "Sessão 7 feita em ter 22 ·
 * Foi hoje · Desfazer"; tocar no ✓ desmarca, com Desfazer.
 */
export function useStudyToggle(study: StudyPlanState, today: string) {
  const notify = useToast();
  const [busy, setBusy] = useState<Set<number>>(() => new Set());

  const guard = async (id: number, action: () => Promise<void>) => {
    if (busy.has(id)) return;
    setBusy((current) => new Set(current).add(id));
    try {
      await action();
    } catch (err) {
      notify({ message: err instanceof Error ? err.message : "Não deu para salvar. Tente de novo.", tone: "error" });
    } finally {
      setBusy((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };

  const announce = (item: StudyScheduleItem, session: StudySession) => {
    const actions = [];
    if (session.studied_on !== today) {
      actions.push({
        label: "Foi hoje",
        onClick: () => guard(item.id, async () => announce(item, await study.redate(session, today))),
      });
    }
    actions.push({ label: "Desfazer", onClick: () => guard(item.id, () => study.undo([session.id])) });
    notify({ message: studyDoneMessage(item, session.studied_on, today), actions });
  };

  const complete = (item: StudyScheduleItem, day: string) =>
    guard(item.id, async () => announce(item, await study.logItem(item, day)));

  const toggle = (item: StudyScheduleItem, sessions: StudySession[]) => {
    if (!sessions.length) return complete(item, studiedOnFor(item, today));
    const day = sessions.map((session) => session.studied_on).sort()[0];
    return guard(item.id, async () => {
      await study.undo(sessions.map((session) => session.id));
      notify({
        message: `${studyItemName(item)} desmarcada`,
        actions: [{ label: "Desfazer", onClick: () => complete(item, day) }],
      });
    });
  };

  return { toggle, busy };
}
