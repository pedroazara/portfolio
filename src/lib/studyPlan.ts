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
  topic_id: number;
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
    topic_id: Number(row.topic_id),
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
