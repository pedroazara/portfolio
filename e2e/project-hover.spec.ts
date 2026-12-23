import { expect, test } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const description = "Descrição do projeto com detalhes suficientes para passar das três linhas do cartão. ".repeat(6).trim();
const projects = ["um", "dois", "tres", "quatro"].map(id => ({ id, codigo: id, title: `Projeto ${id}`, description, categoryId: "c", tags: [], galleryImages: [], detailedDescription: "Texto." }));

test("hovering a project shows its whole description without moving the grid", async ({ page }) => {
  await page.route("**/rest/v1/**", route => route.fulfill({ json: [{ data: { ...initialResumeData, projects, categories: [{ id: "c", name: "Testes" }] } }] }));
  await page.route("**/auth/v1/**", route => route.fulfill({ status: 401, json: {} }));
  await page.route("**/storage/v1/**", route => route.fulfill({ status: 404, body: "" }));
  await page.setViewportSize({ width: 1280, height: 1900 });
  await page.goto("/projetos");

  const cards = page.locator(".projeto-cartao");
  await expect(cards).toHaveCount(4);
  const first = cards.nth(0);
  const text = first.locator(".projeto-descricao");
  await expect(text).toContainText("Descrição do projeto");
  const layout = () => cards.evaluateAll(els => {
    const origin = els[0].getBoundingClientRect();
    return els.map(el => { const r = el.getBoundingClientRect(); return [r.left - origin.left, r.top - origin.top, r.height].map(Math.round); });
  });
  const rest = await layout();
  const restHeight = (await text.boundingBox())!.height;

  const heading = (await first.getByRole("heading").boundingBox())!;
  await page.mouse.move(heading.x + 30, heading.y + heading.height / 2);
  await expect(first).toHaveAttribute("data-aberto", "true");
  await expect.poll(() => text.evaluate(el => el.clientHeight >= el.scrollHeight)).toBe(true);
  expect((await text.boundingBox())!.height).toBeGreaterThan(restHeight * 1.5);
  expect(await layout()).toEqual(rest);

  await page.mouse.move(2, 2);
  await expect(first).not.toHaveAttribute("data-montado", "true");
  expect((await text.boundingBox())!.height).toBeCloseTo(restHeight, 0);

  // Na última linha, o cartão aberto não é cortado pela moldura da seção.
  const last = cards.nth(3);
  const lastHeading = (await last.getByRole("heading").boundingBox())!;
  await page.mouse.move(lastHeading.x + 30, lastHeading.y + lastHeading.height / 2);
  await expect(last).toHaveAttribute("data-aberto", "true");
  await expect.poll(() => last.locator(".project-preview").evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.height > el.parentElement!.offsetHeight + 10 && el.contains(document.elementFromPoint(r.left + 40, r.bottom - 6));
  })).toBe(true);
  await page.mouse.move(2, 2);
  await expect(last).not.toHaveAttribute("data-montado", "true");

  // Teclado também abre, e o clique na parte que cresceu leva ao projeto.
  for (let i = 0; i < 40 && !(await first.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(first).toHaveAttribute("data-aberto", "true");
  await expect.poll(() => text.evaluate(el => el.clientHeight >= el.scrollHeight)).toBe(true);
  const box = (await text.boundingBox())!;
  await page.mouse.click(box.x + 30, box.y + box.height - 8);
  await expect(page).toHaveURL(/\/projetos\/um$/);
});
