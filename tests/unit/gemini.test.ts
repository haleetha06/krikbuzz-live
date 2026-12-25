import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { Gemini } from '../../server/src/ai/gemini.ts';

/** A Gemini that gets this answer instead of calling Google. */
function geminiAnswering(body: unknown, status = 200) {
  const send = vi.fn<typeof fetch>(
    async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );
  return { gemini: new Gemini('test-key', send), send };
}

const choice = { instructions: 'Is this rude?', options: { yes: 'Rude', no: 'Fine' }, input: 'hi' };
const writing = { instructions: 'Say hello', input: '{}', schema: z.object({ line: z.string() }) };
const decision = (picked: string) => ({
  answers: { answer: { type: 'choice', choice: picked, confidence: 0.9 } },
});

describe('choosing an option', () => {
  it('sends the text as data, apart from the instructions, and returns the pick', async () => {
    const { gemini, send } = geminiAnswering(decision('no'));
    expect(await gemini.choose(choice)).toBe('no');
    const [url, init] = send.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/decisions');
    expect(JSON.parse(init!.body as string)).toEqual({
      model: 'gemini-decision-2',
      input: 'hi',
      questions: {
        answer: { type: 'choice', instructions: 'Is this rude?', criteria: choice.options },
      },
    });
  });

  it('refuses a pick that was not an option', async () => {
    await expect(geminiAnswering(decision('maybe')).gemini.choose(choice)).rejects.toThrow('not an option');
  });

  it('says when Google blocked the text, and when it only failed', async () => {
    const blocked = geminiAnswering({ error: { code: 'safety', message: '' } }, 400).gemini;
    await expect(blocked.choose(choice)).rejects.toMatchObject({ blocked: true });
    const busy = geminiAnswering({ error: { code: 429 } }, 429).gemini;
    await expect(busy.choose(choice)).rejects.toMatchObject({ blocked: false });
  });
});

describe('a yes or no question', () => {
  const yesNo = (noul: unknown) => ({ answers: { answer: { type: 'noul', noul, confidence: 0.8 } } });

  it('returns the chance of yes', async () => {
    const { gemini, send } = geminiAnswering(yesNo(0.2));
    expect(await gemini.yesNo('Is this rude?', 'hi')).toBe(0.2);
    expect(JSON.parse(send.mock.calls[0][1]!.body as string)).toMatchObject({
      input: 'hi',
      questions: { answer: { type: 'noul', instructions: 'Is this rude?' } },
    });
  });

  it('fails when the answer is not a chance', async () => {
    await expect(geminiAnswering(yesNo('yes')).gemini.yesNo('?', 'hi')).rejects.toThrow('shape');
  });
});

describe('writing', () => {
  const reply = (text: string) => ({
    status: 'completed',
    steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text }] }],
  });

  it('returns data in the shape that was asked for', async () => {
    const { gemini } = geminiAnswering(reply('{"line":"hello"}'));
    expect(await gemini.write(writing)).toEqual({ line: 'hello' });
  });

  it('refuses another shape, broken JSON and an error page', async () => {
    for (const body of [reply('{"text":1}'), reply('hello'), '<html>']) {
      await expect(geminiAnswering(body).gemini.write(writing)).rejects.toThrow('Gemini answered');
    }
  });
});

it('fails instead of waiting when the network is down', async () => {
  const send = vi.fn<typeof fetch>().mockRejectedValue(new Error('timed out'));
  await expect(new Gemini('test-key', send).choose(choice)).rejects.toThrow('timed out');
  expect(send.mock.calls[0][1]!.signal).toBeInstanceOf(AbortSignal);
});

it('stops at our own daily limit', async () => {
  const { gemini, send } = geminiAnswering(decision('no'));
  for (let i = 0; i < 9_000; i++) await gemini.choose(choice);
  await expect(gemini.choose(choice)).rejects.toThrow('our own limit');
  expect(send).toHaveBeenCalledTimes(9_000);
});
