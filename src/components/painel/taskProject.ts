import { updateWorkspaceProject, type AdminWorkspaceProject } from "../../lib/workspaceProjectsService";
import { linkTaskPatch, unlinkTaskPatch } from "../../lib/painelTasks";

/**
 * Troca a tarefa de projeto. Liga no novo antes de desligar dos outros: se a
 * segunda escrita falhar, a tarefa fica nos dois por um instante (a tela
 * mostra o primeiro), nunca em nenhum. Tentar de novo termina o serviço,
 * porque desliga de todo projeto que não seja o escolhido. Lança com uma
 * mensagem que diz onde ela ficou.
 */
export async function moveTaskToProject(
  projects: AdminWorkspaceProject[],
  taskId: string,
  projectId: string | null,
): Promise<void> {
  const target = projectId ? projects.find((project) => project.id === projectId) : undefined;
  if (projectId && !target) throw new Error("Esse projeto não existe mais. Recarregue e tente de novo.");
  const others = projects.filter((project) => project.id !== projectId && project.task_ids.includes(taskId));
  if (target && !target.task_ids.includes(taskId)) {
    await updateWorkspaceProject(target.id, linkTaskPatch(target, taskId), target.updated_at);
  }
  for (const other of others) {
    try {
      await updateWorkspaceProject(other.id, unlinkTaskPatch(other, taskId), other.updated_at);
    } catch (cause) {
      if (!target) throw cause;
      const detail = cause instanceof Error && cause.message ? ` ${cause.message}` : "";
      throw new Error(`A tarefa está em ${target.title} e ainda aparece em ${other.title}. Tente de novo.${detail}`);
    }
  }
}
