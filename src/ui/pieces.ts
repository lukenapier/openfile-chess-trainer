import classic from '@lichess-org/chessground/assets/chessground.cburnett.css?inline';
import type { Color, Role } from 'chessops/types';
import type { PieceSet } from '../core/store';

/** Original chunky piece set, drawn on a 100×100 grid. `f` body, `l` lit edge, `d` detail. */
const foot = '<path class="f" d="M27 73h46q9 0 9 9v3q0 5-5 5H23q-5 0-5-5v-3q0-9 9-9z"/>';
const shapes: Record<Role, string> = {
  pawn: `<path class="f" d="M38 50h24q0 14 9 25H29q9-11 9-25z"/><rect class="f" x="31" y="45" width="38" height="11" rx="5.5"/><circle class="f" cx="50" cy="31" r="16"/>${foot}<path class="l" d="M41 28q2-7 9-8"/>`,
  rook: `<path class="f" d="M33 42h34l3 33H30z"/><path class="f" d="M24 17q0-3 3-3h8q3 0 3 3v6h6v-6q0-3 3-3h6q3 0 3 3v6h6v-6q0-3 3-3h8q3 0 3 3v19q0 8-8 8H32q-8 0-8-8z"/>${foot}<path class="l" d="M32 34v3"/><path class="l" d="M40 54l-1 12"/>`,
  knight: `<path class="f" d="M31 75q0-14 12-23l3-6-11 6q-3 2-6 0l-6-5q-4-3-2-8l10-17q1-10 6-13 4-2 6 3l1 4q22 0 30 20 5 15 2 39z"/>${foot}<circle class="d" cx="41" cy="31" r="4"/><path class="l" d="M60 26q9 9 9 26"/>`,
  bishop: `<path class="f" d="M39 56h22q1 12 9 19H30q8-7 9-19z"/><path class="f" d="M50 17q20 14 20 28 0 13-13 13H43q-13 0-13-13 0-14 20-28z"/><circle class="f" cx="50" cy="14" r="7"/><path class="d-line" d="M53 40l9-10"/>${foot}<path class="l" d="M38 44q0-7 5-12"/>`,
  queen: `<path class="f" d="M29 57h42q-2 11 3 18H26q5-7 3-18z"/><path class="f" d="M29 60L18 31l17 11 15-22 15 22 17-11-11 29z"/><circle class="f" cx="17" cy="27" r="7"/><circle class="f" cx="50" cy="16" r="8"/><circle class="f" cx="83" cy="27" r="7"/>${foot}<path class="l" d="M34 52l-3-8"/>`,
  king: `<path class="f" d="M45 7h10v8h8v10h-8v12H45V25h-8V15h8z"/><path class="f" d="M50 41q8-10 20-7 14 5 9 20l-8 21H29l-8-21q-5-15 9-20 12-3 20 7z"/>${foot}<path class="l" d="M31 53q-3-8 3-10"/><path class="d-line" d="M50 48v15"/>`,
};

type Skin = Record<Color, { fill: string; edge: string; lit: string }>;
const skins: Record<Exclude<PieceSet, 'classic'>, Skin> = {
  forest: {
    white: { fill: '#fff4d9', edge: '#1b2a22', lit: '#ffffff' },
    black: { fill: '#24453a', edge: '#0a1812', lit: '#79ab94' },
  },
  ember: {
    white: { fill: '#ffe9cf', edge: '#4a1d10', lit: '#ffffff' },
    black: { fill: '#c2452a', edge: '#3a1108', lit: '#ffb199' },
  },
  contrast: {
    white: { fill: '#ffffff', edge: '#000000', lit: '#ffffff' },
    black: { fill: '#111111', edge: '#000000', lit: '#8c8c8c' },
  },
};

function pieceUrl(role: Role, color: Color, skin: Skin): string {
  const { fill, edge, lit } = skin[color];
  const detail = color === 'white' ? edge : '#fff4d9';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>.f{fill:${fill};stroke:${edge};stroke-width:5;stroke-linejoin:round}.l,.d-line{fill:none;stroke:${lit};stroke-width:4.5;stroke-linecap:round}.d{fill:${detail}}.d-line{stroke:${detail}}</style>${shapes[role]}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const rules = (skin: Skin, selector: string) =>
  (['white', 'black'] as const)
    .flatMap(color =>
      (Object.keys(shapes) as Role[]).map(
        role => `${selector}.${role}.${color}{background-image:${pieceUrl(role, color, skin)}}`,
      ),
    )
    .join('\n');

const style = document.createElement('style');

/** The app's own illustrations always use the forest set; only the board changes. */
export function installPieces(set: PieceSet): void {
  if (!style.isConnected) document.head.append(style);
  style.textContent = `${rules(skins.forest, '.piece')}\n${set === 'classic' ? classic : rules(skins[set], '.cg-wrap piece')}`;
}
