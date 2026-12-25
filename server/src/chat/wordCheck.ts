// The first moderation step: finds clear abuse with a word list, in English, Hindi and Hinglish.
// It is instant and needs no AI. The AI check catches abuse that uses none of these words.

/** Blocked wherever they appear, even inside a longer word. */
const STEMS = [
  'fuck', 'nigger', 'faggot',
  'chutiy', 'chootiy', 'madarchod', 'maderchod', 'behenchod', 'behnchod', 'bhenchod', 'bahenchod',
  'bhosdi', 'bhosadi', 'चूतिय', 'चुतिय', 'मादरचोद', 'बहनचोद', 'भेनचोद', 'भोसड',
];

/** Blocked only as whole words, because they can be part of a harmless word or name. */
const WHOLE_WORDS = [
  'fck', 'fcking', 'fuk', 'fuker', 'cunt', 'cunts', 'bitch', 'bitches', 'bastard', 'bastards', 'asshole', 'assholes', 'dickhead',
  'whore', 'slut', 'nigga', 'retard', 'retarded', 'rapist', 'rape', 'raped', 'kys',
  'randi', 'gandu', 'harami', 'haramkhor', 'haramzada', 'haramzade', 'kamina', 'kamine',
  'kutte', 'kutiya', 'lavda', 'lavde', 'lauda', 'laude', 'bsdk', 'bkl', 'mkc', 'chinki',
  'रंडी', 'रण्डी', 'गांडू', 'गाँडू', 'हरामी', 'हरामखोर', 'हरामजादा', 'हरामजादे', 'कमीना', 'कमीने',
  'कुत्ते', 'कुतिया', 'चोद', 'लौड़ा', 'लौड़े',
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

/** Lower case, with accents, invisible characters and the Hindi nukta dot removed. */
function simplify(text: string): string {
  return text.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\u093c\p{Cf}]/gu, '');
}

/** Joins letters written one at a time: "f u c k" becomes "fuck". Other words are left out. */
function spelledOut(words: string[]): string {
  return words.map((word) => (word.length === 1 ? word : ' ')).join('');
}
