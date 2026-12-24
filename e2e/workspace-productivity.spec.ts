import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const STORAGE_KEY = "sandbox:personal-workspace:v1";
test.use({ timezoneId: "America/Sao_Paulo" });

test.beforeEach(async ({ page }) => {
  // O painel inteiro roda na prévia local, isolada da nuvem.
  await page.route("**/rest/v1/**", (route) =>
    route.fulfill({
      json: [{ data: initialResumeData, updated_at: "2026-12-23T12:00:00Z" }],
    }),
  );
  await page.route("**/auth/v1/**", (route) =>
    route.fulfill({ status: 401, json: { error: "No real session" } }),
  );
  await page.route("**/storage/v1/**", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  // Quarta, 23 de dezembro de 2026, 10:00 em São Paulo.
  await page.clock.setFixedTime(new Date("2026-12-23T10:00:00-03:00"));
});

type StoredTask = { id: string; title: string; status: string; position: number; due_date?: string | null };

async function taskState(page: Page): Promise<StoredTask[]> {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) || "{}").tasks || [],
    STORAGE_KEY,
  );
}

async function addTask(page: Page, title: string) {
  const field = page.getByRole("textbox", { name: "Nova tarefa", exact: true });
  await field.fill(title);
  await field.press("Enter");
  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
  await expect(field).toHaveValue("");
}

const column = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

test("a task walks through A fazer, Fazendo and Feitas and survives a reload", async ({ page }) => {
  const cloudWrites: string[] = [];
  page.on("request", (request) => {
    if (/\/(rest|auth|storage)\/v1\//.test(request.url()) && !["GET", "HEAD"].includes(request.method()))
      cloudWrites.push(request.url());
  });
  await page.goto("/admin/painel/ideias?dev");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ideias e tarefas");
  await expect(column(page, "Fazendo")).toContainText("Nada em andamento.");
  await addTask(page, "Publicar meu próximo projeto");
  await expect(column(page, "A fazer").getByRole("button", { name: "Publicar meu próximo projeto", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Mover Publicar meu próximo projeto para a próxima coluna", exact: true }).click();
  await expect.poll(async () => (await taskState(page))[0]?.status).toBe("doing");
  await expect(column(page, "Fazendo").getByRole("button", { name: "Publicar meu próximo projeto", exact: true })).toBeVisible();
  // O cartão remonta em Fazendo e o foco vai junto, para a seta dele.
  await expect(page.getByRole("button", { name: "Mover Publicar meu próximo projeto para a coluna anterior", exact: true })).toBeFocused();

  await page.getByRole("button", { name: "Concluir Publicar meu próximo projeto", exact: true }).click();
  await expect.poll(async () => (await taskState(page))[0]?.status).toBe("done");
  const done = page.getByRole("status").filter({ hasText: "Tarefa feita" });
  await expect(done).toBeVisible();
  // Feitas fica recolhida e sem contador.
  const doneToggle = page.getByRole("button", { name: "Feitas", exact: true });
  await expect(doneToggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Publicar meu próximo projeto", exact: true })).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: "Feitas", exact: true }).click();
  await expect(page.getByRole("button", { name: "Publicar meu próximo projeto", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Desmarcar Publicar meu próximo projeto", exact: true }).click();
  await expect.poll(async () => (await taskState(page))[0]?.status).toBe("todo");
  await expect(column(page, "A fazer").getByRole("button", { name: "Publicar meu próximo projeto", exact: true })).toBeVisible();
  expect(cloudWrites).toEqual([]);
  await page.screenshot({ path: "test-results/productivity/tasks-desktop.png", fullPage: true });
});

test("concluding a task can be undone from the notice", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await addTask(page, "Ligar para o orientador");
  await addTask(page, "Pedir a carta de recomendação");
  await page.getByRole("button", { name: "Concluir Ligar para o orientador", exact: true }).click();
  // O cartão saiu da coluna: o foco fica no vizinho, não volta ao topo da página.
  await expect(page.getByRole("button", { name: "Concluir Pedir a carta de recomendação", exact: true })).toBeFocused();
  const notice = page.getByRole("status").filter({ hasText: "Tarefa feita" });
  await notice.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect.poll(async () => (await taskState(page)).find((task) => task.title === "Ligar para o orientador")?.status).toBe("todo");
  await expect(column(page, "A fazer").getByRole("button", { name: "Ligar para o orientador", exact: true })).toBeVisible();
});

test("concluding a card rewrites only that card, never the old done ones", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await page.evaluate((key) => {
    const old = "2026-11-01T12:00:00.000Z";
    const done = (id: string, position: number) => ({
      id, title: `Antiga ${id}`, notes: null, status: "done", position, due_date: null, created_at: old, updated_at: old,
    });
    localStorage.setItem(key, JSON.stringify({
      tasks: [done("d1", 0), done("d2", 1), {
        id: "n", title: "Nova", notes: null, status: "doing", position: 0, due_date: null, created_at: old, updated_at: old,
      }],
      habits: [], habitLogs: [], notes: [], links: [], drafts: [],
    }));
  }, STORAGE_KEY);
  await page.reload();
  await page.getByRole("button", { name: "Concluir Nova", exact: true }).click();
  await expect.poll(async () => (await taskState(page)).find((task) => task.id === "n")?.status).toBe("done");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).tasks, STORAGE_KEY);
  const byId = Object.fromEntries(stored.map((task: { id: string }) => [task.id, task]));
  expect(byId.d1.updated_at).toBe("2026-11-01T12:00:00.000Z");
  expect(byId.d2.updated_at).toBe("2026-11-01T12:00:00.000Z");
  expect(byId.n.position).toBe(2);
});

test("dragging a task to the empty Fazendo column persists its status", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await addTask(page, "Validar arraste");
  const handle = await page.getByRole("button", { name: "Arrastar tarefa Validar arraste", exact: true }).boundingBox();
  const destination = await page.getByText("Nada em andamento.", { exact: true }).boundingBox();
  expect(handle).not.toBeNull();
  expect(destination).not.toBeNull();
  await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle!.x + handle!.width / 2 + 8, handle!.y + handle!.height / 2, { steps: 3 });
  await page.mouse.move(destination!.x + destination!.width / 2, destination!.y + destination!.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await taskState(page))[0]?.status).toBe("doing");
  await page.reload();
  await expect(column(page, "Fazendo").getByRole("button", { name: "Validar arraste", exact: true })).toBeVisible();
});

test("keyboard sorting persists task order", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await addTask(page, "Primeiro passo");
  await addTask(page, "Segundo passo");
  const handle = page.getByRole("button", { name: "Arrastar tarefa Primeiro passo", exact: true });
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowDown");
  const secondTask = (await taskState(page)).find((task) => task.title === "Segundo passo")!;
  await expect(page.getByRole("status").filter({ hasText: "Draggable item" })).toContainText(
    `over droppable area ${secondTask.id}`,
  );
  await page.keyboard.press("Space");
  await expect
    .poll(async () =>
      (await taskState(page))
        .filter((task) => task.status === "todo")
        .sort((a, b) => a.position - b.position)
        .map((task) => task.title),
    )
    .toEqual(["Segundo passo", "Primeiro passo"]);
});

test("the task dialog edits title, notes and date, and ?item= opens it", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await addTask(page, "Slides");
  await page.getByRole("button", { name: "Slides", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Tarefa", exact: true });
  await dialog.getByLabel("Título", { exact: true }).fill("Slides da banca");
  await dialog.getByLabel("Notas", { exact: true }).fill("Dez minutos, no máximo.");
  // A data é o mesmo menu Data das linhas, não o campo nativo (que mostrava mm/dd).
  await expect(dialog.locator('input[type="date"]')).toHaveCount(0);
  await dialog.getByRole("button", { name: "Data da tarefa: Sem data", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "sex 25", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Data da tarefa: sex 25", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await taskState(page))[0]).toMatchObject({
    title: "Slides da banca",
    due_date: "2026-12-25",
  });
  await expect(page.getByRole("button", { name: "Data de Slides da banca: sex 25", exact: true })).toBeVisible();

  const id = (await taskState(page))[0].id;
  await page.goto(`/admin/painel/ideias?dev&item=${id}`);
  await expect(page.getByRole("dialog", { name: "Tarefa", exact: true }).getByLabel("Título", { exact: true })).toHaveValue(
    "Slides da banca",
  );
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(page).not.toHaveURL(/item=/);
});

test("the Data menu on a card dates the task and can be undone", async ({ page }) => {
  await page.goto("/admin/painel/ideias?dev");
  await addTask(page, "Comprar BME280");
  await page.getByRole("button", { name: "Data de Comprar BME280", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Amanhã", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tarefa para qui 24" })).toBeVisible();
  await expect.poll(async () => (await taskState(page))[0]?.due_date).toBe("2026-12-24");
  await page.getByRole("status").getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect.poll(async () => (await taskState(page))[0]?.due_date ?? null).toBeNull();
});

test("habit check-ins persist, undo correctly, and fit mobile layouts in both themes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/admin/painel?dev&habitos=1");
  let dialog = page.getByRole("dialog", { name: "Hábitos", exact: true });
  const name = dialog.getByRole("textbox", { name: "Nome do novo hábito", exact: true });
  await name.fill("Ler 20 páginas");
  await name.press("Enter");
  // Só o essencial: sem barra de progresso, porcentagem nem troca 7/30 dias.
  await expect(dialog.getByRole("progressbar")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "30 dias", exact: true })).toHaveCount(0);
  const today = dialog.getByRole("button", { name: "Ler 20 páginas, 23 de dezembro", exact: true });
  await expect(today).toHaveAttribute("aria-pressed", "false");
  await expect(
    dialog.getByRole("button", { name: "Ler 20 páginas, 22 de dezembro, antes da criação", exact: true }),
  ).toBeDisabled();
  await today.click();
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByText("1 dia seguido", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Depois de recarregar, o ?habitos=1 já saiu: o chip do Hoje mostra o feito
  // e "editar" reabre o diálogo.
  await page.reload();
  await expect(page).not.toHaveURL(/habitos/);
  const chips = page.getByRole("group", { name: "Hábitos de hoje", exact: true });
  await expect(chips.getByRole("button", { name: "Ler 20 páginas", exact: true })).toHaveAttribute("aria-pressed", "true");
  await chips.getByRole("button", { name: "Editar hábitos", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Hábitos", exact: true });
  const todayAgain = dialog.getByRole("button", { name: "Ler 20 páginas, 23 de dezembro", exact: true });
  await expect(todayAgain).toHaveAttribute("aria-pressed", "true");
  await todayAgain.click();
  await expect(todayAgain).toHaveAttribute("aria-pressed", "false");
  await expect(dialog.getByText("1 dia seguido", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: "test-results/productivity/habits-mobile-light.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Mais", exact: true }).click();
  await page.getByRole("dialog", { name: "Mais", exact: true }).getByRole("button", { name: "Ativar tema escuro", exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.keyboard.press("Escape");
  await chips.getByRole("button", { name: "Editar hábitos", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Hábitos", exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/productivity/habits-mobile-dark.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Excluir fica no ⋯ e pede confirmação.
  dialog = page.getByRole("dialog", { name: "Hábitos", exact: true });
  await dialog.getByRole("button", { name: "Mais ações: Ler 20 páginas", exact: true }).click();
  await page.getByRole("menuitem", { name: "Excluir", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Excluir hábito?", exact: true });
  await confirm.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(confirm).toHaveCount(0);
  await expect(dialog.getByText("Nenhum hábito.", { exact: true })).toBeVisible();
});

test("a failed task save keeps the text and a failed habit check-in rolls back", async ({ page }) => {
  await page.goto("/admin/painel?dev&habitos=1");
  const dialog = page.getByRole("dialog", { name: "Hábitos", exact: true });
  const name = dialog.getByRole("textbox", { name: "Nome do novo hábito", exact: true });
  await name.fill("Estudar TypeScript");
  await name.press("Enter");
  const today = dialog.getByRole("button", { name: "Estudar TypeScript, 23 de dezembro", exact: true });
  await expect(today).toBeVisible();
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new Error("Sem espaço para salvar");
      return original.call(this, name, value);
    };
  }, STORAGE_KEY);
  await today.click();
  await expect(today).toHaveAttribute("aria-pressed", "false");
  await expect(dialog.getByRole("alert").filter({ hasText: "Sem espaço para salvar" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page
    .getByRole("navigation", { name: "Navegação do painel" })
    .getByRole("link", { name: "Ideias", exact: true })
    .click();
  const field = page.getByRole("textbox", { name: "Nova tarefa", exact: true });
  await field.fill("Preservar o texto");
  await field.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Sem espaço para salvar" })).toBeVisible();
  await expect(field).toHaveValue("Preservar o texto");
});
