# Openfile: Project Spec

> "Openfile" is a placeholder name.

## 1. What we're building

A free, open source app for hammering chess opening lines until they're automatic, and enjoying it.

Pick a study from Lichess, import it, then replay its lines as many times as you want. If someone only wants to play the Ponziani 200 times tonight, the app should make that feel great.

- **Runs in the browser and as an Android `.apk`.**
- Free on GitHub. No ads, payments, accounts or server.
- Single-player only.
- Works offline once a study is imported.
- Has its own name, look, sounds and wording.

**The test for every feature:** does it help someone replay lines, or make replaying feel better? If not, leave it out.

## 2. Main loop

1. Open the app and tap **Keep going**.
2. Play the line. The app answers instantly.
3. Finish with a satisfying hit of sound, motion and progress.
4. The next rep starts right away. No menus.

A rep should take seconds. Restarting should take one tap or key press.

## 3. Getting courses

The app never generates courses. New users are offered one starter study, [The Ponziani Guide](https://lichess.org/study/LLGCk9Bp/p4clScVW) by fuxia, and can load any other. The starter is downloaded from Lichess when they open it, with credit to its author; its text is not kept in this repository.

### 3.1 Study explorer

Users can browse **every public study on Lichess**: search, topics, popular, newest and staff picks.

Lichess's API can export a study or list one user's studies, but it has no search across all studies. So the explorer uses Lichess's own study pages:

| Platform | How it works |
|---|---|
| Android | Lichess's study browser opens inside the app. On any study page, an **Import this study** button appears |
| Browser | Lichess opens in a new tab. The user copies the study link and pastes it into the app |
| Both | Quick buttons for popular openings open the matching Lichess search |
| Both | Enter a Lichess username to list that person's public studies inside the app |
| Android | Share a study link from any app straight to Openfile |

Do not scrape Lichess's search pages or keep a copy of its study list.

### 3.2 Importing

- Accept a study link, a chapter link, pasted PGN or a `.pgn` file.
- Private studies load after an optional Lichess sign-in (OAuth with PKCE, `study:read` only). If an owner has turned downloads off, say so and respect it.
- Preview before saving: choose chapters and which side to play.
- Turn variations into separate lines and keep the notes, arrows and highlights.
- Save to the device, with the study's title, author and link shown on the course page.
- **Refresh from Lichess** updates a study and keeps progress on unchanged lines.

**Cases to handle:** several moves for the user's own side, full example games, custom start positions, duplicate lines, chapters with no moves, very large studies, and private or deleted studies.

### 3.3 Repertoires

The user has one repertoire for White and one for Black. Studies are the library they're built from, and can still be learned and drilled by themselves.

- Add a line, some chapters or a whole study. It merges by position, so transpositions share what follows.
- One main move for each of the user's positions. Others are alternates: accepted in drills, never asked for.
- Within one study the first move given is the main one. Against moves already in the repertoire, the user is shown both and chooses. Theirs stays unless they switch.
- Build on the board: play moves to add them, swap the main move, leave out a reply, remove, write notes, undo.
- Drill White, Black or both together, from any position, or one study alone.
- Export as PGN, with alternates as variations.

Next: gaps (common replies with no answer), playing against the repertoire, and checking Lichess games against it.

## 4. Features

**P0** = first release, **P1** = next, **P2** = later.

### 4.1 Repetition modes

Learn and Hammer are two separate rooms, each with its own look and its own place in a study.

- **Learn** shows every note and arrow on every pass. It waits for the reader whenever there is something to read.
- **Hammer** is for speed: no notes, instant restarts, any mix of lines.

| Mode | What it does | Priority |
|---|---|---|
| Learn | Walk through a new line with notes and arrows | P0 |
| Hammer | Loop one line, a chosen group or a whole course, with no limit | P0 |
| Review | Spaced repetition (FSRS) brings back lines that are due | P0 |
| Shuffle | Random lines from one or more courses | P0 |
| Trouble spots | Loop only the moves you keep missing | P0 |
| Perfect run | See how many clean lines you can chain | P1 |
| Rush | Clear as many lines as you can before time runs out | P1 |

**Hammer options**

- Repeat forever, or set a target such as 10, 25 or 100 reps
- Start from move 1 or from where lines branch
- Adjustable reply speed, including instant
- Hints fade as a line gets stronger
- On a mistake: retry the move, restart the line or keep going

Hammering is never blocked because a line "isn't due". Extra reps count toward totals but don't push a review date too far ahead.

### 4.2 Making it feel good

| Feature | Details | Priority |
|---|---|---|
| Move feel | Snappy movement, crisp sound and light vibration on Android | P0 |
| Building combo | Correct moves raise the pitch and glow | P0 |
| Line finish | A short burst that never delays the next rep | P0 |
| Rep counter | Large live count for the line and session | P0 |
| Line mastery | Each line visibly levels up with clean reps | P0 |
| Gentle misses | Soft sound, clear correction, instant retry | P0 |
| Milestones | Bigger moments at 10, 50, 100 and 500 reps | P1 |
| Personal bests | Longest combo, fastest clean line, most reps in a day | P1 |
| Daily streak | Optional, with rest days | P1 |
| Session recap | Reps, accuracy and lines improved | P1 |
| Activity calendar | Reps per day | P1 |
| Unlockable looks | Boards and effects earned through reps | P2 |

Rewards come from doing reps. No paid boosts, no guilt messages. Every effect can be turned down or off.

### 4.3 Library and lines

| Feature | Details | Priority |
|---|---|---|
| My courses | Progress, due lines and last played | P0 |
| Line list | See, search and select lines | P0 |
| Pin a line | Put favourites one tap from home | P0 |
| Turn lines off | Skip lines without deleting them | P0 |
| Playlists | Mix lines from different courses | P1 |
| Find by position | Play moves to find matching lines | P1 |

### 4.4 Training help

| Feature | Details | Priority |
|---|---|---|
| Hint | Show the piece first, then the move | P0 |
| Notes | Always, first time only, or on tap | P0 |
| Step back and forward | Look through the current line | P0 |
| Accept other moves | Any move the study includes counts as correct | P0 |
| Open in Lichess | Jump to the position or original study | P0 |
| Engine check | Local Stockfish explains why a move is bad | P1 |
| Analysis board | Explore any position, PGN or FEN | P2 |

### 4.5 Settings and data

| Feature | Details | Priority |
|---|---|---|
| Look | Board colors, piece sets, light and dark | P0 |
| Feel | Separate sound, vibration and animation controls | P0 |
| Accessibility | Keyboard moves, screen reader labels, text size, reduced motion | P0 |
| Backup | Save and restore everything as one file | P0 |
| Reset | Per line or course, with confirmation | P0 |
| Reminders | Optional Android notification | P2 |

The backup file is also how users move between browser and Android, since there are no accounts.

### 4.6 Remembering

The app is a memory tool first. **Today** is the main button on the home screen.

- Show the lines closest to being forgotten, weakest first, with how likely each is to be remembered.
- Test before showing: no arrows or notes until a move is missed, then the note explains why.
- A try that needed help doesn't count as remembered.
- A missed line comes back a few lines later, until it's played without help.
- Mix lines from different studies and openings.
- Start only a few new lines a day, preferring ones already read in Learn.
- Count the first try of the day only, so cramming can't fake a strong memory.

## 5. Left out on purpose

- Online play, opponents and matches
- Leaderboards, rankings and competitions
- Accounts, profiles and social features
- Course publishing or a course marketplace
- AI-made courses
- Subscriptions, ads and tracking

## 6. Design direction

- Tactile and arcade-like: chunky pieces, warm colors, quick physical motion.
- Suggested palette: deep green, cream and bright coral. Dark mode gets its own tuning.
- The board fills the screen while training. Controls sit within thumb reach.
- Original logo, icons, effects and sounds.

## 7. Technical plan

| Part | Choice |
|---|---|
| App | TypeScript and React, one shared codebase |
| Browser version | Static site on GitHub Pages, installable and offline |
| Android version | Capacitor, built as a signed `.apk` |
| Board and rules | Chessground and chessops |
| Scheduling | `ts-fsrs` |
| Engine | Stockfish WASM, on the device |
| Storage | IndexedDB for studies and local storage for progress, on both. One set of code, so backups match |
| Releases | GitHub Actions builds the site and attaches the `.apk` to each release |

**Project licence:** GPL-3.0 is suggested, since Chessground, chessops and Stockfish use the GPL family. Confirm all dependencies before release.

**Signing:** keep the Android signing key backed up and out of the repository. Losing it means users can't update without reinstalling.

### Lichess endpoints

| Need | Endpoint |
|---|---|
| Whole study | `GET /api/study/{studyId}.pgn` |
| One chapter | `GET /api/study/{studyId}/{chapterId}.pgn` |
| A user's studies | `GET /api/study/by/{username}` |

Public studies need no login. Make one request at a time, and pause for a minute after a `429` response.

### Data model

- `Course`: id, title, side, author, source URL, imported date
- `Line`: id, course, moves, notes, shapes, enabled, pinned
- `Progress`: line, reps, clean reps, best time, mastery, FSRS state, due date
- `Miss`: line, move number, count, last missed
- `Session`: date, mode, reps, accuracy, longest combo
- `Playlist`: id, name, lines

## 8. Milestones

1. **Prove the feel:** board, one pasted PGN, Hammer mode, sound and motion. Don't move on until it's fun.
2. **Import:** study links, chapters, variations, notes and preview.
3. **Explorer:** Android in-app browser, browser flow and username lookup.
4. **Remember:** Learn, Review, Shuffle, mastery and backup.
5. **First release:** settings, accessibility, website and `.apk`.
6. **Next:** Trouble spots, Perfect run, Rush, playlists, personal bests and recap.

## 9. First release is done when

- A new user can go from opening the app to a first rep of a Ponziani study in under two minutes.
- The next rep starts in under half a second.
- 100 reps in a row work without a menu, slowdown or forced break.
- Any public Lichess study can be opened, previewed and imported, or gives a clear reason why not.
- Imported courses work in airplane mode.
- The site works in current Chrome, Firefox and Safari.
- The `.apk` installs and runs on a real Android phone.
- A backup from the browser restores on Android, and the other way round.

## 10. To test early

- Whether Lichess's study pages work well inside the Android app, including the Import button. If not, use the phone's browser and the share menu.
- How messy popular studies are when split into lines.
- Whether sound and vibration stay in time with fast moves on cheaper phones.
