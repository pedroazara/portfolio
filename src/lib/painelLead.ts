/**
 * As frases de abertura do painel, em serifa abaixo do título, como o
 * "Textos sobre ciência…" do blog: secas e informativas, geradas do que
 * está na tela. Puras, para testar sem tela.
 */
import type { DayAgenda } from "./painelCalendar";
import { capitalize, countWords, joinPhrase, numberWord } from "./painelDate";

const sentence = (parts: string[]) => `${capitalize(joinPhrase(parts))}.`;

/** Hoje: "Três compromissos, cinco tarefas (uma atrasada) e a sessão 1 da Sapê." */
export function todayLead(agenda: DayAgenda): string {
  const pending = agenda.items;
  const meetings = pending.filter((entry) => entry.kind === "compromisso").length;
  const tasks = pending.filter((entry) => entry.kind === "tarefa");
  const late = tasks.filter((entry) => entry.lateFrom).length + agenda.moreOverdue;
  const taskCount = tasks.length + agenda.moreOverdue + agenda.moreDoing;
  const study = pending
    .filter((entry) => entry.kind === "estudo")
    .map((entry) => `a ${entry.label.toLowerCase()}`);
  const deadlines = pending.filter((entry) => entry.kind === "prazo");

  const parts: string[] = [];
  if (meetings) parts.push(countWords(meetings, "compromisso", "compromissos"));
  if (taskCount) {
    const base = countWords(taskCount, "tarefa", "tarefas", true);
    parts.push(late ? `${base} (${countWords(late, "atrasada", "atrasadas", true)})` : base);
  }
  if (study.length) parts.push(`${joinPhrase(study)} da Sapê`);
  if (deadlines.length === 1) parts.push(`o prazo de ${deadlines[0].title.replace(/^Prazo: /, "")}`);
  else if (deadlines.length > 1) parts.push(countWords(deadlines.length, "prazo", "prazos"));

  if (!parts.length) {
    if (agenda.done.length) return agenda.isToday ? "Tudo feito por hoje." : "Tudo feito neste dia.";
    if (agenda.free) return "Dia livre da Sapê, sem nada marcado.";
    return agenda.isToday ? "Nada marcado para hoje." : "Nada marcado neste dia.";
  }
  const done = agenda.done.length ? ` ${capitalize(countWords(agenda.done.length, "item feito", "itens feitos"))}.` : "";
  return `${sentence(parts)}${done}`;
}

/** Ideias: "Quatro ideias soltas, cinco tarefas a fazer e duas em andamento." */
export function ideasLead(ideas: number, todo: number, doing: number): string {
  const parts: string[] = [];
  parts.push(ideas ? countWords(ideas, "ideia solta", "ideias soltas", true) : "nenhuma ideia solta");
  if (todo) parts.push(countWords(todo, "tarefa a fazer", "tarefas a fazer", true));
  if (doing) parts.push(`${numberWord(doing, true)} em andamento`);
  if (!todo && !doing) parts.push("nenhuma tarefa aberta");
  return sentence(parts);
}

/** Projetos: "Três em andamento, um planejado e um em pausa. Um prazo venceu." */
export function projectsLead(counts: { active: number; planned: number; paused: number; late: number }): string {
  const parts: string[] = [];
  if (counts.active) parts.push(`${numberWord(counts.active)} em andamento`);
  if (counts.planned) parts.push(countWords(counts.planned, "planejado", "planejados"));
  if (counts.paused) parts.push(`${numberWord(counts.paused)} em pausa`);
  if (!parts.length) return "Nenhum projeto aberto.";
  const late = counts.late
    ? ` ${capitalize(countWords(counts.late, "prazo venceu", "prazos venceram"))}.`
    : "";
  return `${sentence(parts)}${late}`;
}

/** Links: "Três links guardados, em quatro marcas." */
export function linksLead(links: number, tags: number): string {
  if (!links) return "Nenhum link guardado.";
  const base = countWords(links, "link guardado", "links guardados");
  return tags ? `${capitalize(base)}, em ${countWords(tags, "marca", "marcas", true)}.` : `${capitalize(base)}.`;
}

/** Rascunhos: "Dois rascunhos; o último mexido ontem." */
export function draftsLead(count: number, lastWhen: string | null): string {
  if (!count) return "Nenhum rascunho.";
  const base = capitalize(countWords(count, "rascunho", "rascunhos"));
  return lastWhen ? `${base}; o último mexido ${lastWhen === "hoje" ? "hoje" : lastWhen}.` : `${base}.`;
}
