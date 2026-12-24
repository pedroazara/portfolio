import React, { useMemo, useRef, useState } from "react";
import Lead from "../painel/Lead";
import { ChevronDown, Loader2, Plus, X } from "lucide-react";
import WorkspaceDialog from "./WorkspaceDialog";
import ItemRow from "../painel/ItemRow";
import SessionRuler from "../painel/SessionRuler";
import { useToast } from "../painel/Toast";
import { useStudyToggle } from "../painel/useStudyToggle";
import type { StudyPlanState } from "../../hooks/useStudyPlan";
import { useToday } from "../painel/useToday";
import { formatDuration, formatShortDay, studyProgress, studyQueue } from "../../lib/painelCalendar";
import { lateLabel, openWeekKeys, planStatusParts, planWeeks, studyItemName, weekLateCount } from "../../lib/painelToday";
import {
  formatMinutes,
  newChecklistItemId,
  SAPE_DEFAULT_START,
  SAPE_PLAN,
  scheduleOverview,
  seedChecklist,
  type NewStudySession,
  type ScheduleEntry,
  type StudyChecklistItem,
  type StudyTopic,
} from "../../lib/studyPlanService";

/**
 * O sobretítulo curto: "Em dia · 0/30 · faltam 40 dias" (as leituras vão
 * para a linha da régua). Parte de `planStatusParts`, que o resto usa.
 */
function eyebrowParts(parts: string[], sessionsDone: number, sessionsTotal: number): string[] {
  const [state, , left] = parts;
  return [state, `${sessionsDone}/${sessionsTotal}`, ...(left ? [left.replace(/ para o estágio$/, "")] : [])];
}

/** A frase do Plano diz a próxima ação, não a situação (que já está no sobretítulo). */
function nextActionLead(entry: ScheduleEntry | null, left: string | undefined): string {
  if (!entry) return left ? `Nada para hoje. ${left[0].toUpperCase()}${left.slice(1)}.` : "Nada para hoje.";
  const name = studyItemName(entry.item).toLowerCase();
  const title = entry.item.title ? `, ${entry.item.title}` : "";
  return `${entry.status === "atrasado" ? "Agora" : "Hoje"}: ${name}${title}.`;
}

const flip = <T,>(set: Set<T>, value: T) => {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
};

/**
 * Plano da Sapê (/admin/painel/estudos): a situação numa linha, as sessões
 * e leituras por semana (a de hoje aberta, a Folga no fim) e os temas com
 * o checklist, recolhidos. O ○ de cada linha é o mesmo do Hoje.
 */
export default function StudyPanel({ study }: { study: StudyPlanState }) {
  // Vira à meia-noite como o Hoje: "atrasada" e o dia que o ○ grava dependem dele.
  const today = useToday();
  const toggle = useStudyToggle(study, today);
  const notify = useToast();
  const [openWeeks, setOpenWeeks] = useState<Set<string> | null>(null);
  const [topicsOpen, setTopicsOpen] = useState(false);
  const [openTopics, setOpenTopics] = useState<Set<number>>(() => new Set());
  const [logOpen, setLogOpen] = useState(false);
  const { topics, sessions, schedule } = study;

  const overview = useMemo(() => scheduleOverview(schedule, sessions, today), [schedule, sessions, today]);
  const weeks = useMemo(() => planWeeks(overview.entries), [overview]);
  // Abre a semana de hoje e as que têm atrasadas (o "+N atrasadas" do Hoje traz para cá).
  const defaultWeeks = useMemo(() => openWeekKeys(weeks, today), [weeks, today]);
  const progress = useMemo(() => studyProgress(schedule, sessions, today), [schedule, sessions, today]);
  const isWeekOpen = (key: string) => (openWeeks ?? defaultWeeks).has(key);

  const patchChecklist = async (topic: StudyTopic, checklist: StudyChecklistItem[]) => {
    try {
      await study.patchTopic(topic.id, { checklist });
    } catch (err) {
      notify({ message: err instanceof Error ? err.message : "Não deu para salvar o checklist.", tone: "error" });
    }
  };

  const saveFree = async (input: NewStudySession) => {
    const session = await study.logFree(input);
    setLogOpen(false);
    const topic = topics.find((candidate) => candidate.id === session.topic_id);
    notify({
      message: `${formatMinutes(session.minutes)} em ${topic?.title ?? "estudo"}`,
      actions: [
        {
          label: "Desfazer",
          onClick: () =>
            study.undo([session.id]).catch((err: unknown) =>
              notify({ message: err instanceof Error ? err.message : "Não deu para desfazer.", tone: "error" }),
            ),
        },
      ],
    });
  };

  const status = schedule.length ? planStatusParts(progress, today, SAPE_DEFAULT_START) : [];
  const eyebrow = status.length ? eyebrowParts(status, progress.sessionsDone, progress.sessionsTotal) : [];
  const queue = useMemo(() => studyQueue(schedule, sessions, today), [schedule, sessions, today]);
  const head = (
    <header className="pn-page-head">
      <div className="pn-head-text">
        {status.length > 0 && (
          <p className="pn-eyebrow pn-plan-status">
            {eyebrow.map((part, index) => (
              <React.Fragment key={part}>
                {index > 0 && <span aria-hidden="true">·</span>}
                <span data-accent={index === 0 && !progress.late ? true : undefined} data-late={index === 0 && progress.late > 0 ? true : undefined}>
                  {part}
                </span>
              </React.Fragment>
            ))}
          </p>
        )}
        <h1 className="pn-title">Plano da Sapê</h1>
      </div>
      {topics.length > 0 && (
        <button type="button" className="pn-button" onClick={() => setLogOpen(true)}>
          <Plus size={16} aria-hidden="true" />
          Registrar estudo fora do plano
        </button>
      )}
      {status.length > 0 && <Lead text={nextActionLead(queue.session ?? queue.reading, status[2])} />}
    </header>
  );

  if (study.loading && !topics.length && !study.error) {
    return (
      <div className="pn-page pn-plan">
        {head}
        <p className="pn-quiet pn-loading">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Carregando o plano…
        </p>
      </div>
    );
  }

  if (study.error && !topics.length) {
    return (
      <div className="pn-page pn-plan">
      {head}
      <div role="alert" className="pn-alert">
        <p>{study.error}</p>
        {study.missingTables && (
          <p className="pn-quiet">O arquivo está no repositório do site. Depois de rodar, toque em Tentar de novo.</p>
        )}
        <button type="button" className="pn-button" onClick={() => void study.reload()}>
          Tentar de novo
        </button>
      </div>
      </div>
    );
  }

  const sessionMarks = overview.entries
    .filter((entry) => entry.item.kind === "sessao")
    .sort((a, b) => a.item.number - b.item.number)
    .map((entry) => entry.status);

  const row = (entry: ScheduleEntry) => {
    const { item, status: state, sessions: own } = entry;
    const studiedOn = own.map((session) => session.studied_on).sort()[0];
    const sub =
      state === "feito" && studiedOn && studiedOn !== item.day ? `feita em ${formatShortDay(studiedOn)}` : undefined;
    const title = `${studyItemName(item)} · ${item.title}`;
    return (
      <ItemRow
        key={item.id}
        kind="estudo"
        done={state === "feito"}
        late={state === "atrasado"}
        onToggle={() => void toggle.toggle(item, own)}
        toggleLabel={`${state === "feito" ? "Desmarcar" : "Concluir"} ${title}`}
        busy={toggle.busy.has(item.id)}
        time={state === "hoje" ? "hoje" : item.day ? formatShortDay(item.day) : "—"}
        timeAccent={state === "hoje"}
        title={title}
        flag={state === "atrasado" ? <span className="pn-flag">{lateLabel(item.day!, item.day!)}</span> : undefined}
        sub={sub}
        aside={formatDuration(item.minutes)}
      >
        {item.kind === "leitura" && item.details && <p className="pn-item-detail">{item.details}</p>}
      </ItemRow>
    );
  };

  return (
    <div className="pn-page pn-plan">
      {head}
      {study.error && (
        <p role="alert" className="pn-error">
          {study.error}
        </p>
      )}

      {schedule.length > 0 ? (
        <div className="pn-plan-ruler">
          <SessionRuler marks={sessionMarks} size="large" />
          <p className="pn-plan-ruler-scale">
            <span>{status[1]}</span>
            <span aria-hidden="true">{sessionMarks.length}</span>
          </p>
        </div>
      ) : (
        <div className="pn-plan-empty">
          <p className="pn-quiet">
            {topics.length ? "O calendário do plano ainda não foi carregado." : "O plano ainda não foi carregado."}
          </p>
          <button
            type="button"
            className="pn-button pn-button-primary"
            disabled={study.seeding}
            onClick={() => void study.seed()}
          >
            {study.seeding ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
            Carregar o plano da Sapê
          </button>
        </div>
      )}

      {weeks.length > 0 && (
        <div className="pn-weeks">
          {weeks.map((week) => {
            const open = isWeekOpen(week.key);
            const id = `pn-week-${week.key}`;
            const late = weekLateCount(week);
            return (
              <section key={week.key} className="pn-week" aria-label={week.label}>
                <button
                  type="button"
                  className="pn-disclosure pn-week-head"
                  aria-expanded={open}
                  aria-controls={open ? id : undefined}
                  onClick={() => setOpenWeeks(flip(openWeeks ?? defaultWeeks, week.key))}
                >
                  <ChevronDown size={16} aria-hidden="true" className="pn-disclosure-icon" />
                  <span>{week.label}</span>
                  {late > 0 && (
                    <span className="pn-week-late">
                      · {late} {late === 1 ? "atrasada" : "atrasadas"}
                    </span>
                  )}
                  <span className="pn-mono pn-week-count">
                    {week.done}/{week.entries.length}
                  </span>
                </button>
                {open && (
                  <ul id={id} className="pn-list">
                    {week.entries.map(row)}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {topics.length > 0 && (
        <section className="pn-topics" aria-label="Temas">
          <button
            type="button"
            className="pn-disclosure"
            aria-expanded={topicsOpen}
            onClick={() => setTopicsOpen((open) => !open)}
          >
            <ChevronDown size={16} aria-hidden="true" className="pn-disclosure-icon" />
            Temas ({topics.length})
          </button>
          {topicsOpen && (
            <ol className="pn-topic-list">
              {topics.map((topic) => {
                const open = openTopics.has(topic.id);
                const done = topic.checklist.filter((item) => item.done).length;
                return (
                  <li key={topic.id} className="pn-topic">
                    <button
                      type="button"
                      className="pn-disclosure pn-topic-head"
                      aria-expanded={open}
                      onClick={() => setOpenTopics((current) => flip(current, topic.id))}
                    >
                      <ChevronDown size={16} aria-hidden="true" className="pn-disclosure-icon" />
                      <span className="pn-topic-title">
                        {topic.position}. {topic.title}
                      </span>
                      {topic.checklist.length > 0 && (
                        <span className="pn-mono pn-week-count">
                          {done}/{topic.checklist.length}
                        </span>
                      )}
                    </button>
                    {open && (
                      <Checklist
                        topic={topic}
                        suggested={SAPE_PLAN.find((seed) => seed.position === topic.position)?.checklist}
                        onChange={(checklist) => void patchChecklist(topic, checklist)}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}

      {logOpen && <LogSessionDialog topics={topics} today={today} onClose={() => setLogOpen(false)} onSave={saveFree} />}
      {toggle.dialog}
    </div>
  );
}

function Checklist({
  topic,
  suggested,
  onChange,
}: {
  topic: StudyTopic;
  /** Itens do plano original, oferecidos quando o tema está sem checklist. */
  suggested?: string[];
  onChange: (items: StudyChecklistItem[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const items = topic.checklist;
  return (
    <div className="pn-checklist">
      {items.length === 0 && suggested && suggested.length > 0 && (
        <button type="button" className="pn-chip-button" onClick={() => onChange(seedChecklist(suggested))}>
          Usar o checklist do plano ({suggested.length} itens)
        </button>
      )}
      {items.length > 0 && (
        <ul>
          {items.map((item) => (
            <li key={item.id} className="pn-checklist-item">
              <label>
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() =>
                    onChange(items.map((other) => (other.id === item.id ? { ...other, done: !other.done } : other)))
                  }
                />
                <span data-done={item.done || undefined}>{item.text}</span>
              </label>
              <button
                type="button"
                className="pn-icon-button"
                aria-label={`Tirar "${item.text}" do checklist`}
                onClick={() => onChange(items.filter((other) => other.id !== item.id))}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="pn-add"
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
          maxLength={200}
          aria-label={`Novo item em ${topic.title}`}
          placeholder="+ Item"
          onChange={(event) => setDraft(event.target.value)}
        />
      </form>
    </div>
  );
}

const QUICK_MINUTES = [30, 45, 60, 90];

function LogSessionDialog({
  topics,
  today,
  onClose,
  onSave,
}: {
  topics: StudyTopic[];
  today: string;
  onClose: () => void;
  onSave: (input: NewStudySession) => Promise<void>;
}) {
  const [topicId, setTopicId] = useState<number | undefined>(
    topics.find((topic) => topic.status !== "feito")?.id ?? topics[0]?.id,
  );
  const [day, setDay] = useState(today);
  const [minutes, setMinutes] = useState(60);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savingRef = useRef(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingRef.current || !topicId) return;
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 720) {
      setError("A duração vai de 1 a 720 minutos.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave({
        topic_id: topicId,
        schedule_id: null,
        studied_on: day || today,
        minutes: Math.round(minutes),
        notes: notes.trim() || null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não deu para registrar. Tente de novo.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <WorkspaceDialog
      title="Estudo fora do plano"
      onClose={() => {
        if (!savingRef.current) onClose();
      }}
    >
      <form className="pn-form" onSubmit={(event) => void submit(event)}>
        <label className="pn-field">
          <span>Tema</span>
          <select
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
        </label>
        <label className="pn-field">
          <span>Dia</span>
          <input type="date" value={day} max={today} disabled={saving} onChange={(event) => setDay(event.target.value)} />
        </label>
        <div className="pn-field">
          <span id="pn-log-minutes">Duração</span>
          <div className="pn-quick" role="group" aria-labelledby="pn-log-minutes">
            {QUICK_MINUTES.map((value) => (
              <button
                key={value}
                type="button"
                className="pn-chip-button"
                aria-pressed={minutes === value}
                disabled={saving}
                onClick={() => setMinutes(value)}
              >
                {formatDuration(value)}
              </button>
            ))}
            <input
              type="number"
              aria-label="Minutos"
              min={1}
              max={720}
              value={Number.isFinite(minutes) ? minutes : ""}
              disabled={saving}
              onChange={(event) => setMinutes(event.target.valueAsNumber)}
            />
          </div>
        </div>
        <label className="pn-field">
          <span>Nota</span>
          <textarea rows={3} maxLength={500} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} />
        </label>
        {error && (
          <p role="alert" className="pn-error">
            {error}
          </p>
        )}
        <div className="pn-dialog-footer">
          <button type="button" className="pn-button" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="pn-button pn-button-primary" disabled={saving || !topicId}>
            {saving ? "Salvando…" : "Registrar"}
          </button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
