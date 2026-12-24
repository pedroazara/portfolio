import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, FolderPlus, GripVertical } from "lucide-react";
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
import { moveTaskToProject } from "./painel/taskProject";
import { createTask, deleteTask, updateTask, type AdminTask, type TaskStatus } from "../lib/adminToolsService";
import type { AdminWorkspaceProject } from "../lib/workspaceProjectsService";
import { columnTasks, moveTo, nextPosition, planDrop, projectOfTask, recentDone, projectNickname, type TaskMove } from "../lib/painelTasks";
import { dayPhrase, nearDay, nextDaysFrom, wasDay } from "../lib/painelToday";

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
  /** À esquerda da linha acima do quadro (o par "Ideias | Tarefas" no celular). */
  barStart?: React.ReactNode;
  /** Abaixo de 720 px só uma metade aparece: as ideias ou as tarefas. */
  view?: "ideas" | "tasks";
}

/** Para onde o foco vai depois de uma escrita que remonta o cartão. */
type FocusTarget = { id: string; control: "check" | "arrow" } | { id: null; control: "add" };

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
  barStart,
  view = "ideas",
}: TasksBoardProps) {
  const notify = useToast();
  const { tasks, keep, preview, drop } = store;
  // Só o cartão que grava fica apagado (aria-disabled, focável); a trava
  // `writing` continua valendo para o quadro todo (posições).
  const [busyId, setBusyId] = useState<string | null>(null);
  const writing = useRef(false);
  const lastWrite = useRef<Promise<unknown>>(Promise.resolve());
  const focusTarget = useRef<FocusTarget | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<AdminTask | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [dragging, setDragging] = useState<AdminTask | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const appliedRequest = useRef<string | null>(null);
  // Fora do Hoje não há grade: o menu Data oferece os 7 dias depois de amanhã.
  const weekFrom = nextDaysFrom(today);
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

  // Mover de coluna remonta o cartão em outra lista e o foco cairia no body:
  // depois de cada mudança das tarefas, leva o foco aonde a ação pediu.
  useEffect(() => {
    const target = focusTarget.current;
    const root = boardRef.current;
    if (!target || !root) return;
    const element =
      target.id === null
        ? root.querySelector<HTMLElement>('input[aria-label="Nova tarefa"]')
        : root.querySelector<HTMLElement>(`[data-task="${window.CSS.escape(target.id)}"] [data-control="${target.control}"]`);
    if (!element) return;
    focusTarget.current = null;
    element.focus({ preventScroll: false });
  }, [tasks]);

  /** Uma escrita por vez no quadro: o arraste e as setas mexem em posições. */
  const write = async (id: string | null, action: () => Promise<void>) => {
    if (writing.current) return false;
    writing.current = true;
    setBusyId(id);
    const run = (async () => {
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
        setBusyId(null);
        // Um alvo que não apareceu (a escrita falhou e desfez) não vale mais.
        requestAnimationFrame(() => {
          focusTarget.current = null;
        });
      }
    })();
    lastWrite.current = run;
    return run;
  };

  /** O Desfazer espera a escrita em andamento em vez de ser ignorado. */
  const afterWrites = (action: () => void) => {
    void lastWrite.current.then(action, action);
  };

  const saveMoves = (moves: TaskMove[], id: string | null = moves[0]?.id ?? null) =>
    write(id, async () => {
      if (!moves.length) return;
      const undo = preview(moves, tasks);
      const results = await Promise.allSettled(
        moves.map((item) => updateTask(item.id, { status: item.status, position: item.position })),
      );
      const failure = results.find((result) => result.status === "rejected");
      // Numa falha parcial, a tela volta ao de antes e só então recebe o que o
      // banco gravou: ela mostra o estado real, não um que a recarga desmente.
      if (failure) undo();
      for (const result of results) if (result.status === "fulfilled") keep(result.value);
      if (failure?.status === "rejected") throw failure.reason;
    });

  /** Onde o foco fica quando o cartão sai da coluna (vai para Feitas): o vizinho. */
  const neighbourTarget = (task: AdminTask): FocusTarget => {
    const column = columnTasks(tasks, task.status);
    const index = column.findIndex((item) => item.id === task.id);
    const neighbour = column[index + 1] ?? column[index - 1];
    return neighbour ? { id: neighbour.id, control: "check" } : { id: null, control: "add" };
  };

  const move = async (task: AdminTask, status: TaskStatus) => {
    if (writing.current) return;
    const previous: TaskMove = { id: task.id, status: task.status, position: task.position };
    focusTarget.current =
      status === "done" ? neighbourTarget(task) : { id: task.id, control: task.status === "done" ? "check" : "arrow" };
    const saved = await saveMoves([moveTo(tasks, task, status)]);
    if (!saved || (status !== "done" && task.status !== "done")) return;
    notify({
      message: status === "done" ? "Tarefa feita" : "Tarefa reaberta",
      actions: [
        {
          label: "Desfazer",
          onClick: () =>
            afterWrites(() => {
              if (previous.status !== "done") focusTarget.current = { id: task.id, control: "check" };
              void saveMoves([previous]);
            }),
        },
      ],
    });
  };

  const setDate = (task: AdminTask, day: string | null) =>
    write(task.id, async () => {
      const previous = task.due_date;
      keep(await updateTask(task.id, { due_date: day }));
      notify({
        message: day ? `Tarefa para ${dayPhrase(day, today)}` : "Tarefa sem data",
        actions: [
          {
            label: "Desfazer",
            onClick: () =>
              afterWrites(() => void write(task.id, async () => keep(await updateTask(task.id, { due_date: previous })))),
          },
        ],
      });
    });

  const setProject = (task: AdminTask, projectId: string | null) => moveTaskToProject(projects, task.id, projectId);

  const chooseProject = (task: AdminTask, projectId: string | null) =>
    write(task.id, async () => {
      await setProject(task, projectId);
      const name = projects.find((project) => project.id === projectId)?.title;
      notify({ message: name ? `Tarefa em ${name}` : "Tarefa sem projeto" });
    });

  const addTask = (event: React.FormEvent) => {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    void write(null, async () => {
      setNewTitle("");
      let task: AdminTask;
      try {
        task = await createTask({ title, status: "todo", position: nextPosition(tasks, "todo") });
      } catch (cause) {
        setNewTitle((now) => now || title);
        throw cause;
      }
      keep(task);
      notify({
        message: "Tarefa criada",
        actions: [
          {
            label: "Desfazer",
            onClick: () =>
              afterWrites(
                () =>
                  void write(task.id, async () => {
                    await deleteTask(task.id);
                    drop(task.id);
                  }),
              ),
          },
        ],
      });
    });
  };

  const onDragStart = (event: DragStartEvent) =>
    setDragging(tasks.find((task) => task.id === event.active.id) ?? null);
  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null);
    const { active, over } = event;
    if (!over || writing.current) return;
    void saveMoves(planDrop(tasks, String(active.id), String(over.id)), String(active.id));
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
    busyId,
    onOpen: setOpen,
    onMove: (task, status) => void move(task, status),
    onDate: (task, day) => void setDate(task, day),
    onProject: (task, id) => void chooseProject(task, id),
  };

  // "Feitas" fica no cabeçalho do Fazendo, alinhado à direita, e não solto acima do quadro.
  const doneToggle =
    done.length > 0 ? (
      <button
        type="button"
        className="pn-board-done"
        aria-expanded={doneOpen}
        aria-controls={doneOpen ? "pn-done-list" : undefined}
        onClick={() => setDoneOpen((value) => !value)}
      >
        Feitas <span aria-hidden="true">({done.length})</span>
        <ChevronDown size={14} className="pn-disclosure-icon" aria-hidden="true" />
      </button>
    ) : null;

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
      <div className="pn-board-bar" data-view={view}>
        {barStart}
      </div>
      <div className="pn-board" ref={boardRef} data-view={view}>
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
              card={card}
              aside={column.status === "doing" ? doneToggle : undefined}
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

      {done.length > 0 && doneOpen && (
        // Fica com as tarefas: no estreito, some junto com elas na metade Ideias.
        <section id="pn-done-list" className="pn-section pn-done" data-view={view} aria-labelledby="pn-done-title">
          <h2 id="pn-done-title" className="pn-kicker">
            Feitas
            <span className="pn-kicker-aside" aria-hidden="true">
              {done.length}
            </span>
          </h2>
          {(
            <ul className="pn-list">
              {done.map((task) => (
                <li key={task.id} className="pn-item" data-done>
                  <button
                    type="button"
                    className="pn-check"
                    aria-label={`Desmarcar ${task.title}`}
                    aria-pressed
                    aria-disabled={busyId === task.id || undefined}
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
                  {task.due_date && <span className="pn-item-aside pn-mono">{nearDay(task.due_date, today)}</span>}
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
  busyId: string | null;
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
  card,
  footer,
  aside,
}: {
  status: TaskStatus;
  label: string;
  empty: string;
  tasks: AdminTask[];
  card: CardActions;
  footer?: React.ReactNode;
  /** À direita do título da coluna (o "Feitas" do Fazendo). */
  aside?: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `column:${status}` });
  const titleId = `pn-col-${status}`;
  return (
    <section
      className="pn-column pn-column-task"
      aria-labelledby={titleId}
      data-column={status}
      data-over={isOver || undefined}
    >
      <div className="pn-column-head">
        <h2 id={titleId} className="pn-column-title">
          {label}
        </h2>
        <span className="pn-column-count" aria-hidden="true">
          {tasks.length}
        </span>
        {aside}
      </div>
      <SortableContext items={tasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="pn-column-list">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} {...card} />
          ))}
          {tasks.length === 0 && <li className="pn-column-empty"><span>{empty}</span></li>}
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
  busyId,
  onOpen,
  onMove,
  onDate,
  onProject,
}: CardActions & { task: AdminTask }) {
  const busy = busyId === task.id;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: busy,
  });
  const project = projectOfTask(projects, task.id);
  const choices = projects.filter((item) => item.status !== "completed" || item.id === project?.id);
  const late = Boolean(task.due_date && task.due_date < today);
  const dateText = task.due_date ? (late ? wasDay(task.due_date, today) : dayPhrase(task.due_date, today)) : undefined;
  const ariaBusy = busy || undefined;
  // Abre para a esquerda: com a data ao lado, abrir para a direita passaria da tela a 320 px.
  const projectMenu = (content: React.ReactNode, buttonClassName: string) => (
    <Menu
      label={`Projeto de ${task.title}: ${project?.title ?? "nenhum"}`}
      buttonClassName={buttonClassName}
      title={project ? undefined : "Projeto"}
      set={Boolean(project)}
      disabled={busy}
      items={[
        { label: "Sem projeto", checked: !project, onSelect: () => onProject(task, null) },
        ...choices.map((item) => ({
          label: item.title,
          checked: item.id === project?.id,
          onSelect: () => onProject(task, item.id),
        })),
      ]}
    >
      {content}
    </Menu>
  );
  return (
    <li
      ref={setNodeRef}
      className="pn-task"
      data-task={task.id}
      data-status={task.status}
      data-dragging={isDragging || undefined}
      aria-busy={ariaBusy}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button
        type="button"
        className="pn-check"
        data-control="check"
        aria-label={`Concluir ${task.title}`}
        aria-pressed={false}
        aria-disabled={ariaBusy}
        onClick={() => !busy && onMove(task, "done")}
      >
        <span className="pn-check-mark" aria-hidden="true" />
      </button>
      <div className="pn-task-body">
        <button type="button" className="pn-task-title" onClick={() => onOpen(task)}>
          {task.title}
        </button>
        {((datesSupported && task.due_date) || project) && (
          <div className="pn-task-meta">
            {datesSupported && task.due_date && (
              <DateMenu
                today={today}
                weekFrom={weekFrom}
                value={task.due_date}
                itemLabel={task.title}
                display={dateText}
                late={late}
                quiet
                alignStart
                disabled={busy}
                onPick={(day) => onDate(task, day)}
              />
            )}
            {project && projectMenu(<>{projectNickname(project.title)}</>, "pn-meta-button pn-meta-project")}
          </div>
        )}
      </div>
      {/* No canto, ao apontar: Data e Projeto ainda vazios, arrastar e mover. */}
      <div className="pn-task-side">
        {datesSupported && !task.due_date && (
          <DateMenu
            today={today}
            weekFrom={weekFrom}
            value={null}
            itemLabel={task.title}
            icon={<CalendarDays size={15} aria-hidden="true" />}
            disabled={busy}
            onPick={(day) => onDate(task, day)}
          />
        )}
        {!project && choices.length > 0 && projectMenu(<FolderPlus size={15} aria-hidden="true" />, "pn-icon-button")}
        <button
          type="button"
          className="pn-icon-button pn-task-grip"
          {...attributes}
          {...listeners}
          aria-disabled={ariaBusy}
          aria-label={`Arrastar tarefa ${task.title}`}
        >
          <GripVertical size={14} aria-hidden="true" />
        </button>
        {task.status === "todo" ? (
          <button
            type="button"
            className="pn-icon-button"
            title="Avançar"
            data-control="arrow"
            aria-label={`Mover ${task.title} para a próxima coluna`}
            aria-disabled={ariaBusy}
            onClick={() => !busy && onMove(task, "doing")}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="pn-icon-button"
            title="Voltar"
            data-control="arrow"
            aria-label={`Mover ${task.title} para a coluna anterior`}
            aria-disabled={ariaBusy}
            onClick={() => !busy && onMove(task, "todo")}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </li>
  );
}
