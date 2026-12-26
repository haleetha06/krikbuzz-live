// Shows what the AI writes with the instructions as they are now, and what our checks say.
// It sends one request, needs only GEMINI_API_KEY, and never touches the database.
import { SCRIPT_COUNT } from '../db/scripts.ts';
import { generateMatch } from '../sim/generator.ts';
import { clumsiness } from './commentaryPrompt.ts';
import { askForLines } from './commentaryWriter.ts';
import { Gemini } from './gemini.ts';
import { eventsOf, problemWith } from './lineCheck.ts';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error('Set GEMINI_API_KEY first. See .env.example.');

const matches = Array.from({ length: SCRIPT_COUNT }, (_, index) => generateMatch(index + 1));
// Two balls of every kind, so that rare ones such as a stumping are shown too.
const byKind = Map.groupBy(matches.flat(), (ball) => eventsOf(ball).join(' and '));
const balls = [...byKind.values()].flatMap((sameKind) => sameKind.slice(0, 2).map((ball) => ({ ball })));

const lines = await askForLines(new Gemini(apiKey), balls);
let refused = 0;
for (const [index, { ball }] of balls.entries()) {
  const line = lines.get(index) ?? '';
  const problem = problemWith(line, ball) ?? clumsiness(line);
  if (problem) refused += 1;
  console.log(`${problem ? 'REFUSED' : 'ok     '} [${eventsOf(ball).join(' and ')}] ${line}${problem ? `  (${problem})` : ''}`);
}
console.log(`${balls.length - refused} of ${balls.length} lines can be used`);
