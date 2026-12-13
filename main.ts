// Lantern Maze entry point (Node 22+, standard library only).
//
// The game itself is the static site in game/ (index.html + maze.js, no
// libraries, no network requests). This program hands it in: it copies game/
// and screenshots/ next to this file into the output directory
// (MAKEFUN_OUTPUT_DIR, or /output in the grader) and writes dossier.json
// there with the vendored make.fun library.
//
// Local check:  MAKEFUN_OUTPUT_DIR=/tmp/maze-out node main.ts
// Play locally: serve game/ with any static file server, or open
// game/index.html directly in a desktop browser (it needs no network).

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Scorer caps: dossier text budget, at most 4 screenshots of 256 KiB each,
// at most 993 entries / 48 MiB under game/, paths under game/ up to 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written to ' + join(out, 'dossier.json'));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first refusal; list every obvious problem so a
  // local run shows the full picture in one pass.
  console.error('main.ts: no dossier.json written: ' + err.message);
  for (const problem of obviousProblems(out)) console.error('  ' + problem);
  process.exitCode = 1;
}

/** Cheap pre-flight listing of cap/rule violations in the copied output. */
function obviousProblems(dir: string): string[] {
  const problems: string[] = [];

  const gameDir = join(dir, 'game');
  if (!existsSync(join(gameDir, 'index.html'))) {
    problems.push('game/index.html is missing');
  }
  let entries = 0;
  let bytes = 0;
  const walk = (d: string, rel: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const path = rel === '' ? e.name : rel + '/' + e.name;
      entries++;
      if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? 1000)) {
        problems.push('game/' + path + ' path over ' + caps.game_path_max_bytes + ' bytes');
      }
      if (e.isDirectory()) walk(join(d, e.name), path);
      else if (e.isFile()) bytes += statSync(join(d, e.name)).size;
      else problems.push('game/' + path + ' is not a plain file or directory');
    }
  };
  if (existsSync(gameDir)) walk(gameDir, '');
  if (entries > (caps.game_max_files ?? Infinity)) {
    problems.push('game/ has ' + entries + ' entries (max ' + caps.game_max_files + ')');
  }
  if (bytes > (caps.game_max_bytes ?? Infinity)) {
    problems.push('game/ files total ' + bytes + ' bytes (max ' + caps.game_max_bytes + ')');
  }

  const shotsDir = join(dir, 'screenshots');
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort()
    : [];
  if (shots.length === 0) problems.push('screenshots/ holds no image (first by name is the cover)');
  if (shots.length > (caps.screenshots?.max ?? 4)) {
    problems.push('screenshots/ has ' + shots.length + ' files (max ' + caps.screenshots?.max + ')');
  }
  for (const name of shots) {
    const size = statSync(join(shotsDir, name)).size;
    if (size > (caps.screenshots?.max_bytes ?? 262144)) {
      problems.push('screenshots/' + name + ' is ' + size + ' bytes (max ' + caps.screenshots?.max_bytes + ')');
    }
  }
  return problems;
}
