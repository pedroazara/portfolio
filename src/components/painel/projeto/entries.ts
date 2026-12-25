import type { WorkspaceProjectUpdate } from "../../../lib/workspaceProjectsService";

export type EntryKind = WorkspaceProjectUpdate["kind"];

export const KINDS: { value: EntryKind; label: string; placeholder: string; saved: string }[] = [
  { value: "progress", label: "Registro", placeholder: "O que aconteceu?", saved: "Registro guardado" },
  { value: "decision", label: "Decisão", placeholder: "O que você decidiu?", saved: "Decisão guardada" },
  { value: "blocker", label: "Impedimento", placeholder: "O que está travando?", saved: "Impedimento guardado" },
];
export const kindOf = (kind: EntryKind) => KINDS.find((item) => item.value === kind)!;

/** Mais novo primeiro; no empate, o que foi gravado por último. */
export function newestFirst(updates: WorkspaceProjectUpdate[] = []): WorkspaceProjectUpdate[] {
  return updates
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => Date.parse(b.entry.created_at) - Date.parse(a.entry.created_at) || b.index - a.index)
    .map(({ entry }) => entry);
}

/** O resultado de uma tarefa é guardado como "Título: resultado"; a tela mostra os dois separados. */
export function splitResult(entry: WorkspaceProjectUpdate): { task?: string; body: string } {
  const prefix = entry.task_title ? `${entry.task_title}: ` : "";
  return prefix && entry.body.startsWith(prefix)
    ? { task: entry.task_title, body: entry.body.slice(prefix.length) }
    : { body: entry.body };
}

/** As linhas do Histórico: tudo, menos a frase grande e o que ainda trava o projeto (já estão na folha). */
export function pastEntries(updates: WorkspaceProjectUpdate[] = []): WorkspaceProjectUpdate[] {
  return newestFirst(updates).filter((entry, index) => index > 0 && !(entry.kind === "blocker" && !entry.resolved));
}

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

/** A busca olha todos os registros, inclusive os que estão na folha. */
export function searchEntries(updates: WorkspaceProjectUpdate[] = [], query: string): WorkspaceProjectUpdate[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return newestFirst(updates).filter((entry) => words.every((word) => fold(entry.body).includes(word)));
}
