import { expect, it } from "vitest";
import { blockFrom, postMarkdown } from "../projectPost";

it("o post sai por seção, na ordem do site, sem as vazias", () => {
  const entry = { id: "u", body: "Laser verde.", kind: "decision" as const, resolved: false, created_at: "" };
  const blocks = [
    blockFrom({ ...entry, id: "r", body: "Deu 1,333.", kind: "progress" }, "1"),
    { id: "2", section: 1, text: "Medir o índice.\n" },
    blockFrom(entry, "3"),
    { id: "4", section: 0, text: "  " },
  ];
  expect(postMarkdown(blocks)).toBe("## Objetivo\n\nMedir o índice.\n\n## O que foi feito\n\nLaser verde.\n\n## Resultados\n\nDeu 1,333.");
  expect(postMarkdown([])).toBe("");
});
