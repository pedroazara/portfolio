import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, GripVertical } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import DateMenu from "./painel/DateMenu";
import Menu from "./painel/Menu";
import TaskDialog from "./painel/TaskDialog";
import { useToast } from "./painel/Toast";
import type { useTaskOverrides } from "./painel/useTaskOverrides";
import { createTask, updateTask, type AdminTask, type TaskStatus } from "../lib/adminToolsService";
import { updateWorkspaceProject, type AdminWorkspaceProject } from "../lib/workspaceProjectsService";
import {
  columnTasks,
  linkTaskPatch,
  moveTo,
  nextPosition,
  planDrop,
  projectOfTask,
  recentDone,
  unlinkTaskPatch,
  type TaskMove,
} from "../lib/painelTasks";
import { formatShortDay, weekRange } from "../lib/painelCalendar";
import { dayPhrase } from "../lib/painelToday";

export type TaskStore = ReturnType<typeof useTaskOverrides>;

const COLUMNS: { status: Exclude<TaskStatus, "done">; label: string; empty: string }[] = [
  { status: "todo", label: "A fazer", empty: "Nada a fazer." },
  { status: "doing", label: "Fazendo", empty: "Nada em andamento." },
];

interface TasksBoardProps {
  store: TaskStore;
  loading: boolean;
  error?: string;
  onRetry?: () => void;
  projects: AdminWorkspaceProject[];
  today: string;
  datesSupported: boolean;
  /** `?item=` pedido: abre o diálogo da tarefa assim que ela carregar. */
  requestedId?: string | null;
  onRequestedClosed?: () => void;
  /** A coluna Ideias, desenhada antes das colunas de tarefa. */
  ideasColumn?: React.ReactNode;
}

/**
 * Quadro A fazer · Fazendo, com Feitas recolhida embaixo. Mudar de coluna:
 * a seta do cartão, o ○ para concluir, ou arrastar pela alça. Arrastar só
 * renumera as duas colunas abertas (ver `planDrop`).
 */
export default function TasksBoard({
  store,
  loading,
  error,
  onRetry,
  projects,
  today,
  datesSupported,
  requestedId,
  onRequestedClosed,
  ideasColumn,
}: TasksBoardProps) {
  const notify = useToast();
  const { tasks, keep, preview, drop } = store;
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const [open, setOpen] = useState<AdminTask | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [dragging, setDragging] = useState<AdminTask | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const appliedRequest = useRef<string | null>(null);
  const weekFrom = weekRange(today).from;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    if (!requestedId) {
      appliedRequest.current = null;
      return;
    }
    if (appliedRequest.current === requestedId) return;
    const task = tasks.find((item) => item.id === requestedId);
    if (!task) return;
    appliedRequest.current = requestedId;
    setOpen(task);
  }, [requestedId, tasks]);

  /** Uma escrita por vez no quadro: o arraste e as setas mexem em posições. */
  const write = async (action: () => Promise<void>) => {
    if (writing.current) return false;
    writing.current = true;
    setBusy(true);
    try {
      await action();
      return true;
    } catch (cause) {
      notify({
        message: cause instanceof Error && cause.message ? cause.message : "Não deu para salvar. Tente de novo.",
        tone: "error",
      });
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  const saveMoves = (moves: TaskMove[]) =>
    write(async () => {
      if (!moves.length) return;
      const undo = preview(moves, tasks);
      const results = await Promise.allSettled(
        moves.map((item) => updateTask(item.id, { status: item.status, position: item.position })),
      );
      for (const result of results) if (result.status === "fulfilled") keep(result.value);
      const failure = results.find((result) => result.status === "rejected");
      if (failure?.status === "rejected") {
        undo();
        throw failure.reason;
      }
    });

  const move = async (task: AdminTask, status: TaskStatus) => {
    const previous: TaskMove = { id: task.id, status: task.status, position: task.position };
    const saved = await saveMoves([moveTo(tasks, task, status)]);
    if (!saved || (status !== "done" && task.status !== "done")) return;
    notify({
      message: status === "done" ? "Tarefa feita" : "Tarefa reaberta",
      actions: [{ label: "Desfazer", onClick: () => void saveMoves([previous]) }],
    });
  };

  const setDate = (task: AdminTask, day: string | null) =>
    write(async () => {
      const previous = task.due_date;
      keep(await updateTask(task.id, { due_date: day }));
      notify({
        message: day ? `Tarefa para ${dayPhrase(day, today)}` : "Tarefa sem data",
        actions: [
          {
            label: "Desfazer",
            onClick: () => void write(async () => keep(await updateTask(task.id, { due_date: previous }))),
          },
        ],
      });
    });

  /** Tira do projeto atual (se houver) e liga ao novo. Lança se não der. */
  const setProject = async (task: AdminTask, projectId: string | null) => {
    const current = projectOfTask(projects, task.id);
    if ((current?.id ?? null) === projectId) return;
    if (current) await updateWorkspaceProject(current.id, unlinkTaskPatch(current, task.id), current.updated_at);
    const target = projectId ? projects.find((project) => project.id === projectId) : undefined;
    if (target) await updateWorkspaceProject(target.id, linkTaskPatch(target, task.id), target.updated_at);
  };

  const chooseProject = (task: AdminTask, projectId: string | null) =>
    write(async () => {
      await setProject(task, projectId);
      const name = projects.find((project) => project.id === projectId)?.title;
      notify({ message: name ? `Tarefa em ${name}` : "Tarefa sem projeto" });
    });

  const addTask = (event: React.FormEvent) => {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    void write(async () => {
      setNewTitle("");
      try {
        keep(await createTask({ title, status: "todo", position: nextPosition(tasks, "todo") }));
      } catch (cause) {
        setNewTitle((now) => now || title);
        throw cause;
      }
    });
  };

  const onDragStart = (event: DragStartEvent) =>
    setDragging(tasks.find((task) => task.id === event.active.id) ?? null);
  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null);
    const { active, over } = event;
    if (!over || writing.current) return;
    void saveMoves(planDrop(tasks, String(active.id), String(over.id)));
  };

  const closeDialog = () => {
    setOpen(null);
    if (requestedId) onRequestedClosed?.();
  };

  const done = recentDone(tasks);
  const card: CardActions = {
    projects,
    today,
    weekFrom,
    datesSupported,
    disabled: busy,
    onOpen: setOpen,
    onMove: (task, status) => void move(task, status),
    onDate: (task, day) => void setDate(task, day),
    onProject: (task, id) => void chooseProject(task, id),
  };

  return (
    <>
      {error && (
        <div role="alert" className="pn-alert">
          <span>{error}</span>
          {onRetry && (
            <button type="button" className="pn-link" onClick={onRetry}>
              Tentar de novo
            </button>
          )}
        </div>
      )}
      <div className="pn-board">
        {ideasColumn}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => setDragging(null)}
          accessibility={{
            screenReaderInstructions: {
              draggable:
                "Para mover uma tarefa, pressione espaço, use as setas e pressione espaço novamente para soltar. Pressione Escape para cancelar.",
            },
          }}
        >
          {COLUMNS.map((column) => (
            <Column
              key={column.status}
              status={column.status}
              label={column.label}
              empty={loading ? "Carregando…" : column.empty}
              tasks={columnTasks(tasks, column.status)}
              disabled={busy}
              card={card}
              footer={
                column.status === "todo" && (
                  <form className="pn-add pn-board-add" onSubmit={addTask}>
                    <input
                      aria-label="Nova tarefa"
                      placeholder="+ Tarefa"
                      maxLength={300}
                      value={newTitle}
                      onChange={(event) => setNewTitle(event.target.value)}
                    />
                  </form>
                )
              }
            />
          ))}
          <DragOverlay>
            {dragging && <div className="pn-task-overlay">{dragging.title}</div>}
          </DragOverlay>
        </DndContext>
      </div>

      {done.length > 0 && (
        <section className="pn-section pn-done" aria-labelledby="pn-done-title">
          <h2 id="pn-done-title" className="pn-section-title">
            <button
              type="button"
              className="pn-disclosure"
              aria-expanded={doneOpen}
              onClick={() => setDoneOpen((value) => !value)}
            >
              <ChevronDown size={16} className="pn-disclosure-icon" aria-hidden="true" />
              Feitas
            </button>
          </h2>
          {doneOpen && (
            <ul className="pn-list">
              {done.map((task) => (
                <li key={task.id} className="pn-item" data-done>
                  <button
                    type="button"
                    className="pn-check"
                    aria-label={`Desmarcar ${task.title}`}
                    aria-pressed
                    disabled={busy}
                    onClick={() => void move(task, "todo")}
                  >
                    <span className="pn-check-mark" aria-hidden="true">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  </button>
                  <div className="pn-item-body">
                    <button type="button" className="pn-task-title" onClick={() => setOpen(task)}>
                      {task.title}
                    </button>
                  </div>
                  {task.due_date && <span className="pn-item-meta pn-mono">{formatShortDay(task.due_date)}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {open && (
        <TaskDialog
          task={tasks.find((task) => task.id === open.id) ?? open}
          projects={projects}
          datesSupported={datesSupported}
          onClose={closeDialog}
          onSaved={keep}
          onDeleted={(task) => {
            drop(task.id);
            notify({ message: "Tarefa excluída" });
          }}
          onProject={setProject}
        />
      )}
    </>
  );
}

interface CardActions {
  projects: AdminWorkspaceProject[];
  today: string;
  weekFrom: string;
  datesSupported: boolean;
  disabled: boolean;
  onOpen: (task: AdminTask) => void;
  onMove: (task: AdminTask, status: TaskStatus) => void;
  onDate: (task: AdminTask, day: string | null) => void;
  onProject: (task: AdminTask, projectId: string | null) => void;
}

function Column({
  status,
  label,
  empty,
  tasks,
  disabled,
  card,
  footer,
}: {
  status: TaskStatus;
  label: string;
  empty: string;
  tasks: AdminTask[];
  disabled: boolean;
  card: CardActions;
  footer?: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `column:${status}`, disabled });
  const titleId = `pn-col-${status}`;
  return (
    <section className="pn-column" aria-labelledby={titleId} data-over={isOver || undefined}>
      <h2 id={titleId} className="pn-column-title">
        {label}
      </h2>
      <SortableContext items={tasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="pn-column-list">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} {...card} />
          ))}
          {tasks.length === 0 && <li className="pn-column-empty">{empty}</li>}
        </ul>
      </SortableContext>
      {footer}
    </section>
  );
}

function TaskCard({
  task,
  projects,
  today,
  weekFrom,
  datesSupported,
  disabled,
  onOpen,
  onMove,
  onDate,
  onProject,
}: CardActions & { task: AdminTask }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, disabled });
  const project = projectOfTask(projects, task.id);
  const choices = projects.filter((item) => item.status !== "completed" || item.id === project?.id);
  const late = Boolean(task.due_date && task.due_date < today);
  const dateText = task.due_date
    ? late
      ? `era de ${formatShortDay(task.due_date)}`
      : dayPhrase(task.due_date, today)
    : undefined;
  return (
    <li
      ref={setNodeRef}
      className="pn-task"
      data-dragging={isDragging || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button
        type="button"
        className="pn-check"
        aria-label={`Concluir ${task.title}`}
        aria-pressed={false}
        disabled={disabled}
        onClick={() => onMove(task, "done")}
      >
        <span className="pn-check-mark" aria-hidden="true" />
      </button>
      <div className="pn-task-body">
        <button type="button" className="pn-task-title" onClick={() => onOpen(task)}>
          {task.title}
        </button>
        {(datesSupported || choices.length > 0) && (
          <div className="pn-task-meta">
            {datesSupported && (
              <DateMenu
                today={today}
                weekFrom={weekFrom}
                value={task.due_date}
                itemLabel={task.title}
                display={dateText}
                late={late}
                quiet
                alignStart
                disabled={disabled}
                onPick={(day) => onDate(task, day)}
              />
            )}
            {choices.length > 0 && (
              <Menu
                label={`Projeto de ${task.title}: ${project?.title ?? "nenhum"}`}
                buttonClassName="pn-meta-button"
                alignStart
                disabled={disabled}
                items={[
                  { label: "Sem projeto", checked: !project, onSelect: () => onProject(task, null) },
                  ...choices.map((item) => ({
                    label: item.title,
                    checked: item.id === project?.id,
                    onSelect: () => onProject(task, item.id),
                  })),
                ]}
              >
                {project?.title ?? "Projeto"}
              </Menu>
            )}
          </div>
        )}
      </div>
      <div className="pn-task-side">
        <button
          type="button"
          className="pn-icon-button pn-task-grip"
          {...attributes}
          {...listeners}
          disabled={disabled}
          aria-label={`Arrastar tarefa ${task.title}`}
        >
          <GripVertical size={14} aria-hidden="true" />
        </button>
        {task.status === "todo" ? (
          <button
            type="button"
            className="pn-icon-button"
            title="Avançar"
            aria-label={`Mover ${task.title} para a próxima coluna`}
            disabled={disabled}
            onClick={() => onMove(task, "doing")}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="pn-icon-button"
            title="Voltar"
            aria-label={`Mover ${task.title} para a coluna anterior`}
            disabled={disabled}
            onClick={() => onMove(task, "todo")}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </li>
  );
}
