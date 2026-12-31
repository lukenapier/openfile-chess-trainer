// Builds src/core/openings.json from https://github.com/lichess-org/chess-openings (CC0).
// Run with Node 24: `node tools/openings.mjs path/to/chess-openings`
import { readFileSync, writeFileSync } from 'node:fs';
import { makeFen } from 'chessops/fen';
import { parsePgn, startingPosition } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import { hash, positionKey } from '../src/core/lines.ts';

const names = [];
const at = {};
for (const letter of 'abcde')
  for (const row of readFileSync(`${process.argv[2]}/${letter}.tsv`, 'utf8').trim().split('\n').slice(1)) {
    const [, name, pgn] = row.split('\t');
    const [game] = parsePgn(pgn);
    const pos = startingPosition(game.headers).unwrap();
    for (const { san } of game.moves.mainline()) pos.play(parseSan(pos, san));
    if (!names.includes(name)) names.push(name);
    at[hash(positionKey(makeFen(pos.toSetup())))] = names.indexOf(name);
  }
writeFileSync(new URL('../src/core/openings.json', import.meta.url), JSON.stringify({ names, at }));
console.log(names.length, 'names,', Object.keys(at).length, 'positions');
