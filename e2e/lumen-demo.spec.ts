import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

async function abrir(page: Page) {
  const erros: string[] = [], api: string[] = [];
  page.on("console", m => { if (m.type() === "error") erros.push(m.text()); });
  page.on("pageerror", e => erros.push(e.message));
  page.on("request", r => { if (new URL(r.url()).pathname.startsWith("/api")) api.push(r.url()); });
  await page.addInitScript(() => localStorage.setItem("lumen-tutorial", "1"));
  await page.goto("/demos/lumen");
  await expect(page).toHaveURL(/\/demos\/lumen\/$/);
  await expect(page.locator("#s-run")).toBeEnabled();
  return () => { expect(erros).toEqual([]); expect(api).toEqual([]); };
}

test("LumeN: varredura de 10° a 85° acha n = 1,515 e exporta o CSV", async ({ page }) => {
  test.setTimeout(60000);
  const conferir = await abrir(page);
  await page.click("#s-run");
  await expect(page.locator("#toasts")).toContainText("Varredura concluída: 76 pontos", { timeout: 40000 });
  const numero = async (id: string) => parseFloat((await page.locator(id).innerText()).replace(",", "."));
  expect(Math.abs(await numero("#n-result") - 1.515)).toBeLessThan(0.005);
  expect(Math.abs(await numero("#theta-result") - 56.57)).toBeLessThan(0.15);
  const espera = page.waitForEvent("download");
  await page.click("#csv");
  const csv = readFileSync(await (await espera).path(), "utf8");
  expect(csv.split("\n").filter(l => l.includes(";motor;"))).toHaveLength(76);
  conferir();
});

test("LumeN: mover, avançar, parar e zerar", async ({ page }) => {
  test.setTimeout(60000);
  const conferir = await abrir(page);
  const theta = page.locator("#m-theta"), ir = page.locator("#m-go");
  await page.click('[data-jog="1"]');
  await expect(theta).toHaveText("1,01°");
  await expect(ir).toBeEnabled();
  await page.fill("#m-goto", "5");
  await ir.click();
  await expect(theta).toHaveText("4,99°", { timeout: 15000 });
  await expect(ir).toBeEnabled();
  await page.fill("#m-goto", "80");
  await ir.click();
  await expect(theta).not.toHaveText("4,99°");
  await page.click("#stop-all");
  await expect(ir).toBeEnabled({ timeout: 15000 });
  expect(parseFloat(await theta.innerText())).toBeLessThan(79);
  await page.click("#zero-box summary");
  await page.click("#m-zero");
  await expect(theta).toHaveText("0,00°");
  conferir();
});
