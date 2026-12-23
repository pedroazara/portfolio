/**
 * Regras pequenas do Hoje e do Plano da Sapê que não dependem de tela:
 * o menu Data, o dia que um estudo atrasado grava, os textos de atraso e
 * de aviso, a dica do dia, a lista do plano por semana e a junção das
 * tarefas gravadas agora com as que vieram do banco.
 *
 * Como em painelCalendar, `today` vem sempre de fora (dailyUpdates.todayKey).
 */
import type { AdminTask } from "./adminToolsService";
import { DAILY_UPDATE_KINDS, shiftDay, type DailyUpdate } from "./dailyUpdates";
import { daysBetween, formatDayMonth, formatRange, formatShortDay, weekRange, type StudyProgress } from "./painelCalendar";
import type { ScheduleEntry, StudyScheduleItem, StudySession } from "./studyPlan";

// ------------------------------------------------------------- menu Data

export interface DateOption {
  label: string;
  day: string;
}

/**
 * "Hoje · Amanhã" e mais 7 dias, sem repetir hoje e amanhã: os dias da
 * semana `weekFrom` (no Hoje, a semana da grade) que vêm depois de amanhã,
 * completados com os seguintes até dar 7. Fora do Hoje, `weekFrom` é
 * depois de amanhã e o menu mostra os 7 dias a partir dele. Dia que já
 * passou não entra: ninguém marca uma tarefa para ontem com um toque.
 */
export function dateMenuOptions(today: string, weekFrom: string): DateOption[] {
  const tomorrow = shiftDay(today, 1);
  const days = daysBetween(weekFrom, shiftDay(weekFrom, 6)).filter((day) => day > tomorrow);
  let next = days.length ? shiftDay(days[days.length - 1], 1) : shiftDay(tomorrow, 1);
  while (days.length < 7) {
    days.push(next);
    next = shiftDay(next, 1);
  }
  return [
    { label: "Hoje", day: today },
    { label: "Amanhã", day: tomorrow },
    ...days.map((day) => ({ label: formatShortDay(day), day })),
  ];
}

/** Onde começam os 7 dias do menu Data fora do Hoje: depois de amanhã. */
export function nextDaysFrom(today: string): string {
  return shiftDay(today, 2);
}

/** Até 8 dias de distância, "sex 25"; mais longe, com o mês ("15 jan", "5 nov"). */
export function nearDay(day: string, today: string): string {
  const distance = Math.abs(daysBetween(day < today ? day : today, day < today ? today : day).length - 1);
  return distance <= 8 ? formatShortDay(day) : formatDayMonth(day, today);
}

/** "hoje", "sex 25" ou "15 jan", para "+ Tarefa para …" e "Tarefa para …". */
export function dayPhrase(day: string, today: string): string {
  return day === today ? "hoje" : nearDay(day, today);
}

/** "era de seg 21", "era de 5 nov": a data de uma tarefa vencida. */
export function wasDay(day: string, today: string): string {
  return `era de ${nearDay(day, today)}`;
}

// ------------------------------------------------------------------ estudo

/** "Sessão 7", "Leitura 3". */
export function studyItemName(item: Pick<StudyScheduleItem, "kind" | "number">): string {
  return `${item.kind === "sessao" ? "Sessão" : "Leitura"} ${item.number}`;
}

/**
 * O dia que o "Feito" grava: o planejado, se já passou (ele estudou e
 * esqueceu de marcar); senão hoje, porque ninguém estuda no futuro.
 */
export function studiedOnFor(item: Pick<StudyScheduleItem, "day">, today: string): string {
  return item.day && item.day < today ? item.day : today;
}

/**
 * Desmarcar pede confirmação quando o item tem mais de um registro ou um
 * que o painel não grava assim (com nota, ou com outra duração): é o que o
 * Claude registra pelo MCP, e apagar sem avisar perderia a nota.
 */
export function unmarkNeedsConfirm(
  item: Pick<StudyScheduleItem, "minutes">,
  sessions: Pick<StudySession, "notes" | "minutes">[],
): boolean {
  return sessions.length > 1 || sessions.some((session) => Boolean(session.notes?.trim()) || session.minutes !== item.minutes);
}

/** "Sessão 7 feita em ter 22" quando gravou outro dia; "Sessão 8 feita" hoje. */
export function studyDoneMessage(
  item: Pick<StudyScheduleItem, "kind" | "number">,
  studiedOn: string,
  today: string,
): string {
  const done = `${studyItemName(item)} feita`;
  return studiedOn === today ? done : `${done} em ${formatShortDay(studiedOn)}`;
}

/**
 * O que a linha diz de um item atrasado. Estudo: "atrasada · era de ter 22";
 * tarefa: "era de seg 21". Olhando o próprio dia dele, só "atrasada".
 */
export function lateLabel(lateFrom: string, viewedDay: string, kind: "estudo" | "tarefa"): string {
  if (lateFrom === viewedDay) return "atrasada";
  const was = wasDay(lateFrom, viewedDay);
  return kind === "estudo" ? `atrasada · ${was}` : was;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "Sapê: 12 de 30 sessões", e " · 2 atrasadas" só quando houver atraso. */
export function sapeLine(progress: StudyProgress): string {
  const line = `Sapê: ${progress.sessionsDone} de ${progress.sessionsTotal} sessões`;
  return progress.late ? `${line} · ${plural(progress.late, "atrasada", "atrasadas")}` : line;
}

/**
 * A linha de situação do Plano: "Em dia" ou "2 atrasadas · 8 dias de
 * folga", depois "12/30 sessões · 3/11 leituras" e "faltam N dias para o
 * estágio".
 */
export function planStatusParts(progress: StudyProgress, today: string, start: string): string[] {
  const parts = [
    progress.late
      ? `${plural(progress.late, "atrasada", "atrasadas")} · ${plural(progress.reserveDaysFree, "dia de folga", "dias de folga")}`
      : "Em dia",
    `${progress.sessionsDone}/${progress.sessionsTotal} sessões · ${progress.readingsDone}/${progress.readingsTotal} leituras`,
  ];
  const left = daysBetween(today, start).length - 1;
  if (left > 1) parts.push(`faltam ${left} dias para o estágio`);
  else if (left === 1) parts.push("falta 1 dia para o estágio");
  else if (today === start) parts.push("o estágio começa hoje");
  return parts;
}

export interface PlanWeek {
  /** Segunda-feira da semana, ou "reserva". */
  key: string;
  /** "21–27 dez", ou "Folga". */
  label: string;
  entries: ScheduleEntry[];
  done: number;
}

/** O plano em semanas de segunda a domingo; os itens sem dia vão para "Folga", no fim. */
export function planWeeks(entries: ScheduleEntry[]): PlanWeek[] {
  const weeks = new Map<string, PlanWeek>();
  const reserve: ScheduleEntry[] = [];
  for (const entry of entries) {
    if (!entry.item.day) {
      reserve.push(entry);
      continue;
    }
    const { from, to } = weekRange(entry.item.day);
    const week = weeks.get(from) ?? { key: from, label: formatRange(from, to), entries: [], done: 0 };
    week.entries.push(entry);
    weeks.set(from, week);
  }
  const list = [...weeks.values()].sort((a, b) => a.key.localeCompare(b.key));
  if (reserve.length) list.push({ key: "reserva", label: "Folga", entries: reserve, done: 0 });
  for (const week of list) week.done = week.entries.filter((entry) => entry.status === "feito").length;
  return list;
}

/**
 * Que semana abre: a de hoje; antes do plano, a primeira; depois dele, a
 * primeira com algo por fazer (senão a última).
 */
export function openWeekKey(weeks: PlanWeek[], today: string): string | null {
  const dated = weeks.filter((week) => week.key !== "reserva");
  const current = weekRange(today).from;
  if (dated.some((week) => week.key === current)) return current;
  if (dated[0] && today < dated[0].key) return dated[0].key;
  return (weeks.find((week) => week.done < week.entries.length) ?? weeks[weeks.length - 1])?.key ?? null;
}

/** Quantos itens da semana estão atrasados. */
export function weekLateCount(week: PlanWeek): number {
  return week.entries.filter((entry) => entry.status === "atrasado").length;
}

/**
 * As semanas que o Plano abre sozinho: a de `openWeekKey` e toda semana
 * com item atrasado, para o "+N atrasadas" do Hoje levar a algo visível.
 */
export function openWeekKeys(weeks: PlanWeek[], today: string): Set<string> {
  const keys = new Set<string>();
  const main = openWeekKey(weeks, today);
  if (main) keys.add(main);
  for (const week of weeks) if (weekLateCount(week) > 0) keys.add(week.key);
  return keys;
}

// ------------------------------------------------------------- dica do dia

/** Tipos de atualização que não são dica: a agenda (vem do Google) e o aviso de remarcação. */
const NOT_TIPS = new Set(["agenda", "plano"]);

/**
 * As dicas de hoje, uma por série (a mais nova), na ordem das séries
 * conhecidas. Lidas continuam aqui (dá para reabrir); as de outros dias
 * não cobram nada e não aparecem.
 */
export function todayTips(updates: DailyUpdate[], today: string): DailyUpdate[] {
  const byKind = new Map<string, DailyUpdate>();
  for (const update of updates) {
    if (NOT_TIPS.has(update.kind) || update.day !== today) continue;
    const current = byKind.get(update.kind);
    if (!current || update.created_at > current.created_at) byKind.set(update.kind, update);
  }
  const known = Object.keys(DAILY_UPDATE_KINDS);
  const rank = (kind: string) => (known.includes(kind) ? known.indexOf(kind) : known.length);
  return [...byKind.values()].sort((a, b) => rank(a.kind) - rank(b.kind) || a.kind.localeCompare(b.kind));
}

/** Avisos "Plano remarcado" ainda não lidos, o mais novo primeiro. */
export function planNotices(updates: DailyUpdate[]): DailyUpdate[] {
  return updates
    .filter((update) => update.kind === "plano" && !update.read_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

// ---------------------------------------------------------------- tarefas

/**
 * As tarefas da tela: as do banco, com o que acabou de ser gravado por
 * cima (até o banco trazer uma versão igual ou mais nova), as recém-criadas
 * que ainda não voltaram e sem as removidas. Com `created`, só as
 * recém-criadas aqui entram sem par no banco: uma tarefa apagada em outro
 * lugar some, em vez de ficar como fantasma.
 */
export function mergeTasks(
  base: AdminTask[],
  overrides: ReadonlyMap<string, AdminTask>,
  removed: ReadonlySet<string>,
  created?: ReadonlySet<string>,
): AdminTask[] {
  const seen = new Set<string>();
  const merged: AdminTask[] = [];
  for (const task of base) {
    seen.add(task.id);
    if (removed.has(task.id)) continue;
    const override = overrides.get(task.id);
    merged.push(override && override.updated_at >= task.updated_at ? override : task);
  }
  for (const [id, task] of overrides) {
    if (seen.has(id) || removed.has(id)) continue;
    if (created && !created.has(id)) continue;
    merged.push(task);
  }
  return merged;
}

/** Posição de uma tarefa nova no fim de "A fazer". */
export function nextTodoPosition(tasks: AdminTask[]): number {
  return tasks.filter((task) => task.status === "todo").reduce((max, task) => Math.max(max, task.position + 1), 0);
}
