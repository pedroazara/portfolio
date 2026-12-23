import React, { useState } from "react";
import { Link } from "react-router-dom";
import { LogOut, Moon, Plus, Sun } from "lucide-react";
import PortfolioBrand from "../PortfolioBrand";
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

/** Barra lateral do desktop. */
export function PainelSidebar(props: NavProps) {
  const { tab, path, darkMode, onToggleTheme, onLogout, onLeave, homePath, leaving, preview } = props;
  return (
    <aside className="pn-sidebar" aria-label="Painel pessoal">
      <Link
        className="pn-brand"
        to={homePath}
        aria-label="Pedro Ázara — ir para o portfólio"
        aria-busy={leaving}
        title="Ir para o portfólio"
        onClick={onLeave}
      >
        <PortfolioBrand compact />
      </Link>
      <nav className="pn-nav" aria-label="Navegação do painel">
        <ul>
          {MAIN.map((key) => (
            <li key={key}>
              <NavLink tab={key} current={tab} path={path} />
            </li>
          ))}
        </ul>
        <hr className="pn-nav-rule" />
        <ul>
          {SECONDARY.map((key) => (
            <li key={key}>
              <NavLink tab={key} current={tab} path={path} />
            </li>
          ))}
        </ul>
      </nav>
      <div className="pn-sidebar-foot">
        {preview && <p className="pn-preview">Prévia local</p>}
        <ThemeButton darkMode={darkMode} onToggleTheme={onToggleTheme} />
        {onLogout && <LogoutButton onLogout={onLogout} />}
      </div>
    </aside>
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
