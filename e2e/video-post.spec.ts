import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const video = readFileSync(new URL("./fixtures/animacao.mp4", import.meta.url));
const espaco = Array.from({ length: 30 }, (_, i) => `Parágrafo ${i}.`).join("\n\n");
const post = {
  id: "anim", codigo: "anim", title: "Com animação", titleEn: "With animation", summary: "s", summaryEn: "s",
  content: `Antes.\n\n![Soma de sincs](db:posts/anim/soma-claro-pt.mp4)\n\n${espaco}`,
  contentEn: `Before.\n\n![Sum of sincs](db:posts/anim/soma-claro-pt.mp4)\n\n${espaco}`,
  date: "2026-09-08", tags: [], category: "Instrumentação",
};

/** Abre o post; `faltam` são as versões que o Storage não tem. Devolve os arquivos pedidos. */
async function open(page: Page, url: string, { dark = false, faltam = [] as string[] } = {}) {
  const pedidos: string[] = [];
  await page.addInitScript(d => localStorage.setItem("portfolio_dark_mode_v1", String(d)), dark);
  await page.route("**/rest/v1/**", route => route.fulfill({ json: [{ data: { ...initialResumeData, posts: [post] } }] }));
  await page.route("**/auth/v1/**", route => route.fulfill({ status: 401, json: {} }));
  await page.route("**/storage/v1/**", route => {
    const nome = route.request().url().split("/").pop()!;
    if (!nome.endsWith(".mp4") || faltam.includes(nome)) return route.fulfill({ status: 404, body: "" });
    pedidos.push(nome);
    return route.fulfill({ contentType: "video/mp4", headers: { "accept-ranges": "bytes" }, body: video });
  });
  await page.goto(url);
  return pedidos;
}

const player = (page: Page) => page.locator("figure video");
const tocando = (page: Page) => player(page).evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0);

test("plays the version that matches language and theme, downloading only that one", async ({ page }) => {
  const pedidos = await open(page, "/en/blog/anim", { dark: true });
  await player(page).scrollIntoViewIfNeeded();
  await expect(player(page)).toHaveAttribute("src", /soma-escuro-en\.mp4$/);
  await expect(page.locator("figcaption")).toHaveText("Sum of sincs");
  await expect.poll(() => tocando(page)).toBe(true);
  expect(new Set(pedidos)).toEqual(new Set(["soma-escuro-en.mp4"]));
});

test("switching the theme keeps the position and keeps playing", async ({ page }) => {
  await open(page, "/blog/anim");
  await player(page).scrollIntoViewIfNeeded();
  await expect(player(page)).toHaveAttribute("src", /soma-claro-pt\.mp4$/);
  await expect.poll(() => tocando(page)).toBe(true);
  await player(page).evaluate((v: HTMLVideoElement) => { v.currentTime = 8; });
  await expect.poll(() => player(page).evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(8.2);
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await expect(player(page)).toHaveAttribute("src", /soma-escuro-pt\.mp4$/);
  await expect.poll(() => tocando(page)).toBe(true);
  expect(await player(page).evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(7.5);
});

test("stops off screen, and a pause by the reader survives scrolling", async ({ page }) => {
  await open(page, "/blog/anim");
  await player(page).scrollIntoViewIfNeeded();
  await expect.poll(() => tocando(page)).toBe(true);
  const fim = page.getByText("Parágrafo 29.");
  await fim.scrollIntoViewIfNeeded();
  await expect.poll(() => tocando(page)).toBe(false);
  await player(page).scrollIntoViewIfNeeded();
  await expect.poll(() => tocando(page)).toBe(true);

  await player(page).evaluate((v: HTMLVideoElement) => v.pause());
  await fim.scrollIntoViewIfNeeded();
  await player(page).scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  expect(await tocando(page)).toBe(false);
});

test("falls back to the cited file when a version is missing", async ({ page }) => {
  await open(page, "/blog/anim", { dark: true, faltam: ["soma-escuro-pt.mp4"] });
  await player(page).scrollIntoViewIfNeeded();
  await expect(player(page)).toHaveAttribute("src", /soma-claro-pt\.mp4$/);
  await expect.poll(() => tocando(page)).toBe(true);
});

test("waits for the reader when reduced motion is on", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/blog/anim");
  await player(page).scrollIntoViewIfNeeded();
  await expect.poll(() => player(page).evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await tocando(page)).toBe(false);
});
