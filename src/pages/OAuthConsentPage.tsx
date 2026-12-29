import { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import LoginModal from "../components/LoginModal";
import { observeAuth } from "../lib/auth";
import { isAllowedCallback } from "../lib/oauthConsent";
import { supabase } from "../lib/supabase";

/**
 * Autorização do servidor MCP remoto (server/mcp.ts). O Supabase manda o
 * navegador para cá com `?authorization_id=`; o administrador entra, confere
 * quem está pedindo e decide.
 */

type State =
  | { step: "loading" }
  | { step: "login" }
  | { step: "ask"; clientName: string; callback: string; email: string }
  | { step: "error"; message: string };

const BLOCKED = "O pedido devolveria o acesso a um endereço que não é do Claude. Nada foi autorizado.";

export default function OAuthConsentPage() {
  const [authorizationId] = useState(() => new URLSearchParams(window.location.search).get("authorization_id") || "");
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [state, setState] = useState<State>({ step: "loading" });
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => observeAuth((user) => setUserId(user?.id ?? null)), []);

  useEffect(() => {
    if (!authorizationId) {
      setState({ step: "error", message: "Este link não traz um pedido de autorização. Comece pelo Claude." });
      return;
    }
    if (userId === undefined) return;
    if (userId === null) {
      setState({ step: "login" });
      return;
    }
    let active = true;
    setState({ step: "loading" });
    supabase.auth.oauth.getAuthorizationDetails(authorizationId).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) {
        setState({ step: "error", message: "O pedido expirou ou não existe. Volte ao Claude e conecte de novo." });
      } else if (!("authorization_id" in data)) {
        // Já autorizado antes: o Supabase devolve o destino pronto.
        if (isAllowedCallback(data.redirect_url)) window.location.assign(data.redirect_url);
        else setState({ step: "error", message: BLOCKED });
      } else if (!isAllowedCallback(data.redirect_uri)) {
        setState({ step: "error", message: BLOCKED });
      } else {
        setState({ step: "ask", clientName: data.client.name, callback: new URL(data.redirect_uri).host, email: data.user.email });
      }
    }).catch(() => {
      if (active) setState({ step: "error", message: "Falha de conexão. Recarregue a página." });
    });
    return () => { active = false; };
  }, [authorizationId, userId]);

  const decide = async (approve: boolean) => {
    setIsSending(true);
    try {
      const options = { skipBrowserRedirect: true };
      const { data, error } = approve
        ? await supabase.auth.oauth.approveAuthorization(authorizationId, options)
        : await supabase.auth.oauth.denyAuthorization(authorizationId, options);
      if (error || !data) throw error;
      if (!isAllowedCallback(data.redirect_url)) {
        setState({ step: "error", message: BLOCKED });
        return;
      }
      window.location.assign(data.redirect_url);
    } catch {
      setState({ step: "error", message: "Não foi possível concluir. Volte ao Claude e conecte de novo." });
    } finally {
      setIsSending(false);
    }
  };

  const button = "rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer";
  const primary = `${button} bg-slate-900 text-white hover:bg-slate-700`;

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 p-4 text-slate-900">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck size={20} aria-hidden /> Conectar ao portfólio</h1>
        <div className="mt-4 text-sm leading-relaxed text-slate-600" aria-live="polite">
          {state.step === "loading" && <p className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" aria-hidden /> Carregando o pedido…</p>}
          {state.step === "error" && <p role="alert">{state.message}</p>}
          {state.step === "login" && (
            <>
              <p>Entre como administrador para ver o pedido.</p>
              <button type="button" className={`${primary} mt-4`} onClick={() => setIsLoginOpen(true)}>Entrar</button>
            </>
          )}
          {state.step === "ask" && (
            <>
              <p><strong className="text-slate-900">{state.clientName}</strong> quer agir no portfólio como <strong className="text-slate-900">{state.email}</strong>.</p>
              <p className="mt-3">Com isso ele poderá ler rascunhos, criar, alterar e publicar posts e projetos. O acesso é o mesmo da sua conta.</p>
              <p className="mt-3">O acesso será entregue a <strong className="text-slate-900">{state.callback}</strong>. Só autorize se foi você quem começou a conexão agora.</p>
              <div className="mt-5 flex gap-3">
                <button type="button" disabled={isSending} className={primary} onClick={() => decide(true)}>Autorizar</button>
                <button type="button" disabled={isSending} className={`${button} border border-slate-300 hover:bg-slate-100`} onClick={() => decide(false)}>Recusar</button>
              </div>
            </>
          )}
        </div>
      </section>
      <LoginModal isOpen={isLoginOpen} onClose={() => setIsLoginOpen(false)} onLoginSuccess={() => setIsLoginOpen(false)} />
    </main>
  );
}
