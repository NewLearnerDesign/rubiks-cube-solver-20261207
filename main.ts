// Rubik's Cube solver entry for make.fun (rubiks-cube-solver-01).
//
// Reads /input/<id>/cube.txt for every instance id, writes
// /output/<id>/solution.txt with the shortest solution the node-budgeted
// two-phase search finds. Deterministic: the search is cut off by node
// count, never by the wall clock, so two runs give byte-identical output.
//
// Node 22, stdlib only. Local run on the practice set:
//   mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './solver/cube.ts';
import { solveCube } from './solver/search.ts';
import { initTables } from './solver/tables.ts';

// Nodes of two-phase search per cube. Calibrated so ten cubes plus the
// one-off table build land well inside the 60 s wall on this machine and
// leave room for the slower grading sandbox and a harder final set.
// Measured on the practice set: 8M nodes scores ~640k, 20M scores
// ~667k, 40M scores the same as 20M (the search plateaus there), so
// 20M is the sweet spot. The slowest practice cube needs ~2.6M nodes
// just for its first solution, so the budget also has ample headroom
// for a harder final cube to be answered at all.
const NODES_PER_CUBE = 20_000_000;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

initTables();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  let text = '';
  if (cube !== null) {
    const { moves } = solveCube(cube, NODES_PER_CUBE);
    if (moves !== null) text = moves.map(moveName).join(' ');
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), text + '\n');
}
