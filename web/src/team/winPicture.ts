// Draws the win card as a picture, on the fan's own phone. Everything in it is drawn by this
// code: there are no photos, no AI image and nothing to download. It loads only after a win.
import { CARD_HEIGHT as HEIGHT, CARD_WIDTH as WIDTH, type WinCard } from './winCard.ts';

const DISPLAY = "'Barlow Condensed', 'Arial Narrow', sans-serif";
const NIGHT = '#090b0a';
const INK = '#f3f6f2';
const SOFT = '#b4beb7';
const GOLD = '#ffd35c';
const SKIN = '#8a5a3c';
/** Where the players stand. */
const GROUND = 975;

type Pen = CanvasRenderingContext2D;
type Point = [x: number, y: number];

/** `colour` is the team's, and `site` is the address at the bottom of the card. */
export async function drawWinPicture(card: WinCard, colour: string, site: string): Promise<Blob> {
  // Without this, a card drawn before the font arrives would use another one.
  await document.fonts.load(`italic 800 100px ${DISPLAY}`).catch(() => []);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('This browser cannot draw the card');

  drawGround(pen, colour);
  drawConfetti(pen, colour);
  drawPlayers(pen, card, colour);
  drawWords(pen, card, colour, site);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The card could not be saved'))),
      'image/jpeg',
      0.92,
    );
  });
}

/** The same numbers every time, so the crowd and the confetti look scattered but never change. */
function scatter(index: number, step: number): number {
  return ((index + 1) * step) % 1;
}

function drawGround(pen: Pen, colour: string) {
  pen.fillStyle = NIGHT;
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  glow(pen, WIDTH / 2, 760, 760, colour, 0.5);

  for (const isRight of [false, true]) {
    pen.save();
    if (isRight) {
      pen.translate(WIDTH, 0);
      pen.scale(-1, 1);
    }
    drawSide(pen, colour);
    pen.restore();
  }

  // The outfield, with its mown stripes, and the pitch.
  pen.save();
  pen.beginPath();
  pen.ellipse(WIDTH / 2, 1250, 980, 370, 0, 0, Math.PI * 2);
  pen.clip();
  pen.fillStyle = '#12351f';
  pen.fillRect(0, 860, WIDTH, HEIGHT);
  pen.fillStyle = '#184529';
  for (let stripe = -6; stripe < 6; stripe += 2) {
    fillShape(pen, [
      [540 + stripe * 70, 860], [540 + (stripe + 1) * 70, 860],
      [540 + (stripe + 1) * 190, HEIGHT], [540 + stripe * 190, HEIGHT],
    ]);
  }
  pen.fillStyle = '#a98f5f';
  fillShape(pen, [[440, 915], [640, 915], [780, HEIGHT], [300, HEIGHT]]);
  pen.restore();
  glow(pen, WIDTH / 2, GROUND, 420, colour, 0.35);
}

/** One floodlight and one stand full of fans, on the left. The right side is its mirror image. */
function drawSide(pen: Pen, colour: string) {
  // The beam, from the lamps to the players.
  const beam = pen.createLinearGradient(110, 560, 560, 1000);
  beam.addColorStop(0, alpha('#ffffff', 0.22));
  beam.addColorStop(1, alpha('#ffffff', 0));
  pen.fillStyle = beam;
  fillShape(pen, [[60, 570], [180, 520], [860, 990], [330, 1010]]);

  line(pen, [[95, 600], [85, 900]], 9, '#48514c');
  line(pen, [[135, 600], [145, 900]], 9, '#48514c');
  line(pen, [[95, 640], [138, 700], [90, 770], [142, 830]], 5, '#48514c');
  glow(pen, 115, 555, 230, '#ffffff', 0.4);
  pen.fillStyle = '#ffffff';
  for (let lamp = 0; lamp < 12; lamp++) {
    dot(pen, 60 + (lamp % 4) * 37 - Math.floor(lamp / 4) * 5, 520 + Math.floor(lamp / 4) * 34 + (lamp % 4) * 5, 13);
  }

  pen.save();
  pen.beginPath();
  pen.moveTo(0, 730);
  pen.quadraticCurveTo(330, 770, 560, 915);
  pen.lineTo(0, 960);
  pen.closePath();
  pen.fillStyle = '#1b221e';
  pen.fill();
  pen.clip();
  for (let fan = 0; fan < 620; fan++) {
    // Every third fan or so wears the winners' colour.
    pen.fillStyle = fan % 7 < 3 ? alpha(colour, 0.85) : alpha('#ffffff', 0.16 + scatter(fan, 0.618) * 0.2);
    dot(pen, scatter(fan, 0.7549) * 560 + scatter(fan, 0.311) * 9, 742 + scatter(fan, 0.5698) * 218, 5);
  }
  pen.restore();
  pen.beginPath();
  pen.moveTo(0, 730);
  pen.quadraticCurveTo(330, 770, 560, 915);
  pen.strokeStyle = colour;
  pen.lineWidth = 6;
  pen.stroke();

  // Phones flashing in the crowd.
  for (const [x, y] of [[60, 800], [150, 850], [250, 835], [215, 900], [350, 880], [30, 890]]) {
    glow(pen, x, y, 34, '#ffffff', 0.9);
    pen.fillStyle = '#ffffff';
    dot(pen, x, y, 4);
  }
}

interface Pose {
  /** Where the hips are, from the player's spot on the ground. The other points are too. */
  hips: Point;
  neck: Point;
  /** From the shoulder to the hand. */
  arms: [Point[], Point[]];
  /** From the hip to the foot. */
  legs: [Point[], Point[]];
}

/** Leaping, with both hands on the trophy. */
const LEADER: Pose = {
  hips: [0, -210],
  neck: [0, -335],
  arms: [[[-34, -325], [-72, -395], [-38, -468]], [[34, -325], [72, -395], [38, -468]]],
  legs: [[[-18, -205], [-52, -125], [-36, -38]], [[18, -205], [66, -140], [58, -52]]],
};

/** Running in with an arm in the air. */
const RUNNER: Pose = {
  hips: [0, -165],
  neck: [18, -285],
  arms: [[[-14, -275], [-72, -318], [-88, -398]], [[46, -275], [96, -300], [128, -368]]],
  legs: [[[-14, -160], [-58, -92], [-104, -34]], [[16, -160], [44, -82], [30, 0]]],
};

/** On one knee, punching the air. */
const KNEELER: Pose = {
  hips: [0, -88],
  neck: [14, -205],
  arms: [[[-18, -195], [-74, -222], [-84, -300]], [[44, -195], [84, -140], [62, -92]]],
  legs: [[[-14, -84], [-34, -8], [-104, -4]], [[16, -84], [82, -82], [82, 0]]],
};

function drawPlayers(pen: Pen, { wonWith }: WinCard, colour: string) {
  // Behind the players, so that it doesn't wash out their faces.
  glow(pen, WIDTH / 2, GROUND - 530, 250, GOLD, 0.75);
  drawStumps(pen, 945, GROUND + 14, wonWith === 'ball');
  drawPlayer(pen, RUNNER, 325, GROUND - 14, 0.92, colour);
  drawPlayer(pen, RUNNER, 775, GROUND - 24, -0.88, colour);
  drawPlayer(pen, KNEELER, 180, GROUND + 22, 0.9, colour);
  // The winning side's tool: a bat in the hand, or the ball.
  if (wonWith === 'bat') {
    line(pen, [[243, 610], [228, 575]], 9, '#2b322e');
    line(pen, [[227, 572], [191, 480]], 25, '#e2c08d');
  } else {
    drawBall(pen, 239, 588);
  }
  drawPlayer(pen, LEADER, WIDTH / 2, GROUND + 8, 1.02, colour);
  drawTrophy(pen, WIDTH / 2, GROUND - 470);
}

/** `size` is 1 for about 400 px tall. A negative one faces the other way. */
function drawPlayer(pen: Pen, pose: Pose, x: number, y: number, size: number, colour: string) {
  pen.fillStyle = 'rgb(0 0 0 / 40%)';
  pen.beginPath();
  pen.ellipse(x, y + 8, 105 * Math.abs(size), 15, 0, 0, Math.PI * 2);
  pen.fill();

  pen.save();
  pen.translate(x, y);
  pen.scale(size, Math.abs(size));
  const dark = mix(colour, '#000000', 0.45);
  const [hipX, hipY] = pose.hips;
  const [neckX, neckY] = pose.neck;

  for (const leg of pose.legs) {
    line(pen, leg, 35, dark);
    const foot = leg.at(-1)!;
    line(pen, [foot, [foot[0] + 20, foot[1] + 2]], 24, INK);
  }
  const [backArm, frontArm] = pose.arms;
  drawArm(pen, backArm, mix(colour, '#000000', 0.2));

  // The shirt, wider at the shoulders, with a lighter stripe across it.
  pen.fillStyle = colour;
  pen.strokeStyle = colour;
  pen.lineWidth = 26;
  pen.lineJoin = 'round';
  pen.beginPath();
  pen.moveTo(neckX - 32, neckY + 16);
  pen.lineTo(neckX + 32, neckY + 16);
  pen.lineTo(hipX + 21, hipY);
  pen.lineTo(hipX - 21, hipY);
  pen.closePath();
  pen.stroke();
  pen.fill();
  const middle: Point = [(hipX + neckX) / 2, (hipY + neckY) / 2];
  line(pen, [[middle[0] - 32, middle[1] + 5], [middle[0] + 32, middle[1] - 5]], 13, mix(colour, '#ffffff', 0.6));
  drawArm(pen, frontArm, colour);

  // The head, looking up a little, with a cap.
  line(pen, [[neckX, neckY + 6], [neckX + 3, neckY - 16]], 22, SKIN);
  pen.fillStyle = SKIN;
  dot(pen, neckX + 5, neckY - 42, 30);
  pen.fillStyle = dark;
  pen.beginPath();
  pen.arc(neckX + 5, neckY - 46, 32, Math.PI * 0.95, Math.PI * 1.95);
  pen.closePath();
  pen.fill();
  line(pen, [[neckX + 26, neckY - 55], [neckX + 50, neckY - 63]], 9, dark);
  pen.restore();
}

function drawArm(pen: Pen, [shoulder, elbow, hand]: Point[], colour: string) {
  line(pen, [shoulder, elbow, hand], 21, SKIN);
  line(pen, [shoulder, elbow], 29, colour);
  pen.fillStyle = SKIN;
  dot(pen, hand[0], hand[1], 15);
}

function drawTrophy(pen: Pen, x: number, y: number) {
  pen.strokeStyle = GOLD;
  pen.lineWidth = 11;
  for (const side of [-1, 1]) {
    pen.beginPath();
    pen.ellipse(x + side * 54, y - 78, 25, 31, 0, 0, Math.PI * 2);
    pen.stroke();
  }
  const metal = pen.createLinearGradient(x - 60, 0, x + 60, 0);
  metal.addColorStop(0, '#c98a1b');
  metal.addColorStop(0.35, '#fff3c4');
  metal.addColorStop(0.6, GOLD);
  metal.addColorStop(1, '#b87812');
  pen.fillStyle = metal;
  pen.beginPath();
  pen.moveTo(x - 60, y - 125);
  pen.lineTo(x + 60, y - 125);
  pen.bezierCurveTo(x + 58, y - 45, x + 30, y - 28, x + 11, y - 22);
  pen.lineTo(x + 15, y + 2);
  pen.lineTo(x - 15, y + 2);
  pen.lineTo(x - 11, y - 22);
  pen.bezierCurveTo(x - 30, y - 28, x - 58, y - 45, x - 60, y - 125);
  pen.fill();
  pen.fillRect(x - 38, y, 76, 20);
}

function drawStumps(pen: Pen, x: number, y: number, isBroken: boolean) {
  const lean = isBroken ? [-26, 14, 46] : [0, 0, 0];
  lean.forEach((shift, index) => {
    const foot = x + (index - 1) * 24;
    line(pen, [[foot, y], [foot + shift, y - 132]], 10, isBroken ? '#ff6a5c' : '#f0dcb4');
  });
  if (isBroken) {
    line(pen, [[x - 30, y - 190], [x - 6, y - 204]], 8, '#ff6a5c');
    line(pen, [[x + 62, y - 172], [x + 80, y - 150]], 8, '#ff6a5c');
  } else {
    line(pen, [[x - 26, y - 138], [x + 26, y - 138]], 8, '#f0dcb4');
  }
}

function drawBall(pen: Pen, x: number, y: number) {
  glow(pen, x, y, 60, '#ffffff', 0.5);
  pen.fillStyle = '#ffffff';
  dot(pen, x, y, 17);
  line(pen, [[x - 6, y - 13], [x - 2, y], [x - 6, y + 13]], 3, '#8b948e');
}

function drawConfetti(pen: Pen, colour: string) {
  const colours = [colour, mix(colour, '#ffffff', 0.55), '#ffffff', GOLD];
  for (let piece = 0; piece < 230; piece++) {
    const x = scatter(piece, 0.618) * WIDTH;
    const y = 30 + scatter(piece, 0.755) * 930;
    // Less of it in the middle, where the words and the trophy are.
    if (Math.abs(x - WIDTH / 2) < (y < 380 ? 480 : 350)) continue;
    pen.save();
    pen.translate(x, y);
    pen.rotate(scatter(piece, 0.411) * Math.PI);
    pen.fillStyle = colours[piece % colours.length];
    const size = 13 + scatter(piece, 0.287) * 13;
    if (piece % 4 === 0) dot(pen, 0, 0, size / 2);
    else pen.fillRect(-size / 2, -size * 0.75, size, size * 1.5);
    pen.restore();
  }
}

function drawWords(pen: Pen, { team, margin, scores, heroes }: WinCard, colour: string, site: string) {
  pen.textAlign = 'center';
  pen.fillStyle = INK;
  write(pen, 'KRIKBUZZ LIVE', WIDTH / 2, 70, 46);

  pen.shadowColor = 'rgb(0 0 0 / 60%)';
  pen.shadowBlur = 26;
  pen.fillStyle = colour;
  write(pen, 'HURRAY!', WIDTH / 2, 246, 220);
  pen.fillStyle = INK;
  write(pen, `${team} ${margin}`.toUpperCase(), WIDTH / 2, 342, 96);
  pen.shadowBlur = 0;
  pen.shadowColor = 'transparent';

  // The grass darkens towards the bottom, so the last line is easy to read.
  const shade = pen.createLinearGradient(0, 1000, 0, 1290);
  shade.addColorStop(0, alpha(NIGHT, 0));
  shade.addColorStop(1, alpha(NIGHT, 0.88));
  pen.fillStyle = shade;
  pen.fillRect(0, 1000, WIDTH, HEIGHT - 1000);

  // The numbers, on a dark panel for the same reason.
  pen.fillStyle = 'rgb(9 11 10 / 90%)';
  pen.beginPath();
  pen.roundRect(50, 1024, WIDTH - 100, 248, 28);
  pen.fill();
  pen.fillStyle = colour;
  pen.fillRect(78, 1024, WIDTH - 156, 7);
  scores.forEach((side, index) => {
    const y = 1100 + index * 68;
    pen.fillStyle = side.team === team ? colour : INK;
    pen.textAlign = 'left';
    write(pen, side.team, 92, y, 60, 560);
    pen.textAlign = 'right';
    write(pen, side.score, WIDTH - 250, y, 64);
    pen.fillStyle = SOFT;
    if (side.overs) write(pen, `${side.overs} ov`, WIDTH - 92, y, 42);
  });
  pen.textAlign = 'center';
  pen.fillStyle = INK;
  write(pen, heroes.join('   ·   '), WIDTH / 2, 1238, 46);

  // Every team and player is invented, and a picture travels without the app around it.
  pen.fillStyle = INK;
  write(pen, `Simulated match   ·   ${site}`, WIDTH / 2, 1320, 36);
}

/** Writes one line, smaller if it would be too wide. */
function write(pen: Pen, text: string, x: number, y: number, size: number, maxWidth = 960) {
  pen.font = `italic 800 ${size}px ${DISPLAY}`;
  const { width } = pen.measureText(text);
  if (width > maxWidth) pen.font = `italic 800 ${(size * maxWidth) / width}px ${DISPLAY}`;
  pen.fillText(text, x, y);
}

function line(pen: Pen, points: Point[], width: number, colour: string) {
  pen.beginPath();
  for (const [x, y] of points) pen.lineTo(x, y);
  pen.strokeStyle = colour;
  pen.lineWidth = width;
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  pen.stroke();
}

function fillShape(pen: Pen, points: Point[]) {
  pen.beginPath();
  for (const [x, y] of points) pen.lineTo(x, y);
  pen.closePath();
  pen.fill();
}

function dot(pen: Pen, x: number, y: number, radius: number) {
  pen.beginPath();
  pen.arc(x, y, radius, 0, Math.PI * 2);
  pen.fill();
}

/** Light that fades out in a circle. */
function glow(pen: Pen, x: number, y: number, radius: number, colour: string, strength: number) {
  const light = pen.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, alpha(colour, strength));
  light.addColorStop(1, alpha(colour, 0));
  pen.fillStyle = light;
  pen.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function channels(colour: string): number[] {
  return [1, 3, 5].map((start) => parseInt(colour.slice(start, start + 2), 16));
}

/** Both of these take colours like #2ee6c5. */
function alpha(colour: string, strength: number): string {
  return `rgb(${channels(colour).join(' ')} / ${strength})`;
}

function mix(colour: string, other: string, share: number): string {
  const others = channels(other);
  const mixed = channels(colour).map((value, index) => Math.round(value + (others[index] - value) * share));
  return `rgb(${mixed.join(' ')})`;
}
