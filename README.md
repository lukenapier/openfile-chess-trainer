# Openfile chess trainer

A free, open source app for building your chess opening repertoire and drilling it until it's automatic.

Take lines from Lichess studies, PGNs or files, or play them in on a board. They become one repertoire for White and one for Black. It runs in the browser and on Android, works offline, and needs no account, and has no ads or server.

## What it does

- **White and Black** hold everything you play. Add a single line, some chapters or a whole study, and it merges with what's there. You have one move in each position; others are kept as alternates, which count as right but aren't drilled. When new lines disagree with yours, you choose.
- **Explore** walks through a repertoire on the board. Play a move that isn't there to add it, or swap, remove and annotate the ones that are.
- **Today** brings back the moves you're about to forget, weakest first, and adds a few new lines. Do both colours together, one at a time, or a single study. It shows no arrows, because pulling a move out of memory is what makes it stick. Miss a line and it returns a few lines later.
- **Learn** walks through each line with the author's notes and arrows.
- **Hammer** loops the lines you pick, with no limit.
- **Shuffle** mixes lines from your repertoires and studies.
- **Trouble spots** drills only the moves you keep missing.

Studies load from a link without signing in. Private ones need an optional Lichess sign-in, which can only read studies and is kept on your device, outside backups.

New users are offered [The Ponziani Guide](https://lichess.org/study/LLGCk9Bp) by fuxia, downloaded from Lichess when opened. Studies and progress stay on your device. Settings can save everything to one file, which is also how you move between the browser and Android.

### How it decides what's fading

Each move has a memory strength, worked out by [FSRS](https://github.com/open-spaced-repetition/ts-fsrs). Lines that share moves share what you remember of them. A move is due on the day your chance of recalling it drops to about 90%, and you're asked only for the part of a line that needs it, with a short run-up. Only your first try at a move each day counts, and a try that needed a hint doesn't count as remembered. Extra reps never push the date back, so hammering is always safe.

Keys while playing: `R` restarts the line, `H` gives a hint, `Esc` exits. In Learn, the left and right arrows step through. Settings has an option to type moves.

## Run it

Needs Node 24 or newer.

```sh
npm install
npm run dev           # local app
npm test              # rules and PGN tests
npm run build         # production build in dist/
npm run build:single  # everything in one HTML file, for playtests
```

A single-file page may not be allowed to reach Lichess. Set `OPENFILE_STARTER` to a local PGN of the starter study to pack it in, and don't commit or share that file: the study is its author's work.

### Android

```sh
npm run build && npx cap sync android
cd android && ./gradlew assembleDebug
```

This needs Java 21 and the Android SDK. GitHub Actions also builds a test APK on every push and tries it on an emulated phone. The latest one that passed is always at [openfile-test.apk](https://github.com/lukenapier/openfile-chess-trainer/releases/download/test-build/openfile-test.apk). It installs as a separate app called Openfile Test. [docs/RELEASING.md](docs/RELEASING.md) covers signing and releases.

## Layout

- `src/core`: lines, repertoires, planning, hammer rules and storage. No UI code.
- `src/ui`: screens, board, sound and effects. Pieces and sounds are original and made in code.
- `android`: the Android app, including the Lichess page that opens inside it.
- `tools/icons.cjs`: draws the app icons.
- `tools/openings.mjs`: packs the opening names, from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).

## Licence

[GPL-3.0-or-later](LICENSE). Board by [Chessground](https://github.com/lichess-org/chessground), rules by [chessops](https://github.com/niklasf/chessops), both GPL. Fonts are Lilita One and Figtree, under the OFL.
