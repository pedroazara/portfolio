import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

/*
 * Hoje (/admin/painel) na prévia local (?dev). Na prévia, o Google é falso
 * e fica em memória (eventos relativos ao dia da primeira consulta), e o
 * plano da Sapê começa vazio, também em memória: carrega-se pelo botão do
 * Plano e volta-se ao Hoje pelo app, nunca com goto/reload.
 */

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
    if (/\/rest\/v1\/(admin_|study_)/.test(request.url())) privateReads.push(request.url());
    if (/\/api\/google-agenda/.test(request.url())) privateReads.push(request.url());
  });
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
  // Sábado, 26 de dezembro: a Sessão 1 (qua 23) e a 2 (qui 24) já passaram, a 3 e a Leitura 1 são de hoje.
  await page.clock.setFixedTime(new Date("2026-12-26T10:00:00-03:00"));
});

test.afterEach(async ({ page }) => {
  expect(cloudWrites.get(page), "Preview must never write to a remote service").toEqual([]);
  expect(privateCloudReads.get(page), "Preview must never read private data from the cloud").toEqual([]);
});

interface StoredTask {
  id: string;
  title: string;
  status: "todo" | "doing" | "done";
  due_date?: string | null;
}

const task = (id: string, title: string, status: StoredTask["status"], due_date: string | null): StoredTask & Record<string, unknown> => ({
  id, title, status, due_date, notes: null, position: 0,
  created_at: "2026-12-20T12:00:00.000Z", updated_at: "2026-12-20T12:00:00.000Z",
});

async function seedTasks(page: Page, tasks: StoredTask[]) {
  await page.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    [workspaceKey, JSON.stringify({ tasks, habits: [], habitLogs: [], notes: [], links: [], drafts: [] })] as const,
  );
}

const storedTasks = (page: Page) =>
  page.evaluate(key => (JSON.parse(localStorage.getItem(key) || '{"tasks":[]}').tasks as StoredTask[]), workspaceKey);

const dayList = (page: Page, name = "Lista de hoje") => page.getByRole("region", { name, exact: true });

/** Abre o Plano, carrega o plano da Sapê e volta ao Hoje pelo link do app. */
async function openTodayWithPlan(page: Page) {
  await page.goto("/admin/painel/estudos?dev");
  await page.getByRole("button", { name: "Carregar o plano da Sapê", exact: true }).click();
  await expect(page.getByText("0/30 sessões · 0/11 leituras", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "← Hoje", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/painel$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sábado, 26 de dezembro" })).toBeVisible();
}

test("the study queue shows the next session and reading, not one line per late item", async ({ page }) => {
  await openTodayWithPlan(page);
  const list = dayList(page);
  await expect(list.getByRole("button", { name: "Concluir Sessão 1 · Energia e momento do fotoelétron", exact: true })).toBeVisible();
  // Uma linha só: o atraso da primeira e, ao lado, o link para as outras.
  await expect(list.getByText(/^atrasada · qua 23 · \+1 atrasada$/)).toBeVisible();
  await expect(list.getByRole("link", { name: "+1 atrasada", exact: true })).toHaveAttribute("href", /\/admin\/painel\/estudos$/);
  await expect(list.getByRole("button", { name: /^Concluir Leitura 1 · / })).toBeVisible();
  await expect(list.getByRole("button", { name: /^Concluir Sessão 2 · / })).toHaveCount(0);
  await expect(list.getByRole("button", { name: /^Concluir Sessão 3 · / })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sapê: 0 de 30 sessões · 2 atrasadas", exact: true })).toBeVisible();
});

test("marking a late session keeps the planned day, and Fiz hoje / Desfazer change it", async ({ page }) => {
  await openTodayWithPlan(page);
  const list = dayList(page);
  await list.getByRole("button", { name: "Concluir Sessão 1 · Energia e momento do fotoelétron", exact: true }).click();

  const notice = page.getByRole("status").filter({ hasText: "Sessão 1 feita em qua 23" });
  await expect(notice).toBeVisible();
  // A fila anda: a próxima atrasada é a Sessão 2, e o feito de qua 23 não fica na lista de hoje.
  await expect(list.getByRole("button", { name: /^Concluir Sessão 2 · / })).toBeVisible();
  await expect(list.getByText("atrasada · qui 24", { exact: true })).toBeVisible();
  await expect(list.getByRole("link", { name: /atrasada/ })).toHaveCount(0);
  await expect(list.getByRole("button", { name: /^Desmarcar Sessão 1 · / })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sapê: 1 de 30 sessões · 1 atrasada", exact: true })).toBeVisible();

  await notice.getByRole("button", { name: "Fiz hoje", exact: true }).click();
  const today = page.getByRole("status").filter({ hasText: /^Sessão 1 feita/ });
  await expect(today).not.toContainText("em qua 23");
  await expect(list.getByRole("button", { name: /^Desmarcar Sessão 1 · / })).toBeVisible();

  await today.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect(list.getByRole("button", { name: "Concluir Sessão 1 · Energia e momento do fotoelétron", exact: true })).toBeVisible();
  await expect(list.getByRole("button", { name: /^Desmarcar Sessão 1 · / })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sapê: 0 de 30 sessões · 2 atrasadas", exact: true })).toBeVisible();
});

test("a late task moves with Data, a day picked in the grid takes a new task, and Sem data gets a day", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seedTasks(page, [
    task("t-late", "Pagar inscrição", "todo", "2026-12-21"),
    task("t-doing", "Slides da banca", "doing", null),
    task("t-undated", "Comprar BME280", "todo", null),
  ]);
  await page.goto("/admin/painel?dev");
  await expect(page.getByRole("heading", { level: 1, name: "Sábado, 26 de dezembro" })).toBeVisible();
  const list = dayList(page);
  await expect(list.getByText("atrasada · seg 21", { exact: true })).toBeVisible();
  await expect(list.getByText("fazendo", { exact: true })).toBeVisible();
  // Tocar na tarefa abre o diálogo ali mesmo: ele não sai do Hoje.
  await list.getByRole("button", { name: "Pagar inscrição", exact: true }).click();
  const taskDialog = page.getByRole("dialog", { name: "Tarefa", exact: true });
  await expect(taskDialog.getByRole("textbox", { name: "Título", exact: true })).toHaveValue("Pagar inscrição");
  await taskDialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(taskDialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/painel\?dev$/);

  // Data numa vencida: Amanhã.
  await list.getByRole("button", { name: "Data de Pagar inscrição", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Data de Pagar inscrição", exact: true });
  // Sem repetir hoje e amanhã nem oferecer dias passados: no sábado, a semana
  // da grade só tem o domingo (que é amanhã), então vêm os 7 dias seguintes.
  await expect(menu.getByRole("menuitemradio")).toHaveText([
    "Hoje", "Amanhã", "seg 28", "ter 29", "qua 30", "qui 31", "sex 1", "sáb 2", "dom 3",
  ]);
  await expect(menu.getByRole("menuitem", { name: "Tirar data", exact: true })).toBeVisible();
  await menu.getByRole("menuitemradio", { name: "Amanhã", exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Tarefa para dom 27" })).toBeVisible();
  await expect(list.getByText("Pagar inscrição", { exact: true })).toHaveCount(0);
  await expect.poll(async () => (await storedTasks(page)).find(item => item.id === "t-late")?.due_date).toBe("2026-12-27");

  // Clicar num dia da grade troca a lista.
  await page.getByRole("button", { name: /^Domingo, 27 de dezembro/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Domingo, 27 de dezembro" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Domingo, 27 de dezembro/ })).toHaveAttribute("aria-pressed", "true");
  const sunday = dayList(page, "Lista de Domingo, 27 de dezembro");
  await expect(sunday.getByRole("button", { name: "Pagar inscrição", exact: true })).toBeVisible();
  await expect(sunday.getByText("fazendo", { exact: true })).toHaveCount(0);

  // + Tarefa para o dia escolhido.
  const field = page.getByRole("textbox", { name: "Tarefa para dom 27", exact: true });
  await expect(field).toHaveAttribute("placeholder", "+ Tarefa para dom 27");
  await field.fill("Ligar para a gráfica");
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await expect(page.getByRole("status").filter({ hasText: "Tarefa para dom 27" })).toBeVisible();
  await expect(sunday.getByRole("button", { name: "Ligar para a gráfica", exact: true })).toBeVisible();
  await expect.poll(async () => (await storedTasks(page)).find(item => item.title === "Ligar para a gráfica")?.due_date).toBe("2026-12-27");

  // Sem data: curto (até 5), já vem aberto, com o botão Data (domingo é "Amanhã", não aparece duas vezes).
  const undated = page.getByRole("button", { name: "Sem data (1)", exact: true });
  await expect(undated).toHaveAttribute("aria-expanded", "true");
  // Fica acima do mapa de semanas: o que se faz antes do que se contempla.
  const undatedTop = (await undated.boundingBox())!.y;
  const mapTop = (await page.getByRole("region", { name: "Feito e por vir", exact: true }).boundingBox())!.y;
  expect(undatedTop).toBeLessThan(mapTop);
  await undated.click();
  await expect(undated).toHaveAttribute("aria-expanded", "false");
  await undated.click();
  await page.getByRole("button", { name: "Data de Comprar BME280", exact: true }).click();
  await expect(page.getByRole("menuitemradio", { name: "sex 25", exact: true })).toHaveCount(0);
  await expect(page.getByRole("menuitemradio", { name: "dom 27", exact: true })).toHaveCount(0);
  await page.getByRole("menuitemradio", { name: "Amanhã", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tarefa para dom 27" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sem data/ })).toHaveCount(0);
  await expect.poll(async () => (await storedTasks(page)).find(item => item.id === "t-undated")?.due_date).toBe("2026-12-27");

  // Hoje volta, e o ○ conclui a tarefa em andamento com Desfazer.
  await page.getByRole("button", { name: "Hoje", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sábado, 26 de dezembro" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hoje", exact: true })).toHaveCount(0);
  // Fechado, o trilho de domingo mostra o que tem: quatro compromissos de prévia e as três
  // tarefas. O nome do dia começa pela data e segue com o que está escrito nele (5 linhas e "+2").
  const sundayRail = page.getByRole("button", { name: /^Domingo, 27 de dezembro\. / });
  await expect(sundayRail).toHaveAttribute("aria-pressed", "false");
  await expect(sundayRail).toContainText("Pagar inscrição");
  await expect(sundayRail).toContainText("+2 itens");
  await list.getByRole("button", { name: "Concluir Slides da banca", exact: true }).click();
  const done = page.getByRole("status").filter({ hasText: "Tarefa feita" });
  await expect(done).toBeVisible();
  await expect(list.getByRole("button", { name: "Desmarcar Slides da banca", exact: true })).toBeVisible();
  await expect.poll(async () => (await storedTasks(page)).find(item => item.id === "t-doing")?.status).toBe("done");
  await done.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect.poll(async () => (await storedTasks(page)).find(item => item.id === "t-doing")?.status).toBe("doing");
  await expect(list.getByText("fazendo", { exact: true })).toBeVisible();
});

test("only the 3 oldest overdue tasks show, and Passar todas para hoje moves them all with Desfazer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const late = [
    task("v1", "Vencida de seg", "todo", "2026-12-21"),
    task("v2", "Vencida de sex", "todo", "2026-12-18"),
    task("v3", "Vencida de qui", "todo", "2026-12-24"),
    task("v4", "Vencida de ter", "todo", "2026-12-15"),
    task("v5", "Vencida de qua", "todo", "2026-12-23"),
  ];
  await seedTasks(page, [...late, task("h1", "Coisa de hoje", "todo", "2026-12-26")]);
  await page.goto("/admin/painel?dev");
  const list = dayList(page);
  await expect(list.getByRole("button", { name: /^Concluir / })).toHaveCount(4);
  await expect(list.getByRole("button", { name: "Concluir Vencida de ter", exact: true })).toBeVisible();
  await expect(list.getByRole("button", { name: "Concluir Vencida de qui", exact: true })).toHaveCount(0);
  await expect(list.getByRole("button", { name: "Concluir Coisa de hoje", exact: true })).toBeVisible();
  await expect(list.getByText(/^\+2 vencidas/)).toBeVisible();

  await list.getByRole("button", { name: "Passar todas para hoje", exact: true }).click();
  const notice = page.getByRole("status").filter({ hasText: "5 tarefas passaram para hoje" });
  await expect(notice).toBeVisible();
  await expect.poll(async () => (await storedTasks(page)).filter(item => item.due_date === "2026-12-26").length).toBe(6);
  await expect(list.getByText(/vencidas/)).toHaveCount(0);
  await expect(list.getByText(/^atrasada · /)).toHaveCount(0);

  await notice.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect
    .poll(async () => Object.fromEntries((await storedTasks(page)).map(item => [item.id, item.due_date])))
    .toEqual({ v1: "2026-12-21", v2: "2026-12-18", v3: "2026-12-24", v4: "2026-12-15", v5: "2026-12-23", h1: "2026-12-26" });
  await expect(list.getByText(/^\+2 vencidas/)).toBeVisible();
});

test("the day arrows, the Google events of the day and the Month view move together", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin/painel?dev");
  const list = dayList(page);
  await expect(list.getByText("Reunião do grupo de pesquisa", { exact: true })).toBeVisible();
  // A hora do compromisso, na coluna da esquerda da linha do tempo: começo e, embaixo, o fim.
  await expect(
    list.getByRole("listitem").filter({ hasText: "Reunião do grupo de pesquisa" }).locator(".pn-row-hora"),
  ).toHaveText(["09:00", "10:00"]);
  await expect(page.getByRole("heading", { level: 2, name: "21–27 dez" })).toBeVisible();
  // 25/12 tem a aula da prévia: não é "livre".
  await expect(page.getByRole("button", { name: /^Sexta, 25 de dezembro\./ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sexta, 25 de dezembro\./ })).not.toContainText("livre");

  await page.getByRole("button", { name: "Próximo dia", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Domingo, 27 de dezembro" })).toBeVisible();
  await page.getByRole("button", { name: "Próximo dia", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Segunda, 28 de dezembro" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "28 dez – 3 jan" })).toBeVisible();
  await page.getByRole("button", { name: "Dia anterior", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: "21–27 dez" })).toBeVisible();

  await page.getByRole("button", { name: "Mês", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mês", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 2, name: "dezembro de 2026" })).toBeVisible();
  await expect(page.locator(".pn-cal-day")).toHaveCount(35);
  await page.getByRole("button", { name: "Próximo mês", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: "janeiro de 2027" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Sexta, 1 de janeiro de 2027" })).toBeVisible();
  await page.getByRole("button", { name: /^Quinta, 31 de dezembro/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Quinta, 31 de dezembro" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "dezembro de 2026" })).toBeVisible();
  await expect(dayList(page, "Lista de Quinta, 31 de dezembro").getByText("Viagem para o congresso", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Semana", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: "28 dez – 3 jan" })).toBeVisible();
  await page.getByRole("button", { name: "Semana anterior", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sábado, 26 de dezembro" })).toBeVisible();
});

test("Criar no Google always makes a Google event, all day when there is no time", async ({ page }) => {
  await page.goto("/admin/painel?dev");
  await page.getByRole("button", { name: "Próxima semana", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Segunda, 28 de dezembro" })).toBeVisible();
  await page.getByRole("button", { name: "Criar no Google", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Novo compromisso", exact: true });
  await expect(dialog.getByRole("button", { name: "Dia do compromisso: seg 28", exact: true })).toBeVisible();
  await expect(dialog.locator('input[type="date"]')).toHaveCount(0);
  await expect(dialog.getByText("Sem hora, fica o dia inteiro.", { exact: true })).toBeVisible();
  await dialog.getByLabel("O quê", { exact: true }).fill("Feriado da banca");
  await dialog.getByRole("button", { name: "Salvar no Google", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const monday = dayList(page, "Lista de Segunda, 28 de dezembro");
  await expect(monday.getByText("Feriado da banca", { exact: true })).toBeVisible();
  // Sem hora, a coluna de hora diz "dia".
  await expect(monday.getByRole("listitem").filter({ hasText: "Feriado da banca" }).getByText("dia", { exact: true })).toBeVisible();
  // Nada foi para as tarefas: tarefa é pelo "+ Tarefa".
  expect((await storedTasks(page)).some(item => item.title === "Feriado da banca")).toBe(false);

  await page.getByRole("button", { name: "Criar no Google", exact: true }).click();
  await dialog.getByLabel("O quê", { exact: true }).fill("Banca do TCC");
  await dialog.getByLabel("Início", { exact: true }).fill("14:00");
  await dialog.getByLabel("Fim", { exact: true }).fill("13:00");
  await dialog.getByRole("button", { name: "Salvar no Google", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("O fim precisa ser depois do início.");
  await dialog.getByLabel("Fim", { exact: true }).fill("16:00");
  await dialog.getByRole("button", { name: "Salvar no Google", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(monday.getByText("Banca do TCC", { exact: true })).toBeVisible();
});

test("without the Google connection the calendar offers to connect", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sandbox:google-agenda", "desconectado"));
  await page.goto("/admin/painel?dev");
  await expect(page.getByText(/^Google Agenda desconectado/)).toBeVisible();
  await expect(dayList(page).getByText("Reunião do grupo de pesquisa", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Conectar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("desativada no modo de teste");
});

for (const [width, dark] of [[390, false], [320, true]] as const) {
  test(`phone at ${width}px${dark ? " in dark theme" : ""}: list, Data menu and both grids fit`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(value => localStorage.setItem("portfolio_dark_mode_v1", String(value)), dark);
    await seedTasks(page, [
      task("t-late", "Pagar a inscrição do congresso de física", "todo", "2026-12-21"),
      task("t-undated", "Comprar BME280", "todo", null),
    ]);
    await openTodayWithPlan(page);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(await fits()).toBe(true);
    await page.screenshot({ path: `test-results/hoje-${width}${dark ? "-dark" : ""}.png`, fullPage: true });

    // A barra de agora também no celular, dentro do cartão do dia e sem passar da tela.
    const nowBar = await page.locator(".pn-tr-col[data-open] .pn-agora-linha").boundingBox();
    const dayCard = await page.locator(".pn-tr-col[data-open]").boundingBox();
    expect(nowBar!.x).toBeGreaterThan(dayCard!.x);
    expect(nowBar!.x + nowBar!.width).toBeLessThanOrEqual(Math.min(width, dayCard!.x + dayCard!.width));
    const check = dayList(page).getByRole("button", { name: /^Concluir Sessão 1 · / });
    const box = await check.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(40);
    expect(box!.height).toBeGreaterThanOrEqual(40);

    await dayList(page).getByRole("button", { name: "Data de Pagar a inscrição do congresso de física", exact: true }).click();
    const menu = page.getByRole("menu");
    const menuBox = await menu.boundingBox();
    expect(menuBox!.x).toBeGreaterThanOrEqual(0);
    expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    await page.getByRole("button", { name: "Mês", exact: true }).click();
    expect(await fits()).toBe(true);
    // No mês estreito só um ponto aparece; o leitor de tela ouve "N itens".
    await expect(page.getByRole("button", { name: /^Quinta, 31 de dezembro\. \d+ ite(m|ns)$/ })).toBeVisible();
    await page.getByRole("button", { name: /^Quinta, 31 de dezembro/ }).click();
    // No mês estreito o dia escolhido (a mesma lista do dia dos trilhos) vem logo abaixo
    // da grade, sem rolar e antes de Estudo/Hábitos; o título acompanha.
    const picked = dayList(page, "Lista de Quinta, 31 de dezembro");
    await expect(picked).toBeInViewport();
    const gridBottom = await page.locator(".pn-cal-grid").evaluate(node => node.getBoundingClientRect().bottom);
    const pickedTop = await picked.evaluate(node => node.getBoundingClientRect().top);
    const sideTop = await page.locator(".pn-side").evaluate(node => node.getBoundingClientRect().top);
    expect(pickedTop).toBeGreaterThan(gridBottom);
    expect(pickedTop).toBeLessThan(sideTop);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quinta, 31 de dezembro");
    // Semana | Mês na mesma linha das setas do mês.
    const segTop = await page.getByRole("group", { name: "Ver por", exact: true }).evaluate(node => node.getBoundingClientRect().top);
    const rangeTop = await page.getByRole("heading", { level: 2, name: "dezembro de 2026" }).evaluate(node => node.getBoundingClientRect().top);
    expect(Math.abs(segTop - rangeTop)).toBeLessThan(16);
    // Sem data com um item só já vem aberto.
    await expect(page.getByRole("button", { name: "Sem data (1)", exact: true })).toHaveAttribute("aria-expanded", "true");
    expect(await fits()).toBe(true);
    // A última linha da página: o menu Data não pode ficar atrás da barra inferior.
    const undatedData = page.getByRole("button", { name: "Data de Comprar BME280", exact: true });
    await undatedData.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await undatedData.click();
    const undatedMenu = page.getByRole("menu", { name: "Data de Comprar BME280", exact: true });
    const undatedBox = await undatedMenu.boundingBox();
    const barBox = await page.getByRole("navigation", { name: "Navegação do painel" }).boundingBox();
    expect(undatedBox!.y + undatedBox!.height).toBeLessThanOrEqual(barBox!.y);
    expect(undatedBox!.y).toBeGreaterThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(undatedMenu).toHaveCount(0);
    await page.screenshot({ path: `test-results/hoje-${width}${dark ? "-dark" : ""}-mes.png`, fullPage: true });
  });
}

test("tasks that fail to load say so instead of an empty day", async ({ page }) => {
  // Armazenamento danificado: a leitura das tarefas falha.
  await page.addInitScript(key => localStorage.setItem(key, '{"tasks":1}'), workspaceKey);
  await page.goto("/admin/painel?dev");
  const list = dayList(page);
  await expect(list.getByText(/^Tarefas não carregaram/)).toBeVisible();
  await expect(list.getByRole("button", { name: "Tentar de novo", exact: true })).toBeVisible();
  await expect(list.getByText("livre", { exact: true })).toHaveCount(0);
});

test("a habit chip that fails to save goes back and says why", async ({ page }) => {
  await page.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    [
      workspaceKey,
      JSON.stringify({
        tasks: [],
        habits: [{ id: "h1", name: "Ler", archived: false, created_at: "2026-12-01T12:00:00.000Z" }],
        habitLogs: [],
        notes: [],
        links: [],
        drafts: [],
      }),
    ] as const,
  );
  await page.goto("/admin/painel?dev");
  const chip = page.getByRole("group", { name: "Hábitos de hoje" }).getByRole("button", { name: "Ler", exact: true });
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new Error("Sem espaço para salvar");
      return original.call(this, name, value);
    };
  }, workspaceKey);
  await chip.click();
  await expect(page.getByRole("alert").filter({ hasText: "Sem espaço para salvar" })).toBeVisible();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
});

test("every task of the day has Data, the menu works from the keyboard and the focus stays in the list", async ({ page }) => {
  await seedTasks(page, [
    task("t-a", "Revisar a introdução", "todo", "2026-12-26"),
    task("t-b", "Mandar o resumo", "todo", "2026-12-26"),
  ]);
  await page.goto("/admin/painel?dev");
  const list = dayList(page);
  const data = list.getByRole("button", { name: "Data de Revisar a introdução", exact: true });
  await data.focus();
  await page.keyboard.press("ArrowDown");
  const menu = page.getByRole("menu", { name: "Data de Revisar a introdução", exact: true });
  await expect(menu.getByRole("menuitemradio", { name: "Hoje", exact: true })).toBeFocused();
  // Hoje aparece uma vez só no menu (sem repetir como "sáb 26"), e marcado.
  await expect(menu.locator('[aria-checked="true"]')).toHaveCount(1);
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem", { name: "Tirar data", exact: true })).toBeFocused();
  await page.keyboard.press("Home");
  await expect(menu.getByRole("menuitemradio", { name: "Hoje", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(data).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Tarefa para dom 27" })).toBeVisible();
  await expect(list.getByText("Revisar a introdução", { exact: true })).toHaveCount(0);
  // A tarefa saiu da lista; o foco foi para a linha que ficou, não para o começo da página.
  await expect(list.getByRole("button", { name: "Concluir Mandar o resumo", exact: true })).toBeFocused();
});

/** Posição vertical do centro de um elemento, em px da página. */
const centerY = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((node) => {
    const box = node.getBoundingClientRect();
    return box.top + box.height / 2;
  });

/** O topo, o ponto (centro da hora de começo) e a base de cada linha com hora. */
const timedRows = (page: Page) =>
  page.locator(".pn-tr-col[data-open] .pn-tempo li[data-tempo]").evaluateAll((rows) =>
    rows.map((row) => {
      const box = row.getBoundingClientRect();
      const hora = row.querySelector(".pn-row-hora")!.getBoundingClientRect();
      return {
        title: row.querySelector(".pn-item-title")!.textContent,
        tempo: row.getAttribute("data-tempo"),
        top: box.top,
        node: hora.top + hora.height / 2,
        bottom: box.bottom,
      };
    }),
  );

test("the timed part of the open day is the timeline itself, with the now bar between the items, and another day has no bar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seedTasks(page, [
    task("t-a", "Revisar a introdução", "todo", "2026-12-26"),
    task("t-b", "Mandar o resumo", "done", "2026-12-26"),
  ]);
  await page.goto("/admin/painel?dev");
  const openRail = page.locator(".pn-tr-col[data-open]");
  await expect(openRail).toHaveCount(1);
  await expect(openRail.getByRole("button", { name: "Sábado, 26 de dezembro, hoje.", exact: true })).toHaveAttribute("aria-pressed", "true");
  // Nada de eixo nem de linha "agora · próximo" no topo: o único contador fica na cabeça do dia.
  await expect(page.locator(".pn-eixo")).toHaveCount(0);
  await expect(openRail.getByText(/^próximo/)).toHaveCount(0);
  await expect(openRail.locator(".pn-tr-count")).toHaveText("1/2 feitos");
  // A onda é "agora" só no trilho do celular: nunca sobre os trilhos do largo.
  await expect(page.locator(".pn-tr-signal")).toHaveCount(0);

  const list = dayList(page);
  const tempo = list.locator(".pn-tempo");
  // O de dia inteiro fica no topo, antes da régua, com "dia" na coluna das horas.
  const allDay = tempo.getByRole("listitem").filter({ hasText: "Entrega do relatório de óptica" });
  await expect(allDay.locator(".pn-row-hora")).toHaveText("dia");
  await expect(allDay).not.toHaveAttribute("data-tempo");
  // Os compromissos com hora, em ordem, com a hora em mono à esquerda (e o fim embaixo).
  const timed = tempo.locator("li[data-tempo]");
  await expect(timed.locator(".pn-item-title")).toHaveText([
    "Reunião do grupo de pesquisa",
    "Revisão do projeto do telescópio",
    "Academia",
  ]);
  await expect(timed.locator(".pn-row-hora:not(.pn-row-hora-fim)")).toHaveText(["09:00", "14:30", "18:30"]);
  await expect(timed.first().locator(".pn-row-hora-fim")).toHaveText("10:00");
  const order = await tempo.evaluate((node) => {
    const rows = Array.from(node.querySelectorAll("li"));
    return rows.findIndex((row) => !row.hasAttribute("data-tempo")) < rows.findIndex((row) => row.hasAttribute("data-tempo"));
  });
  expect(order).toBe(true);
  // Às 10:00 a reunião (09:00–10:00) já passou: apagada, acima da barra; o resto vem depois.
  expect((await timedRows(page)).map((row) => row.tempo)).toEqual(["passou", "vem", "vem"]);
  await expect(timed.first()).toHaveAttribute("data-dim", "true");
  await expect(list.locator(".pn-now-flag")).toHaveCount(0);
  // A régua corre do primeiro compromisso ao fim do último.
  const rule = await tempo.locator(".pn-tempo-regua").boundingBox();
  const rows = await timedRows(page);
  expect(rule!.height).toBeGreaterThan(rows[2].bottom - rows[0].top - 2);
  // A barra de agora: uma só, com a hora em mono, logo depois da reunião e antes do ponto da revisão.
  const bar = tempo.locator(".pn-agora");
  await expect(bar).toHaveCount(1);
  await expect(bar.locator(".pn-agora-hora")).toHaveText("10:00");
  const y = await centerY(page, ".pn-tr-col[data-open] .pn-agora-ponto");
  expect(y).toBeGreaterThanOrEqual(rows[0].bottom - 1.5);
  expect(y).toBeLessThan(rows[1].node);
  // O que não tem hora vem depois, num bloco com rótulo mono; o feito, por último.
  const untimed = list.locator(".pn-sem-hora");
  await expect(untimed.locator(".pn-sem-hora-rot")).toHaveText("sem hora");
  await expect(untimed.getByRole("listitem").first()).toContainText("Revisar a introdução");
  await expect(untimed.locator("li.pn-list-sep")).toHaveText("feito");
  await expect(untimed.getByRole("listitem").last()).toContainText("Mandar o resumo");

  // Outro dia: a lista com hora em ordem, sem barra e sem nada apagado.
  await page.getByRole("button", { name: /^Domingo, 27 de dezembro\. / }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Domingo, 27 de dezembro" })).toBeVisible();
  const sunday = dayList(page, "Lista de Domingo, 27 de dezembro").locator(".pn-tempo");
  await expect(sunday.locator(".pn-agora")).toHaveCount(0);
  await expect(sunday.locator("li[data-tempo] .pn-row-hora:not(.pn-row-hora-fim)")).toHaveText(["08:00", "11:00", "15:00", "19:30"]);
  await expect(sunday.locator("li[data-dim]")).toHaveCount(0);
  await expect(sunday.locator('li[data-tempo]:not([data-tempo="vem"])')).toHaveCount(0);
  // Só um trilho aberto, e o de hoje volta a ser um botão fechado com o que tem.
  await expect(page.locator(".pn-tr-col[data-open]")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Sábado, 26 de dezembro, hoje\. / })).toContainText("Revisar a introdução");
});

test("the now bar goes down by itself as the clock moves, cutting the event that is happening", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // O relógio anda (o beforeEach o deixa parado): 14:32, dois minutos depois do começo da revisão.
  await page.clock.install({ time: new Date("2026-12-26T14:32:00-03:00") });
  await seedTasks(page, [task("t-a", "Revisar a introdução", "todo", "2026-12-26")]);
  await page.goto("/admin/painel?dev");
  const tempo = dayList(page).locator(".pn-tempo");
  const hora = tempo.locator(".pn-agora-hora");
  const barY = () => centerY(page, ".pn-tr-col[data-open] .pn-agora-ponto");
  await expect(hora).toHaveText("14:32");
  // A revisão está acontecendo: destaque, "agora", e a barra corta a linha logo abaixo do ponto dela.
  const revisao = tempo.getByRole("listitem").filter({ hasText: "Revisão do projeto do telescópio" });
  await expect(revisao).toHaveAttribute("data-tempo", "agora");
  await expect(revisao.locator(".pn-now-flag")).toHaveText("agora");
  let rows = await timedRows(page);
  const at1432 = await barY();
  expect(at1432).toBeGreaterThanOrEqual(rows[1].node);
  expect(at1432).toBeLessThan(rows[1].node + (rows[1].bottom - rows[1].node) * 0.1);
  // O rótulo de agora cobre o "14:30": ele sai da frente.
  await expect(revisao.locator(".pn-row-hora").first()).toHaveAttribute("data-coberta", "");

  // 15:00: metade da revisão. A barra desceu sem a lista se refazer (a mesma linha continua no DOM).
  await revisao.evaluate((node) => ((node as HTMLElement & { marca?: number }).marca = 1));
  await page.clock.runFor("28:00");
  await expect(hora).toHaveText("15:00");
  rows = await timedRows(page);
  const at1500 = await barY();
  expect(at1500).toBeGreaterThan(at1432);
  expect(Math.abs(at1500 - (rows[1].node + (rows[1].bottom - rows[1].node) * 0.5))).toBeLessThan(1.5);
  expect(await revisao.evaluate((node) => (node as HTMLElement & { marca?: number }).marca)).toBe(1);

  // 17:00: a revisão passou (apagada, acima da barra) e a barra está entre ela e a academia, na metade.
  await page.clock.runFor("02:00:00");
  await expect(hora).toHaveText("17:00");
  await expect(revisao).toHaveAttribute("data-tempo", "passou");
  await expect(revisao.locator(".pn-now-flag")).toHaveCount(0);
  rows = await timedRows(page);
  const at1700 = await barY();
  expect(at1700).toBeGreaterThan(rows[1].bottom - 1);
  expect(Math.abs(at1700 - (rows[1].bottom + (rows[2].node - rows[1].bottom) * 0.5))).toBeLessThan(1.5);
  expect(at1700).toBeLessThan(rows[2].node);
});

test("the rails: short cards on a 1 px rail, a wide open day with what to do first, and past days as a date with an amber dot", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seedTasks(page, [
    task("t-late", "Pagar inscrição", "todo", "2026-12-21"),
    task("t-a", "Revisar a introdução", "todo", "2026-12-26"),
    task("t-done", "Mandar o resumo", "done", "2026-12-26"),
    task("t-next", "Planejar janeiro", "todo", "2027-01-02"),
  ]);
  await page.goto("/admin/painel?dev");
  const openRail = page.locator(".pn-tr-col[data-open]");
  await expect(openRail).toHaveCount(1);
  const list = dayList(page);
  // O que fazer vem primeiro: a vencida é a primeira linha e cabe na dobra de 1366×768.
  await expect(list.getByRole("listitem").first()).toContainText("Pagar inscrição");
  const lateRow = list.getByRole("listitem").filter({ hasText: "Pagar inscrição" });
  const lateBox = (await lateRow.boundingBox())!;
  expect(lateBox.y + lateBox.height).toBeLessThanOrEqual(768);
  // Tarefa sem hora não tem "—" na coluna de hora.
  await expect(lateRow.locator(".pn-row-time")).toHaveText("");
  // Todo título começa no mesmo x, colado na barra do tipo (ou no ponto da
  // régua, na linha do tempo), sem coluna vazia no meio.
  const lefts = await list.locator(".pn-item-title").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
  expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThan(1);
  const gap = await lateRow.evaluate((row) => {
    const bar = row.querySelector(".pn-row-time")!.getBoundingClientRect();
    return row.querySelector(".pn-item-title")!.getBoundingClientRect().left - bar.right;
  });
  expect(gap).toBeLessThanOrEqual(16);
  // Na linha do tempo a hora fica na coluna da esquerda, antes da régua e do título.
  const timed = list.locator(".pn-tempo li[data-tempo]").first();
  await expect(timed.locator(".pn-row-hora").first()).toHaveText(/^\d\d:\d\d$/);
  const leadBox = (await timed.locator(".pn-row-lead").boundingBox())!;
  const titleBox = (await timed.locator(".pn-item-title").boundingBox())!;
  expect(leadBox.x + leadBox.width).toBeLessThanOrEqual(titleBox.x);
  // A ordem: a atrasada no topo, a linha do tempo, "sem hora" e, por último, depois de "feito", o feito.
  const order = await list.evaluate((section) => {
    const all = Array.from(section.querySelectorAll("li, .pn-sem-hora-rot, .pn-tempo"));
    const at = (test: (el: Element) => boolean) => all.findIndex(test);
    return {
      late: at((el) => el.tagName === "LI" && Boolean(el.textContent?.includes("Pagar inscrição"))),
      tempo: at((el) => el.classList.contains("pn-tempo")),
      label: at((el) => el.classList.contains("pn-sem-hora-rot")),
      todo: at((el) => el.tagName === "LI" && Boolean(el.textContent?.includes("Revisar a introdução"))),
      sep: at((el) => el.classList.contains("pn-list-sep") && !el.classList.contains("pn-sem-hora-rot")),
      done: at((el) => el.tagName === "LI" && Boolean(el.textContent?.includes("Mandar o resumo"))),
    };
  });
  expect(order.late).toBeGreaterThanOrEqual(0);
  expect(order.late).toBeLessThan(order.tempo);
  expect(order.tempo).toBeLessThan(order.label);
  expect(order.label).toBeLessThan(order.todo);
  expect(order.todo).toBeLessThan(order.sep);
  expect(order.sep).toBeLessThan(order.done);
  await expect(list.locator(".pn-sem-hora-rot")).toHaveText("sem hora");
  await expect(list.locator(".pn-list-sep:not(.pn-sem-hora-rot)")).toHaveText("feito");
  // A barra de agora também cabe na dobra.
  expect(await centerY(page, ".pn-tr-col[data-open] .pn-agora-ponto")).toBeLessThanOrEqual(768);

  // O dia aberto é largo (≥ 460 px) e a etiqueta fica na linha do título.
  const openBox = (await openRail.boundingBox())!;
  expect(openBox.width).toBeGreaterThanOrEqual(460);
  // Os outros dias: cartão do tamanho do que têm, pendurado num trilho que vai até o fim do dia aberto.
  const cards = await page.locator(".pn-tr-col:not([data-open])").evaluateAll((cols) =>
    cols.map((col) => ({
      col: col.getBoundingClientRect().height,
      card: col.querySelector(".pn-tr-day")!.getBoundingClientRect().height,
      past: col.hasAttribute("data-past"),
      width: col.getBoundingClientRect().width,
    })),
  );
  for (const card of cards) {
    expect(Math.abs(card.col - openBox.height)).toBeLessThan(2);
    expect(card.card).toBeLessThan(card.col - 100);
  }
  // Passados: estreitos, só o dia; segunda tem a vencida (ponto âmbar), terça não.
  expect(cards.filter((card) => card.past).every((card) => card.width < 80)).toBe(true);
  const monday = page.getByRole("button", { name: /^Segunda, 21 de dezembro/ });
  await expect(monday).toHaveAccessibleName("Segunda, 21 de dezembro, 1 item não feito.");
  await expect(monday.locator(".pn-tr-pend")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Terça, 22 de dezembro/ }).locator(".pn-tr-pend")).toHaveCount(0);
  await expect(monday).not.toContainText("aberto");

  // Dia sem nada: "livre", a mesma palavra no trilho, no mês e na lista.
  await page.getByRole("button", { name: "Próxima semana", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: "28 dez – 3 jan" })).toBeVisible();
  const freeDays = page.locator(".pn-tr-free");
  if (await freeDays.count()) await expect(freeDays.first()).toHaveText("livre");
  await expect(page.getByText(/nada marcado|Dia livre/)).toHaveCount(0);
});

test("the weeks map shows done and planned days, opens a day on click and moves with the arrows", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seedTasks(page, [
    { ...task("d1", "Feita na terça", "done", null), updated_at: "2026-12-22T15:00:00.000Z" },
    { ...task("d2", "Outra na terça", "done", null), updated_at: "2026-12-22T18:00:00.000Z" },
    { ...task("d3", "Feita na sexta", "done", null), updated_at: "2026-12-25T15:00:00.000Z" },
    task("p1", "Planejada para segunda", "todo", "2026-12-28"),
  ]);
  await page.goto("/admin/painel?dev");
  const map = page.getByRole("region", { name: "Feito e por vir", exact: true });
  await expect(map).toBeVisible();
  // Feito: quadrado cheio, mais tom com mais coisas; planejado: vazado.
  await expect(map.getByRole("button", { name: "ter 22 dez: 2 feitos", exact: true })).toHaveAttribute("data-nivel", "2");
  await expect(map.getByRole("button", { name: "sex 25 dez: 1 feito", exact: true })).toHaveAttribute("data-nivel", "1");
  await expect(map.getByRole("button", { name: "seg 28 dez: 1 planejado", exact: true })).toHaveAttribute("data-plano", "1");
  const today = map.getByRole("button", { name: /^sáb 26 dez, hoje: / });
  await expect(today).toHaveAttribute("aria-pressed", "true");
  // Os números ao lado do mapa: três feitos em dezembro, nenhum em novembro;
  // ontem teve e anteontem não (1 dia seguido); a planejada de segunda está por vir.
  const nums = await map.locator(".pn-mapa-nums > div").evaluateAll((els) =>
    els.map((el) => [el.querySelector("dt")!.textContent, el.querySelector("dd")!.textContent]),
  );
  expect(nums.slice(0, 3)).toEqual([
    ["feitos em dez", "3"],
    ["em nov", "0"],
    ["dia seguido", "1"],
  ]);
  expect(nums[3][0]).toBe("por vir");
  expect(Number(nums[3][1])).toBeGreaterThanOrEqual(1);
  // Ao lado do mapa, não embaixo (a 1280 px há lugar).
  const side = (await map.locator(".pn-mapa-side").boundingBox())!;
  const cells = (await map.locator(".pn-mapa-cells").boundingBox())!;
  expect(side.x).toBeGreaterThan(cells.x + cells.width);
  // O mapa começa no primeiro feito (não há meses inteiros cinza antes dele), com piso de 12 semanas.
  await expect(map.getByText("desde dez", { exact: true })).toBeVisible();
  await expect(map.locator(".pn-mapa-cell")).toHaveCount(12 * 7);
  // Hoje é violeta no mapa como no resto do painel.
  const colors = await today.evaluate((node) => {
    const probe = document.createElement("span");
    probe.style.color = "var(--acento)";
    node.parentElement!.appendChild(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    return { outline: getComputedStyle(node).outlineColor, accent };
  });
  expect(colors.outline).toBe(colors.accent);

  // Um só ponto de parada no Tab (o dia escolhido); as setas andam por dia e por semana.
  await expect(map.locator('.pn-mapa-cell[tabindex="0"]')).toHaveCount(1);
  await today.focus();
  await page.keyboard.press("ArrowDown");
  await expect(map.getByRole("button", { name: /^dom 27 dez: / })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(map.getByRole("button", { name: /^dom 3 jan 2027: / })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowUp");
  await expect(map.getByRole("button", { name: /^sáb 26 dez, hoje: / })).toBeFocused();

  // Tocar num dia de outra semana abre aquele dia: o título, os trilhos e o mapa acompanham.
  await map.getByRole("button", { name: "seg 28 dez: 1 planejado", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Segunda, 28 de dezembro" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "28 dez – 3 jan" })).toBeVisible();
  await expect(dayList(page, "Lista de Segunda, 28 de dezembro").getByText("Planejada para segunda", { exact: true })).toBeVisible();
  await expect(map.getByRole("button", { name: "seg 28 dez: 1 planejado", exact: true })).toHaveAttribute("aria-pressed", "true");
  // O título está à vista: a página subiu até ele.
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
});

test("the opening sentence is the day in words, word by word, and changes with the day", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seedTasks(page, [
    task("t-late", "Pagar inscrição", "todo", "2026-12-21"),
    task("t-a", "Revisar a introdução", "todo", "2026-12-26"),
    task("t-b", "Mandar o resumo", "done", "2026-12-26"),
  ]);
  await page.goto("/admin/painel?dev");
  const lead = page.locator(".pn-day-head .pn-lead");
  // Compromissos da prévia no sábado, as duas tarefas (uma atrasada) e o feito.
  await expect(lead).toHaveText("Quatro compromissos e duas tarefas (uma atrasada). Um item feito.");
  // Cada palavra é um pedaço que entra em foco; o texto lido continua uma frase só.
  const words = lead.locator("[data-palavra]");
  expect(await words.count()).toBe(((await lead.textContent()) ?? "").trim().split(/\s+/).length);
  await expect(lead.locator(".pn-palavra").first()).toHaveAttribute("style", /--atraso: \d+ms/);

  await page.getByRole("button", { name: "Próximo dia", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Domingo, 27 de dezembro" })).toBeVisible();
  await expect(lead).not.toContainText("Um item feito");
  await expect(lead).not.toContainText("atrasada");
});

for (const motion of ["reduce", "no-preference"] as const) {
  test(`with ${motion === "reduce" ? "reduced motion nothing is hidden or moving" : "motion every animation ends visible"}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedTasks(page, [task("t-a", "Revisar a introdução", "todo", "2026-12-26")]);
    await page.goto("/admin/painel?dev");
    await expect(page.locator(".pn-tr-col[data-open]")).toHaveCount(1);
    // Abrir outro dia e trocar de semana disparam as animações do trilho.
    await page.getByRole("button", { name: /^Quinta, 24 de dezembro\./ }).click();
    await page.getByRole("button", { name: "Próxima semana", exact: true }).click();
    // De volta à semana de hoje, a lista volta para hoje.
    await page.getByRole("button", { name: "Semana anterior", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Sábado, 26 de dezembro" })).toBeVisible();

    if (motion === "reduce") {
      // Nada está em movimento: nenhuma animação nem transição rodando (nem o pulso do ponto de agora).
      const running = await page.evaluate(() =>
        document.getAnimations().filter((animation) => animation.playState === "running").map((a) => `${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty} ${(a.effect as KeyframeEffect)?.target?.className}`),
      );
      expect(running).toEqual([]);
    } else {
      // Nenhuma animação é infinita: até o pulso e o envelope do eixo param depois de três voltas.
      const infinite = await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((animation) => !Number.isFinite(animation.effect?.getComputedTiming().endTime ?? 0)).length,
      );
      expect(infinite).toBe(0);
      // E tudo termina.
      await expect
        .poll(() => page.evaluate(() => document.getAnimations().filter((animation) => animation.playState === "running").length), {
          timeout: 15_000,
        })
        .toBe(0);
    }

    // O que se lê está inteiro: palavras, painel, linhas, eixo, mapa e cartões.
    const hidden = await page.evaluate(() => {
      const selectors = [
        ".pn-palavra",
        ".pn-tr-panel",
        ".pn-tr-panel .pn-list > li:not(.pn-now)",
        ".pn-tempo",
        ".pn-tr-board",
        ".pn-tr-col",
        ".pn-mapa-cell",
        ".pn-sinal-carrier",
        ".pn-tab",
        ".pn-vista",
      ];
      const problems: string[] = [];
      for (const selector of selectors) {
        for (const node of Array.from(document.querySelectorAll<HTMLElement | SVGElement>(selector))) {
          const style = getComputedStyle(node);
          if (Number(style.opacity) < 1) problems.push(`${selector} opacity ${style.opacity}`);
          if (style.filter !== "none") problems.push(`${selector} filter ${style.filter}`);
          if (style.transform !== "none") problems.push(`${selector} transform ${style.transform}`);
          if (selector === ".pn-sinal-carrier" && parseFloat(style.strokeDashoffset) !== 0)
            problems.push(`${selector} dashoffset ${style.strokeDashoffset}`);
        }
      }
      return [...new Set(problems)];
    });
    expect(hidden).toEqual([]);
    // A barra de agora em repouso: inteira à vista, o brilho que corre a linha já apagado e o
    // pulso do ponto parado. Com movimento reduzido ela só se reposiciona, sem transição.
    const bar = await page.locator(".pn-tr-col[data-open] .pn-agora").evaluate((node) => {
      const style = (selector: string, pseudo?: string) => getComputedStyle(node.querySelector(selector)!, pseudo);
      return {
        line: style(".pn-agora-linha").opacity,
        dot: style(".pn-agora-ponto").opacity,
        label: style(".pn-agora-hora").opacity,
        glow: style(".pn-agora-brilho").opacity,
        pulse: style(".pn-agora-ponto", "::after").opacity,
        transition: getComputedStyle(node).transitionDuration,
      };
    });
    expect(bar).toMatchObject({ line: "1", dot: "1", label: "1", glow: "0", pulse: "0" });
    if (motion === "reduce") expect(bar.transition).toBe("0s");
    // Marcar como feito: a linha feita leva a marca do ✓ que se desenha (com movimento) e fica marcada.
    await dayList(page).getByRole("button", { name: "Concluir Revisar a introdução", exact: true }).click();
    const doneRow = dayList(page).getByRole("listitem").filter({ hasText: "Revisar a introdução" });
    await expect(doneRow).toHaveAttribute("data-done", "true");
    await expect(doneRow).toHaveAttribute("data-just-done", "true");
    await expect(doneRow.locator(".pn-check-mark")).toHaveCSS("opacity", "1");
    // As peças de luz são decoração: em repouso ficam apagadas, sem cobrir nada.
    // O cometa só acompanha a primeira abertura e o dia aberto com um clique (não ← → nem semana).
    const traces = await page.locator(".pn-tr-traco").evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).opacity));
    expect(traces.length).toBeLessThanOrEqual(1);
    expect(traces.every((opacity) => opacity === "0")).toBe(true);
  });
}
