import React, { useLayoutEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { dayDistance } from "../../../lib/painelDate";
import { formatDayMonth, instantDay } from "../../../lib/painelCalendar";
import type { WorkspaceProjectUpdate } from "../../../lib/workspaceProjectsService";
import EntryForm, { isSubmitEnter, SaveError, useAutoHeight } from "./EntryForm";
import EntryText from "./EntryText";
import { newestFirst, splitResult } from "./entries";
import { resize, spotOf, travel, type Spot } from "./motion";
import type { ProjectWriter } from "./useProjectWriter";
import { useStoredDraft } from "./useStoredDraft";

/** O papel milimetrado da folha. */
function Paper() {
  return (
    <svg className="pn-cad-grid" aria-hidden="true">
      <defs>
        <pattern id="pn-cad-mili" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M8 0V40M16 0V40M24 0V40M32 0V40M0 8H40M0 16H40M0 24H40M0 32H40" fill="none" stroke="currentColor" opacity=".45" />
          <path d="M.5 0V40M0 .5H40" fill="none" stroke="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#pn-cad-mili)" />
    </svg>
  );
}

const ago = (day: string, today: string) => {
  const days = Math.max(0, dayDistance(today, day));
  return days === 0 ? "hoje" : days === 1 ? "ontem" : `há ${days} dias`;
};

/** A frase começa grande e diminui até caber; só depois do menor tamanho ela é cortada. */
function usePhraseFit(ref: React.RefObject<HTMLParagraphElement | null>, text: string, board: boolean, open: boolean) {
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const phrase = ref.current;
    if (!phrase) return;
    const fit = () => {
      const narrow = window.matchMedia("(max-width: 640px)").matches;
      const [sizes, height] = board ? [[30, 26, 22, 19], 62] : narrow ? [[34, 30, 26, 22, 19], 152] : [[56, 48, 40, 33, 27, 23], 176];
      phrase.removeAttribute("data-cut");
      for (const size of sizes as number[]) {
        phrase.style.fontSize = `${size}px`;
        if (phrase.offsetHeight <= (height as number)) break;
      }
      const over = phrase.offsetHeight > (height as number);
      setCut(over);
      if (over && !open) {
        phrase.style.setProperty("--linhas", String(Math.floor((height as number) / (parseFloat(phrase.style.fontSize) * 1.25))));
        phrase.setAttribute("data-cut", "");
      }
    };
    fit();
    // A fonte serifada chega depois da primeira medida.
    void document.fonts?.ready.then(fit);
    let width = phrase.clientWidth;
    const observer = new ResizeObserver(() => {
      if (phrase.clientWidth === width) return;
      width = phrase.clientWidth;
      fit();
    });
    observer.observe(phrase);
    return () => observer.disconnect();
  }, [ref, text, board, open]);
  return cut;
}

/** Projeto sem objetivo e sem anotação: ele escreve o objetivo aqui mesmo. */
function GoalField({ writer }: { writer: ProjectWriter }) {
  const [goal, setGoal] = useStoredDraft(`${writer.project.id}:objetivo`, "", (value) => !value.trim());
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  useAutoHeight(field, goal);
  const save = async () => {
    const text = goal.trim();
    if (!text) return;
    setError("");
    try {
      await writer.writeProject((latest) => (latest.goal === text ? null : { goal: text }));
      setGoal(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não deu para salvar. Tente de novo.");
    }
  };
  return (
    <div className="pn-cad-open">
      <textarea
        ref={field}
        rows={1}
        className="pn-cad-goal-field"
        maxLength={2000}
        aria-label="Objetivo do projeto"
        placeholder="Qual é o objetivo deste projeto?"
        value={goal}
        onChange={(event) => setGoal(event.target.value)}
        onBlur={() => void save()}
        onKeyDown={(event) => {
          if (!isSubmitEnter(event)) return;
          event.preventDefault();
          event.currentTarget.blur();
        }}
      />
      {error && <SaveError message={error} busy={writer.writing} onReload={() => void writer.reload().then(() => setError(""), () => undefined)} />}
    </div>
  );
}

interface NotebookProps {
  writer: ProjectWriter;
  today: string;
  board: boolean;
  editing: string | null;
  onEdit: (id: string | null) => void;
  onResolve: (entry: WorkspaceProjectUpdate) => void;
  onLink: (url: string) => Promise<void>;
  /** O pé da folha: "o que deu?" e Agora. */
  children?: React.ReactNode;
}

/**
 * A folha do caderno: a última coisa anotada em letra grande e, logo
 * embaixo, no mesmo papel, a linha em que ele escreve a próxima. Com o
 * quadro aberto ela vira uma faixa.
 */
export default function Notebook({ writer, today, board, editing, onEdit, onResolve, onLink, children }: NotebookProps) {
  const { project } = writer;
  const entries = newestFirst(project.updates);
  const headline = entries[0];
  const shown = headline ? splitResult(headline) : null;
  const text = shown?.body ?? project.goal;
  const [expanded, setExpanded] = useState(false);
  const sheet = useRef<HTMLElement>(null);
  const phrase = useRef<HTMLParagraphElement>(null);
  const cut = usePhraseFit(phrase, text, board, expanded);

  // Onde estavam a folha e a frase antes de o quadro abrir ou fechar. Lido
  // durante o desenho, porque depois dele a tela já mudou.
  const lastBoard = useRef(board);
  const before = useRef<{ sheet: DOMRect | null; phrase: Spot | null } | null>(null);
  if (lastBoard.current !== board && !before.current && sheet.current) {
    before.current = { sheet: sheet.current.getBoundingClientRect(), phrase: spotOf(phrase.current) };
  }
  useLayoutEffect(() => {
    lastBoard.current = board;
    const from = before.current;
    before.current = null;
    if (!from) return;
    // Nesta ordem: depois que a folha começa a se mexer, as medidas já não são as finais.
    travel(phrase.current, from.phrase, 420);
    resize(sheet.current, from.sheet, phrase.current);
  }, [board]);

  // A linha escrita sobe para o lugar da frase grande; a anterior desce para o Histórico.
  const saving = useRef<{ field: Spot | null; phrase: Spot | null; previous?: string } | null>(null);
  const lastHeadline = useRef(headline?.id);
  useLayoutEffect(() => {
    if (lastHeadline.current === headline?.id) return;
    lastHeadline.current = headline?.id;
    setExpanded(false);
    const from = saving.current;
    saving.current = null;
    if (!from) return;
    travel(phrase.current, from.field);
    if (from.previous) travel(document.querySelector(`[data-entry="${CSS.escape(from.previous)}"] p`), from.phrase);
  }, [headline?.id]);

  const day = headline ? instantDay(headline.created_at) : "";
  const label = !headline ? (
    <span className="pn-cad-label">
      <b>Nada anotado ainda</b> · objetivo
    </span>
  ) : (
    <span className="pn-cad-label">
      {shown?.task ? (
        <b className="pn-cad-task-name">{shown.task}</b>
      ) : (
        <b>
          {headline.kind === "blocker"
            ? headline.resolved
              ? "Impedimento resolvido"
              : "Travado desde"
            : headline.kind === "decision"
              ? "Última decisão"
              : "Última anotação"}
        </b>
      )}
      {" · "}
      <time dateTime={headline.created_at}>{`${formatDayMonth(day, today)}, ${ago(day, today)}`}</time>
    </span>
  );
  // Apagado em outra sessão no meio da edição: o texto dele continua na tela.
  const edited = useRef<WorkspaceProjectUpdate | null>(null);
  const found = entries.find((entry) => entry.id === editing);
  if (found) edited.current = found;
  const lost = editing && !found && edited.current?.id === editing ? edited.current : null;
  const blockers = entries.filter((entry) => entry !== headline && entry.kind === "blocker" && !entry.resolved);

  return (
    <section ref={sheet} className="pn-cad-sheet" data-board={board || undefined} aria-label="Caderno">
      <div className="pn-cad-paper">
        <Paper />
        {headline && editing === headline.id ? (
          <EntryForm key={headline.id} writer={writer} entry={headline} onClose={() => onEdit(null)} />
        ) : !text ? (
          <GoalField writer={writer} />
        ) : (
          <div className="pn-cad-open">
            <div className="pn-cad-open-head">
              {label}
              {headline?.kind === "blocker" && (
                <button type="button" className="pn-link" onClick={() => onResolve(headline)}>
                  {headline.resolved ? "Reabrir" : "Resolver"}
                </button>
              )}
              {headline && (
                <button
                  type="button"
                  className="pn-icon-button pn-cad-edit"
                  title="Editar"
                  aria-label={`Editar registro: ${headline.body.slice(0, 60)}`}
                  onClick={() => onEdit(headline.id)}
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
              )}
            </div>
            <p ref={phrase} className="pn-cad-phrase">
              <EntryText>{text}</EntryText>
            </p>
            {(cut || expanded) && (
              <button type="button" className="pn-link" onClick={() => setExpanded((value) => !value)}>
                {expanded ? "Mostrar menos" : "Ler tudo"}
              </button>
            )}
          </div>
        )}
        <EntryForm
          key="nova"
          writer={writer}
          justResolved={headline?.kind === "blocker" && headline.resolved}
          onLink={onLink}
          onSaving={(field) => {
            saving.current = { field: spotOf(field), phrase: spotOf(phrase.current), previous: headline?.id };
          }}
        />
      </div>
      {lost && (
        <div className="pn-cad-foot">
          <EntryForm key={lost.id} writer={writer} entry={lost} onClose={() => onEdit(null)} />
        </div>
      )}
      {blockers.map((entry) =>
        editing === entry.id ? (
          <div key={entry.id} className="pn-cad-foot">
            <EntryForm writer={writer} entry={entry} onClose={() => onEdit(null)} />
          </div>
        ) : (
          <div key={entry.id} className="pn-cad-foot pn-cad-blocker" data-entry={entry.id}>
            <span className="pn-cad-label">Travado</span>
            <p>
              <EntryText>{entry.body}</EntryText>
            </p>
            <button
              type="button"
              className="pn-icon-button"
              title="Editar"
              aria-label={`Editar registro: ${entry.body.slice(0, 60)}`}
              onClick={() => onEdit(entry.id)}
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
            <button type="button" className="pn-link" onClick={() => onResolve(entry)}>
              Resolver
            </button>
          </div>
        ),
      )}
      {children}
    </section>
  );
}
