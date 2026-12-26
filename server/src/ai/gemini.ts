// The only file that talks to Google's Gemini. Everything here can fail (no quota, slow
// network, a blocked message), so every caller must have an answer ready that needs no AI.
import { z } from 'zod';

const API = 'https://generativelanguage.googleapis.com/v1beta';
/** Can only pick from options we give it. It cannot write text. */
const DECISION_MODEL = 'gemini-decision-2';
/** Writes text. */
export const WRITING_MODEL = 'gemini-3.5-flash-lite';

/** A fan is waiting for a decision. Nobody waits for writing. */
const DECISION_TIMEOUT_MS = 2_500;
const WRITING_TIMEOUT_MS = 30_000;

/** Our own caps, on top of Google's, so a mistake here can never send endless requests. */
const MAX_PER_DAY = { decisions: 9_000, interactions: 450 };
const DAY_MS = 24 * 60 * 60 * 1_000;

export class GeminiError extends Error {
  /** True when Google refused to read the text because it breaks its safety rules. */
  readonly blocked: boolean;

  constructor(message: string, blocked = false) {
    super(message);
    this.blocked = blocked;
  }
}

export interface Choice {
  instructions: string;
  /** Each option's name, and when it is the right one. The answer is always one of these names. */
  options: Record<string, string>;
  /** Text from a fan. It is sent as data, apart from the instructions. */
  input: string;
}

export interface WritingTask<T extends z.ZodType> {
  instructions: string;
  input: string;
  /** The shape the answer must have. */
  schema: T;
}

const choiceReply = z.object({ answers: z.object({ answer: z.object({ choice: z.string() }) }) });
/** "noul" is Google's name for a yes or no question. It holds the chance of yes, from 0 to 1. */
const yesNoReply = z.object({
  answers: z.object({ answer: z.object({ noul: z.number().min(0).max(1) }) }),
});

const interactionReply = z.object({
  steps: z.array(
    z.object({
      type: z.string(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
    }),
  ),
});

const BLOCKED_CODES = ['safety', 'prohibited_content', 'blocklist', 'content_blocked'];
const errorReply = z.object({ error: z.object({ code: z.union([z.string(), z.number()]) }) });

export class Gemini {
  private readonly apiKey: string;
  private readonly send: typeof fetch;
  private sentToday = { decisions: 0, interactions: 0 };
  private dayEndsAt = 0;

  /** Tests pass their own `send`, so they never reach Google. */
  constructor(apiKey: string, send: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.send = send;
  }

  /** Picks one of the options. */
  async choose(task: Choice): Promise<string> {
    const { instructions, options: criteria } = task;
    const reply = await this.decide(task.input, { type: 'choice', instructions, criteria });
    const { choice } = check(choiceReply, reply).answers.answer;
    if (!Object.hasOwn(task.options, choice)) {
      throw new GeminiError('Gemini picked something that was not an option');
    }
    return choice;
  }

  /** The chance, from 0 to 1, that the answer to a yes or no question about the text is yes. */
  async yesNo(question: string, text: string): Promise<number> {
    const reply = await this.decide(text, { type: 'noul', instructions: question });
    return check(yesNoReply, reply).answers.answer.noul;
  }

  private decide(input: string, answer: object): Promise<unknown> {
    const body = { model: DECISION_MODEL, input, questions: { answer } };
    return this.post('decisions', DECISION_TIMEOUT_MS, body);
  }

  /** Writes text in the shape of the schema. What it says must still be checked. */
  async write<T extends z.ZodType>(task: WritingTask<T>): Promise<z.infer<T>> {
    const schema: Record<string, unknown> = z.toJSONSchema(task.schema);
    delete schema.$schema; // Only says which version of JSON Schema this is.
    const reply = await this.post('interactions', WRITING_TIMEOUT_MS, {
      model: WRITING_MODEL,
      system_instruction: task.instructions,
      input: task.input,
      response_format: { type: 'text', mime_type: 'application/json', schema },
      store: false,
    });
    const text = check(interactionReply, reply)
      .steps.filter((step) => step.type === 'model_output')
      .flatMap((step) => step.content ?? [])
      .map((part) => part.text ?? '')
      .join('');
    return check(task.schema, parseJson(text));
  }

  private async post(
    path: 'decisions' | 'interactions',
    timeoutMs: number,
    body: object,
  ): Promise<unknown> {
    this.countRequest(path);
    let response: Response;
    let text: string;
    try {
      response = await this.send(`${API}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      text = await response.text();
    } catch (error) {
      throw new GeminiError(`Gemini did not answer: ${(error as Error).message}`);
    }
    if (response.ok) return parseJson(text);

    const failure = errorReply.safeParse(tryJson(text));
    const code = failure.success ? String(failure.data.error.code) : '';
    throw new GeminiError(
      `Gemini answered ${response.status} ${code}`.trim(),
      BLOCKED_CODES.includes(code),
    );
  }

  private countRequest(path: 'decisions' | 'interactions'): void {
    if (Date.now() >= this.dayEndsAt) {
      this.sentToday = { decisions: 0, interactions: 0 };
      this.dayEndsAt = Date.now() + DAY_MS;
    }
    if (this.sentToday[path] >= MAX_PER_DAY[path]) {
      throw new GeminiError(`Reached our own limit of ${MAX_PER_DAY[path]} ${path} a day`);
    }
    this.sentToday[path] += 1;
  }
}

function check<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw new GeminiError('Gemini answered in an unexpected shape');
  return result.data;
}

function parseJson(text: string): unknown {
  const data = tryJson(text);
  if (data === undefined) throw new GeminiError('Gemini answered with broken JSON');
  return data;
}

function tryJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
