import { describe, expect, it } from "vitest";
import { SAPE_PLAN, SAPE_SCHEDULE, seedChecklist, type StudyScheduleItem, type StudyTopic } from "../../src/lib/studyPlan";
import { buildStudyReport, resolveStudyOwner } from "./studyOps";

const topics: StudyTopic[] = SAPE_PLAN.map((seed) => ({
  id: seed.position * 100,
  plan: "sape",
  position: seed.position,
  title: seed.title,
  hours_before: seed.hours_before,
  hours_after: seed.hours_after,
  status: "a_fazer",
  notes: null,
  checklist: seedChecklist(seed.checklist),
}));
const schedule: StudyScheduleItem[] = SAPE_SCHEDULE.map((seed, index) => ({ ...seed, id: index + 1, plan: "sape" }));

describe("buildStudyReport", () => {
  it("mostra hoje, atrasados e progresso", () => {
    const sessions = [
      { id: 1, topic_id: 100, schedule_id: 1, studied_on: "2026-12-23", minutes: 90, notes: null, created_at: "" },
    ];
    const report = buildStudyReport({ topics, sessions, schedule }, "2026-12-26", "2027-02-01");
    expect(report.essential).toBe("1,5 de 45 h");
    expect(typeof report.calendar).toBe("object");
    if (typeof report.calendar === "string") throw new Error("calendário ausente");
    expect(report.calendar.today.map((entry) => entry.item)).toEqual(["sessão 3", "leitura 1"]);
    expect(report.calendar.late.map((entry) => entry.item)).toEqual(["sessão 2"]);
    expect(report.calendar).not.toHaveProperty("entries");
    expect(report.topics[0]).toMatchObject({ position: 1, hours: "1,5 de 6 h", checklist: "0/4" });
  });

  it("avisa quando o calendário não foi carregado", () => {
    const report = buildStudyReport({ topics, sessions: [], schedule: [] }, "2026-12-26", "2027-02-01");
    expect(typeof report.calendar).toBe("string");
  });
});

describe("resolveStudyOwner", () => {
  const client = (id?: string) =>
    ({ auth: { getUser: async () => ({ data: { user: id ? { id } : null } }) } }) as never;

  it("usa o usuário logado", async () => {
    await expect(resolveStudyOwner(client("abc"))).resolves.toBe("abc");
  });

  it("sem login, pede PORTFOLIO_MCP_USER_ID", async () => {
    delete process.env.PORTFOLIO_MCP_USER_ID;
    await expect(resolveStudyOwner(client())).rejects.toThrow(/PORTFOLIO_MCP_USER_ID/);
    process.env.PORTFOLIO_MCP_USER_ID = "xyz";
    await expect(resolveStudyOwner(client())).resolves.toBe("xyz");
    delete process.env.PORTFOLIO_MCP_USER_ID;
  });
});
