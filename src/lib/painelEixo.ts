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
  /** Minutos do dia em que começa e acaba (sem fim, uma hora depois). */
  inicio: number;
  fim: number;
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
      return { key: entry.key, titulo: entry.title, de: fracaoDoEixo(inicio), ate: fracaoDoEixo(fim), estado, inicio, fim };
    })
    .filter((trecho) => trecho.ate > trecho.de)
    .sort((a, b) => a.inicio - b.inicio);
  const marcavel = (entry: CalendarEntry) => entry.ref.type === "schedule" || entry.ref.type === "task";
  const feitos = agenda.done.filter(marcavel).length;
  const total = agenda.items.filter(marcavel).length + feitos;
  const agora = now !== null && now >= EIXO_DE ? fracaoDoEixo(now) : null;
  return { trechos, agora, feitos, total };
}

/** "870" → "14:30". */
export function horaDe(minutos: number): string {
  const m = Math.max(0, Math.min(24 * 60, Math.round(minutos)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * A linha embaixo do eixo, no lugar de enfeite: o que está acontecendo e
 * até quando, e o próximo compromisso. Em outro dia, só o primeiro e o
 * último horário. Nulo quando não há o que dizer (outro dia sem horário).
 */
export interface LinhaDoAgora {
  agora: string | null;
  atual: { titulo: string; ate: string } | null;
  proximo: { titulo: string; hora: string } | null;
  /** Outro dia: "4 compromissos · 08:00–20:30". */
  resumo: string | null;
}

export function linhaDoAgora(eixo: Pick<EixoDoDia, "trechos">, now: number | null): LinhaDoAgora | null {
  const { trechos } = eixo;
  if (now === null) {
    if (!trechos.length) return null;
    const de = Math.min(...trechos.map((t) => t.inicio));
    const ate = Math.max(...trechos.map((t) => t.fim));
    const n = trechos.length;
    return {
      agora: null,
      atual: null,
      proximo: null,
      resumo: `${n} ${n === 1 ? "compromisso" : "compromissos"} · ${horaDe(de)}–${horaDe(ate)}`,
    };
  }
  const atual = trechos.find((t) => t.inicio <= now && now < t.fim) ?? null;
  const proximo = trechos.find((t) => t.inicio > now) ?? null;
  return {
    agora: horaDe(now),
    atual: atual && { titulo: atual.titulo, ate: horaDe(atual.fim) },
    proximo: proximo && { titulo: proximo.titulo, hora: horaDe(proximo.inicio) },
    resumo: null,
  };
}

/** Em que parte do dia de hoje a linha entra, na ordem "o que fazer". */
export type GrupoDoDia = "atrasado" | "agora" | "fazer" | "depois" | "passou";

const ORDEM: GrupoDoDia[] = ["atrasado", "agora", "fazer", "depois", "passou"];
/** Um compromisso que começa dentro disto sobe para junto do "agora". */
export const JANELA_PROXIMO = 120;

/**
 * A lista do dia em ordem de fazer. Em outro dia, a ordem do calendário
 * (compromissos, estudo, tarefas). No dia de hoje (`now` em minutos):
 * o atrasado primeiro; depois o que vale o dia, o prazo e o compromisso em
 * andamento ou que começa nas próximas 2 h; o estudo e as tarefas; os
 * compromissos mais tarde; e por último os que já acabaram (apagados).
 */
export function ordemParaFazer(
  items: CalendarEntry[],
  now: number | null,
): { entry: CalendarEntry; grupo: GrupoDoDia }[] {
  const grupo = (entry: CalendarEntry): GrupoDoDia => {
    if (now === null) return "fazer";
    if (entry.lateFrom && !entry.done) return "atrasado";
    if (entry.kind === "prazo") return "agora";
    if (entry.kind === "compromisso") {
      if (entry.allDay || !entry.time) return "agora";
      const inicio = minutosDe(entry.time)!;
      const fim = Math.max(inicio + 15, minutosDe(entry.endTime) ?? inicio + 60);
      if (fim <= now) return "passou";
      if (inicio <= now + JANELA_PROXIMO) return "agora";
      return "depois";
    }
    return "fazer";
  };
  return items
    .map((entry, index) => ({ entry, grupo: grupo(entry), index }))
    .sort((a, b) => ORDEM.indexOf(a.grupo) - ORDEM.indexOf(b.grupo) || a.index - b.index)
    .map(({ entry, grupo: g }) => ({ entry, grupo: g }));
}
