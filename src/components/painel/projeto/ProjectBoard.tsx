import React, { useState } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import type { AdminTask, TaskStatus } from "../../../lib/adminToolsService";
import { projectColumn, TASK_ORDER } from "../../../lib/painelTasks";
import { EMPTY_COLUMN, NewTask, NowTask, OpenTask, ResultForm, TaskRow, type TaskScope } from "./TaskParts";
import { COLUMN_LABEL } from "./useTaskActions";

const DONE_SHOWN = 6;

/**
 * O quadro do projeto. Com o mouse, arrasta o cartão inteiro; no toque e no
 * teclado, o cartão aberto tem "Mover para". A ordem dentro da coluna é a do
 * projeto (por data), então só a coluna que vai receber se acende: uma marca
 * entre cartões prometeria um lugar que ele não teria.
 */
export default function ProjectBoard({ scope, onClose }: { scope: TaskScope; onClose: () => void }) {
  const { writer, actions } = scope;
  const [column, setColumn] = useState<TaskStatus>("doing");
  const [dragging, setDragging] = useState<AdminTask | null>(null);
  const [allDone, setAllDone] = useState(false);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
  const columns = TASK_ORDER.map((status) => ({ status, tasks: projectColumn(writer.project, actions.tasks, status) }));

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    const task = actions.tasks.find((item) => item.id === active.id);
    if (task && over) void actions.move(task, over.id as TaskStatus);
  };

  return (
    <section className="pn-cad-board" aria-label="Quadro">
      <div className="pn-cad-board-bar">
        <div className="pn-cad-move pn-cad-tabs" role="group" aria-label="Coluna">
          {columns.map(({ status, tasks }) => (
            <button key={status} type="button" aria-pressed={column === status} onClick={() => setColumn(status)}>
              {COLUMN_LABEL[status]} {tasks.length}
            </button>
          ))}
        </div>
        <button type="button" className="pn-link" data-board-toggle onClick={onClose}>
          Fechar quadro
        </button>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={({ active }) => setDragging(actions.tasks.find((task) => task.id === active.id) ?? null)}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        <div className="pn-cad-columns">
          {columns.map(({ status, tasks }) => (
            <Column key={status} status={status} count={tasks.length} current={column === status} from={dragging?.status}>
              {status === "todo" && <NewTask scope={scope} />}
              <ul>
                {(status === "done" && !allDone ? tasks.slice(0, DONE_SHOWN) : tasks).map((task, index) => (
                  <Card key={task.id} task={task} now={status === "doing" && index === 0} scope={scope} />
                ))}
              </ul>
              {!tasks.length && <p className="pn-quiet">{EMPTY_COLUMN[status]}</p>}
              {status === "done" && tasks.length > DONE_SHOWN && (
                <button type="button" className="pn-link" onClick={() => setAllDone((value) => !value)}>
                  {allDone ? "Mostrar só as últimas" : `Ver mais ${tasks.length - DONE_SHOWN}`}
                </button>
              )}
            </Column>
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging && <div className="pn-cad-card pn-cad-ghost">{dragging.title}</div>}
        </DragOverlay>
      </DndContext>
    </section>
  );
}

interface ColumnProps {
  key?: React.Key;
  status: TaskStatus;
  count: number;
  current: boolean;
  from?: TaskStatus;
  children: React.ReactNode;
}

function Column({ status, count, current, from, children }: ColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section
      ref={setNodeRef}
      className="pn-cad-column"
      aria-label={COLUMN_LABEL[status]}
      data-current={current || undefined}
      data-over={(isOver && from !== status) || undefined}
    >
      <h2>
        {COLUMN_LABEL[status]} <span className="pn-mono" aria-hidden="true">{count}</span>
      </h2>
      {children}
    </section>
  );
}

interface CardProps {
  key?: React.Key;
  task: AdminTask;
  now: boolean;
  scope: TaskScope;
}

function Card({ task, now, scope }: CardProps) {
  const { actions } = scope;
  const open = actions.openId === task.id;
  const asking = task.status === "done" && actions.results[task.id] !== undefined;
  // Aberto ou respondendo, o cartão não arrasta: marcar um texto com o mouse começaria um arraste.
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: task.id, disabled: open || asking });
  return (
    <li
      ref={setNodeRef}
      className="pn-cad-card"
      data-task={task.id}
      data-open={open || undefined}
      data-now={(now && !open) || undefined}
      data-status={task.status}
      data-dragging={isDragging || undefined}
      {...listeners}
    >
      {open ? <OpenTask key={task.id} task={task} scope={scope} /> : now ? <NowTask task={task} scope={scope} /> : <TaskRow task={task} scope={scope} />}
      {asking && !open && <ResultForm task={task} actions={actions} short />}
    </li>
  );
}
