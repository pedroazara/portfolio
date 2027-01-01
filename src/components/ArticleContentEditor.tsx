import React, { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, X, Loader2, Search, Columns2, Play, AlertTriangle, Workflow } from "lucide-react";
import { StoredImage, listImages, saveImage, saveVideo, deleteImage, fileNameOf, joinPath, GENERAL_FOLDER, isPdfRef } from "../utils/imageDb";
import { buildVideoPath, isVideoRef, parseVideoPath, parseVideoSet, videoVariantPaths } from "../utils/videoVariants";
import { processImagePreservingFormat } from "../utils/imageOptimizer";
import { Language } from "../lib/translations";
import { isDevPreview } from "../lib/devPreview";
import MarkdownHighlight, { EDITOR_TEXT_CLASS } from "./MarkdownHighlight";
import MarkdownRenderer from "./MarkdownRenderer";
import { scrollTextareaToLine, offsetOfLine, rectAtOffset } from "../utils/editTarget";
import { bakePythonBlocks, bakeSinglePythonBlock, findPythonBlockLines } from "../lib/pyBake";

interface ArticleContentEditorProps {
  value: string;
  onChange: (newValue: string) => void;
  label: string;
  placeholder?: string;
  helpText?: string;
  language?: Language;
  articleTitle?: string;
  required?: boolean;
  rows?: number;
  /**
   * Linha em que abrir o campo, vinda de quem clicou "Editar" durante a
   * leitura. Vale uma vez por chegada: reposicionar o cursor a cada digitação
   * seria brigar com quem está escrevendo.
   */
  focusLine?: number;
  /**
   * Barra do painel: o editor entra na barra única de quem o usa (Rascunhos).
   * `toolbarStart` vai à esquerda, `toolbarEnd` depois de Imagem e
   * Fluxograma; a prévia ao lado é controlada por `sideBySide` e o contador
   * de caracteres some.
   */
  toolbar?: { start?: React.ReactNode; end?: React.ReactNode; sideBySide: boolean };
}

/** O mesmo teto do MCP (mcp/core/images.ts). */
const MAX_VIDEO_BYTES = 20 * 1024 * 1024;

/** Imagens já referenciadas no texto, para a lista de remoção. */
function findEmbeddedImages(markdown: string) {
  const regex = /!\[([^\]]*)\]\((db:[^)]+|https?:[^)]+|data:image[^)]+)\)/g;
  const found: { alt: string; src: string; fullMatch: string }[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown || "")) !== null) {
    found.push({ alt: match[1], src: match[2], fullMatch: match[0] });
  }
  return found;
}

/** Nome de arquivo seguro derivado do título do artigo. */
function slugify(text: string, max = 20): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max);
}

/**
 * Editor do corpo do artigo.
 *
 * Uma porta de entrada para imagens: o botão "Imagem", que abre o mesmo painel
 * para enviar um arquivo novo ou escolher um já salvo. Colar e arrastar
 * continuam funcionando — são atalhos invisíveis, anunciados uma única vez no
 * texto de exemplo.
 *
 * A versão anterior tinha cinco caminhos para a mesma ação (botão de envio,
 * alternador do banco, selo de Ctrl+V, arrastar e um segundo botão no estado
 * vazio), repetia o aviso do Ctrl+V em quatro lugares e renderizava as imagens
 * três vezes: galeria de anexadas, modal de ampliar e a pré-visualização que a
 * própria página já mostra ao lado.
 */
export default function ArticleContentEditor({
  value,
  onChange,
  label,
  placeholder = "Escreva em Markdown. Cole (Ctrl+V) ou arraste imagens para inseri-las aqui.",
  helpText,
  language = "pt",
  articleTitle = "artigo",
  required = false,
  rows = 12,
  focusLine,
  toolbar,
}: ArticleContentEditorProps) {
  const [isBusy, setIsBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [isPicking, setIsPicking] = useState(false);
  const [images, setImages] = useState<StoredImage[]>([]);
  const [search, setSearch] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [ownPreview, setShowPreview] = useState(false);
  const showPreview = toolbar ? toolbar.sideBySide : ownPreview;
  // No painel os botões seguem o botão do painel; no editor de post, o de sempre.
  const toolClass = (base: string) => (toolbar ? "pn-button" : base);
  const [isBaking, setIsBaking] = useState(false);
  const [runningLine, setRunningLine] = useState<number | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);

  /**
   * Ajusta a altura do campo ao conteúdo.
   *
   * Sem rolagem interna, o textarea não reserva espaço para a barra e as duas
   * camadas ficam com a mesma largura útil — condição para as linhas quebrarem
   * nos mesmos pontos. Também dispensa sincronizar posições de rolagem.
   */
  const fitHeight = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  };

  // Reajusta quando o texto muda por fora (troca de idioma, imagem inserida).
  useEffect(fitHeight, [value]);

  const [pyButtonTops, setPyButtonTops] = useState<Map<number, number>>(new Map());

  /**
   * Posição (em px, relativa à caixa do texto) de cada bloco ```python — é
   * onde o botão de rodar aquele bloco flutua, colado à linha certa mesmo com
   * quebra automática. Reaproveita a mesma camada de destaque que já espelha
   * o textarea caractere a caractere (ver `MarkdownHighlight`): um `Range`
   * sobre ela acerta a posição mesmo quando uma linha longa quebra em duas.
   */
  const measurePyButtons = useCallback(() => {
    const layer = highlightRef.current;
    const container = layer?.parentElement as HTMLElement | null;
    const lines = findPythonBlockLines(value);
    if (!layer || !container || lines.length === 0) {
      setPyButtonTops(new Map());
      return;
    }
    const containerTop = container.getBoundingClientRect().top;
    const next = new Map<number, number>();
    for (const line of lines) {
      const rect = rectAtOffset(layer, offsetOfLine(value, line));
      if (rect) next.set(line, rect.top - containerTop);
    }
    setPyButtonTops(next);
  }, [value]);

  // Espera o quadro seguinte: a altura do campo (efeito acima) e a quebra de
  // linha da camada de destaque precisam estar assentadas antes de medir.
  useEffect(() => {
    const frame = requestAnimationFrame(measurePyButtons);
    return () => cancelAnimationFrame(frame);
  }, [measurePyButtons]);

  // A largura do campo muda a quebra de linha (e por tabela a posição de
  // cada bloco) sem que o texto em si mude — redimensionar a janela, por
  // exemplo.
  useEffect(() => {
    const container = highlightRef.current?.parentElement;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measurePyButtons());
    observer.observe(container);
    return () => observer.disconnect();
  }, [measurePyButtons]);

  /**
   * Abre o campo na linha que estava sendo lida.
   *
   * Espera o texto chegar — em artigo carregado da nuvem, o primeiro render
   * vem vazio — e o quadro seguinte, para medir depois que `fitHeight` deu ao
   * campo a altura final. `atendido` garante uma única ida: passado o pulo, a
   * rolagem volta a ser de quem escreve.
   */
  const atendidoRef = useRef<number | null>(null);

  useEffect(() => {
    if (!focusLine || !value || atendidoRef.current === focusLine) return;

    const quadro = requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      atendidoRef.current = focusLine;
      scrollTextareaToLine(textarea, focusLine, highlightRef.current);
    });

    return () => cancelAnimationFrame(quadro);
  }, [focusLine, value]);

  const embedded = findEmbeddedImages(value);

  const loadImages = useCallback(async () => {
    try {
      setImages(await listImages(undefined, { includeVideos: true }));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    if (isPicking) loadImages();
  }, [isPicking, loadImages]);

  /** Insere um bloco na posição do cursor, separado do texto em volta. */
  const insertAtCursor = (tag: string) => {
    const textarea = textareaRef.current;
    const current = value || "";
    const start = textarea ? textarea.selectionStart : current.length;
    const end = textarea ? textarea.selectionEnd : current.length;

    onChange(current.slice(0, start) + tag + current.slice(end));

    // Devolve o cursor para depois do bloco inserido.
    setTimeout(() => {
      if (!textarea) return;
      textarea.focus();
      const pos = start + tag.length;
      textarea.setSelectionRange(pos, pos);
    }, 50);
  };

  const insertImage = (src: string, alt: string) => insertAtCursor(`\n\n![${alt}](${src})\n\n`);

  /** Modelo de fluxograma — a sintaxe completa está em `utils/fluxograma`. */
  const insertFlow = () =>
    insertAtCursor(
      language === "en"
        ? "\n\n```fluxo\nFirst step (detail)\n↓\nSecond step | side note\n↓ arrow label\nResult\n```\n\n"
        : "\n\n```fluxo\nPrimeiro passo (detalhe)\n↓\nSegundo passo | nota ao lado\n↓ rótulo da seta\nResultado\n```\n\n"
    );

  const uploadAndInsert = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setStatus(language === "en" ? "Images only." : "Apenas arquivos de imagem.");
      return;
    }

    setIsBusy(true);
    setStatus("");

    try {
      const processed = await processImagePreservingFormat(file);
      const alt = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

      // Modo de teste: sem sessão o Storage recusaria; a imagem fica embutida.
      if (isDevPreview()) {
        insertImage(processed.dataUrl, alt);
        setIsPicking(false);
        return;
      }

      const name = `${slugify(articleTitle) || "img"}-${Date.now().toString().slice(-6)}.${processed.extension}`;
      const path = joinPath(GENERAL_FOLDER, name);

      await saveImage(path, processed.dataUrl, processed.size);
      insertImage(`db:${path}`, alt);
      setIsPicking(false);
    } catch (err) {
      setStatus(
        `${language === "en" ? "Upload failed" : "Falha ao enviar"}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    } finally {
      setIsBusy(false);
    }
  };

  /**
   * Envia um vídeo, ou de uma vez todas as versões dele (claro/escuro, pt/en),
   * e insere uma única referência: o player escolhe a versão na leitura.
   */
  const uploadVideos = async (files: File[]) => {
    setIsBusy(true);
    setStatus("");
    const sent: string[] = [];
    try {
      if (isDevPreview()) {
        throw new Error(language === "en" ? "test mode does not store videos." : "o modo de teste não guarda vídeos.");
      }
      const parts = parseVideoSet(files.map((file) => file.name));
      const heavy = files.find((file) => file.size > MAX_VIDEO_BYTES);
      if (heavy) throw new Error(`"${heavy.name}" ${language === "en" ? "is over" : "passa de"} 20 MB.`);

      // O carimbo vai antes do sufixo e é o mesmo para todas: é pelo nome comum
      // que o player encontra as outras versões.
      const stamp = Date.now().toString().slice(-6);
      const base = joinPath(GENERAL_FOLDER, `${slugify(parts[0].base, 40) || "video"}-${stamp}`);
      for (const [i, file] of files.entries()) {
        const path = buildVideoPath({ ...parts[i], base });
        await saveVideo(path, file);
        sent.push(path);
      }
      insertImage(`db:${sent[0]}`, parts[0].base.replace(/[-_]/g, " "));
      setIsPicking(false);
    } catch (err) {
      // Um conjunto pela metade ficaria no banco sem ninguém apontando para ele.
      await Promise.all(sent.map((path) => deleteImage(path).catch(() => undefined)));
      setStatus(
        `${language === "en" ? "Upload failed" : "Falha ao enviar"}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    } finally {
      setIsBusy(false);
    }
  };

  const uploadFiles = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.some((file) => file.type.startsWith("video/"))) uploadVideos(files);
    else if (files[0]) uploadAndInsert(files[0]);
  };

  /** Sobe uma figura gerada por um bloco Python para o banco de imagens do artigo. */
  const uploadPlotImage = async (dataUrl: string, i: number) => {
    if (isDevPreview()) return dataUrl;
    const name = `${slugify(articleTitle) || "grafico"}-${Date.now().toString().slice(-6)}-${i}.png`;
    const path = joinPath(GENERAL_FOLDER, name);
    await saveImage(path, dataUrl, 0);
    return `db:${path}`;
  };

  /**
   * Executa cada bloco ```python do texto (via Pyodide, no navegador de quem
   * escreve) e grava a saída — texto e gráficos — junto ao Markdown, como
   * `PyBlocks.tsx` espera. Gráficos vão para o mesmo banco de imagens das
   * demais figuras do artigo; sem sessão na nuvem (modo de teste), ficam
   * embutidos como o resto das imagens nesse modo.
   */
  const handleBakePython = async () => {
    setIsBaking(true);
    setStatus("");
    try {
      const baked = await bakePythonBlocks(value, { onProgress: setStatus, uploadImage: uploadPlotImage });
      onChange(baked);
      setStatus("");
    } catch (err) {
      setStatus(
        `${language === "en" ? "Failed to run" : "Falha ao executar"}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    } finally {
      setIsBaking(false);
    }
  };

  /**
   * Roda só o bloco que começa na linha `line` — chamado pelo botão de rodar
   * de um `PyCodeBlock` na prévia. Não mexe na saída dos demais blocos, então
   * não gera imagem nova para quem já estava certo.
   */
  const handleRunSingleBlock = useCallback(
    async (line: number) => {
      setRunningLine(line);
      setStatus("");
      try {
        const baked = await bakeSinglePythonBlock(value, line, { onProgress: setStatus, uploadImage: uploadPlotImage });
        onChange(baked);
        setStatus("");
      } catch (err) {
        setStatus(
          `${language === "en" ? "Failed to run" : "Falha ao executar"}: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      } finally {
        setRunningLine(null);
      }
    },
    [value, articleTitle, language, onChange]
  );

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const file =
      Array.from(e.clipboardData?.files || []).find((f) => f.type.startsWith("image/")) ||
      Array.from(e.clipboardData?.items || [])
        .find((i) => i.type.startsWith("image"))
        ?.getAsFile();

    if (!file) return;
    e.preventDefault();
    uploadAndInsert(file);
  };

  const removeFromText = (fullMatch: string) => {
    onChange((value || "").replace(fullMatch, "").replace(/\n{3,}/g, "\n\n"));
  };

  const pythonBlockCount = findPythonBlockLines(value).length;
  const isRunningPython = isBaking || runningLine !== null;

  // Um PDF não é algo que a marcação `![]()` consiga embutir no corpo do
  // artigo — este seletor é só para imagens que entram inline no texto.
  // Das versões de um vídeo, só a primeira aparece: inserir uma já traz as outras.
  const seenVideos = new Set<string>();
  const pickable = images.filter((img) => {
    if (isPdfRef(img.name)) return false;
    if (!isVideoRef(img.name)) return true;
    const key = videoVariantPaths(img.name)[0];
    if (seenVideos.has(key)) return false;
    seenVideos.add(key);
    return true;
  });
  const visibleImages = search
    ? pickable.filter((img) => img.name.toLowerCase().includes(search.toLowerCase()))
    : pickable;

  return (
    <div className="space-y-2 font-sans">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/mp4"
        multiple
        className="hidden"
        onChange={(e) => {
          uploadFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Cabeçalho: rótulo (quando houver) e a única ação de imagem */}
      <div className={toolbar ? "pn-editor-bar" : "flex items-end justify-between gap-2"}>
        {toolbar?.start}
        <div className={toolbar && !label && !helpText ? "hidden" : undefined}>
          {label && (
            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {label} {required && "*"}
            </label>
          )}
          {helpText && <p className="text-[11px] text-slate-500">{helpText}</p>}
        </div>

        <div className={toolbar ? "pn-editor-tools" : "flex shrink-0 flex-wrap items-center gap-1.5"}>
          {pythonBlockCount > 0 && (
            <>
              <button
                type="button"
                onClick={handleBakePython}
                disabled={isBaking || runningLine !== null}
                title={
                  language === "en"
                    ? "Runs the Python blocks and writes their output into the text, in order"
                    : "Executa os blocos Python, em ordem, e grava a saída de cada um no texto"
                }
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isBaking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                {language === "en" ? "Run Python" : "Executar Python"}
                <span className="rounded-full bg-white/20 px-1.5 py-px text-[10px]">{pythonBlockCount}</span>
              </button>
              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
            </>
          )}

          {!toolbar && <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            aria-pressed={showPreview}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              showPreview
                ? "border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-400"
                : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            {language === "en" ? "Preview" : "Prévia ao lado"}
          </button>}

          <button
            type="button"
            onClick={() => setIsPicking(true)}
            disabled={isBusy}
            className={toolClass("flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800")}
          >
            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
            {language === "en" ? "Image" : "Imagem"}
          </button>

          <button
            type="button"
            onClick={insertFlow}
            title={language === "en" ? "Insert flowchart" : "Inserir fluxograma"}
            className={toolClass("flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800")}
          >
            <Workflow className="h-3.5 w-3.5" />
            {language === "en" ? "Flowchart" : "Fluxograma"}
          </button>
          {toolbar?.end}
        </div>
      </div>

      {/* Com prévia ligada, o texto vai para a coluna esquerda e o resultado
          renderizado acompanha ao lado, rolando junto — sem precisar trocar de
          aba para saber como o Markdown vai ficar. Em telas estreitas as duas
          colunas empilham, porque lado a lado não caberia. */}
      <div className={showPreview ? "grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start" : ""}>

      {/* Área de escrita. Arrastar e colar inserem imagens sem interface extra. */}
      <div
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          uploadFiles(e.dataTransfer.files);
        }}
        className="relative"
      >
        <div
          className={`relative overflow-hidden rounded-xl border bg-white transition-colors focus-within:border-indigo-500 dark:bg-slate-900 ${
            isDragging ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200 dark:border-slate-800"
          }`}
        >
          <MarkdownHighlight ref={highlightRef} value={value} />

          {/* Texto transparente: o que se enxerga é a camada acima. O cursor e a
              seleção continuam sendo os nativos do textarea. Fica só-leitura
              enquanto "Executar Python" roda — editar nesse meio-tempo faria o
              resultado do bake sobrescrever o que acabou de ser digitado. */}
          <textarea
            ref={textareaRef}
            required={required}
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={handlePaste}
            placeholder={placeholder}
            spellCheck={false}
            readOnly={isRunningPython}
            className={`relative block w-full resize-none overflow-hidden bg-transparent text-transparent caret-slate-800 placeholder:text-slate-500 focus:outline-hidden dark:caret-white ${EDITOR_TEXT_CLASS}`}
          />

          {/* Um botão por bloco ```python, colado à linha onde ele começa —
              roda só aquele bloco, sem mexer na saída dos demais. */}
          {Array.from(pyButtonTops.entries()).map(([line, top]) => {
            const isThisRunning = runningLine === line;
            return (
              <button
                key={line}
                type="button"
                onClick={() => handleRunSingleBlock(line)}
                disabled={isRunningPython}
                title={language === "en" ? "Run this block" : "Executar este bloco"}
                aria-label={language === "en" ? "Run this block" : "Executar este bloco"}
                style={{ top: `${top + 6}px` }}
                className="absolute right-2 z-10 flex h-5 w-5 items-center justify-center rounded-md bg-emerald-600 text-white shadow-sm transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isThisRunning ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-2.5 w-2.5" />}
              </button>
            );
          })}

          {isRunningPython && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/85 text-center backdrop-blur-[1px] dark:bg-slate-900/85">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
              <p className="max-w-xs px-4 text-xs font-semibold text-slate-700 dark:text-slate-300">
                {status || (language === "en" ? "Running Python…" : "Executando Python…")}
              </p>
            </div>
          )}
        </div>

        {!toolbar && (
          <span className="pointer-events-none absolute bottom-2.5 right-3 font-mono text-[10px] text-slate-400 dark:text-slate-500">
            {value.length}
          </span>
        )}
      </div>

      {showPreview && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:max-h-[32rem] lg:overflow-y-auto">
          {value.trim() ? (
            <MarkdownRenderer content={value} className="max-w-none text-sm text-slate-600 dark:text-slate-300" />
          ) : (
            <p className="text-xs text-slate-400 dark:text-slate-600">
              {language === "en" ? "The preview appears as you write." : "A prévia aparece conforme você escreve."}
            </p>
          )}
        </div>
      )}

      </div>

      {/* Enquanto roda, o status já aparece no overlay sobre o texto — aqui só
          sobra o que vem depois: uma falha (de upload ou de execução). */}
      {status && !isRunningPython && (
        <div className="flex items-start gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 dark:bg-rose-950/30 dark:text-rose-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />
          <span>{status}</span>
        </div>
      )}

      {/* Imagens no texto: só o suficiente para removê-las. O conteúdo em si
          aparece na pré-visualização ao lado. */}
      {embedded.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
            {language === "en" ? "In text:" : "No texto:"}
          </span>
          {embedded.map((img, idx) => (
            <span
              key={idx}
              className="inline-flex max-w-[14rem] items-center gap-1 rounded-md border border-slate-200 bg-slate-50 py-0.5 pl-2 pr-0.5 font-mono text-[10px] text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
            >
              <span className="truncate" title={img.src}>
                {img.src.startsWith("db:") ? fileNameOf(img.src.slice(3)) : img.alt || "imagem"}
              </span>
              <button
                type="button"
                onClick={() => removeFromText(img.fullMatch)}
                aria-label={language === "en" ? "Remove from text" : "Remover do texto"}
                className="rounded p-0.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Painel único: enviar nova ou escolher uma salva */}
      {isPicking && (
        <div
          className="fixed inset-0 z-100 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={language === "en" ? "Insert image" : "Inserir imagem"}
        >
          <div className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {language === "en" ? "Insert image" : "Inserir imagem"}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isBusy}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
                >
                  {language === "en" ? "Upload new" : "Enviar nova"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsPicking(false)}
                  aria-label={language === "en" ? "Close" : "Fechar"}
                  className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* A busca só aparece quando a lista é grande o bastante para exigi-la. */}
            {images.length > 12 && (
              <div className="relative border-b border-slate-200 px-5 py-2.5 dark:border-slate-800">
                <Search className="absolute left-7 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={language === "en" ? "Search…" : "Buscar…"}
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                />
              </div>
            )}

            <div className="grid flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto p-5 sm:grid-cols-3">
              {visibleImages.length === 0 && (
                <p className="col-span-full py-8 text-center text-xs text-slate-500">
                  {language === "en" ? "No saved images yet." : "Nenhuma imagem salva ainda."}
                </p>
              )}
              {visibleImages.map((img) => (
                <button
                  key={img.name}
                  type="button"
                  onClick={() => {
                    insertImage(`db:${img.name}`, (parseVideoPath(fileNameOf(img.name))?.base ?? fileNameOf(img.name)).replace(/\.[^.]+$/, ""));
                    setIsPicking(false);
                  }}
                  className="overflow-hidden rounded-xl border-2 border-transparent text-left transition-all hover:border-indigo-400"
                >
                  <div className="aspect-video w-full overflow-hidden bg-slate-100 dark:bg-slate-950">
                    {isVideoRef(img.name) ? (
                      <video src={img.url} preload="metadata" muted className="h-full w-full object-cover" />
                    ) : (
                      <img src={img.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <span className="block truncate px-1.5 py-1 font-mono text-[10px] text-slate-500">
                    {fileNameOf(img.name)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
