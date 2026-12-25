/**
 * O calendário do painel: junta, dia a dia, o estudo da Sapê, os
 * compromissos do Google, as tarefas com data e os prazos de projeto.
 *
 * Tudo aqui é puro. Quem chama passa o `today` (dailyUpdates.todayKey, fuso
 * de São Paulo), e nada lê o relógio, para o resultado não depender da
 * máquina.
 */
import type { AdminTask } from "./adminToolsService";
import type { LiveEvent } from "./googleAgendaService";
import type { AdminWorkspaceProject } from "./workspaceProjectsService";
import { shiftDay, todayKey } from "./dailyUpdates";
import {
  compareScheduleItems,
  SAPE_FREE_DAYS,
  scheduleOverview,
  ScheduleEntry,
  StudyScheduleItem,
  StudySession,
} from "./studyPlan";

export type EntryKind = "estudo" | "compromisso" | "tarefa" | "prazo";

export type EntryRef =
  | { type: "schedule"; item: StudyScheduleItem; sessions: StudySession[] }
  | { type: "google"; event: LiveEvent }
  /** `event`: o horário reservado para ela no Google. Os dois são uma linha só. */
  | { type: "task"; task: AdminTask; event?: LiveEvent }
  | { type: "project"; project: AdminWorkspaceProject };

export interface CalendarEntry {
  /** Estável entre cargas: "s:12", "g:abc", "t:<uuid>", "p:<uuid>". */
  key: string;
  day: string;
  kind: EntryKind;
  /** Curto, para a grade: "Sessão 8", "14:00 Reunião IC", "Prazo: Sensor". */
  label: string;
  /** Completo, para a lista: "Sessão 8 · Condutância". */
  title: string;
  /** `HH:MM` dos compromissos com hora. */
  time?: string;
  endTime?: string;
  allDay?: boolean;
  done: boolean;
  /** Dia em que o item era devido, quando ele está atrasado. */
  lateFrom?: string;
  /** Palavra discreta à direita: "1h30", nome do projeto. */
  meta?: string;
  ref: EntryRef;
}

export interface CalendarInput {
  today: string;
  schedule: StudyScheduleItem[];
  sessions: StudySession[];
  google: LiveEvent[];
  tasks: AdminTask[];
  projects: AdminWorkspaceProject[];
  /** Dias sem estudo no meio do plano. Padrão: SAPE_FREE_DAYS. */
  freeDays?: string[];
  /** Nome de exibição de um projeto (ex.: o título do portfólio vinculado). */
  projectName?: (project: AdminWorkspaceProject) => string;
}

export interface CalendarDay {
  day: string;
  entries: CalendarEntry[];
  free: boolean;
}

/**
 * A ordem de um dia, a mesma na lista e na grade: o que vale o dia inteiro
 * (compromisso sem hora, prazo), os compromissos com hora em ordem
 * cronológica, o estudo e as tarefas.
 */
function rank(entry: CalendarEntry): number {
  if (entry.kind === "compromisso") return entry.allDay ? 0 : 2;
  if (entry.time) return 2;
  return { prazo: 1, estudo: 3, tarefa: 4 }[entry.kind];
}

// ------------------------------------------------------------------ datas

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const parts = (day: string) => day.split("-").map(Number) as [number, number, number];

/** 0 = domingo. */
export function weekday(day: string): number {
  const [year, month, date] = parts(day);
  return new Date(Date.UTC(year, month - 1, date)).getUTCDay();
}

/** "Quarta, 23 de dezembro"; com o ano quando não é o de `today`. */
export function formatDayTitle(day: string, today?: string): string {
  const [year, month, date] = parts(day);
  const base = `${WEEKDAYS[weekday(day)]}, ${date} de ${MONTHS[month - 1]}`;
  return today && today.slice(0, 4) !== day.slice(0, 4) ? `${base} de ${year}` : base;
}

/** "ter 22". */
export function formatShortDay(day: string): string {
  return `${WEEKDAYS_SHORT[weekday(day)]} ${parts(day)[2]}`;
}

/** "20 dez"; com o ano quando não é o de `today` ("3 jan 2028"). */
export function formatDayMonth(day: string, today?: string): string {
  const [year, month, date] = parts(day);
  const base = `${date} ${MONTHS_SHORT[month - 1]}`;
  return today && today.slice(0, 4) !== day.slice(0, 4) ? `${base} ${year}` : base;
}

/** "21–27 dez", "28 dez – 3 jan". */
export function formatRange(from: string, to: string): string {
  const [, fromMonth, fromDate] = parts(from);
  const [, toMonth, toDate] = parts(to);
  if (fromMonth === toMonth) return `${fromDate}–${toDate} ${MONTHS_SHORT[toMonth - 1]}`;
  return `${fromDate} ${MONTHS_SHORT[fromMonth - 1]} – ${toDate} ${MONTHS_SHORT[toMonth - 1]}`;
}

/** "dezembro de 2026". */
export function formatMonth(year: number, month: number): string {
  return `${MONTHS[month - 1]} de ${year}`;
}

/** "1h30", "45 min", "2h". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h${String(rest).padStart(2, "0")}` : `${hours}h`;
}

/** A semana de segunda a domingo que contém `day`. */
export function weekRange(day: string): { from: string; to: string } {
  const from = shiftDay(day, -((weekday(day) + 6) % 7));
  return { from, to: shiftDay(from, 6) };
}

export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = shiftDay(day, 1)) days.push(day);
  return days;
}

/**
 * Semanas do mês, de segunda a domingo como a semana do Hoje. Dias de fora
 * do mês completam a primeira e a última semana. `month` vai de 1 a 12.
 */
export function monthWeeks(year: number, month: number): { day: string; inMonth: boolean }[][] {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  let cursor = weekRange(first).from;
  const weeks: { day: string; inMonth: boolean }[][] = [];
  do {
    weeks.push(
      daysBetween(cursor, shiftDay(cursor, 6)).map((day) => ({ day, inMonth: parts(day)[1] === month })),
    );
    cursor = shiftDay(cursor, 7);
  } while (parts(cursor)[1] === month);
  return weeks;
}

/** Quantas tarefas em andamento (sem data de hoje) a lista de hoje mostra. */
export const MAX_DOING = 3;

/** Quantas tarefas vencidas a lista de hoje mostra (as mais antigas). */
export const MAX_OVERDUE = 3;

/**
 * O dia escolhido depois de "Semana anterior/Próxima semana" ou
 * "Mês anterior/Próximo mês": hoje, se ele cair na faixa nova, senão o
 * primeiro dia dela.
 */
export function shiftRangeFrom(view: "semana" | "mes", selected: string, today: string, direction: 1 | -1): string {
  let from: string;
  let to: string;
  if (view === "semana") {
    from = shiftDay(weekRange(selected).from, 7 * direction);
    to = shiftDay(from, 6);
  } else {
    const [year, month] = parts(selected);
    const first = new Date(Date.UTC(year, month - 1 + direction, 1));
    from = first.toISOString().slice(0, 10);
    to = shiftDay(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1)).toISOString().slice(0, 10), -1);
  }
  return today >= from && today <= to ? today : from;
}

/** Primeiro e último dia da grade do mês (no máximo 42 dias). */
export function monthRange(year: number, month: number): { from: string; to: string } {
  const weeks = monthWeeks(year, month);
  return { from: weeks[0][0].day, to: weeks[weeks.length - 1][6].day };
}

// ---------------------------------------------------------------- entradas

function studyEntry(entry: ScheduleEntry, day: string, lateFrom?: string): CalendarEntry {
  const { item, sessions } = entry;
  const name = item.kind === "sessao" ? "Sessão" : "Leitura";
  return {
    key: `s:${item.id}`,
    day,
    kind: "estudo",
    label: `${name} ${item.number}`,
    title: `${name} ${item.number} · ${item.title}`,
    done: entry.status === "feito",
    lateFrom,
    meta: formatDuration(item.minutes),
    ref: { type: "schedule", item, sessions },
  };
}

function googleEntry(event: LiveEvent): CalendarEntry {
  return {
    key: `g:${event.id}`,
    day: event.day,
    kind: "compromisso",
    label: event.allDay || !event.start ? event.title : `${event.start} ${event.title}`,
    title: event.title,
    time: event.allDay ? undefined : event.start,
    endTime: event.allDay ? undefined : event.end,
    allDay: event.allDay || !event.start,
    done: false,
    ref: { type: "google", event },
  };
}

function taskEntry(task: AdminTask, day: string, meta: string | undefined, lateFrom?: string): CalendarEntry {
  return {
    key: `t:${task.id}`,
    day,
    kind: "tarefa",
    label: task.title,
    title: task.title,
    done: task.status === "done",
    lateFrom,
    meta,
    ref: { type: "task", task },
  };
}

/** A tarefa no horário reservado para ela: o título é o da tarefa, a hora é a do Google. */
function reservedEntry(task: AdminTask, event: LiveEvent, meta: string | undefined, today: string): CalendarEntry {
  const due = task.due_date;
  const late = task.status !== "done" && due && due < today && due <= event.day ? due : undefined;
  const { time, endTime } = googleEntry(event);
  return {
    ...taskEntry(task, event.day, meta, late),
    key: `g:${event.id}`,
    label: time ? `${time} ${task.title}` : task.title,
    time,
    endTime,
    ref: { type: "task", task, event },
  };
}

function projectEntry(project: AdminWorkspaceProject, name: string): CalendarEntry {
  return {
    key: `p:${project.id}`,
    day: project.due_date!,
    kind: "prazo",
    label: `Prazo: ${name}`,
    title: `Prazo: ${name}`,
    done: false,
    ref: { type: "project", project },
  };
}

function compareEntries(a: CalendarEntry, b: CalendarEntry): number {
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (a.kind === "estudo" && a.ref.type === "schedule" && b.ref.type === "schedule") {
    return compareScheduleItems({ ...a.ref.item, day: null }, { ...b.ref.item, day: null });
  }
  if (a.kind === "compromisso" || a.time) return (a.time ?? "").localeCompare(b.time ?? "");
  if (a.kind === "tarefa") {
    // Atrasadas primeiro (a mais antiga em cima), depois a ordem do quadro.
    if ((a.lateFrom ?? "") !== (b.lateFrom ?? "")) {
      if (!a.lateFrom) return 1;
      if (!b.lateFrom) return -1;
      return a.lateFrom.localeCompare(b.lateFrom);
    }
    if (a.ref.type === "task" && b.ref.type === "task") {
      // Feitas na ordem em que foram concluídas; pendentes, na do quadro.
      if (a.done && b.done) return a.ref.task.updated_at.localeCompare(b.ref.task.updated_at);
      return a.ref.task.position - b.ref.task.position;
    }
  }
  return a.title.localeCompare(b.title, "pt-BR");
}

/** Dia, em São Paulo, de um instante ISO (quando a tarefa foi concluída). */
export function instantDay(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : todayKey(date);
}

/**
 * Em que dia o calendário mostra uma tarefa: com data, sempre no dia da
 * data, feita ou não (estável: reordenar ou editar uma tarefa feita mexe no
 * `updated_at` e não pode mudá-la de dia). A feita sem data fica no dia em
 * que foi concluída (o `updated_at`). Pendente sem data: em nenhum dia.
 */
export function taskDay(task: AdminTask): string | null {
  if (task.due_date) return task.due_date;
  if (task.status === "done") return instantDay(task.updated_at) || null;
  return null;
}

/** Dia em que um item do estudo aparece: o do registro se feito, senão o planejado. */
function studyDay(entry: ScheduleEntry): string | null {
  if (entry.status === "feito") {
    return entry.sessions.map((session) => session.studied_on).sort()[0] ?? entry.item.day;
  }
  return entry.item.day;
}

function taskProjects(input: CalendarInput) {
  const byTask = new Map<string, string>();
  const name = input.projectName ?? ((project: AdminWorkspaceProject) => project.title);
  for (const project of input.projects) {
    for (const id of project.task_ids) if (!byTask.has(id)) byTask.set(id, name(project));
  }
  return byTask;
}

/**
 * A grade: para cada dia de `from` a `to`, o que acontece nele, já em
 * ordem (dia inteiro e prazos, compromissos por hora, estudo, tarefas). O que foi feito
 * fica no próprio grupo, marcado com `done`. Tarefas sem data só entram na
 * lista do dia, não na grade.
 */
export function buildCalendar(input: CalendarInput, from: string, to: string): CalendarDay[] {
  const free = new Set(input.freeDays ?? SAPE_FREE_DAYS);
  const days = new Map<string, CalendarEntry[]>(daysBetween(from, to).map((day) => [day, []]));
  const add = (entry: CalendarEntry) => days.get(entry.day)?.push(entry);

  const overview = scheduleOverview(input.schedule, input.sessions, input.today);
  for (const entry of overview.entries) {
    const day = studyDay(entry);
    if (day) add(studyEntry(entry, day, entry.status === "atrasado" ? entry.item.day ?? undefined : undefined));
  }
  const projectsByTask = taskProjects(input);
  const tasksById = new Map(input.tasks.map((task) => [task.id, task]));
  const reserved = new Set<string>();
  for (const event of input.google) {
    const task = event.taskId ? tasksById.get(event.taskId) : undefined;
    if (task) reserved.add(`${task.id}:${event.day}`);
    add(task ? reservedEntry(task, event, projectsByTask.get(task.id), input.today) : googleEntry(event));
  }
  for (const task of input.tasks) {
    const day = taskDay(task);
    if (day && reserved.has(`${task.id}:${day}`)) continue;
    if (!day || (task.status === "done" && !task.due_date)) continue;
    const late = task.status !== "done" && day < input.today ? day : undefined;
    add(taskEntry(task, day, projectsByTask.get(task.id), late));
  }
  const name = input.projectName ?? ((project: AdminWorkspaceProject) => project.title);
  for (const project of input.projects) {
    if (project.due_date && project.status !== "completed") add(projectEntry(project, name(project)));
  }

  return [...days].map(([day, entries]) => ({
    day,
    entries: entries.sort(compareEntries),
    // "Dia livre" é da Sapê: sem plano carregado, não aparece.
    free: input.schedule.length > 0 && free.has(day) && !entries.some((entry) => entry.kind === "estudo"),
  }));
}

/** Até `max` linhas: se não couber, `max - 1` itens e a linha "+N". */
export function clip<T>(entries: T[], max: number): { shown: T[]; more: number } {
  if (entries.length <= max) return { shown: entries, more: 0 };
  const shown = entries.slice(0, Math.max(0, max - 1));
  return { shown, more: entries.length - shown.length };
}

// ----------------------------------------------------------------- estudo

export interface StudyQueue {
  /** A sessão pendente mais antiga com dia até hoje. */
  session: ScheduleEntry | null;
  /** A leitura pendente mais antiga com dia até hoje. */
  reading: ScheduleEntry | null;
  /** Quantos itens com dia passado e sem registro, ao todo. */
  late: number;
  /** Atrasados além dos dois que a fila mostra (o "+N atrasadas"). */
  moreLate: number;
}

/** A fila de estudo do Hoje: o que fazer agora, sem empilhar o atraso. */
export function studyQueue(schedule: StudyScheduleItem[], sessions: StudySession[], today: string): StudyQueue {
  const overview = scheduleOverview(schedule, sessions, today);
  const pending = (kind: StudyScheduleItem["kind"]) =>
    overview.entries.find(
      (entry) => entry.item.kind === kind && (entry.status === "atrasado" || entry.status === "hoje"),
    ) ?? null;
  const session = pending("sessao");
  const reading = pending("leitura");
  const shownLate = [session, reading].filter((entry) => entry?.status === "atrasado").length;
  return { session, reading, late: overview.late.length, moreLate: overview.late.length - shownLate };
}

export interface StudyProgress {
  sessionsDone: number;
  sessionsTotal: number;
  readingsDone: number;
  readingsTotal: number;
  late: number;
  reserveDaysFree: number;
  /** Último dia com item marcado no plano. */
  lastDay: string | null;
}

/** Para "Sapê: 12 de 30 sessões" e a situação do Plano: conta sessões e leituras em separado. */
export function studyProgress(schedule: StudyScheduleItem[], sessions: StudySession[], today: string): StudyProgress {
  const overview = scheduleOverview(schedule, sessions, today);
  const count = (kind: StudyScheduleItem["kind"], done: boolean) =>
    overview.entries.filter((entry) => entry.item.kind === kind && (!done || entry.status === "feito")).length;
  const days = schedule.map((item) => item.day).filter((day): day is string => day !== null).sort();
  return {
    sessionsDone: count("sessao", true),
    sessionsTotal: count("sessao", false),
    readingsDone: count("leitura", true),
    readingsTotal: count("leitura", false),
    late: overview.late.length,
    reserveDaysFree: overview.reserveDaysFree,
    lastDay: days[days.length - 1] ?? null,
  };
}

// ------------------------------------------------------------- lista do dia

export interface DayAgenda {
  day: string;
  isToday: boolean;
  /** Pendentes, na ordem da tela. */
  items: CalendarEntry[];
  /** Feitos do dia, para o fim da lista. */
  done: CalendarEntry[];
  /** Dia livre da Sapê sem nada de estudo pendente. */
  free: boolean;
  /** Estudos atrasados além dos que a fila mostra. */
  moreLate: number;
  /** Tarefas em andamento além das 3 que a lista de hoje mostra. */
  moreDoing: number;
  /** No dia de hoje, todas as tarefas vencidas (para "Passar todas para hoje"). */
  overdue: AdminTask[];
  /** Vencidas além das 3 mais antigas que a lista mostra. */
  moreOverdue: number;
}

/**
 * A lista do Hoje para `day`. No dia de hoje, o estudo vem como fila (a
 * sessão e a leitura pendentes mais antigas), e entram também as tarefas
 * vencidas (as 3 mais antigas; o resto vira "+N vencidas") e as que estão
 * em andamento sem data. Prazos vencidos não entram: aparecem na lista de
 * projetos.
 */
export function dayAgenda(input: CalendarInput, day: string): DayAgenda {
  const { today } = input;
  const isToday = day === today;
  const overview = scheduleOverview(input.schedule, input.sessions, today);
  const items: CalendarEntry[] = [];
  const done: CalendarEntry[] = [];
  let moreLate = 0;

  for (const entry of overview.entries) {
    if (entry.status === "feito") {
      if (studyDay(entry) === day) done.push(studyEntry(entry, day));
    } else if (!isToday && entry.item.day === day) {
      items.push(studyEntry(entry, day, day < today ? day : undefined));
    }
  }
  if (isToday) {
    const queue = studyQueue(input.schedule, input.sessions, today);
    for (const entry of [queue.session, queue.reading]) {
      if (entry) items.push(studyEntry(entry, day, entry.status === "atrasado" ? entry.item.day ?? undefined : undefined));
    }
    moreLate = queue.moreLate;
  }

  const projectsByTask = taskProjects(input);
  const tasksById = new Map(input.tasks.map((task) => [task.id, task]));
  // Tarefas com horário neste dia: a linha é a do horário, e a tarefa não se repete.
  const reserved = new Set<string>();
  for (const event of input.google) {
    if (event.day !== day) continue;
    const task = event.taskId ? tasksById.get(event.taskId) : undefined;
    if (!task) items.push(googleEntry(event));
    else if (task.status !== "done" || !reserved.has(task.id)) {
      (task.status === "done" ? done : items).push(reservedEntry(task, event, projectsByTask.get(task.id), input.today));
      reserved.add(task.id);
    }
  }

  let doing = 0;
  let moreDoing = 0;
  const overdue: AdminTask[] = [];
  for (const task of input.tasks) {
    if (reserved.has(task.id)) continue;
    const meta = projectsByTask.get(task.id);
    if (task.status === "done") {
      if (taskDay(task) === day) done.push(taskEntry(task, day, meta));
      continue;
    }
    if (task.due_date === day) items.push(taskEntry(task, day, meta, day < today ? day : undefined));
    else if (isToday && task.due_date && task.due_date < today) overdue.push(task);
    else if (isToday && task.status === "doing" && (!task.due_date || task.due_date > today)) {
      // Em andamento sem data de hoje: até 3, o resto vira "+N em andamento".
      if (doing < MAX_DOING) {
        doing += 1;
        items.push(taskEntry(task, day, meta));
      } else moreDoing += 1;
    }
  }

  // Vencidas: só as 3 mais antigas na lista, para o que é de hoje não sumir embaixo.
  overdue.sort((a, b) => a.due_date!.localeCompare(b.due_date!) || a.position - b.position);
  for (const task of overdue.slice(0, MAX_OVERDUE)) {
    items.push(taskEntry(task, day, projectsByTask.get(task.id), task.due_date!));
  }
  const moreOverdue = Math.max(0, overdue.length - MAX_OVERDUE);

  const name = input.projectName ?? ((project: AdminWorkspaceProject) => project.title);
  for (const project of input.projects) {
    if (project.due_date === day && project.status !== "completed") items.push(projectEntry(project, name(project)));
  }

  const isStudy = (entry: CalendarEntry) => entry.kind === "estudo";
  const free =
    input.schedule.length > 0 &&
    new Set(input.freeDays ?? SAPE_FREE_DAYS).has(day) &&
    !items.some(isStudy) &&
    !done.some(isStudy);
  return {
    day,
    isToday,
    items: items.sort(compareEntries),
    done: done.sort(compareEntries),
    free,
    moreLate,
    moreDoing,
    overdue,
    moreOverdue,
  };
}

/** Tarefas a fazer sem data, para o "Sem data (N)" embaixo da grade. */
export function undatedTasks(tasks: AdminTask[]): AdminTask[] {
  return tasks
    .filter((task) => task.status === "todo" && !task.due_date)
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
}
