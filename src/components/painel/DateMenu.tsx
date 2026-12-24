import React, { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { dateMenuOptions } from "../../lib/painelToday";
import { dayDistance } from "../../lib/painelDate";
import { menuItems, onMenuKeyDown, openKey } from "./menuKeys";
import { useMenuFlip } from "./useMenuFlip";

/** "em 2 dias", à direita de cada dia do menu (só à vista: o nome continua "sex 25"). */
const distanceHint = (day: string, today: string) => `em ${dayDistance(day, today)} dias`;

interface DateMenuProps {
  /** Hoje em São Paulo. */
  today: string;
  /**
   * De onde vêm os 7 dias do menu: no Hoje, a segunda-feira da semana da
   * grade (só os dias depois de amanhã, completados com os seguintes); fora
   * dele, depois de amanhã (`nextDaysFrom`).
   */
  weekFrom: string;
  /** Data atual da tarefa, para marcar no menu e mostrar "Tirar data". */
  value: string | null;
  /** Nome da tarefa, para o rótulo do botão ("Data de Comprar BME280"). */
  itemLabel: string;
  onPick: (day: string | null) => void;
  /** Enquanto a tarefa grava: o botão continua focável (aria-disabled), só não abre. */
  disabled?: boolean;
  /** Mostra isto no botão ("sex 25") em vez de "Data"; o nome passa a incluir o texto. */
  display?: string;
  /** Marca o botão como atrasado (mesma cor de atraso do resto do painel). */
  late?: boolean;
  /** Abre para a direita do botão. */
  alignStart?: boolean;
  /** Botão discreto, sem borda (cartões de tarefa). */
  quiet?: boolean;
  /** Ícone no lugar da palavra "Data" (o canto do cartão do quadro). */
  icon?: React.ReactNode;
  /** Nome do botão no lugar de "Data de …" ("Data da nova tarefa"). */
  label?: string;
  /** Sem "Tirar data" (o compromisso precisa de um dia). */
  required?: boolean;
  /** Dentro de um formulário: ícone de calendário, o texto e a seta ▾, para não parecer um campo de texto. */
  field?: boolean;
}

/**
 * O botão Data, igual em todo lugar: Hoje · Amanhã · 7 dias (sem repetir
 * hoje e amanhã, sem os que já passaram) · Escolher dia · Tirar data. Fecha com Esc, com um clique fora ou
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
  icon,
  label,
  required = false,
  field = false,
}: DateMenuProps) {
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const startAt = useRef<"first" | "last">("first");
  const menuId = useId();
  const up = useMenuFlip(open, root, choosing);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    const items = menuItems(root.current);
    (startAt.current === "last" ? items.at(-1) : items[0])?.focus();
    startAt.current = "first";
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

  const options = dateMenuOptions(today, weekFrom);
  const checkedIndex = value ? options.findIndex((option) => option.day === value) : -1;
  return (
    <div
      className="pn-menu-anchor"
      ref={root}
      onKeyDown={(event) => {
        if (open && !choosing) onMenuKeyDown(event, root.current, () => close());
        else if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
      onBlur={(event) => {
        // Tab para fora fecha o menu sem roubar o foco de volta.
        if (open && event.relatedTarget && !root.current?.contains(event.relatedTarget as Node)) close(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={icon ? "pn-icon-button" : quiet ? `pn-meta-button${display ? " pn-mono" : ""}` : "pn-chip-button"}
        title={icon ? "Data" : undefined}
        data-late={late || undefined}
        data-set={value ? "" : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${label ?? `Data de ${itemLabel}`}${display ? `: ${display}` : ""}`}
        aria-disabled={disabled || undefined}
        onClick={() => (open ? close(false) : !disabled && setOpen(true))}
        onKeyDown={(event) => {
          const start = open || disabled ? null : openKey(event);
          if (!start) return;
          event.preventDefault();
          startAt.current = start;
          setOpen(true);
        }}
      >
        {field ? (
          <>
            <CalendarDays size={15} aria-hidden="true" className="pn-date-field-icon" />
            <span className="pn-date-field-text">{display ?? "Data"}</span>
            <ChevronDown size={15} aria-hidden="true" className="pn-date-field-chevron" />
          </>
        ) : icon && !display ? (
          icon
        ) : (
          display ?? "Data"
        )}
      </button>
      {open && (
        <div className={`pn-menu${alignStart ? " pn-menu-start" : ""}${up ? " pn-menu-up" : ""}`}>
          <div className="pn-menu-list" id={menuId} role="menu" aria-label={label ?? `Data de ${itemLabel}`}>
            {options.map((option, index) => (
              <React.Fragment key={`${option.label}-${option.day}`}>
                {index === 2 && <div className="pn-menu-rule" role="separator" />}
                <button
                  type="button"
                  role="menuitemradio"
                  tabIndex={-1}
                  aria-checked={index === checkedIndex}
                  className="pn-menu-item"
                  data-hint={index >= 2 ? distanceHint(option.day, today) : undefined}
                  onClick={() => pick(option.day)}
                >
                  {option.label}
                </button>
              </React.Fragment>
            ))}
            <div className="pn-menu-rule" role="separator" />
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-expanded={choosing}
              className="pn-menu-item"
              onClick={() => {
                setChosen(value ?? today);
                setChoosing(true);
              }}
            >
              Escolher dia
            </button>
            {value && !required && (
              <button type="button" role="menuitem" tabIndex={-1} className="pn-menu-item" onClick={() => pick(null)}>
                Tirar data
              </button>
            )}
          </div>
          {/* O campo de data não é item de menu: fica num grupo ao lado. */}
          {choosing && (
            <div role="group" aria-label="Escolher dia">
              <form
                className="pn-menu-date"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (chosen) pick(chosen);
                }}
              >
                <input
                  type="date"
                  aria-label="Dia"
                  autoFocus
                  value={chosen}
                  onChange={(event) => setChosen(event.target.value)}
                />
                <button type="submit" className="pn-chip-button" disabled={!chosen}>
                  OK
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
