import { shiftDay } from "./dailyUpdates";
import type { LiveEvent } from "./googleAgendaService";
import { horaDe, minutosDe } from "./painelTempo";

export interface Slot {
  day: string;
  start: string;
  end: string;
}

export interface Now {
  day: string;
  /** Minutos desde a meia-noite. */
  minutes: number;
}

const HOUR = 60;
/** De dia primeiro; a noite só completa. */
const PERIODS = [
  [9 * HOUR, 19 * HOUR],
  [19 * HOUR, 23 * HOUR],
];

const timed = (event: LiveEvent) => !event.allDay && Boolean(event.start);

/** Começo e fim de um compromisso com hora, em minutos; o que vira a noite termina depois das 24h. */
function span(event: LiveEvent): [number, number] {
  const start = minutosDe(event.start)!;
  const end = minutosDe(event.end) ?? start + HOUR;
  return [start, end <= start && event.end ? end + 24 * HOUR : Math.max(end, start + 15)];
}

/**
 * Até três horários de uma hora sem compromisso, nos próximos 7 dias: no
 * máximo um de dia e um à noite por dia. Compromisso de dia inteiro
 * (feriado, viagem) não ocupa hora.
 */
export function freeSlots(events: LiveEvent[], now: Now, count = 3): Slot[] {
  const slots: Slot[] = [];
  for (let offset = 0; offset < 7 && slots.length < count; offset += 1) {
    const day = shiftDay(now.day, offset);
    const yesterday = shiftDay(day, -1);
    const busy = events.filter(timed).flatMap((event): [number, number][] => {
      const [start, end] = span(event);
      if (event.day === day) return [[start, end]];
      return event.day === yesterday && end > 24 * HOUR ? [[0, end - 24 * HOUR]] : [];
    });
    let last = -Infinity;
    for (const [from, to] of PERIODS) {
      for (let start = from; start + HOUR <= to && slots.length < count; start += 30) {
        if (offset === 0 && start <= now.minutes) continue;
        if (start - last < HOUR) continue;
        if (busy.some(([a, b]) => a < start + HOUR && b > start)) continue;
        slots.push({ day, start: horaDe(start), end: horaDe(start + HOUR) });
        last = start;
        break;
      }
    }
  }
  return slots;
}

/** O próximo horário reservado para a tarefa que ainda não acabou. */
export function reservationFor(events: LiveEvent[], taskId: string, now: Now): LiveEvent | null {
  return (
    events
      .filter((event) => event.taskId === taskId)
      .filter((event) => event.day > now.day || (event.day === now.day && (!timed(event) || span(event)[1] > now.minutes)))
      .sort((a, b) => a.day.localeCompare(b.day) || (a.start ?? "").localeCompare(b.start ?? ""))[0] ?? null
  );
}

/** O compromisso no Google; sem o endereço dele, o dia. */
export const eventUrl = (event: LiveEvent) =>
  event.link ?? `https://calendar.google.com/calendar/r/day/${event.day.replaceAll("-", "/")}`;
