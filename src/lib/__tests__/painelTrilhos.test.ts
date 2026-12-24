import { describe, expect, it } from "vitest";
import type { AdminTask } from "../adminToolsService";
import type { LiveEvent } from "../googleAgendaService";
import { SAPE_SCHEDULE, type StudyScheduleItem } from "../studyPlan";
import { dayAgenda, type CalendarInput } from "../painelCalendar";
import { EIXO_ATE, EIXO_DE, eixoDoDia, fracaoDoEixo, minutosDe } from "../painelEixo";
import { mapaDeSemanas, nivel } from "../painelMapa";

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
});

describe("mapa de semanas", () => {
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
  });

  it("gradua o tom pela quantidade", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(nivel)).toEqual([0, 1, 2, 3, 3, 4, 4]);
  });
});
