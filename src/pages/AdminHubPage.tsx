import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Loader2, X } from "lucide-react";
import LinkVault from "../components/LinkVault";
import DraftsPanel from "../components/DraftsPanel";
import ProjectsPage from "../components/painel/ProjectsPage";
import StudyPanel from "../components/admin/StudyPanel";
import EditLogPanel from "../components/admin/EditLogPanel";
import type { PortfolioAdminPanelProps } from "../components/admin/PortfolioAdminPanel";
import { PainelFooter, PainelHeader, PainelTabBar } from "../components/painel/PainelNav";
import { IdeaCaptureDialog } from "../components/painel/IdeaCapture";
import { ToastProvider, useToast } from "../components/painel/Toast";
import HabitsDialog from "../components/painel/HabitsDialog";
import TodayPage from "../components/painel/TodayPage";
import IdeasPage from "../components/painel/IdeasPage";
import { AdminHubTab, adminHubPath, HABITS_PARAM, withoutParam } from "../lib/adminHubTabs";
import { usePersonalWorkspace } from "../hooks/usePersonalWorkspace";
import { useWorkspaceProjects } from "../hooks/useWorkspaceProjects";
import { useStudyPlan } from "../hooks/useStudyPlan";
import { useDailyTips } from "../hooks/useDailyTips";
import { useTodayHabits } from "../hooks/useTodayHabits";
import { forgetGoogleAgenda } from "../hooks/useGoogleAgenda";
import { useToday } from "../components/painel/useToday";
import { isDevPreview } from "../lib/devPreview";
import { useLocalePath } from "../lib/routes";
import type { Project } from "../types";
import Lead from "../components/painel/Lead";
import "../components/painel/painel.css";
import "../components/painel/trilhos.css";
import "../components/painel/painelFx.css";

// Backups, tradução e companhia só são baixados quando a tela abre.
const PortfolioAdminPanel = lazy(() => import("../components/admin/PortfolioAdminPanel"));

export type { AdminHubTab } from "../lib/adminHubTabs";

/** Título das telas que ainda não desenham o próprio. */
const PAGE_TITLE: Partial<Record<AdminHubTab, string>> = {
  administracao: "Ajustes",
};

/** A frase de abertura dessas telas. */
const PAGE_LEAD: Partial<Record<AdminHubTab, string>> = {
  administracao: "O site, os backups, a conta e o histórico do que mudou.",
};

const GOOGLE_RETURN: Record<string, string> = {
  conectado: "Google Agenda conectado",
  cancelado: "Conexão cancelada",
  erro: "Não deu para conectar",
};

interface Props {
  tab: AdminHubTab;
  portfolioProjects: Project[];
  portfolioLoading?: boolean;
  portfolioError?: boolean;
  authorName?: string;
  darkMode?: boolean;
  onToggleTheme: () => void;
  admin: PortfolioAdminPanelProps;
}

const REVALIDATE_MS = 5 * 60_000;

/**
 * Com o cache no casco, o Hoje e o Plano não remontam do zero; então relê
 * por trás (sem "Carregando…") ao entrar neles, quando o dia vira e a cada
 * 5 minutos com a aba visível, para o que um agente gravou pelo MCP aparecer
 * sem trocar de aba do navegador. A primeira carga é a dos próprios ganchos.
 */
function useRevalidateOnEnter(tab: AdminHubTab, ...reloads: Array<() => Promise<void>>) {
  const today = useToday();
  const mounted = useRef(false);
  const reloadsRef = useRef(reloads);
  reloadsRef.current = reloads;
  const active = tab === "hoje" || tab === "estudos";
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (active) reloadsRef.current.forEach((reload) => void reload());
  }, [tab, today, active]);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") reloadsRef.current.forEach((reload) => void reload());
    }, REVALIDATE_MS);
    return () => window.clearInterval(timer);
  }, [active]);
}

export default function AdminHubPage(props: Props) {
  return (
    <ToastProvider>
      <Hub {...props} />
    </ToastProvider>
  );
}

function Hub({
  tab,
  portfolioProjects,
  portfolioLoading = false,
  portfolioError = false,
  darkMode = false,
  onToggleTheme,
  admin,
}: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const localePath = useLocalePath();
  const notify = useToast();
  const params = new URLSearchParams(location.search);
  const requestedId = params.get("item");
  const requestedPortfolioId = params.get("portfolio");
  const { data, loading, error, refresh } = usePersonalWorkspace();
  const projectState = useWorkspaceProjects();
  // O plano, as dicas e os hábitos ficam aqui, como as tarefas: voltar ao
  // Hoje (ou ir ao Plano) mostra o que já estava carregado, sem "Carregando…".
  const study = useStudyPlan();
  const tips = useDailyTips();
  const habits = useTodayHabits();
  useRevalidateOnEnter(tab, study.reload, tips.reload, habits.reload);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [habitsOpen, setHabitsOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  const leavingRef = useRef(false);
  const [visitedEditors, setVisitedEditors] = useState<Set<AdminHubTab>>(
    () => new Set([tab]),
  );
  useEffect(() => {
    setVisitedEditors((current) =>
      current.has(tab) ? current : new Set([...current, tab]),
    );
  }, [tab]);
  const preview = isDevPreview();
  const path = (key: AdminHubTab) => localePath(adminHubPath(key));
  const go = (key: AdminHubTab, id?: string) => {
    navigate(`${path(key)}${id ? `?item=${encodeURIComponent(id)}` : ""}`);
  };
  const leaveWorkspace = async (action: () => void | Promise<void>) => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    setLeaveError("");
    const pending: Promise<void>[] = [];
    window.dispatchEvent(
      new CustomEvent("admin-workspace-before-leave", { detail: { pending } }),
    );
    try {
      await Promise.all(pending);
      await action();
    } catch {
      setLeaveError(
        "Não deu para salvar seu texto. Tente de novo antes de sair; sua edição continua aqui.",
      );
    } finally {
      leavingRef.current = false;
      setLeaving(false);
    }
  };
  const onLeave = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void leaveWorkspace(() => navigate(localePath("/")));
  };
  // Sair também é deixar o painel: os rascunhos pendentes gravam antes,
  // enquanto a sessão ainda vale.
  // A agenda guardada para não piscar ao trocar de tela não passa para a próxima sessão.
  const onLogout =
    admin.onLogout &&
    (() =>
      leaveWorkspace(async () => {
        forgetGoogleAgenda();
        await admin.onLogout!();
      }));

  // Ctrl/⌘ K abre a captura em qualquer tela, menos com outro diálogo aberto.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.code !== "KeyK" && event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      if (!document.querySelector('[role="dialog"], [aria-modal="true"]')) setCaptureOpen(true);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);

  // Ao trocar de tela, o foco vai para o título novo, que o leitor de tela
  // lê. Não na primeira montagem, nem com ?item= (a tela foca o que abriu).
  const firstTab = useRef(true);
  useEffect(() => {
    if (firstTab.current) {
      firstTab.current = false;
      return;
    }
    if (new URLSearchParams(window.location.search).has("item")) return;
    // A tela nova pode chegar depois de um Ctrl+K: não tira o foco do diálogo aberto.
    if (document.querySelector('[aria-modal="true"]')) return;
    const title = document.querySelector<HTMLElement>(".pn-content h1");
    if (!title) return;
    title.tabIndex = -1;
    title.focus();
  }, [tab]);

  // Ajustes#historico (o antigo /atividade): a seção chega tarde (a tela é
  // carregada sob demanda e as seções de cima crescem ao carregar), então
  // procura o alvo e acompanha por um instante, até a pessoa mexer na página.
  useEffect(() => {
    if (tab !== "administracao" || location.hash !== "#historico") return;
    let frame = 0;
    let tries = 0;
    let stop = false;
    let observer: ResizeObserver | null = null;
    const cancel = () => {
      stop = true;
      observer?.disconnect();
    };
    const align = () => {
      if (!stop) document.getElementById("historico")?.scrollIntoView({ block: "start" });
    };
    const seek = () => {
      if (stop) return;
      if (document.getElementById("historico")) {
        align();
        observer = new ResizeObserver(align);
        observer.observe(document.body);
        window.setTimeout(cancel, 2000);
        return;
      }
      if (++tries < 300) frame = requestAnimationFrame(seek);
    };
    seek();
    const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    for (const name of events) window.addEventListener(name, cancel, { passive: true });
    return () => {
      cancel();
      cancelAnimationFrame(frame);
      for (const name of events) window.removeEventListener(name, cancel);
    };
  }, [tab, location.hash]);

  // Volta do Google (/admin/painel?google=…) e atalho dos hábitos (?habitos=1).
  const googleReturn = params.get("google");
  const habitsRequested = params.has(HABITS_PARAM);
  useEffect(() => {
    if (tab !== "hoje" || (!googleReturn && !habitsRequested)) return;
    if (googleReturn) {
      notify({
        message: GOOGLE_RETURN[googleReturn] ?? GOOGLE_RETURN.erro,
        tone: GOOGLE_RETURN[googleReturn] && googleReturn !== "erro" ? undefined : "error",
      });
    }
    if (habitsRequested) setHabitsOpen(true);
    const search = withoutParam(withoutParam(location.search, "google"), HABITS_PARAM);
    navigate({ pathname: location.pathname, search, hash: location.hash }, { replace: true });
  }, [tab, googleReturn, habitsRequested, location.pathname, location.search, location.hash, navigate, notify]);

  const navProps = {
    tab,
    path,
    darkMode,
    onToggleTheme,
    onLogout,
    onLeave,
    homePath: localePath("/"),
    leaving,
    preview,
  };

  return (
    <div className="pn-root">
      <PainelHeader {...navProps} />
      <div className="pn-main">
        <div className="pn-content">
          <div key={tab} className="pn-tab">
          {tab === "estudos" && (
            <Link className="pn-back" to={path("hoje")}>
              ← Hoje
            </Link>
          )}
          {PAGE_TITLE[tab] && (
            <header className="pn-page-head pn-page-head-solo">
              <h1 className="pn-title">{PAGE_TITLE[tab]}</h1>
              {PAGE_LEAD[tab] && <Lead text={PAGE_LEAD[tab]} />}
            </header>
          )}
            {tab === "hoje" && (
              <TodayPage
                tasks={data.tasks}
                tasksLoading={loading}
                tasksError={error}
                onRetryTasks={() => void refresh()}
                projects={projectState.projects}
                path={path}
                onOpenHabits={() => setHabitsOpen(true)}
                study={study}
                tips={tips}
                habits={habits}
              />
            )}
            {tab === "ideias" && (
              <IdeasPage
                notes={data.notes}
                tasks={data.tasks}
                loading={loading}
                error={error}
                onRetry={() => void refresh()}
                projects={projectState.projects}
                path={path}
                requestedId={requestedId}
              />
            )}
            {tab === "projetos" && (
              <ProjectsPage
                projects={projectState.projects}
                portfolioProjects={portfolioProjects}
                portfolioLoading={portfolioLoading}
                portfolioError={portfolioError}
                requestedPortfolioId={requestedPortfolioId}
                loading={projectState.loading}
                error={projectState.error}
                onReload={async () => {
                  await Promise.all([projectState.refresh({ throwOnError: true }), refresh()]);
                }}
                workspace={data}
                workspaceLoading={loading}
                workspaceError={error}
                requestedId={requestedId}
                onOpenItem={(target, id) => go(target === "tarefas" ? "ideias" : target, id)}
                onSelectProject={(id, options) => {
                  navigate(
                    `${path("projetos")}${id ? `?item=${encodeURIComponent(id)}` : ""}`,
                    { replace: !options?.push },
                  );
                }}
              />
            )}
            {tab === "estudos" && <StudyPanel study={study} />}
            {tab === "links" && <LinkVault requestedId={requestedId} />}
            {tab === "administracao" && (
              <Suspense
                fallback={
                  <p className="pn-quiet pn-loading">
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Carregando…
                  </p>
                }
              >
                <PortfolioAdminPanel {...admin}>
                  <section id="historico" aria-labelledby="pn-historico" className="pn-settings-section">
                    <h2 id="pn-historico" className="pn-section-title">
                      Histórico de edições
                    </h2>
                    <EditLogPanel />
                  </section>
                </PortfolioAdminPanel>
              </Suspense>
            )}
          </div>
          {/* Fica montado depois da primeira visita: é ele que grava o texto pendente ao sair. */}
          {(visitedEditors.has("rascunhos") || tab === "rascunhos") && (
            <div hidden={tab !== "rascunhos"}>
              <DraftsPanel requestedId={tab === "rascunhos" ? requestedId : null} />
            </div>
          )}
        </div>
        <PainelFooter preview={preview} homePath={localePath("/")} onLeave={onLeave} />
      </div>
      <PainelTabBar {...navProps} onCapture={() => setCaptureOpen(true)} />
      {captureOpen && <IdeaCaptureDialog onClose={() => setCaptureOpen(false)} />}
      {habitsOpen && <HabitsDialog onClose={() => setHabitsOpen(false)} />}
      {leaveError && (
        <div role="alert" className="pn-toast pn-toast-error pn-leave-error">
          <span className="pn-toast-message">{leaveError}</span>
          <button
            type="button"
            className="pn-icon-button"
            aria-label="Fechar erro de salvamento"
            onClick={() => setLeaveError("")}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
