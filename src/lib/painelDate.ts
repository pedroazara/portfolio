/**
 * Uma gramática de data para o painel inteiro, sempre em minúsculas e sem
 * ponto: "hoje", "amanhã", "ontem", "sáb 26" (até 6 dias), "há 3 dias",
 * "23 dez" e, em outro ano, "15 jan 2027". Puro: `today` vem de fora
 * (dailyUpdates.todayKey), como no resto do painel.
 */
import { formatDayMonth, formatShortDay, instantDay } from "./painelCalendar";

const parts = (day: string) => day.split("-").map(Number) as [number, number, number];

const dayNumber = (day: string) => {
  const [y, m, d] = parts(day);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** Dias de `today` até `day` (negativo no passado). */
export function dayDistance(day: string, today: string): number {
  return dayNumber(day) - dayNumber(today);
}

/** A data de um dia, perto em palavras e longe em "23 dez". */
export function formatarData(day: string, today: string): string {
  const diff = dayDistance(day, today);
  if (diff === 0) return "hoje";
  if (diff === 1) return "amanhã";
  if (diff === -1) return "ontem";
  if (diff > 1 && diff <= 6) return formatShortDay(day);
  if (diff < -1 && diff >= -6) return `há ${-diff} dias`;
  return formatDayMonth(day, today);
}

/** A mesma gramática para um instante ISO (quando um rascunho foi mexido). */
export function formatarInstante(iso: string, today: string): string {
  const day = instantDay(iso);
  return day ? formatarData(day, today) : "";
}

/** "qua 23 dez": cabeçalho de dia no histórico. */
export function formatDayHeader(day: string, today: string): string {
  return `${formatShortDay(day).split(" ")[0]} ${formatDayMonth(day, today)}`;
}

/** Semana ISO (de segunda a domingo), como nos calendários de laboratório. */
export function isoWeek(day: string): number {
  const [y, m, d] = parts(day);
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday + 3);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

/** "23 dez 2026": a data por extenso curta do rodapé. */
export function formatFullShort(day: string): string {
  return `${formatDayMonth(day)} ${day.slice(0, 4)}`;
}

const WORDS_M = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"];
const WORDS_F = ["zero", "uma", "duas", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"];

/** "três", "duas", "12": números por extenso até dez, para as frases de abertura. */
export function numberWord(count: number, feminine = false): string {
  if (count < 0 || count > 10 || !Number.isInteger(count)) return String(count);
  return (feminine ? WORDS_F : WORDS_M)[count];
}

/** "três tarefas", "uma ideia". */
export function countWords(count: number, one: string, many: string, feminine = false): string {
  return `${numberWord(count, feminine)} ${count === 1 ? one : many}`;
}

/** "a, b e c". */
export function joinPhrase(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

/** Primeira letra em maiúscula. */
export function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}
