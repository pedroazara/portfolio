import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { DAILY_UPDATE_KINDS, todayKey, type DailyUpdate } from "../../src/lib/dailyUpdates";
import { SAPE_DEFAULT_START, SAPE_PLAN_ID } from "../../src/lib/studyPlan";
import { agentLabel, trackClient } from "../core/editLog";
import { SITE_URL } from "../core/env";
import { reply } from "../core/reply";
import { getSupabase } from "../core/supabase";
import { normalizeKind, resolveDay } from "./painelOps";
import { buildStudyReport, loadStudyData, resolveStudyOwner } from "./studyOps";

/**
 * Servidor MCP "portfolio-painel": publica as atualizações diárias que
 * aparecem na aba Meu espaço do painel pessoal (tabela admin_daily_updates,
 * supabase/daily_updates.sql) e acompanha o plano de estudo da aba Estudos
 * (supabase/study_plan.sql). Roda localmente, falando com o cliente por stdio.
 */

const TABLE = "admin_daily_updates";
const PANEL_URL = `${SITE_URL}/admin/painel/meu-espaco`;
const STUDY_URL = `${SITE_URL}/admin/painel/estudos`;
const kinds = Object.entries(DAILY_UPDATE_KINDS)
  .map(([key, { label, description }]) => `"${key}" (${label}: ${description})`)
  .join("; ");

const INSTRUCTIONS = `Publica as atualizações diárias do painel pessoal de Pedro (${PANEL_URL}).
É um espaço privado: nada daqui aparece no portfólio público.

Séries conhecidas: ${kinds}. Outras séries podem ser criadas com um nome curto em minúsculas.

Regras:
- Antes de publicar, chame list_daily_updates da mesma série para não repetir um tema recente.
- Uma atualização por série e por dia: publicar de novo no mesmo dia substitui a anterior.
- O conteúdo é Markdown, em português, curto e direto.
- Dica de inglês (kind "ingles"): título com a expressão em inglês, significado, dois ou três exemplos em itálico e uma observação de uso ou erro comum de brasileiros.
- Agenda (kind "agenda"): título "Agenda do dia" (ou "Dia livre" sem compromissos); no conteúdo, uma linha por evento no formato \`- **09:00–10:00** · Nome · Local\` (local ou link da chamada só se houver; \`**Dia inteiro**\` para eventos sem horário, que vêm primeiro). Horários no fuso de São Paulo. O painel lê esse formato para montar os cards de hoje e de amanhã.
- Publique a agenda de hoje normalmente e a de amanhã (day = amanhã) com quiet: true. Atualizações ao longo do dia também usam quiet: true, para não devolver o item à caixa de entrada.

Plano de estudo (aba Estudos, ${STUDY_URL}): o estágio na linha Sapê, com 9 temas, 30 sessões de 1h30 e leituras do Willmott num calendário de 23/12/2026 a 31/01/2027 (24 a 31/01 é reserva).
- get_study_plan diz o que é de hoje, o que está atrasado, quanto da reserva sobra e o progresso por tema. Chame antes de sugerir o que estudar.`;

const server = new McpServer({ name: "portfolio-painel", version: "0.1.0" }, { instructions: INSTRUCTIONS });
trackClient(server, "portfolio-painel");

function tableError(message: string, code?: string): Error {
  if (code === "42P01" || code === "PGRST205") {
    return new Error("A tabela admin_daily_updates não existe. Rode supabase/daily_updates.sql no SQL Editor do Supabase.");
  }
  return new Error(message);
}

server.registerTool(
  "list_daily_updates",
  {
    title: "Listar atualizações diárias",
    description: "Atualizações já publicadas, das mais recentes às mais antigas (dia, série, título e, opcionalmente, o conteúdo).",
    inputSchema: {
      kind: z.string().optional().describe('Série, ex.: "ingles". Sem ela, lista todas.'),
      limit: z.number().int().min(1).max(200).optional().describe("Quantas (padrão: 30)."),
      includeContent: z.boolean().optional().describe("Incluir o Markdown de cada uma (padrão: false)."),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ kind, limit = 30, includeContent = false }) => {
    const supabase = await getSupabase();
    let query = supabase
      .from(TABLE)
      .select(includeContent ? "day,kind,title,content,source,read_at" : "day,kind,title,source,read_at")
      .order("day", { ascending: false })
      .limit(limit);
    if (kind) query = query.eq("kind", normalizeKind(kind));
    const { data, error } = await query;
    if (error) throw tableError(`Não foi possível listar: ${error.message}`, error.code);
    return reply({ total: data?.length ?? 0, updates: data ?? [] });
  },
);

server.registerTool(
  "publish_daily_update",
  {
    title: "Publicar atualização diária",
    description:
      "Publica (ou substitui) a atualização de uma série num dia. Aparece na caixa de entrada de Meu espaço, no painel, marcada como nova.",
    inputSchema: {
      kind: z.string().min(1).describe('Série, ex.: "ingles".'),
      title: z.string().min(1).max(200).describe("Título curto. Na dica de inglês, a própria expressão."),
      content: z.string().max(8000).describe("Corpo em Markdown."),
      day: z.string().optional().describe("Dia AAAA-MM-DD. Padrão: hoje no fuso de São Paulo."),
      quiet: z
        .boolean()
        .optional()
        .describe("true atualiza o conteúdo sem devolver o item à caixa de entrada (prévias de amanhã e atualizações ao longo do dia)."),
      dryRun: z.boolean().optional().describe("true mostra o que seria gravado, sem gravar."),
    },
    annotations: { idempotentHint: true },
  },
  async ({ kind, title, content, day, quiet = false, dryRun = false }) => {
    const row = {
      kind: normalizeKind(kind),
      day: resolveDay(day),
      title: title.trim(),
      content: content.trim(),
      source: agentLabel(),
      // Sem read_at no upsert, um item que já existia mantém o OK que tinha.
      ...(quiet ? {} : { read_at: null }),
      updated_at: new Date().toISOString(),
    };
    if (dryRun) return reply({ status: "simulação — nada foi gravado", update: row, panel: PANEL_URL });
    const supabase = await getSupabase();
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(row, { onConflict: "kind,day" })
      .select("id,kind,day,title,updated_at")
      .single<Pick<DailyUpdate, "id" | "kind" | "day" | "title" | "updated_at">>();
    if (error) throw tableError(`Não foi possível publicar: ${error.message}`, error.code);
    return reply({
      status: "publicado",
      update: data,
      panel: PANEL_URL,
    });
  },
);

server.registerTool(
  "get_study_plan",
  {
    title: "Ver o plano de estudo",
    description:
      "Plano de estudo da aba Estudos: o item de hoje no calendário, o próximo, os atrasados, os dias livres da reserva, o ritmo necessário e o progresso de cada tema.",
    inputSchema: {
      plan: z.string().optional().describe('Plano (padrão: "sape").'),
      includeCalendar: z.boolean().optional().describe("Incluir o calendário inteiro, item a item (padrão: false)."),
      day: z.string().optional().describe("Dia de referência AAAA-MM-DD (padrão: hoje em São Paulo)."),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ plan = SAPE_PLAN_ID, includeCalendar = false, day }) => {
    const supabase = await getSupabase();
    const owner = await resolveStudyOwner(supabase);
    const data = await loadStudyData(supabase, owner, plan);
    if (!data.topics.length) {
      return reply({ status: "vazio", message: "O plano ainda não foi carregado. Use o botão da aba Estudos.", panel: STUDY_URL });
    }
    // A data de início fica no navegador (localStorage); aqui vale a prevista.
    const today = day ? resolveDay(day) : todayKey();
    return reply({ ...buildStudyReport(data, today, SAPE_DEFAULT_START, includeCalendar), panel: STUDY_URL });
  },
);

// TODO(Pedro): as outras três ferramentas de estudo. Modelo: get_study_plan
// acima; regras sem rede ficam em ./studyOps.ts, com teste ao lado.
//
// - log_study_session: registra uma sessão. Entrada: `item` (ex.: "sessão 5",
//   ou kind + number) OU `topic`, mais minutes (padrão: o do item), day
//   (resolveDay) e notes. Grava em study_sessions com user_id = owner,
//   topic_id (do tema do item; nulo numa leitura) e schedule_id. dryRun.
// - update_study_topic: muda status ("a_fazer" | "fazendo" | "feito") e/ou
//   marca itens do checklist por texto ou id. Lê o checklist antes de gravar
//   para não perder o que o painel mudou.
// - reschedule_study_sessions: empurra o que está atrasado para frente
//   (ver o comentário "Remarcação" em src/lib/studyPlan.ts). Começar com
//   dryRun: true por padrão e mostrar as mudanças antes de gravar.
//
// Com a chave de serviço a RLS não vale: filtre sempre por user_id = owner
// também nas gravações (update/delete com .eq("user_id", owner)).

await server.connect(new StdioServerTransport());
console.error(`portfolio-painel pronto (${PANEL_URL}).`);
