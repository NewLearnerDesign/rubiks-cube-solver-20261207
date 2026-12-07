// Kociemba coordinates, move tables and pruning tables for the two-phase
// solver, written for this entry. The coordinates are the standard cubejs
// ones (twist, flip, FRtoBR, URFtoDLF, URtoUL, UBtoDF, URtoDF); the code
// that builds them is my own. Tables are computed once at runtime, so the
// repository ships no lookup data at all.
//
// Why the 336x336 merge table is enough: after phase 1 the cube is in the
// subgroup <U,D,R2,F2,L2,B2>, where the edges UR,UF,UL (and UB,DR,DF) stay
// inside the eight U/D-layer slots, so their combination rank is one of
// C(8,3)=56 values and the coordinate stays below 56*6=336.

import { BASIC, Cube } from './cube.ts';

// ---------------------------------------------------------------- combinatorics

const cnk = (n: number, k: number): number => {
  if (n < k || k < 0) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i > n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};

const factorial = (n: number): number => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};

// Rank of a subset's positions (colex order) plus the Lehmer rank of their
// order. `perm` holds the cubie at each slot (length nSlots); the cubies
// start..start+count-1 are the subset. fromEnd mirrors the positions.
function permIndexGet(perm: number[], nSlots: number, start: number, count: number, fromEnd: boolean): number {
  const maxB = factorial(count);
  // positions of the subset, ascending
  const pos: number[] = [];
  const order: number[] = [];
  for (let j = 0; j < nSlots; j++) {
    if (perm[j] >= start && perm[j] < start + count) {
      pos.push(j);
      order.push(perm[j] - start);
    }
  }
  // combination rank
  let a = 0;
  if (fromEnd) {
    // mirror: work with q[i] = (nSlots-1) - pos[count-1-i]
    for (let i = 0; i < count; i++) {
      const q = nSlots - 1 - pos[count - 1 - i];
      a += cnk(q, i + 1);
    }
  } else {
    for (let i = 0; i < count; i++) a += cnk(pos[i], i + 1);
  }
  // Lehmer rank of the order
  let b = 0;
  for (let j = 0; j < count; j++) {
    let k = 0;
    for (let t = j + 1; t < count; t++) if (order[t] < order[j]) k++;
    b = b * (count - j) + k;
  }
  return a * maxB + b;
}

function permIndexSet(perm: number[], nSlots: number, start: number, count: number, fromEnd: boolean, index: number): void {
  const placement = permPlacement(nSlots, start, count, fromEnd, index);
  for (let j = 0; j < nSlots; j++) perm[j] = placement[j];
  // fill the rest with the remaining cubies in identity order
  let next = 0;
  for (let j = 0; j < nSlots; j++) {
    if (perm[j] !== -1) continue;
    while (next >= start && next < start + count) next++;
    perm[j] = next++;
  }
}

// The raw placement of one subset: the subset cubies at their ranked
// positions (in ranked order), -1 everywhere else.
function permPlacement(nSlots: number, start: number, count: number, fromEnd: boolean, index: number): number[] {
  const maxB = factorial(count);
  const b0 = index % maxB;
  let a = (index / maxB) | 0;
  // unrank the order (Lehmer)
  const rest: number[] = [];
  for (let i = 0; i < count; i++) rest.push(i);
  const order: number[] = new Array<number>(count);
  let b = b0;
  for (let j = 0; j < count; j++) {
    const f = factorial(count - 1 - j);
    const k = (b / f) | 0;
    b %= f;
    order[j] = rest.splice(k, 1)[0];
  }
  // unrank the positions (colex)
  const pos: number[] = new Array<number>(count);
  if (fromEnd) {
    const q: number[] = new Array<number>(count);
    let rem = a;
    for (let i = count - 1; i >= 0; i--) {
      let v = i;
      while (cnk(v + 1, i + 1) <= rem) v++;
      q[i] = v;
      rem -= cnk(v, i + 1);
    }
    for (let i = 0; i < count; i++) pos[i] = nSlots - 1 - q[count - 1 - i];
  } else {
    let rem = a;
    for (let i = count - 1; i >= 0; i--) {
      let v = i;
      while (cnk(v + 1, i + 1) <= rem) v++;
      pos[i] = v;
      rem -= cnk(v, i + 1);
    }
  }
  const placement = new Array<number>(nSlots).fill(-1);
  for (let i = 0; i < count; i++) placement[pos[i]] = start + order[i];
  return placement;
}

// ---------------------------------------------------------------- coordinates

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_FRtoBR = 11880;
export const N_SLICE = 495;
export const N_SLICE_POS = 24;
export const N_URFtoDLF = 20160;
export const N_URtoDF = 20160;
export const N_URtoUL = 1320;
export const N_UBtoDF = 1320;

export const twistOf = (c: Cube): number => {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + c.co[i];
  return v;
};

export const flipOf = (c: Cube): number => {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i];
  return v;
};

const setTwist = (c: Cube, twist: number): void => {
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    const ori = twist % 3;
    twist = (twist / 3) | 0;
    c.co[i] = ori;
    parity += ori;
  }
  c.co[7] = (3 - (parity % 3)) % 3;
};

const setFlip = (c: Cube, flip: number): void => {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    const ori = flip % 2;
    flip = (flip / 2) | 0;
    c.eo[i] = ori;
    parity += ori;
  }
  c.eo[11] = (2 - (parity % 2)) % 2;
};

export const cornerParity = (c: Cube): number => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (c.cp[j] > c.cp[i]) s++;
  return s % 2;
};

// ---------------------------------------------------------------- tables

export interface Tables {
  twist: Int32Array;
  flip: Int32Array;
  frtoBr: Int32Array;
  urfToDlf: Int32Array;
  urToDf: Int32Array;
  urToUl: Int32Array;
  ubToDf: Int32Array;
  merge: Int32Array;
  sliceFlip: Int16Array;
  sliceTwist: Int16Array;
  sliceUrfParity: Int16Array;
  sliceUrParity: Int16Array;
}

// Phase 2 moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
export const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
export { IN_MOVES2 };

// Moves allowed after a move of face f: no face twice running, opposite
// faces only in the order U D, R L, F B. last = 6 means "no previous move".
export const NEXT1: Int8Array[] = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) {
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
    }
  }
  return Int8Array.from(out);
});
export const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))),
);

// Parity change of a corner permutation under each of the 18 moves, by
// current parity (row 0: even parity in, row 1: odd parity in).
export const PARITY_MOVE: number[][] = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

// Build a move table: table[coord * 18 + m] = coord after move m.
// The cube is set to the coordinate with everything else solved; the
// coordinate's evolution under a move depends only on itself.
function buildMoveTable(
  size: number,
  get: (c: Cube) => number,
  set: (c: Cube, v: number) => void,
): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  for (let i = 0; i < size; i++) {
    // reset to solved, then set the coordinate
    cube.cp = [0, 1, 2, 3, 4, 5, 6, 7];
    cube.co = [0, 0, 0, 0, 0, 0, 0, 0];
    cube.ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    cube.eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    set(cube, i);
    for (let face = 0; face < 6; face++) {
      for (let p = 0; p < 3; p++) {
        cube.turn(face * 3);
        table[i * 18 + face * 3 + p] = get(cube);
      }
      cube.turn(face * 3); // fourth quarter turn restores the face
    }
  }
  return table;
}

// Breadth-first pruning table: table[state] = fewest moves to reach 0.
// `next(state, m)` gives the state after move m. Uses a queue, not a
// depth scan, so every entry is filled exactly once.
function buildPruningTable(size: number, moves: readonly number[], next: (i: number, m: number) => number): Int16Array {
  const table = new Int16Array(size).fill(-1);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i] + 1;
    for (const m of moves) {
      const j = next(i, m);
      if (j < 0 || j >= size) continue;
      if (table[j] === -1) {
        table[j] = d;
        queue[tail++] = j;
      }
    }
  }
  return table;
}

let cached: Tables | null = null;

export function initTables(): Tables {
  if (cached) return cached;
  const twist = buildMoveTable(N_TWIST, twistOf, setTwist);
  const flip = buildMoveTable(N_FLIP, flipOf, setFlip);
  const frtoBr = buildMoveTable(N_FRtoBR, (c) => permIndexGet(c.ep, 12, 8, 4, true), (c, v) => permIndexSet(c.ep, 12, 8, 4, true, v));
  const urfToDlf = buildMoveTable(N_URFtoDLF, (c) => permIndexGet(c.cp, 8, 0, 6, false), (c, v) => permIndexSet(c.cp, 8, 0, 6, false, v));
  const urToDf = buildMoveTable(N_URtoDF, (c) => permIndexGet(c.ep, 12, 0, 6, false), (c, v) => permIndexSet(c.ep, 12, 0, 6, false, v));
  const urToUl = buildMoveTable(N_URtoUL, (c) => permIndexGet(c.ep, 12, 0, 3, false), (c, v) => permIndexSet(c.ep, 12, 0, 3, false, v));
  const ubToDf = buildMoveTable(N_UBtoDF, (c) => permIndexGet(c.ep, 12, 3, 3, false), (c, v) => permIndexSet(c.ep, 12, 3, 3, false, v));

  // Merge: (URtoUL, UBtoDF) -> URtoDF, valid on post-phase-1 states only.
  // Combine the raw placements of edges 0..2 and 3..5, fill the other
  // slots with edges 6..11 in identity order, and read the URtoDF index.
  const merge = new Int32Array(336 * 336);
  for (let x = 0; x < 336; x++) {
    const px = permPlacement(12, 0, 3, false, x);
    for (let y = 0; y < 336; y++) {
      const py = permPlacement(12, 3, 3, false, y);
      const combined = new Array<number>(12).fill(-1);
      let bad = false;
      for (let i = 0; i < 12; i++) {
        if (px[i] !== -1) combined[i] = px[i];
        if (py[i] !== -1) {
          if (combined[i] !== -1) {
            bad = true;
            break;
          }
          combined[i] = py[i];
        }
      }
      if (bad) {
        merge[x * 336 + y] = -1;
      } else {
        let next = 6;
        for (let i = 0; i < 12; i++) if (combined[i] === -1) combined[i] = next++;
        merge[x * 336 + y] = permIndexGet(combined, 12, 0, 6, false);
      }
    }
  }

  const all18 = Array.from({ length: 18 }, (_, m) => m);
  // Phase-1 pruning: index = coord * 495 + slice, slice = FRtoBR // 24.
  // The slice transition uses FRtoBR = slice*24 (position 0) as its
  // representative: which slots hold slice edges depends only on the slice.
  const sliceFlip = buildPruningTable(N_SLICE * N_FLIP, all18, (i, m) => {
    const slice = i % N_SLICE;
    const fl = (i / N_SLICE) | 0;
    const nextSlice = ((frtoBr[(slice * N_SLICE_POS) * 18 + m] / N_SLICE_POS) | 0);
    return flip[fl * 18 + m] * N_SLICE + nextSlice;
  });
  const sliceTwist = buildPruningTable(N_SLICE * N_TWIST, all18, (i, m) => {
    const slice = i % N_SLICE;
    const tw = (i / N_SLICE) | 0;
    const nextSlice = ((frtoBr[(slice * N_SLICE_POS) * 18 + m] / N_SLICE_POS) | 0);
    return twist[tw * 18 + m] * N_SLICE + nextSlice;
  });
  // Phase-2 pruning: index = ((coord * 24) + slicePos) * 2 + parity.
  // In phase 2 the FRtoBR value itself is the slice position (< 24).
  const sliceUrfParity = buildPruningTable(N_SLICE_POS * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slicePos = ((i / 2) | 0) % N_SLICE_POS;
    const coord = (i / 2 / N_SLICE_POS) | 0;
    return (urfToDlf[coord * 18 + m] * N_SLICE_POS + frtoBr[slicePos * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  const sliceUrParity = buildPruningTable(N_SLICE_POS * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slicePos = ((i / 2) | 0) % N_SLICE_POS;
    const coord = (i / 2 / N_SLICE_POS) | 0;
    return (urToDf[coord * 18 + m] * N_SLICE_POS + frtoBr[slicePos * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });

  cached = { twist, flip, frtoBr, urfToDlf, urToDf, urToUl, ubToDf, merge, sliceFlip, sliceTwist, sliceUrfParity, sliceUrParity };
  return cached;
}

// Coordinate readers used by the search.
export const frtoBrOf = (c: Cube): number => permIndexGet(c.ep, 12, 8, 4, true);
export const urfToDlfOf = (c: Cube): number => permIndexGet(c.cp, 8, 0, 6, false);
export const urToUlOf = (c: Cube): number => permIndexGet(c.ep, 12, 0, 3, false);
export const ubToDfOf = (c: Cube): number => permIndexGet(c.ep, 12, 3, 3, false);
