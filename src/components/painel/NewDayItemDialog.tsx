import React, { useRef, useState } from "react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import { googleEventUrl } from "../../lib/googleCalendar";
import type { NewLiveEvent } from "../../lib/googleAgendaService";
import { dayPhrase, nextDaysFrom } from "../../lib/painelToday";
import DateMenu from "./DateMenu";
import { useToday } from "./useToday";

interface NewDayItemDialogProps {
  /** Dia escolhido no Hoje, já preenchido. */
  day: string;
  /** Com o Google conectado, grava direto na agenda; sem ele, abre o Google preenchido. */
  onCreateEvent?: (input: NewLiveEvent) => Promise<void>;
  /** O estado do Google ainda está carregando: o botão espera, em vez de abrir uma aba à toa. */
  waiting?: boolean;
  onClose: () => void;
  /** Depois de abrir o Google numa aba nova. */
  onOpenedGoogle: () => void;
}

/**
 * "Criar no Google": sempre um compromisso no Google Agenda. Com hora, das
 * tantas às tantas; sem hora, o dia inteiro. Tarefa se cria pelo
 * "+ Tarefa" do Hoje, não por aqui.
 */
export default function NewDayItemDialog({ day, onCreateEvent, waiting = false, onClose, onOpenedGoogle }: NewDayItemDialogProps) {
  const today = useToday();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(day);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [place, setPlace] = useState("");
  const [details, setDetails] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savingRef = useRef(false);
  const badEnd = Boolean(start && end && end <= start);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = title.trim();
    if (!name || !date || savingRef.current || waiting) return;
    if (badEnd) {
      setError("O fim precisa ser depois do início.");
      return;
    }
    if (!onCreateEvent) {
      window.open(
        googleEventUrl({ title: name, date, start, end: start ? end : "", location: place, details }),
        "_blank",
        "noopener",
      );
      onOpenedGoogle();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      await onCreateEvent({ title: name, date, start, end: start ? end : "", location: place.trim(), details: details.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não deu para salvar. Tente de novo.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const submitLabel = waiting ? "Carregando…" : onCreateEvent ? "Salvar no Google" : "Abrir no Google Agenda";
  return (
    <WorkspaceDialog
      title="Novo compromisso"
      onClose={() => {
        if (!savingRef.current) onClose();
      }}
    >
      <form className="pn-form" onSubmit={(event) => void submit(event)}>
        <label className="pn-field">
          <span>O quê</span>
          <input data-autofocus required maxLength={240} value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <div className="pn-field">
          <span aria-hidden="true">Dia</span>
          <DateMenu
            field
            today={today}
            weekFrom={nextDaysFrom(today)}
            value={date}
            itemLabel={title.trim() || "compromisso"}
            label="Dia do compromisso"
            display={dayPhrase(date, today)}
            required
            alignStart
            onPick={(next) => next && setDate(next)}
          />
        </div>
        <div className="pn-field-row">
          <label className="pn-field">
            <span>Início</span>
            <input type="time" value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label className="pn-field">
            <span>Fim</span>
            <input type="time" value={end} disabled={!start} onChange={(event) => setEnd(event.target.value)} />
          </label>
        </div>
        <p className="pn-quiet pn-field-hint">Sem hora, fica o dia inteiro.</p>
        <label className="pn-field">
          <span>Onde</span>
          <input value={place} onChange={(event) => setPlace(event.target.value)} />
        </label>
        <label className="pn-field">
          <span>Detalhes</span>
          <textarea rows={3} value={details} onChange={(event) => setDetails(event.target.value)} />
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
          <button type="submit" className="pn-button pn-button-primary" disabled={!title.trim() || !date || saving || waiting}>
            {saving && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
            {submitLabel}
            {!waiting && !onCreateEvent && <ArrowUpRight size={16} aria-hidden="true" />}
          </button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
