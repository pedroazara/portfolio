import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import MarkdownRenderer from "../MarkdownRenderer";
import ItemRow from "./ItemRow";
import DateMenu from "./DateMenu";
import CalendarGrid, { type CalendarView } from "./CalendarGrid";
import NewDayItemDialog from "./NewDayItemDialog";
import QuietLine from "./QuietLine";
import { IdeaField } from "./IdeaCapture";
import { useToast } from "./Toast";
import { useStudyToggle } from "./useStudyToggle";
import { useGoogleAgenda } from "../../hooks/useGoogleAgenda";
import { useStudyPlan } from "../../hooks/useStudyPlan";
import { useDailyTips } from "../../hooks/useDailyTips";
import { useTodayHabits } from "../../hooks/useTodayHabits";
import { useTaskDueDateSupport } from "../../hooks/useTaskDueDateSupport";
import {
  createTask,
  deleteTask,
  updateTask,
  type AdminTask,
} from "../../lib/adminToolsService";
import { kindLabel, shiftDay, todayKey, type DailyUpdate } from "../../lib/dailyUpdates";
import {
  buildCalendar,
  dayAgenda,
  formatDayTitle,
  formatMonth,
  formatRange,
  monthRange,
  studyProgress,
  undatedTasks,
  weekRange,
  type CalendarEntry,
} from "../../lib/painelCalendar";
import {
  dayPhrase,
  lateLabel,
  mergeTasks,
  nextTodoPosition,
  planNotices,
  sapeLine,
  todayTips,
} from "../../lib/painelToday";
import { SAPE_DEFAULT_START } from "../../lib/studyPlan";
import type { AdminWorkspaceProject } from "../../lib/workspaceProjectsService";
import type { AdminHubTab } from "../../lib/adminHubTabs";

interface TodayPageProps {
  tasks: AdminTask[];
  tasksLoading: boolean;
  projects: AdminWorkspaceProject[];
  path: (tab: AdminHubTab) => string;
  onOpenHabits: () => void;
}

/** O dia de hoje em São Paulo, que vira sozinho à meia-noite. */
function useToday(): string {
  const [today, setToday] = useState(() => todayKey());
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayKey()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
}

const parts = (day: string) => day.split("-").map(Number) as [number, number, number];

/**
 * Hoje: a captura, a lista do dia escolhido, o campo de tarefa, a linha
 * discreta, o calendário e as tarefas sem data. Um dia escolhido só: as
 * setas do título, o "Hoje" e um clique na grade o trocam, e a grade
 * acompanha.
 */
export default function TodayPage({ tasks, tasksLoading, projects, path, onOpenHabits }: TodayPageProps) {
  const notify = useToast();
  const today = useToday();
  const [selected, setSelected] = useState(today);
  const [view, setView] = useState<CalendarView>("semana");
  const [eventOpen, setEventOpen] = useState(false);
  const [reading, setReading] = useState<DailyUpdate | null>(null);
  const [undatedOpen, setUndatedOpen] = useState(false);
  const [newTask, setNewTask] = useState("");
  const [busyTasks, setBusyTasks] = useState<Set<string>>(() => new Set());
  const [overrides, setOverrides] = useState<Map<string, AdminTask>>(() => new Map());
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const addingRef = useRef(false);

  // Se o dia virar com a tela aberta no "hoje" de antes, segue para o novo.
  const lastToday = useRef(today);
  useEffect(() => {
    if (lastToday.current === today) return;
    setSelected((current) => (current === lastToday.current ? today : current));
    lastToday.current = today;
  }, [today]);

  const [year, month] = parts(selected);
  const range = useMemo(
    () => (view === "semana" ? weekRange(selected) : monthRange(year, month)),
    [view, selected, year, month],
  );
  const visibleWeek = weekRange(selected).from;

  const google = useGoogleAgenda(range);
  const study = useStudyPlan();
  const studyToggle = useStudyToggle(study, today);
  const tips = useDailyTips();
  const habits = useTodayHabits();
  const datesSupported = useTaskDueDateSupport();

  const allTasks = useMemo(() => mergeTasks(tasks, overrides, removed), [tasks, overrides, removed]);
  const input = useMemo(
    () => ({
      today,
      schedule: study.schedule,
      sessions: study.sessions,
      google: google.events,
      tasks: allTasks,
      projects,
    }),
    [today, study.schedule, study.sessions, google.events, allTasks, projects],
  );
  const agenda = useMemo(() => dayAgenda(input, selected), [input, selected]);
  const days = useMemo(() => buildCalendar(input, range.from, range.to), [input, range]);
  const undated = useMemo(() => (datesSupported ? undatedTasks(allTasks) : []), [datesSupported, allTasks]);
  const progress = useMemo(
    () => (study.schedule.length ? studyProgress(study.schedule, study.sessions, today) : null),
    [study.schedule, study.sessions, today],
  );
  const dayTips = useMemo(() => todayTips(tips.updates, today), [tips.updates, today]);
  const notices = useMemo(() => planNotices(tips.updates), [tips.updates]);

  const isToday = selected === today;
  const phrase = dayPhrase(selected, today);

  // ------------------------------------------------------------ tarefas

  const keep = (task: AdminTask) => setOverrides((current) => new Map(current).set(task.id, task));
  const writeTask = async (id: string, write: () => Promise<void>) => {
    if (busyTasks.has(id)) return;
    setBusyTasks((current) => new Set(current).add(id));
    try {
      await write();
    } catch (err) {
      notify({ message: err instanceof Error ? err.message : "Não deu para salvar. Tente de novo.", tone: "error" });
    } finally {
      setBusyTasks((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };

  const toggleTask = (task: AdminTask) =>
    writeTask(task.id, async () => {
      const previous = task.status;
      const status = previous === "done" ? "todo" : "done";
      keep(await updateTask(task.id, { status }));
      notify({
        message: status === "done" ? "Tarefa feita" : "Tarefa reaberta",
        actions: [
          {
            label: "Desfazer",
            onClick: () => writeTask(task.id, async () => keep(await updateTask(task.id, { status: previous }))),
          },
        ],
      });
    });

  const dateTask = (task: AdminTask, day: string | null) =>
    writeTask(task.id, async () => {
      const previous = task.due_date;
      keep(await updateTask(task.id, { due_date: day }));
      notify({
        message: day ? `Tarefa para ${dayPhrase(day, today)}` : "Tarefa sem data",
        actions: [
          {
            label: "Desfazer",
            onClick: () => writeTask(task.id, async () => keep(await updateTask(task.id, { due_date: previous }))),
          },
        ],
      });
    });

  const createDayTask = async (title: string, day: string) => {
    const task = await createTask({ title, due_date: day, status: "todo", position: nextTodoPosition(allTasks) });
    keep(task);
    notify({
      message: `Tarefa para ${dayPhrase(day, today)}`,
      actions: [
        {
          label: "Desfazer",
          onClick: () =>
            writeTask(task.id, async () => {
              await deleteTask(task.id);
              setRemoved((current) => new Set(current).add(task.id));
            }),
        },
      ],
    });
  };

  const submitNewTask = async (event: React.FormEvent) => {
    event.preventDefault();
    const title = newTask.trim();
    if (!title || addingRef.current) return;
    addingRef.current = true;
    try {
      await createDayTask(title, selected);
      setNewTask("");
    } catch (err) {
      notify({ message: err instanceof Error ? err.message : "Não deu para criar a tarefa.", tone: "error" });
    } finally {
      addingRef.current = false;
    }
  };

  // ------------------------------------------------------------ navegação

  const select = (day: string) => setSelected(day);
  /** Semana ou mês ao lado: a lista vai para hoje se ele estiver lá, senão para o primeiro dia. */
  const shiftRange = (direction: 1 | -1) => {
    let from: string;
    let to: string;
    if (view === "semana") {
      from = shiftDay(weekRange(selected).from, 7 * direction);
      to = shiftDay(from, 6);
    } else {
      const target = new Date(Date.UTC(year, month - 1 + direction, 1));
      from = target.toISOString().slice(0, 10);
      to = shiftDay(new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 1)).toISOString().slice(0, 10), -1);
    }
    setSelected(today >= from && today <= to ? today : from);
  };

  const openUpdate = (update: DailyUpdate) => {
    setReading(update);
    if (!update.read_at) void tips.markRead(update.id);
  };

  // ------------------------------------------------------------ linhas

  const projectHref = (id: string) => `${path("projetos")}?item=${encodeURIComponent(id)}`;
  const taskHref = (id: string) => `${path("ideias")}?item=${encodeURIComponent(id)}`;
  const firstLate = agenda.items.find((entry) => entry.kind === "estudo" && entry.lateFrom);

  const renderEntry = (entry: CalendarEntry) => {
    const ref = entry.ref;
    if (ref.type === "schedule") {
      const late = entry.lateFrom && !entry.done;
      return (
        <ItemRow
          key={entry.key}
          done={entry.done}
          late={Boolean(late)}
          onToggle={() => void studyToggle.toggle(ref.item, ref.sessions)}
          toggleLabel={`${entry.done ? "Desmarcar" : "Concluir"} ${entry.title}`}
          busy={studyToggle.busy.has(ref.item.id)}
          title={entry.title}
          meta={entry.meta}
          sub={
            late ? (
              <>
                {lateLabel(entry.lateFrom!, selected, "estudo")}
                {entry === firstLate && agenda.moreLate > 0 && (
                  <>
                    {" · "}
                    <Link className="pn-link" to={path("estudos")}>
                      +{agenda.moreLate} {agenda.moreLate === 1 ? "atrasada" : "atrasadas"}
                    </Link>
                  </>
                )}
              </>
            ) : undefined
          }
        />
      );
    }
    if (ref.type === "google") {
      const { event } = ref;
      return (
        <ItemRow
          key={entry.key}
          lead={entry.time}
          title={
            event.link ? (
              <a className="pn-item-link" href={event.link} target="_blank" rel="noopener noreferrer">
                {entry.title}
              </a>
            ) : (
              entry.title
            )
          }
          sub={entry.allDay ? "dia inteiro" : undefined}
          meta={entry.meta}
        />
      );
    }
    if (ref.type === "task") {
      const { task } = ref;
      const late = entry.lateFrom && !entry.done;
      return (
        <ItemRow
          key={entry.key}
          done={entry.done}
          late={Boolean(late)}
          onToggle={() => void toggleTask(task)}
          toggleLabel={`${entry.done ? "Desmarcar" : "Concluir"} ${task.title}`}
          busy={busyTasks.has(task.id)}
          title={
            <Link className="pn-item-link" to={taskHref(task.id)}>
              {task.title}
            </Link>
          }
          meta={entry.meta}
          sub={late ? lateLabel(entry.lateFrom!, selected, "tarefa") : !entry.done && task.status === "doing" ? "fazendo" : undefined}
          actions={
            late && datesSupported ? (
              <DateMenu
                today={today}
                weekFrom={visibleWeek}
                value={task.due_date}
                itemLabel={task.title}
                disabled={busyTasks.has(task.id)}
                onPick={(day) => void dateTask(task, day)}
              />
            ) : undefined
          }
        />
      );
    }
    return (
      <ItemRow
        key={entry.key}
        title={
          <Link className="pn-item-link" to={projectHref(ref.project.id)}>
            {entry.title}
          </Link>
        }
      />
    );
  };

  const firstLoad = (tasksLoading && !tasks.length) || (study.loading && !study.schedule.length);
  const empty = !agenda.items.length && !agenda.done.length && !agenda.free;
  const googleNotice =
    google.state === "disconnected" ? (
      <p className="pn-cal-notice">
        Google Agenda desconectado ·{" "}
        <button
          type="button"
          className="pn-link"
          onClick={() =>
            void google.connect().catch((err: unknown) =>
              notify({ message: err instanceof Error ? err.message : "Não deu para conectar", tone: "error" }),
            )
          }
        >
          Conectar
        </button>
      </p>
    ) : google.state === "error" ? (
      <p className="pn-cal-notice">
        Google Agenda não carregou ·{" "}
        <button type="button" className="pn-link" onClick={() => void google.refresh()}>
          Tentar de novo
        </button>
      </p>
    ) : null;

  return (
    <div className="pn-page pn-today">
      <IdeaField shortcutHint />

      <div className="pn-day-head">
        <h1 className="pn-title">{formatDayTitle(selected, today)}</h1>
        <div className="pn-day-nav">
          <button type="button" className="pn-icon-button" aria-label="Dia anterior" onClick={() => select(shiftDay(selected, -1))}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" className="pn-icon-button" aria-label="Próximo dia" onClick={() => select(shiftDay(selected, 1))}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          {!isToday && (
            <button type="button" className="pn-chip-button" onClick={() => select(today)}>
              Hoje
            </button>
          )}
        </div>
      </div>

      <section className="pn-day" aria-label={isToday ? "Lista de hoje" : `Lista de ${formatDayTitle(selected, today)}`}>
        {firstLoad ? (
          <p className="pn-quiet pn-empty">Carregando…</p>
        ) : (
          <>
            {(agenda.free || agenda.items.length > 0 || agenda.done.length > 0) && (
              <ul className="pn-list">
                {agenda.free && (
                  <li className="pn-item pn-item-free">
                    <span className="pn-check pn-check-none" aria-hidden="true" />
                    <span className="pn-item-body pn-quiet">Dia livre</span>
                  </li>
                )}
                {agenda.items.map(renderEntry)}
                {agenda.done.map(renderEntry)}
              </ul>
            )}
            {empty && <p className="pn-quiet pn-empty">{isToday ? "Nada para hoje." : "Nada neste dia."}</p>}
          </>
        )}

        <div className="pn-add-row">
          {datesSupported && (
            <form className="pn-add" onSubmit={(event) => void submitNewTask(event)}>
              <input
                aria-label={`Tarefa para ${phrase}`}
                placeholder={`+ Tarefa para ${phrase}`}
                value={newTask}
                maxLength={240}
                enterKeyHint="done"
                onChange={(event) => setNewTask(event.target.value)}
              />
            </form>
          )}
          <button type="button" className="pn-link pn-add-google" onClick={() => setEventOpen(true)}>
            Criar no Google
          </button>
        </div>
      </section>

      <QuietLine
        tips={dayTips}
        notices={notices}
        onOpen={openUpdate}
        habits={habits.habits.filter((habit) => !habit.archived)}
        habitsDone={habits.done}
        habitsPending={habits.pending}
        onToggleHabit={(id) => void habits.toggle(id)}
        onOpenHabits={onOpenHabits}
        sape={progress && today < SAPE_DEFAULT_START ? sapeLine(progress) : null}
        sapeHref={path("estudos")}
      />

      <CalendarGrid
        view={view}
        onView={setView}
        days={days}
        month={month}
        today={today}
        selected={selected}
        onSelect={select}
        rangeLabel={view === "semana" ? formatRange(range.from, range.to) : formatMonth(year, month)}
        onPrev={() => shiftRange(-1)}
        onNext={() => shiftRange(1)}
        notice={googleNotice}
      />

      {undated.length > 0 && (
        <section className="pn-undated">
          <button
            type="button"
            className="pn-disclosure"
            aria-expanded={undatedOpen}
            onClick={() => setUndatedOpen((open) => !open)}
          >
            <ChevronDown size={16} aria-hidden="true" className="pn-disclosure-icon" />
            Sem data <span className="pn-mono">({undated.length})</span>
          </button>
          {undatedOpen && (
            <ul className="pn-list">
              {undated.map((task) => (
                <ItemRow
                  key={task.id}
                  onToggle={() => void toggleTask(task)}
                  toggleLabel={`Concluir ${task.title}`}
                  busy={busyTasks.has(task.id)}
                  title={
                    <Link className="pn-item-link" to={taskHref(task.id)}>
                      {task.title}
                    </Link>
                  }
                  actions={
                    <DateMenu
                      today={today}
                      weekFrom={visibleWeek}
                      value={null}
                      itemLabel={task.title}
                      disabled={busyTasks.has(task.id)}
                      onPick={(day) => void dateTask(task, day)}
                    />
                  }
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {eventOpen && (
        <NewDayItemDialog
          day={selected}
          onCreateEvent={
            google.state === "connected"
              ? async (event) => {
                  await google.create(event);
                  notify({ message: "Salvo no Google Agenda" });
                }
              : undefined
          }
          onCreateTask={datesSupported ? createDayTask : undefined}
          onClose={() => setEventOpen(false)}
          onOpenedGoogle={() => {
            setEventOpen(false);
            notify({ message: "Abri o Google Agenda numa aba nova" });
          }}
        />
      )}

      {reading && (
        <WorkspaceDialog
          title={reading.kind === "plano" ? "Plano remarcado" : `${kindLabel(reading.kind)}: ${reading.title}`}
          onClose={() => setReading(null)}
        >
          <div className="pn-dialog-body">
            <MarkdownRenderer content={reading.content} className="pn-prose" />
            <div className="pn-dialog-footer">
              {reading.kind === "plano" && (
                <Link className="pn-button" to={path("estudos")} onClick={() => setReading(null)}>
                  Ver o plano
                </Link>
              )}
              <button type="button" className="pn-button" onClick={() => setReading(null)}>
                Fechar
              </button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
}
