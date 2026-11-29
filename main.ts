// WreckWorks entry program (Node 22, standard library only): the game is this
// directory's game/ folder, plain static files a desktop browser loads offline
// (game/index.html and its ES modules, no library and no network request), and
// the program hands it in. It copies game/ and screenshots/ from beside this
// file to /output and writes /output/dossier.json, the summary the judge reads,
// with the vendored make.fun library.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
  // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };
  const checkShot = (path: string, shown: string): void => {
    let fd = -1;
    try {
      fd = openSync(path, 'r');
      const head = Buffer.alloc(8);
      const read = readSync(fd, head, 0, 8, 0);
      const isPng = read >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
      const isJpeg = read >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) found.push(`dossier: ${shown} is not a PNG or JPEG`);
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
    } finally {
      if (fd >= 0) closeSync(fd);
    }
  };
  const walk = (path: string, shown: string, depth: number): { files: number; bytes: number } => {
    let files = 0;
    let bytes = 0;
    for (const entry of listing(path, shown)) {
      const child = join(path, entry.name);
      const shownChild = `${shown}/${entry.name}`;
      if (Buffer.byteLength(shownChild, 'utf8') > (cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES)) {
        found.push(`dossier cap: ${shownChild} path is over ${n(cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES)} bytes`);
      }
      if (entry.isDirectory()) {
        const sub = walk(child, shownChild, depth + 1);
        files += sub.files;
        bytes += sub.bytes;
      } else if (entry.isFile()) {
        files += 1;
        bytes += lstatSync(child).size;
      } else {
        found.push(`dossier: ${shownChild} is not a plain file or directory`);
      }
    }
    return { files, bytes };
  };
  const rootFiles = walk(join(dir, root), root, 0);
  if (rootFiles.files > (cap('max_files') ?? 993)) {
    found.push(`dossier cap: ${root}/ holds ${n(rootFiles.files)} files, over ${n(cap('max_files') ?? 993)}`);
  }
  if (rootFiles.bytes > (cap('max_bytes') ?? 50331648)) {
    found.push(`dossier cap: ${root}/ holds ${n(rootFiles.bytes)} bytes, over ${n(cap('max_bytes') ?? 50331648)}`);
  }
  const index = join(dir, root, 'index.html');
  if (!existsSync(index)) {
    found.push(`dossier: ${root}/index.html is missing`);
  } else if (lstatSync(index).size > INDEX_HTML_MAX_BYTES) {
    found.push(`dossier cap: ${root}/index.html is ${n(lstatSync(index).size)} bytes, over ${n(INDEX_HTML_MAX_BYTES)}`);
  }
  const shots = join(dir, 'screenshots');
  if (existsSync(shots)) {
    const names = readdirSync(shots).filter((name) => !name.startsWith('.')).sort();
    if (names.length > DOSSIER_MAX_IMAGES) {
      found.push(`dossier cap: screenshots/ holds ${names.length} images, over ${DOSSIER_MAX_IMAGES}`);
    }
    for (const name of names) {
      const path = join(shots, name);
      if (!lstatSync(path).isFile()) {
        found.push(`dossier: screenshots/${name} is not a regular file`);
        continue;
      }
      if (lstatSync(path).size > (caps.screenshots?.max_bytes ?? 262144)) {
        found.push(`dossier cap: screenshots/${name} is ${n(lstatSync(path).size)} bytes, over ${n(caps.screenshots?.max_bytes ?? 262144)}`);
      }
      checkShot(path, `screenshots/${name}`);
    }
  }
  return found;
}

function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: DossierError): string {
  const lines = dossierRefusals(dir, root, caps);
  const head = `dossier refused: ${err.message}`;
  return [head, ...lines].join('\n');
}
