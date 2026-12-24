/**
 * O eixo de agora do dia aberto: das 06 às 24 h, com os compromissos como
 * trechos e o pacote de onda na hora de agora. Puro, para testar sem tela.
 */
import type { CalendarEntry, DayAgenda } from "./painelCalendar";

export const EIXO_DE = 6 * 60;
export const EIXO_ATE = 24 * 60;

/** "14:30" → 870; sem hora, nulo. */
export function minutosDe(hhmm?: string): number | null {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

/** Posição de um minuto do dia no eixo, de 0 (06:00) a 1 (24:00), presa nas pontas. */
export function fracaoDoEixo(minutos: number): number {
  return (Math.min(EIXO_ATE, Math.max(EIXO_DE, minutos)) - EIXO_DE) / (EIXO_ATE - EIXO_DE);
}

export type EstadoDoTrecho = "passou" | "agora" | "vem";

export interface TrechoDoEixo {
  key: string;
  titulo: string;
  /** Frações do eixo (0 a 1). */
  de: number;
  ate: number;
  estado: EstadoDoTrecho;
}

export interface EixoDoDia {
  trechos: TrechoDoEixo[];
  /** Onde fica o pacote (fração), ou nulo fora de hoje ou antes das 06:00. */
  agora: number | null;
  /** O que se marca no dia (estudo e tarefas) e quantos já foram feitos. */
  feitos: number;
  total: number;
}

/**
 * Os compromissos com hora viram trechos (sem fim, uma hora); `agora` só
 * existe no dia de hoje (`now` em minutos, ou nulo em outro dia). Um
 * compromisso que já acabou "passou", o que está acontecendo é "agora".
 */
export function eixoDoDia(agenda: Pick<DayAgenda, "items" | "done">, now: number | null): EixoDoDia {
  const timed = [...agenda.items, ...agenda.done].filter((entry) => entry.kind === "compromisso" && entry.time);
  const trechos = timed
    .map((entry) => {
      const inicio = minutosDe(entry.time)!;
      const fim = Math.max(inicio + 15, minutosDe(entry.endTime) ?? inicio + 60);
      const estado: EstadoDoTrecho = now === null ? "vem" : fim <= now ? "passou" : inicio <= now ? "agora" : "vem";
      return { key: entry.key, titulo: entry.title, de: fracaoDoEixo(inicio), ate: fracaoDoEixo(fim), estado, inicio };
    })
    .filter((trecho) => trecho.ate > trecho.de)
    .sort((a, b) => a.inicio - b.inicio)
    .map(({ inicio: _inicio, ...trecho }) => trecho);
  const marcavel = (entry: CalendarEntry) => entry.ref.type === "schedule" || entry.ref.type === "task";
  const feitos = agenda.done.filter(marcavel).length;
  const total = agenda.items.filter(marcavel).length + feitos;
  const agora = now !== null && now >= EIXO_DE ? fracaoDoEixo(now) : null;
  return { trechos, agora, feitos, total };
}
