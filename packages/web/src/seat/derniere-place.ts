/** Dernière place tenue sur ce téléphone : elle permet de voir la salle suivante sans ressaisir de code. */
export interface DernierePlace {
  token: string;
  name: string;
}

const CLE = 'ph:derniere-place';

export function lireDernierePlace(): DernierePlace | null {
  try {
    const lue = JSON.parse(localStorage.getItem(CLE) ?? 'null') as Partial<DernierePlace> | null;
    return typeof lue?.token === 'string' && typeof lue.name === 'string' ? { token: lue.token, name: lue.name } : null;
  } catch {
    return null;
  }
}

export function garderDernierePlace(place: DernierePlace): void {
  try {
    localStorage.setItem(CLE, JSON.stringify({ token: place.token, name: place.name }));
  } catch {
    /* sans effet : il restera le code */
  }
}
