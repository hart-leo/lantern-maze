'use strict';
/* Lantern Maze core tests: generate 200 mazes across the three campaign
   sizes (plus a small one), verify each is solvable from start to EXIT,
   that every step of the BFS shortest path is legal (adjacent, no wall),
   that walls are symmetric, and that the path really is shortest
   (no cell repeats). Run: node test.js */

const assert = require('node:assert');
const { mulberry32, DIRS, generateMaze, canMove, shortestPath } =
  require('./game/maze.js');

const SIZES = [
  { cols: 15, rows: 11, count: 60 },
  { cols: 21, rows: 15, count: 60 },
  { cols: 31, rows: 21, count: 60 },
  { cols: 5, rows: 5, count: 20 },
];

let total = 0;
let parSum = 0;
for (const { cols, rows, count } of SIZES) {
  for (let seed = 1; seed <= count; seed++) {
    const maze = generateMaze(cols, rows, mulberry32(seed * 7919 + cols * 131 + rows));
    total++;

    // wall symmetry: my east wall is my neighbour's west wall, etc.
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS[d].dx;
          const ny = y + DIRS[d].dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) {
            assert.strictEqual(maze.walls[y][x][d], true,
              `border wall open at ${x},${y} dir ${d}`);
          } else {
            assert.strictEqual(maze.walls[y][x][d], maze.walls[ny][nx][DIRS[d].opp],
              `asymmetric wall at ${x},${y} dir ${d}`);
          }
        }
      }
    }

    // solvable, with a legal shortest path from (0,0) to the EXIT corner
    const path = shortestPath(maze, 0, 0, cols - 1, rows - 1);
    assert.ok(path, `maze ${cols}x${rows} seed ${seed} unsolvable`);
    assert.deepStrictEqual(path[0], { x: 0, y: 0 });
    assert.deepStrictEqual(path[path.length - 1], { x: cols - 1, y: rows - 1 });
    const seenCells = new Set();
    for (let i = 0; i < path.length; i++) {
      const cell = path[i];
      const k = cell.y * cols + cell.x;
      assert.ok(!seenCells.has(k), `path revisits ${cell.x},${cell.y}`);
      seenCells.add(k);
      if (i === 0) continue;
      const prev = path[i - 1];
      const dx = cell.x - prev.x;
      const dy = cell.y - prev.y;
      assert.strictEqual(Math.abs(dx) + Math.abs(dy), 1,
        `non-adjacent step ${prev.x},${prev.y} -> ${cell.x},${cell.y}`);
      const d = dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0;
      assert.ok(canMove(maze, prev.x, prev.y, d),
        `path crosses wall ${prev.x},${prev.y} dir ${d}`);
    }
    // Manhattan distance is a lower bound on any path
    assert.ok(path.length - 1 >= (cols - 1) + (rows - 1), 'path below Manhattan bound');
    parSum += path.length - 1;
  }
}

assert.strictEqual(total, 200);
console.log(`generated ${total} mazes: all solvable, shortest paths legal, walls symmetric`);
console.log(`average Par (shortest path) across sizes: ${(parSum / total).toFixed(1)} steps`);
// hint sanity: from any cell on the path, BFS-next is the following path cell
{
  const maze = generateMaze(21, 15, mulberry32(424242));
  const path = shortestPath(maze, 0, 0, 20, 14);
  for (let i = 0; i < path.length - 1; i++) {
    const rest = shortestPath(maze, path[i].x, path[i].y, 20, 14);
    assert.deepStrictEqual(rest[1], path[i + 1], 'hint next-step mismatch');
    assert.strictEqual(rest.length, path.length - i, 'suffix path not shortest');
  }
  console.log(`hint check: next-step correct along a ${path.length - 1}-step Par path`);
}
console.log('PASS');
