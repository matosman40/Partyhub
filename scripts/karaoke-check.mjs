// Vérifie en vrai les chansons proposées par le karaoké : extrait téléchargeable et paroles minutées.
// Usage : node scripts/karaoke-check.mjs (après la compilation ; demande un accès à internet)
import { CHANSONS } from '../packages/games/dist/karaoke/chansons.js';
import { createExtraits } from '../packages/server/dist/extraits.js';

const extraits = createExtraits();
let echecs = 0;
for (const chanson of CHANSONS) {
  const video = await extraits.video(chanson.videoId);
  const fichier = video.ok ? await extraits.contenu(chanson.videoId) : null;
  const paroles = video.ok ? await extraits.paroles(chanson.videoId) : [];
  const bon = Boolean(fichier) && video.ok && video.value.genre === chanson.genre;
  if (!bon) echecs++;
  const taille = fichier ? `${(fichier.data.length / 1e6).toFixed(1)} Mo ${fichier.type}` : 'pas de fichier';
  console.log(`${bon ? 'OK   ' : 'ECHEC'} ${chanson.channel} · ${chanson.title} : ${taille}, ${paroles.length} lignes`);
  // Le service de recherche limite le nombre de demandes par minute.
  await new Promise((r) => setTimeout(r, 3100));
}
console.log(`${CHANSONS.length - echecs} chansons sur ${CHANSONS.length}`);
process.exit(echecs > 0 ? 1 : 0);
