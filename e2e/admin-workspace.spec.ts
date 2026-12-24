import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const workspaceKey = "sandbox:personal-workspace:v1";
const cloudWrites = new WeakMap<Page, string[]>();
const privateCloudReads = new WeakMap<Page, string[]>();

test.use({ timezoneId: "America/Sao_Paulo" });

test.beforeEach(async ({ page }) => {
  const writes: string[] = [];
  const privateReads: string[] = [];
  cloudWrites.set(page, writes);
  privateCloudReads.set(page, privateReads);
  page.on("request", request => {
    if (/\/(rest|auth|storage)\/v1\//.test(request.url()) && !["GET", "HEAD"].includes(request.method())) writes.push(request.url());
    if (/\/rest\/v1\/admin_/.test(request.url())) privateReads.push(request.url());
  });
  // No request in this suite may reach an external account or service.
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return ["127.0.0.1", "localhost"].includes(url.hostname)
      ? route.continue()
      : route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/rest/v1/**", route => route.fulfill({ json: [{ data: initialResumeData, updated_at: "2026-10-07T00:00:00Z" }] }));
  await page.route("**/auth/v1/**", route => route.fulfill({ status: 401, json: { error: "Test has no real session" } }));
  await page.route("**/storage/v1/**", route => route.fulfill({ status: 404, body: "" }));
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test.afterEach(async ({ page }) => {
  expect(cloudWrites.get(page), "Preview must never write to a remote service").toEqual([]);
  expect(privateCloudReads.get(page), "Preview must never read private cloud tables").toEqual([]);
});

const storedNotes = (page: Page) =>
  page.evaluate(
    key => (JSON.parse(localStorage.getItem(key) || '{"notes":[]}').notes as { content: string }[]).map(note => note.content),
    workspaceKey,
  );

async function openToday(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-23T10:00:00-03:00"));
  await page.goto("/admin/painel?dev");
  await expect(page.getByRole("heading", { level: 1, name: "Quarta, 23 de dezembro" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Hoje", exact: true })).toHaveAttribute("aria-current", "page");
}

test("unauthenticated visitors cannot access the private workspace and its pages are not indexed", async ({ page }) => {
  await page.goto("/admin/painel");
  await expect(page.getByRole("heading", { name: "Entre para editar", exact: true })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await expect(page.getByRole("navigation", { name: "Navegação do painel", exact: true })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Anotar uma ideia", exact: true })).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), workspaceKey)).toBeNull();
  await page.goto("/admin/painel/meu-espaco");
  await expect(page.getByRole("heading", { name: "Entre para editar", exact: true })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
});

test("the side menu reaches every screen and keeps one title per screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openToday(page);
  const nav = page.getByRole("navigation", { name: "Navegação do painel", exact: true });
  await expect(nav.getByRole("link")).toHaveText(["Hoje", "Ideias", "Projetos", "Rascunhos", "Links", "Ajustes"]);
  await expect(page.getByRole("link", { name: "Pedro Ázara — ir para o portfólio", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Anotar uma ideia", exact: true })).toBeHidden();

  for (const [name, path, title] of [
    ["Ideias", "/admin/painel/ideias", "Ideias e tarefas"],
    ["Rascunhos", "/admin/painel/rascunhos", "Rascunhos"],
    ["Links", "/admin/painel/links", "Links"],
    ["Ajustes", "/admin/painel/ajustes", "Ajustes"],
  ]) {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  }
  await nav.getByRole("link", { name: "Projetos", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/painel\/projetos$/);
  await nav.getByRole("link", { name: "Hoje", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/painel$/);
  await expect(page.getByRole("heading", { level: 1, name: "Quarta, 23 de dezembro" })).toBeVisible();
});

test("Ctrl K opens the idea capture anywhere, keeps it open after Enter and lists what was saved", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openToday(page);
  await page.getByRole("link", { name: "Links", exact: true }).click();
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Anotar", exact: true });
  const field = dialog.getByRole("textbox", { name: "Anotar uma ideia", exact: true });
  await expect(field).toBeFocused();
  await field.fill("Medir a vibração da colhedora");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  // Um só Desfazer por ideia: o da lista "Guardadas agora", sem aviso no rodapé.
  const saved = dialog.getByRole("region", { name: "Guardadas agora", exact: true });
  await expect(saved.getByRole("listitem")).toHaveText([/^Medir a vibração da colhedora/]);
  await expect(page.getByRole("status").filter({ hasText: "Ideia guardada" })).toHaveCount(0);

  // O botão Guardar só aparece com texto e guarda como o Enter (é o jeito do celular).
  await expect(dialog.getByRole("button", { name: "Guardar", exact: true })).toHaveCount(0);
  await field.pressSequentially("Primeira linha");
  await page.keyboard.press("Shift+Enter");
  await field.pressSequentially("segunda linha");
  await expect(field).toHaveAttribute("enterkeyhint", "done");
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(field).toBeFocused();
  await expect(saved.getByRole("listitem")).toHaveText([/^Primeira linha/, /^Medir a vibração da colhedora/]);
  expect((await storedNotes(page)).sort()).toEqual(["Medir a vibração da colhedora", "Primeira linha\nsegunda linha"]);

  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  // Cada linha tem o seu Desfazer no Tab.
  await page.keyboard.press("Tab");
  const undoFirst = dialog.getByRole("button", { name: "Desfazer: Primeira linha", exact: true });
  await expect(undoFirst).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(saved.getByRole("listitem")).toHaveText([/^Medir a vibração da colhedora/]);
  await expect.poll(() => storedNotes(page)).toEqual(["Medir a vibração da colhedora"]);
  // Campo → Desfazer → o × do cabeçalho (o diálogo não repete um "Fechar" embaixo).
  await field.focus();
  await page.keyboard.press("Tab");
  await expect(undoFirst).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /^Desfazer: / })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Fechar janela", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Links");
});

test("an idea saved on Today can be undone from the notice", async ({ page }) => {
  await openToday(page);
  const field = page.getByRole("textbox", { name: "Anotar uma ideia", exact: true });
  await field.fill("Ideia que não vale guardar");
  await field.press("Enter");
  const notice = page.getByRole("status").filter({ hasText: "Ideia guardada" });
  await expect(notice).toBeVisible();
  await expect.poll(() => storedNotes(page)).toEqual(["Ideia que não vale guardar"]);
  await notice.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect.poll(() => storedNotes(page)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("admin:personal-workspace:v1"))).toBeNull();
});

test("old panel addresses land on the new screens", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const cases: [string, RegExp][] = [
    ["/admin/painel/visao-geral?dev", /\/admin\/painel\?dev$/],
    ["/admin/painel/atualizacoes?dev", /\/admin\/painel\?dev$/],
    ["/admin/painel/xyz?dev", /\/admin\/painel\?dev$/],
    ["/admin/painel/tarefas?dev&item=t1", /\/admin\/painel\/ideias\?dev&item=t1$/],
    ["/en/admin/painel/tarefas?dev", /\/en\/admin\/painel\/ideias\?dev$/],
  ];
  for (const [from, to] of cases) {
    await page.goto(from);
    await expect(page).toHaveURL(to);
  }

  // O endereço antigo de Ajustes leva ao novo, com a query e a âncora.
  await page.goto("/admin/painel/administracao?dev#historico");
  await expect(page).toHaveURL(/\/admin\/painel\/ajustes\?dev#historico$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ajustes");
  await page.goto("/en/admin/painel/administracao?dev");
  await expect(page).toHaveURL(/\/en\/admin\/painel\/ajustes\?dev$/);

  await page.goto("/admin/painel/atividade?dev");
  await expect(page).toHaveURL(/\/admin\/painel\/ajustes\?dev#historico$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ajustes");
  // A seção chega depois da tela (carregada sob demanda) e mesmo assim fica à vista.
  await expect(page.getByRole("heading", { name: "Histórico de edições", exact: true })).toBeInViewport();

  for (const from of ["/admin/painel/habitos?dev", "/admin/painel/meu-espaco?dev&area=habitos"]) {
    await page.goto(from);
    await expect(page).toHaveURL(/\/admin\/painel\?dev$/);
    const habits = page.getByRole("dialog", { name: "Hábitos", exact: true });
    await expect(habits.getByRole("textbox", { name: "Nome do novo hábito", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(habits).toHaveCount(0);
  }

  await page.goto("/admin/painel/meu-espaco?dev&area=agenda&google=conectado");
  await expect(page).toHaveURL(/\/admin\/painel\?dev$/);
  const connected = page.getByRole("status").filter({ hasText: "Google Agenda conectado" });
  await expect(connected).toBeVisible();
  await expect(connected).toHaveCount(1);
});

test("the theme switch works from the side menu", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openToday(page);
  await page.getByRole("button", { name: "Ativar tema escuro", exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: "Ativar tema claro", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/painel-1280-dark.png", fullPage: true });
});

for (const width of [320, 390]) {
  for (const dark of [false, true]) {
    test(`phone layout at ${width}px in ${dark ? "dark" : "light"} theme: bottom bar, (+) capture and Mais`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript(value => localStorage.setItem("portfolio_dark_mode_v1", String(value)), dark);
      await openToday(page);
      await expect(page.locator("html")).toHaveClass(dark ? /dark/ : /^(?!.*\bdark\b).*$/);
      await expect(page.getByRole("complementary", { name: "Painel pessoal", exact: true })).toBeHidden();
      const bar = page.getByRole("navigation", { name: "Navegação do painel", exact: true });
      await expect(bar.getByRole("link")).toHaveText(["Hoje", "Ideias", "Projetos"]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/painel-${width}-${dark ? "dark" : "light"}.png`, fullPage: true });

      await bar.getByRole("button", { name: "Anotar uma ideia", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Anotar", exact: true });
      const box = await dialog.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      await dialog.getByRole("textbox", { name: "Anotar uma ideia", exact: true }).fill("Ideia no celular");
      await page.keyboard.press("Enter");
      // A linha guardada traz o próprio Desfazer, como no computador.
      const saved = dialog.getByRole("region", { name: "Guardadas agora", exact: true });
      await expect(saved.getByRole("listitem")).toHaveText([/^Ideia no celular/]);
      await expect(saved.getByRole("button", { name: "Desfazer: Ideia no celular", exact: true })).toBeVisible();
      await dialog.getByRole("button", { name: "Fechar janela", exact: true }).click();
      await expect(dialog).toHaveCount(0);

      await bar.getByRole("button", { name: "Mais", exact: true }).click();
      const more = page.getByRole("dialog", { name: "Mais", exact: true });
      await expect(more.getByRole("link")).toHaveText(["Rascunhos", "Links", "Ajustes", "Ver o portfólio"]);
      await expect(more.getByRole("button", { name: dark ? "Ativar tema claro" : "Ativar tema escuro", exact: true })).toBeVisible();
      await more.getByRole("link", { name: "Ajustes", exact: true }).click();
      await expect(more).toHaveCount(0);
      await expect(page).toHaveURL(/\/admin\/painel\/ajustes$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ajustes");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
}
