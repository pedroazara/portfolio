import type { ResumeData } from "../../src/types.js";
import { getSupabase } from "./supabase.js";

/**
 * Cópias do documento feitas pelo servidor remoto. Na nuvem o disco some entre
 * uma chamada e outra, então elas ficam na tabela criada por
 * supabase/mcp_remote.sql, que também mantém só as 50 mais recentes.
 */
const TABLE = "portfolio_mcp_backups";

function backupError(action: string, error: { message: string; code?: string }): Error {
  if (error.code === "42P01" || error.code === "PGRST205") {
    return new Error("A tabela portfolio_mcp_backups não existe. Rode supabase/mcp_remote.sql no SQL Editor do Supabase.");
  }
  return new Error(`Não foi possível ${action}: ${error.message}`);
}

export async function saveRemoteBackup(name: string, data: ResumeData): Promise<string> {
  const { error } = await (await getSupabase()).from(TABLE).insert({ name, data });
  if (error) throw backupError("guardar a cópia de segurança; nada foi alterado", error);
  return name;
}

/** Descarta a cópia de uma gravação que não aconteceu. Falhar aqui só deixa uma cópia a mais. */
export async function discardRemoteBackup(name: string): Promise<void> {
  await (await getSupabase()).from(TABLE).delete().eq("name", name);
}

export async function listRemoteBackups(): Promise<string[]> {
  const { data, error } = await (await getSupabase()).from(TABLE).select("name").order("id", { ascending: false }).limit(50);
  if (error) throw backupError("listar as cópias", error);
  return (data ?? []).map((row) => row.name as string);
}

export async function readRemoteBackup(name: string): Promise<unknown> {
  const { data, error } = await (await getSupabase()).from(TABLE).select("data").eq("name", name).maybeSingle();
  if (error) throw backupError("ler a cópia", error);
  return data?.data ?? null;
}
