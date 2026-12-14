/** Scale each element's layer was last drawn at */
const drawnAt = new WeakMap<HTMLElement, number>();

/**
 * Moves an element that is animated every frame. It keeps a layer of its own (`will-change`), so a step costs no
 * painting; such a layer keeps the pixels it was first drawn with, so once `scale` (how large the element shows, its
 * camera's zoom included) has grown well past that, the hint is dropped for one frame and the browser draws it sharp.
 */
export function moveLayer(el: HTMLElement, transform: string, scale = 1): void {
  el.style.transform = transform;
  const at = drawnAt.get(el);
  if (at === undefined || scale > at * 1.18 || scale < at * 0.5) {
    drawnAt.set(el, scale);
    el.style.willChange = 'auto';
  } else if (el.style.willChange !== 'transform') el.style.willChange = 'transform';
}
