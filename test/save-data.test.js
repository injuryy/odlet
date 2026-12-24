import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { saveData } from '../scripts/save-data.js';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const identity = dir => { git(dir, 'config', 'user.name', 'test'); git(dir, 'config', 'user.email', 'test@example.invalid'); };

/** Vzdialený repozitár + plytký klon ako v GitHub Actions + klon majiteľa. */
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'odlet-git-'));
  const [remote, owner, bot] = ['remote.git', 'owner', 'bot'].map(n => join(root, n));
  git(root, 'init', '--bare', '-b', 'main', remote);
  git(root, 'init', '-b', 'main', owner);
  identity(owner);
  mkdirSync(join(owner, 'site-data'));
  writeFileSync(join(owner, 'site-data', 'deals.json'), '{"v":1}');
  git(owner, 'add', '.'); git(owner, 'commit', '-m', 'prvý');
  git(owner, 'remote', 'add', 'origin', remote);
  git(owner, 'push', 'origin', 'main');
  git(root, 'clone', '--depth', '1', pathToFileURL(remote).href, bot);
  identity(bot);
  const ownerPush = (file, text) => {
    writeFileSync(join(owner, file), text);
    git(owner, 'add', '.'); git(owner, 'commit', '-m', 'majiteľ'); git(owner, 'push', 'origin', 'main');
  };
  return { remote, bot, ownerPush };
}

test('saveData uloží dáta aj keď majiteľ počas skenu pushol', () => {
  const { remote, bot, ownerPush } = setup();
  ownerPush('README.md', 'novinka');
  writeFileSync(join(bot, 'site-data', 'deals.json'), '{"v":2}');
  assert.equal(saveData({ cwd: bot }), true);
  assert.equal(git(remote, 'show', 'main:site-data/deals.json'), '{"v":2}');
  assert.equal(git(remote, 'show', 'main:README.md'), 'novinka');
});

test('saveData bez zmeny nič necommitne', () => {
  const { remote, bot } = setup();
  assert.equal(saveData({ cwd: bot }), false);
  assert.equal(git(remote, 'rev-list', '--count', 'main'), '1');
});

test('pri skutočnom konflikte v dátach nič neprepíše a skončí chybou', () => {
  const { remote, bot, ownerPush } = setup();
  ownerPush('site-data/deals.json', '{"v":"majiteľ"}');
  writeFileSync(join(bot, 'site-data', 'deals.json'), '{"v":2}');
  assert.throws(() => saveData({ cwd: bot }));
  assert.equal(git(remote, 'show', 'main:site-data/deals.json'), '{"v":"majiteľ"}');
});
