import { describe, expect, it } from "vitest";
import type { AdminTask } from "../adminToolsService";
import type { LiveEvent } from "../googleAgendaService";
import type { AdminWorkspaceProject } from "../workspaceProjectsService";
import { partesDoDia } from "../painelTempo";
import { todayKey } from "../dailyUpdates";
import { SAPE_SCHEDULE, type StudyScheduleItem, type StudySession } from "../studyPlan";
import {
  buildCalendar,
  clip,
  dayAgenda,
  formatDayTitle,
  formatDuration,
  formatRange,
  formatShortDay,
  monthRange,
  monthWeeks,
  shiftRangeFrom,
  studyProgress,
  studyQueue,
  undatedTasks,
  weekRange,
  type CalendarInput,
} from "../painelCalendar";

const schedule: StudyScheduleItem[] = SAPE_SCHEDULE.map((seed, index) => ({ ...seed, id: index + 1, plan: "sape" }));
const item = (kind: "sessao" | "leitura", number: number) =>
  schedule.find((entry) => entry.kind === kind && entry.number === number)!;
let sessionId = 0;
const logged = (scheduled: StudyScheduleItem, studiedOn = scheduled.day!): StudySession => ({
  id: ++sessionId, topic_id: scheduled.topic_position, schedule_id: scheduled.id,
  studied_on: studiedOn, minutes: scheduled.minutes, notes: null, created_at: "",
});

const task = (id: string, patch: Partial<AdminTask> = {}): AdminTask => ({
  id, title: `Tarefa ${id}`, notes: null, status: "todo", position: 0, due_date: null,
  created_at: "2026-12-01T12:00:00.000Z", updated_at: "2026-12-01T12:00:00.000Z", ...patch,
});
const project = (id: string, patch: Partial<AdminWorkspaceProject> = {}): AdminWorkspaceProject => ({
  id, title: `Projeto ${id}`, goal: "", due_date: null, status: "active", task_ids: [], note_ids: [],
  link_ids: [], next_task_id: null, created_at: "", updated_at: "", ...patch,
});
const event = (id: string, day: string, title: string, start?: string, end?: string): LiveEvent => ({
  id, day, title, allDay: !start, start, end,
});

const input = (patch: Partial<CalendarInput> = {}): CalendarInput => ({
  today: "2026-12-26", schedule, sessions: [], google: [], tasks: [], projects: [], ...patch,
});
const titles = (entries: { title: string }[]) => entries.map((entry) => entry.title);

describe("datas", () => {
  it("escreve o dia como na tela", () => {
    expect(formatDayTitle("2026-12-23")).toBe("Quarta, 23 de dezembro");
    expect(formatDayTitle("2027-01-01", "2026-12-23")).toBe("Sexta, 1 de janeiro de 2027");
    expect(formatShortDay("2026-12-22")).toBe("ter 22");
    expect(formatRange("2026-12-21", "2026-12-27")).toBe("21–27 dez");
    expect(formatRange("2026-12-28", "2027-01-03")).toBe("28 dez – 3 jan");
    expect(formatDuration(90)).toBe("1h30");
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(120)).toBe("2h");
  });

  it("monta semanas de segunda a domingo, inclusive na virada do ano", () => {
    expect(weekRange("2026-12-23")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(weekRange("2026-12-27")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(weekRange("2027-01-01")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    const weeks = monthWeeks(2026, 12);
    expect(weeks[0][0]).toEqual({ day: "2026-11-30", inMonth: false });
    expect(weeks[weeks.length - 1][6]).toEqual({ day: "2027-01-03", inMonth: false });
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(monthRange(2027, 2)).toEqual({ from: "2027-02-01", to: "2027-02-28" });
  });

  it("começa o mês que cai num domingo na segunda anterior", () => {
    const weeks = monthWeeks(2026, 11);
    expect(weeks[0][0]).toEqual({ day: "2026-10-26", inMonth: false });
    expect(weeks[0][6]).toEqual({ day: "2026-11-01", inMonth: true });
  });

  it("usa o dia de São Paulo, não o da máquina", () => {
    expect(todayKey(new Date("2026-12-26T02:30:00Z"))).toBe("2026-12-25");
  });
});

describe("studyQueue", () => {
  it("mostra a sessão e a leitura pendentes mais antigas até hoje", () => {
    const queue = studyQueue(schedule, [logged(item("sessao", 1))], "2026-12-26");
    expect(queue.session?.item.number).toBe(2);
    expect(queue.session?.status).toBe("atrasado");
    expect(queue.reading?.item.number).toBe(1);
    expect(queue.reading?.status).toBe("hoje");
    expect(queue).toMatchObject({ late: 1, moreLate: 0 });
  });

  it("conta como +N só os atrasados que a fila não mostra", () => {
    const queue = studyQueue(schedule, [logged(item("sessao", 1))], "2026-12-28");
    expect(queue.session?.item.number).toBe(2);
    expect(queue.reading?.item.number).toBe(1);
    expect(queue).toMatchObject({ late: 4, moreLate: 2 });
  });

  it("não puxa itens do futuro quando está em dia", () => {
    const sessions = [logged(item("sessao", 1)), logged(item("sessao", 2))];
    const queue = studyQueue(schedule, sessions, "2026-12-25");
    expect(queue).toEqual({ session: null, reading: null, late: 0, moreLate: 0 });
  });

  it("separa sessões de leituras no progresso", () => {
    const progress = studyProgress(schedule, [logged(item("sessao", 1)), logged(item("leitura", 1))], "2026-12-26");
    expect(progress).toMatchObject({
      sessionsDone: 1, sessionsTotal: 30, readingsDone: 1, readingsTotal: 11, late: 1, lastDay: "2027-01-23",
    });
    expect(progress.reserveDaysFree).toBeGreaterThan(0);
  });
});

describe("dayAgenda", () => {
  const tasks = [
    task("hoje", { title: "Slides da banca", due_date: "2026-12-26", position: 2 }),
    task("vencida", { title: "Revisar artigo", due_date: "2026-12-21", position: 1 }),
    task("fazendo", { title: "Montar o probe", status: "doing" }),
    task("futura-fazendo", { title: "Escrever o capítulo", status: "doing", due_date: "2026-12-30" }),
    task("solta", { title: "Ideia sem data" }),
    task("feita", { title: "Mandar e-mail", status: "done", updated_at: "2026-12-26T13:00:00.000Z" }),
    task("feita-tarde", { title: "Feita às 23h", status: "done", updated_at: "2026-12-27T02:00:00.000Z" }),
  ];
  const projects = [
    project("sensor", { title: "Sensor de café", due_date: "2026-12-26" }),
    project("tcc", { title: "TCC", task_ids: ["hoje", "sumiu"] }),
    project("velho", { title: "Vencido", due_date: "2026-12-20" }),
    project("pronto", { title: "Pronto", due_date: "2026-12-26", status: "completed" }),
  ];
  const google = [
    event("g2", "2026-12-26", "Reunião IC", "14:00", "15:00"),
    event("g1", "2026-12-26", "Aniversário"),
    event("g3", "2026-12-26", "Academia", "07:30"),
    event("g4", "2026-12-27", "Outro dia", "10:00"),
  ];

  it("põe hoje na ordem dia inteiro e prazos, compromissos por hora, estudo e tarefas, com feitos no fim", () => {
    const agenda = dayAgenda(input({ tasks, projects, google, sessions: [logged(item("sessao", 1))] }), "2026-12-26");
    expect(titles(agenda.items)).toEqual([
      "Aniversário",
      "Prazo: Sensor de café",
      "Academia",
      "Reunião IC",
      "Sessão 2 · Por que o ARPES vê só a superfície",
      "Leitura 1 · " + item("leitura", 1).title,
      "Revisar artigo",
      "Montar o probe",
      "Escrever o capítulo",
      "Slides da banca",
    ]);
    expect(agenda.items[4]).toMatchObject({ lateFrom: "2026-12-24", meta: "1h30", label: "Sessão 2" });
    expect(agenda.items[3]).toMatchObject({ time: "14:00", endTime: "15:00", label: "14:00 Reunião IC" });
    expect(agenda.items[3].meta).toBeUndefined();
    expect(agenda.items.find((entry) => entry.title === "Revisar artigo")?.lateFrom).toBe("2026-12-21");
    expect(agenda.items.find((entry) => entry.title === "Slides da banca")?.meta).toBe("TCC");
    expect(titles(agenda.done)).toEqual(["Mandar e-mail", "Feita às 23h"]);
    expect(agenda).toMatchObject({ isToday: true, free: false, moreLate: 0, moreOverdue: 0 });
    expect(agenda.overdue.map((one) => one.id)).toEqual(["vencida"]);
  });

  it("mostra só as 3 vencidas mais antigas e conta o resto", () => {
    const late = ["2026-12-24", "2026-12-14", "2026-12-21", "2026-12-18", "2026-12-25"].map((due, index) =>
      task(`v${index}`, { title: `Vencida ${due.slice(8)}`, due_date: due }),
    );
    const agenda = dayAgenda(input({ tasks: [...late, task("hoje", { title: "De hoje", due_date: "2026-12-26" })] }), "2026-12-26");
    expect(titles(agenda.items.filter((entry) => entry.kind === "tarefa"))).toEqual([
      "Vencida 14", "Vencida 18", "Vencida 21", "De hoje",
    ]);
    expect(agenda.moreOverdue).toBe(2);
    expect(agenda.overdue).toHaveLength(5);
    // Em outro dia não há vencidas.
    expect(dayAgenda(input({ tasks: late }), "2026-12-27")).toMatchObject({ overdue: [], moreOverdue: 0 });
  });

  it("num dia futuro mostra o que está marcado para ele, sem fila nem vencidas", () => {
    const agenda = dayAgenda(input({ tasks, projects, google }), "2026-12-27");
    expect(titles(agenda.items)).toEqual(["Outro dia", "Sessão 4 · " + item("sessao", 4).title]);
    expect(agenda.done).toEqual([]);
    expect(agenda.isToday).toBe(false);
  });

  it("num dia passado mostra o planejado como atrasado e o feito por último", () => {
    const sessions = [logged(item("sessao", 1))];
    expect(dayAgenda(input({ sessions }), "2026-12-23")).toMatchObject({ items: [], free: false });
    expect(titles(dayAgenda(input({ sessions }), "2026-12-23").done)).toEqual(["Sessão 1 · " + item("sessao", 1).title]);
    expect(dayAgenda(input({ sessions }), "2026-12-24").items[0].lateFrom).toBe("2026-12-24");
  });

  it("marca dia livre quando não há estudo pendente", () => {
    const sessions = [logged(item("sessao", 1)), logged(item("sessao", 2))];
    expect(dayAgenda(input({ today: "2026-12-25", sessions }), "2026-12-25").free).toBe(true);
    expect(dayAgenda(input({ today: "2026-12-25", sessions: sessions.slice(0, 1) }), "2026-12-25").free).toBe(false);
    expect(dayAgenda(input(), "2026-12-25").free).toBe(true);
  });

  it("registra um atrasado feito no dia planejado e um feito hoje no dia de hoje", () => {
    const late = item("sessao", 2);
    const sessions = [logged(item("sessao", 1)), logged(late, "2026-12-26")];
    const agenda = dayAgenda(input({ sessions }), "2026-12-26");
    expect(agenda.done.map((entry) => entry.label)).toEqual(["Sessão 2"]);
    expect(agenda.items[0].label).toBe("Sessão 3");
  });

  it("deixa a tarefa feita com data no dia da data, mesmo se o updated_at mudar", () => {
    const moved = task("feita-datada", {
      title: "Entregar relatório", status: "done", due_date: "2026-12-22", updated_at: "2026-12-26T13:00:00.000Z",
    });
    expect(titles(dayAgenda(input({ tasks: [moved] }), "2026-12-26").done)).toEqual([]);
    expect(titles(dayAgenda(input({ tasks: [moved] }), "2026-12-22").done)).toEqual(["Entregar relatório"]);
    const week = buildCalendar(input({ tasks: [moved] }), "2026-12-21", "2026-12-27");
    const days = week.filter((day) => day.entries.some((entry) => entry.kind === "tarefa")).map((day) => day.day);
    expect(days).toEqual(["2026-12-22"]);
  });

  it("não repete a tarefa fazendo com data de hoje", () => {
    const doing = task("f", { title: "Montar", status: "doing", due_date: "2026-12-26" });
    expect(titles(dayAgenda(input({ tasks: [doing] }), "2026-12-26").items)).toEqual(
      expect.arrayContaining(["Montar"]),
    );
    expect(dayAgenda(input({ tasks: [doing] }), "2026-12-26").items.filter((entry) => entry.title === "Montar")).toHaveLength(1);
  });

  it("não chama de dia livre um dia em que se estudou", () => {
    const sessions = [logged(item("sessao", 1)), logged(item("sessao", 2)), logged(item("sessao", 3), "2026-12-25")];
    const agenda = dayAgenda(input({ today: "2026-12-26", sessions }), "2026-12-25");
    expect(agenda.done.map((entry) => entry.label)).toEqual(["Sessão 3"]);
    expect(agenda.free).toBe(false);
  });

  it("ignora tarefas antigas sem a chave due_date", () => {
    const old = { id: "x", title: "Antiga", notes: null, status: "todo", position: 0, created_at: "", updated_at: "" } as unknown as AdminTask;
    expect(() => dayAgenda(input({ tasks: [old] }), "2026-12-26")).not.toThrow();
    expect(undatedTasks([old, ...tasks]).map((entry) => entry.id)).toEqual(["x", "solta"]);
  });
});

describe("buildCalendar", () => {
  it("distribui a semana com feitos, atrasados, dia livre e prazos", () => {
    const sessions = [logged(item("sessao", 1))];
    const days = buildCalendar(input({
      sessions,
      google: [event("g:2026-12-26", "2026-12-26", "Viagem"), event("g:2026-12-27", "2026-12-27", "Viagem")],
      tasks: [task("a", { title: "Slides", due_date: "2026-12-26" }), task("b", { title: "Sem data" })],
      projects: [project("p", { title: "Sensor", due_date: "2026-12-26" })],
    }), "2026-12-21", "2026-12-27");
    expect(days.map((day) => day.day)).toEqual([
      "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27",
    ]);
    const byDay = Object.fromEntries(days.map((day) => [day.day, day]));
    expect(byDay["2026-12-23"].entries).toMatchObject([{ label: "Sessão 1", done: true }]);
    expect(byDay["2026-12-24"].entries).toMatchObject([{ label: "Sessão 2", done: false, lateFrom: "2026-12-24" }]);
    expect(byDay["2026-12-25"]).toMatchObject({ entries: [], free: true });
    expect(byDay["2026-12-26"].entries.map((entry) => entry.label)).toEqual([
      "Viagem", "Prazo: Sensor", "Sessão 3", "Leitura 1", "Slides",
    ]);
    expect(byDay["2026-12-27"].entries.map((entry) => entry.label)).toEqual(["Viagem", "Sessão 4"]);
    expect(days.flatMap((day) => day.entries).some((entry) => entry.title === "Sem data")).toBe(false);
  });

  it("deixa a reserva e os projetos concluídos de fora e atravessa o ano", () => {
    const days = buildCalendar(input({
      today: "2026-12-28",
      projects: [project("feito", { due_date: "2026-12-29", status: "completed" })],
    }), "2026-12-28", "2027-01-03");
    expect(days).toHaveLength(7);
    expect(days.find((day) => day.day === "2027-01-01")?.free).toBe(true);
    expect(days.flatMap((day) => day.entries).every((entry) => entry.kind === "estudo")).toBe(true);
    const reserve = schedule.filter((entry) => entry.day === null).map((entry) => `s:${entry.id}`);
    const all = buildCalendar(input(), "2026-12-01", "2027-02-28").flatMap((day) => day.entries.map((entry) => entry.key));
    expect(reserve.length).toBeGreaterThan(0);
    expect(all.some((key) => reserve.includes(key))).toBe(false);
  });

  it("usa o nome de exibição do projeto quando dado", () => {
    const days = buildCalendar(input({
      projects: [project("p", { title: "interno", due_date: "2026-12-26" })],
      projectName: () => "Nome no site",
    }), "2026-12-26", "2026-12-26");
    expect(days[0].entries.find((entry) => entry.kind === "prazo")?.label).toBe("Prazo: Nome no site");
  });
});

describe("clip", () => {
  it("corta em max linhas contando a do +N", () => {
    expect(clip([1, 2, 3, 4], 4)).toEqual({ shown: [1, 2, 3, 4], more: 0 });
    expect(clip([1, 2, 3, 4, 5, 6], 4)).toEqual({ shown: [1, 2, 3], more: 3 });
    expect(clip([1, 2, 3, 4], 3)).toEqual({ shown: [1, 2], more: 2 });
  });
});

describe("sem plano e com muitas em andamento", () => {
  it("não fala em dia livre sem o plano da Sapê", () => {
    const days = buildCalendar(input({ schedule: [] }), "2026-12-25", "2026-12-25");
    expect(days[0].free).toBe(false);
    expect(dayAgenda(input({ schedule: [] }), "2026-12-25").free).toBe(false);
    expect(dayAgenda(input(), "2026-12-25").free).toBe(true);
  });

  it("mostra até 3 em andamento e conta o resto", () => {
    const tasks = ["a", "b", "c", "d", "e"].map((id) => task(id, { status: "doing" }));
    const agenda = dayAgenda(input({ schedule: [], tasks }), "2026-12-26");
    expect(agenda.items.filter((entry) => entry.kind === "tarefa")).toHaveLength(3);
    expect(agenda.moreDoing).toBe(2);
  });
});

describe("semana e mês ao lado", () => {
  it("vai para hoje se ele estiver na faixa, senão para o primeiro dia", () => {
    expect(shiftRangeFrom("semana", "2026-12-23", "2026-12-23", 1)).toBe("2026-12-28");
    expect(shiftRangeFrom("semana", "2026-12-30", "2026-12-23", -1)).toBe("2026-12-23");
    expect(shiftRangeFrom("mes", "2026-12-23", "2026-12-23", 1)).toBe("2027-01-01");
    expect(shiftRangeFrom("mes", "2027-01-10", "2026-12-23", -1)).toBe("2026-12-23");
    expect(shiftRangeFrom("mes", "2027-01-10", "2027-03-02", -1)).toBe("2026-12-01");
    expect(shiftRangeFrom("mes", "2026-12-10", "2027-03-02", 1)).toBe("2027-01-01");
  });
});

describe("tarefa com horário reservado", () => {
  const day = "2026-12-26";
  const slot = (id: string, on: string, start: string, taskId: string): LiveEvent => ({ ...event(id, on, "Título antigo", start, "15:00"), taskId });
  const base = { schedule: [], today: day };

  it("vira uma linha só no dia, com o nome da tarefa e a hora do Google", () => {
    const data = input({
      ...base,
      tasks: [task("hoje", { due_date: day }), task("vencida", { due_date: "2026-12-20" }), task("fazendo", { status: "doing" })],
      google: [slot("a", day, "14:00", "hoje"), slot("b", day, "10:00", "vencida"), slot("c", day, "12:00", "fazendo"), event("d", day, "Reunião", "11:00")],
    });
    const agenda = dayAgenda(data, day);
    expect(agenda.items.map((entry) => [entry.time, entry.title, entry.kind])).toEqual([
      ["10:00", "Tarefa vencida", "tarefa"], ["11:00", "Reunião", "compromisso"], ["12:00", "Tarefa fazendo", "tarefa"], ["14:00", "Tarefa hoje", "tarefa"],
    ]);
    expect(agenda.overdue).toEqual([]);
    expect(agenda.items.map((entry) => entry.lateFrom)).toEqual(["2026-12-20", undefined, undefined, undefined]);
    const parts = partesDoDia(agenda.items);
    expect([parts.atrasadas.length, parts.comHora.length]).toEqual([0, 4]);
    const [grid] = buildCalendar(data, day, day);
    expect(titles(grid.entries)).toEqual(["Tarefa vencida", "Reunião", "Tarefa fazendo", "Tarefa hoje"]);
  });

  it("noutro dia, a data da tarefa continua no dia dela", () => {
    const data = input({ ...base, tasks: [task("t", { due_date: "2026-12-28" })], google: [slot("a", "2026-12-27", "14:00", "t")] });
    expect(dayAgenda(data, "2026-12-27").items.map((entry) => entry.time)).toEqual(["14:00"]);
    expect(dayAgenda(data, "2026-12-28").items.map((entry) => entry.time)).toEqual([undefined]);
  });

  it("feita, aparece uma vez entre as feitas; excluída, sobra o compromisso", () => {
    const google = [slot("a", day, "14:00", "t"), slot("b", day, "16:00", "t")];
    const done = dayAgenda(input({ ...base, tasks: [task("t", { due_date: day, status: "done" })], google }), day);
    expect([done.items.length, done.done.length]).toEqual([0, 1]);
    expect(titles(dayAgenda(input({ ...base, google }), day).items)).toEqual(["Título antigo", "Título antigo"]);
  });
});
