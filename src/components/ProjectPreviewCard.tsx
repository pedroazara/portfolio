import React from "react";
import { useExpansao } from "../hooks/useExpansao";
import MarkdownRenderer from "./MarkdownRenderer";
import "./projectPreviewCard.css";

interface ProjectPreviewCardProps {
  title: string;
  description: string;
  onOpen: () => void;
  /** Conteúdo do cartão; recebe a descrição pronta para posicionar. */
  children: (description: React.ReactNode) => React.ReactNode;
}

/**
 * Cartão da lista de projetos. No hover (ou foco por teclado) cresce por cima
 * da grade até mostrar a descrição inteira.
 *
 * O <article> guarda o lugar na grade e recebe mouse e foco; quem cresce é o
 * cartão dentro dele, por isso os vizinhos não se mexem.
 */
export default function ProjectPreviewCard({ title, description, onOpen, children }: ProjectPreviewCardProps) {
  const { raizRef, textoRef, montado, medidas, aberto, eventos } = useExpansao(description);

  return (
    <article
      ref={raizRef}
      tabIndex={0}
      role="link"
      aria-label={title}
      data-montado={montado || undefined}
      data-aberto={aberto || undefined}
      onKeyDown={e => { if (e.target === e.currentTarget && e.key === "Enter") { e.preventDefault(); e.currentTarget.click(); } }}
      onClick={onOpen}
      className="projeto-cartao group relative h-full min-w-0 cursor-pointer print-break-inside-avoid"
      style={medidas ? { height: medidas.cartao, "--cresce": `${medidas.textoAberto - medidas.textoFechado}px` } as React.CSSProperties : undefined}
      {...eventos}
    >
      <div className="project-preview relative flex min-h-full min-w-0 flex-col rounded-2xl border border-borda bg-superficie print-border print-shadow-none print-translate-none">
        {children(
          <div
            ref={textoRef}
            className={`projeto-descricao mt-3 mb-6 shrink-0 text-sm leading-relaxed text-tinta-suave font-sans print:line-clamp-none overflow-hidden ${montado ? "" : "line-clamp-3"}`}
            style={medidas ? { height: aberto ? medidas.textoAberto : medidas.textoFechado } : undefined}
          >
            <MarkdownRenderer content={description} className="text-sm leading-relaxed text-tinta-suave font-sans space-y-1" />
          </div>
        )}
      </div>
    </article>
  );
}
