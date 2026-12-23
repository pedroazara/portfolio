import React, { useEffect, useId, useRef, useState } from "react";
import { menuItems, onMenuKeyDown, openKey } from "./menuKeys";
import { useMenuFlip } from "./useMenuFlip";

export interface MenuItem {
  label: string;
  onSelect: () => void;
  /** Para escolhas (o projeto da tarefa): marca a atual. */
  checked?: boolean;
  /** Linha fina antes do item. */
  separated?: boolean;
}

interface MenuProps {
  /** Nome do botão e do menu ("Projeto de Slides da banca", "Mais ações: …"). */
  label: string;
  /** O que o botão mostra. Sem isto, o próprio `label`. */
  children?: React.ReactNode;
  items: MenuItem[];
  buttonClassName?: string;
  /** Abre para a direita do botão (quando ele está na beira esquerda). */
  alignStart?: boolean;
  /** O botão continua focável (aria-disabled), só não abre. */
  disabled?: boolean;
  title?: string;
  /** Marca o botão como preenchido (`data-set`), para o CSS dos cartões. */
  set?: boolean;
  /** Linha de título visível no topo do menu ("Virar tarefa para"). */
  heading?: string;
}

/**
 * Menu pequeno, com o mesmo jeito do menu Data: abre embaixo do botão,
 * setas sobem e descem, Esc e clique fora fecham, escolher fecha.
 * `role="menu"` não é diálogo, então não bloqueia o Ctrl K.
 */
export default function Menu({
  label,
  children,
  items,
  buttonClassName = "pn-chip-button",
  alignStart = false,
  disabled,
  title,
  set,
  heading,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const startAt = useRef<"first" | "last" | null>(null);
  const menuId = useId();
  const up = useMenuFlip(open, root);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    const items = menuItems(root.current);
    const target =
      startAt.current === "last"
        ? items.at(-1)
        : startAt.current === "first"
          ? items[0]
          : (root.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? items[0]);
    startAt.current = null;
    target?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const close = (focusButton = true) => {
    setOpen(false);
    if (focusButton) button.current?.focus();
  };

  const radio = items.some((item) => item.checked !== undefined);
  return (
    <div
      className="pn-menu-anchor"
      ref={root}
      onKeyDown={(event) => {
        if (open) onMenuKeyDown(event, root.current, () => close());
      }}
      onBlur={(event) => {
        if (open && event.relatedTarget && !root.current?.contains(event.relatedTarget as Node)) close(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={buttonClassName}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={children ? label : undefined}
        title={title}
        data-set={set ? "" : undefined}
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
        {children ?? label}
      </button>
      {open && (
        <div className={`pn-menu${alignStart ? " pn-menu-start" : ""}${up ? " pn-menu-up" : ""}`} id={menuId} role="menu" aria-label={label}>
          {heading && (
            <p className="pn-menu-head" aria-hidden="true">
              {heading}
            </p>
          )}
          {items.map((item, index) => (
            <React.Fragment key={`${index}-${item.label}`}>
              {item.separated && <div className="pn-menu-rule" role="separator" />}
              <button
                type="button"
                role={radio ? "menuitemradio" : "menuitem"}
                tabIndex={-1}
                aria-checked={radio ? Boolean(item.checked) : undefined}
                className="pn-menu-item"
                onClick={() => {
                  close();
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
