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
    'mairu', 'poda mayiru', 'MAIRUUUU', 'm@iru', 'ma1ru', 'm a i r u', 'm*iru', 'mayirandi', 'punda', 'p u n d a', 'pundaaa', 'p*nda',
    'thevidiya paiya', 'thevdiyapaiya', 'dei koothi', 'thayoli', 'oombu da', 'ngotha', 'ommala', 'poda naaye', 'theru naye',
    'மயிரு', 'போடா மயிரு', 'புண்டை', 'டேய் புண்ட', 'தேவிடியா பையா', 'தேவடியாபயலே', 'கூதி', 'ஊம்புடா', 'ஓத்தா', 'போடா நாயே',
    'டேய் நாயே', 'நாயே', 'நாயே போடா', 'வாடா நாயே', 'போடா நாய்', 'போடா பன்னி', 'டேய் பன்னி டா', 'ங்கொம்மா', 'ஓழு',
    'poda naai', 'Poda naai unakku enna theriyum', 'dei naai', 'dei panni', 'poda panni da', 'sori naai', 'ookka', 'oolu', 'gommala',
    'ookka da', 'dei ommala', 'ஒம்மால', 'theru naaye da', 'dei naaye', 'dei poda naai unakku enna theriyum', 'vaada naaye',
  ])('blocks %j', (text) => expect(hasAbusiveWords(text)).toBe(true));

  it.each([
    'he killed that ball', 'smashed him for six!', 'bowled him!', 'What a shot!!!', 'you beauty',
    'Cook and Dickson at the crease', 'Scunthorpe', 'Fukushima', 'that was a stupid shot', 'pitch is dead',
    'they will kill us in the powerplay', 'death overs now', 'need 45* from 30', '4 4 6 W 1 2',
    'R A S I N G H', 'you need 12 off 6', 'Niger', 'gend boundary ke paar', 'kya chakka mara!',
    'maar daala bowler ko', 'teri team haar gayi', 'क्या शॉट है', 'गेंद बाहर गई', 'छक्का!', '🔥🔥🔥', '*****',
    'semma shot da', 'vera level batting machi', 'enna da panni vechirukka', 'ball potta wicket thaan', 'poda dei, six adi',
    'otha run venum', 'Otha Sollala', 'summa kuthi adichan', 'mayirizhaiyil thappinaan', 'therukoothu', 'Soodhu Kavvum',
    'Sunni', 'naaye players aaye hai', 'Punjab da naye captain', 'Mysuru', 'pundit', 'pool la paathen', 'oorla mazhai', 'thala Dhoni', 'mass da',
    'செம்ம ஷாட் டா', 'சிக்ஸ் அடி', 'மயிரிழையில் தப்பினார்', 'மயிர்க்கூச்செறியும் ஆட்டம்', 'ஒத்த ரன் வேணும்', 'தெருக்கூத்து',
    'நாய் மைதானத்துக்குள்ள வந்துடுச்சு', 'தேவி அடித்தார்', 'பந்து போட்டா விக்கெட்', 'என்ன பண்ணி வச்சிருக்க',
    'நாயே வந்துச்சு மைதானத்துல', 'டேய் நாய் வந்துடுச்சு', 'தெரு நாய் உள்ள வந்துச்சு', 'ஊக்கம் கொடுங்க', 'ஒழுங்கா ஆடு', 'உங்கம்மா நலமா',
    'dei naai ground kulla vandhuduchu', 'theru naai ground la', 'dei panni mudi da', 'over poda panni win pannanga',
    'nalla panni', 'ookkam kudunga', 'oolal', 'oolong tea', 'kommala', 'ungomma nalama',
    'team-a ookka paduthunga', 'ookka parisu', 'ommala mudiyum da', 'ஒம்மால முடியும்', 'over poda naai vandhuduchu', 'vada naaye saaptuchu',
    'theru naaye ground-ku vandhuduchu', 'தெரு நாயே மைதானத்துல ஓடுது', 'sori naai onnu ground la irukku', 'சொறி நாய் ஒன்னு ground-ல இருக்கு',
    'dei naaye ground kulla vandhuduchu', 'டேய் நாயே வந்துச்சு', 'ellarum koodi aadunga', 'ஏழு ரன் வேணும்', 'கூடி ஆடுங்க',
  ])('allows %j', (text) => expect(hasAbusiveWords(text)).toBe(false));

  // Sign-up names go through the same check.
  it.each([
    'Mayilsamy', 'Mayuri', 'Maira', 'Máire', 'Pundalik', 'Pundarikakshan', 'Thevar', 'Devi Diya', 'DevDiya', 'Devadiga',
    'Vidya', 'Thayumanavan', 'Sethu', 'Sunny', 'Oormila', 'Omana', 'Kuthiraivel', 'Okkaliga', 'Halitha Begam', 'Muthuvel Karunanidhi',
    'மயில்சாமி', 'புண்டரீகாக்ஷன்', 'தேவயானி', 'தேவி', 'தாயுமானவன்', 'சேது', 'முத்துவேல்', 'கூத்தபிரான்', 'நாயகம்', 'நாயனார்',
  ])('allows the name %j', (name) => expect(hasAbusiveWords(name)).toBe(false));

  it('allows every team and player in the match', () => {
    expect(hasAbusiveWords(JSON.stringify(TEAMS))).toBe(false);
  });

  it('stays quick on a message made to be slow', () => {
    const nasty = ['b' + '*'.repeat(298) + 'z', 'm*a*d*'.repeat(50), 'm******a******'.repeat(21), 'g'.repeat(300), 't*h*e*v*'.repeat(37), 'ஊ*ம*'.repeat(75)];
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
