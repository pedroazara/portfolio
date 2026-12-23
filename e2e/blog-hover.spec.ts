import { expect, test } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const longo = "Neste post, será apresentada uma simulação em Python do processo de amostragem e reconstrução de um sinal contínuo. A partir de uma senoide, serão obtidas amostras discretas e, em seguida, o sinal original será recuperado por interpolação com a função sinc, comparando o resultado com o teorema de Nyquist e discutindo o que acontece quando a taxa de amostragem é insuficiente e surge aliasing.";
const post = (id: string, title: string, summary: string, extra = {}) => ({
  id, codigo: id, title, summary, content: "Texto.", date: "2026-09-08", tags: [], category: "Instrumentação", ...extra,
});
const posts = [
  post("sinal", "Como reconstruir um sinal a partir de amostras", longo),
  post("curto", "O que faz um engenheiro físico, afinal?", "Um curso"),
  post("outro", "Outro artigo com resumo comprido", longo),
];

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/**", route => route.fulfill({ json: [{ data: { ...initialResumeData, posts } }] }));
  await page.route("**/auth/v1/**", route => route.fulfill({ status: 401, json: {} }));
  await page.route("**/storage/v1/**", route => route.fulfill({ status: 404, body: "" }));
  await page.goto("/blog");
});

test("hovering a post reveals the whole summary without moving the others", async ({ page }) => {
  const entries = page.locator(".blog-entry");
  await expect(entries).toHaveCount(3);
  const first = entries.nth(0);
  const summary = first.locator(".blog-entry-resumo");
  const restHeight = (await summary.boundingBox())!.height;
  // Distância entre as duas: não depende das animações de entrada da página.
  const gap = () => entries.evaluateAll(els => els[1].getBoundingClientRect().top - els[0].getBoundingClientRect().top);
  const restGap = await gap();

  // Opacidade da última palavra no instante em que o cartão abre.
  await first.evaluate(el => new MutationObserver((_, observer) => {
    if (!el.hasAttribute("data-aberto")) return;
    observer.disconnect();
    const words = el.querySelectorAll(".blog-entry-palavra");
    (window as any).__startOpacity = getComputedStyle(words[words.length - 1]).opacity;
  }).observe(el, { attributes: true }));

  // Move o mouse direto: `hover()` pode rolar a página e tirar o cartão do ponteiro.
  const heading = (await first.getByRole("heading").boundingBox())!;
  await page.mouse.move(heading.x + 40, heading.y + heading.height / 2);
  await expect(first).toHaveAttribute("data-aberto", "true");
  expect(await page.evaluate(() => (window as any).__startOpacity)).toBe("0");
  await expect(summary).toHaveText(longo);
  await expect(first.locator(".blog-entry-palavra").last()).toHaveCSS("opacity", "1");
  await expect.poll(() => summary.evaluate(el => el.clientHeight >= el.scrollHeight)).toBe(true);
  expect((await summary.boundingBox())!.height).toBeGreaterThan(restHeight * 1.5);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await gap()).toBeCloseTo(restGap, 0);

  await page.mouse.move(2, 2);
  await expect(first).not.toHaveAttribute("data-montado", "true");
  expect((await summary.boundingBox())!.height).toBeCloseTo(restHeight, 0);
});

test("keyboard focus expands the post and the click still opens it", async ({ page }) => {
  const first = page.locator(".blog-entry").first();
  await expect(first).toBeVisible();
  const link = first.getByRole("link");
  for (let i = 0; i < 30 && !(await link.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(first).toHaveAttribute("data-aberto", "true");
  // Clica por coordenada: quem recebe o clique é o link que cobre o cartão.
  const word = first.locator(".blog-entry-palavra").last();
  await expect(word).toHaveCSS("opacity", "1");
  const box = (await word.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/blog\/sinal$/);
});
