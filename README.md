# Openfile chess trainer

A free, open source app for drilling chess opening lines until they're automatic.

Load a PGN, pick your lines, and replay them as many times as you like. No accounts, ads or server. The full plan is in [docs/SPEC.md](docs/SPEC.md).

## Where it is now

Load a Lichess study link, a PGN or a file, then go to one of two rooms:

- **Learn** walks through each line with the author's notes and arrows.
- **Hammer** loops the lines you pick, as many times as you like.

New users are offered [The Ponziani Guide](https://lichess.org/study/LLGCk9Bp) by fuxia, downloaded from Lichess when opened. Studies live in a library on your device. You choose chapters and side before adding one, and can refresh it from Lichess without losing progress. Spaced review, offline install and the Android app come in later milestones.

Keys in Hammer: `R` restarts the line, `H` gives a hint, `Esc` exits. In Learn: left and right arrows step through.

## Run it

Needs Node 22 or newer.

```sh
npm install
npm run dev           # local app
npm test              # rules and PGN tests
npm run build         # production build in dist/
npm run build:single  # everything in one HTML file, for playtests
```

A single-file page may not be allowed to reach Lichess. Set `OPENFILE_STARTER` to a local PGN of the starter study to pack it in, and don't commit or share that file: the study is its author's work.

## Layout

- `src/core`: lines, hammer rules, mastery and storage. No UI code.
- `src/ui`: screens, board, sound and effects. Pieces and sounds are original and made in code.

## Licence

[GPL-3.0-or-later](LICENSE). Board by [Chessground](https://github.com/lichess-org/chessground), rules by [chessops](https://github.com/niklasf/chessops), both GPL. Fonts are Lilita One and Figtree, under the OFL.
