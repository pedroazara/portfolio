import { describe, expect, it } from "vitest";
import { planNotices, todayTips } from "../../src/lib/painelToday";
import { SAPE_PLAN, SAPE_SCHEDULE, seedChecklist, type StudyScheduleItem, type StudyTopic } from "../../src/lib/studyPlan";
import {
  applyTopicPatch,
  buildStudyReport,
  matchChecklistRefs,
  parseItemRef,
  planReschedule,
  rescheduleDay,
  rescheduleNotice,
  resolveLogTarget,
  resolveStudyOwner,
  resolveTopic,
} from "./studyOps";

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

const session = (scheduleNumber: number, day: string, kind: "sessao" | "leitura" = "sessao") => {
  const item = schedule.find((entry) => entry.kind === kind && entry.number === scheduleNumber)!;
  return { id: 1000 + item.id, topic_id: kind === "sessao" ? item.topic_position! * 100 : null, schedule_id: item.id, studied_on: day, minutes: 90, notes: null, created_at: "" };
};
const data = (sessions: ReturnType<typeof session>[] = []) => ({ topics, schedule, sessions });

describe("parseItemRef", () => {
  it("entende as formas curtas e longas", () => {
    expect(parseItemRef("sessão 5")).toEqual({ kind: "sessao", number: 5 });
    expect(parseItemRef("Sessao 5")).toEqual({ kind: "sessao", number: 5 });
    expect(parseItemRef("s5")).toEqual({ kind: "sessao", number: 5 });
    expect(parseItemRef("leitura 3")).toEqual({ kind: "leitura", number: 3 });
    expect(parseItemRef("L3")).toEqual({ kind: "leitura", number: 3 });
    expect(parseItemRef(" Hoje ")).toBe("hoje");
    expect(() => parseItemRef("aula 2")).toThrow(/Não entendi/);
  });
});

describe("resolveLogTarget", () => {
  const today = "2026-12-26";

  it("uma sessão do calendário grava o tema dela e o item", () => {
    const target = resolveLogTarget(data(), { item: "sessão 5", day: today }, today);
    const item = schedule.find((entry) => entry.kind === "sessao" && entry.number === 5)!;
    expect(target).toMatchObject({ topic_id: 200, schedule_id: item.id, studied_on: today, minutes: 90 });
    expect(target.warnings).toEqual(["Registrada antes do dia planejado (28/12)."]);
    expect(resolveLogTarget(data(), { kind: "sessao", number: 2 }, today)).toMatchObject({ studied_on: today, warnings: [] });
  });

  it("leitura não tem tema", () => {
    expect(resolveLogTarget(data(), { item: "l1" }, today)).toMatchObject({ topic_id: null, minutes: 45 });
    expect(() => resolveLogTarget(data(), { item: "l1", topic: 1 }, today)).toThrow(/Leituras não têm tema/);
  });

  it("recusa duplicado, dia futuro e número fora do calendário", () => {
    expect(() => resolveLogTarget(data([session(1, "2026-12-23")]), { item: "s1" }, today)).toThrow(/já foi registrada em 23\/12/);
    expect(resolveLogTarget(data([session(1, "2026-12-23")]), { item: "s1", allowDuplicate: true }, today).schedule_id).toBeTruthy();
    expect(() => resolveLogTarget(data(), { item: "s3", day: "2026-12-27" }, today)).toThrow(/ainda não chegou/);
    expect(() => resolveLogTarget(data(), { item: "sessão 31" }, today)).toThrow(/sessões de 1 a 30/);
    expect(() => resolveLogTarget(data(), { item: "leitura 12" }, today)).toThrow(/leituras de 1 a 11/);
    expect(() => resolveLogTarget(data(), { item: "s3", topic: 2 }, today)).toThrow(/é do tema 1/);
    expect(() => resolveLogTarget(data(), { item: "s3", kind: "sessao", number: 4 }, today)).toThrow(/item ou kind\+number/);
  });

  it('"hoje" é a sessão de hoje em 26/12 e um erro em 25/12', () => {
    const item = schedule.find((entry) => entry.kind === "sessao" && entry.number === 3)!;
    expect(resolveLogTarget(data(), { item: "hoje" }, today).schedule_id).toBe(item.id);
    expect(() => resolveLogTarget(data(), { item: "hoje" }, "2026-12-25")).toThrow(/dia livre/);
    const both = data([session(3, today), session(1, today, "leitura")]);
    expect(() => resolveLogTarget(both, { item: "hoje" }, today)).toThrow(/Tudo de hoje já está feito/);
  });

  it("estudo fora do calendário: tema por posição ou título, com minutos", () => {
    expect(resolveLogTarget(data(), { topic: "tecnologia de ultra", minutes: 40 }, today)).toMatchObject({ topic_id: 200, schedule_id: null, minutes: 40 });
    expect(() => resolveLogTarget(data(), { topic: 2 }, today)).toThrow(/minutos/);
    expect(() => resolveLogTarget(data(), {}, today)).toThrow(/Diga o que foi estudado/);
  });
});

describe("resolveTopic", () => {
  it("casa por posição, título exato ou trecho único", () => {
    expect(resolveTopic(topics, 3).position).toBe(3);
    expect(resolveTopic(topics, "Tecnologia de ultra-alto vácuo").position).toBe(2);
    expect(resolveTopic(topics, "arpes e analise").position).toBe(8);
    expect(() => resolveTopic(topics, "arpes")).toThrow(/mais de um tema/);
    expect(() => resolveTopic(topics, "cozinha")).toThrow(/Nenhum tema/);
  });
});

describe("update_study_topic", () => {
  const vacuo = topics[1];

  it("casa itens por id, texto ou trecho único, tudo ou nada", () => {
    expect(matchChecklistRefs(vacuo.checklist, ["s1", "bake-out", "Flanges CF e KF"])).toEqual(["s1", "s3", "s6"]);
    expect(() => matchChecklistRefs(vacuo.checklist, ["prática"])).toThrow(/casa com s10, s11/);
    expect(() => matchChecklistRefs(vacuo.checklist, ["s1", "nada disso"])).toThrow(/Nada foi gravado/);
  });

  it("marca, desmarca, acrescenta e muda o status, com noop e aviso", () => {
    const topic = { ...vacuo, checklist: vacuo.checklist.map((item) => (item.id === "s2" ? { ...item, done: true } : item)) };
    const result = applyTopicPatch(topic, { check: ["s1", "s2"], add: ["Ler o capítulo 3", "Flanges CF e KF"], status: "feito" });
    expect(result.changed.checked).toEqual(["s1 Regimes de escoamento e livre caminho médio"]);
    expect(result.noop).toEqual(["já marcado: s2 Carga de gás, velocidade de bombeamento e condutância", "já existe: Flanges CF e KF"]);
    expect(result.changed.added).toEqual(["i12 Ler o capítulo 3"]);
    expect(result.patch.checklist).toHaveLength(12);
    expect(result.changed.status).toEqual({ from: "a_fazer", to: "feito" });
    expect(result.warnings[0]).toMatch(/feito com 10 itens/);
  });

  it("recusa o mesmo item em check e uncheck e pedido vazio", () => {
    expect(() => applyTopicPatch(vacuo, { check: ["s1"], uncheck: ["regimes de escoamento"] })).toThrow(/check e uncheck: s1/);
    expect(() => applyTopicPatch(vacuo, {})).toThrow(/Nada para mudar/);
    expect(applyTopicPatch(vacuo, { status: "a_fazer" }).patch).toEqual({});
  });
});

describe("planReschedule", () => {
  it("nada atrasado: não grava", () => {
    const plan = planReschedule(data(), "2026-12-23");
    expect(plan.status).toBe("nada atrasado");
    expect(plan.write).toEqual([]);
  });

  it("dryRun é o padrão; com dryRun false grava e monta o aviso do Hoje", () => {
    const sessions = [session(1, "2026-12-23")];
    const preview = planReschedule(data(sessions), "2026-12-26");
    expect(preview.status).toBe("simulação — nada foi gravado");
    expect(preview.write).toEqual([]);
    expect(preview.changes[0]).toEqual({ item: "sessão 2", title: "Por que o ARPES vê só a superfície", from: "2026-12-24", to: "2026-12-26" });
    expect(preview.lastSessionDay).toBe("2027-01-24");
    expect(preview.reserveDaysFreeAfter).toBe(7);

    const real = planReschedule(data(sessions), "2026-12-26", { dryRun: false });
    expect(real.status).toBe("remarcado");
    expect(real.write).toHaveLength(29);
    expect(real.notice).toContain("Remarquei 29 sessões.");
    expect(real.notice).toContain("- Sessão 2: qui 24/12 → sáb 26/12");
    expect(real.notice).toContain("- e mais 23");
    expect(real.notice).toContain("Última sessão: dom 24/01 · 7 dias de reserva.");
  });

  it("atrasos maiores que a reserva: recusa por padrão, e com reserva tira o dia", () => {
    const refused = planReschedule(data(), "2027-01-05", { dryRun: false });
    expect(refused.status).toBe("não cabe — nada foi gravado");
    expect(refused.write).toEqual([]);
    expect(refused.overflow.map((item) => item.item)).toEqual(["sessão 28", "sessão 29", "sessão 30"]);
    const reserve = planReschedule(data(), "2027-01-05", { dryRun: false, overflow: "reserva", readings: "manter" });
    expect(reserve.status).toBe("remarcado");
    expect(reserve.write.filter((item) => item.to === null)).toHaveLength(3);
    expect(reserve.message).toMatch(/deixam de aparecer como atrasados/);
  });

  it("gravar só parte de hoje; outro dia só na simulação", () => {
    expect(rescheduleDay(undefined, "2026-12-26", false)).toBe("2026-12-26");
    expect(rescheduleDay("2026-12-26", "2026-12-26", false)).toBe("2026-12-26");
    expect(rescheduleDay("2027-01-05", "2026-12-26", true)).toBe("2027-01-05");
    expect(rescheduleDay("2026-12-20", "2026-12-26", true)).toBe("2026-12-20");
    expect(() => rescheduleDay("2027-01-05", "2026-12-26", false)).toThrow(/parte de hoje \(26\/12\)/);
    expect(() => rescheduleDay("2026-12-20", "2026-12-26", false)).toThrow(/dryRun: true/);
  });

  it("o aviso fala de leituras e da reserva", () => {
    const text = rescheduleNotice(
      [{ id: 31, kind: "leitura", number: 1, title: "", from: "2026-12-26", to: null }],
      "2027-01-23",
      1,
    );
    expect(text).toBe("Remarquei 1 leitura.\n\n- Leitura 1: sáb 26/12 → reserva, sem dia\n\nÚltima sessão: sáb 23/01 · 1 dia de reserva.");
  });
});

describe("aviso do Hoje", () => {
  it('a linha kind "plano" que a remarcação grava vira "Plano remarcado" e não é dica', () => {
    const real = planReschedule(data([session(1, "2026-12-23")]), "2026-12-26", { dryRun: false });
    // O mesmo formato que o servidor grava em admin_daily_updates (upsert por kind,day).
    const row = {
      id: "x", kind: "plano", day: "2026-12-26", title: "Plano remarcado", content: real.notice!, source: "Claude Code",
      read_at: null, created_at: "2026-12-26T13:00:00.000Z", updated_at: "2026-12-26T13:00:00.000Z",
    };
    expect(planNotices([row]).map((update) => update.title)).toEqual(["Plano remarcado"]);
    expect(todayTips([row], "2026-12-26")).toEqual([]);
    expect(planNotices([{ ...row, read_at: "2026-12-26T14:00:00.000Z" }])).toEqual([]);
  });
});
