import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import ProjectGallery from "../components/ProjectGallery";
import {
  ArrowLeft, ArrowRight, Edit2, FolderKanban,
  FlaskConical, BookOpen, Layers,
} from "lucide-react";
import { Project, ProjectCategory, BlogPost } from "../types";
import { Language } from "../lib/translations";
import { findBySlug, isOldSlug, slugOf } from "../utils/slug";
import { extractToc } from "../utils/toc";
import MarkdownRenderer from "../components/MarkdownRenderer";
import ProjectCover from "../components/ProjectCover";
import { COVER_ASPECT_CLASS } from "../lib/coverAspect";
import TableOfContents from "../components/TableOfContents";
import ContentUnavailable from "../components/ContentUnavailable";
import FichaProjeto from "../components/FichaProjeto";
import LinksDoProjeto from "../components/LinksDoProjeto";
import ReferenciasSection from "../components/ReferenciasSection";
import CitarBotao from "../components/CitarBotao";
import { extractYear } from "../lib/citation";
import { formatarData, formatarPeriodo } from "../lib/periodo";
import { previaLiberada } from "../lib/previewLink";
import ProgressoLeitura from "../components/ProgressoLeitura";
import { useLocalePath } from "../lib/routes";
import { editTargetFromViewport } from "../utils/editTarget";

/** Só a página do LumeN tem cena 3D; as outras não baixam nada dela. */
const CenaLumen = lazy(() => import("../components/lumen3d/CenaLumen"));

interface ProjectPageProps {
  /** Trecho da URL: o `codigo` ou `id` do projeto. */
  slug: string;
  projects: Project[];
  categories: ProjectCategory[];
  posts: BlogPost[];
  authorName: string;
  isEditMode: boolean;
  canManage?: boolean;
  language: Language;
  /** Se os dados já chegaram, e se a leitura da nuvem falhou. */
  isDataLoaded?: boolean;
  loadFailed?: boolean;
  /** Chave de prévia vinda da URL, que revela um rascunho específico. */
  chavePrevia?: string | null;
}

/**
 * Página de leitura de um projeto.
 *
 * Segue o mesmo desenho da página de artigo do blog — capa, selos, título,
 * metadados e corpo em Markdown numa coluna de leitura — e acrescenta as três
 * navegações: sumário à esquerda, lista de projetos à direita e anterior/próximo
 * ao pé da página.
 */
export default function ProjectPage({
  slug,
  projects,
  categories,
  posts,
  authorName,
  isEditMode,
  canManage = false,
  language,
  isDataLoaded = true,
  loadFailed = false,
  chavePrevia = null,
}: ProjectPageProps) {
  const navigate = useNavigate();
  const lp = useLocalePath();
  const location = useLocation();
  const listSearch = typeof location.state?.projectListSearch === "string" && location.state.projectListSearch.startsWith("?") ? location.state.projectListSearch : "";
  const leituraRef = useRef<HTMLDivElement>(null);

  const topoRef = useRef<HTMLDivElement>(null);
  const [cenaFalhou, setCenaFalhou] = useState(false);

  const project = findBySlug(projects, slug);

  useEffect(() => {
    if (!window.location.hash) window.scrollTo({ top: 0, behavior: "auto" });
  }, [slug]);

  /**
   * Chegou por um endereço antigo: troca pela URL de hoje.
   *
   * `replace` para o botão "voltar" não cair no endereço antigo e refazer o
   * salto, e para os buscadores registrarem um endereço só.
   */
  useEffect(() => {
    if (project && isOldSlug(project, slug)) {
      navigate(lp(`/projetos/${slugOf(project)}`), { replace: true });
    }
  }, [project, slug, navigate, lp]);

  // Rascunhos só existem para quem edita; para o público, a resposta é a mesma
  // de um projeto inexistente, para não confirmar que ele existe.
  const isMissing =
    !project || (project.draft && !isEditMode && !previaLiberada(project, chavePrevia));

  const visibleProjects = useMemo(
    () => projects.filter((p) => !p.draft || isEditMode),
    [projects, isEditMode]
  );

  const body = useMemo(() => {
    if (!project) return "";
    const detailed = (language === "en" && project.detailedDescriptionEn)
      ? project.detailedDescriptionEn
      : project.detailedDescription;
    const description = (language === "en" && project.descriptionEn)
      ? project.descriptionEn
      : project.description;
    return detailed || description || "";
  }, [project, language]);

  const toc = useMemo(() => extractToc(body), [body]);

  // Projeto ausente pode ser link errado — ou dado que ainda não chegou.
  if (isMissing && (!isDataLoaded || loadFailed)) {
    return <ContentUnavailable state={loadFailed ? "failed" : "loading"} language={language} />;
  }

  if (isMissing) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-borda-suave bg-superficie p-10 text-center">
        <FolderKanban className="mx-auto mb-3 h-10 w-10 text-tinta-fraca" />
        <h1 className="font-display text-lg font-bold text-tinta">
          {language === "en" ? "Project not found" : "Projeto não encontrado"}
        </h1>
        <p className="mt-1 text-sm text-tinta-suave">
          {language === "en"
            ? "It may have been deleted, or the link is wrong."
            : "Ele pode ter sido excluído, ou o link está errado."}
        </p>
        <Link
          to={lp("/projetos") + listSearch}
          className="mt-5 inline-block rounded-xl bg-acento-solido px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-acento-solido-hover"
        >
          {language === "en" ? "Back to projects" : "Voltar aos projetos"}
        </Link>
      </div>
    );
  }

  const title = (language === "en" && project.titleEn) ? project.titleEn : project.title;
  // A cena 3D entra no lugar da capa. Se o navegador não der conta, a capa volta.
  const temCena = slugOf(project) === "lumen" && !cenaFalhou;
  const hasCover = !temCena && Boolean(project.imageUrl || project.coverPack?.card);
  const summary = (language === "en" && project.descriptionEn) ? project.descriptionEn : project.description;
  const relevance = (language === "en" && project.scientificRelevanceEn)
    ? project.scientificRelevanceEn
    : project.scientificRelevance;

  const isInProgress =
    Boolean(project.emAndamento) ||
    project.status === "Em andamento" ||
    project.status === "In Progress";
  const isPlanned =
    !isInProgress &&
    (Boolean(project.emPlanejamento) ||
      project.status === "Em planejamento" ||
      project.status === "Planning");
  const isConcluded = Boolean(project.status) && !isInProgress && !isPlanned;

  const projCatIds = project.categoryIds && project.categoryIds.length > 0
    ? project.categoryIds
    : (project.categoryId ? [project.categoryId] : []);
  const projCategories = categories.filter((c) => projCatIds.includes(c.id));

  const gallery = (project.galleryImages || project.images || []).filter(Boolean) as string[];

  // Artigos do blog que referenciam este projeto, pelo código ou pelo id.
  const relatedPosts = posts.filter(
    (p) =>
      (!p.draft || isEditMode) &&
      (p.projetos || []).some((code) => code === project.codigo || code === project.id)
  );

  // Estimativa de leitura a partir do corpo, como no blog.
  const words = `${title} ${summary} ${body}`.trim().split(/\s+/).length;
  const readMinutes = Math.max(1, Math.ceil(words / 180));

  /**
   * O período como se lê, não como se guarda.
   *
   * A data vem em ISO ("2026-06") e saía assim na tela — agora passa pelo
   * mesmo formatador das seções do currículo, que devolve "jun 2026". Um
   * período escrito à mão (texto livre) é respeitado como veio.
   */
  const periodLabel = (() => {
    if (!project.periodo) return null;
    if (typeof project.periodo === "string") return project.periodo;

    const { inicio, fim } = project.periodo;
    if (!inicio) return null;

    // Sem data de fim, "Presente" contradiria o selo de concluído.
    if (!fim && isConcluded) {
      return `${language === "en" ? "Started in" : "Início em"} ${formatarData(inicio, language)}`;
    }
    return formatarPeriodo(inicio, fim, !fim, language);
  })();

  const currentIndex = visibleProjects.findIndex((p) => p.id === project.id);
  const previousProject = currentIndex > 0 ? visibleProjects[currentIndex - 1] : null;
  const nextProject =
    currentIndex >= 0 && currentIndex < visibleProjects.length - 1
      ? visibleProjects[currentIndex + 1]
      : null;

  // O que a barra de progresso mede: da capa ao fim do corpo, sem contar
  // galeria, relevância científica, artigos relacionados e navegação.

  const citationSource = {
    title,
    authorName,
    year: extractYear(
      typeof project.periodo === "string" ? project.periodo : (project.periodo?.fim || project.periodo?.inicio)
    ),
    siteName: language === "en" ? `${authorName}'s Projects` : `Projetos de ${authorName}`,
    url: `${window.location.origin}${lp(`/project/${slugOf(project)}`)}`,
  };

  const barra = (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 no-print">
      <Link
        to={lp("/projetos") + listSearch}
        className="flex items-center gap-1.5 rounded-xl border border-borda px-3 py-2 text-xs font-semibold text-tinta-suave transition-colors hover:bg-superficie-alta"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {language === "en" ? "All projects" : "Todos os projetos"}
      </Link>

      <div className="flex flex-wrap items-center gap-2">
        <CitarBotao source={citationSource} shareUrl={citationSource.url} language={language} />

        {canManage && (
          <Link
            to={`${lp("/admin/painel/projetos")}?portfolio=${encodeURIComponent(project.id)}`}
            className="flex items-center gap-1.5 rounded-xl border border-borda px-3 py-2 text-xs font-semibold text-acento-tinta transition-colors hover:bg-acento-suave"
          >
            <FolderKanban className="h-3.5 w-3.5" />
            {language === "en" ? "Track project" : "Acompanhar projeto"}
          </Link>
        )}

        {isEditMode && (
          <button
            type="button"
            // O alvo leva o editor ao trecho que estava na tela.
            onClick={() =>
              navigate(`/admin/projetos/${encodeURIComponent(slugOf(project))}`, {
                state: { editTarget: editTargetFromViewport() },
              })
            }
            className="flex items-center gap-1.5 rounded-xl bg-acento-solido px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-acento-solido-hover"
          >
            <Edit2 className="h-3.5 w-3.5" />
            {language === "en" ? "Edit" : "Editar"}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
    {/* Com a cena, a barra fica acima dela: abaixo, só apareceria depois de muita rolagem. */}
    {temCena && (
      <div ref={topoRef}>
        {barra}
        <Suspense fallback={<div className="min-h-screen" />}>
          <CenaLumen
            language={language}
            onFalha={() => setCenaFalhou(true)}
            topoRef={topoRef}
            leituraRef={leituraRef}
          />
        </Suspense>
      </div>
    )}
    {/* Duas colunas em telas largas: sumário | leitura. Sem largura máxima
        própria — usa todo o espaço que `<main>` já reserva, em vez de abrir
        mais uma margem centralizada por cima da que a página já tem.
        Abaixo de `xl` o sumário some e sobra só a coluna de leitura. */}
    <div className="grid grid-cols-1 gap-10 xl:grid-cols-[13rem_minmax(0,1fr)]">
      {/* Sumário (esquerda) */}
      <aside className="min-w-0">
        <TableOfContents entries={toc} language={language} />
      </aside>

      <article className="min-w-0">
        <ProgressoLeitura targetRef={leituraRef} />

        {!temCena && barra}

        {/* Da abertura ao fim do corpo: o que a barra de progresso mede. */}
        <div ref={leituraRef} tabIndex={temCena ? -1 : undefined} className="scroll-mt-20 outline-none">

        {/* Abertura.

            A capa continua um bloco só dela: as capas aqui são logotipos e
            diagramas sobre fundo claro, e escrever o título por cima brigaria
            com o desenho. O painel sobe sobre a borda de baixo da imagem — o
            bastante para os dois lerem como uma peça, sem disputar espaço. */}
        {hasCover && (
          <div className={`relative w-full overflow-hidden rounded-3xl bg-superficie-alta ${COVER_ASPECT_CLASS}`}>
            <ProjectCover
              project={project}
              slot="hero"
              alt={title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        )}

        <div
          className={`relative rounded-3xl border border-borda-suave bg-superficie p-6 shadow-sm sm:p-8 print:mt-0 print:border-0 print:p-0 print:shadow-none ${
            hasCover ? "-mt-10 sm:-mt-14" : "mt-0"
          }`}
        >
          {(project.draft || projCategories.length > 0) && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {project.draft && (
                <span className="rounded-full bg-amber-100 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  {language === "en" ? "Draft" : "Rascunho"}
                </span>
              )}
              {projCategories.map((cat) => (
                <span
                  key={cat.id}
                  className="inline-flex items-center gap-1 rounded-full bg-acento-suave px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-acento-tinta"
                >
                  <Layers className="h-3 w-3" />
                  {(language === "en" && cat.nameEn) ? cat.nameEn : cat.name}
                </span>
              ))}
            </div>
          )}

          <h1 className="font-display text-3xl font-black leading-[1.05] tracking-tight text-tinta text-balance sm:text-5xl">
            {title}
          </h1>

          {summary && (
            <p className="mt-4 max-w-3xl font-sans text-base leading-relaxed text-tinta-suave sm:text-lg">
              {summary}
            </p>
          )}

          <FichaProjeto
            periodo={periodLabel}
            emAndamento={isInProgress}
            emPlanejamento={isPlanned}
            situacao={project.status}
            areas={projCategories.map((cat) => (language === "en" && cat.nameEn) ? cat.nameEn : cat.name)}
            minutosDeLeitura={readMinutes}
            language={language}
          />
        </div>

        {/* Links do projeto: caminho para código-fonte, demonstração e docs. */}
        <LinksDoProjeto project={project} language={language} />

        {/* Corpo. Sem limite de largura — a coluna já tem a ficha e o título
            ocupando o espaço todo logo acima; um corpo mais estreito que o
            próprio cartão que o envolve lia como um erro de layout, não como
            medida de leitura deliberada. */}
        <div className="mt-10" data-md-field="detailedDescription">
          <MarkdownRenderer
            content={body}
            className="max-w-none space-y-4 text-base leading-relaxed text-tinta-suave"
          />
        </div>

        </div>
        {/* fim do bloco medido pela barra de progresso */}

        {/* Galeria */}
        {gallery.length > 0 && (
          <section className="mt-12 border-t border-borda-suave pt-8">
            <h2 className="mb-4 font-display text-lg font-bold text-tinta">
              {language === "en" ? "Gallery" : "Galeria"}
            </h2>
            <ProjectGallery key={project.id} images={gallery} title={title} language={language} captions={language === "en" ? { ...project.galleryCaptions, ...project.galleryCaptionsEn } : project.galleryCaptions} />
          </section>
        )}

        {/* Relevância científica.

            "Tecnologias" morava aqui também, repetindo a mesma lista de
            chips que a ficha já mostra logo abaixo do título — a mesma
            informação duas vezes na mesma página. */}
        {relevance && (
          <section className="mt-12 border-t border-borda-suave pt-8">
            <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-bold text-tinta">
              <FlaskConical className="h-5 w-5 text-acento" />
              {language === "en" ? "Scientific relevance" : "Relevância científica"}
            </h2>
            <div data-md-field="scientificRelevance">
              <MarkdownRenderer
                content={relevance}
                className="max-w-none space-y-3 text-sm leading-relaxed text-tinta-suave"
              />
            </div>
          </section>
        )}

        {/* Artigos relacionados */}
        {relatedPosts.length > 0 && (
          <section className="mt-12 border-t border-borda-suave pt-8">
            <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-bold text-tinta">
              <BookOpen className="h-5 w-5 text-acento" />
              {language === "en" ? "Related articles" : "Artigos relacionados"}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {relatedPosts.map((post) => (
                <Link
                  key={post.id}
                  to={lp(`/blog/${slugOf(post)}`)}
                  className="group rounded-xl border border-borda-suave p-3.5 transition-all hover:border-acento hover:shadow-md"
                >
                  <span className="block font-display text-sm font-bold text-tinta transition-colors group-hover:text-acento">
                    {(language === "en" ? post.titleEn : post.title) || post.title}
                  </span>
                  <span className="mt-1 line-clamp-2 block font-sans text-xs text-tinta-suave">
                    {(language === "en" ? post.summaryEn : post.summary) || post.summary}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Referências */}
        <ReferenciasSection references={project.references} language={language} />

        {/* Anterior / próximo */}
        {(previousProject || nextProject) && (
          <nav
            aria-label={language === "en" ? "More projects" : "Mais projetos"}
            className="mt-12 grid grid-cols-1 gap-3 border-t border-borda-suave pt-8 sm:grid-cols-2 no-print"
          >
            {previousProject ? (
              <Link
                to={lp(`/project/${slugOf(previousProject)}`)}
                className="group rounded-2xl border border-borda-suave p-4 transition-all hover:border-acento hover:shadow-md"
              >
                <span className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-tinta-fraca">
                  <ArrowLeft className="h-3 w-3" />
                  {language === "en" ? "Previous" : "Anterior"}
                </span>
                <span className="mt-1 block font-display text-sm font-bold text-tinta transition-colors group-hover:text-acento">
                  {(language === "en" && previousProject.titleEn ? previousProject.titleEn : previousProject.title)}
                </span>
              </Link>
            ) : (
              <span aria-hidden="true" />
            )}
            {nextProject && (
              <Link
                to={lp(`/project/${slugOf(nextProject)}`)}
                className="group rounded-2xl border border-borda-suave p-4 text-right transition-all hover:border-acento hover:shadow-md"
              >
                <span className="flex items-center justify-end gap-1 font-mono text-[11px] uppercase tracking-wider text-tinta-fraca">
                  {language === "en" ? "Next" : "Próximo"}
                  <ArrowRight className="h-3 w-3" />
                </span>
                <span className="mt-1 block font-display text-sm font-bold text-tinta transition-colors group-hover:text-acento">
                  {(language === "en" && nextProject.titleEn ? nextProject.titleEn : nextProject.title)}
                </span>
              </Link>
            )}
          </nav>
        )}
      </article>
    </div>
    </>
  );
}
