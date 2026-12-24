import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteStudySession,
  fetchStudyPlan,
  logStudySession,
  SAPE_PLAN,
  SAPE_PLAN_ID,
  SAPE_SCHEDULE,
  seedStudyPlan,
  seedStudySchedule,
  StudyPlanUnavailableError,
  updateStudyTopic,
  type NewStudySession,
  type StudyScheduleItem,
  type StudySession,
  type StudyTopic,
  type TopicPatch,
} from "../lib/studyPlanService";

/**
 * O plano da Sapê para o Hoje e para a tela do plano: temas, calendário e
 * sessões, com as ações de marcar e desmarcar. Recarrega quando a aba volta
 * a ficar visível, para o que um agente gravou pelo MCP aparecer.
 */
export function useStudyPlan(plan = SAPE_PLAN_ID) {
  const [topics, setTopics] = useState<StudyTopic[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [schedule, setSchedule] = useState<StudyScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [missingTables, setMissingTables] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const request = useRef(0);

  const reload = useCallback(async () => {
    const id = ++request.current;
    try {
      const result = await fetchStudyPlan(plan);
      if (id !== request.current) return;
      setTopics(result.topics);
      setSessions(result.sessions);
      setSchedule(result.schedule);
      setMissingTables(false);
      setError("");
    } catch (err) {
      if (id !== request.current) return;
      setMissingTables(err instanceof StudyPlanUnavailableError);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [plan]);

  useEffect(() => {
    void reload();
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      request.current++;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);

  /** Carrega os temas e o calendário da Sapê (ou só o calendário, se os temas já existem). */
  const seed = async () => {
    setSeeding(true);
    setError("");
    try {
      if (topics.length) await seedStudySchedule(plan, SAPE_SCHEDULE);
      else await seedStudyPlan(plan, SAPE_PLAN, SAPE_SCHEDULE);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSeeding(false);
    }
  };

  /** Uma escrita de sessão invalida qualquer leitura em voo, que traria o estado de antes. */
  const settle = () => {
    request.current++;
    setLoading(false);
  };

  /** Marca um item do calendário como feito em `studiedOn`, com a duração prevista. */
  const logItem = async (item: StudyScheduleItem, studiedOn: string): Promise<StudySession> => {
    const topic = item.topic_position === null ? undefined : topics.find((candidate) => candidate.position === item.topic_position);
    const session = await logStudySession({
      topic_id: item.kind === "leitura" ? null : (topic?.id ?? null),
      schedule_id: item.id,
      studied_on: studiedOn,
      minutes: item.minutes,
      notes: null,
    });
    settle();
    setSessions((current) => [session, ...current]);
    return session;
  };

  /** Uma sessão fora do calendário (o "Registrar estudo fora do plano"). */
  const logFree = async (input: NewStudySession): Promise<StudySession> => {
    const session = await logStudySession(input);
    settle();
    setSessions((current) => [session, ...current]);
    return session;
  };

  /** Apaga sessões (o Desfazer, ou o ✓ tocado de novo). */
  const undo = async (ids: number[]) => {
    try {
      for (const id of ids) await deleteStudySession(id);
    } catch (err) {
      // Pode ter apagado só parte: o banco diz o que ficou.
      void reload();
      throw err;
    }
    settle();
    setSessions((current) => current.filter((session) => !ids.includes(session.id)));
  };

  /**
   * O Desfazer de um desmarcar: recria cada sessão apagada igual (tema,
   * item, dia, minutos e nota). Se uma falhar no meio, relê do banco.
   */
  const restore = async (removed: StudySession[]): Promise<StudySession[]> => {
    const created: StudySession[] = [];
    try {
      for (const session of removed) {
        created.push(
          await logStudySession({
            topic_id: session.topic_id,
            schedule_id: session.schedule_id,
            studied_on: session.studied_on,
            minutes: session.minutes,
            notes: session.notes,
          }),
        );
      }
    } catch (err) {
      void reload();
      throw err;
    }
    settle();
    setSessions((current) => [...created, ...current]);
    return created;
  };

  /**
   * "Fiz hoje": grava a mesma sessão em outro dia. Cria a nova antes de
   * apagar a velha, para nunca ficar sem nenhuma.
   */
  const redate = async (session: StudySession, studiedOn: string): Promise<StudySession> => {
    const created = await logStudySession({
      topic_id: session.topic_id,
      schedule_id: session.schedule_id,
      studied_on: studiedOn,
      minutes: session.minutes,
      notes: session.notes,
    });
    try {
      await deleteStudySession(session.id);
    } catch (err) {
      // A nova já existe e a velha ficou: o banco diz o que mostrar.
      void reload();
      throw err;
    }
    settle();
    setSessions((current) => [created, ...current.filter((other) => other.id !== session.id)]);
    return created;
  };

  /**
   * Atualiza o tema na tela já. Se a gravação falhar, relê do banco em vez
   * de voltar ao estado de antes (que apagaria uma marcação seguinte que
   * deu certo).
   */
  const patchTopic = async (id: number, patch: TopicPatch) => {
    settle();
    setTopics((current) => current.map((topic) => (topic.id === id ? { ...topic, ...patch } : topic)));
    try {
      await updateStudyTopic(id, patch);
    } catch (err) {
      void reload();
      throw err;
    }
  };

  return {
    topics,
    sessions,
    schedule,
    loading,
    error,
    missingTables,
    seeding,
    reload,
    seed,
    logItem,
    logFree,
    undo,
    restore,
    redate,
    patchTopic,
  };
}

export type StudyPlanState = ReturnType<typeof useStudyPlan>;
