import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarClock,
  Check,
  ChevronDown,
  Clock3,
  Flame,
  GraduationCap,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import StudyCalendar from "./StudyCalendar";
import WorkspaceDialog from "./WorkspaceDialog";
import { todayKey } from "../../lib/dailyUpdates";
import {
  deleteStudySession,
  fetchStudyPlan,
  formatHours,
  formatMinutes,
  logStudySession,
  newChecklistItemId,
  planSummary,
  readStartDate,
  saveStartDate,
  SAPE_DEFAULT_START,
  SAPE_PLAN,
  SAPE_PLAN_ID,
  SAPE_SCHEDULE,
  scheduleOverview,
  seedChecklist,
  seedStudyPlan,
  seedStudySchedule,
  STUDY_STATUS_LABEL,
  StudyChecklistItem,
  StudyPlanUnavailableError,
  StudyScheduleItem,
  StudySession,
  StudyTopic,
  StudyTopicStatus,
  topicProgress,
  topicScheduleSpan,
  topicSpanLabel,
  updateStudyTopic,
} from "../../lib/studyPlanService";

/**
 * Aba "Estudos" do painel: o plano de estudo para o estágio na linha Sapê.
 *
 * Mostra quanto do essencial (as horas antes do primeiro dia) já foi feito,
 * a contagem até o início, os temas em ordem com horas e checklist, e as
 * últimas sessões. O que alimenta as barras são as sessões registradas.
 */

const PLAN = SAPE_PLAN_ID;

const STATUS_STYLE: Record<StudyTopicStatus, string> = {
  a_fazer: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  fazendo: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
  feito: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
};

const card = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900";
const ghostButton =
  "inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300";
const primaryButton =
  "inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-60";

function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" });
}

function Bar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
    >
      <div className="h-full rounded-full bg-indigo-500 transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

export default function StudyPanel() {
  const [topics, setTopics] = useState<StudyTopic[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [schedule, setSchedule] = useState<StudyScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [missingTables, setMissingTables] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const [logFor, setLogFor] = useState<number | null | undefined>(undefined);
  /** Item do calendário que o registro aberto vai cumprir, se veio de lá. */
  const [logItem, setLogItem] = useState<StudyScheduleItem | null>(null);
  const [start, setStart] = useState(() => readStartDate(PLAN, SAPE_DEFAULT_START));
  const [editingStart, setEditingStart] = useState(false);
  const [toast, setToast] = useState("");
  const today = todayKey();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await fetchStudyPlan(PLAN);
      setTopics(result.topics);
      setSessions(result.sessions);
      setSchedule(result.schedule);
      setMissingTables(false);
    } catch (err) {
      setMissingTables(err instanceof StudyPlanUnavailableError);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const summary = useMemo(() => planSummary(topics, sessions, today, start), [topics, sessions, today, start]);
  const recent = useMemo(
    () =>
      [...sessions]
        .sort((a, b) => b.studied_on.localeCompare(a.studied_on) || b.created_at.localeCompare(a.created_at))
        .slice(0, 8),
    [sessions],
  );
  const titleOf = useMemo(() => new Map(topics.map((topic) => [topic.id, topic.title])), [topics]);
  const itemOf = useMemo(() => new Map(schedule.map((item) => [item.id, item])), [schedule]);
  const overview = useMemo(() => scheduleOverview(schedule, sessions, today), [schedule, sessions, today]);

  /** O que aparece numa sessão registrada: o tema, ou a leitura do calendário. */
  const sessionLabel = (session: StudySession): string => {
    if (session.topic_id !== null) return titleOf.get(session.topic_id) ?? "Tema removido";
    const item = session.schedule_id !== null ? itemOf.get(session.schedule_id) : undefined;
    return item ? `Leitura ${item.number} · ${item.title}` : "Leitura removida";
  };

  /** Abre o registro já preenchido com um item do calendário. */
  const logScheduleItem = (item: StudyScheduleItem) => {
    const topic = topics.find((candidate) => candidate.position === item.topic_position);
    setLogItem(item);
    setLogFor(topic?.id ?? null);
  };

  const closeLog = () => {
    setLogFor(undefined);
    setLogItem(null);
  };

  const seed = async () => {
    setSeeding(true);
    setError("");
    try {
      if (topics.length) await seedStudySchedule(PLAN, SAPE_SCHEDULE);
      else await seedStudyPlan(PLAN, SAPE_PLAN, SAPE_SCHEDULE);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSeeding(false);
    }
  };

  /** Atualiza na tela já, grava depois, e desfaz se a gravação falhar. */
  const patchTopic = async (id: number, patch: Partial<Pick<StudyTopic, "status" | "checklist">>) => {
    const previous = topics;
    setTopics((current) => current.map((topic) => (topic.id === id ? { ...topic, ...patch } : topic)));
    try {
      await updateStudyTopic(id, patch);
    } catch (err) {
      setTopics(previous);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const removeSession = async (id: number) => {
    const previous = sessions;
    setSessions((current) => current.filter((session) => session.id !== id));
    try {
      await deleteStudySession(id);
      setToast("Sessão apagada.");
    } catch (err) {
      setSessions(previous);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleOpen = (id: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (loading && !topics.length && !error) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Carregando o plano…
      </div>
    );
  }

  const essentialRatio = summary.essentialPlanned ? summary.essentialDone / summary.essentialPlanned : 0;
  const nextTopic = topics.find((topic) => {
    const progress = topicProgress(topic, sessions);
    return topic.hours_before > 0 && topic.status !== "feito" && progress.essentialDone < topic.hours_before;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Estágio na linha Sapê</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Instrumentação para preparar as amostras: vácuo, aquecimento e projeto mecânico primeiro.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} disabled={loading} className={ghostButton}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </button>
          {topics.length > 0 && (
            <button type="button" onClick={() => setLogFor(nextTopic?.id ?? null)} className={primaryButton}>
              <Plus className="h-4 w-4" />
              Registrar sessão
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <p>{error}</p>
          {missingTables && (
            <p className="mt-1 text-xs">
              O arquivo está no repositório do site. Depois de rodar, aperte Atualizar.
            </p>
          )}
        </div>
      )}

      {!error && topics.length === 0 && (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900/40">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500 dark:bg-indigo-950/40">
            <GraduationCap className="h-7 w-7" strokeWidth={1.5} />
          </div>
          <h3 className="text-lg font-bold text-slate-800 dark:text-white">Nenhum tema ainda.</h3>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-400">
            Carregue os 9 temas do plano da Sapê, com as horas previstas e o checklist de cada um.
          </p>
          <button type="button" onClick={() => void seed()} disabled={seeding} className={`${primaryButton} mt-6`}>
            {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Carregar o plano da Sapê
          </button>
        </div>
      )}

      {topics.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <section className={card} aria-label="Essencial antes do início">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Essencial</span>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {formatHours(summary.essentialDone)}
                <span className="text-base font-semibold text-slate-400"> de {formatHours(summary.essentialPlanned)} h</span>
              </p>
              <div className="mt-3">
                <Bar value={essentialRatio} label="Progresso no essencial" />
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Plano inteiro: {formatHours(summary.totalDone)} de {formatHours(summary.totalPlanned)} h
              </p>
            </section>

            <section className={card} aria-label="Contagem até o início">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Início do estágio</span>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {summary.daysLeft > 1
                  ? `${summary.daysLeft} dias`
                  : summary.daysLeft === 1
                    ? "Amanhã"
                    : summary.daysLeft === 0
                      ? "Hoje"
                      : "Começou"}
              </p>
              {editingStart ? (
                <form
                  className="mt-2 flex items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setEditingStart(false);
                  }}
                >
                  <input
                    type="date"
                    aria-label="Data de início do estágio"
                    value={start}
                    onChange={(event) => {
                      if (!event.target.value) return;
                      setStart(event.target.value);
                      saveStartDate(PLAN, event.target.value);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button type="submit" aria-label="Concluir" className="text-slate-500 hover:text-indigo-600">
                    <Check className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingStart(true)}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-indigo-600 dark:text-slate-400"
                  title="Mudar a data de início"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  {new Date(`${start}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}
                </button>
              )}
            </section>

            <section className={card} aria-label="Ritmo necessário">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Ritmo</span>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {summary.minutesPerDayNeeded === 0
                  ? "Essencial feito"
                  : summary.minutesPerDayNeeded === null
                    ? "—"
                    : `${formatMinutes(summary.minutesPerDayNeeded)}/dia`}
              </p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {summary.minutesPerDayNeeded
                  ? "para fechar o essencial até o início"
                  : summary.minutesPerDayNeeded === 0
                    ? "o resto pode ficar para depois de entrar"
                    : "a data de início já passou"}
              </p>
            </section>

            <section className={card} aria-label="Últimos 7 dias">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Últimos 7 dias</span>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{formatMinutes(summary.minutesLast7)}</p>
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Flame className={`h-3.5 w-3.5 ${summary.streak ? "text-orange-500" : ""}`} />
                {summary.streak === 1 ? "1 dia seguido" : `${summary.streak} dias seguidos`}
                {" · hoje "}
                {formatMinutes(summary.minutesToday)}
              </p>
            </section>
          </div>

          {schedule.length > 0 ? (
            <StudyCalendar overview={overview} today={today} onLog={logScheduleItem} />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-200 px-4 py-4 text-sm text-slate-500 dark:border-slate-800">
              <span>O calendário das sessões e das leituras ainda não foi carregado.</span>
              <button type="button" onClick={() => void seed()} disabled={seeding} className={ghostButton}>
                {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
                Carregar o calendário
              </button>
            </div>
          )}

          <ol className="space-y-3" aria-label="Temas do plano">
            {topics.map((topic) => {
              const progress = topicProgress(topic, sessions);
              const expanded = open.has(topic.id);
              // Com o calendário carregado, o tema diz quando acontece; sem ele, só a fase.
              const span = topicScheduleSpan(topic.position, schedule);
              const after = topic.hours_after ? `${formatHours(topic.hours_after)} h depois de entrar` : "";
              const phase = span
                ? [topicSpanLabel(span), after].filter(Boolean).join(" · ")
                : topic.hours_before && topic.hours_after
                  ? `${formatHours(topic.hours_before)} h antes · ${formatHours(topic.hours_after)} h depois`
                  : topic.hours_before
                    ? "Antes do início"
                    : "Depois de entrar";
              return (
                <li key={topic.id} className={card}>
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {topic.position}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-800 dark:text-white">{topic.title}</h3>
                        <span className="text-[11px] text-slate-400">{phase}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <Bar value={progress.ratio} label={`Horas em ${topic.title}`} />
                        <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {formatHours(progress.hoursDone)} / {formatHours(progress.hoursPlanned)} h
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Situação de ${topic.title}`}
                        value={topic.status}
                        onChange={(event) => void patchTopic(topic.id, { status: event.target.value as StudyTopicStatus })}
                        className={`rounded-lg border-0 px-2 py-1 text-xs font-semibold ${STATUS_STYLE[topic.status]}`}
                      >
                        {(Object.keys(STUDY_STATUS_LABEL) as StudyTopicStatus[]).map((status) => (
                          <option key={status} value={status}>
                            {STUDY_STATUS_LABEL[status]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setLogFor(topic.id)}
                        aria-label={`Registrar sessão em ${topic.title}`}
                        title="Registrar sessão"
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/40"
                      >
                        <Clock3 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleOpen(topic.id)}
                    aria-expanded={expanded}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400"
                  >
                    <ChevronDown className={`h-3.5 w-3.5 transition ${expanded ? "rotate-180" : ""}`} />
                    Checklist {progress.checklistDone}/{topic.checklist.length}
                    {progress.lastStudied && (
                      <span className="font-normal text-slate-400"> · último estudo {dayLabel(progress.lastStudied)}</span>
                    )}
                  </button>
                  {expanded && (
                    <Checklist
                      items={topic.checklist}
                      suggested={SAPE_PLAN.find((seed) => seed.position === topic.position)?.checklist}
                      onChange={(checklist) => void patchTopic(topic.id, { checklist })}
                    />
                  )}
                </li>
              );
            })}
          </ol>

          <section aria-label="Últimas sessões">
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Últimas sessões</h3>
            {recent.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-400 dark:border-slate-800">
                Nenhuma sessão registrada. Cada sessão soma horas ao tema.
              </p>
            ) : (
              <ol className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                {recent.map((session) => (
                  <li key={session.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="w-24 shrink-0 text-xs text-slate-400">{dayLabel(session.studied_on)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-700 dark:text-slate-200">
                        {sessionLabel(session)}
                      </p>
                      {session.notes && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{session.notes}</p>}
                    </div>
                    <span className="shrink-0 text-sm tabular-nums text-slate-600 dark:text-slate-300">{formatMinutes(session.minutes)}</span>
                    <button
                      type="button"
                      onClick={() => void removeSession(session.id)}
                      aria-label="Apagar sessão"
                      className="rounded-lg p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}

      {logFor !== undefined && (
        <LogSessionDialog
          topics={topics}
          initialTopic={logFor ?? topics[0]?.id}
          scheduleItem={logItem}
          today={today}
          onClose={closeLog}
          onSaved={(session) => {
            setSessions((current) => [session, ...current]);
            closeLog();
            setToast(`${formatMinutes(session.minutes)} registrados em ${sessionLabel(session)}.`);
          }}
        />
      )}

      {toast && (
        <div role="status" className="ws-toast">
          <Check size={18} />
          <span>{toast}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function Checklist({
  items,
  suggested,
  onChange,
}: {
  items: StudyChecklistItem[];
  /** Itens do plano original, oferecidos quando o tema está sem checklist. */
  suggested?: string[];
  onChange: (items: StudyChecklistItem[]) => void;
}) {
  const [draft, setDraft] = useState("");
  return (
    <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
      {items.length === 0 && suggested && suggested.length > 0 && (
        <button
          type="button"
          onClick={() => onChange(seedChecklist(suggested))}
          className="mb-2 inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300"
        >
          <Plus className="h-3.5 w-3.5" />
          Usar o checklist do plano ({suggested.length} itens)
        </button>
      )}
      <ul className="space-y-1.5">
        {items.map((item) => (
          <li key={item.id} className="group flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={item.done}
              onChange={() => onChange(items.map((other) => (other.id === item.id ? { ...other, done: !other.done } : other)))}
              aria-label={item.text}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-indigo-600"
            />
            <span className={`flex-1 text-sm ${item.done ? "text-slate-400 line-through" : "text-slate-600 dark:text-slate-300"}`}>
              {item.text}
            </span>
            <button
              type="button"
              onClick={() => onChange(items.filter((other) => other.id !== item.id))}
              aria-label={`Tirar "${item.text}" do checklist`}
              className="rounded p-0.5 text-slate-300 opacity-0 transition hover:text-rose-600 focus:opacity-100 group-hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const text = draft.trim();
          if (!text) return;
          onChange([...items, { id: newChecklistItemId(items), text, done: false }]);
          setDraft("");
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={200}
          placeholder="Adicionar item (leitura, prática...)"
          aria-label="Novo item do checklist"
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
        />
        <button type="submit" disabled={!draft.trim()} className="rounded-lg px-2 text-slate-400 hover:text-indigo-600 disabled:opacity-40" aria-label="Adicionar item">
          <Plus className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

const QUICK_MINUTES = [30, 45, 60, 90];

function LogSessionDialog({
  topics,
  initialTopic,
  scheduleItem,
  today,
  onClose,
  onSaved,
}: {
  topics: StudyTopic[];
  initialTopic?: number;
  /** Item do calendário que este registro cumpre. Uma leitura não pede tema. */
  scheduleItem?: StudyScheduleItem | null;
  today: string;
  onClose: () => void;
  onSaved: (session: StudySession) => void;
}) {
  const [topicId, setTopicId] = useState<number | undefined>(initialTopic);
  const [day, setDay] = useState(today);
  const [minutes, setMinutes] = useState(scheduleItem?.minutes ?? 90);
  const [notes, setNotes] = useState("");
  const isReading = scheduleItem?.kind === "leitura";
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savingRef = useRef(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingRef.current || (!topicId && !isReading)) return;
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 720) {
      setError("A duração vai de 1 a 720 minutos.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      onSaved(
        await logStudySession({
          topic_id: isReading ? null : (topicId ?? null),
          schedule_id: scheduleItem?.id ?? null,
          studied_on: day || today,
          minutes: Math.round(minutes),
          notes: notes.trim() || null,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível registrar. Tente de novo.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <WorkspaceDialog
      title={
        scheduleItem
          ? `${scheduleItem.kind === "leitura" ? "Leitura" : "Sessão"} ${scheduleItem.number} · ${scheduleItem.title}`
          : "Registrar sessão de estudo"
      }
      onClose={() => {
        if (!savingRef.current) onClose();
      }}
    >
      <form className="ws-capture-form" onSubmit={submit}>
        {!isReading && (
          <>
            <label htmlFor="study-topic">Tema</label>
            <select
              id="study-topic"
              data-autofocus
              value={topicId ?? ""}
              disabled={saving}
              onChange={(event) => setTopicId(Number(event.target.value))}
            >
              {topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.position}. {topic.title}
                </option>
              ))}
            </select>
          </>
        )}
        <label htmlFor="study-day">Dia</label>
        <input id="study-day" type="date" value={day} max={today} disabled={saving} onChange={(event) => setDay(event.target.value)} />
        <label htmlFor="study-minutes">Duração (minutos)</label>
        <div className="ws-capture-types">
          {QUICK_MINUTES.map((value) => (
            <button key={value} type="button" disabled={saving} aria-pressed={minutes === value} onClick={() => setMinutes(value)}>
              {formatMinutes(value)}
            </button>
          ))}
        </div>
        <input
          id="study-minutes"
          type="number"
          min={1}
          max={720}
          step={5}
          value={Number.isFinite(minutes) ? minutes : ""}
          disabled={saving}
          onChange={(event) => setMinutes(event.target.valueAsNumber)}
        />
        <label htmlFor="study-notes">
          Nota
          <span>opcional</span>
        </label>
        <textarea
          id="study-notes"
          rows={3}
          maxLength={500}
          value={notes}
          disabled={saving}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="O que você estudou, onde parou..."
        />
        {error && (
          <p role="alert" className="ws-error">
            {error}
          </p>
        )}
        <div className="ws-form-footer">
          <span>
            {formatMinutes(Number.isFinite(minutes) ? minutes : 0)} {isReading ? "de leitura" : "no tema"}
          </span>
          <button type="submit" className="ws-primary" disabled={saving || (!topicId && !isReading)}>
            {saving ? "Salvando…" : "Registrar"}
          </button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
