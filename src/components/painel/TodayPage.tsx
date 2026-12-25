import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarPlus, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import MarkdownRenderer from "../MarkdownRenderer";
import ItemRow from "./ItemRow";
import DateMenu from "./DateMenu";
import CalendarGrid, { CalendarBar, type CalendarView } from "./CalendarGrid";
import Trilhos from "./Trilhos";
import LinhaDoTempo from "./LinhaDoTempo";
import MapaSemanas from "./MapaSemanas";
import Lead from "./Lead";
import NewDayItemDialog from "./NewDayItemDialog";
import QuietLine from "./QuietLine";
import TaskDialog from "./TaskDialog";
import { moveTaskToProject } from "./taskProject";
import { IdeaField } from "./IdeaCapture";
import { doneToast } from "./doneToast";
import { useToast } from "./Toast";
import { useStudyToggle } from "./useStudyToggle";
import { useToday } from "./useToday";
import { useFocusRescue } from "./useFocusRescue";
import { useTaskOverrides } from "./useTaskOverrides";
import { useGoogleAgenda } from "../../hooks/useGoogleAgenda";
import type { StudyPlanState } from "../../hooks/useStudyPlan";
import type { DailyTipsState } from "../../hooks/useDailyTips";
import type { TodayHabitsState } from "../../hooks/useTodayHabits";
import { useTaskDueDateSupport } from "../../hooks/useTaskDueDateSupport";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import {
  createTask,
  deleteTask,
  updateTask,
  type AdminTask,
} from "../../lib/adminToolsService";
import { kindLabel, shiftDay, type DailyUpdate } from "../../lib/dailyUpdates";
import {
  buildCalendar,
  dayAgenda,
  formatDayTitle,
  formatDuration,
  formatMonth,
  formatRange,
  formatShortDay,
  monthRange,
  shiftRangeFrom,
  studyProgress,
  undatedTasks,
  weekRange,
  type CalendarEntry,
} from "../../lib/painelCalendar";
import { eventUrl } from "../../lib/freeSlots";
import type { LiveEvent } from "../../lib/googleAgendaService";
import { formatarData, isoWeek } from "../../lib/painelDate";
import { todayLead } from "../../lib/painelLead";
import { partesDoDia, type EstadoNoTempo } from "../../lib/painelTempo";
import { dueLabel, projectNickname } from "../../lib/painelTasks";
import {
  dayPhrase,
  lateLabel,
  nextTodoPosition,
  planNotices,
  sapeLine,
  todayTips,
} from "../../lib/painelToday";
import { SAPE_DEFAULT_START, scheduleOverview } from "../../lib/studyPlan";
import type { SideDeadline } from "./QuietLine";
import type { AdminWorkspaceProject } from "../../lib/workspaceProjectsService";
import type { AdminHubTab } from "../../lib/adminHubTabs";

interface TodayPageProps {
  tasks: AdminTask[];
  tasksLoading: boolean;
  /** Erro ao carregar as tarefas: o Hoje não pode dizer "Nada para hoje." nesse caso. */
  tasksError: string;
  onRetryTasks: () => void;
  projects: AdminWorkspaceProject[];
  path: (tab: AdminHubTab) => string;
  onOpenHabits: () => void;
  /** Ficam no casco, para o Hoje não recomeçar do zero a cada troca de tela. */
  study: StudyPlanState;
  tips: DailyTipsState;
  habits: TodayHabitsState;
}

const parts = (day: string) => day.split("-").map(Number) as [number, number, number];

const dayNumber = (day: string) => {
  const [y, m, d] = parts(day);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** "hoje", "amanhã", "ontem", "em 5 dias", "há 3 dias": o sobretítulo do dia. */
function relativeDay(day: string, today: string): string {
  const diff = dayNumber(day) - dayNumber(today);
  if (diff === 0) return "hoje";
  if (diff === 1) return "amanhã";
  if (diff === -1) return "ontem";
  return diff > 0 ? `em ${diff} dias` : `há ${-diff} dias`;
}

/**
 * Hoje: o título do dia com a frase de abertura, a captura e a semana em
 * trilhos — o dia aberto é a lista do dia: as atrasadas, a linha do tempo
 * (o que tem hora, com a barra de agora) e o que não tem hora.
 * Embaixo, o mapa das semanas (feito e por vir), as tarefas sem data e a
 * coluna de Estudo, Hábitos, Prazos e Dicas. "Mês" troca os trilhos pela
 * grade do mês em palavras, com a lista ao lado. Um dia escolhido só: as
 * setas do título, o "Hoje", os trilhos, o mês e o mapa o trocam.
 */
export default function TodayPage({
  tasks,
  tasksLoading,
  tasksError,
  onRetryTasks,
  projects,
  path,
  onOpenHabits,
  study,
  tips,
  habits,
}: TodayPageProps) {
  const notify = useToast();
  const today = useToday();
  const reduced = usePrefersReducedMotion();
  const [selected, setSelected] = useState(today);
  const [view, setView] = useState<CalendarView>("semana");
  const [eventOpen, setEventOpen] = useState(false);
  const [reading, setReading] = useState<DailyUpdate[] | null>(null);
  // Sem data: aberto por padrão quando é curto (até 5); depois, como a pessoa deixou.
  const [undatedChoice, setUndatedOpen] = useState<boolean | null>(null);
  const [newTask, setNewTask] = useState("");
  const [openTask, setOpenTask] = useState<AdminTask | null>(null);
  const [movingLate, setMovingLate] = useState(false);
  const [busyTasks, setBusyTasks] = useState<Set<string>>(() => new Set());
  const addingRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const fromGrid = useRef(false);
  useFocusRescue(rootRef);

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
  const studyToggle = useStudyToggle(study, today);
  const datesSupported = useTaskDueDateSupport();
  const { tasks: allTasks, keep, drop } = useTaskOverrides(tasks);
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
  // A que já está na lista do dia pelo horário reservado não se repete embaixo.
  const undated = useMemo(() => {
    const listed = new Set(agenda.items.map((entry) => entry.ref.type === "task" && entry.ref.task.id));
    return datesSupported ? undatedTasks(allTasks).filter((task) => !listed.has(task.id)) : [];
  }, [datesSupported, allTasks, agenda.items]);
  const undatedOpen = undatedChoice ?? undated.length <= 5;
  const progress = useMemo(
    () => (study.schedule.length ? studyProgress(study.schedule, study.sessions, today) : null),
    [study.schedule, study.sessions, today],
  );
  const dayTips = useMemo(() => todayTips(tips.updates, today), [tips.updates, today]);
  // Uma marca por sessão do plano, na ordem, para a régua da coluna ao lado.
  const sessionMarks = useMemo(
    () =>
      scheduleOverview(study.schedule, study.sessions, today)
        .entries.filter((entry) => entry.item.kind === "sessao")
        .sort((a, b) => a.item.number - b.item.number)
        .map((entry) => entry.status),
    [study.schedule, study.sessions, today],
  );
  // Prazos de projeto: os vencidos e os dos próximos 45 dias, no máximo 4.
  const deadlines = useMemo<SideDeadline[]>(() => {
    const limit = shiftDay(today, 45);
    return projects
      .filter((project) => project.due_date && project.status !== "completed" && project.due_date <= limit)
      .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
      .slice(0, 4)
      .map((project) => {
        const late = project.due_date! < today;
        return {
          id: project.id,
          title: project.title,
          when: late || project.due_date === today ? dueLabel(project.due_date!, today) : formatarData(project.due_date!, today),
          late,
          href: `${path("projetos")}?item=${encodeURIComponent(project.id)}`,
        };
      });
  }, [projects, today, path]);
  const notices = useMemo(() => planNotices(tips.updates), [tips.updates]);

  const isToday = selected === today;
  // O que se marca no dia (estudo e tarefas), para o "2/5 feitos" da barra da lista.
  const checkable =
    agenda.items.filter((entry) => entry.ref.type === "schedule" || entry.ref.type === "task").length + agenda.done.length;
  const isPast = selected < today;
  const phrase = dayPhrase(selected, today);

  // No celular a grade fica abaixo da lista: tocar num dia rola até o
  // cabeçalho dele e põe o foco no h1, para a lista nova não ficar escondida.
  const revealHead = useCallback(() => {
    const head = headRef.current;
    if (!head || head.getBoundingClientRect().top >= 0) return;
    head.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
    const title = head.querySelector<HTMLElement>("h1");
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
  }, [reduced]);
  useLayoutEffect(() => {
    if (!fromGrid.current) return;
    fromGrid.current = false;
    revealHead();
  }, [selected, revealHead]);

  // ------------------------------------------------------------ tarefas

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

  const toggleTask = (task: AdminTask, reserved?: LiveEvent) =>
    writeTask(task.id, async () => {
      const previous = task.status;
      const status = previous === "done" ? "todo" : "done";
      keep(await updateTask(task.id, { status }));
      const undo = {
        label: "Desfazer",
        onClick: () => writeTask(task.id, async () => keep(await updateTask(task.id, { status: previous }))),
      };
      notify(status === "done" ? doneToast(reserved, today, undo) : { message: "Tarefa reaberta", actions: [undo] });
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

  /** "Passar todas para hoje": todas as vencidas ganham a data de hoje, com Desfazer. */
  const moveOverdueToToday = async () => {
    const late = agenda.overdue.filter((task) => !busyTasks.has(task.id));
    if (!late.length || movingLate) return;
    setMovingLate(true);
    const moved: { id: string; due: string | null }[] = [];
    try {
      const results = await Promise.allSettled(late.map((task) => updateTask(task.id, { due_date: today })));
      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          keep(result.value);
          moved.push({ id: late[index].id, due: late[index].due_date });
        }
      });
      const failed = results.length - moved.length;
      if (!moved.length) throw new Error("Não deu para passar as tarefas para hoje. Tente de novo.");
      notify({
        message:
          `${moved.length} ${moved.length === 1 ? "tarefa passou" : "tarefas passaram"} para hoje` +
          (failed ? ` · ${failed} não ${failed === 1 ? "mudou" : "mudaram"}` : ""),
        tone: failed ? "error" : undefined,
        actions: [
          {
            label: "Desfazer",
            onClick: async () => {
              const back = await Promise.allSettled(moved.map((one) => updateTask(one.id, { due_date: one.due })));
              back.forEach((result) => result.status === "fulfilled" && keep(result.value));
              if (back.some((result) => result.status === "rejected"))
                notify({ message: "Não deu para desfazer tudo. Tente de novo.", tone: "error" });
            },
          },
        ],
      });
    } catch (err) {
      notify({ message: err instanceof Error ? err.message : "Não deu para salvar. Tente de novo.", tone: "error" });
    } finally {
      setMovingLate(false);
    }
  };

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
              drop(task.id);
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
    // Limpa já, para o que for digitado durante a gravação não se perder;
    // se falhar, o título volta (antes do que foi digitado depois).
    setNewTask("");
    try {
      await createDayTask(title, selected);
    } catch (err) {
      setNewTask((current) => (current ? `${title} ${current}` : title));
      notify({ message: err instanceof Error ? err.message : "Não deu para criar a tarefa.", tone: "error" });
    } finally {
      addingRef.current = false;
    }
  };

  // ------------------------------------------------------------ navegação

  const select = (day: string) => setSelected(day);
  /**
   * Um dia escolhido fora do título. `inPlace`: a lista nova aparece ali
   * mesmo (o trilho que abre, o dia embaixo do mês) e nada rola; senão
   * (o mapa, lá embaixo), a página sobe até o título.
   */
  const pick = (day: string, inPlace: boolean) => {
    // O mesmo dia não muda `selected` e o efeito não rodaria: a flag ficaria
    // ligada para a próxima troca. Aqui só rola.
    if (day === selected) {
      if (!inPlace) revealHead();
      return;
    }
    fromGrid.current = !inPlace;
    setSelected(day);
  };
  /** Semana ou mês ao lado: a lista vai para hoje se ele estiver lá, senão para o primeiro dia. */
  const shiftRange = (direction: 1 | -1) => setSelected(shiftRangeFrom(view, selected, today, direction));

  /** Abre uma dica, ou todos os avisos de remarcação juntos, e marca como lido. */
  const openUpdates = (updates: DailyUpdate[]) => {
    if (!updates.length) return;
    setReading(updates);
    const unread = updates.filter((update) => !update.read_at).map((update) => update.id);
    if (unread.length) void tips.markRead(unread);
  };

  const toggleHabit = (id: string) =>
    habits.toggle(id).catch((err: unknown) =>
      notify({ message: err instanceof Error ? err.message : "Não deu para marcar o hábito.", tone: "error" }),
    );

  // ------------------------------------------------------------ linhas

  const projectHref = (id: string) => `${path("projetos")}?item=${encodeURIComponent(id)}`;
  const taskTitle = (task: AdminTask) => (
    <button type="button" className="pn-task-title" onClick={() => setOpenTask(task)}>
      {task.title}
    </button>
  );
  const firstLate = agenda.items.find((entry) => entry.kind === "estudo" && entry.lateFrom);

  const renderEntry = (entry: CalendarEntry, tempo?: EstadoNoTempo) => {
    const ref = entry.ref;
    if (ref.type === "schedule") {
      const late = entry.lateFrom && !entry.done;
      return (
        <ItemRow
          key={entry.key}
          kind={entry.kind}
          done={entry.done}
          late={Boolean(late)}
          onToggle={() => void studyToggle.toggle(ref.item, ref.sessions)}
          toggleLabel={`${entry.done ? "Desmarcar" : "Concluir"} ${entry.title}`}
          busy={studyToggle.busy.has(ref.item.id)}
          time={formatDuration(ref.item.minutes)}
          timeAt="end"
          title={entry.title}
          flag={
            late ? (
              <>
                <span className="pn-flag">{lateLabel(entry.lateFrom!, selected)}</span>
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
      // Na linha do tempo: a hora na coluna da esquerda, com o fim embaixo; o
      // de dia inteiro diz "dia". No dia de hoje, o que está acontecendo leva
      // "agora" e o que já passou fica apagado.
      return (
        <ItemRow
          key={entry.key}
          kind={entry.kind}
          dim={tempo === "passou"}
          tempo={tempo}
          flag={tempo === "agora" ? <span className="pn-now-flag">agora</span> : undefined}
          time={entry.allDay || !entry.time ? "dia" : entry.time}
          timeAt="lead"
          timeEnd={!entry.allDay && entry.endTime ? entry.endTime : undefined}
          title={
            event.link ? (
              <a className="pn-item-link" href={event.link} target="_blank" rel="noopener noreferrer">
                {entry.title}
              </a>
            ) : (
              entry.title
            )
          }
        />
      );
    }
    if (ref.type === "task") {
      const { task, event } = ref;
      if (event && tempo) {
        // No horário reservado: a hora abre o compromisso, o ○ conclui a tarefa.
        // Se o horário passou e ela não foi feita, a linha não se apaga.
        return (
          <ItemRow
            key={entry.key}
            kind={entry.kind}
            tempo={tempo === "passou" ? "vem" : tempo}
            onToggle={() => void toggleTask(task, event)}
            toggleLabel={`Concluir ${task.title}`}
            busy={busyTasks.has(task.id)}
            time={
              <a href={eventUrl(event)} target="_blank" rel="noopener noreferrer" title="Abrir no Google" aria-label={`Abrir no Google: ${entry.time}`}>
                {entry.time}
              </a>
            }
            timeAt="lead"
            timeEnd={entry.endTime}
            title={taskTitle(task)}
            status={task.status === "doing" ? "doing" : undefined}
            meta={entry.meta ? projectNickname(entry.meta) : undefined}
            metaTitle={entry.meta}
            late={Boolean(entry.lateFrom)}
            flag={
              entry.lateFrom || tempo === "agora" ? (
                <>
                  {tempo === "agora" && <span className="pn-now-flag">agora</span>}
                  {entry.lateFrom && <span className="pn-flag">{lateLabel(entry.lateFrom, selected)}</span>}
                </>
              ) : undefined
            }
          />
        );
      }
      const late = entry.lateFrom && !entry.done;
      return (
        <ItemRow
          key={entry.key}
          kind={entry.kind}
          done={entry.done}
          late={Boolean(late)}
          onToggle={() => void toggleTask(task)}
          toggleLabel={`${entry.done ? "Desmarcar" : "Concluir"} ${task.title}`}
          busy={busyTasks.has(task.id)}
          time=""
          timeAt="end"
          title={taskTitle(task)}
          status={task.status === "doing" ? "doing" : undefined}
          meta={entry.meta ? projectNickname(entry.meta) : undefined}
          metaTitle={entry.meta}
          flag={late ? <span className="pn-flag">{lateLabel(entry.lateFrom!, selected)}</span> : undefined}
          actions={
            !entry.done && datesSupported ? (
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
        kind={entry.kind}
        time="prazo"
        timeAt="lead"
        title={
          <Link className="pn-item-link" to={projectHref(ref.project.id)}>
            {entry.title.replace(/^Prazo: /, "")}
          </Link>
        }
      />
    );
  };

  // "Carregando…" só na primeira carga; depois a lista fica e se atualiza por trás.
  const firstLoad =
    (tasksLoading && !tasks.length && !tasksError) || (study.loading && !study.schedule.length && !study.error);
  const tasksFailed = Boolean(tasksError) && !tasks.length;
  const studyFailed = Boolean(study.error) && !study.missingTables && !study.schedule.length;
  const empty = !agenda.items.length && !agenda.done.length && !agenda.free && !tasksFailed && !studyFailed;
  const googleNotice =
    google.state === "disconnected" ? (
      <p className="pn-cal-notice">
        <span>Google Agenda desconectado</span> ·{" "}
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

  // A lista do dia em partes: as atrasadas no topo (o que pede ação primeiro
  // e precisa caber na dobra), a linha do tempo (dia inteiro e o que tem
  // hora, com a barra de agora) e o bloco sem hora (estudo, a fazer, fazendo
  // e, por último, o que já foi feito).
  const partes = partesDoDia(agenda.items);
  const freeRow = agenda.free && !agenda.items.length;
  const pendingUntimed = partes.semHora.length + (agenda.moreDoing > 0 ? 1 : 0) + (freeRow ? 1 : 0);
  const aboveUntimed = partes.atrasadas.length > 0 || agenda.moreOverdue > 0 || partes.diaInteiro.length > 0 || partes.comHora.length > 0;
  const moreRow = (key: string, body: React.ReactNode) => (
    <li key={key} className="pn-item pn-row pn-item-more">
      <span className="pn-check pn-check-none" aria-hidden="true" />
      <span className="pn-row-time pn-row-bar" aria-hidden="true" />
      {body}
    </li>
  );

  const listLabel = isToday ? "Lista de hoje" : `Lista de ${formatDayTitle(selected, today)}`;
  const listBody = (
    <>
      {firstLoad ? (
        <p className="pn-quiet pn-empty">Carregando…</p>
      ) : (
        <>
          {tasksFailed && (
            <p className="pn-day-notice">
              Tarefas não carregaram ·{" "}
              <button type="button" className="pn-link" onClick={onRetryTasks}>
                Tentar de novo
              </button>
            </p>
          )}
          {studyFailed && (
            <p className="pn-day-notice">
              Plano da Sapê não carregou ·{" "}
              <button type="button" className="pn-link" onClick={() => void study.reload()}>
                Tentar de novo
              </button>
            </p>
          )}
          {(partes.atrasadas.length > 0 || agenda.moreOverdue > 0) && (
            <ul className="pn-list pn-dia-atrasadas">
              {partes.atrasadas.map((entry) => renderEntry(entry))}
              {agenda.moreOverdue > 0 &&
                moreRow(
                  "mais-vencidas",
                  <span className="pn-item-body">
                    +{agenda.moreOverdue} {agenda.moreOverdue === 1 ? "vencida" : "vencidas"} ·{" "}
                    <button
                      type="button"
                      className="pn-link"
                      aria-disabled={movingLate || undefined}
                      onClick={() => void moveOverdueToToday()}
                    >
                      Passar todas para hoje
                    </button>
                  </span>,
                )}
            </ul>
          )}
          <LinhaDoTempo diaInteiro={partes.diaInteiro} comHora={partes.comHora} hoje={isToday} render={renderEntry} />
          {(pendingUntimed > 0 || agenda.done.length > 0) && (
            <div className="pn-sem-hora">
              {/* Um rótulo só: "sem hora" antes do que falta, ou "feito" se só sobrou o feito. */}
              {aboveUntimed && (
                <p className="pn-list-sep pn-sem-hora-rot" data-so-feito={pendingUntimed === 0 || undefined} aria-hidden="true">
                  {pendingUntimed > 0 ? "sem hora" : "feito"}
                </p>
              )}
              <ul className="pn-list">
                {freeRow && (
                  <li className="pn-item pn-row pn-item-free">
                    <span className="pn-check pn-check-none" aria-hidden="true" />
                    <span className="pn-row-time pn-row-bar" aria-hidden="true" />
                    <span className="pn-item-body pn-free-word">livre</span>
                  </li>
                )}
                {partes.semHora.map((entry) => renderEntry(entry))}
                {agenda.moreDoing > 0 &&
                  moreRow(
                    "mais-fazendo",
                    <Link className="pn-link pn-item-body" to={path("ideias")}>
                      +{agenda.moreDoing} em andamento
                    </Link>,
                  )}
                {pendingUntimed > 0 && agenda.done.length > 0 && (
                  <li className="pn-list-sep" aria-hidden="true">
                    feito
                  </li>
                )}
                {agenda.done.map((entry) => renderEntry(entry))}
              </ul>
            </div>
          )}
          {empty && <p className="pn-empty pn-free-word">livre</p>}
        </>
      )}
    </>
  );

  const undatedBlock =
    undated.length > 0 ? (
        <div className="pn-undated">
          <button
            type="button"
            className="pn-disclosure"
            aria-expanded={undatedOpen}
            onClick={() => setUndatedOpen(!undatedOpen)}
          >
            <ChevronDown size={16} aria-hidden="true" className="pn-disclosure-icon" />
            Sem data ({undated.length})
          </button>
          {undatedOpen && (
            <ul className="pn-list">
              {undated.map((task) => (
                <ItemRow
                  key={task.id}
                  kind="tarefa"
                  onToggle={() => void toggleTask(task)}
                  toggleLabel={`Concluir ${task.title}`}
                  busy={busyTasks.has(task.id)}
                  time=""
                  timeAt="end"
                  title={taskTitle(task)}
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
        </div>
    ) : null;

  const addRow = (
      <div className="pn-add-row">
        {datesSupported && !isPast && (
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
        {!isPast && (
          <button
            type="button"
            className="pn-link pn-add-google"
            aria-label="Criar no Google"
            onClick={() => setEventOpen(true)}
          >
            <CalendarPlus size={14} aria-hidden="true" />
            <span>
              <span className="pn-add-google-long">Criar no </span>Google
            </span>
          </button>
        )}
      </div>
  );

  const headAside =
    checkable > 0 ? (
      <span className="pn-tr-count pn-mono">
        {agenda.done.length}/{checkable} feitos
      </span>
    ) : null;
  /** A lista do dia: a mesma no dia aberto dos trilhos e no cartão embaixo do mês. */
  const dayContent = (
    <section className="pn-tr-list" aria-label={listLabel}>
      {listBody}
      {addRow}
    </section>
  );

  // Mês: o mesmo dia aberto, num cartão logo abaixo da grade.
  const [selWd] = formatShortDay(selected).split(" ");
  const dayCard = (
    <div className="pn-day-card" data-today={isToday || undefined}>
      <div className="pn-tr-headrow">
        <p className="pn-tr-head pn-tr-head-static">
          <span className="pn-tr-day-head">
            <span className="pn-tr-wd">{selWd}</span>
            <span className="pn-tr-num">{Number(selected.slice(8, 10))}</span>
            {isToday && <span className="pn-tr-today">hoje</span>}
          </span>
        </p>
        {headAside}
      </div>
      {dayContent}
    </div>
  );

  const side = (
    <QuietLine
      tips={dayTips}
      notices={notices}
      onOpen={openUpdates}
      habits={isToday ? habits.habits.filter((habit) => !habit.archived) : []}
      habitsDone={habits.done}
      habitsPending={habits.pending}
      habitStreak={habits.streak}
      onToggleHabit={(id) => void toggleHabit(id)}
      onOpenHabits={onOpenHabits}
      showHabits={isToday || !habits.habits.some((habit) => !habit.archived)}
      sape={progress && today < SAPE_DEFAULT_START ? sapeLine(progress) : null}
      sessionMarks={sessionMarks}
      sessionsDone={progress?.sessionsDone ?? 0}
      sapeHref={path("estudos")}
      deadlines={deadlines}
    />
  );

  const week = view === "semana";

  const calendar = (
    <section className="pn-calendar" aria-labelledby="pn-cal-range">
      <CalendarBar
        week={week}
        onView={setView}
        rangeLabel={week ? formatRange(range.from, range.to) : formatMonth(year, month)}
        rangeShort={week ? undefined : `${formatMonth(year, month).slice(0, 3)} ${year}`}
        onPrev={() => shiftRange(-1)}
        onNext={() => shiftRange(1)}
      />
      {googleNotice}
      <div className="pn-vista" key={view}>
        {week ? (
          <Trilhos
            days={days}
            today={today}
            selected={selected}
            onSelect={(day) => pick(day, true)}
            headAside={headAside}
          >
            {dayContent}
          </Trilhos>
        ) : (
          <CalendarGrid
            days={days}
            month={month}
            today={today}
            selected={selected}
            onSelect={(day) => pick(day, true)}
          />
        )}
      </div>
    </section>
  );

  return (
    <div className="pn-page pn-today" ref={rootRef}>
      <div className="pn-day-head" ref={headRef}>
        <div className="pn-day-heading">
          <p className="pn-eyebrow">
            <span data-accent={isToday || undefined}>{relativeDay(selected, today)}</span>
            <span aria-hidden="true">·</span>
            <span>semana {isoWeek(selected)}</span>
          </p>
          <h1 className="pn-title">{formatDayTitle(selected, today)}</h1>
        </div>
        <div className="pn-day-nav">
          {!isToday && (
            <button type="button" className="pn-chip-button" onClick={() => select(today)}>
              Hoje
            </button>
          )}
          <button type="button" className="pn-icon-button" aria-label="Dia anterior" onClick={() => select(shiftDay(selected, -1))}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" className="pn-icon-button" aria-label="Próximo dia" onClick={() => select(shiftDay(selected, 1))}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        {!firstLoad && <Lead text={todayLead(agenda)} />}
      </div>

      <IdeaField shortcutHint />

      {calendar}
      <div className="pn-today-below" data-view={view}>
        {!week && <div className="pn-today-day">{dayCard}</div>}
        {undatedBlock && <div className="pn-today-undated">{undatedBlock}</div>}
        <MapaSemanas input={input} selected={selected} onSelect={(day) => pick(day, false)} />
        {side}
      </div>

      {eventOpen && (
        <NewDayItemDialog
          day={selected}
          waiting={google.state === "loading"}
          onCreateEvent={
            google.state === "connected"
              ? async (event) => {
                  await google.create(event);
                  notify({ message: "Salvo no Google Agenda" });
                }
              : undefined
          }
          onClose={() => setEventOpen(false)}
          onOpenedGoogle={() => {
            setEventOpen(false);
            notify({ message: "Google Agenda aberto numa aba nova" });
          }}
        />
      )}

      {studyToggle.dialog}

      {openTask && (
        <TaskDialog
          task={allTasks.find((task) => task.id === openTask.id) ?? openTask}
          projects={projects}
          datesSupported={datesSupported}
          onClose={() => setOpenTask(null)}
          onSaved={keep}
          onDeleted={(task) => {
            drop(task.id);
            notify({ message: "Tarefa excluída" });
          }}
          onProject={(task, projectId) => moveTaskToProject(projects, task.id, projectId)}
        />
      )}

      {reading && (
        <WorkspaceDialog
          title={
            reading[0].kind === "plano"
              ? "Plano remarcado"
              : `${kindLabel(reading[0].kind)}: ${reading[0].title}`
          }
          onClose={() => setReading(null)}
        >
          <div className="pn-dialog-body">
            {reading.map((update) => (
              <div key={update.id} className="pn-notice">
                {reading.length > 1 && (
                  <p className="pn-quiet pn-notice-day">
                    {formatShortDay(update.day)} · {update.title}
                  </p>
                )}
                <MarkdownRenderer content={update.content} className="pn-prose" />
              </div>
            ))}
            <div className="pn-dialog-footer">
              {reading[0].kind === "plano" && (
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
