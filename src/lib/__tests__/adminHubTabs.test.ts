import { describe, expect, it } from "vitest";
import { adminHubPath, legacyHubRedirect, tabFromSlug, withoutParam } from "../adminHubTabs";

const go = (slug: string | undefined, search = "", hash = "") => {
  const target = legacyHubRedirect(slug, search, hash);
  return target && `${target.pathname}${target.search}${target.hash}`;
};

describe("adminHubPath e tabFromSlug", () => {
  it("Hoje não tem trecho e as outras telas têm", () => {
    expect(adminHubPath("hoje")).toBe("/admin/painel");
    expect(adminHubPath("ideias")).toBe("/admin/painel/ideias");
    expect(adminHubPath("administracao")).toBe("/admin/painel/ajustes");
    expect(tabFromSlug(undefined)).toBe("hoje");
    expect(tabFromSlug("projetos")).toBe("projetos");
    expect(tabFromSlug("hoje")).toBeNull();
    expect(tabFromSlug("tarefas")).toBeNull();
  });
});

describe("legacyHubRedirect", () => {
  it("deixa os endereços novos em paz", () => {
    expect(go(undefined, "?dev")).toBeNull();
    expect(go("projetos", "?dev&portfolio=p")).toBeNull();
    expect(go("rascunhos", "?dev&item=d1")).toBeNull();
  });

  it("leva as telas antigas do dia para o Hoje", () => {
    expect(go("visao-geral")).toBe("/admin/painel");
    expect(go("atualizacoes", "?dev")).toBe("/admin/painel?dev");
    expect(go("meu-espaco", "?area=agenda&google=conectado")).toBe("/admin/painel?google=conectado");
  });

  it("abre os hábitos pelo parâmetro do Hoje", () => {
    expect(go("habitos", "?dev")).toBe("/admin/painel?dev&habitos=1");
    expect(go("meu-espaco", "?dev&area=habitos")).toBe("/admin/painel?dev&habitos=1");
    expect(go("habitos", "?area=habitos&habitos=1")).toBe("/admin/painel?habitos=1");
  });

  it("mantém o item ao trocar tarefas por ideias", () => {
    expect(go("tarefas", "?dev&item=t1")).toBe("/admin/painel/ideias?dev&item=t1");
  });

  it("leva a atividade para o histórico dos ajustes", () => {
    expect(go("atividade", "?dev")).toBe("/admin/painel/ajustes?dev#historico");
    expect(go("atividade", "", "#outro")).toBe("/admin/painel/ajustes#historico");
  });

  it("leva o endereço antigo de Ajustes (/administracao) para /ajustes, com query e âncora", () => {
    expect(tabFromSlug("ajustes")).toBe("administracao");
    expect(tabFromSlug("administracao")).toBeNull();
    expect(go("administracao")).toBe("/admin/painel/ajustes");
    expect(go("administracao", "?dev", "#historico")).toBe("/admin/painel/ajustes?dev#historico");
    expect(go("ajustes", "?dev")).toBeNull();
  });

  it("manda trechos desconhecidos para o Hoje preservando query e âncora", () => {
    expect(go("xyz", "?dev=1&x=a%20b", "#topo")).toBe("/admin/painel?dev=1&x=a%20b#topo");
    expect(go("hoje")).toBe("/admin/painel");
  });
});

describe("withoutParam", () => {
  it("tira só o parâmetro pedido e mantém ?dev sem igual", () => {
    expect(withoutParam("?dev&google=conectado", "google")).toBe("?dev");
    expect(withoutParam("?google=erro", "google")).toBe("");
    expect(withoutParam("?dev&habitos=1&item=x", "habitos")).toBe("?dev&item=x");
    expect(withoutParam("", "google")).toBe("");
  });
});
