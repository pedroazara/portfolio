import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const WORKSPACE = "sandbox:personal-workspace:v1";
const PROJECTS = "sandbox:workspace-projects:v1";
test.use({ timezoneId: "America/Sao_Paulo" });

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/**", (route) =>
    route.fulfill({ json: [{ data: initialResumeData, updated_at: "2026-12-23T12:00:00Z" }] }),
  );
  await page.route("**/auth/v1/**", (route) => route.fulfill({ status: 401, json: { error: "No real session" } }));
  await page.route("**/storage/v1/**", (route) => route.fulfill({ status: 404, body: "" }));
  // Quarta, 23 de dezembro de 2026, 10:00 em São Paulo.
  await page.clock.setFixedTime(new Date("2026-12-23T10:00:00-03:00"));
});

type Stored = {
  tasks: { id: string; title: string; notes: string | null; status: string }[];
  notes: { id: string; title: string | null; content: string; created_at: string }[];
  drafts: { id: string; title: string; content: string }[];
};

const stored = (page: Page): Promise<Stored> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{"tasks":[],"notes":[],"drafts":[]}'), WORKSPACE);
const projects = (page: Page): Promise<{ id: string; title: string; goal: string }[]> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "[]"), PROJECTS);

const ideas = (page: Page) => page.getByRole("region", { name: "Ideias", exact: true });

async function seedNotes(page: Page, notes: { id: string; content: string; created_at: string }[]) {
  await page.addInitScript(
    ({ key, notes }) => {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(
        key,
        JSON.stringify({
          tasks: [], habits: [], habitLogs: [], links: [], drafts: [],
          notes: notes.map((note) => ({ ...note, title: null, updated_at: note.created_at })),
        }),
      );
    },
    { key: WORKSPACE, notes },
  );
}

async function anotar(page: Page, text: string) {
  const field = page.getByRole("textbox", { name: "Anotar uma ideia", exact: true });
  await field.fill(text);
  await field.press("Enter");
  await expect(field).toHaveValue("");
}

test("an idea becomes a task by the arrow, and Desfazer brings it back", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await expect(ideas(page)).toContainText("Nenhuma ideia.");
  await anotar(page, "Medir a vibração da colhedora\ncom o acelerômetro novo");
  await expect(ideas(page).getByText("Medir a vibração da colhedora", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Virar tarefa: Medir a vibração da colhedora", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Virou tarefa" })).toBeVisible();
  await expect(ideas(page).getByText("Medir a vibração da colhedora", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "A fazer", exact: true }).getByRole("button", { name: "Medir a vibração da colhedora", exact: true }),
  ).toBeVisible();
  await expect.poll(async () => (await stored(page)).notes).toEqual([]);
  expect((await stored(page)).tasks).toMatchObject([
    { title: "Medir a vibração da colhedora", notes: "com o acelerômetro novo", status: "todo" },
  ]);

  await page.getByRole("status").getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect.poll(async () => (await stored(page)).tasks).toEqual([]);
  await expect.poll(async () => (await stored(page)).notes.map((note) => note.content)).toEqual([
    "Medir a vibração da colhedora\ncom o acelerômetro novo",
  ]);
  await expect(ideas(page).getByText("Medir a vibração da colhedora", { exact: true })).toBeVisible();
});

test("if deleting the idea fails, a second click does not duplicate the task", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await anotar(page, "Comprar o BME280");
  // A primeira gravação (a tarefa) passa; a segunda (apagar a ideia) falha.
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    let calls = 0;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && ++calls === 2) throw new Error("Sem espaço para salvar");
      return original.call(this, name, value);
    };
  }, WORKSPACE);
  const arrow = page.getByRole("button", { name: "Virar tarefa: Comprar o BME280", exact: true });
  await arrow.click();
  await expect(page.getByRole("alert").filter({ hasText: "A tarefa foi criada; a ideia continua aqui" })).toBeVisible();
  await expect(ideas(page).getByText("Comprar o BME280", { exact: true })).toBeVisible();
  await arrow.click();
  await expect.poll(async () => (await stored(page)).notes).toEqual([]);
  expect((await stored(page)).tasks.map((task) => task.title)).toEqual(["Comprar o BME280"]);
});

test("Virar projeto and Escrever sobre isso stay on the screen and offer Abrir", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await anotar(page, "Estação no telhado\nmedir vento e chuva");
  await page.getByRole("button", { name: "Mais ações: Estação no telhado", exact: true }).click();
  await page.getByRole("menuitem", { name: "Virar projeto", exact: true }).click();
  const created = page.getByRole("status").filter({ hasText: "Projeto criado" });
  await expect(created).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/painel\/ideias/);
  await expect.poll(async () => (await projects(page)).map((project) => [project.title, project.goal])).toEqual([
    ["Estação no telhado", "medir vento e chuva"],
  ]);
  await expect.poll(async () => (await stored(page)).notes).toEqual([]);
  await created.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect.poll(async () => (await projects(page)).length).toBe(0);
  await expect(ideas(page).getByText("Estação no telhado", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Mais ações: Estação no telhado", exact: true }).click();
  await page.getByRole("menuitem", { name: "Virar projeto", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Projeto criado" }).getByRole("button", { name: "Abrir", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/painel\/projetos\?item=/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Estação no telhado");

  await page.getByRole("navigation", { name: "Navegação do painel" }).getByRole("link", { name: "Ideias", exact: true }).click();
  await anotar(page, "Texto sobre ARPES\npara o blog");
  await page.getByRole("button", { name: "Mais ações: Texto sobre ARPES", exact: true }).click();
  await page.getByRole("menuitem", { name: "Escrever sobre isso", exact: true }).click();
  const draft = page.getByRole("status").filter({ hasText: "Rascunho criado" });
  await expect(draft).toBeVisible();
  await expect.poll(async () => (await stored(page)).drafts.map((item) => item.title)).toEqual(["Texto sobre ARPES"]);
  await draft.getByRole("button", { name: "Abrir", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/painel\/rascunhos\?item=.+&editar=1/);
  await expect(page.getByRole("button", { name: "Escrever", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("textbox", { name: "Título do rascunho", exact: true })).toHaveValue("Texto sobre ARPES");
});

test("Excluir removes an idea and Desfazer restores it", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await anotar(page, "Ideia passageira");
  await page.getByRole("button", { name: "Mais ações: Ideia passageira", exact: true }).click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Excluir", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  const notice = page.getByRole("status").filter({ hasText: "Ideia excluída" });
  await expect(notice).toBeVisible();
  await expect.poll(async () => (await stored(page)).notes).toEqual([]);
  await notice.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect(ideas(page).getByText("Ideia passageira", { exact: true })).toBeVisible();
});

test("old ideas fold into Mais antigas and Buscar appears past 15 ideas", async ({ page }) => {
  const recent = Array.from({ length: 14 }, (_, index) => ({
    id: `n${index}`,
    content: `Ideia recente ${index}`,
    created_at: `2026-12-${String(10 + (index % 13)).padStart(2, "0")}T12:00:00.000Z`,
  }));
  await seedNotes(page, [
    ...recent,
    { id: "velha1", content: "Calibração do sensor de café", created_at: "2026-11-02T12:00:00.000Z" },
    { id: "velha2", content: "Orbitless 3:1", created_at: "2026-10-15T12:00:00.000Z" },
  ]);
  await page.goto("/admin/painel/ideias?dev");
  const older = ideas(page).getByRole("button", { name: "Mais antigas (2)", exact: true });
  await expect(older).toHaveAttribute("aria-expanded", "false");
  await expect(ideas(page).getByText("Orbitless 3:1", { exact: true })).toHaveCount(0);
  await older.click();
  await expect(ideas(page).getByText("Orbitless 3:1", { exact: true })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Buscar ideias", exact: true });
  await search.fill("calibracao");
  await expect(ideas(page).getByText("Calibração do sensor de café", { exact: true })).toBeVisible();
  await expect(ideas(page).getByText("Ideia recente 0", { exact: true })).toHaveCount(0);
  await search.fill("nada disso");
  await expect(ideas(page)).toContainText("Nada encontrado.");
});

test("a task card links to a project and the dialog shows it", async ({ page }) => {
  await page.addInitScript((key) => {
    if (localStorage.getItem(key)) return;
    const now = "2026-12-20T12:00:00.000Z";
    localStorage.setItem(
      key,
      JSON.stringify([
        {
          id: "tcc", title: "TCC", goal: "", due_date: null, status: "active", task_ids: [], note_ids: [], link_ids: [],
          next_task_id: null, portfolio_project_id: null, checklist_items: [], milestones: [], updates: [],
          created_at: now, updated_at: now,
        },
      ]),
    );
  }, PROJECTS);
  await page.goto("/admin/painel/ideias?dev");
  const field = page.getByRole("textbox", { name: "Nova tarefa", exact: true });
  await field.fill("Slides da banca");
  await field.press("Enter");
  await page.getByRole("button", { name: "Projeto de Slides da banca: nenhum", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "TCC", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tarefa em TCC" })).toBeVisible();
  const taskId = (await stored(page)).tasks[0].id;
  await expect.poll(async () => (await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].task_ids, PROJECTS))).toEqual([taskId]);
  await expect(page.getByRole("button", { name: "Projeto de Slides da banca: TCC", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Slides da banca", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Tarefa", exact: true });
  await expect(dialog.getByLabel("Projeto", { exact: true })).toHaveValue("tcc");
  await dialog.getByLabel("Projeto", { exact: true }).selectOption("");
  await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect.poll(async () => (await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].task_ids, PROJECTS))).toEqual([]);
});

for (const [width, dark] of [[320, true], [390, false]] as const) {
  test(`Ideias fits ${width}px ${dark ? "dark" : "light"} without horizontal scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.addInitScript((value) => localStorage.setItem("portfolio_dark_mode_v1", String(value)), dark);
    await page.goto("/admin/painel/ideias?dev");
    await expect(page.locator("html")).toHaveClass(dark ? /dark/ : /^(?!.*\bdark\b).*$/);
    await anotar(page, "Uma ideia com um título bem comprido para ver se ele quebra a linha direito no celular");
    const field = page.getByRole("textbox", { name: "Nova tarefa", exact: true });
    await field.fill("Tarefa com nome comprido para testar o cartão estreito");
    await field.press("Enter");
    await page.getByRole("button", { name: /^Mais ações: Uma ideia/ }).click();
    const menu = page.getByRole("menu");
    const box = await menu.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true);
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/painel/ideias-${width}${dark ? "-dark" : ""}.png`, fullPage: true });
  });
}
