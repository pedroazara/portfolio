import { expect, test, type Page } from "@playwright/test";

const projectKey = "sandbox:workspace-projects:v1";
const workspaceKey = "sandbox:personal-workspace:v1";
const at = "2026-10-08T12:00:00.000Z";
const task = { id: "t1", title: "Medir a glicose", notes: null, status: "doing", position: 0, due_date: "2026-10-08", created_at: at, updated_at: at };
const update = (id: string, kind: string, body: string, day: string) => ({ id, kind, body, resolved: false, created_at: `2026-10-${day}T12:00:00.000Z` });
const project = {
  id: "lumen", title: "LumeN", goal: "Medir o índice de refração.", status: "active", due_date: null,
  task_ids: ["t1"], note_ids: [], link_ids: [], next_task_id: null, milestones: [], checklist_items: [],
  updates: [update("u3", "progress", "Três medidas deram 1,333.", "07"), update("u2", "decision", "Suporte preso na mesa.", "06"), update("u1", "decision", "Laser verde.", "05")],
  created_at: at, updated_at: at,
};
test.use({ timezoneId: "America/Sao_Paulo" });

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) =>
    ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname) ? route.continue() : route.fulfill({ status: 204, body: "" }),
  );
  await page.addInitScript(
    ([pk, wk, p, t]) => {
      if (!localStorage.getItem(pk)) localStorage.setItem(pk, p);
      if (!localStorage.getItem(wk)) localStorage.setItem(wk, t);
    },
    [projectKey, workspaceKey, JSON.stringify([project]), JSON.stringify({ tasks: [task], notes: [], links: [], habits: [], habitLogs: [], drafts: [] })],
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-10-08T10:00:00-03:00"));
});

const open = async (page: Page) => {
  await page.goto("/admin/painel/projetos?dev&item=lumen");
  await expect(page.getByRole("heading", { level: 1, name: "LumeN", exact: true })).toBeVisible();
};
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const drafts = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}").drafts || [], workspaceKey);

test("o post nasce do caderno, vira rascunho e volta de onde parou", async ({ page }) => {
  await open(page);
  await button(page, "Escrever post").click();
  await expect(page.getByRole("heading", { level: 1, name: "Post: LumeN" })).toBeFocused();
  await button(page, "Puxar as 2 decisões").click();
  await button(page, "Puxar: Três medidas deram 1,333.").click();
  await expect(page.getByText("no post", { exact: true })).toHaveCount(3);
  await page.getByLabel("Parágrafo em Resultados").fill("Deu 1,333, igual à tabela.");
  await button(page, "Tirar").first().click();
  await expect(page.getByLabel("Parágrafo em Objetivo")).toHaveCount(0);
  await button(page, "Desfazer").click();
  await expect(page.getByLabel("Parágrafo em Objetivo")).toHaveValue(project.goal);
  await button(page, "Guardar em Rascunhos").click();
  await expect(page.getByText("Guardado em Rascunhos", { exact: true })).toBeVisible();
  const first = await drafts(page);
  expect(first).toHaveLength(1);
  expect(first[0]).toMatchObject({
    title: "LumeN",
    content: "## Objetivo\n\nMedir o índice de refração.\n\n## O que foi feito\n\nLaser verde.\n\nSuporte preso na mesa.\n\n## Resultados\n\nDeu 1,333, igual à tabela.",
  });
  // O caderno não muda, e o Voltar do navegador fecha só o post.
  await page.goBack();
  await expect(button(page, "Continuar post")).toBeFocused();
  await page.reload();
  await button(page, "Continuar post").click();
  await expect(page.getByLabel("Parágrafo em Resultados")).toHaveValue("Deu 1,333, igual à tabela.");
  await page.getByLabel("Parágrafo em Resultados").fill("Deu 1,333.");
  await button(page, "Guardar em Rascunhos").click();
  await expect(page.getByText("Guardado em Rascunhos", { exact: true })).toBeVisible();
  const again = await drafts(page);
  expect(again).toHaveLength(1);
  expect(again[0].content).toContain("Deu 1,333.");
});

test("guardar não apaga o que foi escrito depois em Rascunhos", async ({ page }) => {
  await open(page);
  await button(page, "Escrever post").click();
  await button(page, "Guardar em Rascunhos").click();
  await button(page, "Abrir em Rascunhos").click();
  const editor = page.locator("textarea").filter({ visible: true });
  await expect(editor).toHaveValue(/## Objetivo/);
  await editor.fill("Reescrevi tudo aqui.");
  await expect.poll(async () => (await drafts(page))[0].content).toBe("Reescrevi tudo aqui.");
  await page.goBack();
  await expect(page.getByText("Você continuou este texto em Rascunhos")).toBeVisible();
  await button(page, "Puxar as 2 decisões").click();
  await button(page, "Guardar em Rascunhos").click();
  await expect(page.getByRole("alert")).toContainText("não gravei por cima");
  expect((await drafts(page)).map((draft: { content: string }) => draft.content)).toEqual(["Reescrevi tudo aqui."]);
  await button(page, "Guardar como outro rascunho").click();
  await expect.poll(async () => (await drafts(page)).length).toBe(2);
});

test("se o rascunho foi apagado, o post volta a poder ser guardado", async ({ page }) => {
  await open(page);
  await button(page, "Escrever post").click();
  await button(page, "Guardar em Rascunhos").click();
  await expect(page.getByText("Guardado em Rascunhos", { exact: true })).toBeVisible();
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), drafts: [] })), workspaceKey);
  await page.reload();
  await expect(page.getByText("Ainda não guardado em Rascunhos")).toBeVisible();
  await expect(page.getByLabel("Parágrafo em Objetivo")).toHaveValue(project.goal);
  await button(page, "Guardar em Rascunhos").click();
  await expect.poll(async () => (await drafts(page)).length).toBe(1);
});

test("o rascunho já aberto acompanha o que o post guarda de novo", async ({ page }) => {
  await open(page);
  await button(page, "Escrever post").click();
  await button(page, "Guardar em Rascunhos").click();
  await button(page, "Abrir em Rascunhos").click();
  await page.goBack();
  await button(page, "Puxar as 2 decisões").click();
  await button(page, "Guardar em Rascunhos").click();
  await expect(page.getByText("Guardado em Rascunhos", { exact: true })).toBeVisible();
  await button(page, "Abrir em Rascunhos").click();
  await expect(page.getByRole("heading", { level: 1, name: "Rascunhos" })).toBeVisible();
  await expect(page.locator("textarea").filter({ visible: true })).toHaveValue(/Laser verde/);
});

test("reservar horário: a tarefa e o compromisso são uma linha só no Hoje", async ({ page }) => {
  await open(page);
  await button(page, "Reservar horário").click();
  const slots = page.getByRole("group", { name: "Reservar horário" });
  await expect(slots.getByRole("button")).toHaveText(["hoje 10:30", "hoje 19:30", /^sex 9 10:00depois da data$/]);
  await slots.getByRole("button", { name: "hoje 10:30" }).click();
  await expect(page.getByText("Reservado hoje, das 10:30 às 11:30. Para mudar, abra no Google.")).toBeVisible();
  const now = page.getByRole("region", { name: "Agora", exact: true });
  await expect(now.getByText("reservado hoje 10:30")).toBeVisible();
  await expect(now.getByRole("link", { name: "Abrir no Google" })).toHaveAttribute("href", /calendar\.google\.com/);
  await expect(button(page, "Reservar horário")).toHaveCount(0);

  await page.getByRole("link", { name: "Hoje", exact: true }).filter({ visible: true }).click();
  const row = page.getByRole("region", { name: "Lista de hoje" }).getByRole("listitem").filter({ hasText: "Medir a glicose" });
  await expect(row).toHaveCount(1);
  await expect(row.getByRole("link", { name: "Abrir no Google: 10:30" })).toBeVisible();
  await row.getByRole("button", { name: "Concluir Medir a glicose" }).click();
  await expect(page.getByText("Tarefa feita. O horário de hoje, 10:30, continua na agenda.")).toBeVisible();
  await expect(row).toHaveCount(1);
  await expect(row.getByRole("button", { name: "Desmarcar Medir a glicose" })).toBeVisible();
});

test("tarefa atrasada com horário hoje fica na hora dela, com o aviso", async ({ page }) => {
  await page.addInitScript(
    ([key, late]) => localStorage.setItem(key, late),
    [workspaceKey, JSON.stringify({ tasks: [{ ...task, due_date: "2026-10-05" }], notes: [], links: [], habits: [], habitLogs: [], drafts: [] })],
  );
  await open(page);
  await button(page, "Reservar horário").click();
  await button(page, "hoje 10:30").click();
  await page.getByRole("link", { name: "Hoje", exact: true }).filter({ visible: true }).click();
  const row = page.getByRole("region", { name: "Lista de hoje" }).getByRole("listitem").filter({ hasText: "Medir a glicose" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("atrasada · seg 5");
  await expect(row.getByRole("link", { name: "Abrir no Google: 10:30" })).toBeVisible();
});

test("sem a agenda conectada, explica e oferece os dois caminhos", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sandbox:google-agenda", "desconectado"));
  await open(page);
  await button(page, "Reservar horário").click();
  await expect(page.getByText("Para sugerir horários, o painel precisa ler a sua agenda.")).toBeVisible();
  await expect(button(page, "Conectar o Google Agenda")).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir no Google" })).toHaveAttribute("href", /calendar\/render/);
});
