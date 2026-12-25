import { shiftDay } from "./dailyUpdates";
import { weekday } from "./painelCalendar";

/**
 * "Comprar cola amanhã" → a tarefa "Comprar cola", para amanhã. Só vale uma
 * palavra de data clara no fim da frase, e a tela sempre mostra a data antes
 * de criar. "Comparar com a medida de sexta" não tem data: depois de "de",
 * "da", "com" a palavra faz parte da frase.
 */

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
// Como em `weekday`: 0 é domingo.
const DAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const END =
  /\s(hoje|hj|amanha|(?:segunda|terca|quarta|quinta|sexta)(?:[ -]feira)?|sabado|domingo|seg|ter|qua|qui|sex|sab|dom|dia (\d{1,2})|(\d{1,2}) (?:de )?(jan(?:eiro)?|fev(?:ereiro)?|mar(?:co)?|abr(?:il)?|maio?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?)(?:(?: de)? (20\d\d))?)[.\s]*$/;

export interface DatedTitle {
  title: string;
  day: string;
  /** As palavras lidas como data, como ele escreveu. */
  words: string;
}

function realDay(year: number, month: number, day: number): string | null {
  const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(`${key}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : null;
}

export function readDate(input: string, today: string): DatedTitle | null {
  const text = input.normalize("NFC");
  const folded = fold(text);
  const match = folded.match(END);
  // Os índices só valem se tirar os acentos não mudou o comprimento.
  if (!match || match.index === undefined || folded.length !== text.length) return null;
  const word = match[1];
  const before = text.slice(0, match.index);
  if (/(^|\s)(de|da|do|das|dos|pela|pelo|com)(\s+dia)?$/i.test(before)) return null;
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  let day: string | null = null;
  if (word === "hoje" || word === "hj") day = today;
  else if (word === "amanha") day = shiftDay(today, 1);
  else if (match[2]) {
    for (let ahead = 0; ahead < 12 && !(day && day >= today); ahead++) {
      day = realDay(year + Math.floor((month - 1 + ahead) / 12), ((month - 1 + ahead) % 12) + 1, Number(match[2]));
    }
  } else if (match[3]) {
    const target = MONTHS.indexOf(match[4].slice(0, 3)) + 1;
    day = realDay(match[5] ? Number(match[5]) : year, target, Number(match[3]));
    if (!match[5] && day && day < today) day = realDay(year + 1, target, Number(match[3]));
  } else {
    const ahead = (DAYS.indexOf(word.slice(0, 3)) - weekday(today) + 7) % 7;
    day = shiftDay(today, ahead || 7);
  }
  if (!day || day < today) return null;
  const title = before.replace(/(?:\s+(?:até|ate|para|pra|na|no|em|o|a|dia))+\s*$/i, "").trim();
  if (!title) return null;
  return { title, day, words: text.slice(match.index + 1, match.index + 1 + word.length) };
}
