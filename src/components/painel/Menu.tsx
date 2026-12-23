import React, { useEffect, useId, useRef, useState } from "react";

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
  disabled?: boolean;
  title?: string;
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
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    const first =
      root.current?.querySelector<HTMLElement>('[aria-checked="true"]') ??
      root.current?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]');
    first?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const close = (focusButton = true) => {
    setOpen(false);
    if (focusButton) button.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const options = Array.from(
      root.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? [],
    );
    const index = options.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    options[(index + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length]?.focus();
  };

  const radio = items.some((item) => item.checked !== undefined);
  return (
    <div
      className="pn-menu-anchor"
      ref={root}
      onKeyDown={onKeyDown}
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
        disabled={disabled}
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        {children ?? label}
      </button>
      {open && (
        <div className={`pn-menu${alignStart ? " pn-menu-start" : ""}`} id={menuId} role="menu" aria-label={label}>
          {items.map((item, index) => (
            <React.Fragment key={`${index}-${item.label}`}>
              {item.separated && <div className="pn-menu-rule" role="separator" />}
              <button
                type="button"
                role={radio ? "menuitemradio" : "menuitem"}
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
