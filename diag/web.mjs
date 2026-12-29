import { createMediasWeb } from '../packages/server/dist/medias-web.js';
import { IMAGES, SONS } from '../packages/games/dist/nimporte-quoi/textes.js';
const web = createMediasWeb({ cle: () => '', dossier: '/tmp/voix' });
for (const t of IMAGES) { const i = await web.image(t); const f = i && (await web.contenu(i.id)); console.log('IMG', t.photo, i?.source ?? 'RIEN', f?.type, f?.data.length); await new Promise(r=>setTimeout(r,3200)); }
for (const [q] of SONS) { const i = await web.son(q); const f = i && (await web.contenu(i.id)); console.log('SON', q, i?.source ?? 'RIEN', f?.type, f?.data.length); await new Promise(r=>setTimeout(r,3200)); }
