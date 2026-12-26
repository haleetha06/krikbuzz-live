import { describe, expect, it, vi } from 'vitest';
import { GeminiError } from '../../server/src/ai/gemini.ts';
import { ChatLimit } from '../../server/src/chat/chatLimit.ts';
import { aiFindsAbuse } from '../../server/src/chat/moderation.ts';
import { hasAbusiveWords } from '../../server/src/chat/wordCheck.ts';
import { TEAMS } from '../../server/src/sim/teams.ts';

describe('the chat limit', () => {
  it('allows 5 messages in any 10 seconds, and says how long to wait', () => {
    const limit = new ChatLimit();
    const answers = [0, 1_000, 2_000, 3_000, 4_000, 5_000].map((now) => limit.waitMs('asha', now));
    expect(answers).toEqual([0, 0, 0, 0, 0, 5_000]);
    expect(limit.waitMs('ravi', 5_000)).toBe(0); // Each fan has their own limit.
    expect(limit.waitMs('asha', 9_999)).toBe(1);
    expect(limit.waitMs('asha', 10_000)).toBe(0); // The first message is now 10 seconds old.
    expect(limit.waitMs('asha', 10_001)).toBe(999); // The second one is not.
  });
});

describe('the word check', () => {
  it.each([
    'fuck you', 'FUCKING useless', 'fuuuuuuuuuuck off', 'f u c k you', 'you are a f.u.c.k', 'f**k this',
    'sh1t team, you b!tch', 'a$$hole', 'f\u200buck', 'ｆｕｃｋ', 'fück you', 'You are an idiot',
    "you're so stupid", 'go die', 'kill yourself', "I'll kill you",
    'chutiya hai tu', 'ch00tiya', 'madarchod', 'bhen chod behenchod', 'Teri maa ki', 'saale kutte', 'bsdk', 'behen ke lode',
    'fck you', 'I hate you', 'you people are ugly',
    'तू चूतिया है', 'मादरचोद', 'भोसड़ी के', 'कुत्ते कमीने',
  ])('blocks %j', (text) => expect(hasAbusiveWords(text)).toBe(true));

  it.each([
    'he killed that ball', 'smashed him for six!', 'bowled him!', 'What a shot!!!', 'you beauty',
    'Cook and Dickson at the crease', 'Scunthorpe', 'Fukushima', 'that was a stupid shot', 'pitch is dead',
    'they will kill us in the powerplay', 'death overs now', 'need 45* from 30', '4 4 6 W 1 2',
    'R A S I N G H', 'you need 12 off 6', 'Niger', 'gend boundary ke paar', 'kya chakka mara!',
    'maar daala bowler ko', 'teri team haar gayi', 'क्या शॉट है', 'गेंद बाहर गई', 'छक्का!', '🔥🔥🔥', '*****',
  ])('allows %j', (text) => expect(hasAbusiveWords(text)).toBe(false));

  it('allows every team and player in the match', () => {
    expect(hasAbusiveWords(JSON.stringify(TEAMS))).toBe(false);
  });

  it('stays quick on a message made to be slow', () => {
    const nasty = ['b' + '*'.repeat(298) + 'z', 'm*a*d*'.repeat(50), 'm******a******'.repeat(21), 'g'.repeat(300)];
    const start = performance.now();
    nasty.forEach(hasAbusiveWords);
    expect(performance.now() - start).toBeLessThan(100);
  });
});

describe('the AI check', () => {
  const answering = (chance: number) => ({ yesNo: async () => chance });
  const failing = (error: Error) => ({ yesNo: () => Promise.reject(error) });

  it('blocks when the AI is at least 50% sure', async () => {
    expect(await aiFindsAbuse(answering(0.5), 'hello')).toBe(true);
    expect(await aiFindsAbuse(answering(0.49), 'hello')).toBe(false);
  });

  it('blocks a message that Google refuses to read', async () => {
    expect(await aiFindsAbuse(failing(new GeminiError('400 safety', true)), 'hello')).toBe(true);
  });

  it('allows the message when there is no AI, or it fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await aiFindsAbuse(undefined, 'hello')).toBe(false);
    expect(await aiFindsAbuse(failing(new GeminiError('Gemini answered 429')), 'hello')).toBe(false);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
