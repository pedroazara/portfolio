import { isDevPreview } from "./devPreview";
import { scopedKey } from "./localWorkspace";
import { isSupabaseConfigured, supabase } from "./supabase";
import { todayKey } from "./dailyUpdates";
import {
  normalizeSession,
  normalizeTopic,
  PlanTopicSeed,
  seedChecklist,
  shiftDayKey,
  StudyChecklistItem,
  StudySession,
  StudyTopic,
  StudyTopicStatus,
} from "./studyPlan";

export * from "./studyPlan";

/**
 * Leitura e escrita da aba "Estudos" (supabase/study_plan.sql).
 *
 * Na prévia local (`?dev`) tudo fica em memória, com um plano de exemplo,
 * e some ao recarregar a página — como nas atualizações diárias.
 */

export class StudyPlanUnavailableError extends Error {
  constructor() {
    super("As tabelas de estudo ainda não existem. Rode supabase/study_plan.sql no SQL Editor do Supabase.");
  }
}

const TOPIC_COLUMNS = "id,plan,position,title,hours_before,hours_after,status,notes,checklist";
const SESSION_COLUMNS = "id,topic_id,studied_on,minutes,notes,created_at";

function failure(action: string, error: { code?: string; message: string }): Error {
  if (error.code === "42P01" || error.code === "PGRST205") return new StudyPlanUnavailableError();
  return new Error(`Não foi possível ${action}: ${error.message}`);
}

// --- Prévia local ---------------------------------------------------------

let previewTopics: StudyTopic[] | null = null;
let previewSessions: StudySession[] = [];
let previewNextId = 1000;

function previewState() {
  if (!previewTopics) {
    previewTopics = [];
    previewSessions = [];
  }
  return { topics: previewTopics, sessions: previewSessions };
}

function previewSeedSessions(topics: StudyTopic[]) {
  const today = todayKey();
  const first = topics[0];
  const second = topics[1];
  if (!first || !second) return;
  const rows: [StudyTopic, number, number, string | null][] = [
    [first, -3, 90, "Introdução do primer"],
    [first, -2, 90, "Parte experimental do primer"],
    [first, -1, 60, null],
    [second, -1, 30, "Regimes de escoamento"],
    [second, 0, 45, "Condutância em série"],
  ];
  for (const [topic, delta, minutes, notes] of rows) {
    previewSessions.push({
      id: previewNextId++,
      topic_id: topic.id,
      studied_on: shiftDayKey(today, delta),
      minutes,
      notes,
      created_at: new Date().toISOString(),
    });
  }
  first.status = "fazendo";
  first.checklist = first.checklist.map((item, index) => ({ ...item, done: index < 2 }));
}

// --- API ------------------------------------------------------------------

export async function fetchStudyPlan(plan: string): Promise<{ topics: StudyTopic[]; sessions: StudySession[] }> {
  if (isDevPreview()) {
    const state = previewState();
    const topics = state.topics.filter((topic) => topic.plan === plan).sort((a, b) => a.position - b.position);
    const ids = new Set(topics.map((topic) => topic.id));
    return {
      topics: topics.map((topic) => ({ ...topic, checklist: topic.checklist.map((item) => ({ ...item })) })),
      sessions: state.sessions.filter((session) => ids.has(session.topic_id)).map((session) => ({ ...session })),
    };
  }
  if (!isSupabaseConfigured) throw new Error("Supabase não configurado.");
  const topicsResult = await supabase
    .from("study_topics")
    .select(TOPIC_COLUMNS)
    .eq("plan", plan)
    .order("position", { ascending: true });
  if (topicsResult.error) throw failure("carregar os temas", topicsResult.error);
  const topics = (topicsResult.data ?? []).map((row) => normalizeTopic(row as Record<string, unknown>));
  if (!topics.length) return { topics, sessions: [] };
  const sessionsResult = await supabase
    .from("study_sessions")
    .select(SESSION_COLUMNS)
    .in("topic_id", topics.map((topic) => topic.id))
    .order("studied_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(2000);
  if (sessionsResult.error) throw failure("carregar as sessões", sessionsResult.error);
  return {
    topics,
    sessions: (sessionsResult.data ?? []).map((row) => normalizeSession(row as Record<string, unknown>)),
  };
}

/** Cria os temas de um plano. Só usado quando o plano ainda está vazio. */
export async function seedStudyPlan(plan: string, seeds: PlanTopicSeed[]): Promise<void> {
  const rows = seeds.map((seed) => ({
    plan,
    position: seed.position,
    title: seed.title,
    hours_before: seed.hours_before,
    hours_after: seed.hours_after,
    checklist: seedChecklist(seed.checklist),
  }));
  if (isDevPreview()) {
    const state = previewState();
    const created = rows.map((row) => ({ ...row, id: previewNextId++, status: "a_fazer" as const, notes: null }));
    state.topics.push(...created);
    previewSeedSessions(created);
    return;
  }
  // `user_id` vem do padrão `auth.uid()` da tabela; ignorar duplicados evita
  // um segundo conjunto se o botão for apertado em duas abas.
  const { error } = await supabase
    .from("study_topics")
    .upsert(rows, { onConflict: "user_id,plan,position", ignoreDuplicates: true });
  if (error) throw failure("criar os temas", error);
}

export interface TopicPatch {
  status?: StudyTopicStatus;
  notes?: string | null;
  checklist?: StudyChecklistItem[];
}

export async function updateStudyTopic(id: number, patch: TopicPatch): Promise<void> {
  if (isDevPreview()) {
    const topic = previewState().topics.find((item) => item.id === id);
    if (topic) Object.assign(topic, patch);
    return;
  }
  const { error } = await supabase.from("study_topics").update(patch).eq("id", id);
  if (error) throw failure("salvar o tema", error);
}

export interface NewStudySession {
  topic_id: number;
  studied_on: string;
  minutes: number;
  notes: string | null;
}

export async function logStudySession(session: NewStudySession): Promise<StudySession> {
  if (isDevPreview()) {
    const created: StudySession = { ...session, id: previewNextId++, created_at: new Date().toISOString() };
    previewState().sessions.push(created);
    return { ...created };
  }
  const { data, error } = await supabase.from("study_sessions").insert(session).select(SESSION_COLUMNS).single();
  if (error) throw failure("registrar a sessão", error);
  return normalizeSession(data as Record<string, unknown>);
}

export async function deleteStudySession(id: number): Promise<void> {
  if (isDevPreview()) {
    const state = previewState();
    previewSessions = state.sessions.filter((session) => session.id !== id);
    return;
  }
  const { error } = await supabase.from("study_sessions").delete().eq("id", id);
  if (error) throw failure("apagar a sessão", error);
}

/** Data de início do estágio. Fica neste navegador: é só para a contagem. */
export function readStartDate(plan: string, fallback: string): string {
  try {
    const value = localStorage.getItem(scopedKey(`study-start:${plan}`));
    return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function saveStartDate(plan: string, day: string): void {
  try {
    localStorage.setItem(scopedKey(`study-start:${plan}`), day);
  } catch {
    // Sem armazenamento local a contagem volta ao padrão no próximo acesso.
  }
}
