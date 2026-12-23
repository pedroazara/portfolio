import React, { useState } from "react";
import type { StudyPlanState } from "../../hooks/useStudyPlan";
import type { StudyScheduleItem, StudySession } from "../../lib/studyPlan";
import { formatDayMonth, formatDuration } from "../../lib/painelCalendar";
import { studiedOnFor, studyDoneMessage, studyItemName, unmarkNeedsConfirm } from "../../lib/painelToday";
import ConfirmDialog from "./ConfirmDialog";
import { useToast } from "./Toast";

/**
 * O ○ de uma sessão ou leitura, igual no Hoje e no Plano. Feito grava o
 * dia planejado quando ele já passou e avisa "Sessão 7 feita em ter 22 ·
 * Fiz hoje · Desfazer"; tocar no ✓ desmarca, com Desfazer.
 *
 * Desmarcar apaga os registros do item. Quando eles são só o que o próprio
 * painel grava (sem nota, com a duração do plano), apaga direto; quando há
 * nota, outra duração ou mais de um registro (o Claude grava assim pelo
 * MCP), pergunta antes e diz o que vai sair. O Desfazer recria cada
 * registro igual: dia, minutos, nota, tema e item.
 *
 * Quem usa desenha `dialog` (a pergunta), que é nulo quando não há nada a
 * perguntar.
 */
export function useStudyToggle(study: StudyPlanState, today: string) {
  const notify = useToast();
  const [busy, setBusy] = useState<Set<number>>(() => new Set());
  const [asking, setAsking] = useState<{ item: StudyScheduleItem; sessions: StudySession[] } | null>(null);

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
        label: "Fiz hoje",
        onClick: () => guard(item.id, async () => announce(item, await study.redate(session, today))),
      });
    }
    actions.push({ label: "Desfazer", onClick: () => guard(item.id, () => study.undo([session.id])) });
    notify({ message: studyDoneMessage(item, session.studied_on, today), actions });
  };

  const complete = (item: StudyScheduleItem, day: string) =>
    guard(item.id, async () => announce(item, await study.logItem(item, day)));

  /** Apaga os registros e oferece o Desfazer, que os recria iguais. */
  const unmark = async (item: StudyScheduleItem, sessions: StudySession[]) => {
    await study.undo(sessions.map((session) => session.id));
    notify({
      message: `${studyItemName(item)} desmarcada`,
      actions: [{ label: "Desfazer", onClick: () => guard(item.id, () => study.restore(sessions).then(() => undefined)) }],
    });
  };

  const toggle = (item: StudyScheduleItem, sessions: StudySession[]) => {
    if (!sessions.length) return complete(item, studiedOnFor(item, today));
    if (busy.has(item.id)) return;
    if (unmarkNeedsConfirm(item, sessions)) {
      setAsking({ item, sessions });
      return;
    }
    return guard(item.id, () => unmark(item, sessions));
  };

  const dialog = asking ? (
    <ConfirmDialog
      title={`Desmarcar ${studyItemName(asking.item)}?`}
      confirmLabel="Desmarcar"
      onConfirm={() => unmark(asking.item, asking.sessions)}
      onClose={() => setAsking(null)}
    >
      <p>
        {asking.sessions.length === 1
          ? "O registro deste item sai:"
          : `Os ${asking.sessions.length} registros deste item saem:`}
      </p>
      <ul className="pn-confirm-list">
        {asking.sessions.map((session) => (
          <li key={session.id}>
            <span className="pn-mono">{formatDayMonth(session.studied_on, today)}</span> ·{" "}
            {formatDuration(session.minutes)}
            {session.notes ? ` · “${session.notes.length > 80 ? `${session.notes.slice(0, 80)}…` : session.notes}”` : ""}
          </li>
        ))}
      </ul>
      <p>O Desfazer, logo depois, traz tudo de volta.</p>
    </ConfirmDialog>
  ) : null;

  return { toggle, busy, dialog };
}
