import { expect, test, type Page } from "@playwright/test";
import { initialResumeData } from "../src/data/initialData";

const projeto = (codigo: string, title: string) => ({
  id: codigo, codigo, title, titleEn: title, description: "Resumo.", descriptionEn: "Summary.", categoryId: "c", tags: [], galleryImages: [],
  imageUrl: "/favicon.svg", detailedDescription: "## Resumo\n\nTexto do artigo.", detailedDescriptionEn: "## Abstract\n\nArticle text.",
});

async function abrir(page: Page, caminho: string) {
  const erros: string[] = [], pedidos: string[] = [];
  // o servidor de teste desliga o HMR, e o cliente do Vite reclama do WebSocket
  page.on("pageerror", (e) => { if (!e.message.startsWith("WebSocket closed")) erros.push(e.message); });
  page.on("request", (r) => pedidos.push(r.url()));
  const projects = [projeto("lumen", "LumeN – Medição"), projeto("outro", "Outro projeto")];
  await page.route("**/rest/v1/**", (r) => r.fulfill({ json: [{ data: { ...initialResumeData, projects, categories: [{ id: "c", name: "Testes" }] } }] }));
  await page.route("**/auth/v1/**", (r) => r.fulfill({ status: 401, json: {} }));
  await page.route("**/storage/v1/**", (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto(caminho);
  return { erros, pedidos };
}
const cena = (page: Page) => page.locator(".lumen3d");
// sem placa de vídeo, o navegador de teste desenha devagar
test.describe.configure({ timeout: 90000 });

test("LumeN 3D: abre o porta-amostras, mostra um ajuste e fecha com Esc", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { erros } = await abrir(page, "/projetos/lumen");
  await expect(cena(page)).toHaveAttribute("data-pronta", "true", { timeout: 40000 });
  const botao = page.getByRole("button", { name: "Porta-amostras" });
  await botao.click();
  await expect(page.getByText("Segura a lâmina com a face")).toBeVisible();
  await page.getByRole("button", { name: "Frente e trás" }).click();
  await expect(page.getByText("Um parafuso move o carro no trilho")).toBeVisible();
  await page.getByLabel("Mover").fill("0.5");
  await page.keyboard.press("Escape");
  await expect(page.locator(".lumen3d-detalhe")).toBeHidden();
  await expect(botao).toBeFocused();
  expect(erros).toEqual([]);
});

test("LumeN 3D: o atalho leva ao artigo, e a rolagem chega ao último capítulo", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrir(page, "/projetos/lumen");
  await expect(cena(page)).toHaveAttribute("data-pronta", "true", { timeout: 40000 });
  await page.evaluate(() => { const c = document.querySelector<HTMLElement>(".lumen3d")!; scrollTo(0, c.offsetTop + c.offsetHeight - innerHeight); });
  await expect(page.getByText("Agora gire você")).toBeVisible();
  await page.getByRole("slider", { name: "Ângulo da amostra" }).fill("30");
  await expect(page.locator("output[data-leitura=t]")).toHaveText("30,0°");
  await page.getByRole("button", { name: "Ir ao conteúdo" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
});

test("LumeN 3D: a ida ao conteúdo não passa pelos capítulos", async ({ page }) => {
  await abrir(page, "/projetos/lumen");
  await expect(cena(page).getByRole("img", { name: "LumeN", exact: true })).toBeVisible();
  // só duas posições de rolagem: a do topo e a do artigo
  await page.evaluate(() => { const w = window as unknown as { posicoes: number[] }; w.posicoes = []; addEventListener("scroll", () => w.posicoes.push(Math.round(scrollY))); });
  await page.getByRole("button", { name: "Ir ao conteúdo" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => new Set((window as unknown as { posicoes: number[] }).posicoes).size)).toBe(1);
});

test("LumeN 3D: sem o modelo, a capa volta", async ({ page }) => {
  await page.route("**/demos/lumen/modelo.bin", (r) => r.fulfill({ status: 404, body: "" }));
  await abrir(page, "/projetos/lumen");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20000 });
  await expect(cena(page)).toHaveCount(0);
  await expect(page.locator("article img").first()).toBeVisible();
});

test("outros projetos não baixam nada da cena 3D", async ({ page }) => {
  const { pedidos } = await abrir(page, "/projetos/outro");
  await expect(page.getByRole("heading", { level: 1, name: "Outro projeto" })).toBeVisible();
  await expect(cena(page)).toHaveCount(0);
  expect(pedidos.filter((u) => /lumen3d|three|modelo\.bin/.test(u))).toEqual([]);
});
