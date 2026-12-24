// Uloží site-data/ do repozitára. Ak medzitým niekto pushol, zmenu preloží navrch a skúsi znova.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function saveData({ cwd = process.cwd(), branch = 'main', tries = 3 } = {}) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('add', 'site-data');
  if (!git('diff', '--cached', '--name-only').trim()) return false;
  git('commit', '-m', 'Aktualizácia cien [skip ci]');
  for (let i = 1; ; i++) {
    try { git('push', 'origin', `HEAD:${branch}`); return true; }
    catch (e) {
      if (i >= tries) throw e;
      console.warn(`Push ${i} neprešiel, sťahujem novšie zmeny a skúšam znova.`);
      try { git('pull', '--rebase', 'origin', branch); }
      catch (err) { try { git('rebase', '--abort'); } catch { /* rebase nebežal */ } throw err; }
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(saveData() ? 'Dáta uložené.' : 'Dáta sa nezmenili.');
}
