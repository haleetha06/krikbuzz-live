// The first moderation step: finds clear abuse with a word list, in English, Hindi and Tamil,
// also when Hindi and Tamil are typed in English letters.
// It is instant and needs no AI. The AI check catches abuse that uses none of these words.

/** Blocked wherever they appear, even inside a longer word. */
const STEMS = [
  'fuck', 'nigger', 'faggot',
  'chutiy', 'chootiy', 'madarchod', 'maderchod', 'behenchod', 'behnchod', 'bhenchod', 'bahenchod',
  'bhosdi', 'bhosadi', 'चूतिय', 'चुतिय', 'मादरचोद', 'बहनचोद', 'भेनचोद', 'भोसड',
  'thevidiya', 'thevdiya', 'thevadiya', 'thevudiya', 'thayoli',
  'தேவிடியா', 'தேவுடியா', 'தேவடியா', 'தாயோளி', 'புண்டை', 'ஊம்பு', 'கண்டாரஓழி', 'கண்டாரோழி',
];

/** Blocked only as whole words, because they can be part of a harmless word or name. */
const WHOLE_WORDS = [
  'fck', 'fcking', 'fuk', 'fuker', 'cunt', 'cunts', 'bitch', 'bitches', 'bastard', 'bastards', 'asshole', 'assholes', 'dickhead',
  'whore', 'slut', 'nigga', 'retard', 'retarded', 'rapist', 'rape', 'raped', 'kys',
  'randi', 'gandu', 'harami', 'haramkhor', 'haramzada', 'haramzade', 'kamina', 'kamine',
  'kutte', 'kutiya', 'lavda', 'lavde', 'lauda', 'laude', 'bsdk', 'bkl', 'mkc', 'chinki',
  'रंडी', 'रण्डी', 'गांडू', 'गाँडू', 'हरामी', 'हरामखोर', 'हरामजादा', 'हरामजादे', 'कमीना', 'कमीने',
  'कुत्ते', 'कुतिया', 'चोद', 'लौड़ा', 'लौड़े',
  // Left out on purpose, because they are also everyday words: "otha" (single), "sunni" (a Muslim
  // group), "panni" (having done), "potta" (if put), "kuthi" (jump) and "மயிர்" (hair).
  'mairu', 'mayiru', 'mayru', 'mairuda', 'mayiruda', 'mairandi', 'mayirandi',
  'punda', 'pundai', 'pundamavan', 'pundamavane', 'kenapunda', 'koothi', 'koodhi', 'kenakoothi',
  'oombu', 'oombuda', 'oombi', 'ngotha', 'ngoththa', 'ongotha', 'ngommala', 'gommala', 'kandaroli',
  'oolu',
  'மயிரு', 'மயிறு', 'மசுரு', 'மயிராண்டி', 'புண்ட', 'கூதி', 'ஊம்பி', 'ஓத்தா', 'ங்கோத்தா', 'ஙோத்தா',
  'ங்கொம்மால', 'ஙொம்மால', 'ங்கொம்மா', 'ஓழு', 'வேசி',
];

/** Blocked only when aimed at someone: "you idiot" is abuse, "an idiotic shot" is not. */
const PHRASES = [
  /\b(you|u|ur|your|youre)( (r|are|a|an|all|people|guys|such|so|bloody|total|complete|absolute|stupid|dumb|fat|ugly))* (idiots?|morons?|losers?|stupid|dumb|trash|garbage|pathetic|scum|ugly)\b/,
  /\bkill (yourself|urself|yourselves)\b/,
  /\bgo (and )?die\b/,
  /\bhope (you|u|he|she|they) dies?\b/,
  /\b(will|ill|gonna|going to) (kill|stab|shoot|murder) (you|u)\b/,
  /\bi hate (you|u)\b/,
  /\bteri (ma+|behe?n) k[aio]\b/,
  /\b(behe?n|bhen) ke l[ao]u?d[ae]\b/,
  // Tamil: "poda naaye" (get lost, you dog). On its own, "naaye" can be Hindi for "new".
  /\b(po+da|po+di|va{2,}da) na+y[ea]y?\b/,
  tamil('(^| )(போடா|போடி|போ|வாடா) நாயே( |$)'),
  tamil('(^| )(போடா|போடி) நாய்( |$)'),
  tamil('^நாயே( (போடா|போடி|டா))?$'),
  // "poda" is also "to bowl", as in "over poda", so here it has to start the message.
  /^(de+i )?(po+da|po+di) na+[iy]\b/,
  // These count only at the end of a message. "dei naai vandhuduchu" means that a dog came,
  // "theru naai" is a street dog, and "panni" (pig) is also "having done".
  /\b(de+i|theru|sori) na+y[ea]y?( da| di)?$/,
  /\b(po+da|po+di|de+i|sori) (na+[iy]|pan+i)( da| di)?$/,
  tamil('(^| )(டேய்|அடேய்|தெரு|சொறி) நாயே( டா| டி)?$'),
  tamil('(^| )(போடா|போடி|டேய்|சொறி) (நாய்|பன்னி)( டா| டி)?$'),
  // "ookka paduthunga" is "encourage them", and "ommala mudiyum" is "you can do it".
  /\bo{2,}k{2,}a+( da| di)?$/,
  /\bo+m{2,}a+la+\b(?! mudi)/,
  tamil('(^| )ஒம்மால(?! முடி)( |$)'),
];

const LOOKALIKES: Record<string, string> = {
  '@': 'a', $: 's', '!': 'i', '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't',
};

const stem = new RegExp(STEMS.map(toPattern).join('|'), 'u');
const wholeWord = new RegExp(`^(${WHOLE_WORDS.map(toPattern).join('|')})$`, 'u');
const anyListed = new RegExp([...STEMS, ...WHOLE_WORDS].map(toPattern).join('|'), 'u');

export function hasAbusiveWords(text: string): boolean {
  const words = splitWords(text);
  return (
    words.some((word) => stem.test(word) || wholeWord.test(word)) ||
    anyListed.test(spelledOut(words)) ||
    PHRASES.some((phrase) => phrase.test(words.join(' ')))
  );
}

/** Lets letters repeat or be hidden with a star, so "fuck" also finds "fuuuck" and "f**k". */
function toPattern(word: string): string {
  const [first, ...rest] = simplify(word);
  return `${first}+` + rest.map((letter) => `[${letter}*]+`).join('');
}

function splitWords(text: string): string[] {
  const plain = simplify(text)
    // "b!tch" and "a$$hole". Only between letters, so "what a shot!" and "45 runs" stay the same.
    .replace(/(?<=\p{L}[@$!\d]*)[@$!\d](?=[@$!\d]*\p{L})/gu, (sign) => LOOKALIKES[sign] ?? sign)
    .replace(/['’]/g, '')
    // Nobody needs more than 6 of the same letter. This also keeps the patterns fast.
    .replace(/(.)\1{6,}/gu, (_run, letter: string) => letter.repeat(6));
  return plain.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}*]*/gu) ?? [];
}

/** A pattern in Tamil script, with its letters split up in the same way as the message's. */
function tamil(pattern: string): RegExp {
  return new RegExp(simplify(pattern), 'u');
}

/** Lower case, with accents, invisible characters and the Hindi nukta dot removed. */
function simplify(text: string): string {
  return text.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\u093c\p{Cf}]/gu, '');
}

/** Joins letters written one at a time: "f u c k" becomes "fuck". Other words are left out. */
function spelledOut(words: string[]): string {
  return words.map((word) => (word.length === 1 ? word : ' ')).join('');
}
