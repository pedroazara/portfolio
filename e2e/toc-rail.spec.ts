import { expect, test } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const text = "Texto para teste de leitura. ".repeat(120);
const content = ["## O sinal original", "## Amostragem", "### Taxa de amostragem", "## Teorema de Nyquist-Shannon", "## A função sinc", "## A contribuição de cada amostra", "## Reconstruindo o sinal", "## E se a amostragem for lenta demais?"]
  .map(heading => `${heading}\n\n${text}`).join("\n\n");
const posts = [{ id: "sinal", codigo: "sinal", title: "Sinal", summary: "Resumo", content, date: "2026-09-08", tags: [], category: "Instrumentação" }];

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/**", route => route.fulfill({ json: [{ data: { ...initialResumeData, posts } }] }));
  await page.route("**/auth/v1/**", route => route.fulfill({ status: 401, json: {} }));
  await page.route("**/storage/v1/**", route => route.fulfill({ status: 404, body: "" }));
});

test("the contents rail shows ticks and reveals the titles on hover", async ({ page }) => {
  // A largura mínima do trilho é o caso mais apertado.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/blog/sinal");
  const toc = page.getByRole("navigation", { name: "Sumário" });
  const label = toc.getByText("Amostragem", { exact: true });
  const ticks = toc.locator(".sumario-traco");
  await expect(ticks).toHaveCount(8);
  await expect(label).toHaveCSS("opacity", "0");

  // O texto escondido não captura o mouse.
  const hidden = (await label.boundingBox())!;
  await page.mouse.move(hidden.x + 30, hidden.y + 8);
  await page.waitForTimeout(300);
  await expect(label).toHaveCSS("opacity", "0");

  const tick = (await ticks.nth(1).boundingBox())!;
  await page.mouse.move(tick.x + 8, tick.y + tick.height / 2);
  await expect(label).toHaveCSS("opacity", "1");
  expect((await ticks.nth(1).boundingBox())!.y).toBeCloseTo(tick.y, 0);

  // Aberto, o painel não invade o artigo.
  const panel = (await toc.locator(".sumario-painel").boundingBox())!;
  const article = (await page.locator("article.blog-article").boundingBox())!;
  expect(panel.x + panel.width).toBeLessThan(article.x);

  await page.mouse.click(tick.x + 60, tick.y + tick.height / 2);
  await expect(page).toHaveURL(/#amostragem$/);
  await expect(toc.getByRole("link", { name: "Amostragem", exact: true })).toHaveAttribute("aria-current", "location");

  await page.mouse.move(1400, 500);
  await expect(label).toHaveCSS("opacity", "0");
});

test("narrow screens keep the written list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/blog/sinal");
  const toc = page.getByRole("navigation", { name: "Sumário" });
  await toc.getByRole("button", { name: /Nesta página/ }).click();
  await expect(toc.getByText("Amostragem", { exact: true })).toHaveCSS("opacity", "1");
  await expect(toc.locator(".sumario-traco").first()).toBeHidden();
  await expect(toc.getByText("Taxa de amostragem")).toBeHidden();
});
