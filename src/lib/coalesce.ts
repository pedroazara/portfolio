/**
 * Junta chamadas seguidas numa só, `wait` ms depois da última. Serve para
 * o aviso "o painel mudou": um arraste que renumera N cartões grava N vezes,
 * e quem relê tudo a cada aviso deve reler uma vez só.
 */
export function coalesce(run: () => void, wait = 150): (() => void) & { cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const call = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      run();
    }, wait);
  };
  call.cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return call;
}
