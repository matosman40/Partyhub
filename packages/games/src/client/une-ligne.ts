/** Écrit une réplique sur une seule ligne : trop longue pour sa place, elle est écrite plus petit. */
export function ecrireSurUneLigne(el: HTMLElement, texte: string): void {
  if (el.textContent === texte) return;
  el.style.fontSize = '';
  el.textContent = texte;
  const place = el.clientWidth;
  const besoin = el.scrollWidth;
  if (place > 0 && besoin > place) {
    const taille = Number.parseFloat(getComputedStyle(el).fontSize);
    el.style.fontSize = `${Math.floor(taille * (place / besoin) * 0.98 * 10) / 10}px`;
  }
}
