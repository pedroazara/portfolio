import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const workspaceKey = "sandbox:personal-workspace:v1";
const privateRequests = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const requests: string[] = [];
  privateRequests.set(page, requests);
  page.on("request", request => {
    if (/\/rest\/v1\/admin_/.test(request.url()) || (/\/(rest|auth|storage)\/v1\//.test(request.url()) && !["GET", "HEAD"].includes(request.method()))) requests.push(request.url());
  });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return ["127.0.0.1", "localhost"].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/rest/v1/**", route => route.fulfill({ json: [{ data: initialResumeData, updated_at: "2026-10-07T00:00:00Z" }] }));
  await page.route("**/auth/v1/**", route => route.fulfill({ status: 401, json: { error: "Test has no real session" } }));
  await page.route("**/storage/v1/**", route => route.fulfill({ status: 404, body: "" }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  page.on("dialog", dialog => dialog.accept());
});

test.afterEach(async ({ page }) => {
  expect(privateRequests.get(page), "Knowledge panels must never access private cloud data in preview").toEqual([]);
});

async function records(page: Page, collection: "drafts" | "links") {
  return page.evaluate(({ key, collection }) => JSON.parse(localStorage.getItem(key) || "{}")[collection] || [], { key: workspaceKey, collection });
}

test("drafts preserve title, text and comma separated tags across immediate navigation", async ({ page }) => {
  await page.clock.install();
  await page.goto("/admin/painel/rascunhos?dev");
  await page.getByRole("button", { name: "Novo rascunho", exact: true }).click();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.getByRole("textbox", { name: "Título do rascunho", exact: true }).fill("A primeira descoberta");
  await page.getByRole("textbox", { name: "Tags separadas por vírgulas", exact: true }).pressSequentially("pesquisa, óptica, pesquisa");
  await page.getByPlaceholder("Escreva em Markdown. Cole (Ctrl+V) ou arraste imagens para inseri-las aqui.", { exact: true }).fill("## Uma hipótese\n\nO conteúdo continua aqui depois da navegação.");
  await expect(page.getByRole("textbox", { name: "Tags separadas por vírgulas", exact: true })).toHaveValue("pesquisa, óptica, pesquisa");
  await page.getByRole("link", { name: /^Links/ }).click();
  await page.clock.fastForward(1300);
  await expect.poll(() => records(page, "drafts")).toMatchObject([{ title: "A primeira descoberta", tags: ["pesquisa", "óptica"], content: "## Uma hipótese\n\nO conteúdo continua aqui depois da navegação." }]);
  await page.reload();
  await page.clock.resume();
  await page.getByRole("link", { name: /^Rascunhos/ }).click();
  // Abre no modo escrever; a prévia fica a um toque.
  await expect(page.getByRole("button", { name: "Escrever", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("textbox", { name: "Título do rascunho", exact: true })).toHaveValue("A primeira descoberta");
  await page.getByRole("button", { name: "Prévia", exact: true }).click();
  await expect(page.getByRole("heading", { name: "A primeira descoberta", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Uma hipótese", exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Buscar rascunhos", exact: true }).fill("óptica");
  await expect(page.getByRole("button", { name: /A primeira descoberta/ })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar .md", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("A-primeira-descoberta.md");
});

test("requested item selects the correct draft without resetting typed tags", async ({ page }) => {
  await page.addInitScript(key => {
    const base = { created_at: "2026-10-06T12:00:00Z", updated_at: "2026-10-06T12:00:00Z" };
    localStorage.setItem(key, JSON.stringify({
      tasks: [], habits: [], habitLogs: [], links: [], notes: [],
      drafts: [{ ...base, id: "draft-old", title: "Rascunho antigo", content: "Corpo antigo", tags: ["original"] }, { ...base, id: "draft-new", title: "Rascunho recente", content: "Corpo recente", tags: [], updated_at: "2026-10-07T12:00:00Z" }],
    }));
  }, workspaceKey);
  await page.goto("/admin/painel/rascunhos?dev&item=draft-new");
  const title = page.getByRole("textbox", { name: "Título do rascunho", exact: true });
  await expect(title).toHaveValue("Rascunho recente");
  await page.evaluate(() => {
    history.pushState(null, "", "/admin/painel/rascunhos?dev&item=draft-old");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(title).toHaveValue("Rascunho antigo");
  await page.getByRole("textbox", { name: "Tags separadas por vírgulas", exact: true }).press("End");
  await page.getByRole("textbox", { name: "Tags separadas por vírgulas", exact: true }).pressSequentially(", nova");
  await expect(page.getByRole("textbox", { name: "Tags separadas por vírgulas", exact: true })).toHaveValue("original, nova");
  await expect(page.getByRole("button", { name: "Escrever", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("the draft editor sits beside the list on desktop and below it on a phone; deleting asks first", async ({ page }) => {
  await page.addInitScript(key => {
    const base = { created_at: "2026-10-06T12:00:00Z", updated_at: "2026-10-06T12:00:00Z", tags: [] };
    localStorage.setItem(key, JSON.stringify({
      tasks: [], habits: [], habitLogs: [], links: [], notes: [],
      drafts: Array.from({ length: 9 }, (_, index) => ({ ...base, id: `d${index}`, title: `Rascunho ${index + 1}`, content: "Texto" })),
    }));
  }, workspaceKey);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin/painel/rascunhos?dev");
  const list = page.getByRole("list", { name: "Rascunhos", exact: true });
  const title = page.getByRole("textbox", { name: "Título do rascunho", exact: true });
  await expect(title).toBeVisible();
  const listBox = (await list.boundingBox())!;
  const titleBox = (await title.boundingBox())!;
  expect(titleBox.x).toBeGreaterThan(listBox.x + listBox.width - 1);
  // Ao lado: o editor começa na altura da lista, sem rolar.
  expect(titleBox.y).toBeLessThan(listBox.y + 80);
  await expect(title).toBeInViewport();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await title.boundingBox())!.y).toBeGreaterThan((await list.boundingBox())!.y + 100);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Excluir: o diálogo novo (Cancelar primeiro), e só depois some da lista.
  await page.getByRole("button", { name: "Excluir rascunho", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Excluir rascunho?", exact: true });
  await expect(confirm.getByRole("button", { name: "Cancelar", exact: true })).toBeFocused();
  await confirm.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(confirm).toHaveCount(0);
  await expect.poll(async () => (await records(page, "drafts")).length).toBe(8);
});

test("leaving for the portfolio drains pending edits before navigation", async ({ page }) => {
  await page.clock.install();
  await page.goto("/admin/painel/rascunhos?dev");
  await page.getByRole("button", { name: "Novo rascunho", exact: true }).click();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.getByRole("textbox", { name: "Título do rascunho", exact: true }).fill("Antes de sair");
  await page.getByPlaceholder("Escreva em Markdown. Cole (Ctrl+V) ou arraste imagens para inseri-las aqui.", { exact: true }).fill("A saída espera a gravação.");
  await page.getByRole("link", { name: "Pedro Ázara — ir para o portfólio", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => records(page, "drafts")).toMatchObject([{ title: "Antes de sair", content: "A saída espera a gravação." }]);
});

test("failed save prevents leaving the workspace and retains pending text", async ({ page }) => {
  await page.clock.install();
  await page.goto("/admin/painel/rascunhos?dev");
  await page.getByRole("button", { name: "Novo rascunho", exact: true }).click();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.evaluate(key => {
    const originalSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) throw new Error("Falha ao salvar antes de sair");
      return originalSet.call(this, name, value);
    };
  }, workspaceKey);
  await page.getByRole("textbox", { name: "Título do rascunho", exact: true }).fill("Edição importante");
  await page.getByPlaceholder("Escreva em Markdown. Cole (Ctrl+V) ou arraste imagens para inseri-las aqui.", { exact: true }).fill("Este texto precisa continuar aqui.");
  await page.getByRole("link", { name: "Pedro Ázara — ir para o portfólio", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/painel\/rascunhos\?dev$/);
  await expect(page.getByText("Não deu para salvar seu texto. Tente de novo antes de sair; sua edição continua aqui.", { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder("Escreva em Markdown. Cole (Ctrl+V) ou arraste imagens para inseri-las aqui.", { exact: true })).toHaveValue("Este texto precisa continuar aqui.");
});

test("links normalize addresses, search tags and copy the saved address", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/admin/painel/links?dev");
  await page.getByRole("button", { name: "Salvar link", exact: true }).click();
  await page.getByRole("textbox", { name: "Endereço do link", exact: true }).fill("example.com/pesquisa");
  await page.getByRole("textbox", { name: "Título", exact: true }).fill("Referência de estudo");
  await page.getByRole("textbox", { name: "Tags", exact: true }).fill("óptica, leitura, óptica");
  const dialog = page.getByRole("dialog", { name: "Novo link", exact: true });
  await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Referência de estudo", exact: true })).toHaveAttribute("href", "https://example.com/pesquisa");
  await expect.poll(() => records(page, "links")).toMatchObject([{ title: "Referência de estudo", tags: ["óptica", "leitura"] }]);
  await page.getByRole("searchbox", { name: "Buscar links", exact: true }).fill("óptica");
  await expect(page.getByRole("link", { name: "Referência de estudo", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Copiar link: Referência de estudo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Link copiado", exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("https://example.com/pesquisa");
  await page.getByRole("searchbox", { name: "Buscar links", exact: true }).fill("não existe");
  await expect(page.getByText(/^Nada encontrado\./)).toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("link", { name: "Referência de estudo", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a link is edited and deleted from its one-line row", async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({
      tasks: [], habits: [], habitLogs: [], notes: [], drafts: [],
      links: [{ id: "l1", url: "https://arxiv.org/abs/1234", title: "Artigo de ARPES", notes: "Ler a seção 3", tags: ["sapê"], created_at: "2026-10-06T12:00:00Z" }],
    }));
  }, workspaceKey);
  await page.goto("/admin/painel/links?dev");
  await expect(page.getByText("arxiv.org", { exact: true })).toBeVisible();
  // A nota fica à vista, numa linha embaixo, e é a descrição do link.
  await expect(page.getByText("Ler a seção 3", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Artigo de ARPES", exact: true })).toHaveAccessibleDescription("Ler a seção 3");
  await page.getByRole("button", { name: "sapê", exact: true }).click();
  await expect(page.getByText(/^Tag: sapê/)).toBeVisible();
  await page.getByRole("button", { name: "Editar link: Artigo de ARPES", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Editar link", exact: true });
  await expect(dialog.getByRole("textbox", { name: "Notas", exact: true })).toHaveValue("Ler a seção 3");
  await dialog.getByRole("textbox", { name: "Título", exact: true }).fill("ARPES: revisão");
  await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("link", { name: "ARPES: revisão", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Excluir link: ARPES: revisão", exact: true }).click();
  await page.getByRole("dialog", { name: "Excluir link?", exact: true }).getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(page.getByText("Nenhum link.", { exact: true })).toBeVisible();
  await expect.poll(() => records(page, "links")).toEqual([]);
});

/**
 * O editor de Markdown é duas camadas: o textarea transparente (cursor e
 * seleção) sobre o realce colorido. Se o tema escuro pinta o textarea ou o
 * celular aumenta só ele, o texto aparece duas vezes, desalinhado.
 */
async function editorLayers(page: Page) {
  return page.locator("textarea.text-transparent").first().evaluate(node => {
    const textarea = node as HTMLTextAreaElement;
    const layer = textarea.parentElement!.querySelector<HTMLElement>('pre[aria-hidden="true"]')!;
    const ta = getComputedStyle(textarea);
    const hl = getComputedStyle(layer);
    return {
      color: ta.color,
      fill: ta.getPropertyValue("-webkit-text-fill-color"),
      sizes: [ta.fontSize, hl.fontSize],
      lines: [ta.lineHeight, hl.lineHeight],
      paddings: [ta.paddingLeft, hl.paddingLeft, ta.paddingTop, hl.paddingTop],
      highlight: hl.color,
    };
  });
}

for (const [width, dark] of [[390, true], [1280, true], [390, false]] as const) {
  test(`the Markdown editor shows its text once (${width}px, ${dark ? "dark" : "light"}) in Rascunhos and in the post editor`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(isDark => localStorage.setItem("portfolio_dark_mode_v1", String(isDark)), dark);
    await page.addInitScript(key => {
      if (localStorage.getItem(key)) return;
      const ts = "2026-12-20T12:00:00.000Z";
      localStorage.setItem(key, JSON.stringify({
        tasks: [], habits: [], habitLogs: [], notes: [], links: [],
        drafts: [{ id: "d1", title: "Medições", content: "## Por que\n\nCom **SCPI** e Python.", tags: [], created_at: ts, updated_at: ts }],
      }));
    }, workspaceKey);

    for (const path of ["/admin/painel/rascunhos?dev&item=d1", "/admin/posts/novo?dev"]) {
      await page.goto(path);
      await expect(page.locator("textarea.text-transparent").first()).toBeVisible();
      if (dark) await expect(page.locator("html")).toHaveClass(/dark/);
      const layers = await editorLayers(page);
      // Só a camada de realce pinta o texto; as duas têm a mesma fonte e o mesmo recuo.
      expect(layers.color, path).toBe("rgba(0, 0, 0, 0)");
      expect(layers.highlight, path).not.toBe("rgba(0, 0, 0, 0)");
      expect(layers.sizes[0], path).toBe(layers.sizes[1]);
      expect(layers.lines[0], path).toBe(layers.lines[1]);
      expect(layers.paddings[0], path).toBe(layers.paddings[1]);
      expect(layers.paddings[2], path).toBe(layers.paddings[3]);
      // No celular as duas camadas crescem juntas para 16 px (sem zoom do iOS ao focar).
      if (width < 640) expect(layers.sizes[0], path).toBe("16px");
    }
  });
}
