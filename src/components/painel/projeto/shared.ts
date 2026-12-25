import type { ProjectStatus } from "../../../lib/workspaceProjectsService";

export const STATUSES: { value: ProjectStatus; label: string }[] = [
  { value: "active", label: "Em andamento" },
  { value: "planned", label: "Planejado" },
  { value: "paused", label: "Em pausa" },
  { value: "completed", label: "Concluído" },
];
export const statusLabel = (status: ProjectStatus) => STATUSES.find((item) => item.value === status)?.label ?? "";

export function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

/** O endereço, se for http ou https. */
export function referenceUrl(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}
