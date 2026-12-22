import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Edit2, Trash2 } from "lucide-react";
import { BlogPost } from "../types";
import { Language } from "../lib/translations";
import { localePath } from "../lib/routes";
import { slugOf } from "../utils/slug";
import { estimateReadTime } from "../utils/readTime";
import { formatPostDate } from "../utils/postDate";
import { useExpansao } from "../hooks/useExpansao";
import LocalImage from "./LocalImage";
import "./blogCard.css";

interface BlogCardProps {
  post: BlogPost;
  category: string;
  language: Language;
  isEditMode: boolean;
  dragHandle?: React.ReactNode;
  onOpen?: () => void;
  onEdit: (event: React.MouseEvent) => void;
  onDelete: (event: React.MouseEvent) => void;
}

/**
 * Um artigo na listagem do blog: entrada de índice, não cartão de vitrine.
 * Data e assunto em cima, título e resumo no corpo, e a capa pequena ao lado
 * quando existe; a escolha é feita pelo título. No hover (ou foco por teclado)
 * a entrada se expande e mostra o resumo inteiro.
 */
export default function BlogCard({ post, category, language, isEditMode, dragHandle, onOpen, onEdit, onDelete }: BlogCardProps) {
  const isEn = language === "en";
  const title = (isEn && post.titleEn) || post.title;
  const summary = (isEn && post.summaryEn) || post.summary;
  const content = (isEn && post.contentEn) || post.content;
  const headingId = React.useId();
  const { raizRef, textoRef, montado, medidas, aberto, eventos } = useExpansao(summary);

  return (
    <article
      ref={raizRef}
      aria-labelledby={headingId}
      data-montado={montado || undefined}
      data-aberto={aberto || undefined}
      className="blog-entry relative min-w-0"
      style={medidas ? { height: medidas.cartao } : undefined}
      {...eventos}
    >
      <div className="relative isolate grid min-w-0 gap-5 py-8 sm:grid-cols-[minmax(0,1fr)_8.5rem] sm:gap-8">
      <div className="blog-entry-painel" aria-hidden="true">
        <div className="blog-entry-luz" />
        <svg className="blog-entry-contorno">
          <rect className="blog-entry-traco" width="100%" height="100%" rx="18" pathLength={1} />
          <rect className="blog-entry-cometa" width="100%" height="100%" rx="18" pathLength={1} />
        </svg>
      </div>
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-tinta-fraca">
          {post.date && <time dateTime={post.date}>{formatPostDate(post.date, language, "long")}</time>}
          {post.date && category && <span aria-hidden="true">·</span>}
          {category && <span className="break-words">{category}</span>}
          {post.draft && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">{isEn ? "Draft" : "Rascunho"}</span>}
        </div>

        <h2 id={headingId} className="break-words font-serif text-2xl font-bold leading-snug tracking-tight text-tinta">
          <Link
            to={localePath(`/blog/${encodeURIComponent(slugOf(post))}`, language)}
            onClick={event => {
              if (onOpen && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0) {
                event.preventDefault();
                onOpen();
              }
            }}
            className="blog-entry-titulo after:absolute after:inset-0 after:content-['']"
          >{title}</Link>
        </h2>

        {summary && (
          <p
            ref={textoRef}
            className={`blog-entry-resumo mt-2.5 break-words font-serif text-[1.0625rem] leading-relaxed text-tinta-suave ${montado ? "" : "line-clamp-3"}`}
            style={medidas ? { height: aberto ? medidas.textoAberto : medidas.textoFechado } : undefined}
          >
            {montado ? <Palavras texto={summary} primeiraOculta={medidas?.primeiraOculta} /> : summary}
          </p>
        )}

        <div className="mt-3 flex items-center gap-3 text-[13px] text-tinta-fraca">
          <span>{post.readTime || estimateReadTime(content, language)}</span>
          <span className="blog-entry-ler inline-flex items-center gap-1 font-medium" aria-hidden="true">
            {isEn ? "Read article" : "Ler artigo"}
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
          {isEditMode && <div className="relative z-10 ml-auto flex items-center gap-1">
            {dragHandle}
            <button type="button" onClick={onEdit} aria-label={isEn ? "Edit article" : "Editar Artigo"} className="min-h-9 min-w-9 cursor-pointer rounded-lg p-2 text-tinta-suave transition-colors hover:bg-acento-suave hover:text-acento"><Edit2 className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" onClick={onDelete} aria-label={isEn ? "Delete article" : "Excluir Artigo"} className="min-h-9 min-w-9 cursor-pointer rounded-lg p-2 text-tinta-suave transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
          </div>}
        </div>
      </div>

      {post.imageUrl && (
        <div className="blog-entry-capa order-first aspect-[16/9] w-full overflow-hidden rounded-md bg-superficie-alta sm:order-none sm:aspect-[4/3] sm:mt-7">
          <LocalImage src={post.imageUrl} alt="" referrerPolicy="no-referrer" sizes="(min-width: 640px) 136px, 90vw" className="h-full w-full object-cover" />
        </div>
      )}
      </div>
    </article>
  );
}

/** Texto separado em palavras; as que estavam cortadas aparecem em sequência. */
function Palavras({ texto, primeiraOculta = Infinity }: { texto: string; primeiraOculta?: number }) {
  const palavras = texto.trim().split(/\s+/);
  // Resumo longo não alonga a animação: o intervalo encolhe para caber em meio segundo.
  const intervalo = Math.min(18, 500 / Math.max(1, palavras.length - primeiraOculta));
  return palavras.map((palavra, i) => {
    const oculta = i >= primeiraOculta;
    return (
      // A chave muda junto com `oculta`: um elemento novo já nasce invisível, em
      // vez de fazer a transição de visível para escondido antes de aparecer.
      <React.Fragment key={oculta ? `oculta-${i}` : i}>
        {i > 0 && " "}
        <span
          data-palavra
          className={oculta ? "blog-entry-palavra" : undefined}
          style={oculta ? { "--atraso": `${Math.round(120 + (i - primeiraOculta) * intervalo)}ms` } as React.CSSProperties : undefined}
        >{palavra}</span>
      </React.Fragment>
    );
  });
}
