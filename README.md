# Openfile chess trainer

A free, open source app for drilling chess opening lines until they're automatic.

Load a Lichess study, a PGN or a file, pick your lines, and replay them as many times as you like. It runs in the browser and on Android, works offline, and has no accounts, ads or server.

## What it does

- **Today** brings back the lines you're about to forget, weakest first, and adds a few new ones. It shows no arrows, because pulling a move out of memory is what makes it stick. Miss a line and it returns a few lines later.
- **Learn** walks through each line with the author's notes and arrows.
- **Hammer** loops the lines you pick, with no limit.
- **Shuffle** mixes lines from any of your studies.
- **Trouble spots** drills only the moves you keep missing.

New users are offered [The Ponziani Guide](https://lichess.org/study/LLGCk9Bp) by fuxia, downloaded from Lichess when opened. Studies and progress stay on your device. Settings can save everything to one file, which is also how you move between the browser and Android.

### How it decides what's fading

Each line has a memory strength, worked out by [FSRS](https://github.com/open-spaced-repetition/ts-fsrs). A line is due on the day your chance of recalling it drops to about 90%. Only your first try at a line each day counts, and a try that needed a hint doesn't count as remembered. Extra reps never push the date back, so hammering is always safe.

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

This needs Java 21 and the Android SDK. GitHub Actions also builds a test APK on every push and tries it on an emulated phone. [docs/RELEASING.md](docs/RELEASING.md) covers signing and releases.

## Layout

- `src/core`: lines, hammer rules, mastery and storage. No UI code.
- `src/ui`: screens, board, sound and effects. Pieces and sounds are original and made in code.
- `android`: the Android app, including the Lichess page that opens inside it.
- `tools/icons.cjs`: draws the app icons.

## Licence

[GPL-3.0-or-later](LICENSE). Board by [Chessground](https://github.com/lichess-org/chessground), rules by [chessops](https://github.com/niklasf/chessops), both GPL. Fonts are Lilita One and Figtree, under the OFL.
