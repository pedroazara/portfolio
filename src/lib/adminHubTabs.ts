/**
 * As telas do painel e os endereços antigos, num módulo à parte.
 *
 * O App precisa disto para ler a rota, mas a página do painel é carregada
 * sob demanda: importar daqui não traz o painel para o pacote inicial.
 */
export type AdminHubTab =
  | "hoje"
  | "ideias"
  | "projetos"
  | "estudos"
  | "rascunhos"
  | "links"
  | "administracao";

export const ADMIN_HUB_TABS: AdminHubTab[] = [
  "hoje",
  "ideias",
  "projetos",
  "estudos",
  "rascunhos",
  "links",
  "administracao",
];

const SLUG: Record<AdminHubTab, string | null> = {
  hoje: null,
  ideias: "ideias",
  projetos: "projetos",
  estudos: "estudos",
  rascunhos: "rascunhos",
  links: "links",
  // A aba se chama Ajustes; o endereço antigo (/administracao) redireciona.
  administracao: "ajustes",
};

const BASE = "/admin/painel";

/** Caminho da tela, sem o prefixo de idioma. */
export function adminHubPath(tab: AdminHubTab): string {
  const slug = SLUG[tab];
  return slug ? `${BASE}/${slug}` : BASE;
}

/** A tela de um trecho da rota: sem trecho é Hoje; trecho desconhecido é nulo. */
export function tabFromSlug(slug: string | undefined): AdminHubTab | null {
  if (!slug) return "hoje";
  return ADMIN_HUB_TABS.find((tab) => SLUG[tab] === slug) ?? null;
}

/** Endereços que existiram antes do painel novo. */
export const LEGACY_ADMIN_HUB_TABS: Record<
  string,
  { tab: AdminHubTab; hash?: string; habits?: boolean }
> = {
  "visao-geral": { tab: "hoje" },
  "meu-espaco": { tab: "hoje" },
  atualizacoes: { tab: "hoje" },
  habitos: { tab: "hoje", habits: true },
  tarefas: { tab: "ideias" },
  atividade: { tab: "administracao", hash: "historico" },
  administracao: { tab: "administracao" },
};

export interface HubLocation {
  pathname: string;
  search: string;
  hash: string;
}

/** Parâmetro que abre o diálogo de hábitos no Hoje (`?habitos=1`). */
export const HABITS_PARAM = "habitos";

function paramName(segment: string) {
  const raw = segment.split("=")[0];
  try {
    return decodeURIComponent(raw.replace(/\+/g, " "));
  } catch {
    return raw;
  }
}

/**
 * Para onde um endereço antigo do painel deve ir, ou nulo se já é novo.
 *
 * `slug` é o trecho depois de /admin/painel/, sem o prefixo de idioma. A
 * query segue como veio (`?dev` continua sem `=`), exceto `area`:
 * `area=habitos` vira `habitos=1` e as outras áreas somem, porque as telas
 * delas acabaram.
 */
export function legacyHubRedirect(
  slug: string | undefined,
  search: string,
  hash: string,
): HubLocation | null {
  if (tabFromSlug(slug)) return null;
  const legacy = slug ? LEGACY_ADMIN_HUB_TABS[slug] : undefined;

  const segments = search.replace(/^\?/, "").split("&").filter(Boolean);
  let habits = Boolean(legacy?.habits);
  const kept = segments.filter((segment) => {
    if (paramName(segment) !== "area") return true;
    if (segment.split("=")[1] === "habitos") habits = true;
    return false;
  });
  if (habits && !kept.some((segment) => paramName(segment) === HABITS_PARAM)) {
    kept.push(`${HABITS_PARAM}=1`);
  }

  const nextHash = legacy?.hash ? `#${legacy.hash}` : hash;
  return {
    pathname: adminHubPath(legacy?.tab ?? "hoje"),
    search: kept.length ? `?${kept.join("&")}` : "",
    hash: nextHash === "#" ? "" : nextHash,
  };
}

/** A query sem o parâmetro `name`, mantendo o resto como veio (`?dev` sem `=`). */
export function withoutParam(search: string, name: string): string {
  const kept = search
    .replace(/^\?/, "")
    .split("&")
    .filter((segment) => segment && paramName(segment) !== name);
  return kept.length ? `?${kept.join("&")}` : "";
}
