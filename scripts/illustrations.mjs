/**
 * Prépare les illustrations libres embarquées dans PartyHub, à relancer seulement pour en ajouter.
 *
 *   mkdir /tmp/illus && cd /tmp/illus && npm init -y
 *   npm i @dicebear/adventurer@9 @dicebear/core@9 @lobehub/fluent-emoji-3d@1.1.0
 *   node <dépôt>/scripts/illustrations.mjs /tmp/illus
 *
 * Visages : « Adventurer » de Lisa Wischofsky (CC BY 4.0). Objets : Fluent Emoji de Microsoft (MIT).
 * Voir docs/CREDITS.md. Seules les pièces utilisées sont copiées.
 */
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const source = resolve(process.argv[2] ?? '.');
const depot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const COIFFURES = {
  short: 'short11',
  bob: 'long01',
  spiky: 'short16',
  bun: 'short05',
  curly: 'short03',
  crete: 'short15',
  degarni: 'short13',
  frange: 'short06',
  boucles: 'short08',
  tignasse: 'short09',
  brosse: 'short18',
  long: 'long07',
  ondule: 'long17',
  volume: 'long22',
  queue: 'long19',
  tresse: 'long16',
  couettes: 'long14',
  macarons: 'long23',
};
const YEUX = ['01', '02', '04', '05', '08', '12', '15', '18', '19', '20', '21', '22', '23', '24', '25', '26'];
const SOURCILS = ['01', '05', '06', '07', '08', '09', '10', '12', '13'];
const BOUCHES = ['01', '02', '03', '10', '11', '14', '15', '16', '19', '22', '23', '25', '26', '27', '28', '30'];

const lib = (nom) => import(pathToFileURL(join(source, 'node_modules/@dicebear/adventurer/lib/components', nom)));
const C = await lib('index.js');
const couleurs = { skin: '@peau', hair: '@cheveux' };
const piece = (groupe, nom) => {
  const f = C[groupe][nom];
  if (!f) throw new Error(`Pièce inconnue : ${groupe}/${nom}`);
  const svg = f({}, couleurs);
  if (/<script|on\w+=|href|id="/i.test(svg)) throw new Error(`Pièce refusée : ${groupe}/${nom}`);
  return svg;
};
const table = (groupe, cles) => Object.fromEntries(cles.map((k) => [k, piece(groupe, `variant${k}`)]));

const donnees = {
  CRANE: piece('base', 'default'),
  COIFFURES: Object.fromEntries(Object.entries(COIFFURES).map(([nom, v]) => [nom, piece('hair', v)])),
  YEUX: table('eyes', YEUX),
  SOURCILS: table('eyebrows', SOURCILS),
  BOUCHES: table('mouth', BOUCHES),
  LUNETTES: { glasses: piece('glasses', 'variant02'), sunglasses: piece('glasses', 'variant01') },
  MOUSTACHE: piece('features', 'mustache'),
};
writeFileSync(
  join(depot, 'packages/games/src/client/tetes.data.ts'),
  `// Fichier produit par scripts/illustrations.mjs : ne pas modifier à la main.
// Dessins « Adventurer » de Lisa Wischofsky, licence CC BY 4.0 (voir docs/CREDITS.md). Teintes : @peau et @cheveux.
/* eslint-disable */
// prettier-ignore
${Object.entries(donnees)
  .map(
    ([nom, v]) =>
      `export const ${nom}${typeof v === 'string' ? '' : ': Readonly<Record<string, string>>'} = ${JSON.stringify(v)};`,
  )
  .join('\n// prettier-ignore\n')}
`,
);

/** Objets montrés en image. Un emoji absent de cette liste reste affiché en texte. */
const OBJETS = [
  ...'🌙🦇🍷🐀💀💣💥💸🔮🔪🤫🤥🤐😈😇🥴👽🗿🎯👅🍸🍻🍹🥂🍾🍺🥔🔥💨🍲🌹🍿🎤🎧🎸🎶🎭🏆👑🎩🎉🎊🎈🎁🪩🎬📸🤳📢📣💬💔💞💧📜📱🃏🎲🎰💋👠🩲🧦🧻🚽🍌🍆🍑🌶🌭🍕🍔🧀🥓🍳🦆🐔🐙🐸🦄🦖🐒🐷🕶🧨🚨🚬💊🧠👀👻🤡😂🤣😱😭🤮🤢😎🥳😏🙈👏👎👍🖕🙏💪🤞',
  ...['🕸️', '🗝️', '⚡', '❤️', '⚰️', '⚖️', '⚔️', '🪦', '🕊️', '🖼️', '⭐', '🕯️', '🙅', '😅', '🤯', '🫣', '⏰'],
];
const base = join(source, 'node_modules/@lobehub/fluent-emoji-3d/assets');
const fichiers = new Set(readdirSync(base));
const sortie = join(depot, 'packages/web/public/objets');
rmSync(sortie, { recursive: true, force: true });
mkdirSync(sortie, { recursive: true });
const code = (e) => [...e].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).filter((c) => c !== 'fe0f');
const liste = [];
for (const e of new Set(OBJETS)) {
  const court = code(e).join('-');
  const nom = [`${court}.webp`, `${court}-fe0f.webp`].find((n) => fichiers.has(n));
  if (!nom) {
    console.warn('absent :', e, court);
    continue;
  }
  copyFileSync(join(base, nom), join(sortie, `${court}.webp`));
  liste.push(court);
}
writeFileSync(
  join(depot, 'packages/games/src/client/objets.data.ts'),
  `// Fichier produit par scripts/illustrations.mjs : ne pas modifier à la main.
// Illustrations Fluent Emoji de Microsoft, licence MIT (voir docs/CREDITS.md).
/* eslint-disable */
// prettier-ignore
export const OBJETS: ReadonlySet<string> = new Set(${JSON.stringify(liste.sort())});
`,
);
console.log(Object.keys(COIFFURES).length, 'coiffures,', liste.length, 'objets');
