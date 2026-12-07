// Two-phase solver (Kociemba), written for this entry.
//
// Policy — what makes this solver different from a first-solution
// two-phase run: it searches for the SHORTEST solution it can find
// inside a fixed node budget, instead of stopping at the first solution
// under 22 moves. The budget is counted in search nodes, never in wall
// time, so two runs of the entry produce byte-identical answers.
//
// Search shape (my own driver): phase 1 enumerates solutions into the
// subgroup <U,D,R2,F2,L2,B2> by iterative deepening, running phase 2 on
// every phase-1 solution it finds; the best total wins. The search starts
// by accepting any solution up to 22 moves, then keeps improving while
// the node budget lasts. If the budget runs out with nothing found, a
// short first-solution pass (up to 22 moves) runs as a fallback, so no
// cube is ever left unanswered.
//
// Note on the phase-1 prefix: each phase-1 solution carries its own copy
// of its moves, because the search path is overwritten as enumeration
// continues; a completion is only ever joined to the prefix it belongs to.

import { Cube } from './cube.ts';
import {
  IN_MOVES2,
  MOVES2,
  NEXT1,
  NEXT2,
  N_SLICE,
  N_SLICE_POS,
  PARITY_MOVE,
  cornerParity,
  flipOf,
  frtoBrOf,
  initTables,
  twistOf,
  ubToDfOf,
  urToUlOf,
  urfToDlfOf,
  type Tables,
} from './tables.ts';

export interface SolveResult {
  moves: number[] | null;
  nodes: number;
}

interface SearchState {
  t: Tables;
  budget: number;
  spent: number;
  stop: boolean;
  best: number[] | null;
  bestLen: number;
  path: Int8Array;
}

// Phase-1 distance: at least this many moves to reach the subgroup.
function dist1(s: SearchState, flip: number, twist: number, slice: number): number {
  const a = s.t.sliceFlip[flip * N_SLICE + slice];
  const b = s.t.sliceTwist[twist * N_SLICE + slice];
  return a > b ? a : b;
}

// Phase-2 distance: at least this many subgroup moves to solve.
function dist2(s: SearchState, urToDf: number, urfToDlf: number, slicePos: number, parity: number): number {
  const a = s.t.sliceUrParity[(urToDf * N_SLICE_POS + slicePos) * 2 + parity];
  const b = s.t.sliceUrfParity[(urfToDlf * N_SLICE_POS + slicePos) * 2 + parity];
  return a > b ? a : b;
}

// Depth-limited phase-2 search for a completion of exactly `togo` moves.
// Returns true on the first completion found (shortest at this depth).
function phase2(
  s: SearchState,
  depth: number,
  togo: number,
  urToDf: number,
  urfToDlf: number,
  slicePos: number,
  parity: number,
  last: number,
): boolean {
  if (++s.spent > s.budget) {
    s.stop = true;
    return false;
  }
  if (togo === 0) return dist2(s, urToDf, urfToDlf, slicePos, parity) === 0;
  if (dist2(s, urToDf, urfToDlf, slicePos, parity) > togo) return false;
  const next = NEXT2[last];
  for (let k = 0; k < next.length; k++) {
    const m = next[k];
    s.path[depth] = m;
    if (
      phase2(
        s,
        depth + 1,
        togo - 1,
        s.t.urToDf[urToDf * 18 + m],
        s.t.urfToDlf[urfToDlf * 18 + m],
        s.t.frtoBr[slicePos * 18 + m],
        PARITY_MOVE[parity][m],
        (m / 3) | 0,
      )
    ) {
      return true;
    }
    if (s.stop) return false;
  }
  return false;
}

interface Phase1Start {
  moves: number[];
  urfToDlf: number;
  urToDf: number;
  slicePos: number;
  parity: number;
  last: number;
}

interface Seeds {
  urfToDlf: number;
  slicePos: number;
  parity: number;
  frtoBr: number;
  urToUl: number;
  ubToDf: number;
}

// Run phase 2 on one phase-1 prefix of length d1. Tries completions from
// the pruning lower bound upward, while the total stays below bestLen.
function runPhase2(s: SearchState, d1: number, start: Phase1Start): void {
  const d2min = dist2(s, start.urToDf, start.urfToDlf, start.slicePos, start.parity);
  for (let d2 = d2min; d1 + d2 < s.bestLen; d2++) {
    if (phase2(s, d1, d2, start.urToDf, start.urfToDlf, start.slicePos, start.parity, start.last)) {
      s.best = [...start.moves, ...Array.from(s.path.subarray(d1, d1 + d2))];
      s.bestLen = d1 + d2;
      return;
    }
    if (s.stop) return;
  }
}

// Enumerate phase-1 solutions of exactly `togo` more moves, running
// phase 2 on each as it is found. Enumeration stops when the node budget
// is spent.
function phase1(
  s: SearchState,
  depth: number,
  togo: number,
  flip: number,
  twist: number,
  slice: number,
  last: number,
  seeds: Seeds,
): void {
  if (++s.spent > s.budget) {
    s.stop = true;
    return;
  }
  if (s.stop) return;
  if (togo === 0) {
    if (dist1(s, flip, twist, slice) !== 0) return;
    // A phase-1 solution ending in a subgroup move is the same sequence
    // with a shorter phase 1; skip it to avoid duplicate work.
    if (depth > 0 && IN_MOVES2[s.path[depth - 1]]) return;
    // Replay the prefix to get the phase-2 start coordinates.
    let urf = seeds.urfToDlf;
    let frtoBr = seeds.frtoBr;
    let parity = seeds.parity;
    let urToUl = seeds.urToUl;
    let ubToDf = seeds.ubToDf;
    for (let i = 0; i < depth; i++) {
      const m = s.path[i];
      urf = s.t.urfToDlf[urf * 18 + m];
      frtoBr = s.t.frtoBr[frtoBr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urToUl = s.t.urToUl[urToUl * 18 + m];
      ubToDf = s.t.ubToDf[ubToDf * 18 + m];
    }
    const urToDf = s.t.merge[urToUl * 336 + ubToDf];
    if (urToDf < 0) return;
    const start: Phase1Start = {
      moves: Array.from(s.path.subarray(0, depth)),
      urfToDlf: urf,
      urToDf,
      slicePos: frtoBr,
      parity,
      last: depth === 0 ? 6 : (s.path[depth - 1] / 3) | 0,
    };
    runPhase2(s, depth, start);
    return;
  }
  if (dist1(s, flip, twist, slice) > togo) return;
  const next = NEXT1[last];
  for (let k = 0; k < next.length; k++) {
    const m = next[k];
    s.path[depth] = m;
    phase1(
      s,
      depth + 1,
      togo - 1,
      s.t.flip[flip * 18 + m],
      s.t.twist[twist * 18 + m],
      (s.t.frtoBr[slice * N_SLICE_POS * 18 + m] / N_SLICE_POS) | 0,
      (m / 3) | 0,
      seeds,
    );
    if (s.stop) return;
  }
}

/**
 * Solve one cube. `nodes` is the node budget for the best-search; the
 * fallback gets a small extra budget of its own. Returns the shortest
 * solution found, else the fallback solution (up to 22 moves), else null.
 */
export function solveCube(cube: Cube, nodes: number): SolveResult {
  const t = initTables();
  const s: SearchState = {
    t,
    budget: nodes,
    spent: 0,
    stop: false,
    best: null,
    bestLen: 23, // accept solutions of 22 moves or fewer, then improve
    path: new Int8Array(64),
  };
  const flip0 = flipOf(cube);
  const twist0 = twistOf(cube);
  const frtoBr0 = frtoBrOf(cube);
  const slice0 = (frtoBr0 / N_SLICE_POS) | 0;
  const parity0 = cornerParity(cube);
  const urf0 = urfToDlfOf(cube);
  const urToUl0 = urToUlOf(cube);
  const ubToDf0 = ubToDfOf(cube);
  const seeds: Seeds = {
    urfToDlf: urf0,
    slicePos: frtoBr0,
    parity: parity0,
    frtoBr: frtoBr0,
    urToUl: urToUl0,
    ubToDf: ubToDf0,
  };

  for (let d1 = 0; d1 < s.bestLen && !s.stop; d1++) {
    phase1(s, 0, d1, flip0, twist0, slice0, 6, seeds);
  }

  if (s.best !== null) return { moves: s.best, nodes: Math.min(s.spent, nodes) };

  // Fallback: first solution up to 22 moves, small extra budget. This
  // reuses the same search with a stop-at-first behaviour: temporarily
  // shrink the budget and let the normal loop run, but keep only the
  // first solution found by capping the depth loop at the first hit.
  s.budget = s.spent + 300_000;
  s.stop = false;
  s.bestLen = 23;
  for (let d1 = 0; d1 < s.bestLen && !s.stop && s.best === null; d1++) {
    phase1(s, 0, d1, flip0, twist0, slice0, 6, seeds);
  }
  return { moves: s.best, nodes: s.spent };
}
