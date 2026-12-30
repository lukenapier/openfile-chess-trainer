# Openfile chess trainer

A free, open source app for drilling chess opening lines until they're automatic.

Load a PGN, pick your lines, and replay them as many times as you like. No accounts, ads, server or built-in courses. The full plan is in [docs/SPEC.md](docs/SPEC.md).

## Where it is now

Milestone 1, "prove the feel": paste a PGN or choose a file, then hammer its lines. Lichess importing, offline install and the Android app come in later milestones.

Keys while training: `R` restarts the line, `H` gives a hint, `Esc` exits.

## Run it

Needs Node 22 or newer.

```sh
npm install
npm run dev           # local app
npm test              # rules and PGN tests
npm run build         # production build in dist/
npm run build:single  # everything in one HTML file, for playtests
```

## Layout

- `src/core`: lines, hammer rules, mastery and storage. No UI code.
- `src/ui`: screens, board, sound and effects. Pieces and sounds are original and made in code.

## Licence

[GPL-3.0-or-later](LICENSE). Board by [Chessground](https://github.com/lichess-org/chessground), rules by [chessops](https://github.com/niklasf/chessops), both GPL. Fonts are Lilita One and Figtree, under the OFL.
