import { describe, expect, it } from "vitest";
import { formatarData, formatDayHeader, isoWeek, numberWord } from "../painelDate";
import { draftsLead, ideasLead, linksLead, projectsLead, todayLead } from "../painelLead";
import type { CalendarEntry, DayAgenda } from "../painelCalendar";

const entry = (kind: CalendarEntry["kind"], extra: Partial<CalendarEntry> = {}): CalendarEntry =>
  ({ key: `${kind}${Math.random()}`, day: "2026-12-23", kind, label: "x", title: "x", done: false, ref: {} as never, ...extra }) as CalendarEntry;

const agenda = (items: CalendarEntry[], extra: Partial<DayAgenda> = {}): DayAgenda => ({
  day: "2026-12-23",
  isToday: true,
  items,
  done: [],
  free: false,
  moreLate: 0,
  moreDoing: 0,
  overdue: [],
  moreOverdue: 0,
  ...extra,
});

describe("formatarData", () => {
  it("usa uma gramática só", () => {
    expect(formatarData("2026-12-23", "2026-12-23")).toBe("hoje");
    expect(formatarData("2026-12-24", "2026-12-23")).toBe("amanhã");
    expect(formatarData("2026-12-22", "2026-12-23")).toBe("ontem");
    expect(formatarData("2026-12-26", "2026-12-23")).toBe("sáb 26");
    expect(formatarData("2026-12-20", "2026-12-23")).toBe("há 3 dias");
    expect(formatarData("2026-12-31", "2026-12-23")).toBe("31 dez");
    expect(formatarData("2027-01-15", "2026-12-23")).toBe("15 jan 2027");
    expect(formatDayHeader("2026-12-23", "2026-12-23")).toBe("qua 23 dez");
    expect(isoWeek("2026-12-23")).toBe(52);
    expect(numberWord(2, true)).toBe("duas");
    expect(numberWord(12)).toBe("12");
  });
});

describe("frases de abertura", () => {
  it("resume o dia", () => {
    const items = [
      entry("compromisso", { time: "09:00" }),
      entry("compromisso", { time: "14:30" }),
      entry("estudo", { label: "Sessão 1" }),
      entry("tarefa", { lateFrom: "2026-12-21" }),
      entry("tarefa"),
    ];
    expect(todayLead(agenda(items))).toBe("Dois compromissos, duas tarefas (uma atrasada) e a sessão 1 da Sapê.");
    expect(todayLead(agenda([]))).toBe("Nada marcado para hoje.");
    expect(todayLead(agenda([], { done: [entry("tarefa", { done: true })] }))).toBe("Tudo feito por hoje.");
  });

  it("resume as outras telas", () => {
    expect(ideasLead(4, 5, 2)).toBe("Quatro ideias soltas, cinco tarefas a fazer e duas em andamento.");
    expect(ideasLead(0, 0, 0)).toBe("Nenhuma ideia solta e nenhuma tarefa aberta.");
    expect(projectsLead({ active: 3, planned: 1, paused: 1, late: 1 })).toBe("Três em andamento, um planejado e um em pausa. Um prazo venceu.");
    expect(linksLead(3, 4)).toBe("Três links guardados, em quatro marcas.");
    expect(draftsLead(2, "ontem")).toBe("Dois rascunhos; o último mexido ontem.");
  });
});
