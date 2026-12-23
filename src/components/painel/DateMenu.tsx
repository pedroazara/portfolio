import React, { useEffect, useId, useRef, useState } from "react";
import { dateMenuOptions } from "../../lib/painelToday";

interface DateMenuProps {
  /** Hoje em São Paulo. */
  today: string;
  /** Segunda-feira da semana que a grade mostra: os 7 dias do menu são dela. */
  weekFrom: string;
  /** Data atual da tarefa, para marcar no menu e mostrar "Tirar data". */
  value: string | null;
  /** Nome da tarefa, para o rótulo do botão ("Data de Comprar BME280"). */
  itemLabel: string;
  onPick: (day: string | null) => void;
  disabled?: boolean;
  /** Mostra isto no botão ("sex 25") em vez de "Data"; o nome passa a incluir o texto. */
  display?: string;
  /** Marca o botão como atrasado (cor do acento). */
  late?: boolean;
  /** Abre para a direita do botão. */
  alignStart?: boolean;
  /** Botão discreto, sem borda (cartões de tarefa). */
  quiet?: boolean;
}

/**
 * O botão Data, igual em todo lugar: Hoje · Amanhã · os 7 dias da semana
 * visível · Escolher dia · Tirar data. Fecha com Esc, com um clique fora ou
 * ao escolher.
 */
export default function DateMenu({
  today,
  weekFrom,
  value,
  itemLabel,
  onPick,
  disabled,
  display,
  late = false,
  alignStart = false,
  quiet = false,
}: DateMenuProps) {
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    root.current?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const close = (focusButton = true) => {
    setOpen(false);
    setChoosing(false);
    if (focusButton) button.current?.focus();
  };
  const pick = (day: string | null) => {
    close();
    onPick(day);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      // Não deixa o Esc chegar ao diálogo por baixo.
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(
      root.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    items[(index + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  };

  const options = dateMenuOptions(today, weekFrom);
  return (
    <div
      className="pn-menu-anchor"
      ref={root}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        // Tab para fora fecha o menu sem roubar o foco de volta.
        if (open && event.relatedTarget && !root.current?.contains(event.relatedTarget as Node)) close(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={quiet ? `pn-meta-button${display ? " pn-mono" : ""}` : "pn-chip-button"}
        data-late={late || undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={display ? `Data de ${itemLabel}: ${display}` : `Data de ${itemLabel}`}
        disabled={disabled}
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        {display ?? "Data"}
      </button>
      {open && (
        <div className={`pn-menu${alignStart ? " pn-menu-start" : ""}`} id={menuId} role="menu" aria-label={`Data de ${itemLabel}`}>
          {options.map((option, index) => (
            <React.Fragment key={`${option.label}-${option.day}`}>
              {index === 2 && <div className="pn-menu-rule" role="separator" />}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={value === option.day}
                className="pn-menu-item"
                onClick={() => pick(option.day)}
              >
                {option.label}
              </button>
            </React.Fragment>
          ))}
          <div className="pn-menu-rule" role="separator" />
          {choosing ? (
            <form
              className="pn-menu-date"
              onSubmit={(event) => {
                event.preventDefault();
                if (chosen) pick(chosen);
              }}
            >
              <input
                type="date"
                aria-label="Escolher dia"
                autoFocus
                value={chosen}
                onChange={(event) => setChosen(event.target.value)}
              />
              <button type="submit" className="pn-chip-button" disabled={!chosen}>
                OK
              </button>
            </form>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="pn-menu-item"
              onClick={() => {
                setChosen(value ?? today);
                setChoosing(true);
              }}
            >
              Escolher dia
            </button>
          )}
          {value && (
            <button type="button" role="menuitem" className="pn-menu-item" onClick={() => pick(null)}>
              Tirar data
            </button>
          )}
        </div>
      )}
    </div>
  );
}
