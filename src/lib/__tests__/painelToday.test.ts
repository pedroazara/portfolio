import { describe, expect, it } from "vitest";
import type { AdminTask } from "../adminToolsService";
import type { DailyUpdate } from "../dailyUpdates";
import { SAPE_DEFAULT_START, SAPE_SCHEDULE, scheduleOverview, type StudyScheduleItem, type StudySession } from "../studyPlan";
import { studyProgress } from "../painelCalendar";
import {
  dateMenuOptions,
  dayPhrase,
  nearDay,
  nextDaysFrom,
  wasDay,
  lateLabel,
  mergeTasks,
  nextTodoPosition,
  openWeekKey,
  openWeekKeys,
  weekLateCount,
  planNotices,
  planStatusParts,
  unmarkNeedsConfirm,
  planWeeks,
  sapeLine,
  studiedOnFor,
  studyDoneMessage,
  todayTips,
} from "../painelToday";

const schedule: StudyScheduleItem[] = SAPE_SCHEDULE.map((seed, index) => ({ ...seed, id: index + 1, plan: "sape" }));
const item = (kind: "sessao" | "leitura", number: number) =>
  schedule.find((entry) => entry.kind === kind && entry.number === number)!;
const logged = (scheduled: StudyScheduleItem, studiedOn = scheduled.day!, id = scheduled.id): StudySession => ({
  id, topic_id: scheduled.topic_position, schedule_id: scheduled.id,
  studied_on: studiedOn, minutes: scheduled.minutes, notes: null, created_at: "",
});
const task = (id: string, patch: Partial<AdminTask> = {}): AdminTask => ({
  id, title: `Tarefa ${id}`, notes: null, status: "todo", position: 0, due_date: null,
  created_at: "2026-12-01T12:00:00.000Z", updated_at: "2026-12-01T12:00:00.000Z", ...patch,
});
const update = (id: string, kind: string, day: string, patch: Partial<DailyUpdate> = {}): DailyUpdate => ({
  id, kind, day, title: `Título ${id}`, content: "", source: null, read_at: null,
  created_at: `${day}T09:00:00.000Z`, updated_at: `${day}T09:00:00.000Z`, ...patch,
});

describe("menu Data", () => {
  it("oferece hoje, amanhã e os 7 dias da semana visível", () => {
    expect(dateMenuOptions("2026-12-23", "2026-12-28").map((option) => option.label)).toEqual([
      "Hoje", "Amanhã", "seg 28", "ter 29", "qua 30", "qui 31", "sex 1", "sáb 2", "dom 3",
    ]);
    expect(dateMenuOptions("2026-12-31", "2026-12-28").slice(0, 2)).toEqual([
      { label: "Hoje", day: "2026-12-31" },
      { label: "Amanhã", day: "2027-01-01" },
    ]);
  });

  it("não repete hoje e amanhã nem oferece dias passados", () => {
    // Quarta, 23/12, olhando a semana atual: sexta a domingo e mais 4 dias.
    expect(dateMenuOptions("2026-12-23", "2026-12-21").map((option) => option.label)).toEqual([
      "Hoje", "Amanhã", "sex 25", "sáb 26", "dom 27", "seg 28", "ter 29", "qua 30", "qui 31",
    ]);
    // Domingo, 27/12: a semana da grade já passou; vêm os 7 dias depois de amanhã.
    expect(dateMenuOptions("2026-12-27", "2026-12-21").map((option) => option.label)).toEqual([
      "Hoje", "Amanhã", "ter 29", "qua 30", "qui 31", "sex 1", "sáb 2", "dom 3", "seg 4",
    ]);
    // Sábado, 26/12, olhando a semana seguinte: amanhã (dom 27) não repete, a semana entra inteira.
    expect(dateMenuOptions("2026-12-26", "2026-12-28").map((option) => option.day)).toEqual([
      "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31",
      "2027-01-01", "2027-01-02", "2027-01-03",
    ]);
    // Fora do Hoje: os 7 dias depois de amanhã.
    expect(nextDaysFrom("2026-12-27")).toBe("2026-12-29");
    expect(dateMenuOptions("2026-12-27", nextDaysFrom("2026-12-27")).map((option) => option.label)).toEqual([
      "Hoje", "Amanhã", "ter 29", "qua 30", "qui 31", "sex 1", "sáb 2", "dom 3", "seg 4",
    ]);
  });

  it("escreve o dia do campo de tarefa", () => {
    expect(dayPhrase("2026-12-23", "2026-12-23")).toBe("hoje");
    expect(dayPhrase("2026-12-25", "2026-12-23")).toBe("sex 25");
    // Longe (mais de 8 dias), com o mês.
    expect(dayPhrase("2027-01-15", "2026-12-23")).toBe("15 jan 2027");
    expect(dayPhrase("2026-12-31", "2026-12-23")).toBe("31 dez");
    expect(dayPhrase("2026-12-29", "2026-12-23")).toBe("ter 29");
    expect(nearDay("2026-11-05", "2026-12-23")).toBe("5 nov");
    expect(wasDay("2026-12-21", "2026-12-23")).toBe("atrasada · seg 21");
    expect(wasDay("2026-11-05", "2026-12-23")).toBe("atrasada · 5 nov");
  });
});

describe("estudo marcado como feito", () => {
  it("grava o dia planejado quando já passou e hoje nos outros casos", () => {
    expect(studiedOnFor({ day: "2026-12-22" }, "2026-12-23")).toBe("2026-12-22");
    expect(studiedOnFor({ day: "2026-12-23" }, "2026-12-23")).toBe("2026-12-23");
    expect(studiedOnFor({ day: "2026-12-26" }, "2026-12-23")).toBe("2026-12-23");
    expect(studiedOnFor({ day: null }, "2026-12-23")).toBe("2026-12-23");
  });

  it("avisa em que dia ficou", () => {
    expect(studyDoneMessage(item("sessao", 7), "2026-12-22", "2026-12-23")).toBe("Sessão 7 feita em ter 22");
    expect(studyDoneMessage(item("sessao", 8), "2026-12-23", "2026-12-23")).toBe("Sessão 8 feita");
    expect(studyDoneMessage(item("leitura", 3), "2027-01-02", "2027-01-04")).toBe("Leitura 3 feita em sáb 2");
  });

  it("descreve o atraso", () => {
    expect(lateLabel("2026-12-22", "2026-12-23")).toBe("atrasada · ter 22");
    expect(lateLabel("2026-12-21", "2026-12-23")).toBe("atrasada · seg 21");
    expect(lateLabel("2026-12-22", "2026-12-22")).toBe("atrasada");
  });
});

describe("desmarcar um estudo", () => {
  const sessao = { minutes: 90 };
  it("apaga direto o que o painel grava e pergunta antes do que veio de outro lugar", () => {
    expect(unmarkNeedsConfirm(sessao, [{ notes: null, minutes: 90 }])).toBe(false);
    expect(unmarkNeedsConfirm(sessao, [{ notes: "  ", minutes: 90 }])).toBe(false);
    // Com nota, com outra duração ou com mais de um registro (o MCP grava assim).
    expect(unmarkNeedsConfirm(sessao, [{ notes: "Revisei a fórmula de Fermi", minutes: 90 }])).toBe(true);
    expect(unmarkNeedsConfirm(sessao, [{ notes: null, minutes: 45 }])).toBe(true);
    expect(unmarkNeedsConfirm(sessao, [{ notes: null, minutes: 90 }, { notes: null, minutes: 90 }])).toBe(true);
  });
});

describe("situação do plano", () => {
  it("diz em dia, quanto falta para o estágio e as sessões", () => {
    const progress = studyProgress(schedule, [], "2026-12-23");
    expect(sapeLine(progress)).toBe("Sapê: 0 de 30 sessões");
    expect(planStatusParts(progress, "2026-12-23", SAPE_DEFAULT_START)).toEqual([
      "Em dia", "0/30 sessões · 0/11 leituras", "faltam 40 dias para o estágio",
    ]);
  });

  it("conta as atrasadas e o singular", () => {
    const sessions = [logged(item("sessao", 1)), logged(item("leitura", 1))];
    const progress = studyProgress(schedule, sessions, "2026-12-28");
    expect(planStatusParts(progress, "2027-01-31", SAPE_DEFAULT_START)[2]).toBe("falta 1 dia para o estágio");
    expect(planStatusParts(progress, "2026-12-28", SAPE_DEFAULT_START).slice(0, 2)).toEqual([
      "3 atrasadas · 8 dias de folga", "1/30 sessões · 1/11 leituras",
    ]);
    expect(planStatusParts(progress, SAPE_DEFAULT_START, SAPE_DEFAULT_START)[2]).toBe("o estágio começa hoje");
    expect(planStatusParts(progress, "2027-02-02", SAPE_DEFAULT_START)).toHaveLength(2);
    expect(sapeLine(progress)).toBe("Sapê: 1 de 30 sessões · 3 atrasadas");
    expect(sapeLine({ ...progress, late: 1 })).toBe("Sapê: 1 de 30 sessões · 1 atrasada");
    expect(planStatusParts({ ...progress, reserveDaysFree: 1 }, "2026-12-28", SAPE_DEFAULT_START)[0]).toBe(
      "3 atrasadas · 1 dia de folga",
    );
  });

  it("agrupa por semana de segunda a domingo, com a folga no fim", () => {
    const overview = scheduleOverview(schedule, [logged(item("sessao", 1))], "2026-12-23");
    const weeks = planWeeks(overview.entries);
    expect(weeks.map((week) => week.label)).toEqual([
      "21–27 dez", "28 dez – 3 jan", "4–10 jan", "11–17 jan", "18–24 jan", "Folga",
    ]);
    expect(weeks[0].entries.map((entry) => `${entry.item.kind}${entry.item.number}`)).toEqual([
      "sessao1", "sessao2", "sessao3", "leitura1", "sessao4",
    ]);
    expect(weeks[0].done).toBe(1);
    expect(weeks.at(-1)!.entries.every((entry) => entry.item.day === null)).toBe(true);
  });

  it("abre a semana de hoje, a primeira antes do plano e a pendente depois dele", () => {
    const weeks = planWeeks(scheduleOverview(schedule, [], "2026-12-23").entries);
    expect(openWeekKey(weeks, "2026-12-30")).toBe("2026-12-28");
    expect(openWeekKey(weeks, "2026-12-01")).toBe("2026-12-21");
    expect(openWeekKey(weeks, "2027-03-01")).toBe("2026-12-21");
    expect(openWeekKey([], "2026-12-23")).toBeNull();
  });

  it("abre também as semanas com atrasadas", () => {
    const weeks = planWeeks(scheduleOverview(schedule, [], "2027-01-05").entries);
    expect(weekLateCount(weeks[0])).toBe(5);
    expect(weekLateCount(weeks[1])).toBeGreaterThan(0);
    const keys = openWeekKeys(weeks, "2027-01-05");
    expect(keys.has("2027-01-04")).toBe(true);
    expect(keys.has("2026-12-21")).toBe(true);
    expect(keys.has("2026-12-28")).toBe(true);
    expect(keys.has("2027-01-11")).toBe(false);
    const early = planWeeks(scheduleOverview(schedule, [], "2026-12-21").entries);
    expect([...openWeekKeys(early, "2026-12-21")]).toEqual(["2026-12-21"]);
  });
});

describe("dica do dia", () => {
  it("mostra a mais nova de hoje de cada série, sem a agenda nem o aviso do plano", () => {
    const updates = [
      update("a", "agenda", "2026-12-23"),
      update("i1", "ingles", "2026-12-23"),
      update("i2", "ingles", "2026-12-23", { created_at: "2026-12-23T11:00:00.000Z", read_at: "x" }),
      update("old", "ingles", "2026-12-22"),
      update("de", "alemao", "2026-12-23"),
      update("x", "fisica", "2026-12-23"),
      update("p", "plano", "2026-12-23"),
    ];
    expect(todayTips(updates, "2026-12-23").map((tip) => tip.id)).toEqual(["i2", "de", "x"]);
  });

  it("lista os avisos de remarcação não lidos", () => {
    const updates = [
      update("p1", "plano", "2026-12-20"),
      update("p2", "plano", "2026-12-22"),
      update("p3", "plano", "2026-12-21", { read_at: "2026-12-21T10:00:00.000Z" }),
    ];
    expect(planNotices(updates).map((notice) => notice.id)).toEqual(["p2", "p1"]);
  });
});

describe("tarefas gravadas agora", () => {
  it("usa a versão gravada até o banco trazer uma igual ou mais nova", () => {
    const base = [task("a"), task("b")];
    const done = task("a", { status: "done", updated_at: "2026-12-23T12:00:00.000Z" });
    const created = task("c", { due_date: "2026-12-25" });
    expect(mergeTasks(base, new Map([["a", done], ["c", created]]), new Set(["b"]))).toEqual([done, created]);

    const newer = task("a", { title: "Outra sessão", updated_at: "2026-12-23T13:00:00.000Z" });
    expect(mergeTasks([newer], new Map([["a", done]]), new Set())).toEqual([newer]);
    expect(mergeTasks([], new Map([["c", created]]), new Set(["c"]))).toEqual([]);
  });

  it("com a lista das criadas aqui, uma apagada em outro lugar não volta", () => {
    const done = task("a", { status: "done", updated_at: "2026-12-23T12:00:00.000Z" });
    const created = task("c", { due_date: "2026-12-25" });
    const overrides = new Map([["a", done], ["c", created]]);
    expect(mergeTasks([], overrides, new Set(), new Set(["c"]))).toEqual([created]);
  });

  it("põe a tarefa nova no fim de A fazer", () => {
    expect(nextTodoPosition([])).toBe(0);
    expect(nextTodoPosition([task("a", { position: 4 }), task("b", { position: 9, status: "done" })])).toBe(5);
  });
});
