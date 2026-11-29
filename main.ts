// Tidefall Isles — make.fun entry packager for the make-minecraft-01 bounty.
//
// Title:  Tidefall Isles
// Twist:  the tide. The sea climbs and falls on a roughly three-minute cycle; at high water it
//         eats the sand and soil it covers, so anything built low is washed away. Build on high
//         ground or on stilts, and comb the pools the falling tide leaves for pearl blocks.
// Goal:   carry 6 tide-pearls back up the beach. Drown or get swept out past the shelf and the run
//         is over; reach six and the island lets you go.
//
// This program does the hand-off, not the game: it copies the static game/ tree and the four real
// renders in screenshots/ into /output, then writes /output/dossier.json exactly as the vendored
// make.fun library builds it from those two folders. Nothing here is read from the network, and the
// dossier is not decorated: the scorer rebuilds the same bytes from game/ and screenshots/ and
// insists they match. The title, twist and goal above are this entry's description for a reader;
// they live in code, never inside dossier.json.
//
// Run it with Node 22+ (TypeScript types are erased, nothing to install):
//   node main.ts                         # writes to /output
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// and play locally with `node serve.ts` at http://localhost:8080.

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

/** This entry in one line each, for whoever reads the build log. */
const TITLE = 'Tidefall Isles';
const TWIST = 'the tide floods the low ground and dissolves sand and soil, leaving pearl pools when it falls';
const GOAL = 'bring back 6 tide-pearls before the sea takes you';

/** The four numbers the scorer's gate uses; passing any looser set would accept an entry it refuses. */
const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const repo = fileURLToPath(new URL('.', import.meta.url));
const destination = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Put one folder of the entry in place, dropping an earlier copy so stale files cannot leak in. */
function stage(folder: 'game' | 'screenshots'): void {
  const to = join(destination, folder);
  rmSync(to, { recursive: true, force: true });
  const from = join(repo, folder);
  if (existsSync(from)) cpSync(from, to, { recursive: true });
  else mkdirSync(to, { recursive: true });
}

function packageEntry(): void {
  console.log(`${TITLE}: ${TWIST}; ${GOAL}.`);
  mkdirSync(destination, { recursive: true });
  // A failed run must not leave an older dossier looking like this run's result.
  rmSync(join(destination, 'dossier.json'), { force: true });

  stage('game');
  stage('screenshots');

  try {
    writeFileSync(join(destination, 'dossier.json'), buildDossier(destination, GATE_CAPS));
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    const reasons = preflight(destination);
    console.error('main.ts: dossier.json was not written: buildDossier refused this entry.');
    for (const reason of reasons) console.error(`  - ${reason}`);
    console.error(`  buildDossier's first complaint: ${err.message}`);
    process.exitCode = 1;
  }
}

// ------------------------------------------------------------------ diagnostics

const isDir = (path: string): boolean => {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
};

const sized = (path: string): number => {
  try {
    return lstatSync(path).size;
  } catch {
    return 0;
  }
};

/** Every way the staged folder breaks a cap the gate names, in plain words; first problems first. */
function preflight(dir: string): string[] {
  const problems: string[] = [];
  const gameDir = join(dir, 'game');
  const maxEntries = GATE_CAPS.game_max_files ?? Infinity;
  const maxTreeBytes = GATE_CAPS.game_max_bytes ?? Infinity;
  const maxPathBytes = GATE_CAPS.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  if (!isDir(gameDir)) {
    problems.push('game/ is missing or is not a directory (it should hold index.html and the game files)');
  } else {
    const files: { path: string; bytes: number }[] = [];
    const dirs = new Set<string>();
    let entries = 0;
    const pending = [''];
    while (pending.length > 0) {
      const rel = pending.pop()!;
      let listing;
      try {
        listing = readdirSync(rel === '' ? gameDir : join(gameDir, rel), { withFileTypes: true });
      } catch {
        problems.push(`game/${rel}: this folder cannot be read`);
        continue;
      }
      for (const entry of listing) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        entries++;
        if (Buffer.byteLength(path) > maxPathBytes) {
          problems.push(`game/${path}: path is longer than ${maxPathBytes} bytes`);
          continue;
        }
        let stat;
        try {
          stat = lstatSync(join(gameDir, path));
        } catch {
          problems.push(`game/${path}: this file cannot be read`);
          continue;
        }
        if (stat.isDirectory()) {
          dirs.add(path);
          pending.push(path);
        } else if (stat.isFile()) {
          files.push({ path, bytes: stat.size });
        } else {
          problems.push(`game/${path}: symbolic links and special files are not accepted under game/`);
        }
      }
    }

    if (entries > maxEntries) {
      problems.push(`game/ holds ${entries} files and folders; the gate allows ${maxEntries}`);
    }
    const bytes = files.reduce((sum, file) => sum + file.bytes, 0);
    if (bytes > maxTreeBytes) {
      problems.push(`game/ totals ${bytes} bytes; the gate allows ${maxTreeBytes}`);
    }
    const index = files.find((file) => file.path === 'index.html');
    if (dirs.has('index.html')) problems.push('game/index.html is a directory, not the game page');
    else if (index === undefined) problems.push('game/index.html is missing; the browser opens that page first');
    else if (index.bytes > INDEX_HTML_MAX_BYTES) {
      problems.push(`game/index.html is ${index.bytes} bytes; a page may be ${INDEX_HTML_MAX_BYTES} at most`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(GATE_CAPS.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(GATE_CAPS.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    problems.push('screenshots/ is missing or is not a directory (it should hold the PNG or JPEG renders)');
  } else {
    let shots;
    try {
      shots = readdirSync(shotsDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
        .sort();
    } catch {
      shots = [];
      problems.push('screenshots/ cannot be read');
    }
    if (shots.length === 0) problems.push('screenshots/ holds no images; the first image by name is the cover');
    if (shots.length > maxShots) {
      problems.push(`screenshots/ holds ${shots.length} images; the gate allows ${maxShots}`);
    }
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push(`screenshots/${name}: use 1-128 plain letters, digits, dots, underscores or dashes, not starting with "." or "-"`);
      }
      const bytes = sized(join(shotsDir, name));
      if (bytes > maxShotBytes) {
        problems.push(`screenshots/${name} is ${bytes} bytes; the gate allows ${maxShotBytes}`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(join(shotsDir, name), 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!head.equals(png) && !jpeg) {
        problems.push(`screenshots/${name} is not a PNG or JPEG image`);
      }
    }
  }

  if (problems.length === 0) {
    problems.push('the staged folders look acceptable to this program; see buildDossier\'s message for the rule it applied');
  }
  return problems;
}

packageEntry();
