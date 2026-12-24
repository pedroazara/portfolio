import { describe, expect, it } from "vitest";
import type { AdminTask } from "../adminToolsService";
import type { LiveEvent } from "../googleAgendaService";
import { SAPE_SCHEDULE, type StudyScheduleItem } from "../studyPlan";
import { dayAgenda, type CalendarInput } from "../painelCalendar";
import { EIXO_ATE, EIXO_DE, eixoDoDia, fracaoDoEixo, linhaDoAgora, minutosDe, ordemParaFazer } from "../painelEixo";
import { mapaDeSemanas, nivel, primeiroFeito, semanasEntre } from "../painelMapa";

const schedule: StudyScheduleItem[] = SAPE_SCHEDULE.map((seed, index) => ({ ...seed, id: index + 1, plan: "sape" }));
const task = (id: string, patch: Partial<AdminTask> = {}): AdminTask => ({
  id, title: `Tarefa ${id}`, notes: null, status: "todo", position: 0, due_date: null,
  created_at: "2026-12-01T12:00:00.000Z", updated_at: "2026-12-01T12:00:00.000Z", ...patch,
});
const event = (id: string, day: string, title: string, start?: string, end?: string): LiveEvent => ({
  id, day, title, allDay: !start, start, end,
});
const input = (patch: Partial<CalendarInput> = {}): CalendarInput => ({
  today: "2026-12-23", schedule: [], sessions: [], google: [], tasks: [], projects: [], ...patch,
});

describe("eixo de agora", () => {
  it("põe as horas entre 06 e 24 numa fração presa nas pontas", () => {
    expect(minutosDe("14:30")).toBe(870);
    expect(minutosDe(undefined)).toBeNull();
    expect(fracaoDoEixo(EIXO_DE)).toBe(0);
    expect(fracaoDoEixo(EIXO_ATE)).toBe(1);
    expect(fracaoDoEixo(15 * 60)).toBe(0.5);
    expect(fracaoDoEixo(2 * 60)).toBe(0);
  });

  it("marca o que passou, o que acontece agora e o que vem, e conta os feitos", () => {
    const google = [
      event("a", "2026-12-23", "Reunião", "09:00", "10:00"),
      event("b", "2026-12-23", "Revisão", "14:30", "15:30"),
      event("c", "2026-12-23", "Academia", "18:30"),
      event("d", "2026-12-23", "Entrega"),
    ];
    const tasks = [
      task("1", { due_date: "2026-12-23" }),
      task("2", { due_date: "2026-12-23", status: "done" }),
      task("3", { due_date: "2026-12-21" }),
    ];
    const agenda = dayAgenda(input({ google, tasks }), "2026-12-23");
    const eixo = eixoDoDia(agenda, 14 * 60 + 32);
    expect(eixo.trechos.map((trecho) => [trecho.titulo, trecho.estado])).toEqual([
      ["Reunião", "passou"],
      ["Revisão", "agora"],
      ["Academia", "vem"],
    ]);
    // Sem fim, um compromisso vale uma hora; o de dia inteiro não entra no eixo.
    const academia = eixo.trechos[2];
    expect(academia.ate - academia.de).toBeCloseTo(60 / (EIXO_ATE - EIXO_DE));
    expect(eixo.agora).toBeCloseTo(fracaoDoEixo(14 * 60 + 32));
    // A vencida de segunda aparece no dia de hoje e conta como por fazer.
    expect([eixo.feitos, eixo.total]).toEqual([1, 3]);
  });

  it("só tem pacote no dia de hoje e depois das 06:00", () => {
    const agenda = dayAgenda(input({ google: [event("a", "2026-12-26", "Seminário", "16:00", "17:00")] }), "2026-12-26");
    const outroDia = eixoDoDia(agenda, null);
    expect(outroDia.agora).toBeNull();
    expect(outroDia.trechos.map((trecho) => trecho.estado)).toEqual(["vem"]);
    expect(eixoDoDia(agenda, 5 * 60).agora).toBeNull();
    expect(eixoDoDia({ items: [], done: [] }, 600)).toEqual({ trechos: [], agora: fracaoDoEixo(600), feitos: 0, total: 0 });
  });

  it("diz o que acontece agora, até quando, e o próximo; em outro dia, só o intervalo", () => {
    const google = [
      event("a", "2026-12-23", "Reunião", "09:00", "10:00"),
      event("b", "2026-12-23", "Revisão", "14:30", "15:30"),
      event("c", "2026-12-23", "Academia", "18:30"),
    ];
    const agenda = dayAgenda(input({ google }), "2026-12-23");
    expect(linhaDoAgora(eixoDoDia(agenda, 872), 872)).toEqual({
      agora: "14:32",
      atual: { titulo: "Revisão", ate: "15:30" },
      proximo: { titulo: "Academia", hora: "18:30" },
      resumo: null,
    });
    expect(linhaDoAgora(eixoDoDia(agenda, 20 * 60), 20 * 60)).toMatchObject({ atual: null, proximo: null });
    expect(linhaDoAgora(eixoDoDia(agenda, null), null)?.resumo).toBe("3 compromissos · 09:00–19:30");
    expect(linhaDoAgora({ trechos: [] }, null)).toBeNull();
  });
});

describe("ordem para fazer", () => {
  it("põe o atrasado e o que está acontecendo antes das tarefas, e o que já passou por último", () => {
    const google = [
      event("a", "2026-12-23", "Reunião", "09:00", "10:00"),
      event("b", "2026-12-23", "Revisão", "14:30", "15:30"),
      event("c", "2026-12-23", "Academia", "18:30"),
      event("d", "2026-12-23", "Entrega"),
    ];
    const tasks = [task("1", { due_date: "2026-12-23", title: "Hoje" }), task("3", { due_date: "2026-12-21", title: "Vencida" })];
    const agenda = dayAgenda(input({ google, tasks }), "2026-12-23");
    const ordem = ordemParaFazer(agenda.items, 14 * 60 + 32).map(({ entry, grupo }) => [entry.title, grupo]);
    expect(ordem).toEqual([
      ["Vencida", "atrasado"],
      ["Entrega", "agora"],
      ["Revisão", "agora"],
      ["Hoje", "fazer"],
      ["Academia", "depois"],
      ["Reunião", "passou"],
    ]);
    // Às 17:00, a academia (18:30) já entra no "agora".
    expect(ordemParaFazer(agenda.items, 17 * 60).find(({ entry }) => entry.title === "Academia")?.grupo).toBe("agora");
    // Em outro dia, a ordem do calendário fica como está.
    expect(ordemParaFazer(agenda.items, null).map(({ entry }) => entry.title)).toEqual(agenda.items.map((e) => e.title));
  });
});

describe("mapa de semanas", () => {
  it("acha o primeiro dia feito e conta as semanas desde ele", () => {
    expect(primeiroFeito(input())).toBeNull();
    const tasks = [
      task("1", { status: "done", due_date: "2026-09-14" }),
      task("2", { status: "done", updated_at: "2026-10-02T12:00:00.000Z" }),
      task("3", { due_date: "2026-08-01" }),
    ];
    expect(primeiroFeito(input({ tasks }))).toBe("2026-09-14");
    expect(semanasEntre("2026-09-14", "2026-12-23")).toBe(14);
    expect(semanasEntre("2026-12-21", "2026-12-27")).toBe(0);
  });

  it("monta colunas de seg a dom em volta da semana de hoje", () => {
    const mapa = mapaDeSemanas(input(), 4, 2);
    expect(mapa.semanas).toHaveLength(7);
    expect(mapa.semanas.every((semana) => semana.length === 7)).toBe(true);
    expect(mapa.semanas[0][0]).toBe("2026-11-23");
    expect(mapa.semanas[4]).toContain("2026-12-23");
    expect(mapa.semanas[6][6]).toBe("2027-01-10");
    // O mês fica sobre a semana em que começa; a primeira coluna só leva o seu
    // se o próximo começo não estiver colado (os rótulos se encostariam).
    expect(mapa.meses).toEqual(["", "dez", "", "", "", "jan", ""]);
    expect(mapaDeSemanas(input(), 2, 0).meses[0]).toBe("dez");
  });

  it("conta feitos no dia em que foram feitos e o planejado de hoje em diante, sem a agenda do Google", () => {
    const tasks = [
      task("a", { status: "done", updated_at: "2026-12-22T15:00:00.000Z" }),
      task("b", { status: "done", updated_at: "2026-12-22T18:00:00.000Z" }),
      task("c", { status: "done", updated_at: "2026-12-23T15:00:00.000Z" }),
      task("d", { status: "done", due_date: "2026-12-21" }),
      task("e", { due_date: "2026-12-28" }),
      task("f", { due_date: "2026-12-20" }),
    ];
    const google = [event("g", "2026-12-28", "Reunião", "09:00")];
    const mapa = mapaDeSemanas(input({ tasks, google, schedule }), 2, 2);
    expect(mapa.feitos.get("2026-12-22")).toBe(2);
    expect(mapa.feitos.get("2026-12-21")).toBe(1);
    expect(mapa.feitos.get("2026-12-23")).toBe(1);
    // A vencida do dia 20 é passado: não é "planejado".
    expect(mapa.planejados.get("2026-12-20")).toBe(0);
    // Dia 28: a tarefa e o que a Sapê tem no dia; a reunião não conta.
    const sape = schedule.filter((item) => item.day === "2026-12-28").length;
    expect(mapa.planejados.get("2026-12-28")).toBe(1 + sape);
    expect(mapa.noMes).toBe(4);
    expect(mapa.sequencia).toBe(3);
    // Por vir: de amanhã até o fim do mapa (hoje fica de fora).
    let porVir = 0;
    mapa.planejados.forEach((count, day) => {
      if (day > "2026-12-23") porVir += count;
    });
    expect(porVir).toBeGreaterThan(0);
    expect(mapa.porVir).toBe(porVir);
  });

  it("conta o mês anterior, também na virada do ano", () => {
    const tasks = [
      task("n1", { status: "done", updated_at: "2026-11-10T15:00:00.000Z" }),
      task("n2", { status: "done", updated_at: "2026-11-30T15:00:00.000Z" }),
      task("o1", { status: "done", updated_at: "2026-10-31T15:00:00.000Z" }),
      task("d1", { status: "done", updated_at: "2026-12-01T15:00:00.000Z" }),
    ];
    const mapa = mapaDeSemanas(input({ tasks }), 10, 0);
    expect(mapa.noMesAnterior).toBe(2);
    expect(mapa.noMes).toBe(1);
    const jan = mapaDeSemanas({ ...input({ tasks: [task("x", { status: "done", updated_at: "2026-12-15T15:00:00.000Z" })] }), today: "2027-01-05" }, 6, 0);
    expect(jan.noMesAnterior).toBe(1);
    expect(jan.noMes).toBe(0);
  });

  it("gradua o tom pela quantidade", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(nivel)).toEqual([0, 1, 2, 3, 3, 4, 4]);
  });
});
