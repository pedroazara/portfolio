import { describe, expect, it } from "vitest";
import { eventUrl, freeSlots, reservationFor } from "../freeSlots";
import type { LiveEvent } from "../googleAgendaService";

let id = 0;
const event = (day: string, start?: string, end?: string, taskId?: string): LiveEvent => ({
  id: `e${++id}`, title: "x", day, allDay: !start, start, end, ...(taskId ? { taskId } : {}),
});
const now = { day: "2026-12-23", minutes: 10 * 60 };
const text = (slots: { day: string; start: string; end: string }[]) => slots.map((slot) => `${slot.day.slice(8)} ${slot.start}-${slot.end}`);

describe("horários livres", () => {
  it("sugere uma hora livre de dia e uma à noite, sem encostar nos compromissos", () => {
    const events = [event("2026-12-23", "10:30", "12:00"), event("2026-12-23", "18:30"), event("2026-12-24", "08:00", "09:40")];
    expect(text(freeSlots(events, now))).toEqual(["23 12:00-13:00", "23 19:30-20:30", "24 10:00-11:00"]);
  });
  it("nunca sugere o que já passou, e segue para o outro dia", () => {
    expect(text(freeSlots([], { day: "2026-12-23", minutes: 22 * 60 + 10 }))).toEqual(["24 09:00-10:00", "24 19:00-20:00", "25 09:00-10:00"]);
  });
  it("dia inteiro não ocupa hora; o que vira a noite ocupa a manhã seguinte", () => {
    const events = [event("2026-12-23"), event("2026-12-23", "12:00", "11:00")];
    expect(text(freeSlots(events, now))).toEqual(["23 10:30-11:30", "24 11:00-12:00", "24 19:00-20:00"]);
  });
});

describe("horário reservado", () => {
  it("é o próximo da tarefa que ainda não acabou", () => {
    const events = [event("2026-12-24", "09:00", "10:00", "t"), event("2026-12-23", "09:00", "10:00", "t"), event("2026-12-23", "11:00", "12:00", "u")];
    expect(reservationFor(events, "t", now)?.day).toBe("2026-12-24");
    expect(reservationFor(events, "t", { ...now, minutes: 9 * 60 + 30 })?.day).toBe("2026-12-23");
    expect(reservationFor(events, "z", now)).toBeNull();
  });
  it("abre o compromisso, ou o dia dele", () => {
    expect(eventUrl({ ...event("2026-12-24"), link: "https://x" })).toBe("https://x");
    expect(eventUrl(event("2026-12-24"))).toBe("https://calendar.google.com/calendar/r/day/2026/12/24");
  });
});
