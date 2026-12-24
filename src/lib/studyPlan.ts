/**
 * Planos de estudo da aba "Estudos" do painel: tipos, o plano da Sapê e as
 * contas de progresso. Sem dependências do navegador nem do Supabase, para
 * dar para testar e reaproveitar fora do painel.
 *
 * Tabelas em supabase/study_plan.sql.
 */

export type StudyTopicStatus = "a_fazer" | "fazendo" | "feito";

export interface StudyChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface StudyTopic {
  id: number;
  plan: string;
  position: number;
  title: string;
  /** Horas previstas antes do primeiro dia de estágio. */
  hours_before: number;
  /** Horas previstas para depois de entrar. */
  hours_after: number;
  status: StudyTopicStatus;
  notes: string | null;
  checklist: StudyChecklistItem[];
}

export interface StudySession {
  id: number;
  /** Tema que recebe as horas. Nulo numa leitura do calendário, que não tem tema. */
  topic_id: number | null;
  /** Item do calendário que esta sessão cumpre, se houver. */
  schedule_id: number | null;
  /** `AAAA-MM-DD`. */
  studied_on: string;
  minutes: number;
  notes: string | null;
  created_at: string;
}

export const STUDY_STATUS_LABEL: Record<StudyTopicStatus, string> = {
  a_fazer: "A fazer",
  fazendo: "Estudando",
  feito: "Feito",
};

export const SAPE_PLAN_ID = "sape";
/** Início previsto do estágio. O CNPEM só diz "fevereiro de 2027". */
export const SAPE_DEFAULT_START = "2027-02-01";

export interface PlanTopicSeed {
  position: number;
  title: string;
  hours_before: number;
  hours_after: number;
  checklist: string[];
}

/** Os 9 temas do "Plano de estudo para a linha Sapê" (versão de instrumentação). */
export const SAPE_PLAN: PlanTopicSeed[] = [
  {
    position: 1,
    title: "Panorama de ARPES e o que a medida exige da amostra",
    hours_before: 6,
    hours_after: 0,
    checklist: [
      "Primer de ARPES (Zhang et al.): introdução e parte experimental",
      "Damascelli, Physica Scripta T109 (2004)",
      "Balanço de energia e conservação do momento paralelo",
      "Por que a amostra precisa ser limpa, ordenada e em UHV",
    ],
  },
  {
    position: 2,
    title: "Tecnologia de ultra-alto vácuo",
    hours_before: 14,
    hours_after: 0,
    checklist: [
      "Regimes de escoamento e livre caminho médio",
      "Carga de gás, velocidade de bombeamento e condutância",
      "Degaseificação e bake-out",
      "Bombas: primária, turbo, iônica, TSP e NEG",
      "Medidores (Pirani, catodo frio, Bayard-Alpert) e RGA",
      "Flanges CF e KF",
      "Materiais compatíveis com UHV",
      "Limpeza de peças e detecção de vazamento com hélio",
      "Vacuum Technology Book (Pfeiffer)",
      "Prática: tempo para formar uma monocamada",
      "Prática: pressão final a partir da carga de gás",
    ],
  },
  {
    position: 3,
    title: "Aquecimento de amostras em vácuo e medição de temperatura",
    hours_before: 10,
    hours_after: 0,
    checklist: [
      "Aquecimento resistivo, por corrente direta e por bombardeio de elétrons",
      "Condução e radiação em vácuo (Stefan-Boltzmann, blindagens)",
      "Termopares tipo K e tipo C, junta fria e onde fixar",
      "Pirômetro e o problema da emissividade",
      "Rampa de aquecimento limitada pela pressão",
      "Building Scientific Apparatus: vácuo e temperatura",
      "Prática: modelo térmico de uma placa aquecida",
    ],
  },
  {
    position: 4,
    title: "Superfícies: preparação e verificação",
    hours_before: 5,
    hours_after: 0,
    checklist: [
      "Clivagem in situ",
      "Ciclos de sputtering e recozimento",
      "Evaporação por feixe de elétrons (EFM 3 e EFM 3T)",
      "LEED como verificação da superfície",
      "Oura et al., Surface Science, caps. 1 a 4",
    ],
  },
  {
    position: 5,
    title: "Projeto mecânico para ultra-alto vácuo",
    hours_before: 6,
    hours_after: 0,
    checklist: [
      "Regras de projeto: volume preso, solda, travamento de parafusos",
      "Dilatação térmica diferencial entre 300 e 1000 K",
      "Isolamento elétrico e passantes",
      "Prática: porta-amostra com aquecedor sobre flange CF no Inventor",
    ],
  },
  {
    position: 6,
    title: "Eletrônica e controle do aquecimento",
    hours_before: 4,
    hours_after: 4,
    checklist: [
      "Fontes de corrente e tensão; alta tensão e intertravamentos",
      "Leitura de termopar e registro de dados",
      "Controle PID e sintonia",
      "Comunicação com instrumentos em Python (pyvisa, serial)",
      "Prática: PID simulado sobre o modelo térmico",
    ],
  },
  {
    position: 7,
    title: "Testes e comissionamento",
    hours_before: 0,
    hours_after: 4,
    checklist: [
      "Prática: roteiro de teste de um aquecedor em vácuo",
      "Documentar testes e limites de operação",
    ],
  },
  {
    position: 8,
    title: "Física de ARPES e análise de dados",
    hours_before: 0,
    hours_after: 15,
    checklist: [
      "Função espectral, elementos de matriz, k_z",
      "Conversão para espaço k, EDC e MDC",
      "Damascelli, Hussain e Shen, RMP 75 (2003), seção II",
      "Sobota, He e Shen, RMP 93 (2021)",
      "Primer de ARPES: parte de análise de dados",
      "PyARPES",
    ],
  },
  {
    position: 9,
    title: "Controle da linha",
    hours_before: 0,
    hours_after: 4,
    checklist: ["Descobrir o que a Sapê usa (EPICS, Bluesky, Ophyd)"],
  },
];

// --- Calendário -------------------------------------------------------------

export type StudyScheduleKind = "sessao" | "leitura";

/** Um item com dia marcado (tabela study_schedule). */
export interface StudyScheduleItem {
  id: number;
  plan: string;
  kind: StudyScheduleKind;
  /** Nº da sessão (1 a 30) ou da leitura (1 a 11). */
  number: number;
  /** `AAAA-MM-DD`, ou `null` para um item guardado para a reserva. */
  day: string | null;
  title: string;
  /** Tema do plano (`StudyTopic.position`). Nulo nas leituras. */
  topic_position: number | null;
  minutes: number;
  details: string | null;
}

export type ScheduleSeed = Omit<StudyScheduleItem, "id" | "plan">;

/** Dias sem sessão no meio do calendário. */
export const SAPE_FREE_DAYS = ["2026-12-25", "2027-01-01"];
/** Semana de reserva para os dias perdidos, antes do início em 01/02. */
export const SAPE_RESERVE = { from: "2027-01-24", to: "2027-01-31" };

const WILLMOTT = "Willmott, An Introduction to Synchrotron Radiation (2ª ed.)";

/**
 * O "Cronograma da Sapê de 23/12 a 31/01": 30 sessões de 1h30, uma por dia,
 * e 11 leituras do Willmott de ~45 min nas quartas e sábados (as duas
 * últimas ficam para a reserva, sem dia).
 */
export const SAPE_SCHEDULE: ScheduleSeed[] = [
  { kind: "sessao", number: 1, day: "2026-12-23", title: "Energia e momento do fotoelétron", topic_position: 1, minutes: 90, details: null },
  { kind: "sessao", number: 2, day: "2026-12-24", title: "Por que o ARPES vê só a superfície", topic_position: 1, minutes: 90, details: null },
  { kind: "sessao", number: 3, day: "2026-12-26", title: "Por que ultra-alto vácuo", topic_position: 1, minutes: 90, details: null },
  { kind: "sessao", number: 4, day: "2026-12-27", title: "O que a amostra exige do sistema de preparação", topic_position: 1, minutes: 90, details: null },
  { kind: "sessao", number: 5, day: "2026-12-28", title: "Regimes de escoamento e livre caminho médio", topic_position: 2, minutes: 90, details: null },
  { kind: "sessao", number: 6, day: "2026-12-29", title: "Carga de gás e velocidade de bombeamento", topic_position: 2, minutes: 90, details: null },
  { kind: "sessao", number: 7, day: "2026-12-30", title: "Condutância", topic_position: 2, minutes: 90, details: null },
  { kind: "sessao", number: 8, day: "2026-12-31", title: "Bombas de pré-vácuo e turbomolecular", topic_position: 2, minutes: 90, details: null },
  { kind: "sessao", number: 9, day: "2027-01-02", title: "Bombas de UHV: iônica, sublimação de titânio e NEG", topic_position: 2, minutes: 90, details: null },
  { kind: "sessao", number: 10, day: "2027-01-03", title: "Medidores de pressão e RGA", topic_position: 2, minutes: 90, details: null },
  { kind: "sessao", number: 11, day: "2027-01-04", title: "Materiais, flanges e pressão de vapor", topic_position: 2, minutes: 90, details: null },
  { kind: "sessao", number: 12, day: "2027-01-05", title: "Bake-out e detecção de vazamentos", topic_position: 2, minutes: 90, details: null },
  { kind: "sessao", number: 13, day: "2027-01-06", title: "Prática: balanço de gás de uma câmara de preparação", topic_position: 2, minutes: 90, details: null },
  { kind: "sessao", number: 14, day: "2027-01-07", title: "Métodos de aquecimento em vácuo", topic_position: 3, minutes: 90, details: null },
  { kind: "sessao", number: 15, day: "2027-01-08", title: "Balanço de energia: radiação e condução", topic_position: 3, minutes: 90, details: null },
  { kind: "sessao", number: 16, day: "2027-01-09", title: "Blindagens de radiação e contato térmico", topic_position: 3, minutes: 90, details: null },
  { kind: "sessao", number: 17, day: "2027-01-10", title: "Bombardeio de elétrons e emissão termiônica", topic_position: 3, minutes: 90, details: null },
  { kind: "sessao", number: 18, day: "2027-01-11", title: "Termopares: efeito Seebeck, tipos K e C, junta fria", topic_position: 3, minutes: 90, details: null },
  { kind: "sessao", number: 19, day: "2027-01-12", title: "Pirômetro, emissividade e calibração", topic_position: 3, minutes: 90, details: null },
  { kind: "sessao", number: 20, day: "2027-01-13", title: "Prática: modelo térmico em Python, potência contra temperatura", topic_position: 3, minutes: 90, details: null },
  { kind: "sessao", number: 21, day: "2027-01-14", title: "Clivagem e sputtering com argônio", topic_position: 4, minutes: 90, details: null },
  { kind: "sessao", number: 22, day: "2027-01-15", title: "Recozimento e evaporadores", topic_position: 4, minutes: 90, details: null },
  { kind: "sessao", number: 23, day: "2027-01-16", title: "LEED", topic_position: 4, minutes: 90, details: null },
  { kind: "sessao", number: 24, day: "2027-01-17", title: "Regras de projeto para UHV", topic_position: 5, minutes: 90, details: null },
  { kind: "sessao", number: 25, day: "2027-01-18", title: "Dilatação térmica entre 300 e 1000 K", topic_position: 5, minutes: 90, details: null },
  { kind: "sessao", number: 26, day: "2027-01-19", title: "Isolamento elétrico, passantes e porta-amostra", topic_position: 5, minutes: 90, details: null },
  { kind: "sessao", number: 27, day: "2027-01-20", title: "Prática: porta-amostra com aquecedor no Inventor", topic_position: 5, minutes: 90, details: null },
  { kind: "sessao", number: 28, day: "2027-01-21", title: "Fontes e intertravamentos de alta tensão", topic_position: 6, minutes: 90, details: null },
  { kind: "sessao", number: 29, day: "2027-01-22", title: "Leitura de termopar e controle PID", topic_position: 6, minutes: 90, details: null },
  { kind: "sessao", number: 30, day: "2027-01-23", title: "Prática: PID simulado em Python", topic_position: 6, minutes: 90, details: null },
  {
    kind: "leitura",
    number: 1,
    day: "2026-12-26",
    title: "Introdução e visão geral de um síncrotron (cap. 1; seções 3.1 e 3.2)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 1 a 17 e 51 a 55. Para fechar: Saber explicar o que é anel de armazenamento, linha de luz e ímã defletor.`,
  },
  {
    kind: "leitura",
    number: 2,
    day: "2026-12-30",
    title: "Radiação de elétrons relativísticos e ímãs defletores (3.3 a 3.5)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 55 a 66. Para fechar: Energia crítica do ímã da Sapê: E_c[keV] = 0,665 E²[GeV] B[T] ≈ 3,4 keV para 3 GeV e 0,56 T. A Sapê usa 8 a 70 eV, bem abaixo dela.`,
  },
  {
    kind: "leitura",
    number: 3,
    day: "2027-01-02",
    title: "Radiofrequência e propriedades do feixe: fluxo, brilho, emitância, coerência e polarização (3.6 e 3.7)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 66 a 77. Para fechar: Diferença entre fluxo e brilho, e por que emitância baixa importa.`,
  },
  {
    kind: "leitura",
    number: 4,
    day: "2027-01-06",
    title: "Rede magnética e anéis de baixa emitância, como o Sirius (3.8)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 77 a 86. Para fechar: O que muda num anel de quarta geração.`,
  },
  {
    kind: "leitura",
    number: 5,
    day: "2027-01-09",
    title: "Dispositivos de inserção: wigglers e onduladores (3.9)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 86 a 101. Para fechar: Por que a Sapê, num ímã defletor, tem fluxo menor que uma linha de ondulador.`,
  },
  {
    kind: "leitura",
    number: 6,
    day: "2027-01-13",
    title: "Interação com a matéria: índice de refração, reflexão e fotoabsorção (2.1 a 2.6)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 19 a 42. Para fechar: Por que espelhos de raios X trabalham em incidência rasante.`,
  },
  {
    kind: "leitura",
    number: 7,
    day: "2027-01-16",
    title: "Linhas de luz: front end e óptica de raios X (5.1 a 5.3)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 129 a 142. Para fechar: O caminho do feixe da fonte até a amostra.`,
  },
  {
    kind: "leitura",
    number: 8,
    day: "2027-01-20",
    title: "Espelhos e monocromadores (5.4)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 142 a 159. Para fechar: Como funciona um monocromador de grade, como o VLS-PGM da Sapê.`,
  },
  {
    kind: "leitura",
    number: 9,
    day: "2027-01-23",
    title: "Monitores de intensidade e detectores, até CCD (5.6 e 5.7.1 a 5.7.7)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 167 a 176. Para fechar: Como o analisador da Sapê lê os elétrons (MCP mais CCD).`,
  },
  {
    kind: "leitura",
    number: 10,
    day: null,
    title: "Processos de absorção e curva universal (7.2 e 7.3)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 305 a 314. Para fechar: Ligação com a sessão 2.`,
  },
  {
    kind: "leitura",
    number: 11,
    day: null,
    title: "Espectroscopia de fotoelétrons, UPS e ARPES (7.9.1 a 7.9.3)",
    topic_position: null,
    minutes: 45,
    details: `${WILLMOTT}, p. 341 a 355. Para fechar: Revisão do tema 1 pelo lado da linha de luz.`,
  },
];

/** Converte a linha como vem do banco: `numeric` e `bigint` podem chegar como texto. */
export function normalizeTopic(row: Record<string, unknown>): StudyTopic {
  const checklist = Array.isArray(row.checklist) ? row.checklist : [];
  return {
    id: Number(row.id),
    plan: String(row.plan ?? SAPE_PLAN_ID),
    position: Number(row.position),
    title: String(row.title ?? ""),
    hours_before: Number(row.hours_before ?? 0),
    hours_after: Number(row.hours_after ?? 0),
    status: (["a_fazer", "fazendo", "feito"].includes(row.status as string)
      ? row.status
      : "a_fazer") as StudyTopicStatus,
    notes: (row.notes as string | null) ?? null,
    checklist: checklist
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map((item, index) => ({
        id: String(item.id ?? `item-${index}`),
        text: String(item.text ?? ""),
        done: Boolean(item.done),
      })),
  };
}

export function normalizeSession(row: Record<string, unknown>): StudySession {
  return {
    id: Number(row.id),
    topic_id: row.topic_id == null ? null : Number(row.topic_id),
    schedule_id: row.schedule_id == null ? null : Number(row.schedule_id),
    studied_on: String(row.studied_on),
    minutes: Number(row.minutes),
    notes: (row.notes as string | null) ?? null,
    created_at: String(row.created_at ?? ""),
  };
}

/** Os itens do checklist de um tema novo, com ids estáveis dentro do tema. */
export function seedChecklist(texts: string[]): StudyChecklistItem[] {
  return texts.map((text, index) => ({ id: `s${index + 1}`, text, done: false }));
}

export function newChecklistItemId(existing: StudyChecklistItem[]): string {
  let n = existing.length + 1;
  const ids = new Set(existing.map((item) => item.id));
  while (ids.has(`i${n}`)) n++;
  return `i${n}`;
}

/** Dias corridos de `from` até `to` (ambos `AAAA-MM-DD`). Negativo se `to` já passou. */
export function daysUntil(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** "1h30", "2h", "45 min". */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/** Horas com uma casa, em pt-BR: "12,5". */
export function formatHours(hours: number): string {
  return (Math.round(hours * 10) / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

export interface TopicProgress {
  minutesDone: number;
  hoursDone: number;
  hoursPlanned: number;
  /** Horas que contam para o essencial: o estudo vai primeiro para a parte "antes". */
  essentialDone: number;
  /** 0 a 1. */
  ratio: number;
  checklistDone: number;
  lastStudied: string | null;
}

export function topicProgress(topic: StudyTopic, sessions: StudySession[]): TopicProgress {
  const own = sessions.filter((session) => session.topic_id === topic.id);
  const minutesDone = own.reduce((sum, session) => sum + session.minutes, 0);
  const hoursDone = minutesDone / 60;
  const hoursPlanned = topic.hours_before + topic.hours_after;
  return {
    minutesDone,
    hoursDone,
    hoursPlanned,
    essentialDone: Math.min(hoursDone, topic.hours_before),
    ratio: hoursPlanned > 0 ? Math.min(1, hoursDone / hoursPlanned) : 0,
    checklistDone: topic.checklist.filter((item) => item.done).length,
    lastStudied: own.reduce<string | null>(
      (last, session) => (!last || session.studied_on > last ? session.studied_on : last),
      null,
    ),
  };
}

export interface PlanSummary {
  essentialPlanned: number;
  essentialDone: number;
  totalPlanned: number;
  totalDone: number;
  /** Dias até o início; 0 no próprio dia, negativo depois. */
  daysLeft: number;
  /** Minutos por dia para fechar o essencial até a véspera do início. */
  minutesPerDayNeeded: number | null;
  minutesToday: number;
  /** Minutos nos últimos 7 dias, hoje incluído. */
  minutesLast7: number;
  /** Dias seguidos com estudo, terminando hoje (ou ontem, se hoje ainda não teve). */
  streak: number;
}

export function shiftDayKey(day: string, delta: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function planSummary(
  topics: StudyTopic[],
  sessions: StudySession[],
  today: string,
  start: string,
): PlanSummary {
  const ids = new Set(topics.map((topic) => topic.id));
  const own = sessions.filter((session) => ids.has(session.topic_id));
  const progress = topics.map((topic) => topicProgress(topic, own));
  const essentialPlanned = topics.reduce((sum, topic) => sum + topic.hours_before, 0);
  const essentialDone = progress.reduce((sum, item) => sum + item.essentialDone, 0);
  const totalPlanned = topics.reduce((sum, topic) => sum + topic.hours_before + topic.hours_after, 0);
  const totalDone = Math.min(
    totalPlanned,
    progress.reduce((sum, item) => sum + Math.min(item.hoursDone, item.hoursPlanned), 0),
  );
  const daysLeft = daysUntil(today, start);
  const remaining = Math.max(0, essentialPlanned - essentialDone);
  const minutesPerDayNeeded =
    remaining <= 0 ? 0 : daysLeft > 0 ? Math.ceil((remaining * 60) / daysLeft) : null;

  const byDay = new Map<string, number>();
  for (const session of own) byDay.set(session.studied_on, (byDay.get(session.studied_on) ?? 0) + session.minutes);
  const weekStart = shiftDayKey(today, -6);
  const minutesLast7 = own
    .filter((session) => session.studied_on >= weekStart && session.studied_on <= today)
    .reduce((sum, session) => sum + session.minutes, 0);
  let streak = 0;
  let day = byDay.has(today) ? today : shiftDayKey(today, -1);
  while (byDay.has(day)) {
    streak++;
    day = shiftDayKey(day, -1);
  }

  return {
    essentialPlanned,
    essentialDone,
    totalPlanned,
    totalDone,
    daysLeft,
    minutesPerDayNeeded,
    minutesToday: byDay.get(today) ?? 0,
    minutesLast7,
    streak,
  };
}

export function normalizeScheduleItem(row: Record<string, unknown>): StudyScheduleItem {
  return {
    id: Number(row.id),
    plan: String(row.plan ?? SAPE_PLAN_ID),
    kind: row.kind === "leitura" ? "leitura" : "sessao",
    number: Number(row.number),
    day: typeof row.day === "string" && row.day ? row.day.slice(0, 10) : null,
    title: String(row.title ?? ""),
    topic_position: row.topic_position == null ? null : Number(row.topic_position),
    minutes: Number(row.minutes ?? 90),
    details: (row.details as string | null) ?? null,
  };
}

/** Ordem do calendário: por dia (sem dia por último), sessão antes de leitura, depois o número. */
export function compareScheduleItems(a: StudyScheduleItem, b: StudyScheduleItem): number {
  if (a.day !== b.day) {
    if (a.day === null) return 1;
    if (b.day === null) return -1;
    return a.day.localeCompare(b.day);
  }
  if (a.kind !== b.kind) return a.kind === "sessao" ? -1 : 1;
  return a.number - b.number;
}

/**
 * feito: tem sessão registrada ligada a ele. atrasado: o dia já passou.
 * hoje / proximo: pelo dia. reserva: guardado sem dia.
 */
export type ScheduleStatus = "feito" | "atrasado" | "hoje" | "proximo" | "reserva";

export interface ScheduleEntry {
  item: StudyScheduleItem;
  status: ScheduleStatus;
  /** Sessões registradas para este item (normalmente uma). */
  sessions: StudySession[];
}

export interface ScheduleOverview {
  /** Todos os itens, na ordem do calendário. */
  entries: ScheduleEntry[];
  /** Os de hoje, feitos ou não. */
  today: ScheduleEntry[];
  /** Os atrasados, do mais antigo ao mais novo. */
  late: ScheduleEntry[];
  /** O próximo item não feito com dia (pode ser um atrasado). */
  next: ScheduleEntry | null;
  done: number;
  total: number;
  /** Dias da semana de reserva, de hoje em diante, sem item marcado. */
  reserveDaysFree: number;
}

export function scheduleOverview(
  items: StudyScheduleItem[],
  sessions: StudySession[],
  today: string,
  reserve = SAPE_RESERVE,
): ScheduleOverview {
  const bySchedule = new Map<number, StudySession[]>();
  for (const session of sessions) {
    if (session.schedule_id == null) continue;
    const list = bySchedule.get(session.schedule_id) ?? [];
    list.push(session);
    bySchedule.set(session.schedule_id, list);
  }
  const entries = [...items].sort(compareScheduleItems).map((item): ScheduleEntry => {
    const own = bySchedule.get(item.id) ?? [];
    const status: ScheduleStatus = own.length
      ? "feito"
      : item.day === null
        ? "reserva"
        : item.day < today
          ? "atrasado"
          : item.day === today
            ? "hoje"
            : "proximo";
    return { item, status, sessions: own };
  });

  const usedDays = new Set(items.map((item) => item.day).filter((day): day is string => day !== null));
  let reserveDaysFree = 0;
  for (let day = reserve.from; day <= reserve.to; day = shiftDayKey(day, 1)) {
    if (day >= today && !usedDays.has(day)) reserveDaysFree++;
  }

  return {
    entries,
    today: entries.filter((entry) => entry.item.day === today),
    late: entries.filter((entry) => entry.status === "atrasado"),
    next: entries.find((entry) => entry.status !== "feito" && entry.item.day !== null) ?? null,
    done: entries.filter((entry) => entry.status === "feito").length,
    total: entries.length,
    reserveDaysFree,
  };
}

/** Onde um tema cai no calendário: o intervalo de sessões e de dias. */
export interface TopicScheduleSpan {
  firstNumber: number;
  lastNumber: number;
  /** `AAAA-MM-DD`, ou nulo se as sessões do tema ainda não têm dia. */
  from: string | null;
  to: string | null;
}

export function topicScheduleSpan(position: number, items: StudyScheduleItem[]): TopicScheduleSpan | null {
  const own = items.filter((item) => item.kind === "sessao" && item.topic_position === position);
  if (!own.length) return null;
  const numbers = own.map((item) => item.number);
  const days = own.map((item) => item.day).filter((day): day is string => day !== null).sort();
  return {
    firstNumber: Math.min(...numbers),
    lastNumber: Math.max(...numbers),
    from: days[0] ?? null,
    to: days[days.length - 1] ?? null,
  };
}

/** "23/12" a partir de `AAAA-MM-DD`. */
function shortDay(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

/** "Sessões 1 a 4 · 23 a 27/12", "Sessões 5 a 13 · 28/12 a 06/01", "Sessão 30 · 23/01". */
export function topicSpanLabel(span: TopicScheduleSpan): string {
  const sessions =
    span.firstNumber === span.lastNumber
      ? `Sessão ${span.firstNumber}`
      : `Sessões ${span.firstNumber} a ${span.lastNumber}`;
  if (!span.from || !span.to) return sessions;
  if (span.from === span.to) return `${sessions} · ${shortDay(span.from)}`;
  const sameMonth = span.from.slice(0, 7) === span.to.slice(0, 7);
  const from = sameMonth ? span.from.slice(8, 10) : shortDay(span.from);
  return `${sessions} · ${from} a ${shortDay(span.to)}`;
}

// --- Remarcação --------------------------------------------------------------

export interface RescheduleOptions {
  /** "seguir": as leituras atrasadas andam nos dias das leituras seguintes; "manter": ficam onde estão. */
  readings?: "seguir" | "manter";
  /** O que não cabe até `lastDay`: "recusar" (quem chama não grava nada) ou "reserva" (fica sem dia). */
  overflow?: "recusar" | "reserva";
  /** Dias sem estudo no meio do calendário. */
  freeDays?: string[];
  /** Semana de reserva: as leituras que sobram vão para os dias dela sem leitura. */
  reserve?: { from: string; to: string };
  /** Último dia em que algo pode cair (a véspera do estágio). */
  lastDay?: string;
}

export interface RescheduleChange {
  id: number;
  kind: StudyScheduleKind;
  number: number;
  title: string;
  from: string | null;
  /** Nulo: foi para a reserva, sem dia (só com `overflow: "reserva"`). */
  to: string | null;
}

export interface RescheduleResult {
  /** Só os itens que mudam de dia, sessões primeiro, depois leituras. */
  changes: RescheduleChange[];
  /** Os que não cabem até `lastDay` (com "reserva", também estão em `changes` com `to: null`). */
  overflow: RescheduleChange[];
  /** Quantos itens pendentes estavam atrasados. */
  late: { sessions: number; readings: number };
}

/**
 * Remarca o que está atrasado. As sessões dependem umas das outras, então
 * em vez de jogar cada atrasada num buraco da reserva, o resto do calendário
 * anda para frente na mesma ordem, pulando os dias livres, até gastar a
 * reserva:
 *
 * - Sessões pendentes com dia, por número: cada uma vai para o primeiro dia
 *   disponível (de `today` em diante, fora dos dias livres) que não seja antes
 *   do dia dela nem antes do dia da anterior. Nada anda para trás, e quem já
 *   está depois do atraso só anda o quanto precisa.
 * - Leituras pendentes com dia (com `readings: "seguir"`): têm "vagas" próprias
 *   (as quartas e sábados do plano). As atrasadas herdam, em cascata, o dia da
 *   próxima leitura pendente; as que sobram vão para os dias da reserva, de
 *   hoje em diante, sem outra leitura. Leituras sem dia ficam como estão.
 * - Itens feitos não se mexem e não ocupam dia. Sem atraso numa fila, ela não muda.
 *
 * Devolve só as mudanças, para quem chama mostrar antes de gravar.
 */
export function rescheduleFrom(
  items: StudyScheduleItem[],
  sessions: StudySession[],
  today: string,
  options: RescheduleOptions = {},
): RescheduleResult {
  const {
    readings = "seguir",
    overflow: overflowMode = "recusar",
    freeDays = SAPE_FREE_DAYS,
    reserve = SAPE_RESERVE,
    lastDay = reserve.to,
  } = options;
  const free = new Set(freeDays);
  const done = new Set(sessions.map((session) => session.schedule_id).filter((id): id is number => id !== null));
  const pendingOf = (kind: StudyScheduleKind) =>
    items
      .filter((item) => item.kind === kind && item.day !== null && !done.has(item.id))
      .sort((a, b) => a.number - b.number);
  const change = (item: StudyScheduleItem, to: string | null): RescheduleChange => ({
    id: item.id,
    kind: item.kind,
    number: item.number,
    title: item.title,
    from: item.day,
    to,
  });
  const changes: RescheduleChange[] = [];
  const overflow: RescheduleChange[] = [];
  const place = (item: StudyScheduleItem, to: string | null) => {
    if (to === null) {
      overflow.push(change(item, null));
      if (overflowMode === "reserva") changes.push(change(item, null));
    } else if (to !== item.day) changes.push(change(item, to));
  };

  // Sessões.
  const pendingSessions = pendingOf("sessao");
  const lateSessions = pendingSessions.filter((item) => item.day! < today).length;
  if (lateSessions) {
    let cursor = today;
    for (const item of pendingSessions) {
      let day = item.day! > cursor ? item.day! : cursor;
      while (free.has(day) && day <= lastDay) day = shiftDayKey(day, 1);
      if (day > lastDay) {
        place(item, null);
        continue;
      }
      place(item, day);
      cursor = shiftDayKey(day, 1);
    }
  }

  // Leituras.
  const pendingReadings = pendingOf("leitura");
  const lateReadings = pendingReadings.filter((item) => item.day! < today).length;
  if (readings === "seguir" && lateReadings) {
    const slots = pendingReadings.map((item) => item.day!).filter((day) => day >= today);
    const taken = new Set(items.filter((item) => item.kind === "leitura" && item.day).map((item) => item.day!));
    const start = reserve.from > today ? reserve.from : today;
    for (let day = start; day <= lastDay && slots.length < pendingReadings.length; day = shiftDayKey(day, 1)) {
      if (!free.has(day) && !taken.has(day)) slots.push(day);
    }
    // Os dias da reserva podem vir antes de um dia já ocupado por uma leitura
    // pendente: em ordem, nenhuma leitura anda para trás nem troca de lugar.
    slots.sort();
    pendingReadings.forEach((item, index) => place(item, slots[index] ?? null));
  }

  return { changes, overflow, late: { sessions: lateSessions, readings: lateReadings } };
}

/** O calendário com as mudanças aplicadas (para recalcular a reserva e o último dia). */
export function applyReschedule(items: StudyScheduleItem[], changes: Pick<RescheduleChange, "id" | "to">[]): StudyScheduleItem[] {
  const to = new Map(changes.map((item) => [item.id, item.to]));
  return items.map((item) => (to.has(item.id) ? { ...item, day: to.get(item.id)! } : item));
}
