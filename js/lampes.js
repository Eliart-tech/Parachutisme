// Les symboles : une lampe de feu de porte, avec une forme propre à chaque état en plus de la couleur.

export const NOMS = {
  go: 'Feu vert', limite: 'Limite', non: 'Non', ferme: 'Fermé', nuit: 'Nuit', inconnu: 'Sans donnée',
};

const FORMES = {
  go: '<circle class="b" cx="10" cy="10" r="9.5"/><circle class="v" cx="10" cy="10" r="6.5"/>',
  averifier: '<circle class="b" cx="10" cy="10" r="9.5"/><circle class="va" cx="10" cy="10" r="5.2"/>',
  limite: '<circle class="b" cx="10" cy="10" r="9.5"/><path class="a" d="M3.5 10a6.5 6.5 0 0 0 13 0z"/>',
  non: '<path class="r" d="M4.8 4.8l10.4 10.4M15.2 4.8L4.8 15.2"/>',
  ferme: '<circle class="f" cx="10" cy="10" r="5.2"/>',
  nuit: '<circle class="n" cx="10" cy="10" r="3.6"/>',
  inconnu: '<path class="i" d="M6 10h8"/>',
};

export function lampe(etat, { averifier = false, titre = '' } = {}) {
  const forme = FORMES[etat === 'go' && averifier ? 'averifier' : etat] || FORMES.inconnu;
  const acces = titre ? `role="img" aria-label="${titre}"` : 'aria-hidden="true"';
  return `<svg class="lampe" viewBox="0 0 20 20" ${acces}>${forme}</svg>`;
}

/** Flèche dans le sens où va le vent, colorée par l'état du critère. */
export function fleche(etat, direction) {
  if (direction === null || direction === undefined) return lampe(etat);
  const classe = { go: 'v', limite: 'a', non: 'rp' }[etat] || 'n';
  return `<svg class="lampe" viewBox="0 0 20 20" aria-hidden="true"><circle class="b" cx="10" cy="10" r="9.5"/>`
    + `<path class="${classe}" transform="rotate(${Math.round(direction + 180) % 360} 10 10)" d="M10 2.6l4.6 12.6-4.6-2.6-4.6 2.6z"/></svg>`;
}
