import { describe, expect, it } from "vitest";
import type { AdminTask } from "../adminToolsService";
import type { LiveEvent } from "../googleAgendaService";
import { SAPE_SCHEDULE, type StudyScheduleItem } from "../studyPlan";
import { dayAgenda, type CalendarInput } from "../painelCalendar";
import { estadoNoTempo, horaDe, horarioDe, minutosDe, partesDoDia, posicaoDaBarra, yDaBarra } from "../painelTempo";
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

describe("linha do tempo do dia", () => {
  const google = [
    event("a", "2026-12-23", "Reunião", "09:00", "10:00"),
    event("b", "2026-12-23", "Revisão", "14:30", "15:30"),
    event("c", "2026-12-23", "Academia", "18:30"),
    event("d", "2026-12-23", "Entrega"),
  ];

  it("lê as horas e dá uma hora (no mínimo 15 min) a quem não tem fim", () => {
    expect(minutosDe("14:30")).toBe(870);
    expect(minutosDe(undefined)).toBeNull();
    expect(horaDe(872)).toBe("14:32");
    expect(horarioDe({ kind: "compromisso", time: "18:30" })).toEqual({ inicio: 1110, fim: 1170 });
    expect(horarioDe({ kind: "compromisso", time: "10:00", endTime: "10:05" })).toEqual({ inicio: 600, fim: 615 });
    expect(horarioDe({ kind: "compromisso", allDay: true })).toBeNull();
    expect(horarioDe({ kind: "estudo" })).toBeNull();
  });

  it("separa atrasadas, dia inteiro, com hora (em ordem) e sem hora (estudo, a fazer, fazendo)", () => {
    const tasks = [
      task("1", { due_date: "2026-12-23", title: "Fazendo", status: "doing" }),
      task("2", { due_date: "2026-12-23", title: "A fazer" }),
      task("3", { due_date: "2026-12-21", title: "Vencida" }),
      task("4", { due_date: "2026-12-23", title: "Feita", status: "done" }),
    ];
    const google2 = [...google].reverse();
    const agenda = dayAgenda(input({ google: google2, tasks, schedule, today: "2026-12-23" }), "2026-12-23");
    const partes = partesDoDia(agenda.items);
    expect(partes.atrasadas.map((e) => e.title)).toEqual(["Vencida"]);
    expect(partes.diaInteiro.map((e) => e.title)).toEqual(["Entrega"]);
    expect(partes.comHora.map((item) => [item.entry.title, item.inicio, item.fim])).toEqual([
      ["Reunião", 540, 600],
      ["Revisão", 870, 930],
      ["Academia", 1110, 1170],
    ]);
    expect(partes.semHora.map((e) => e.title)).toEqual([expect.stringMatching(/^Sessão 1/), "A fazer", "Fazendo"]);
    // O feito não entra nas partes: fica no fim do bloco sem hora, à parte.
    expect(Object.values(partes).flat().some((item) => ("entry" in item ? item.entry : item).title === "Feita")).toBe(false);
  });

  it("marca o que passou e o que acontece só no dia de hoje", () => {
    const revisao = { inicio: 870, fim: 930 };
    expect(estadoNoTempo(revisao, 860)).toBe("vem");
    expect(estadoNoTempo(revisao, 870)).toBe("agora");
    expect(estadoNoTempo(revisao, 929)).toBe("agora");
    expect(estadoNoTempo(revisao, 930)).toBe("passou");
    expect(estadoNoTempo(revisao, null)).toBe("vem");
  });

  it("põe a barra entre os itens na proporção do tempo e corta o que está acontecendo", () => {
    const dia = [
      { inicio: 540, fim: 600 }, // Reunião 09:00–10:00
      { inicio: 870, fim: 930 }, // Revisão 14:30–15:30
      { inicio: 1110, fim: 1170 }, // Academia 18:30–19:30
    ];
    // 14:32: dentro da Revisão, 2 de 60 minutos.
    expect(posicaoDaBarra(dia, 872)).toEqual({ onde: "dentro", indice: 1, fracao: 2 / 60 });
    // 15:00: metade da Revisão.
    expect(posicaoDaBarra(dia, 900)).toEqual({ onde: "dentro", indice: 1, fracao: 0.5 });
    // 17:00: entre o fim da Revisão (15:30) e a Academia (18:30), na metade.
    expect(posicaoDaBarra(dia, 1020)).toEqual({ onde: "antes", indice: 2, fracao: 0.5 });
    // 07:30: antes da Reunião, contando das 06:00.
    expect(posicaoDaBarra(dia, 450)).toEqual({ onde: "antes", indice: 0, fracao: 0.5 });
    expect(posicaoDaBarra(dia, 200)).toEqual({ onde: "antes", indice: 0, fracao: 0 });
    // Depois de tudo: no fim do último.
    expect(posicaoDaBarra(dia, 1300)).toEqual({ onde: "dentro", indice: 2, fracao: 1 });
    // Começo cedo: conta de uma hora antes dele.
    expect(posicaoDaBarra([{ inicio: 300, fim: 330 }], 270)).toEqual({ onde: "antes", indice: 0, fracao: 0.5 });
    // Dois que se cruzam: o primeiro vai só até o começo do segundo.
    expect(posicaoDaBarra([{ inicio: 600, fim: 720 }, { inicio: 630, fim: 660 }], 615)).toEqual({ onde: "dentro", indice: 0, fracao: 0.5 });
    expect(posicaoDaBarra([{ inicio: 600, fim: 720 }, { inicio: 630, fim: 660 }], 645)).toEqual({ onde: "dentro", indice: 1, fracao: 0.5 });
    expect(posicaoDaBarra([], 600)).toBeNull();
  });

  it("leva a posição para px: do topo ao ponto antes, do ponto à base dentro", () => {
    const linhas = [
      { topo: 0, ponto: 18, base: 36 },
      { topo: 36, ponto: 58, base: 100 },
      { topo: 100, ponto: 122, base: 144 },
    ];
    expect(yDaBarra({ onde: "antes", indice: 0, fracao: 0.5 }, linhas)).toBe(9);
    expect(yDaBarra({ onde: "dentro", indice: 1, fracao: 0.5 }, linhas)).toBe(79);
    expect(yDaBarra({ onde: "antes", indice: 2, fracao: 0.5 }, linhas)).toBe(111);
    expect(yDaBarra({ onde: "dentro", indice: 2, fracao: 1 }, linhas)).toBe(144);
    // A barra desce com o tempo: 14:32 fica logo abaixo do ponto da Revisão, 15:00 mais baixo, 17:00 mais ainda.
    const dia = [{ inicio: 540, fim: 600 }, { inicio: 870, fim: 930 }, { inicio: 1110, fim: 1170 }];
    const ys = [872, 900, 929, 1020, 1100, 1200].map((now) => yDaBarra(posicaoDaBarra(dia, now)!, linhas));
    expect(ys[0]).toBeGreaterThan(58);
    expect(ys[0]).toBeLessThan(60);
    for (let i = 1; i < ys.length; i += 1) expect(ys[i]).toBeGreaterThan(ys[i - 1]);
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
