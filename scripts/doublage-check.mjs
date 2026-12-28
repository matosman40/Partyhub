/**
 * Vérifie, sur internet, les films du Doublage sauvage : sous-titres lisibles, nombre de scènes découpées, vidéo servie.
 * Échoue si les deux films des scènes écrites manquent, ou s’il reste trop peu de scènes. Lancer après la construction.
 */
import { decouper, lireSrt } from '../packages/games/dist/doublage/decoupe.js';
import { FILMS } from '../packages/games/dist/doublage/films.js';

const UA = { 'User-Agent': 'PartyHub/1.0 (https://github.com/matosman40/Partyhub)' };
const video = async (url) => {
  const res = await fetch(url, { headers: { ...UA, Range: 'bytes=0-99' } });
  await res.body?.cancel();
  return `${res.status} ${res.headers.get('content-type')}`;
};

let total = 0;
const manque = [];
for (const [id, film] of Object.entries(FILMS)) {
  const res = await fetch(film.sousTitres, { headers: UA });
  const scenes = res.ok ? decouper(id, lireSrt(await res.text())) : [];
  const [moyenne, legere] = await Promise.all([video(film.url), video(film.url.replace('.480p.', '.360p.'))]);
  const lisible = moyenne.startsWith('206') || legere.startsWith('206');
  if (lisible) total += scenes.length;
  if (!lisible && (id === 'boutique' || id === 'morts')) manque.push(id);
  console.log(
    `${lisible ? '✔' : '✘'} ${id} : sous-titres ${res.status}, ${scenes.length} scènes, 480p ${moyenne}, 360p ${legere}`,
  );
}
console.log(`${total} scènes découpées.`);
if (manque.length > 0 || total < 100) process.exit(1);
