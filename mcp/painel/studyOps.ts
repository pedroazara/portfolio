import type { SupabaseClient } from "@supabase/supabase-js";
import {
  compareScheduleItems,
  formatHours,
  normalizeScheduleItem,
  normalizeSession,
  normalizeTopic,
  planSummary,
  scheduleOverview,
  type ScheduleEntry,
  type StudyScheduleItem,
  type StudySession,
  type StudyTopic,
} from "../../src/lib/studyPlan";

/**
 * Regras das ferramentas de estudo do servidor "painel" (aba Estudos,
 * supabase/study_plan.sql). Aqui fica o que não depende do protocolo MCP,
 * para testar sem rede.
 */

export interface StudyData {
  topics: StudyTopic[];
  sessions: StudySession[];
  schedule: StudyScheduleItem[];
}

export function studyTableError(message: string, code?: string): Error {
  if (code === "42P01" || code === "PGRST205" || code === "42703") {
    return new Error("As tabelas de estudo não existem ou estão desatualizadas. Rode supabase/study_plan.sql no SQL Editor do Supabase.");
  }
  return new Error(message);
}

/**
 * De quem é o plano. As tabelas de estudo têm dono (`user_id`) e RLS por dono.
 *
 * - Com o login do administrador, é o usuário logado, e a RLS já filtra.
 * - Com a chave de serviço, a RLS não vale e `auth.uid()` fica nulo: o dono
 *   vem de `PORTFOLIO_MCP_USER_ID`. Toda leitura filtra por ele e toda
 *   gravação precisa mandar `user_id` explícito (o padrão da coluna é nulo aí).
 */
export async function resolveStudyOwner(supabase: SupabaseClient): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (data?.user?.id) return data.user.id;
  const fromEnv = process.env.PORTFOLIO_MCP_USER_ID?.trim();
  if (fromEnv) return fromEnv;
  throw new Error(
    "Para o plano de estudo, use o login do administrador (PORTFOLIO_MCP_EMAIL e PORTFOLIO_MCP_PASSWORD) " +
      "ou, com a chave de serviço, defina PORTFOLIO_MCP_USER_ID com o id do seu usuário no Supabase.",
  );
}

/** Lê temas, calendário e sessões de um plano, só do dono. */
export async function loadStudyData(supabase: SupabaseClient, owner: string, plan: string): Promise<StudyData> {
  const [topicsResult, scheduleResult, sessionsResult] = await Promise.all([
    supabase.from("study_topics").select("*").eq("user_id", owner).eq("plan", plan).order("position"),
    supabase.from("study_schedule").select("*").eq("user_id", owner).eq("plan", plan),
    supabase.from("study_sessions").select("*").eq("user_id", owner).order("studied_on", { ascending: false }).limit(2000),
  ]);
  for (const [what, result] of [
    ["os temas", topicsResult],
    ["o calendário", scheduleResult],
    ["as sessões", sessionsResult],
  ] as const) {
    if (result.error) throw studyTableError(`Não foi possível ler ${what}: ${result.error.message}`, result.error.code);
  }
  const topics = (topicsResult.data ?? []).map((row) => normalizeTopic(row));
  const schedule = (scheduleResult.data ?? []).map((row) => normalizeScheduleItem(row)).sort(compareScheduleItems);
  const topicIds = new Set(topics.map((topic) => topic.id));
  const scheduleIds = new Set(schedule.map((item) => item.id));
  const sessions = (sessionsResult.data ?? [])
    .map((row) => normalizeSession(row))
    .filter(
      (session) =>
        (session.topic_id !== null && topicIds.has(session.topic_id)) ||
        (session.schedule_id !== null && scheduleIds.has(session.schedule_id)),
    );
  return { topics, sessions, schedule };
}

function describeEntry(entry: ScheduleEntry) {
  const { item } = entry;
  return {
    item: `${item.kind === "leitura" ? "leitura" : "sessão"} ${item.number}`,
    kind: item.kind,
    number: item.number,
    day: item.day,
    title: item.title,
    minutes: item.minutes,
    status: entry.status,
    ...(item.topic_position !== null ? { topic: item.topic_position } : {}),
    ...(item.details ? { details: item.details } : {}),
  };
}

/** O resumo que `get_study_plan` devolve: o que é hoje, o atraso e o progresso. */
export function buildStudyReport(data: StudyData, today: string, start: string, includeCalendar = false) {
  const summary = planSummary(data.topics, data.sessions, today, start);
  const overview = scheduleOverview(data.schedule, data.sessions, today);
  return {
    today,
    start,
    daysLeft: summary.daysLeft,
    essential: `${formatHours(summary.essentialDone)} de ${formatHours(summary.essentialPlanned)} h`,
    whole: `${formatHours(summary.totalDone)} de ${formatHours(summary.totalPlanned)} h`,
    minutesPerDayNeeded: summary.minutesPerDayNeeded,
    minutesLast7: summary.minutesLast7,
    streak: summary.streak,
    calendar: data.schedule.length
      ? {
          done: `${overview.done} de ${overview.total}`,
          today: overview.today.map(describeEntry),
          next: overview.next ? describeEntry(overview.next) : null,
          late: overview.late.map(describeEntry),
          reserveDaysFree: overview.reserveDaysFree,
          ...(includeCalendar ? { entries: overview.entries.map(describeEntry) } : {}),
        }
      : "O calendário ainda não foi carregado (botão Carregar o calendário na aba Estudos).",
    topics: data.topics.map((topic) => {
      const hours = data.sessions
        .filter((session) => session.topic_id === topic.id)
        .reduce((sum, session) => sum + session.minutes, 0) / 60;
      return {
        position: topic.position,
        title: topic.title,
        status: topic.status,
        hours: `${formatHours(hours)} de ${formatHours(topic.hours_before + topic.hours_after)} h`,
        checklist: `${topic.checklist.filter((item) => item.done).length}/${topic.checklist.length}`,
      };
    }),
  };
}
