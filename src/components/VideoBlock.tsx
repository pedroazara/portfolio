import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useDarkTheme } from "../hooks/useDarkTheme";
import { useLanguage } from "../lib/routes";
import { resolveImageSrc } from "../utils/imageDb";
import { pickVideoVariant } from "../utils/videoVariants";

interface VideoBlockProps {
  /** Referência no Markdown: `db:caminho.mp4` ou uma URL. */
  src: string;
  caption?: string;
  mdLine?: number;
}

/**
 * Animação em MP4 no meio do texto.
 *
 * Toca sozinha, sem som e em loop, só enquanto está na tela, e começa a baixar
 * quando o leitor chega perto. Quem pausa manda: rolar a página não a religa.
 * Com "reduzir movimento" ligado no sistema, ela espera o play.
 *
 * O arquivo acompanha o tema e o idioma da página (ver `videoVariants`). Na
 * troca, a nova versão continua do ponto em que a outra estava.
 */
export default function VideoBlock({ src, caption, mdLine }: VideoBlockProps) {
  const language = useLanguage();
  const theme = useDarkTheme() ? "escuro" : "claro";
  const [missing, setMissing] = useState<string[]>([]);
  const [isNear, setIsNear] = useState(false);

  const wanted = pickVideoVariant(src, theme, language);
  const ref = missing.includes(wanted) ? src : wanted;
  const url = resolveImageSrc(ref);
  const failed = !url || missing.includes(ref);

  const videoRef = useRef<HTMLVideoElement>(null);
  const isVisible = useRef(false);
  const pausedByReader = useRef(false);
  const pausedByUs = useRef(false);
  const isPlaying = useRef(false);
  const position = useRef(0);
  /** Entre trocar o arquivo e o novo carregar, os eventos do player não contam. */
  const isSwapping = useRef(false);

  const play = () => {
    // O navegador pode recusar; o botão de play continua ali.
    videoRef.current?.play().catch(() => undefined);
  };

  const autoplay = () => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isVisible.current && !pausedByReader.current && !reduced) play();
  };

  useLayoutEffect(() => {
    isSwapping.current = true;
  }, [url]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setIsNear(true);
        near.disconnect();
      },
      { rootMargin: "400px" },
    );
    const onScreen = new IntersectionObserver(
      ([entry]) => {
        isVisible.current = entry.isIntersecting;
        if (entry.isIntersecting) autoplay();
        else if (!video.paused) {
          pausedByUs.current = true;
          video.pause();
        }
      },
      { threshold: 0.5 },
    );
    near.observe(video);
    onScreen.observe(video);
    return () => {
      near.disconnect();
      onScreen.disconnect();
    };
  }, [failed]);

  const handleLoaded = () => {
    const video = videoRef.current;
    if (!video) return;
    const resume = isPlaying.current;
    if (position.current > 0 && position.current < video.duration) video.currentTime = position.current;
    isSwapping.current = false;
    if (resume && isVisible.current) play();
    else autoplay();
  };

  const handlePause = () => {
    const byUs = pausedByUs.current;
    pausedByUs.current = false;
    if (isSwapping.current) return;
    isPlaying.current = false;
    if (!byUs) pausedByReader.current = true;
  };

  return (
    <figure data-md-line={mdLine} className="my-6 space-y-2 text-center">
      {failed ? (
        <div className="mx-auto flex aspect-video w-full max-w-3xl items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          {language === "en" ? "Video unavailable" : "Vídeo indisponível"}
        </div>
      ) : (
        <video
          ref={videoRef}
          src={isNear ? url : undefined}
          aria-label={caption || (language === "en" ? "Animation" : "Animação")}
          controls
          loop
          muted
          playsInline
          preload="metadata"
          onLoadedMetadata={handleLoaded}
          onTimeUpdate={(e) => {
            if (!isSwapping.current) position.current = e.currentTarget.currentTime;
          }}
          onPlay={() => {
            isPlaying.current = true;
            pausedByReader.current = false;
          }}
          onPause={handlePause}
          onError={() => setMissing((list) => (list.includes(ref) ? list : [...list, ref]))}
          className="mx-auto aspect-video w-full max-w-3xl rounded-2xl border border-slate-200 bg-slate-50 object-contain dark:border-slate-800 dark:bg-slate-950"
        />
      )}
      {caption && (
        <figcaption className="text-center font-sans text-xs italic text-slate-500 dark:text-slate-400">{caption}</figcaption>
      )}
    </figure>
  );
}
