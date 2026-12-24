import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const projectKey = "sandbox:workspace-projects:v1";
const workspaceKey = "sandbox:personal-workspace:v1";
const timestamp = "2026-10-07T12:00:00-03:00";
const projectId = "project-bench";
const fixture = {
  tasks: [
    {
      id: "task-measure",
      title: "Medir a resposta do sensor",
      notes: "Usar três frequências de referência.",
      status: "todo",
      position: 0,
      created_at: timestamp,
      updated_at: timestamp,
    },
    {
      id: "task-calibrate",
      title: "Calibrar a bancada",
      notes: null,
      status: "done",
      position: 1,
      created_at: timestamp,
      updated_at: timestamp,
    },
  ],
  notes: [
    {
      id: "note-hypothesis",
      title: "Hipótese de trabalho",
      content: "Comparar a resposta com o modelo antes da próxima medida.",
      created_at: timestamp,
      updated_at: timestamp,
    },
  ],
  links: [
    {
      id: "link-source",
      title: "Manual do sensor",
      url: "https://example.com/sensor",
      notes: null,
      tags: ["instrumentação"],
      created_at: timestamp,
    },
  ],
  habits: [],
  habitLogs: [],
  drafts: [],
};
const project = {
  id: projectId,
  title: "Bancada de espectroscopia",
  goal: "Validar a aquisição e documentar os resultados.",
  due_date: "2026-10-30",
  status: "active",
  task_ids: ["task-calibrate", "task-measure"],
  note_ids: [],
  link_ids: [],
  next_task_id: "task-measure",
  created_at: timestamp,
  updated_at: timestamp,
};
const remoteRequests = new WeakMap<Page, string[]>();
test.use({ timezoneId: "America/Sao_Paulo" });

test.beforeEach(async ({ page }) => {
  const requests: string[] = [];
  remoteRequests.set(page, requests);
  page.on("request", (request) => {
    if (
      /\/rest\/v1\/admin_/.test(request.url()) ||
      (/\/(rest|auth|storage)\/v1\//.test(request.url()) && !["GET", "HEAD"].includes(request.method()))
    )
      requests.push(request.url());
  });
  await page.route("**/*", (route) =>
    ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.fulfill({ status: 204, body: "" }),
  );
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [{ data: initialResumeData, updated_at: timestamp }] }));
  await page.route("**/auth/v1/**", (route) => route.fulfill({ status: 401, json: { error: "No real session" } }));
  await page.route("**/storage/v1/**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Quarta, 7 de outubro de 2026, 15:00 em São Paulo.
  await page.clock.setFixedTime(new Date("2026-10-07T15:00:00-03:00"));
});
test.afterEach(async ({ page }) => expect(remoteRequests.get(page)).toEqual([]));

async function seed(page: Page, projects: unknown[] = [project]) {
  await page.addInitScript(
    ({ workspaceKey, projectKey, fixture, projects }) => {
      if (!localStorage.getItem(workspaceKey)) localStorage.setItem(workspaceKey, JSON.stringify(fixture));
      if (!localStorage.getItem(projectKey)) localStorage.setItem(projectKey, JSON.stringify(projects));
    },
    { workspaceKey, projectKey, fixture, projects },
  );
}
const projectRecords = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "[]"), projectKey);
const workspaceRecords = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}"), workspaceKey);

async function openProject(page: Page) {
  await page.goto(`/admin/painel/projetos?dev&item=${projectId}`);
  await expect(page.getByRole("heading", { level: 1, name: project.title, exact: true })).toBeVisible();
}
const tasksRegion = (page: Page) => page.getByRole("region", { name: "Tarefas do projeto", exact: true });

test("a new project gets a dated task, and the list shows name, next task and deadline", async ({ page }) => {
  await page.goto("/admin/painel/projetos?dev");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Projetos");
  await expect(page.getByText("Nenhum projeto.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Novo projeto", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Novo projeto", exact: true });
  await editor.getByLabel("Nome do projeto", { exact: true }).fill("Sensor de café");
  await editor.getByLabel("Objetivo", { exact: true }).fill("Medir o café colhido em tempo real.");
  await editor.getByLabel("Prazo", { exact: true }).fill("2026-10-20");
  await editor.getByRole("combobox", { name: "Situação", exact: true }).selectOption("active");
  await editor.getByRole("button", { name: "Criar projeto", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sensor de café", exact: true })).toBeVisible();
  await expect(page.getByText("Medir o café colhido em tempo real.", { exact: true })).toBeVisible();

  await tasksRegion(page).getByRole("textbox", { name: "Nova tarefa do projeto", exact: true }).fill("Calibrar a célula de carga");
  // A data da tarefa nova é o mesmo menu Data das linhas: Escolher dia e o campo de data.
  await tasksRegion(page).getByRole("button", { name: "Data da nova tarefa", exact: true }).click();
  await page.getByRole("menuitem", { name: "Escolher dia", exact: true }).click();
  await page.getByLabel("Dia", { exact: true }).fill("2026-10-09");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(tasksRegion(page).getByRole("button", { name: /^Data da nova tarefa: / })).toBeVisible();
  await tasksRegion(page).getByRole("button", { name: "Adicionar", exact: true }).click();
  const item = tasksRegion(page).getByRole("listitem").filter({ hasText: "Calibrar a célula de carga" });
  await expect(item).toContainText("sex 9");
  const [record] = await projectRecords(page);
  const [task] = (await workspaceRecords(page)).tasks;
  expect(record.task_ids).toEqual([task.id]);
  expect(task).toMatchObject({ title: "Calibrar a célula de carga", due_date: "2026-10-09", status: "todo" });

  await page.getByRole("button", { name: "← Projetos", exact: true }).click();
  const row = page.getByRole("button", { name: /^Sensor de café/ });
  await expect(row).toContainText("Calibrar a célula de carga");
  await expect(row).toContainText("20 out");
  await expect(row).toBeFocused();

  await row.click();
  await item.getByRole("button", { name: "Concluir Calibrar a célula de carga", exact: true }).click();
  await expect.poll(async () => (await workspaceRecords(page)).tasks[0].status).toBe("done");
  await expect(tasksRegion(page)).toContainText("Nada a fazer.");
  await tasksRegion(page).getByRole("button", { name: "Feitas (1)", exact: true }).click();
  await expect(tasksRegion(page).getByRole("button", { name: "Reabrir Calibrar a célula de carga", exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "← Projetos", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Sensor de café/ })).toContainText("Sem próxima tarefa");
});

test("an overdue project says when it was due and completed projects fold away", async ({ page }) => {
  await seed(page, [
    { ...project, due_date: "2026-10-02" },
    { ...project, id: "done", title: "Protótipo antigo", status: "completed", due_date: null, task_ids: [], next_task_id: null },
  ]);
  await page.goto("/admin/painel/projetos?dev");
  await expect(page.getByRole("button", { name: /^Bancada de espectroscopia/ })).toContainText("venceu 2 out");
  await expect(page.getByRole("button", { name: /^Protótipo antigo/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Concluídos (1)", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Protótipo antigo/ })).toBeVisible();
});

test("linking, unlinking and deleting a project preserve the original notes, links and tasks", async ({ page }) => {
  await seed(page);
  await openProject(page);
  const links = page.getByRole("region", { name: "Links do projeto", exact: true });
  await links.getByRole("button", { name: "+ Link", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Adicionar links", exact: true });
  await picker.getByRole("searchbox", { name: "Buscar links para vincular", exact: true }).fill("sensor");
  await picker.getByRole("checkbox", { name: /Manual do sensor/ }).check();
  await picker.getByRole("button", { name: "Salvar vínculos", exact: true }).click();
  await expect(links).toContainText("Manual do sensor");
  await expect(links.getByRole("link", { name: "Abrir link Manual do sensor em nova aba", exact: true })).toHaveAttribute(
    "href",
    "https://example.com/sensor",
  );
  await page.getByRole("button", { name: "Desvincular link Manual do sensor", exact: true }).click();
  await expect(links).not.toContainText("Manual do sensor");
  await page.getByRole("button", { name: "Excluir projeto Bancada de espectroscopia", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Excluir este projeto?", exact: true })
    .getByRole("button", { name: "Excluir projeto", exact: true })
    .click();
  await expect.poll(() => projectRecords(page)).toEqual([]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Projetos");
  const original = await workspaceRecords(page);
  expect(original.tasks).toEqual(fixture.tasks);
  expect(original.notes).toEqual(fixture.notes);
  expect(original.links).toEqual(fixture.links);
});

test("+ Link saves a pasted address in Links and ties it to the project", async ({ page }) => {
  await seed(page);
  await openProject(page);
  const links = page.getByRole("region", { name: "Links do projeto", exact: true });
  await links.getByRole("button", { name: "+ Link", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Adicionar links", exact: true });
  const paste = picker.getByRole("textbox", { name: "Colar endereço de um link novo", exact: true });
  await expect(paste).toBeFocused();
  await paste.fill("example.org/datasheet");
  await paste.press("Enter");
  await expect(paste).toHaveValue("");
  await expect(picker.getByRole("checkbox", { name: /example\.org/ })).toBeChecked();
  await picker.getByRole("button", { name: "Salvar vínculos", exact: true }).click();
  await expect(picker).not.toBeVisible();
  await expect(links.getByRole("link", { name: "Abrir link example.org em nova aba", exact: true })).toHaveAttribute(
    "href",
    "https://example.org/datasheet",
  );
  const saved = (await workspaceRecords(page)).links.find((link: { url: string }) => link.url === "https://example.org/datasheet");
  expect(saved).toMatchObject({ title: "example.org" });
});

test("the next task skips removed and completed tasks, and a task opens right in the project", async ({ page }) => {
  await seed(page, [{ ...project, task_ids: ["task-gone", "task-calibrate", "task-measure"], next_task_id: "task-gone" }]);
  await page.goto("/admin/painel/projetos?dev");
  const row = page.getByRole("button", { name: /^Bancada de espectroscopia/ });
  await expect(row).toContainText("Medir a resposta do sensor");
  await row.click();
  const open = tasksRegion(page).getByRole("listitem");
  await expect(open).toHaveCount(1);
  await expect(open).toContainText("Medir a resposta do sensor");
  await expect(tasksRegion(page).getByRole("button", { name: "Feitas (1)", exact: true })).toHaveAttribute("aria-expanded", "false");

  await tasksRegion(page).getByRole("button", { name: "Medir a resposta do sensor", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Tarefa", exact: true });
  await expect(dialog.getByLabel("Título", { exact: true })).toHaveValue("Medir a resposta do sensor");
  await expect(dialog.getByRole("combobox", { name: "Projeto", exact: true })).toHaveValue(projectId);
  await expect(page).toHaveURL(/\/admin\/painel\/projetos/);
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  // Fechar deixa você no projeto.
  await expect(page.getByRole("heading", { level: 1, name: project.title, exact: true })).toBeVisible();

  await openProject(page);
  await tasksRegion(page).getByRole("button", { name: "Concluir Medir a resposta do sensor", exact: true }).click();
  await expect(tasksRegion(page)).toContainText("Nada a fazer.");
  await page.getByRole("button", { name: "← Projetos", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Bancada de espectroscopia/ })).toContainText("Sem próxima tarefa");
  expect((await projectRecords(page))[0].status).toBe("active");
});

test("a failed project link can retry without creating a duplicate task", async ({ page }) => {
  await seed(page);
  await openProject(page);
  await tasksRegion(page).getByRole("textbox", { name: "Nova tarefa do projeto", exact: true }).fill("Registrar o ruído de fundo");
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    let fail = true;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && fail) {
        fail = false;
        throw new DOMException("Sem espaço", "QuotaExceededError");
      }
      return original.call(this, name, value);
    };
  }, projectKey);
  await tasksRegion(page).getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(tasksRegion(page).getByRole("alert")).toContainText("A tarefa foi criada no quadro");
  const created = async () =>
    (await workspaceRecords(page)).tasks.filter((task: { title: string }) => task.title === "Registrar o ruído de fundo");
  expect(await created()).toHaveLength(1);
  await tasksRegion(page).getByRole("button", { name: "Vincular tarefa criada", exact: true }).click();
  await expect(tasksRegion(page).getByRole("listitem").filter({ hasText: "Registrar o ruído de fundo" })).toBeVisible();
  await expect(tasksRegion(page).getByRole("alert")).toHaveCount(0);
  expect(await created()).toHaveLength(1);
  expect((await projectRecords(page))[0].task_ids).toContain((await created())[0].id);
});

test("unlinking a task keeps it in Ideias", async ({ page }) => {
  await seed(page);
  await openProject(page);
  await tasksRegion(page).getByRole("button", { name: "Desvincular tarefa Medir a resposta do sensor", exact: true }).click();
  await expect(tasksRegion(page)).toContainText("Nada a fazer.");
  const [record] = await projectRecords(page);
  expect(record.task_ids).toEqual(["task-calibrate"]);
  expect(record.next_task_id).toBeNull();
  expect((await workspaceRecords(page)).tasks).toHaveLength(2);
});

test("unavailable project storage preserves data and does not block other workspace tools", async ({ page }) => {
  await seed(page);
  await page.addInitScript((key) => localStorage.setItem(key, "damaged-project-data"), projectKey);
  await page.goto("/admin/painel/projetos?dev");
  await expect(page.getByRole("alert")).toContainText("Os dados salvos foram preservados");
  await expect(page.getByRole("button", { name: "Novo projeto", exact: true })).toBeDisabled();
  await page.getByRole("navigation", { name: "Navegação do painel" }).getByRole("link", { name: "Ideias", exact: true }).click();
  await expect(page.getByRole("button", { name: "Medir a resposta do sensor", exact: true })).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), projectKey)).toBe("damaged-project-data");
});

for (const width of [320, 390]) {
  for (const dark of [false, true]) {
    test(`project list, details and linking dialog fit ${width}px in ${dark ? "dark" : "light"} theme`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript((value) => localStorage.setItem("portfolio_dark_mode_v1", String(value)), dark);
      await seed(page);
      await page.goto("/admin/painel/projetos?dev");
      await expect(page.getByRole("button", { name: /^Bancada de espectroscopia/ })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await openProject(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/projects-${width}-${dark ? "dark" : "light"}.png`, fullPage: true });
      await page
        .getByRole("region", { name: "Links do projeto", exact: true })
        .getByRole("button", { name: "+ Link", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "Adicionar links", exact: true });
      const box = await dialog.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      await dialog.getByRole("checkbox", { name: /Manual do sensor/ }).check();
      await dialog.getByRole("button", { name: "Salvar vínculos", exact: true }).click();
      await expect(dialog).not.toBeVisible();
      await expect(page.getByRole("region", { name: "Links do projeto", exact: true })).toContainText("Manual do sensor");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
}
