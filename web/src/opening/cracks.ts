// The shapes of the cracked glass. Always the same ones, worked out once from a few numbers.

type Point = [x: number, y: number];

/** The direction of each long crack in degrees, a little uneven like real glass. */
const DIRECTIONS = [4, 29, 61, 84, 117, 143, 176, 201, 238, 262, 291, 330];
/** How far from the hit each crack bends. The last one is past the edge of any screen. */
const DISTANCES = [34, 82, 150, 270, 900];

const round = (value: number) => Math.round(value * 10) / 10;

function pointOn(crack: number, step: number): Point {
  // Any uneven pattern will do. The bends must not line up, or it looks like a spider's web.
  const bend = Math.sin(crack * 12.9 + step * 7.7);
  const angle = ((DIRECTIONS[crack % DIRECTIONS.length] + bend * 7) * Math.PI) / 180;
  const distance = DISTANCES[step] * (1 + Math.sin(crack * 5.3 + step * 3.1) * 0.2);
  return [round(Math.cos(angle) * distance), round(Math.sin(angle) * distance)];
}

const line = (points: Point[]) => `M${points.map((point) => point.join(' ')).join('L')}`;

/** The long cracks, from the ball to the edges. */
export const CRACKS = DIRECTIONS.map((_, crack) =>
  line([[0, 0], ...DISTANCES.map((_, step) => pointOn(crack, step))]),
);

/** The short cracks that join two long ones. Some are missing on purpose. */
export const JOINS = DIRECTIONS.flatMap((_, crack) =>
  [0, 1, 2]
    .filter((step) => (crack + step * 2) % 4 !== 3)
    .map((step) => line([pointOn(crack, step), pointOn(crack + 1, step)])),
);

/** Pieces of glass around the hit, which fall out. */
export const PIECES = DIRECTIONS.map((_, crack) => {
  const step = crack % 2;
  const corners = [
    pointOn(crack, step), pointOn(crack, step + 1), pointOn(crack + 1, step + 1), pointOn(crack + 1, step),
  ];
  return `${line(corners)}Z`;
});
