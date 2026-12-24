// The Vireek master symbol (twin-E). ONE geometry. Never edit these numbers.
// master-symbol.test.mjs proves this file matches the React mark and the public SVGs.
export const MASTER_W = 174;
export const MASTER_H = 120;
export const MASTER_D =
  'M0 0H77V120H0V98H53V71H7V49H53V22H0ZM97 0H174V22H121V49H167V71H121V98H174V120H97Z';
/** The same outline as non-overlapping [x0, y0, x1, y1] rectangles, for dependency-free rasterising. */
export const MASTER_RECTS = [
  [0, 0, 53, 22], [53, 0, 77, 120], [0, 98, 53, 120], [7, 49, 53, 71],
  [97, 0, 121, 120], [121, 0, 174, 22], [121, 49, 167, 71], [121, 98, 174, 120],
];
