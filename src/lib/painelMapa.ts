/**
 * O mapa de semanas do Hoje, no estilo das contribuições do GitHub: uma
 * coluna por semana (seg a dom), o que foi feito em quadrados cheios e o
 * que está planejado em quadrados vazados. Puro, para testar sem tela.
 */
import { shiftDay } from "./dailyUpdates";
import { buildCalendar, taskDay, weekRange, type CalendarInput } from "./painelCalendar";

export interface MapaDeSemanas {
  /** Semanas em ordem, cada uma com os 7 dias (seg a dom). */
  semanas: string[][];
  /** Itens feitos por dia (estudo e tarefas). */
  feitos: Map<string, number>;
  /** Itens por fazer (estudo, tarefas, prazos) por dia, do dia de hoje em diante. */
  planejados: Map<string, number>;
  /** Feitos no mês de hoje, até hoje. */
  noMes: number;
  /** Feitos no mês anterior (o que o mapa alcança dele). */
  noMesAnterior: number;
  /** Itens por fazer de amanhã até o fim do mapa. */
  porVir: number;
  /** Dias seguidos com algo feito, terminando hoje (ou ontem, se hoje ainda não teve). */
  sequencia: number;
  /** Rótulo de mês sobre a semana em que ele começa ("jan"), ou "". */
  meses: string[];
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** Tom de um dia feito, de 0 (nada) a 4 (cinco ou mais). */
export const nivel = (feitos: number) => (feitos <= 0 ? 0 : feitos === 1 ? 1 : feitos === 2 ? 2 : feitos <= 4 ? 3 : 4);

/**
 * `atras` semanas antes da de hoje, a de hoje e `adiante` depois. Os
 * compromissos do Google ficam de fora: o mapa mede o que se faz, não a agenda.
 */
export function mapaDeSemanas(input: CalendarInput, atras: number, adiante: number): MapaDeSemanas {
  const { today } = input;
  const from = shiftDay(weekRange(today).from, -7 * atras);
  const to = shiftDay(weekRange(today).to, 7 * adiante);
  const days = buildCalendar({ ...input, google: [] }, from, to);
  const feitos = new Map<string, number>();
  const planejados = new Map<string, number>();
  for (const day of days) {
    feitos.set(day.day, day.entries.filter((entry) => entry.done).length);
    planejados.set(
      day.day,
      day.day >= today ? day.entries.filter((entry) => !entry.done && entry.kind !== "compromisso").length : 0,
    );
  }
  // Tarefas feitas sem data contam no dia em que foram concluídas.
  for (const task of input.tasks) {
    if (task.status !== "done" || task.due_date) continue;
    const day = taskDay(task);
    if (day && feitos.has(day)) feitos.set(day, (feitos.get(day) ?? 0) + 1);
  }

  const semanas: string[][] = [];
  for (let i = 0; i < days.length; i += 7) semanas.push(days.slice(i, i + 7).map((day) => day.day));

  const mes = today.slice(0, 7);
  let noMes = 0;
  feitos.forEach((count, day) => {
    if (day.startsWith(mes) && day <= today) noMes += count;
  });

  const [ano, mesNum] = today.split("-").map(Number);
  const anterior = mesNum === 1 ? `${ano - 1}-12` : `${ano}-${String(mesNum - 1).padStart(2, "0")}`;
  let noMesAnterior = 0;
  feitos.forEach((count, day) => {
    if (day.startsWith(anterior)) noMesAnterior += count;
  });
  let porVir = 0;
  planejados.forEach((count, day) => {
    if (day > today) porVir += count;
  });

  let sequencia = 0;
  let cursor = (feitos.get(today) ?? 0) > 0 ? today : shiftDay(today, -1);
  while ((feitos.get(cursor) ?? 0) > 0) {
    sequencia += 1;
    cursor = shiftDay(cursor, -1);
  }

  const meses = semanas.map((semana, index) => {
    const primeiro = semana.find((day) => day.endsWith("-01"));
    if (primeiro) return MESES[Number(primeiro.slice(5, 7)) - 1];
    // A primeira coluna leva o mês dela, se o próximo começo não estiver perto (os rótulos não se encostam).
    const perto = semanas.slice(1, 3).some((outra) => outra.some((day) => day.endsWith("-01")));
    return index === 0 && !perto ? MESES[Number(semana[0].slice(5, 7)) - 1] : "";
  });

  return { semanas, feitos, planejados, noMes, noMesAnterior, porVir, sequencia, meses };
}

export const nomeDoMes = (day: string) => MESES[Number(day.slice(5, 7)) - 1];

/** O primeiro dia com algo feito (sessão registrada ou tarefa concluída), ou nulo. */
export function primeiroFeito(input: Pick<CalendarInput, "sessions" | "tasks" | "today">): string | null {
  let first: string | null = null;
  const consider = (day: string | null | undefined) => {
    if (day && day <= input.today && (!first || day < first)) first = day;
  };
  for (const session of input.sessions) consider(session.studied_on);
  for (const task of input.tasks) if (task.status === "done") consider(taskDay(task));
  return first;
}

/** Semanas inteiras (seg a dom) entre a de `from` e a de `to`. */
export function semanasEntre(from: string, to: string): number {
  const a = weekRange(from).from;
  const b = weekRange(to).from;
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / (7 * 86_400_000));
}
