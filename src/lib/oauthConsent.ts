/** Página que o Supabase abre para o administrador autorizar um cliente OAuth. */
export const OAUTH_CONSENT_PATH = "/oauth/consent";

/**
 * Para onde uma autorização pode voltar. O registro de clientes é aberto e o
 * nome exibido é escolhido por quem se registra; o endereço de retorno é o que
 * de fato diz quem recebe o acesso. Só o Claude é aceito.
 */
const ALLOWED_CALLBACKS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];

export function isAllowedCallback(value: string): boolean {
  try {
    const url = new URL(value);
    return !url.username && !url.password && ALLOWED_CALLBACKS.includes(url.origin + url.pathname);
  } catch {
    return false;
  }
}
