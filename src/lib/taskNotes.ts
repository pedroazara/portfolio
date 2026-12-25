/**
 * As notas de uma tarefa são texto livre. Dentro delas, uma linha
 * "- [ ] texto" é um passo e uma linha só com um endereço é um link.
 * Regra de ouro: mudar um passo ou um link mexe só naquela linha; o resto
 * das notas fica byte a byte como estava.
 */

export interface NoteLine {
  index: number;
  text: string;
  kind: "text" | "step" | "link";
  /** O texto do passo, sem a caixa. */
  label: string;
  done: boolean;
}

const STEP = /^(\s*- \[)([ xX])(\] ?)([^\n]*)$/;
const LINK = /^\s*https?:\/\/\S+\s*$/i;

export const isLink = (text: string) => LINK.test(text);

export function noteLines(notes: string | null): NoteLine[] {
  if (!notes) return [];
  return notes.split("\n").map((text, index) => {
    const step = text.match(STEP);
    if (step && step[4].trim()) return { index, text, kind: "step", label: step[4].trim(), done: step[2] !== " " };
    return { index, text, kind: LINK.test(text) ? "link" : "text", label: text.trim(), done: false };
  });
}

export const noteSteps = (notes: string | null) => noteLines(notes).filter((line) => line.kind === "step");

const clean = (text: string) => (text.trim() ? text.replace(/\s+$/, "") : null);

/**
 * As notas em duas partes: o que ele escreve à mão e a lista de passos e
 * links. Se houver texto entre os passos ("Montagem:" antes de um grupo),
 * separar tiraria o sentido: nesse caso tudo fica no campo de texto.
 */
export function splitNotes(notes: string | null): { text: string; tail: string; lines: NoteLine[] } {
  const lines = noteLines(notes);
  const first = lines.findIndex((line) => line.kind !== "text");
  if (first < 0) return { text: notes ?? "", tail: "", lines: [] };
  const rest = lines.slice(first);
  if (rest.some((line) => line.kind === "text" && line.text.trim())) return { text: notes ?? "", tail: "", lines: [] };
  const raw = notes!.split("\n");
  return {
    text: raw.slice(0, first).join("\n").replace(/\s+$/, ""),
    tail: raw.slice(first).join("\n"),
    lines: rest.filter((line) => line.kind !== "text"),
  };
}

/**
 * Troca só a parte escrita à mão. `before` é essa parte como estava na última
 * gravação: tudo o que vem depois dela nas notas atuais fica intacto, mesmo
 * que um passo tenha entrado ou mudado enquanto ele escrevia.
 */
export function replaceText(notes: string | null, before: string, text: string): string | null {
  const next = clean(text);
  if ((clean(before) ?? "") === (next ?? "")) return notes;
  const tail = afterText(notes, before);
  return tail ? (next === null ? tail : `${next}\n${tail}`) : next;
}

/** O que há nas notas depois do texto escrito à mão. */
function afterText(notes: string | null, before: string): string {
  const all = notes ?? "";
  const head = clean(before) ?? "";
  if (!head) return all.trim() ? all : "";
  const rest = all.slice(head.length);
  // Outra sessão mudou o texto: vale o que ele está escrevendo agora, e os passos ficam.
  if (!all.startsWith(head) || !/^[^\S\n]*(\n|$)/.test(rest)) return splitNotes(notes).tail;
  return rest.trim() ? rest.replace(/^\s*\n/, "") : "";
}

/** Acha a linha pelo lugar e pelo texto: se as notas mudaram no meio, procura o mesmo texto. */
function locate(raw: string[], line: Pick<NoteLine, "index" | "text">): number {
  return raw[line.index] === line.text ? line.index : raw.indexOf(line.text);
}

/** Marca ou desmarca um passo. Se ele não existe mais, devolve as notas como estão. */
export function toggleStep(notes: string | null, line: Pick<NoteLine, "index" | "text">): string | null {
  const raw = (notes ?? "").split("\n");
  const index = locate(raw, line);
  if (index < 0 || !STEP.test(raw[index])) return notes;
  raw[index] = raw[index].replace(STEP, (_all, open, mark, close, label) => `${open}${mark === " " ? "x" : " "}${close}${label}`);
  return raw.join("\n");
}

export function removeLine(notes: string | null, line: Pick<NoteLine, "index" | "text">): string | null {
  const raw = (notes ?? "").split("\n");
  const index = locate(raw, line);
  if (index < 0) return notes;
  raw.splice(index, 1);
  return raw.join("\n").trim() ? raw.join("\n") : null;
}

/** Um passo novo entra depois do último passo; um endereço, no fim. */
export function addLine(notes: string | null, value: string): string | null {
  const text = value.trim().replace(/\s*\n\s*/g, " ");
  if (!text) return notes;
  const entry = isLink(text) ? text : `- [ ] ${text}`;
  if (!notes?.trim()) return entry;
  const raw = notes.replace(/\s+$/, "").split("\n");
  const last = isLink(text) ? undefined : noteSteps(raw.join("\n")).at(-1);
  if (last) raw.splice(last.index + 1, 0, entry);
  else {
    // Sem passos ainda, mas com links no fim: o passo fica antes deles.
    const { tail, lines } = splitNotes(raw.join("\n"));
    if (!isLink(text) && lines.length) raw.splice(raw.length - tail.split("\n").length, 0, entry);
    else raw.push(entry);
  }
  return raw.join("\n");
}
