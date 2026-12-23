import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LogOut, Moon, Plus, Sun } from "lucide-react";
import WorkspaceDialog from "../admin/WorkspaceDialog";
import type { AdminHubTab } from "../../lib/adminHubTabs";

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

function NavLink({ tab, current, path, onClick }: { tab: keyof typeof NAV_LABEL; current: AdminHubTab; path: NavProps["path"]; onClick?: () => void }) {
  return (
    <Link
      to={path(tab)}
      aria-current={current === tab ? "page" : undefined}
      // O Plano da Sapê mora dentro do Hoje: a aba fica marcada, sem ser a página.
      data-parent={current === "estudos" && tab === "hoje" ? true : undefined}
      className="pn-nav-link"
      onClick={onClick}
    >
      {NAV_LABEL[tab]}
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

/** Hora em mono no canto do cabeçalho; anda de minuto em minuto. */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      setNow(new Date());
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    return () => window.clearTimeout(timer);
  }, []);
  const time = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return (
    <time className="pn-clock" dateTime={now.toISOString()} aria-hidden="true">
      {time}
    </time>
  );
}

/**
 * Cabeçalho do painel, irmão do "Pedro Ázara / blog": a assinatura em texto,
 * a hora e o tema em cima; embaixo, as telas como abas sublinhadas. No
 * celular fica só a assinatura (a navegação vai para a barra de baixo).
 */
export function PainelHeader(props: NavProps) {
  const { tab, path, darkMode, onToggleTheme, onLogout, onLeave, homePath, leaving, preview } = props;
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
            {preview && (
              <span className="pn-preview" title="Prévia local: nada vai para a nuvem">
                prévia
              </span>
            )}
            <Clock />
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
            <li className="pn-nav-gap" aria-hidden="true" />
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
                  <NavLink tab={key} current={tab} path={path} onClick={() => setMoreOpen(false)} />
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
