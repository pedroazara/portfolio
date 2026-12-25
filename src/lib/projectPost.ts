import type { WorkspaceProjectUpdate } from "./workspaceProjectsService";

/** As seções de um post do site, na ordem. */
export const POST_SECTIONS = ["Contexto", "Objetivo", "O que foi feito", "Como funciona", "Resultados", "Próximos passos"];

export interface PostBlock {
  id: string;
  section: number;
  text: string;
  /** O registro do caderno de onde veio; o texto é uma cópia. */
  from?: string;
}

/** Uma decisão conta o que foi feito; o resto entra em Resultados. Ele troca a seção depois, se quiser. */
export function blockFrom(entry: WorkspaceProjectUpdate, id: string): PostBlock {
  return { id, section: entry.kind === "progress" ? 4 : 2, text: entry.body, from: entry.id };
}

/** O texto do rascunho: só as seções que têm algo escrito. */
export function postMarkdown(blocks: PostBlock[]): string {
  return POST_SECTIONS.map((title, section) => {
    const texts = blocks.filter((block) => block.section === section && block.text.trim()).map((block) => block.text.trim());
    return texts.length ? `## ${title}\n\n${texts.join("\n\n")}` : "";
  })
    .filter(Boolean)
    .join("\n\n");
}
