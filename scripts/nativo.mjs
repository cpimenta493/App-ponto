// Impressão digital da parte nativa (Android) da app: muda quando mudam os ficheiros Android,
// o capacitor.config.json ou as versões dos plugins nativos. Atualizações automáticas (sem
// reinstalar) só se aplicam entre versões com a mesma impressão digital; se mudar, é preciso o APK.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const h = createHash('sha256');
const ficheiros = execFileSync('git', ['ls-files', 'android', 'capacitor.config.json'], { encoding: 'utf8' })
  .split('\n').filter(Boolean)
  // gerados pelo "cap sync" a partir do package-lock (já contado em baixo)
  .filter((f) => !/capacitor\.(build|settings)\.gradle$/.test(f))
  .sort();
for (const f of ficheiros) { h.update(f + '\0'); h.update(readFileSync(f)); }
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages;
for (const k of Object.keys(lock).filter((k) => /^node_modules\/@(capacitor|capgo)\//.test(k)).sort()) h.update(`${k}@${lock[k].version}\0`);
process.stdout.write(h.digest('hex').slice(0, 12));
