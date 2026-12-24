import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const projectKey = "sandbox:workspace-projects:v1";
const workspaceKey = "sandbox:personal-workspace:v1";
const date = "2026-10-08T12:00:00.000Z";
const project = {
  id: "tracking-test",
  title: "Bancada de validação",
  goal: "Validar o protótipo e documentar os resultados.",
  status: "active",
  due_date: "2026-12-10",
  task_ids: [],
  note_ids: [],
  link_ids: [],
  next_task_id: null,
  milestones: [{ id: "m1", title: "Protótipo montado", due_date: "2026-10-20", completed: false }],
  checklist_items: [
    { id: "c1", title: "Soldar os conectores", completed: true, due_date: null, priority: "high", milestone_id: "m1" },
    { id: "c2", title: "Testar a leitura do sensor", completed: false, due_date: "2026-10-15", priority: "medium", milestone_id: null },
  ],
  updates: [
    { id: "u1", body: "O sensor satura acima de 40 °C.", kind: "blocker", resolved: false, created_at: "2026-10-06T12:00:00.000Z" },
  ],
  created_at: date,
  updated_at: date,
};
const requests = new WeakMap<Page, string[]>();
test.use({ timezoneId: "America/Sao_Paulo" });

test.beforeEach(async ({ page }) => {
  const remote: string[] = [];
  requests.set(page, remote);
  page.on("request", (request) => {
    if (
      /\/rest\/v1\/admin_/.test(request.url()) ||
      (/\/(rest|auth|storage)\/v1\//.test(request.url()) && !["GET", "HEAD"].includes(request.method()))
    )
      remote.push(request.url());
  });
  await page.route("**/*", (route) =>
    ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.fulfill({ status: 204, body: "" }),
  );
  await page.addInitScript(
    ({ projectKey, workspaceKey, project, resume }) => {
      if (!localStorage.getItem(projectKey)) localStorage.setItem(projectKey, JSON.stringify([project]));
      if (!localStorage.getItem(workspaceKey))
        localStorage.setItem(workspaceKey, JSON.stringify({ tasks: [], notes: [], links: [], habits: [], habitLogs: [], drafts: [] }));
      if (!localStorage.getItem("portfolio_sandbox_data_v2")) localStorage.setItem("portfolio_sandbox_data_v2", JSON.stringify(resume));
    },
    { projectKey, workspaceKey, project, resume: initialResumeData },
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-10-08T15:00:00-03:00"));
});
test.afterEach(async ({ page }) => expect(requests.get(page)).toEqual([]));

const records = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "[]"), projectKey);
const tasks = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}").tasks || [], workspaceKey);
const registro = (page: Page) => page.getByRole("region", { name: "Registro", exact: true });

async function open(page: Page) {
  await page.goto(`/admin/painel/projetos?dev&item=${project.id}`);
  await expect(page.getByRole("heading", { level: 1, name: project.title, exact: true })).toBeVisible();
}

test("the old checklist shows read-only, folded; pending items become dated tasks and done ones go to Registro", async ({ page }) => {
  await open(page);
  const toggle = page.getByRole("button", { name: "Checklist antigo (3)", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  const legacy = page.getByRole("region", { name: "Checklist antigo (3)", exact: true });
  await expect(legacy).toContainText("Etapa: Protótipo montado");
  await expect(legacy).toContainText("Testar a leitura do sensor");
  await expect(legacy).toContainText("Os itens feitos vão para o Registro.");
  await expect(legacy.getByRole("checkbox")).toHaveCount(0);
  await legacy.getByRole("button", { name: "Mover para tarefas", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "2 itens viraram tarefas · 1 feito foi para o Registro" })).toBeVisible();

  await expect.poll(async () => (await records(page))[0].checklist_items).toEqual([]);
  const [saved] = await records(page);
  expect(saved.milestones).toEqual([]);
  // O item já feito não vira tarefa "feita hoje": vira uma linha do Registro.
  const created = await tasks(page);
  expect(created.map((task: { title: string; due_date: string | null; status: string }) => [task.title, task.due_date, task.status])).toEqual([
    ["Protótipo montado", "2026-10-20", "todo"],
    ["Testar a leitura do sensor", "2026-10-15", "todo"],
  ]);
  expect([...saved.task_ids].sort()).toEqual(created.map((task: { id: string }) => task.id).sort());
  expect(saved.updates.map((entry: { body: string; kind: string }) => [entry.kind, entry.body])).toEqual([
    ["blocker", "O sensor satura acima de 40 °C."],
    ["progress", "Do checklist antigo, já feito: Soldar os conectores."],
  ]);
  await expect(registro(page)).toContainText("Do checklist antigo, já feito: Soldar os conectores.");
  await expect(page.getByRole("button", { name: /^Checklist antigo/ })).toHaveCount(0);
  const list = page.getByRole("region", { name: "Tarefas do projeto", exact: true }).getByRole("listitem");
  await expect(list).toHaveText([/Testar a leitura do sensor/, /Protótipo montado/]);
});

test("if the checklist save fails after the tasks exist, a retry in another tab does not duplicate them", async ({ page }) => {
  await open(page);
  // A gravação do projeto (o último passo) falha uma vez; as tarefas já foram criadas.
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    let failed = false;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && !failed) {
        failed = true;
        throw new Error("Sem espaço para salvar");
      }
      return original.call(this, name, value);
    };
  }, projectKey);
  await page.getByRole("button", { name: "Checklist antigo (3)", exact: true }).click();
  await page.getByRole("button", { name: "Mover para tarefas", exact: true }).click();
  const alert = page.getByRole("alert").filter({ hasText: "As tarefas foram criadas, mas o checklist não foi atualizado" });
  await expect(alert).toBeVisible();
  // Não foi conflito: a mensagem não culpa outra aba.
  await expect(alert).not.toContainText("outra aba");
  await expect(alert).toContainText("as tarefas não serão duplicadas");
  expect(await tasks(page)).toHaveLength(2);
  // O progresso fica no localStorage: vale numa aba nova (sem o sessionStorage desta).
  expect(await page.evaluate((id) => localStorage.getItem(`pn-legacy-moved:${id}`), project.id)).toContain("taskId");

  const other = await page.context().newPage();
  await other.route("**/*", (route) =>
    ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.fulfill({ status: 204, body: "" }),
  );
  await other.emulateMedia({ reducedMotion: "reduce" });
  await other.clock.setFixedTime(new Date("2026-10-08T15:00:00-03:00"));
  await other.goto(`/admin/painel/projetos?dev&item=${project.id}`);
  await other.getByRole("button", { name: "Checklist antigo (3)", exact: true }).click();
  await other.getByRole("button", { name: "Mover para tarefas", exact: true }).click();
  await expect(other.getByRole("status").filter({ hasText: "2 itens viraram tarefas" })).toBeVisible();
  expect(await tasks(other)).toHaveLength(2);
  await expect.poll(async () => (await records(other))[0].task_ids.length).toBe(2);
  expect(await other.evaluate((id) => localStorage.getItem(`pn-legacy-moved:${id}`), project.id)).toBeNull();
  await other.close();
});

test("a task opens in its own dialog inside the project, and the Data menu dates it there", async ({ page }) => {
  await page.addInitScript((key) => {
    const saved = JSON.parse(localStorage.getItem(key)!);
    if (saved.length > 1) return;
    saved[0].checklist_items = [];
    saved[0].milestones = [];
    saved[0].task_ids = ["t1"];
    saved.push({ ...saved[0], id: "outro", title: "Outro projeto", task_ids: [] });
    localStorage.setItem(key, JSON.stringify(saved));
  }, projectKey);
  await page.addInitScript((key) => {
    const saved = JSON.parse(localStorage.getItem(key)!);
    if (saved.tasks.length) return;
    saved.tasks = [{ id: "t1", title: "Calibrar o termopar", notes: null, status: "todo", position: 0, due_date: "2026-10-05", created_at: "2026-10-01T12:00:00.000Z", updated_at: "2026-10-01T12:00:00.000Z" }];
    localStorage.setItem(key, JSON.stringify(saved));
  }, workspaceKey);
  await open(page);
  const region = page.getByRole("region", { name: "Tarefas do projeto", exact: true });
  // Atrasada: o botão Data diz "atrasada · seg 5"; o menu não oferece dias passados.
  await region.getByRole("button", { name: "Data de Calibrar o termopar: atrasada · seg 5", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Data de Calibrar o termopar", exact: true });
  await expect(menu.getByRole("menuitemradio")).toHaveText(["Hoje", "Amanhã", "sáb 10", "dom 11", "seg 12", "ter 13", "qua 14", "qui 15", "sex 16"]);
  await menu.getByRole("menuitemradio", { name: "Amanhã", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tarefa para sex 9" })).toBeVisible();
  await expect.poll(async () => (await tasks(page))[0].due_date).toBe("2026-10-09");

  // O título abre o diálogo aqui mesmo; mudar o projeto liga no novo e tira do antigo.
  await region.getByRole("button", { name: "Calibrar o termopar", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/painel\/projetos/);
  const dialog = page.getByRole("dialog", { name: "Tarefa", exact: true });
  await dialog.getByRole("combobox", { name: "Projeto", exact: true }).selectOption("outro");
  await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await records(page)).map((item: { id: string; task_ids: string[] }) => [item.id, item.task_ids])).toEqual([
    [project.id, []],
    ["outro", ["t1"]],
  ]);
  await expect(page.getByRole("heading", { level: 1, name: project.title, exact: true })).toBeVisible();

  // Concluir no projeto também tem Desfazer.
  await page.goto(`/admin/painel/projetos?dev&item=outro`);
  await page.getByRole("button", { name: "Concluir Calibrar o termopar", exact: true }).click();
  const done = page.getByRole("status").filter({ hasText: "Tarefa feita" });
  await done.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect.poll(async () => (await tasks(page))[0].status).toBe("todo");
});

test("a project without old checklist items shows no checklist at all", async ({ page }) => {
  await page.addInitScript((key) => {
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved[0].checklist_items = [];
    saved[0].milestones = [];
    localStorage.setItem(key, JSON.stringify(saved));
  }, projectKey);
  await open(page);
  await expect(page.getByRole("button", { name: /^Checklist antigo/ })).toHaveCount(0);
});

test("Registro adds, edits and resolves entries and survives a reload", async ({ page }) => {
  await open(page);
  const log = registro(page);
  await log.getByRole("textbox", { name: "O que aconteceu?", exact: true }).fill("Troquei o resistor de pull-up.");
  await log.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(log.getByRole("listitem").first()).toContainText("Troquei o resistor de pull-up.");
  await expect(log.getByRole("textbox", { name: "O que aconteceu?", exact: true })).toHaveValue("");

  await log.getByRole("button", { name: "Marcar como resolvido", exact: true }).click();
  await expect(log).toContainText("Impedimento resolvido");
  await expect(log.getByRole("button", { name: "Reabrir impedimento", exact: true })).toBeVisible();

  await log.getByRole("button", { name: "Editar registro: Troquei o resistor de pull-up.", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Editar registro", exact: true });
  await dialog.getByRole("textbox", { name: "O que aconteceu?", exact: true }).fill("Troquei o resistor de pull-up por um de 4,7 kΩ.");
  await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await expect(registro(page)).toContainText("Troquei o resistor de pull-up por um de 4,7 kΩ.");
  await expect(registro(page).getByRole("button", { name: "Reabrir impedimento", exact: true })).toBeVisible();
  const [saved] = await records(page);
  expect(saved.updates.map((entry: { body: string }) => entry.body)).toEqual([
    "O sensor satura acima de 40 °C.",
    "Troquei o resistor de pull-up por um de 4,7 kΩ.",
  ]);
});

test("a failed save keeps the text and the retry does not duplicate", async ({ page }) => {
  await open(page);
  const log = registro(page);
  const field = log.getByRole("textbox", { name: "O que aconteceu?", exact: true });
  await field.fill("Não perder este registro");
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    let fail = true;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && fail) {
        fail = false;
        throw new DOMException("Quota", "QuotaExceededError");
      }
      return original.call(this, name, value);
    };
  }, projectKey);
  await log.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(log.getByRole("alert")).toContainText("dados anteriores foram preservados");
  await expect(field).toHaveValue("Não perder este registro");
  expect((await records(page))[0].updates).toHaveLength(1);
  await log.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(field).toHaveValue("");
  expect((await records(page))[0].updates).toHaveLength(2);
});

test("a conflict keeps the draft and merges the entry written in another session", async ({ page }) => {
  await open(page);
  const log = registro(page);
  const field = log.getByRole("textbox", { name: "O que aconteceu?", exact: true });
  await field.fill("Registro desta sessão");
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved[0].updated_at = new Date(Date.now() + 1000).toISOString();
    saved[0].updates = [
      ...saved[0].updates,
      { id: "other", body: "Registro de outra sessão", kind: "progress", resolved: false, created_at: "2026-10-07T12:00:00.000Z" },
    ];
    localStorage.setItem(key, JSON.stringify(saved));
  }, projectKey);
  await log.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(log.getByRole("alert")).toContainText("alterado");
  await log.getByRole("button", { name: "Recarregar dados", exact: true }).click();
  await expect(field).toHaveValue("Registro desta sessão");
  await expect(log).toContainText("Registro de outra sessão");
  await log.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(field).toHaveValue("");
  expect((await records(page))[0].updates.map((entry: { body: string }) => entry.body)).toEqual([
    "O sensor satura acima de 40 °C.",
    "Registro de outra sessão",
    "Registro desta sessão",
  ]);
});

test("an entry deleted in another session is not silently recreated by an edit", async ({ page }) => {
  await open(page);
  await registro(page).getByRole("button", { name: "Editar registro: O sensor satura acima de 40 °C.", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Editar registro", exact: true });
  await dialog.getByRole("textbox", { name: "O que aconteceu?", exact: true }).fill("Texto novo");
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved[0].updated_at = new Date(Date.now() + 1000).toISOString();
    saved[0].updates = [];
    localStorage.setItem(key, JSON.stringify(saved));
  }, projectKey);
  await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("alterado");
  await dialog.getByRole("button", { name: "Recarregar dados", exact: true }).click();
  await expect(dialog.getByRole("textbox", { name: "O que aconteceu?", exact: true })).toHaveValue("Texto novo");
  await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("excluído em outra sessão");
  expect((await records(page))[0].updates).toEqual([]);
});

for (const width of [320, 1440]) {
  for (const dark of [false, true]) {
    test(`project detail and its dialogs fit ${width}px, ${dark ? "dark" : "light"} theme`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => localStorage.setItem("portfolio_dark_mode_v1", String(value)), dark);
      await open(page);
      await page.getByRole("button", { name: "Checklist antigo (3)", exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      for (const [button, dialogName] of [
        ["Editar", "Editar projeto"],
        ["Editar registro: O sensor satura acima de 40 °C.", "Editar registro"],
        ["Excluir projeto Bancada de validação", "Excluir este projeto?"],
      ]) {
        await page.getByRole("button", { name: button, exact: true }).click();
        const dialog = page.getByRole("dialog", { name: dialogName, exact: true });
        const box = await dialog.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);
        await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
        await expect(dialog).toHaveCount(0);
      }
      await page.screenshot({ path: `test-results/tracking-${width}-${dark ? "dark" : "light"}.png`, fullPage: true });
    });
  }
}
