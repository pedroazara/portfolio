import React, { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { createTask, probeTaskDueDate, taskDueDateSupport, type AdminTask } from "../../../lib/adminToolsService";
import { formatDayMonth } from "../../../lib/painelCalendar";
import { legacyAsTasks, legacyDone, legacyItems, legacyMovedPatch, nextPosition } from "../../../lib/painelTasks";
import { WorkspaceProjectConflictError } from "../../../lib/workspaceProjectsService";
import { useToast } from "../Toast";
import { errorMessage } from "./shared";
import type { ProjectWriter } from "./useProjectWriter";

interface LegacyProps {
  writer: ProjectWriter;
  tasks: AdminTask[];
  datesSupported: boolean;
  today: string;
}

type MovedItem = { sourceId: string; source: "checklist" | "milestone"; taskId: string };

/**
 * O que já virou tarefa numa tentativa que falhou no meio. Fica no
 * localStorage (por projeto, apagado no sucesso), para valer também depois
 * de fechar a aba ou o navegador.
 */
function readMoved(projectId: string): Map<string, MovedItem> {
  try {
    const raw = JSON.parse(localStorage.getItem(`pn-legacy-moved:${projectId}`) ?? "[]") as MovedItem[];
    return new Map(
      (Array.isArray(raw) ? raw : [])
        .filter((item) => item && typeof item.sourceId === "string" && typeof item.taskId === "string")
        .map((item) => [`${item.source}:${item.sourceId}`, item]),
    );
  } catch {
    return new Map();
  }
}

function writeMoved(projectId: string, moved: Map<string, MovedItem>) {
  try {
    const key = `pn-legacy-moved:${projectId}`;
    if (moved.size) localStorage.setItem(key, JSON.stringify([...moved.values()]));
    else localStorage.removeItem(key);
  } catch {
    // Sem localStorage, vale o que está na memória desta tela.
  }
}

/**
 * O checklist e as etapas do acompanhamento antigo: só leitura, recolhidos,
 * com "Mover para tarefas". Cria uma tarefa por item pendente (com a data
 * dele), liga ao projeto e, no mesmo patch, tira os itens do checklist e põe
 * os já feitos numa linha do caderno. Se algo falhar no meio, as tarefas já
 * criadas ficam guardadas no navegador (localStorage) e a próxima tentativa
 * não as cria de novo, mesmo depois de sair do projeto, recarregar ou fechar
 * a aba.
 */
export default function LegacyChecklist({ writer, tasks, datesSupported, today }: LegacyProps) {
  const { project } = writer;
  const onReload = writer.reload;
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"" | "checking" | "moving">("");
  const [error, setError] = useState("");
  const moved = useRef<Map<string, MovedItem> | null>(null);
  if (moved.current === null) moved.current = readMoved(project.id);
  const items = legacyItems(project);
  if (!items.length) return null;

  const moveAll = async () => {
    if (busy) return;
    const store = moved.current!;
    const pendingItems = legacyAsTasks(project);
    const doneItems = legacyDone(project);
    setError("");
    try {
      // A data vai para a coluna se o banco a tem. Antes da sonda responder,
      // "sem coluna" mandaria a data para as notas de vez: espera a resposta.
      let dated = datesSupported;
      if (pendingItems.some((item) => item.due_date)) {
        setBusy("checking");
        dated = await probeTaskDueDate();
        if (taskDueDateSupport() === "unknown") {
          throw new Error("Não deu para confirmar o banco. Tente de novo.");
        }
      }
      setBusy("moving");
      let position = nextPosition(tasks, "todo");
      for (const item of pendingItems) {
        const key = `${item.source}:${item.sourceId}`;
        if (store.has(key)) continue;
        // Já existe no projeto uma tarefa com esse título: liga essa em vez de criar outra.
        const title = item.title.slice(0, 300);
        const existing = tasks.find((task) => project.task_ids.includes(task.id) && task.title.trim() === title.trim());
        if (existing) {
          store.set(key, { sourceId: item.sourceId, source: item.source, taskId: existing.id });
          writeMoved(project.id, store);
          continue;
        }
        const withDate = dated && item.due_date;
        const task = await createTask({
          title,
          status: "todo",
          position: position++,
          notes: item.due_date && !withDate ? `Prazo antigo: ${formatDayMonth(item.due_date, today)}` : null,
          ...(withDate ? { due_date: item.due_date } : {}),
        });
        store.set(key, { sourceId: item.sourceId, source: item.source, taskId: task.id });
        writeMoved(project.id, store);
      }
      // Só o que ainda está no checklist (outra aba pode ter mexido).
      const current = new Set(items.map((item) => `${item.source}:${item.sourceId}`));
      const list = [...store.entries()].filter(([key]) => current.has(key)).map(([, item]) => item);
      try {
        await writer.writeProject((latest) =>
          legacyMovedPatch(latest, list, doneItems, { id: crypto.randomUUID(), created_at: new Date().toISOString() }),
        );
      } catch (cause) {
        // Lê de novo para a próxima tentativa usar a versão nova do projeto.
        await onReload().catch(() => undefined);
        const why =
          cause instanceof WorkspaceProjectConflictError
            ? "porque o projeto mudou em outra aba"
            : `(${errorMessage(cause, "a gravação falhou").replace(/\.$/, "")})`;
        throw new Error(
          `As tarefas foram criadas, mas o checklist não foi atualizado ${why}. Tente de novo; as tarefas não serão duplicadas.`,
        );
      }
      store.clear();
      writeMoved(project.id, store);
      await onReload().catch(() => undefined);
      const parts = [
        list.length ? (list.length === 1 ? "1 item virou tarefa" : `${list.length} itens viraram tarefas`) : "",
        doneItems.length ? (doneItems.length === 1 ? "1 feito foi para o caderno" : `${doneItems.length} feitos foram para o caderno`) : "",
      ].filter(Boolean);
      notify({ message: parts.join(" · ") || "Checklist antigo arrumado" });
    } catch (cause) {
      setError(errorMessage(cause, "Não deu para mover. Tente de novo; o que já virou tarefa não será duplicado."));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="pn-section" aria-labelledby={`pn-legacy-${project.id}`}>
      <h2 id={`pn-legacy-${project.id}`} className="pn-section-title">
        <button type="button" className="pn-disclosure" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <ChevronDown size={16} className="pn-disclosure-icon" aria-hidden="true" />
          Checklist antigo ({items.length})
        </button>
      </h2>
      {open && (
        <>
          <ul className="pn-list pn-legacy">
            {items.map((item) => (
              <li key={`${item.source}:${item.sourceId}`} className="pn-item" data-done={item.status === "done" || undefined}>
                {/* Só leitura: sem círculo, que pareceria uma caixa de marcar. */}
                <div className="pn-item-body">
                  <span className="pn-item-title">
                    {item.status === "done" && (
                      <span className="pn-legacy-done" aria-hidden="true">
                        ✓{" "}
                      </span>
                    )}
                    {item.source === "milestone" ? "Etapa: " : ""}
                    {item.title}
                    {item.status === "done" && <span className="pn-sr-only"> (feito)</span>}
                  </span>
                </div>
                {item.due_date && <span className="pn-item-meta pn-mono">{formatDayMonth(item.due_date, today)}</span>}
              </li>
            ))}
          </ul>
          <div className="pn-legacy-actions">
            <button type="button" className="pn-button" disabled={Boolean(busy)} onClick={() => void moveAll()}>
              {busy === "checking" ? "Verificando…" : busy === "moving" ? "Movendo…" : "Mover para tarefas"}
            </button>
            {items.some((item) => item.status === "done") && (
              <span className="pn-quiet">Os itens feitos vão para o caderno.</span>
            )}
            {!datesSupported && items.some((item) => item.due_date) && (
              <span className="pn-quiet">As datas vão para as notas até o banco ter datas nas tarefas.</span>
            )}
          </div>
          {error && (
            <p role="alert" className="pn-error">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
