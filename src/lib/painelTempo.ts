/**
 * A lista do dia em partes e a linha do tempo dentro dela: o que tem hora
 * vira a própria linha do tempo (régua com as horas e, no dia de hoje, a
 * barra de agora entre os itens), o resto fica num bloco "sem hora". Puro,
 * para testar sem tela.
 */
import type { CalendarEntry } from "./painelCalendar";

/** "14:30" → 870; sem hora, nulo. */
export function minutosDe(hhmm?: string): number | null {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

/** 870 → "14:30". */
export function horaDe(minutos: number): string {
  const m = Math.max(0, Math.min(24 * 60, Math.round(minutos)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Começo e fim de um compromisso, em minutos do dia. */
export interface Horario {
  inicio: number;
  fim: number;
}

/** O horário de um compromisso, ou de uma tarefa com horário reservado (sem fim, uma hora; no mínimo 15 min); nulo no resto. */
export function horarioDe(entry: Pick<CalendarEntry, "kind" | "time" | "endTime" | "allDay">): Horario | null {
  if (entry.allDay) return null;
  const inicio = minutosDe(entry.time);
  if (inicio === null) return null;
  return { inicio, fim: Math.max(inicio + 15, minutosDe(entry.endTime) ?? inicio + 60) };
}

export type EstadoNoTempo = "passou" | "agora" | "vem";

/** Fora do dia de hoje (`now` nulo), tudo "vem": o dia fica legível, nada apagado. */
export function estadoNoTempo(horario: Horario, now: number | null): EstadoNoTempo {
  if (now === null) return "vem";
  if (horario.fim <= now) return "passou";
  return horario.inicio <= now ? "agora" : "vem";
}

export interface ItemComHora extends Horario {
  entry: CalendarEntry;
}

export interface PartesDoDia {
  /** Atrasados (vencidas e sessão atrasada): no topo, antes da linha do tempo. */
  atrasadas: CalendarEntry[];
  /** Dia inteiro (compromisso sem hora, prazo de projeto): no topo da linha do tempo, antes da régua. */
  diaInteiro: CalendarEntry[];
  /** Com hora, em ordem de começo (e de fim): a linha do tempo. */
  comHora: ItemComHora[];
  /** Sem hora: estudo, tarefas a fazer, tarefas em andamento, nessa ordem. */
  semHora: CalendarEntry[];
}

const ordemSemHora = (entry: CalendarEntry) =>
  entry.kind === "estudo" ? 0 : entry.ref.type === "task" && entry.ref.task.status === "doing" ? 2 : 1;

/** Separa os itens a fazer do dia (os feitos ficam à parte, no fim do bloco sem hora). */
export function partesDoDia(items: CalendarEntry[]): PartesDoDia {
  const partes: PartesDoDia = { atrasadas: [], diaInteiro: [], comHora: [], semHora: [] };
  for (const entry of items) {
    const horario = horarioDe(entry);
    // Atrasada, mas com horário reservado: fica na hora dela, com o aviso.
    if (horario) partes.comHora.push({ entry, ...horario });
    else if (entry.lateFrom && !entry.done) partes.atrasadas.push(entry);
    else if (entry.kind === "compromisso" || entry.kind === "prazo") partes.diaInteiro.push(entry);
    else partes.semHora.push(entry);
  }
  partes.comHora.sort((a, b) => a.inicio - b.inicio || a.fim - b.fim);
  partes.semHora = partes.semHora
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => ordemSemHora(a.entry) - ordemSemHora(b.entry) || a.index - b.index)
    .map(({ entry }) => entry);
  return partes;
}

/**
 * Onde a barra de agora fica entre os itens com hora, em frações de trecho:
 * - "antes" do item i: entre a borda de cima dele (o fim do item anterior,
 *   ou o topo da régua) e o ponto dele, na fração do tempo entre o fim do
 *   anterior e o começo dele;
 * - "dentro" do item i: entre o ponto dele e a borda de baixo, na fração do
 *   tempo decorrido (como um progresso). Se o próximo começa antes de ele
 *   acabar, o trecho vai só até o começo do próximo.
 * Antes do primeiro, conta a partir das 06:00 (ou de uma hora antes dele,
 * se ele começa mais cedo); depois do último, a barra fica no fim dele.
 */
export type PosicaoDaBarra = { onde: "antes" | "dentro"; indice: number; fracao: number };

const fracao = (now: number, de: number, ate: number) => (ate <= de ? 1 : Math.min(1, Math.max(0, (now - de) / (ate - de))));

export function posicaoDaBarra(horarios: Horario[], now: number): PosicaoDaBarra | null {
  if (!horarios.length) return null;
  let anterior = Math.min(6 * 60, Math.max(0, horarios[0].inicio - 60));
  for (let indice = 0; indice < horarios.length; indice += 1) {
    const { inicio, fim } = horarios[indice];
    const proximo = horarios[indice + 1]?.inicio;
    const ate = proximo === undefined ? fim : Math.max(inicio, Math.min(fim, proximo));
    if (now < inicio) return { onde: "antes", indice, fracao: fracao(now, anterior, inicio) };
    if (now < ate) return { onde: "dentro", indice, fracao: fracao(now, inicio, ate) };
    anterior = ate;
  }
  return { onde: "dentro", indice: horarios.length - 1, fracao: 1 };
}

/** A geometria de uma linha com hora, em px a partir do topo da linha do tempo. */
export interface GeometriaDaLinha {
  topo: number;
  /** O centro da primeira linha (onde ficam a hora e o ponto na régua). */
  ponto: number;
  base: number;
}

/** A altura da barra, em px, para uma posição e a geometria das linhas. */
export function yDaBarra(posicao: PosicaoDaBarra, linhas: GeometriaDaLinha[]): number {
  const linha = linhas[posicao.indice];
  if (!linha) return 0;
  const [de, ate] =
    posicao.onde === "antes"
      ? [posicao.indice === 0 ? linha.topo : linhas[posicao.indice - 1].base, linha.ponto]
      : [linha.ponto, linha.base];
  return de + (ate - de) * posicao.fracao;
}
