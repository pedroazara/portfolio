import React, { useState } from "react";
import { Pencil } from "lucide-react";
import { formatDayMonth, formatShortDay, instantDay } from "../../../lib/painelCalendar";
import type { WorkspaceProjectUpdate } from "../../../lib/workspaceProjectsService";
import EntryForm from "./EntryForm";
import EntryText from "./EntryText";
import { kindOf, pastEntries, searchEntries, splitResult } from "./entries";
import type { ProjectWriter } from "./useProjectWriter";

const SHOWN = 5;

interface Props {
  writer: ProjectWriter;
  today: string;
  editing: string | null;
  onEdit: (id: string | null) => void;
  onResolve: (entry: WorkspaceProjectUpdate) => void;
}

/** O que já saiu da folha, agrupado por dia. */
export default function NotebookHistory({ writer, today, editing, onEdit, onResolve }: Props) {
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState("");
  const past = pastEntries(writer.project.updates);
  if (!past.length) return null;
  const searching = Boolean(query.trim());
  const found = searching ? searchEntries(writer.project.updates, query) : past;
  const shown = searching || all ? found : found.slice(0, SHOWN);
  const days = new Map<string, WorkspaceProjectUpdate[]>();
  for (const entry of shown) {
    const day = instantDay(entry.created_at);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  // A frase da folha pode aparecer na busca; editar continua sendo lá em cima.
  const inSheet = (entry: WorkspaceProjectUpdate) => !past.some((item) => item.id === entry.id);
  return (
    <section className="pn-cad-history" aria-label="Histórico">
      <div className="pn-cad-side-head">
        <h2>Histórico</h2>
        {past.length > SHOWN && (
          <input
            type="search"
            className="pn-search"
            aria-label="Buscar no histórico"
            placeholder="Buscar"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
      </div>
      {searching && !found.length && <p className="pn-quiet">Nada encontrado.</p>}
      {[...days].map(([day, entries]) => (
        <div key={day} className="pn-cad-day">
          <p className="pn-cad-date">
            <b>{formatDayMonth(day, today)}</b> <span>{formatShortDay(day).split(" ")[0]}</span>
          </p>
          <ol>
            {entries.map((entry) => {
              if (editing === entry.id && !inSheet(entry))
                return (
                  <li key={entry.id}>
                    <EntryForm writer={writer} entry={entry} onClose={() => onEdit(null)} />
                  </li>
                );
              const { task, body } = splitResult(entry);
              return (
                <li key={entry.id} className="pn-cad-entry" data-entry={entry.id}>
                  {(entry.kind !== "progress" || task) && (
                    <span className="pn-cad-label" data-quiet={entry.resolved || Boolean(task) || undefined}>
                      <b className={task ? "pn-cad-task-name" : undefined}>
                        {task ?? `${kindOf(entry.kind).label}${entry.kind === "blocker" && entry.resolved ? " resolvido" : ""}`}
                      </b>
                      {entry.kind === "blocker" && (
                        <button type="button" className="pn-link" onClick={() => onResolve(entry)}>
                          {entry.resolved ? "Reabrir" : "Resolver"}
                        </button>
                      )}
                    </span>
                  )}
                  <p>
                    <EntryText>{body}</EntryText>
                  </p>
                  {!inSheet(entry) && (
                    <button
                      type="button"
                      className="pn-icon-button pn-cad-edit"
                      title="Editar"
                      aria-label={`Editar registro: ${entry.body.slice(0, 60)}`}
                      onClick={() => onEdit(entry.id)}
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
      {!searching && past.length > SHOWN && (
        <button type="button" className="pn-link pn-cad-more" onClick={() => setAll((value) => !value)}>
          {all ? "Mostrar só as últimas" : `Ver mais ${past.length - SHOWN}`}
        </button>
      )}
    </section>
  );
}
