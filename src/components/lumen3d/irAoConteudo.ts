/**
 * Passa da cena 3D para o artigo sem rolar pelos capítulos: a cena se afasta e
 * some, a página pula para o artigo e ele entra em sequência (título, depois o texto).
 */
export async function irAoConteudo(cena: HTMLElement, leitura: HTMLElement) {
  const pular = () => {
    leitura.scrollIntoView({ block: "start", behavior: "instant" });
    leitura.focus({ preventScroll: true });
  };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return pular();

  const saida: KeyframeAnimationOptions = { duration: 340, easing: "cubic-bezier(.5,0,.8,.4)", fill: "forwards" };
  const saindo = [cena.animate({ opacity: 0 }, saida)];
  const palco = cena.querySelector(".lumen3d-palco");
  if (palco) saindo.push(palco.animate({ transform: "translateY(-32px) scale(.95)" }, saida));
  // cancelada (a página trocou no meio): não há para onde ir
  try { await Promise.all(saindo.map((a) => a.finished)); } catch { return; }
  if (!leitura.isConnected) return;

  pular();
  saindo.forEach((a) => a.cancel());
  [...leitura.children].slice(0, 4).forEach((bloco, i) => bloco.animate(
    [{ opacity: 0, transform: "translateY(56px)" }, { opacity: 1, transform: "none" }],
    { duration: 750, delay: i * 110, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" },
  ));
}
