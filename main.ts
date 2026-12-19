// Emberwash Courier — hand-in program (Node 22, standard library only).
//
// The game is the static site in game/ beside this file: game/index.html
// plus its ES modules, played offline in a desktop browser. This program
// copies game/ and screenshots/ into the output directory (/output in the
// grader, MAKEFUN_OUTPUT_DIR elsewhere) and writes dossier.json there with
// the vendored make.fun library, so the judge's summary of the entry is
// exactly the one the scorer recomputes.
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts     # local trial run
//   open game/index.html                    # just play it

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Copy the playable site and its screenshots verbatim; nothing is built,
// minified or fetched, so two runs write byte-identical output.
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: text_max_bytes shapes the dossier text; the rest only
// refuse an entry the scorer would refuse (over 4 screenshots or one over
// 256 KiB, over 993 entries in game/, over 48 MiB of game files, a game
// path over 1000 bytes).
const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`Emberwash Courier: game/ + screenshots/ + dossier.json written to ${out}`);
