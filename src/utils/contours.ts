/**
 * Topographic contours, drawn the way a survey map draws them: level lines of
 * ONE smooth landscape (a few hills and a gentle swell), traced with marching
 * squares, so lines never cross the way stacked rings around separate hills
 * do. Worked out when needed rather than shipped as path data.
 */
export const CONTOUR_W = 1600;
export const CONTOUR_H = 500;

export function contourPath(): string {
  const cell = 12.5;
  const cols = Math.round(CONTOUR_W / cell);
  const rows = Math.round(CONTOUR_H / cell);
  const hills = [
    { x: 330, y: 300, a: 1.0, sx: 270, sy: 190 },
    { x: 1080, y: 170, a: 1.25, sx: 340, sy: 220 },
    { x: 1510, y: 440, a: 0.8, sx: 220, sy: 170 },
    { x: 760, y: 480, a: 0.55, sx: 210, sy: 120 },
  ];
  const height = (x: number, y: number) =>
    hills.reduce((sum, h) => sum + h.a * Math.exp(-(((x - h.x) / h.sx) ** 2 + ((y - h.y) / h.sy) ** 2)), 0) +
    0.05 * Math.sin(x / 150) * Math.cos(y / 120);
  const grid: number[][] = [];
  for (let j = 0; j <= rows; j++) {
    grid.push([]);
    for (let i = 0; i <= cols; i++) grid[j].push(height(i * cell, j * cell));
  }
  const pt = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  let d = '';
  for (let level = 0.1; level < 1.3; level += 0.085) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        // Corners clockwise from top left, and which of them stand above the level.
        const tl = grid[j][i], tr = grid[j][i + 1], br = grid[j + 1][i + 1], bl = grid[j + 1][i];
        const index = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
        if (index === 0 || index === 15) continue;
        const x = i * cell;
        const y = j * cell;
        // Where the level crosses each edge, interpolated along it.
        const T = pt(x + (cell * (level - tl)) / (tr - tl), y);
        const R = pt(x + cell, y + (cell * (level - tr)) / (br - tr));
        const B = pt(x + (cell * (level - bl)) / (br - bl), y + cell);
        const L = pt(x, y + (cell * (level - tl)) / (bl - tl));
        const seg = (a: string, b: string) => `M${a}L${b}`;
        switch (index) {
          case 1: case 14: d += seg(L, B); break;
          case 2: case 13: d += seg(B, R); break;
          case 3: case 12: d += seg(L, R); break;
          case 4: case 11: d += seg(T, R); break;
          case 6: case 9: d += seg(T, B); break;
          case 7: case 8: d += seg(T, L); break;
          // Saddles: two separate crossings.
          case 5: case 10: d += seg(T, R) + seg(L, B); break;
        }
      }
    }
  }
  return d;
}
