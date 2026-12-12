import { describe, expect, it } from "vitest";
import {
  daysUntil,
  formatMinutes,
  newChecklistItemId,
  normalizeTopic,
  planSummary,
  SAPE_PLAN,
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
  return { id, topic_id: topicId, studied_on: day, minutes, notes: null, created_at: "" };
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
