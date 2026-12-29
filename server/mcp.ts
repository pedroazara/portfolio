import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createClient } from "@supabase/supabase-js";
import { BLOG_INSTRUCTIONS, registerBlogTools } from "../mcp/blog/tools.js";
import { registerListBackups } from "../mcp/core/backupTool.js";
import { SITE_URL } from "../mcp/core/env.js";
import { requestContext } from "../mcp/core/requestContext.js";
import { PROJECTS_INSTRUCTIONS, registerProjectTools } from "../mcp/projects/tools.js";

/**
 * Servidor MCP remoto: as ferramentas de posts e projetos por HTTP, para
 * clientes que não alcançam esta máquina (Claude Duet, claude.ai, celular).
 *
 * Quem emite os tokens é o servidor OAuth 2.1 do Supabase; a autorização
 * acontece em /oauth/consent (src/pages/OAuthConsentPage.tsx). Aqui o token é
 * conferido a cada requisição e precisa ser de um usuário de ADMIN_USER_IDS:
 * estar logado não basta. As gravações usam esse mesmo token — nenhuma senha
 * ou chave de serviço fica na nuvem.
 *
 * Sem sessão: cada requisição monta o próprio servidor, porque a próxima pode
 * cair em outra instância.
 */

const METADATA_PATH = "/.well-known/oauth-protected-resource/api/mcp";

const INSTRUCTIONS = `Versão remota: não há acesso a arquivos do usuário. Envie imagens por URL https. As cópias para desfazer ficam no Supabase.

# Blog
${BLOG_INSTRUCTIONS}

# Projetos
${PROJECTS_INSTRUCTIONS.split("\n").filter((line) => !line.includes("apply_cover_pack")).join("\n")}`;

function supabaseUrl(): string {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/(rest|auth|storage|realtime)\/v1\/?$/, "")
    .replace(/\/+$/, "");
}

/** RFC 9728: diz ao cliente onde obter um token para este servidor. */
export function protectedResourceMetadata(_req: any, res: any) {
  const url = supabaseUrl();
  if (!url) return res.status(503).json({ error: "Supabase não configurado no servidor." });
  res.setHeader("Cache-Control", "public, max-age=300");
  return res.status(200).json({
    resource: `${SITE_URL}/api/mcp`,
    resource_name: "Portfólio",
    authorization_servers: [`${url}/auth/v1`],
    scopes_supported: ["email"],
    bearer_methods_supported: ["header"],
  });
}

/** Lê os dados do token. Só chamar depois de o Supabase ter validado a assinatura. */
function claimsOf(token: string): Record<string, unknown> {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");

  const unauthorized = (error?: string) => {
    res.setHeader(
      "WWW-Authenticate",
      `Bearer ${error ? `error="${error}", ` : ""}resource_metadata="${SITE_URL}${METADATA_PATH}"`,
    );
    return res.status(401).json({ error: "Autorização necessária." });
  };

  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || "")?.[1];
  if (!token) return unauthorized();

  const url = supabaseUrl();
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  const admins = (process.env.ADMIN_USER_IDS || "").split(",").map((v) => v.trim()).filter(Boolean);
  if (!url || !key || !admins.length) {
    return res.status(503).json({ error: "Configure VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY e ADMIN_USER_IDS no servidor." });
  }

  try {
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      // Supabase fora do ar não é token inválido: um 401 faria o cliente pedir login de novo.
      const status = error?.status ?? 401;
      if (status === 0 || status === 429 || status >= 500) {
        return res.status(503).json({ error: "Serviço de autenticação indisponível. Tente de novo." });
      }
      return unauthorized("invalid_token");
    }
    if (!admins.includes(data.user.id)) return res.status(403).json({ error: "Acesso restrito ao administrador." });

    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "Use POST." });
    }

    const client = String(req.headers["user-agent"] || "agente").split(/\s/)[0].slice(0, 80);
    const session = String(claimsOf(token).session_id || "").slice(0, 6) || "sem-id";
    const server = new McpServer({ name: "portfolio", version: "0.1.0" }, { instructions: INSTRUCTIONS });
    registerBlogTools(server, { remote: true });
    registerProjectTools(server, { remote: true });
    registerListBackups(server);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });

    await requestContext.run({ supabase, agent: `${client} · portfolio (remoto)`, session: `nuvem·${session}` }, async () => {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    });
  } catch (error) {
    console.error("MCP remoto:", (error as Error).message);
    if (!res.headersSent) return res.status(500).json({ error: "Falha no servidor MCP." });
  }
}
