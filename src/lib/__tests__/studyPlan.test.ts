import { describe, expect, it } from "vitest";
import {
  daysUntil,
  formatMinutes,
  newChecklistItemId,
  normalizeScheduleItem,
  normalizeSession,
  normalizeTopic,
  planSummary,
  SAPE_FREE_DAYS,
  SAPE_PLAN,
  SAPE_RESERVE,
  SAPE_SCHEDULE,
  scheduleOverview,
  topicScheduleSpan,
  topicSpanLabel,
  type StudyScheduleItem,
  type StudySession,
  type StudyTopic,
  topicProgress,
} from "../studyPlan";

function topic(id: number, before: number, after: number): StudyTopic {
  return {
    id,
    plan: "sape",
    position: id,
    title: `Tema ${id}`,
    hours_before: before,
    hours_after: after,
    status: "a_fazer",
    notes: null,
    checklist: [],
  };
}

function session(id: number, topicId: number, day: string, minutes: number): StudySession {
  return { id, topic_id: topicId, schedule_id: null, studied_on: day, minutes, notes: null, created_at: "" };
}

describe("plano da Sapê", () => {
  it("tem 9 temas, ~45 h antes e ~27 h depois", () => {
    expect(SAPE_PLAN).toHaveLength(9);
    expect(SAPE_PLAN.map((seed) => seed.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(SAPE_PLAN.reduce((sum, seed) => sum + seed.hours_before, 0)).toBe(45);
    expect(SAPE_PLAN.reduce((sum, seed) => sum + seed.hours_after, 0)).toBe(27);
  });
});

describe("topicProgress", () => {
  it("conta primeiro para a parte antes do estágio", () => {
    const t = topic(6, 4, 4);
    const progress = topicProgress(t, [session(1, 6, "2026-12-14", 300), session(2, 9, "2026-12-14", 60)]);
    expect(progress.hoursDone).toBe(5);
    expect(progress.essentialDone).toBe(4);
    expect(progress.ratio).toBeCloseTo(5 / 8);
    expect(progress.lastStudied).toBe("2026-12-14");
  });
});

describe("planSummary", () => {
  const topics = [topic(1, 6, 0), topic(2, 14, 0), topic(8, 0, 15)];

  it("calcula o que falta por dia até o início", () => {
    const summary = planSummary(topics, [session(1, 1, "2026-12-14", 120)], "2026-12-14", "2027-02-01");
    expect(summary.essentialPlanned).toBe(20);
    expect(summary.essentialDone).toBe(2);
    expect(summary.daysLeft).toBe(49);
    // 18 h em 49 dias = 22,04 min/dia, arredondado para cima.
    expect(summary.minutesPerDayNeeded).toBe(23);
  });

  it("não deixa horas a mais num tema inflarem o essencial", () => {
    const summary = planSummary(topics, [session(1, 1, "2026-12-14", 600)], "2026-12-14", "2027-02-01");
    expect(summary.essentialDone).toBe(6);
    expect(summary.totalDone).toBe(6);
  });

  it("conta a sequência de dias até ontem quando hoje ainda não teve estudo", () => {
    const sessions = [
      session(1, 1, "2026-12-11", 30),
      session(2, 2, "2026-12-12", 30),
      session(3, 2, "2026-12-13", 30),
      session(4, 2, "2026-12-01", 30),
    ];
    const summary = planSummary(topics, sessions, "2026-12-14", "2027-02-01");
    expect(summary.streak).toBe(3);
    expect(summary.minutesToday).toBe(0);
    expect(summary.minutesLast7).toBe(90);
  });

  it("sem tempo restante não sugere ritmo", () => {
    const summary = planSummary(topics, [], "2027-02-03", "2027-02-01");
    expect(summary.daysLeft).toBe(-2);
    expect(summary.minutesPerDayNeeded).toBeNull();
  });
});

describe("utilitários", () => {
  it("formata minutos", () => {
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(90)).toBe("1h30");
    expect(formatMinutes(120)).toBe("2h");
  });

  it("conta dias atravessando o ano", () => {
    expect(daysUntil("2026-12-31", "2027-01-01")).toBe(1);
  });

  it("gera ids de checklist sem repetir", () => {
    expect(newChecklistItemId([{ id: "i2", text: "", done: false }])).toBe("i3");
    expect(newChecklistItemId([{ id: "s1", text: "", done: false }, { id: "i3", text: "", done: false }])).toBe("i4");
  });

  it("normaliza números que chegam como texto", () => {
    const t = normalizeTopic({ id: "7", position: "2", hours_before: "14.0", hours_after: "0", status: "x", checklist: null });
    expect(t).toMatchObject({ id: 7, position: 2, hours_before: 14, status: "a_fazer", checklist: [] });
  });
});

describe("calendário da Sapê", () => {
  const sessoes = SAPE_SCHEDULE.filter((item) => item.kind === "sessao");
  const leituras = SAPE_SCHEDULE.filter((item) => item.kind === "leitura");

  it("tem 30 sessões de 1h30, uma por dia de 23/12 a 23/01, sem Natal e Ano-Novo", () => {
    expect(sessoes.map((item) => item.number)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(sessoes.every((item) => item.minutes === 90 && item.topic_position !== null)).toBe(true);
    const days = sessoes.map((item) => item.day);
    expect(days[0]).toBe("2026-12-23");
    expect(days[29]).toBe("2027-01-23");
    expect(new Set(days).size).toBe(30);
    for (const free of SAPE_FREE_DAYS) expect(days).not.toContain(free);
    expect(sessoes.reduce((sum, item) => sum + item.minutes, 0) / 60).toBe(45);
  });

  it("segue a ordem dos temas e chega perto das horas do essencial de cada um", () => {
    const positions = sessoes.map((item) => item.topic_position as number);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // Sessões de 1h30 não fecham 14 h ou 5 h exatas: cada tema fica a no máximo meia hora do plano.
    for (const topic of SAPE_PLAN) {
      const hours = sessoes.filter((item) => item.topic_position === topic.position).length * 1.5;
      expect(Math.abs(hours - topic.hours_before)).toBeLessThanOrEqual(0.5);
    }
  });

  it("tem 11 leituras de 45 min nas quartas e sábados, as duas últimas na reserva", () => {
    expect(leituras.map((item) => item.number)).toEqual(Array.from({ length: 11 }, (_, i) => i + 1));
    expect(leituras.every((item) => item.minutes === 45 && item.topic_position === null)).toBe(true);
    const dated = leituras.filter((item) => item.day !== null);
    expect(dated).toHaveLength(9);
    for (const item of dated) expect([3, 6]).toContain(new Date(`${item.day}T12:00:00Z`).getUTCDay());
    expect(leituras.slice(9).every((item) => item.day === null)).toBe(true);
  });

  it("não marca nada na semana de reserva", () => {
    const inReserve = SAPE_SCHEDULE.filter(
      (item) => item.day !== null && item.day >= SAPE_RESERVE.from && item.day <= SAPE_RESERVE.to,
    );
    expect(inReserve).toHaveLength(0);
  });
});

describe("scheduleOverview", () => {
  const items: StudyScheduleItem[] = SAPE_SCHEDULE.map((seed, index) => ({ ...seed, id: index + 1, plan: "sape" }));
  const idOf = (kind: "sessao" | "leitura", number: number) =>
    items.find((item) => item.kind === kind && item.number === number)!.id;

  it("no primeiro dia: sessão 1 é hoje, nada atrasado, 8 dias de reserva", () => {
    const overview = scheduleOverview(items, [], "2026-12-23");
    expect(overview.today.map((entry) => entry.item.number)).toEqual([1]);
    expect(overview.late).toHaveLength(0);
    expect(overview.next?.item.number).toBe(1);
    expect(overview.reserveDaysFree).toBe(8);
    expect(overview.total).toBe(41);
  });

  it("marca feito pelo item ligado e atrasado o que passou sem registro", () => {
    const sessions = [
      { ...session(1, 10, "2026-12-23", 90), schedule_id: idOf("sessao", 1) },
      { ...session(2, 10, "2026-12-26", 45), topic_id: null, schedule_id: idOf("leitura", 1) },
    ];
    const overview = scheduleOverview(items, sessions, "2026-12-27");
    const status = (kind: "sessao" | "leitura", number: number) =>
      overview.entries.find((entry) => entry.item.kind === kind && entry.item.number === number)?.status;
    expect(status("sessao", 1)).toBe("feito");
    expect(status("leitura", 1)).toBe("feito");
    expect(overview.late.map((entry) => entry.item.number)).toEqual([2, 3]);
    expect(status("sessao", 4)).toBe("hoje");
    expect(status("leitura", 10)).toBe("reserva");
    expect(overview.next?.item.number).toBe(2);
    expect(overview.done).toBe(2);
  });

  it("sessão do dia vem antes da leitura do mesmo dia", () => {
    const overview = scheduleOverview(items, [], "2026-12-26");
    expect(overview.today.map((entry) => entry.item.kind)).toEqual(["sessao", "leitura"]);
  });

  it("conta só os dias de reserva que ainda não passaram", () => {
    expect(scheduleOverview(items, [], "2027-01-28").reserveDaysFree).toBe(4);
  });
});

describe("normalização do calendário", () => {
  it("lê item e sessão como vêm do banco", () => {
    const item = normalizeScheduleItem({ id: "3", kind: "leitura", number: "2", day: "2026-12-30", topic_position: null, minutes: "45" });
    expect(item).toMatchObject({ id: 3, kind: "leitura", number: 2, day: "2026-12-30", topic_position: null, minutes: 45 });
    const s = normalizeSession({ id: "1", topic_id: null, schedule_id: "3", studied_on: "2026-12-30", minutes: "45" });
    expect(s).toMatchObject({ topic_id: null, schedule_id: 3 });
  });
});

describe("tema no calendário", () => {
  const items: StudyScheduleItem[] = SAPE_SCHEDULE.map((seed, index) => ({ ...seed, id: index + 1, plan: "sape" }));
  const label = (position: number) => {
    const span = topicScheduleSpan(position, items);
    return span ? topicSpanLabel(span) : null;
  };

  it("diz as sessões e os dias de cada tema", () => {
    expect(label(1)).toBe("Sessões 1 a 4 · 23 a 27/12");
    expect(label(2)).toBe("Sessões 5 a 13 · 28/12 a 06/01");
    expect(label(6)).toBe("Sessões 28 a 30 · 21 a 23/01");
  });

  it("temas sem sessão no calendário não têm intervalo", () => {
    expect(label(8)).toBeNull();
  });

  it("uma sessão só, ou sem dia", () => {
    const one = items.filter((item) => item.kind === "sessao" && item.number === 30);
    expect(topicSpanLabel(topicScheduleSpan(6, one)!)).toBe("Sessão 30 · 23/01");
    const noDay = one.map((item) => ({ ...item, day: null }));
    expect(topicSpanLabel(topicScheduleSpan(6, noDay)!)).toBe("Sessão 30");
  });
});
