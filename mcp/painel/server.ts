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
import {
  applyTopicPatch,
  buildStudyReport,
  calendarSummary,
  describeEntry,
  loadStudyData,
  planReschedule,
  rescheduleDay,
  resolveLogTarget,
  resolveStudyOwner,
  resolveTopic,
  studyTableError,
  type StudyData,
} from "./studyOps";
import { normalizeSession, normalizeTopic } from "../../src/lib/studyPlan";

/**
 * Servidor MCP "portfolio-painel": publica as dicas do dia que aparecem no
 * Hoje do painel pessoal (tabela admin_daily_updates,
 * supabase/daily_updates.sql) e acompanha e atualiza o Plano da Sapê
 * (supabase/study_plan.sql). Roda localmente, falando com o cliente por stdio.
 */

const TABLE = "admin_daily_updates";
const PANEL_URL = `${SITE_URL}/admin/painel`;
const STUDY_URL = `${SITE_URL}/admin/painel/estudos`;
const kinds = Object.entries(DAILY_UPDATE_KINDS)
  .filter(([key]) => key !== "agenda")
  .map(([key, { label, description }]) => `"${key}" (${label}: ${description})`)
  .join("; ");

const INSTRUCTIONS = `Publica as dicas do dia no painel pessoal de Pedro (${PANEL_URL}) e acompanha o plano de estudo da Sapê.
É um espaço privado: nada daqui aparece no portfólio público.

Onde as coisas aparecem no painel:
- Dicas (publish_daily_update): no Hoje, no bloco "Dicas do dia" da coluna ao lado da semana, como "Inglês  <título>". Só as de hoje aparecem; abrir marca como lida.
- Compromissos: o Hoje lê o Google Agenda direto. Não publique a série "agenda": o painel não a mostra mais.
- Plano de estudo: no Hoje (as sessões e leituras do dia na lista do dia, e "Sapê: 12 de 30 sessões" no bloco Estudo ao lado) e no Plano da Sapê (${STUDY_URL}). Remarcar deixa no Hoje o aviso "Plano remarcado". No painel, os dias de reserva aparecem como "dias de folga".

Séries de dicas conhecidas: ${kinds}. Outras séries podem ser criadas com um nome curto em minúsculas.

Regras das dicas:
- Antes de publicar, chame list_daily_updates da mesma série para não repetir um tema recente.
- Uma por série e por dia: publicar de novo no mesmo dia substitui a anterior.
- Markdown, em português, curto e direto.
- Dica de inglês (kind "ingles"): título com a expressão em inglês, significado, dois ou três exemplos em itálico e uma observação de uso ou erro comum de brasileiros.
- Para corrigir uma dica já lida sem que ela volte a aparecer como nova, use quiet: true.

Plano de estudo: o estágio na linha Sapê, com 9 temas, 30 sessões de 1h30 e leituras do Willmott num calendário de 23/12/2026 a 31/01/2027 (25/12 e 01/01 são livres; 24 a 31/01 é reserva).
- get_study_plan diz o que é de hoje, o que está atrasado, quanto da reserva sobra e o progresso por tema. Chame antes de sugerir o que estudar.
- log_study_session registra o que Pedro estudou: um item ("sessão 5", "leitura 3", "hoje") ou um tema (estudo fora do calendário, com minutes). Não registra dia futuro nem o mesmo item duas vezes.
- update_study_topic muda a situação de um tema e marca, desmarca ou acrescenta itens do checklist (por id, como "s3", ou pelo texto). Tudo ou nada.
- reschedule_study_sessions empurra o que está atrasado para frente, na ordem, gastando a reserva. Por padrão só simula (dryRun: true): mostre as mudanças a Pedro e grave com dryRun: false só depois que ele concordar. A gravação parte sempre de hoje (day de outro dia só na simulação).`;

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
      "Publica (ou substitui) a dica de uma série num dia. Aparece no Hoje do painel, em Dicas do dia, como não lida.",
    inputSchema: {
      kind: z.string().min(1).describe('Série, ex.: "ingles".'),
      title: z.string().min(1).max(200).describe("Título curto. Na dica de inglês, a própria expressão."),
      content: z.string().max(8000).describe("Corpo em Markdown."),
      day: z.string().optional().describe("Dia AAAA-MM-DD. Padrão: hoje no fuso de São Paulo."),
      quiet: z
        .boolean()
        .optional()
        .describe("true atualiza o conteúdo sem marcar a dica como não lida de novo (correções ao longo do dia)."),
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
      "Plano da Sapê: o item de hoje no calendário, o próximo, os atrasados, os dias livres da reserva, o ritmo necessário e o progresso de cada tema.",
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
      return reply({ status: "vazio", message: EMPTY_PLAN, panel: STUDY_URL });
    }
    // A data de início fica no navegador (localStorage); aqui vale a prevista.
    const today = day ? resolveDay(day) : todayKey();
    return reply({ ...buildStudyReport(data, today, SAPE_DEFAULT_START, includeCalendar), panel: STUDY_URL });
  },
);

// --- Gravações no plano --------------------------------------------------
//
// Com a chave de serviço não há RLS e auth.uid() é nulo: todo insert manda
// user_id = owner e toda leitura, update e delete filtra por ele. Tema e item
// vêm sempre de loadStudyData(owner), então são do dono.

const EMPTY_PLAN = "O plano ainda não foi carregado. Use o botão do Plano da Sapê no painel.";
const DAY_SCHEMA = z.string().optional();

async function studyContext(plan: string) {
  const supabase = await getSupabase();
  const owner = await resolveStudyOwner(supabase);
  const data = await loadStudyData(supabase, owner, plan);
  return { supabase, owner, data };
}

server.registerTool(
  "log_study_session",
  {
    title: "Registrar estudo",
    description:
      'Registra uma sessão de estudo no Plano da Sapê: um item do calendário ("sessão 5", "leitura 3", "hoje") ou um tema, para estudo fora do calendário. Devolve o resumo atualizado do plano.',
    inputSchema: {
      item: z.string().optional().describe('"sessão 5", "leitura 3", "s5", "l3" ou "hoje" (o primeiro item não feito de hoje).'),
      kind: z.enum(["sessao", "leitura"]).optional().describe("Alternativa a item, junto com number."),
      number: z.number().int().min(1).optional().describe("Número da sessão ou da leitura, com kind."),
      topic: z
        .union([z.number().int(), z.string()])
        .optional()
        .describe("Tema (posição 1 a 9 ou título) para estudo fora do calendário. Com item, só para conferir."),
      minutes: z.number().int().min(1).max(720).optional().describe("Minutos. Padrão: o do item (90 sessão, 45 leitura). Obrigatório só com topic."),
      day: DAY_SCHEMA.describe("Dia AAAA-MM-DD em que estudou. Padrão: hoje em São Paulo. Não aceita dia futuro."),
      notes: z.string().max(500).optional().describe("Observação curta."),
      allowDuplicate: z.boolean().optional().describe("true registra mesmo se o item já tiver sessão (padrão: false)."),
      plan: z.string().optional().describe('Plano (padrão: "sape").'),
      dryRun: z.boolean().optional().describe("true mostra o que seria gravado, sem gravar."),
    },
  },
  async ({ item, kind, number, topic, minutes, day, notes, allowDuplicate = false, plan = SAPE_PLAN_ID, dryRun = false }) => {
    const { supabase, owner, data } = await studyContext(plan);
    if (!data.topics.length) return reply({ status: "vazio", message: EMPTY_PLAN, panel: STUDY_URL });
    const today = todayKey();
    const target = resolveLogTarget(
      data,
      { item, kind, number, topic, minutes, day: day ? resolveDay(day) : undefined, allowDuplicate },
      today,
    );
    const row = {
      user_id: owner,
      topic_id: target.topic_id,
      schedule_id: target.schedule_id,
      studied_on: target.studied_on,
      minutes: target.minutes,
      notes: notes?.trim() || null,
    };
    const what = target.entry
      ? { ...describeEntry(target.entry), status: "feito" }
      : { topic: target.topic ? `${target.topic.position}. ${target.topic.title}` : null };
    if (dryRun) {
      return reply({ status: "simulação — nada foi gravado", session: row, item: what, warnings: target.warnings, panel: STUDY_URL });
    }
    const { data: inserted, error } = await supabase
      .from("study_sessions")
      .insert(row)
      .select("id,topic_id,schedule_id,studied_on,minutes,notes,created_at")
      .single();
    if (error) throw studyTableError(`Não foi possível registrar: ${error.message}`, error.code);
    const session = normalizeSession(inserted as Record<string, unknown>);
    const after: StudyData = { ...data, sessions: [session, ...data.sessions] };
    return reply({
      status: "registrado",
      session,
      item: what,
      warnings: target.warnings,
      calendar: calendarSummary(after, today),
      panel: STUDY_URL,
    });
  },
);

server.registerTool(
  "update_study_topic",
  {
    title: "Atualizar tema de estudo",
    description:
      'Muda a situação de um tema do Plano da Sapê e marca, desmarca ou acrescenta itens do checklist (por id, como "s3", ou pelo texto). Lê o checklist logo antes de gravar e grava tudo ou nada.',
    inputSchema: {
      topic: z.union([z.number().int(), z.string()]).describe("Tema: posição (1 a 9) ou título (sem acento nem caixa; tem de casar com um só)."),
      status: z.enum(["a_fazer", "fazendo", "feito"]).optional().describe("Nova situação."),
      check: z.array(z.string()).optional().describe("Itens a marcar: id (\"s3\", \"i12\") ou texto."),
      uncheck: z.array(z.string()).optional().describe("Itens a desmarcar: id ou texto."),
      add: z.array(z.string().max(200)).optional().describe("Itens novos do checklist (até 200 caracteres cada)."),
      plan: z.string().optional().describe('Plano (padrão: "sape").'),
      dryRun: z.boolean().optional().describe("true mostra o que mudaria, sem gravar."),
    },
    annotations: { idempotentHint: true },
  },
  async ({ topic: topicRef, status, check, uncheck, add, plan = SAPE_PLAN_ID, dryRun = false }) => {
    const { supabase, owner, data } = await studyContext(plan);
    if (!data.topics.length) return reply({ status: "vazio", message: EMPTY_PLAN, panel: STUDY_URL });
    const found = resolveTopic(data.topics, topicRef);
    // O painel grava o checklist inteiro: relê a linha agora para não
    // desfazer o que ele mudou desde a leitura acima.
    const { data: fresh, error: readError } = await supabase
      .from("study_topics")
      .select("*")
      .eq("id", found.id)
      .eq("user_id", owner)
      .eq("plan", plan)
      .maybeSingle();
    if (readError) throw studyTableError(`Não foi possível ler o tema: ${readError.message}`, readError.code);
    if (!fresh) throw new Error("O tema não foi encontrado (talvez tenha sido apagado). Chame get_study_plan de novo.");
    const current = normalizeTopic(fresh as Record<string, unknown>);
    const result = applyTopicPatch(current, { status, check, uncheck, add });
    const summary = (checklist = current.checklist, situation = current.status) => ({
      position: current.position,
      title: current.title,
      status: situation,
      checklist: `${checklist.filter((item) => item.done).length}/${checklist.length}`,
    });
    if (!Object.keys(result.patch).length) {
      return reply({ status: "nada mudou", topic: summary(), noop: result.noop, warnings: result.warnings, panel: STUDY_URL });
    }
    const topicAfter = summary(result.patch.checklist, result.patch.status);
    if (dryRun) {
      return reply({ status: "simulação — nada foi gravado", topic: topicAfter, changed: result.changed, noop: result.noop, warnings: result.warnings, panel: STUDY_URL });
    }
    const { data: updated, error } = await supabase
      .from("study_topics")
      .update(result.patch)
      .eq("id", current.id)
      .eq("user_id", owner)
      .select("id");
    if (error) throw studyTableError(`Não foi possível gravar o tema: ${error.message}`, error.code);
    if ((updated ?? []).length !== 1) throw new Error("Nada foi gravado: o tema não foi encontrado para este usuário.");
    return reply({ status: "atualizado", topic: topicAfter, changed: result.changed, noop: result.noop, warnings: result.warnings, panel: STUDY_URL });
  },
);

server.registerTool(
  "reschedule_study_sessions",
  {
    title: "Remarcar o plano de estudo",
    description:
      "Empurra o que está atrasado no Plano da Sapê para frente, na mesma ordem, pulando 25/12 e 01/01 e gastando a reserva (até 31/01). Por padrão só simula (dryRun: true) e devolve as mudanças; com dryRun: false grava e deixa no Hoje o aviso \"Plano remarcado\".",
    inputSchema: {
      readings: z
        .enum(["seguir", "manter"])
        .optional()
        .describe('"seguir" (padrão): leituras atrasadas andam para os dias das seguintes, e as que sobram vão para a reserva. "manter": leituras não mudam.'),
      overflow: z
        .enum(["recusar", "reserva"])
        .optional()
        .describe('O que não cabe até 31/01: "recusar" (padrão, nada é gravado) ou "reserva" (fica sem dia e deixa de aparecer como atrasado).'),
      day: DAY_SCHEMA.describe(
        "Dia de referência AAAA-MM-DD (padrão: hoje em São Paulo). Outro dia só na simulação; com dryRun: false, tem de ser hoje.",
      ),
      plan: z.string().optional().describe('Plano (padrão: "sape").'),
      dryRun: z.boolean().optional().describe("Padrão: true (só mostra). false grava, sempre a partir de hoje."),
    },
  },
  async ({ readings, overflow, day, plan = SAPE_PLAN_ID, dryRun = true }) => {
    const { supabase, owner, data } = await studyContext(plan);
    if (!data.schedule.length) return reply({ status: "vazio", message: EMPTY_PLAN, panel: STUDY_URL });
    const today = rescheduleDay(day ? resolveDay(day) : undefined, todayKey(), dryRun);
    const { write, notice, ...outcome } = planReschedule(data, today, { readings, overflow, dryRun });
    if (!write.length) return reply({ ...outcome, ...(notice ? { noticePreview: notice } : {}), panel: STUDY_URL });

    const applied: typeof outcome.changes = [];
    const skipped: (typeof outcome.changes[number] & { reason: string })[] = [];
    // `write` e `changes` vêm na mesma ordem.
    for (const [index, change] of write.entries()) {
      const described = outcome.changes[index];
      let query = supabase
        .from("study_schedule")
        .update({ day: change.to })
        .eq("id", change.id)
        .eq("user_id", owner)
        .eq("plan", plan);
      // Guarda: se o painel mudou o dia no meio, não sobrescreve.
      query = change.from === null ? query.is("day", null) : query.eq("day", change.from);
      const { data: rows, error } = await query.select("id");
      if (error) skipped.push({ ...described, reason: error.message });
      else if (!(rows ?? []).length) skipped.push({ ...described, reason: "o dia mudou desde a leitura" });
      else applied.push(described);
    }

    // O aviso do Hoje ("Plano remarcado"): uma linha em admin_daily_updates,
    // kind "plano", no dia de hoje (substitui um aviso anterior do mesmo dia).
    let noticeStatus = "publicado";
    if (applied.length && notice) {
      const { error } = await supabase.from(TABLE).upsert(
        {
          kind: "plano",
          day: todayKey(),
          title: "Plano remarcado",
          content: skipped.length ? `${notice}\n\n${skipped.length} não mudaram porque o plano mudou no meio; rode de novo.` : notice,
          source: agentLabel(),
          read_at: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "kind,day" },
      );
      if (error) noticeStatus = `não publicado: ${tableError(error.message, error.code).message}`;
    }
    return reply({
      ...outcome,
      status: skipped.length ? "remarcado em parte" : "remarcado",
      applied,
      skipped,
      notice: applied.length ? noticeStatus : "nada mudou, sem aviso",
      ...(skipped.length ? { hint: "Rode de novo: o cálculo parte do estado atual, então é seguro repetir." } : {}),
      panel: STUDY_URL,
    });
  },
);

await server.connect(new StdioServerTransport());
console.error(`portfolio-painel pronto (${PANEL_URL}).`);
