import type { SupabaseClient } from "@supabase/supabase-js";
import {
  applyReschedule,
  compareScheduleItems,
  formatHours,
  newChecklistItemId,
  normalizeScheduleItem,
  normalizeSession,
  normalizeTopic,
  planSummary,
  rescheduleFrom,
  scheduleOverview,
  type RescheduleChange,
  type ScheduleEntry,
  type StudyChecklistItem,
  type StudyScheduleItem,
  type StudyScheduleKind,
  type StudySession,
  type StudyTopic,
} from "../../src/lib/studyPlan";

/**
 * Regras das ferramentas de estudo do servidor "painel" (Plano da Sapê,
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
      : "O calendário ainda não foi carregado (botão Carregar o plano da Sapê, no Plano da Sapê do painel).",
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

// --- Gravações: regras sem rede de log_study_session, update_study_topic e
// reschedule_study_sessions. O servidor só lê, chama estas funções e grava.

/** Sem acento, sem caixa, espaços colapsados. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export type ItemRef = { kind: StudyScheduleKind; number: number } | "hoje";

/** "sessão 5", "sessao 5", "s5", "leitura 3", "l3" ou "hoje". */
export function parseItemRef(text: string): ItemRef {
  const value = normalizeText(text);
  if (value === "hoje") return "hoje";
  const match = /^(sessao|sessoes|s|leitura|l)\s*(?:n[oº°]?\.?\s*)?(\d{1,3})$/.exec(value);
  if (!match) throw new Error(`Não entendi o item "${text}". Use "sessão 5", "leitura 3" (ou "s5", "l3") ou "hoje".`);
  return { kind: match[1].startsWith("l") ? "leitura" : "sessao", number: Number(match[2]) };
}

const itemName = (item: Pick<StudyScheduleItem, "kind" | "number">) =>
  `${item.kind === "leitura" ? "leitura" : "sessão"} ${item.number}`;

/** "23/12". */
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** O tema por posição ("2", 2) ou por título (sem acento nem caixa; tem de casar com um só). */
export function resolveTopic(topics: StudyTopic[], ref: number | string): StudyTopic {
  const list = () => topics.map((topic) => `${topic.position}. ${topic.title}`).join("; ");
  const position = typeof ref === "number" ? ref : /^\d+$/.test(ref.trim()) ? Number(ref.trim()) : null;
  if (position !== null) {
    const found = topics.find((topic) => topic.position === position);
    if (!found) throw new Error(`Não há tema ${position}. Temas: ${list()}.`);
    return found;
  }
  const wanted = normalizeText(String(ref));
  if (!wanted) throw new Error(`Diga o tema pela posição ou pelo título. Temas: ${list()}.`);
  const exact = topics.filter((topic) => normalizeText(topic.title) === wanted);
  if (exact.length === 1) return exact[0];
  const partial = topics.filter((topic) => normalizeText(topic.title).includes(wanted));
  if (partial.length === 1) return partial[0];
  if (partial.length > 1) {
    throw new Error(`"${ref}" casa com mais de um tema: ${partial.map((topic) => `${topic.position}. ${topic.title}`).join("; ")}.`);
  }
  throw new Error(`Nenhum tema casa com "${ref}". Temas: ${list()}.`);
}

export interface LogInput {
  item?: string;
  kind?: StudyScheduleKind;
  number?: number;
  topic?: number | string;
  minutes?: number;
  /** AAAA-MM-DD já validado; padrão: `today`. */
  day?: string;
  allowDuplicate?: boolean;
}

export interface LogTarget {
  topic_id: number | null;
  schedule_id: number | null;
  studied_on: string;
  minutes: number;
  warnings: string[];
  /** O item do calendário, quando há. */
  entry: ScheduleEntry | null;
  topic: StudyTopic | null;
}

/**
 * O que `log_study_session` grava: um item do calendário ("sessão 5",
 * "hoje", kind + number) ou um tema (estudo fora do calendário). Lança com
 * uma mensagem que diz o que corrigir. Nada aqui vem de fora de `data`, que
 * já foi lido só do dono: tema e item são sempre dele.
 */
export function resolveLogTarget(data: StudyData, input: LogInput, today: string): LogTarget {
  const hasItem = Boolean(input.item?.trim()) || (input.kind !== undefined && input.number !== undefined);
  const hasTopic = input.topic !== undefined && input.topic !== "";
  if (!hasItem && !hasTopic) {
    throw new Error('Diga o que foi estudado: item ("sessão 5", "leitura 3", "hoje") ou topic (estudo fora do calendário).');
  }
  if ((input.kind === undefined) !== (input.number === undefined)) throw new Error("kind e number vão juntos.");
  if (input.item?.trim() && input.kind !== undefined) throw new Error("Use item ou kind+number, não os dois.");
  const day = input.day ?? today;
  if (day > today) throw new Error(`Não dá para registrar estudo num dia que ainda não chegou (${dm(day)}).`);
  const warnings: string[] = [];

  if (!hasItem) {
    const topic = resolveTopic(data.topics, input.topic!);
    if (input.minutes === undefined) {
      throw new Error("Para um estudo fora do calendário, diga quantos minutos foram (minutes).");
    }
    return { topic_id: topic.id, schedule_id: null, studied_on: day, minutes: input.minutes, warnings, entry: null, topic };
  }

  if (!data.schedule.length) throw new Error("O calendário ainda não foi carregado. Use o botão do Plano da Sapê no painel.");
  const overview = scheduleOverview(data.schedule, data.sessions, today);
  const ref: ItemRef = input.item?.trim() ? parseItemRef(input.item) : { kind: input.kind!, number: input.number! };
  let entry: ScheduleEntry | undefined;
  if (ref === "hoje") {
    entry = overview.today.find((candidate) => candidate.status !== "feito");
    if (!entry) {
      const next = overview.next ? `${itemName(overview.next.item)}${overview.next.item.day ? ` (${dm(overview.next.item.day)})` : ""}` : null;
      const why = overview.today.length ? "Tudo de hoje já está feito." : "Hoje não tem nada no calendário (dia livre).";
      throw new Error(`${why}${next ? ` O próximo pendente é a ${next}: registre por item.` : ""}`);
    }
  } else {
    entry = overview.entries.find((candidate) => candidate.item.kind === ref.kind && candidate.item.number === ref.number);
    if (!entry) {
      const numbers = data.schedule.filter((item) => item.kind === ref.kind).map((item) => item.number);
      const range = numbers.length ? ` (${ref.kind === "leitura" ? "leituras" : "sessões"} de ${Math.min(...numbers)} a ${Math.max(...numbers)})` : "";
      throw new Error(`Não há ${itemName(ref)} no calendário${range}.`);
    }
  }
  const { item } = entry;
  if (entry.sessions.length && !input.allowDuplicate) {
    const when = entry.sessions.map((session) => `${dm(session.studied_on)} (${session.minutes} min)`).join(", ");
    throw new Error(`A ${itemName(item)} já foi registrada em ${when}. Para registrar de novo, use allowDuplicate: true.`);
  }

  let topic: StudyTopic | null = null;
  if (item.kind === "leitura") {
    if (hasTopic) throw new Error("Leituras não têm tema: registre a leitura sem topic.");
  } else {
    topic = data.topics.find((candidate) => candidate.position === item.topic_position) ?? null;
    if (!topic) throw new Error(`O tema da ${itemName(item)} não está carregado. Carregue o plano no painel e tente de novo.`);
    if (hasTopic && resolveTopic(data.topics, input.topic!).id !== topic.id) {
      throw new Error(`A ${itemName(item)} é do tema ${topic.position} (${topic.title}), não do tema informado.`);
    }
  }
  if (item.day === null) warnings.push(`A ${itemName(item)} estava na reserva, sem dia marcado.`);
  else if (day < item.day) warnings.push(`Registrada antes do dia planejado (${dm(item.day)}).`);
  return {
    topic_id: topic?.id ?? null,
    schedule_id: item.id,
    studied_on: day,
    minutes: input.minutes ?? item.minutes,
    warnings,
    entry,
    topic,
  };
}

/** O resumo curto que as gravações devolvem, para o agente não precisar chamar get_study_plan. */
export function calendarSummary(data: StudyData, today: string) {
  if (!data.schedule.length) return null;
  const overview = scheduleOverview(data.schedule, data.sessions, today);
  return {
    done: `${overview.done} de ${overview.total}`,
    today: overview.today.map(describeEntry),
    late: overview.late.map(describeEntry),
    next: overview.next ? describeEntry(overview.next) : null,
    reserveDaysFree: overview.reserveDaysFree,
  };
}

export { describeEntry };

// update_study_topic

export interface TopicInput {
  status?: StudyTopic["status"];
  check?: string[];
  uncheck?: string[];
  add?: string[];
  notes?: string | null;
}

/**
 * Casa cada referência com um item do checklist: id exato ("s3", "i12"),
 * depois o texto exato (sem acento nem caixa), depois um trecho que só um
 * item tem. Tudo ou nada: qualquer referência sem par ou ambígua lança,
 * listando os itens.
 */
export function matchChecklistRefs(items: StudyChecklistItem[], refs: string[]): string[] {
  const problems: string[] = [];
  const ids = refs.map((ref) => {
    const exactId = items.find((item) => item.id === ref.trim());
    if (exactId) return exactId.id;
    const wanted = normalizeText(ref);
    const exact = items.filter((item) => normalizeText(item.text) === wanted);
    if (exact.length === 1) return exact[0].id;
    const partial = wanted ? items.filter((item) => normalizeText(item.text).includes(wanted)) : [];
    if (partial.length === 1) return partial[0].id;
    problems.push(partial.length > 1 ? `"${ref}" casa com ${partial.map((item) => item.id).join(", ")}` : `"${ref}" não casa com nenhum item`);
    return "";
  });
  if (problems.length) {
    const list = items.map((item) => `${item.id} ${item.text}`).join("; ");
    throw new Error(`${problems.join("; ")}. Nada foi gravado. Itens: ${list || "(checklist vazio)"}.`);
  }
  return ids;
}

export interface TopicPatchResult {
  patch: Partial<Pick<StudyTopic, "status" | "checklist" | "notes">>;
  changed: { checked: string[]; unchecked: string[]; added: string[]; status?: { from: string; to: string }; notes?: boolean };
  noop: string[];
  warnings: string[];
}

/** O que muda num tema, a partir da linha lida logo antes de gravar. */
export function applyTopicPatch(topic: StudyTopic, input: TopicInput): TopicPatchResult {
  const check = input.check ?? [];
  const uncheck = input.uncheck ?? [];
  const add = (input.add ?? []).map((text) => text.trim()).filter(Boolean);
  if (!check.length && !uncheck.length && !add.length && input.status === undefined && input.notes === undefined) {
    throw new Error("Nada para mudar: diga status, check, uncheck, add ou notes.");
  }
  const checkIds = matchChecklistRefs(topic.checklist, check);
  const uncheckIds = matchChecklistRefs(topic.checklist, uncheck);
  const both = checkIds.filter((id) => uncheckIds.includes(id));
  if (both.length) throw new Error(`O mesmo item está em check e uncheck: ${[...new Set(both)].join(", ")}. Nada foi gravado.`);
  const tooLong = add.find((text) => text.length > 200);
  if (tooLong) throw new Error(`Item longo demais (máx. 200 caracteres): "${tooLong.slice(0, 40)}…". Nada foi gravado.`);

  const result: TopicPatchResult = { patch: {}, changed: { checked: [], unchecked: [], added: [] }, noop: [], warnings: [] };
  let list = topic.checklist.map((item) => ({ ...item }));
  let checklistChanged = false;
  for (const [ids, done, bucket] of [
    [checkIds, true, result.changed.checked],
    [uncheckIds, false, result.changed.unchecked],
  ] as const) {
    for (const id of new Set(ids)) {
      const item = list.find((candidate) => candidate.id === id)!;
      if (item.done === done) {
        result.noop.push(`${done ? "já marcado" : "já desmarcado"}: ${item.id} ${item.text}`);
        continue;
      }
      item.done = done;
      bucket.push(`${item.id} ${item.text}`);
      checklistChanged = true;
    }
  }
  for (const text of add) {
    if (list.some((item) => normalizeText(item.text) === normalizeText(text))) {
      result.noop.push(`já existe: ${text}`);
      continue;
    }
    const id = newChecklistItemId(list);
    list = [...list, { id, text, done: false }];
    result.changed.added.push(`${id} ${text}`);
    checklistChanged = true;
  }
  if (list.length > 100) throw new Error("O checklist passaria de 100 itens. Nada foi gravado.");
  if (checklistChanged) result.patch.checklist = list;

  if (input.status !== undefined) {
    if (input.status === topic.status) result.noop.push(`status já é ${input.status}`);
    else {
      result.patch.status = input.status;
      result.changed.status = { from: topic.status, to: input.status };
    }
  }
  if (input.notes !== undefined) {
    const notes = input.notes?.trim() ? input.notes.trim() : null;
    if (notes === topic.notes) result.noop.push("notes já é esse");
    else {
      result.patch.notes = notes;
      result.changed.notes = true;
    }
  }
  const finalStatus = result.patch.status ?? topic.status;
  const pending = list.filter((item) => !item.done).length;
  if (finalStatus === "feito" && pending) {
    result.warnings.push(`Tema marcado como feito com ${pending} ${pending === 1 ? "item" : "itens"} do checklist por fazer.`);
  }
  return result;
}

// reschedule_study_sessions

export interface RescheduleInput {
  readings?: "seguir" | "manter";
  overflow?: "recusar" | "reserva";
  /** Padrão: true (só mostra). */
  dryRun?: boolean;
}

const describeChange = (change: RescheduleChange) => ({
  item: itemName(change),
  title: change.title,
  from: change.from,
  to: change.to,
});

/** "sáb 26/12". */
function weekdayDay(day: string): string {
  const names = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  return `${names[new Date(`${day}T12:00:00Z`).getUTCDay()]} ${dm(day)}`;
}

type DescribedChange = ReturnType<typeof describeChange>;

export interface ReschedulePlan {
  status: "nada atrasado" | "não cabe — nada foi gravado" | "simulação — nada foi gravado" | "remarcado";
  message?: string;
  today: string;
  late: { sessions: number; readings: number };
  changes: DescribedChange[];
  overflow: DescribedChange[];
  lastSessionDay: string | null;
  reserveDaysFreeAfter: number;
  /** O que gravar (vazio na simulação e quando não há o que fazer). */
  write: RescheduleChange[];
  /** O Markdown do aviso "Plano remarcado" do Hoje. */
  notice: string | null;
}

/**
 * O dia de referência da remarcação. Simular pode partir de qualquer dia;
 * gravar, só de hoje: com um dia futuro, o que ainda não venceu seria
 * empurrado como atrasado; com um passado, itens iriam para dias que já
 * passaram e continuariam atrasados.
 */
export function rescheduleDay(day: string | undefined, today: string, dryRun: boolean): string {
  const chosen = day ?? today;
  if (!dryRun && chosen !== today) {
    throw new Error(
      `Para gravar, a remarcação parte de hoje (${dm(today)}); ${dm(chosen)} só vale para simular (dryRun: true). Tire o day ou use dryRun: true.`,
    );
  }
  return chosen;
}

/**
 * O plano da remarcação, sem gravar: o que muda, o que não cabe, como fica a
 * reserva e se é para gravar (`write`). dryRun é true por padrão.
 */
export function planReschedule(data: StudyData, today: string, input: RescheduleInput = {}): ReschedulePlan {
  const dryRun = input.dryRun ?? true;
  const overflowMode = input.overflow ?? "recusar";
  const result = rescheduleFrom(data.schedule, data.sessions, today, {
    readings: input.readings ?? "seguir",
    overflow: overflowMode,
  });
  const after = applyReschedule(data.schedule, result.changes);
  const overviewAfter = scheduleOverview(after, data.sessions, today);
  const lastSessionDay =
    after
      .filter((item) => item.kind === "sessao" && item.day)
      .map((item) => item.day!)
      .sort()
      .at(-1) ?? null;
  const base = {
    today,
    late: result.late,
    changes: result.changes.map(describeChange),
    overflow: result.overflow.map(describeChange),
    lastSessionDay,
    reserveDaysFreeAfter: overviewAfter.reserveDaysFree,
  };
  if (!result.changes.length && !result.overflow.length) {
    return { ...base, status: "nada atrasado", write: [], notice: null };
  }
  if (result.overflow.length && overflowMode === "recusar") {
    return {
      ...base,
      status: "não cabe — nada foi gravado",
      message:
        `${result.overflow.length} ${result.overflow.length === 1 ? "item não cabe" : "itens não cabem"} até 31/01. ` +
        'Use overflow: "reserva" para deixá-los sem dia (saem dos atrasados), ou registre o que já foi feito antes de remarcar.',
      write: [],
      notice: null,
    };
  }
  return {
    ...base,
    status: dryRun ? "simulação — nada foi gravado" : "remarcado",
    ...(overflowMode === "reserva" && result.overflow.length
      ? { message: `${result.overflow.length} sem dia: ficam na reserva e deixam de aparecer como atrasados.` }
      : {}),
    write: dryRun ? [] : result.changes,
    notice: rescheduleNotice(result.changes, lastSessionDay, overviewAfter.reserveDaysFree),
  };
}

/**
 * O aviso "Plano remarcado" que o Hoje mostra (admin_daily_updates,
 * kind "plano"): Markdown curto, uma linha por mudança (até 6).
 */
export function rescheduleNotice(changes: RescheduleChange[], lastSessionDay: string | null, reserveDaysFree: number): string {
  const sessions = changes.filter((item) => item.kind === "sessao").length;
  const readings = changes.length - sessions;
  const count = [
    sessions ? `${sessions} ${sessions === 1 ? "sessão" : "sessões"}` : "",
    readings ? `${readings} ${readings === 1 ? "leitura" : "leituras"}` : "",
  ]
    .filter(Boolean)
    .join(" e ");
  const lines = changes.slice(0, 6).map((item) => {
    const name = itemName(item).replace(/^./, (letter) => letter.toUpperCase());
    const from = item.from ? weekdayDay(item.from) : "reserva";
    const to = item.to ? weekdayDay(item.to) : "reserva, sem dia";
    return `- ${name}: ${from} → ${to}`;
  });
  if (changes.length > 6) lines.push(`- e mais ${changes.length - 6}`);
  const tail = [
    lastSessionDay ? `Última sessão: ${weekdayDay(lastSessionDay)}` : "",
    `${reserveDaysFree} ${reserveDaysFree === 1 ? "dia" : "dias"} de reserva`,
  ]
    .filter(Boolean)
    .join(" · ");
  return [`Remarquei ${count}.`, "", ...lines, "", `${tail}.`].join("\n");
}
