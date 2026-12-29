/**
 * Prépare le dossier que l'installateur emporte. À lancer sous Windows, après « npm ci », « npm run build » puis
 * « npm prune --omit=dev » : les modules natifs (SQLite) doivent être ceux de Windows.
 */
import { cpSync, copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const sortie = path.resolve(process.argv[2] ?? 'windows/contenu');
rmSync(sortie, { recursive: true, force: true });
mkdirSync(sortie, { recursive: true });

/** Sources C, cartes et documentation : inutiles pour jouer. */
const INUTILE = /[\\/](better-sqlite3[\\/](deps|src)|\.bin|\.cache|__tests__)([\\/]|$)|\.(map|ts|md|markdown)$/i;
const garder = (source) => !INUTILE.test(source);
const copier = (de, vers) =>
  cpSync(de, path.join(sortie, 'app', vers), { recursive: true, dereference: true, filter: garder });

// Les paquets internes sont des raccourcis dans node_modules : on y met leurs vrais fichiers.
for (const nom of readdirSync('node_modules'))
  if (nom !== '@partyhub') copier(`node_modules/${nom}`, `node_modules/${nom}`);
for (const nom of ['shared', 'games']) {
  for (const part of ['package.json', 'dist', 'node_modules']) {
    try {
      copier(`packages/${nom}/${part}`, `node_modules/@partyhub/${nom}/${part}`);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
}
for (const part of ['package.json', 'dist', 'node_modules', 'templates']) {
  try {
    copier(`packages/server/${part}`, `packages/server/${part}`);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}
copier('packages/web/dist', 'packages/web/dist');
copier('package.json', 'package.json');
for (const f of ['lanceur.mjs', 'reseau.mjs', 'Caddyfile', 'partyhub.ico'])
  copyFileSync(`windows/${f}`, path.join(sortie, f));
copyFileSync('LICENSE', path.join(sortie, 'LICENSE.txt'));
copyFileSync(process.execPath, path.join(sortie, 'node.exe'));
console.log(`Contenu prêt : ${sortie}`);
