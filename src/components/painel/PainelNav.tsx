import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, FileText, Link2, LogOut, Moon, Plus, Settings, Sun } from "lucide-react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import type { AdminHubTab } from "../../lib/adminHubTabs";
import { formatFullShort, isoWeek } from "../../lib/painelDate";
import { useToday } from "./useToday";

const MORE_ICON: Partial<Record<AdminHubTab, React.ReactNode>> = {
  rascunhos: <FileText size={16} aria-hidden="true" />,
  links: <Link2 size={16} aria-hidden="true" />,
  administracao: <Settings size={16} aria-hidden="true" />,
};

export const NAV_LABEL: Record<Exclude<AdminHubTab, "estudos">, string> = {
  hoje: "Hoje",
  ideias: "Ideias",
  projetos: "Projetos",
  rascunhos: "Rascunhos",
  links: "Links",
  administracao: "Ajustes",
};

const MAIN: (keyof typeof NAV_LABEL)[] = ["hoje", "ideias", "projetos"];
const SECONDARY: (keyof typeof NAV_LABEL)[] = ["rascunhos", "links", "administracao"];

interface NavProps {
  tab: AdminHubTab;
  path: (tab: AdminHubTab) => string;
  darkMode: boolean;
  onToggleTheme: () => void;
  onLogout?: () => void;
  /** Sai do painel pelo link da marca, depois de gravar os rascunhos. */
  onLeave: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  homePath: string;
  leaving: boolean;
  preview: boolean;
}

function NavLink({
  tab,
  current,
  path,
  onClick,
  icon,
}: {
  tab: keyof typeof NAV_LABEL;
  current: AdminHubTab;
  path: NavProps["path"];
  onClick?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <Link
      to={path(tab)}
      aria-current={current === tab ? "page" : undefined}
      // O Plano da Sapê mora dentro do Hoje: a aba fica marcada, sem ser a página.
      data-parent={current === "estudos" && tab === "hoje" ? true : undefined}
      className="pn-nav-link"
      onClick={onClick}
    >
      {icon}
      <span className="pn-nav-label">{NAV_LABEL[tab]}</span>
    </Link>
  );
}

function ThemeButton({ darkMode, onToggleTheme }: Pick<NavProps, "darkMode" | "onToggleTheme">) {
  return (
    <button
      type="button"
      className="pn-nav-action"
      onClick={onToggleTheme}
      aria-label={darkMode ? "Ativar tema claro" : "Ativar tema escuro"}
    >
      {darkMode ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
      <span aria-hidden="true">{darkMode ? "Tema claro" : "Tema escuro"}</span>
    </button>
  );
}

function LogoutButton({ onLogout }: { onLogout: () => void }) {
  return (
    <button type="button" className="pn-nav-action" onClick={onLogout}>
      <LogOut size={16} aria-hidden="true" />
      <span>Sair</span>
    </button>
  );
}

/**
 * Cabeçalho do painel, irmão do "Pedro Ázara / blog": a assinatura em texto,
 * o tema em cima; embaixo, as telas como abas sublinhadas. No
 * celular fica só a assinatura (a navegação vai para a barra de baixo).
 */
export function PainelHeader(props: NavProps) {
  const { tab, path, darkMode, onToggleTheme, onLogout, onLeave, homePath, leaving } = props;
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header className="pn-header" data-scrolled={scrolled || undefined}>
      <div className="pn-header-inner">
        <div className="pn-header-top">
          <Link
            className="pn-brand"
            to={homePath}
            aria-label="Pedro Ázara — ir para o portfólio"
            aria-busy={leaving}
            title="Ir para o portfólio"
            onClick={onLeave}
          >
            <span className="pn-brand-name">Pedro Ázara</span>
            <span className="pn-brand-slash"> / painel</span>
          </Link>
          <div className="pn-header-tools">
            <button
              type="button"
              className="pn-header-icon"
              onClick={onToggleTheme}
              aria-label={darkMode ? "Ativar tema claro" : "Ativar tema escuro"}
              title={darkMode ? "Tema claro" : "Tema escuro"}
            >
              {darkMode ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            </button>
            {onLogout && (
              <button type="button" className="pn-header-text" onClick={onLogout}>
                <LogOut size={14} aria-hidden="true" />
                Sair
              </button>
            )}
          </div>
        </div>
        <nav className="pn-nav" aria-label="Navegação do painel">
          <ul>
            {MAIN.map((key) => (
              <li key={key}>
                <NavLink tab={key} current={tab} path={path} />
              </li>
            ))}
            {SECONDARY.map((key) => (
              <li key={key}>
                <NavLink tab={key} current={tab} path={path} />
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}

/** Barra inferior do celular: Hoje · Ideias · (+) · Projetos · Mais. */
export function PainelTabBar(props: NavProps & { onCapture: () => void }) {
  const { tab, path, darkMode, onToggleTheme, onLogout, onLeave, homePath, leaving, onCapture } = props;
  const [moreOpen, setMoreOpen] = useState(false);
  const inMore = SECONDARY.includes(tab as keyof typeof NAV_LABEL);
  return (
    <>
      <nav className="pn-tabbar" aria-label="Navegação do painel">
        <NavLink tab="hoje" current={tab} path={path} />
        <NavLink tab="ideias" current={tab} path={path} />
        <button type="button" className="pn-tabbar-add" aria-label="Anotar uma ideia" onClick={onCapture}>
          <Plus size={22} aria-hidden="true" />
        </button>
        <NavLink tab="projetos" current={tab} path={path} />
        <button
          type="button"
          className="pn-nav-link"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          data-current={inMore || undefined}
          aria-describedby={inMore ? "pn-more-current" : undefined}
          onClick={() => setMoreOpen(true)}
        >
          Mais
        </button>
        {inMore && (
          <span id="pn-more-current" className="sr-only">
            Tela atual: {NAV_LABEL[tab as keyof typeof NAV_LABEL]}
          </span>
        )}
      </nav>
      {moreOpen && (
        <WorkspaceDialog title="Mais" onClose={() => setMoreOpen(false)}>
          <div className="pn-dialog-body pn-more">
            <ul>
              {SECONDARY.map((key) => (
                <li key={key}>
                  <NavLink tab={key} current={tab} path={path} icon={MORE_ICON[key]} onClick={() => setMoreOpen(false)} />
                </li>
              ))}
              <li>
                <Link
                  className="pn-nav-link"
                  to={homePath}
                  aria-busy={leaving}
                  onClick={(event) => {
                    setMoreOpen(false);
                    onLeave(event);
                  }}
                >
                  <ArrowUpRight size={16} aria-hidden="true" />
                  Ver o portfólio
                </Link>
              </li>
            </ul>
            <div className="pn-more-actions">
              <ThemeButton darkMode={darkMode} onToggleTheme={onToggleTheme} />
              {onLogout && (
                <LogoutButton
                  onLogout={() => {
                    setMoreOpen(false);
                    onLogout();
                  }}
                />
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </>
  );
}

/**
 * Rodapé mono, como o do site, servindo de barra de estado: onde as coisas
 * gravam, a semana e a data; à direita, o atalho de anotar e o portfólio.
 * No celular fica só a parte da esquerda, acima da barra de baixo.
 */
export function PainelFooter({
  preview,
  homePath,
  onLeave,
}: {
  preview: boolean;
  homePath: string;
  onLeave: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const today = useToday();
  return (
    <footer className="pn-footer">
      <div className="pn-footer-inner">
        <p className="pn-footer-state">
          <span className="pn-footer-dot" data-preview={preview || undefined} aria-hidden="true" />
          <span>{preview ? "prévia local · nada vai para a nuvem" : "na nuvem"}</span>
          <span aria-hidden="true">·</span>
          <span>semana {isoWeek(today)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatFullShort(today)}</span>
        </p>
        <p className="pn-footer-tools">
          <span>
            <kbd>Ctrl K</kbd> anotar
          </span>
          <span aria-hidden="true">·</span>
          <Link to={homePath} onClick={onLeave}>
            Ver o portfólio <ArrowUpRight size={12} aria-hidden="true" />
          </Link>
        </p>
      </div>
    </footer>
  );
}
