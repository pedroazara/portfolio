import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

/*
 * Plano da Sapê (/admin/painel/estudos) na prévia local. O plano começa
 * vazio e vive em memória: carrega-se pelo botão e não se recarrega a página.
 */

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
  await page.clock.setFixedTime(new Date("2026-12-26T10:00:00-03:00"));
});

test.afterEach(async ({ page }) => {
  expect(cloudWrites.get(page), "Preview must never write to a remote service").toEqual([]);
  expect(privateCloudReads.get(page), "Preview must never read private cloud tables").toEqual([]);
});

async function openLoadedPlan(page: Page) {
  await page.goto("/admin/painel/estudos?dev");
  await expect(page.getByRole("heading", { level: 1, name: "Plano da Sapê" })).toBeVisible();
  await expect(page.getByText("O plano ainda não foi carregado.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Carregar o plano da Sapê", exact: true }).click();
  await expect(page.getByText("0/30 sessões · 0/11 leituras", { exact: true })).toBeVisible();
}

test("the plan shows its status in one line and the current week open, with Folga last", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openLoadedPlan(page);
  await expect(page.getByText("2 atrasadas · 8 dias de folga", { exact: true })).toBeVisible();
  // O sobretítulo é curto (as leituras vão para a régua) e a frase diz a próxima ação.
  await expect(page.locator(".pn-plan-status")).toHaveText(/^2 atrasadas · 8 dias de folga\s*·\s*0\/30\s*·\s*faltam 37 dias$/);
  await expect(page.locator(".pn-plan .pn-lead")).toHaveText(/^Agora: sessão \d+, .+\.$/);
  await expect(page.getByRole("button", { name: "Carregar o plano da Sapê", exact: true })).toHaveCount(0);

  const heads = page.locator(".pn-week-head");
  await expect(heads).toHaveText([/^21–27 dez/, /^28 dez – 3 jan/, /^4–10 jan/, /^11–17 jan/, /^18–24 jan/, /^Folga/]);
  await expect(page.getByRole("button", { name: /^21–27 dez/ })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: /^28 dez – 3 jan/ })).toHaveAttribute("aria-expanded", "false");

  const week = page.getByRole("region", { name: "21–27 dez", exact: true });
  await expect(week.getByRole("button", { name: /^Concluir Sessão / })).toHaveCount(4);
  await expect(week.getByText("Willmott, An Introduction", { exact: false })).toBeVisible();
  await expect(week.getByText("atrasada", { exact: true })).toHaveCount(2);

  await page.getByRole("button", { name: /^Folga/ }).click();
  const reserve = page.getByRole("region", { name: "Folga", exact: true });
  await expect(reserve.getByRole("button", { name: /^Concluir Leitura 10 · / })).toBeVisible();
  await expect(reserve.getByRole("button", { name: /^Concluir Leitura 11 · / })).toBeVisible();

  // Não há mais editor de data, select de situação nem os cards antigos.
  await expect(page.getByLabel("Data de início do estágio")).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

test("the ○ marks a late session on its planned day and the ✓ unmarks it with Desfazer", async ({ page }) => {
  await openLoadedPlan(page);
  const week = page.getByRole("region", { name: "21–27 dez", exact: true });
  await week.getByRole("button", { name: "Concluir Sessão 1 · Energia e momento do fotoelétron", exact: true }).click();
  const notice = page.getByRole("status").filter({ hasText: "Sessão 1 feita em qua 23" });
  await expect(notice.getByRole("button", { name: "Fiz hoje", exact: true })).toBeVisible();
  await expect(page.getByText("1 atrasada · 8 dias de folga", { exact: true })).toBeVisible();
  await expect(page.getByText("1/30 sessões · 0/11 leituras", { exact: true })).toBeVisible();

  await notice.getByRole("button", { name: "Fiz hoje", exact: true }).click();
  await expect(week.getByText("feita em sáb 26", { exact: true })).toBeVisible();

  await week.getByRole("button", { name: "Desmarcar Sessão 1 · Energia e momento do fotoelétron", exact: true }).click();
  const unmarked = page.getByRole("status").filter({ hasText: "Sessão 1 desmarcada" });
  await expect(unmarked).toBeVisible();
  await expect(page.getByText("2 atrasadas · 8 dias de folga", { exact: true })).toBeVisible();
  await unmarked.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect(week.getByRole("button", { name: "Desmarcar Sessão 1 · Energia e momento do fotoelétron", exact: true })).toBeVisible();
});

test("themes are folded with their checklist, and study outside the plan is a link", async ({ page }) => {
  await openLoadedPlan(page);
  const themes = page.getByRole("button", { name: "Temas (9)", exact: true });
  await expect(themes).toHaveAttribute("aria-expanded", "false");
  await themes.click();
  const first = page.getByRole("button", { name: /^1\. Panorama de ARPES/ });
  // A prévia já traz os dois primeiros itens do tema 1 feitos.
  await expect(first).toContainText("2/4");
  await first.click();
  const item = page.getByRole("checkbox", { name: "Balanço de energia e conservação do momento paralelo", exact: true });
  await expect(item).not.toBeChecked();
  await item.check();
  await expect(item).toBeChecked();
  await expect(first).toContainText("3/4");

  await page.getByRole("button", { name: "Registrar estudo fora do plano", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Estudo fora do plano", exact: true });
  await dialog.getByRole("button", { name: "45 min", exact: true }).click();
  await dialog.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "45 min em" })).toBeVisible();
});

test("← Hoje goes back to Today, which reads the same plan", async ({ page }) => {
  await openLoadedPlan(page);
  await page.getByRole("link", { name: "← Hoje", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sábado, 26 de dezembro" })).toBeVisible();
  await page.getByRole("link", { name: "Sapê: 0 de 30 sessões · 2 atrasadas", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/painel\/estudos$/);
  await expect(page.getByText("2 atrasadas · 8 dias de folga", { exact: true })).toBeVisible();
});

for (const width of [320, 390]) {
  test(`the plan fits a ${width}px phone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openLoadedPlan(page);
    await page.getByRole("button", { name: "Temas (9)", exact: true }).click();
    await page.getByRole("button", { name: /^2\. Tecnologia de ultra-alto vácuo/ }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/plano-${width}.png`, fullPage: true });
  });
}
