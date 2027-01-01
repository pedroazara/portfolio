import { describe, expect, it } from "vitest";
import { isVideoRef, parseVideoSet, pickVideoVariant, videoVariantPaths } from "../videoVariants";

describe("isVideoRef", () => {
  it("reconhece MP4 do banco e de fora, e deixa imagens passarem", () => {
    expect(isVideoRef("db:posts/x/soma-claro-pt.mp4")).toBe(true);
    expect(isVideoRef("https://exemplo.com/a.mp4?v=2")).toBe(true);
    expect(isVideoRef("db:posts/x/a.mp4.webp")).toBe(false);
    expect(isVideoRef("db:posts/x/a.webp")).toBe(false);
  });
});

describe("pickVideoVariant", () => {
  it("troca tema e idioma, seja qual for a versão citada", () => {
    expect(pickVideoVariant("db:p/soma-claro-pt.mp4", "escuro", "en")).toBe("db:p/soma-escuro-en.mp4");
    expect(pickVideoVariant("db:p/soma-escuro-en.mp4", "claro", "pt")).toBe("db:p/soma-claro-pt.mp4");
  });

  it("só troca o que o nome distingue", () => {
    expect(pickVideoVariant("db:p/soma-claro.mp4", "escuro", "en")).toBe("db:p/soma-escuro.mp4");
    expect(pickVideoVariant("db:p/soma-pt.mp4", "escuro", "en")).toBe("db:p/soma-en.mp4");
    expect(pickVideoVariant("db:p/soma.mp4", "escuro", "en")).toBe("db:p/soma.mp4");
  });

  it("não supõe versões de um vídeo de fora", () => {
    expect(pickVideoVariant("https://exemplo.com/soma-claro-pt.mp4", "escuro", "en")).toBe("https://exemplo.com/soma-claro-pt.mp4");
  });
});

describe("videoVariantPaths", () => {
  it("lista as quatro versões, ou só a própria quando não há sufixo", () => {
    expect(videoVariantPaths("p/a-escuro-en.mp4")).toEqual(["p/a-claro-pt.mp4", "p/a-claro-en.mp4", "p/a-escuro-pt.mp4", "p/a-escuro-en.mp4"]);
    expect(videoVariantPaths("p/a.mp4")).toEqual(["p/a.mp4"]);
    expect(videoVariantPaths("p/a.webp")).toEqual([]);
  });
});

describe("parseVideoSet", () => {
  it("aceita as versões de um vídeo e um vídeo avulso", () => {
    expect(parseVideoSet(["a-claro-pt.mp4", "a-escuro-en.mp4"]).map((p) => p.theme)).toEqual(["claro", "escuro"]);
    expect(parseVideoSet(["a.mp4"])).toHaveLength(1);
  });

  it("recusa vídeos diferentes, repetidos, sufixos misturados e outros formatos", () => {
    for (const names of [["a-claro-pt.mp4", "b-escuro-pt.mp4"], ["a-claro.mp4", "a-claro.mp4"], ["a.mp4", "a-claro-pt.mp4"]]) {
      expect(() => parseVideoSet(names)).toThrow(/mesmo vídeo/);
    }
    expect(() => parseVideoSet(["a.webm"])).toThrow(/não é um vídeo MP4/);
  });
});
