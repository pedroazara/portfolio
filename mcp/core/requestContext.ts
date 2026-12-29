import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Contexto de uma chamada ao servidor remoto (server/mcp.ts).
 *
 * Localmente cada conversa tem o próprio processo, e credencial e autoria podem
 * ser globais. Na nuvem um processo atende várias requisições ao mesmo tempo:
 * tudo que depende de quem chamou fica aqui. Fora do servidor remoto não há
 * contexto, e o código segue o caminho local.
 */
export interface RequestContext {
  /** Cliente com o token de quem chamou; as políticas RLS valem como no painel. */
  supabase: SupabaseClient;
  agent: string;
  session: string;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();
