import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import {
  AuthorKind,
  EditLogEntry,
  authorOf,
  changeLink,
  describeChange,
  fetchEditLog,
  fieldLabels,
} from "../../lib/editLogService";
import { useLocalePath } from "../../lib/routes";
import { instantDay } from "../../lib/painelCalendar";
import { formatDayHeader } from "../../lib/painelDate";
import { todayKey } from "../../lib/dailyUpdates";

/**
 * Histórico de edições (em Ajustes): o que mudou no portfólio, quando e se
 * foi você ou um agente. Uma linha por gravação, a nota do agente embaixo,
 * agrupado por dia; 50 por vez.
 */

type Filter = "todos" | Exclude<AuthorKind, "sistema">;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "voce", label: "Você" },
  { value: "agente", label: "Agentes" },
];
// Em Ajustes o Histórico vem antes do Avançado: poucas linhas, o resto em "Ver mais".
const PAGE = 10;

const time = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
/** "qua 23 dez": a gramática de data do painel. */
const dayLabel = (iso: string) => {
  const day = instantDay(iso);
  return day ? formatDayHeader(day, todayKey()) : "";
};

export default function EditLogPanel() {
  const localePath = useLocalePath();
  const [entries, setEntries] = useState<EditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("todos");
  const [shown, setShown] = useState(PAGE);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setEntries(await fetchEditLog());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () => (filter === "todos" ? entries : entries.filter((entry) => authorOf(entry).kind === filter)),
    [entries, filter],
  );

  // Por dia, na ordem em que chegaram (mais recentes primeiro).
  const days = useMemo(() => {
    const groups: { label: string; items: EditLogEntry[] }[] = [];
    for (const entry of visible.slice(0, shown)) {
      const label = dayLabel(entry.updated_at);
      if (groups[groups.length - 1]?.label !== label) groups.push({ label, items: [] });
      groups[groups.length - 1].items.push(entry);
    }
    return groups;
  }, [visible, shown]);

  if (loading && !entries.length) {
    return (
      <p className="pn-quiet pn-loading">
        <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Carregando…
      </p>
    );
  }

  return (
    <div className="pn-history">
      <div className="pn-history-bar">
        <div className="pn-segmented" role="group" aria-label="Quem editou">
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => {
                setFilter(option.value);
                setShown(PAGE);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
        <button type="button" className="pn-chip-button" disabled={loading} onClick={() => void load()}>
          {loading ? "Atualizando…" : "Atualizar"}
        </button>
      </div>

      {error && (
        <p role="alert" className="pn-error">
          {error}
        </p>
      )}
      {!error && visible.length === 0 && <p className="pn-quiet pn-empty">Nenhuma edição.</p>}

      {days.map((day) => (
        <section key={day.label} className="pn-history-day" aria-label={day.label}>
          <h3 className="pn-history-date">{day.label}</h3>
          <ol className="pn-history-list">
            {day.items.map((entry) => {
              const author = authorOf(entry);
              return (
                <li key={entry.id} className="pn-history-item">
                  <div className="pn-history-line">
                    <time className="pn-mono" dateTime={entry.updated_at} title={new Date(entry.updated_at).toLocaleString("pt-BR")}>
                      {time(entry.updated_at)}
                    </time>
                    <span className="pn-history-author" title={author.detail}>
                      {author.label}
                    </span>
                    <span className="pn-history-changes">
                      {entry.changes.map((change, index) => {
                        const link = changeLink(change);
                        const fields = fieldLabels(change.fields);
                        const text = describeChange(change);
                        return (
                          <span key={index} className="pn-history-change">
                            {link ? (
                              <Link className="pn-item-link" to={localePath(link)}>
                                {text}
                              </Link>
                            ) : (
                              text
                            )}
                            {fields.length > 0 && <span className="pn-quiet"> — {fields.join(", ")}</span>}
                          </span>
                        );
                      })}
                    </span>
                  </div>
                  {entry.note && <p className="pn-history-note">{entry.note}</p>}
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {visible.length > shown && (
        <button type="button" className="pn-link" onClick={() => setShown((count) => count + PAGE)}>
          Ver mais ({visible.length - shown})
        </button>
      )}
    </div>
  );
}
