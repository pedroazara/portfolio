/**
 * Vídeos próprios do site (animações em MP4) e as versões de cada um.
 *
 * Uma animação tem texto e cor de fundo gravados na imagem, então o mesmo vídeo
 * existe em até quatro arquivos, que só diferem no fim do nome:
 *
 *   soma-de-sincs-claro-pt.mp4    soma-de-sincs-escuro-pt.mp4
 *   soma-de-sincs-claro-en.mp4    soma-de-sincs-escuro-en.mp4
 *
 * O texto cita um arquivo só, qualquer um deles, e o player troca o fim do nome
 * conforme o tema e o idioma. A referência é sempre um arquivo que existe: se a
 * versão pedida faltar, é ela que toca. Vídeo sem esses sufixos tem versão única.
 */

export type VideoTheme = "claro" | "escuro";
export type VideoLanguage = "pt" | "en";

const THEMES: VideoTheme[] = ["claro", "escuro"];
const LANGUAGES: VideoLanguage[] = ["pt", "en"];
const SUFFIX = /(?:-(claro|escuro))?(?:-(pt|en))?\.mp4$/i;

interface VideoParts {
  /** Tudo o que vem antes do sufixo: é o que as versões têm em comum. */
  base: string;
  theme?: VideoTheme;
  language?: VideoLanguage;
}

/** Diz se a referência (`db:`, caminho ou URL) aponta para um vídeo. */
export function isVideoRef(ref: string): boolean {
  return /\.mp4(?:[?#].*)?$/i.test(ref);
}

/** Separa o nome comum do sufixo de versão; `null` se não for um MP4. */
export function parseVideoPath(path: string): VideoParts | null {
  const match = SUFFIX.exec(path);
  if (!match) return null;
  return {
    base: path.slice(0, match.index),
    theme: match[1]?.toLowerCase() as VideoTheme | undefined,
    language: match[2]?.toLowerCase() as VideoLanguage | undefined,
  };
}

/** Monta o caminho de uma versão. Só entram os sufixos informados. */
export function buildVideoPath({ base, theme, language }: VideoParts): string {
  return `${base}${theme ? `-${theme}` : ""}${language ? `-${language}` : ""}.mp4`;
}

/** A versão do vídeo para o tema e o idioma da página. */
export function pickVideoVariant(ref: string, theme: VideoTheme, language: VideoLanguage): string {
  // De um endereço de fora não dá para supor que as outras versões existam.
  const parts = ref.startsWith("db:") ? parseVideoPath(ref) : null;
  if (!parts || (!parts.theme && !parts.language)) return ref;
  return buildVideoPath({
    base: parts.base,
    theme: parts.theme ? theme : undefined,
    language: parts.language ? language : undefined,
  });
}

/** Caminhos possíveis do mesmo vídeo, incluindo o próprio. Vazio se não for vídeo. */
export function videoVariantPaths(path: string): string[] {
  const parts = parseVideoPath(path);
  if (!parts) return [];
  return (parts.theme ? THEMES : [undefined]).flatMap((theme) =>
    (parts.language ? LANGUAGES : [undefined]).map((language) => buildVideoPath({ base: parts.base, theme, language })),
  );
}

/**
 * Confere se os arquivos são versões de um vídeo só e devolve as partes de cada
 * um, na mesma ordem. Lança um erro que diz o que corrigir.
 */
export function parseVideoSet(fileNames: string[]): VideoParts[] {
  const parts = fileNames.map((name) => {
    const parsed = parseVideoPath(name);
    if (!parsed) throw new Error(`"${name}" não é um vídeo MP4.`);
    return parsed;
  });
  const sameSet = parts.every(
    (p) => p.base === parts[0].base && !p.theme === !parts[0].theme && !p.language === !parts[0].language,
  );
  if (!sameSet || new Set(parts.map(buildVideoPath)).size !== parts.length) {
    throw new Error(
      "Envie juntas só as versões de um mesmo vídeo: mesmo nome, terminando em -claro-pt, -escuro-pt, -claro-en ou -escuro-en.",
    );
  }
  return parts;
}
