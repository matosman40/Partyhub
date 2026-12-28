/**
 * Change la version de PartyHub partout où elle est écrite : node scripts/version.mjs 0.29.0
 * Dans package-lock.json, seuls les paquets du projet sont touchés, jamais une dépendance au numéro identique.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const next = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(next ?? '')) throw new Error('Version attendue, par exemple 0.29.0');
const current = JSON.parse(readFileSync('package.json', 'utf8')).version;
const ours = (name) => name === 'partyhub' || name?.startsWith('@partyhub/');

function bump(pkg) {
  if (!ours(pkg.name)) return;
  pkg.version = next;
  for (const deps of [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies])
    for (const name of Object.keys(deps ?? {})) if (ours(name)) deps[name] = deps[name].replace(/\d+\.\d+\.\d+/, next);
}
function json(file, change) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  change(data);
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

json('package.json', bump);
for (const dir of readdirSync('packages')) json(`packages/${dir}/package.json`, bump);
json('package-lock.json', (lock) => {
  lock.version = next;
  for (const pkg of Object.values(lock.packages)) bump(pkg);
});
for (const file of [
  'compose.yaml',
  'deploy/casaos/compose.https.yaml',
  'packages/server/src/packages/engine.ts',
  'packages/server/src/__tests__/phgame-format3.test.ts',
]) {
  writeFileSync(file, readFileSync(file, 'utf8').replaceAll(current, next));
}
console.log(`${current} → ${next}`);
