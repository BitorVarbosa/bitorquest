// Speech written as prose, read back as spoken lines.
//
// The contract asks for every spoken line in a paragraph of its own, opened by a speaker tag. Claude keeps
// to it. Weaker open models (seen on Venice) often write dialogue the way a novel does:
//   Mira shakes her head. "Too risky," she says. "They'll catch you for sure."
// The game shows speech as bubbles, so a paragraph like that is read again here. What comes before the
// first spoken words stays narration; the spoken words become a line whose speaker is found from the words
// around them ("she says", "Mira asks", "you ask", the subject of the sentence just before); words between
// two spoken parts by the same speaker stay inside the line as gestures, as the contract itself allows.
// Nothing is invented: a paragraph whose speaker cannot be found is left exactly as it was.
//
// A speaker comes out as a tag in the words of the text: "you" for the protagonist, or a name or a label
// ("Mira", "Keth", "Watchman", "stall keeper"). The session resolves tags to people (speakers.ts).
//
// "She" and "he" are only ever someone the story speaks of that way, when it is known (decision 127): played
// on Venice, a woman's first words, "…," she says, went to the man who had spoken last, under his name.
import { fold, pronounIn, type Gendered } from '../speakers';
import type { StoryPart } from './parse';

/**
 * A speech line may carry a gesture between its spoken parts:
 *   "You told me the thing you could afford to." A dry breath that is almost a laugh. "That's why I believe you."
 * This splits such a line into spoken words and gestures in turn, starting with spoken words (the
 * first entry is empty when the line opens with a gesture). A line with no quotation marks is all speech.
 */
export function splitSpeech(line: string): string[] {
  const s = line.trim();
  if (!/["“”]/.test(s)) return [s];
  const segs: string[] = [''];
  let spoken = false;
  let depth = 0;
  let buf = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c !== '"' && c !== '“' && c !== '”') { buf += c; continue; }
    const prev = s[i - 1];
    const next = s[i + 1];
    const opens = c === '“' || (c === '"' && (prev === undefined || /[\s(\[—–-]/.test(prev)) && next !== undefined && !/\s/.test(next));
    if (!spoken) {
      if (opens) { segs.push(buf.trim()); buf = ''; spoken = true; depth = 0; } // a gesture ends, speech begins
      else buf += c; // a stray closing mark
    } else if (opens) { depth += 1; buf += c; } // a quotation inside the speech
    else if (depth > 0) { depth -= 1; buf += c; }
    else { segs.push(buf.trim()); buf = ''; spoken = false; } // speech ends
  }
  // What is left belongs to whichever kind was open; keep the alternation by padding with an empty entry.
  const even = segs.length % 2 === 0;
  if (buf.trim()) {
    if (spoken !== even) segs.push('');
    segs.push(buf.trim());
  }
  while (segs.length >= 2 && segs[0] === '' && segs[1] === '') segs.splice(0, 2);
  while (segs.length > 1 && segs[segs.length - 1] === '') segs.pop();
  return segs.length ? segs : [s];
}

/** How much of a manner a bubble's header shows. */
export const MANNER_MAX = 48;

/** A manner cut to fit a bubble's header, at a word, with an ellipsis. */
export function shortManner(m: string): string {
  const s = m.replace(/\s+/g, ' ').trim();
  if (s.length <= MANNER_MAX) return s;
  const cut = s.slice(0, MANNER_MAX + 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > MANNER_MAX / 2 ? cut.slice(0, at) : s.slice(0, MANNER_MAX)).replace(/[\s,;:.]+$/, '')}…`;
}

export interface SpeechContext {
  lang: 'en' | 'pt';
  /** What people in the story may be called at the start of a sentence: names, short names, first and last words. Not the protagonist's. */
  names: string[];
  /** The tag of the last line spoken before this reply, for a "she says" at its very start. */
  lastSpeaker: string | null;
  /** What the player typed this turn: a quote with no one named that mostly repeats it is the protagonist's. */
  said?: string;
  /** The protagonist's name (and first name): a line tagged with it is theirs, and never what a later "she" means. */
  you?: string[];
  /** Words for the people here beyond the usual ones ("stallholder", "watchmen"): their roles and groups' names. */
  nouns?: string[];
  /**
   * Whether the story speaks of someone as "she" or "he", by any name or id they may be tagged with, folded
   * (speakers.ts, speechPronouns): "she says" is never someone known as "he". Absent: nobody is known.
   */
  pronouns?: Record<string, Gendered>;
}

/** A pronoun that may stand for a speaker: "she", "he", or "they" (anyone). */
type Pronoun = Gendered | 'they';

/** Who a clause is about. A noun phrase ("the old woman", "the door") is `np`: a person only when its words say so. */
type Who = { kind: 'you' } | { kind: 'pronoun'; word: Pronoun } | { kind: 'name'; tag: string; np?: boolean } | { kind: 'thing' };

/** Words for people, so that "the old woman" can speak and "the door" cannot. */
const PERSON_NOUNS = new Set(('woman man girl boy child kid lady gentleman stranger guard keeper seller vendor merchant trader porter cook '
  + 'innkeeper barkeep bartender barmaid priest priestess soldier captain sergeant officer watchman warden clerk scribe farmer smith blacksmith '
  + 'fisherman fishmonger sailor beggar thief servant maid host hostess mother father sister brother wife husband daughter son friend elder '
  + 'healer midwife monk nun noble lord knight hunter guide courier driver drover rider figure youth apprentice master mistress owner '
  + 'landlord landlady patron customer traveler traveller pilgrim peddler crier herald messenger stallholder bandit raider mercenary '
  + 'sentry archer villager townsman miner laborer labourer worker boatman ferryman carter teamster urchin orphan widow grandmother grandfather '
  + 'uncle aunt cousin nephew niece novice acolyte steward butler page squire baker butcher tailor weaver mason carpenter fletcher '
  + 'mulher homem menina menino garota garoto criança senhora senhor estranho estranha guarda vendedor vendedora mercador comerciante '
  + 'carregador cozinheiro cozinheira taberneiro estalajadeiro sacerdote soldado capitão sargento oficial vigia escrivão fazendeiro ferreiro '
  + 'pescador marinheiro mendigo ladrão criado criada servo mãe pai irmã irmão esposa marido filha filho amigo amiga ancião curandeira parteira '
  + 'monge freira nobre cavaleiro caçador guia mensageiro cocheiro figura jovem aprendiz mestre dono dona cliente viajante peregrino velho velha').split(' '));
/** A noun in the singular, roughly ("watchmen" -> "watchman", "guards" -> "guard"). */
const singularOf = (w: string): string => (w.endsWith('men') ? `${w.slice(0, -3)}man` : w.endsWith('ies') && w.length > 4 ? `${w.slice(0, -3)}y` : /(?:ss|sh|ch|x)es$/.test(w) ? w.slice(0, -2) : w.endsWith('s') && !w.endsWith('ss') && w.length > 3 ? w.slice(0, -1) : w);

const VERBS: Record<SpeechContext['lang'], string> = {
  en: 'say says said ask asks asked reply replies replied answer answers answered whisper whispers whispered mutter mutters muttered '
    + 'murmur murmurs murmured shout shouts shouted call calls called cry cries cried add adds added continue continues continued snap '
    + 'snaps snapped growl growls growled hiss hisses hissed laugh laughs laughed sigh sighs sighed mumble mumbles mumbled demand demands '
    + 'demanded insist insists insisted explain explains explained admit admits admitted offer offers offered tell tells told warn warns '
    + 'warned interrupt interrupts interrupted breathe breathes breathed grunt grunts grunted retort retorts retorted counter counters '
    + 'countered agree agrees agreed repeat repeats repeated suggest suggests suggested note notes noted observe observes observed chuckle '
    + 'chuckles chuckled scoff scoffs scoffed yell yells yelled bark barks barked drawl drawls drawled rasp rasps rasped stammer stammers '
    + 'stammered protest protests protested begin begins began finish finishes finished press presses pressed prompt prompts prompted urge '
    + 'urges urged declare declares declared announce announces announced confirm confirms confirmed sneer sneers sneered groan groans '
    + 'groaned snort snorts snorted grumble grumbles grumbled speak speaks spoke exclaim exclaims exclaimed whimper whimpers whimpered plead '
    + 'pleads pleaded beg begs begged echo echoes echoed purr purrs purred muse muses mused',
  pt: 'diz disse dizia pergunta perguntou perguntava responde respondeu sussurra sussurrou murmura murmurou grita gritou exclama exclamou '
    + 'acrescenta acrescentou continua continuou retruca retrucou rebate rebateu explica explicou admite admitiu comenta comentou fala falou '
    + 'avisa avisou insiste insistiu completa completou emenda emendou resmunga resmungou ri riu suspira suspirou interrompe interrompeu '
    + 'concorda concordou repete repetiu sugere sugeriu observa observou declara declarou anuncia anunciou confirma confirmou chama chamou '
    + 'berra berrou rosna rosnou sibila sibilou bufa bufou implora implorou ordena ordenou garante garantiu afirma afirmou questiona '
    + 'questionou indaga indagou brinca brincou provoca provocou zomba zombou retoma retomou começa começou termina terminou balbucia '
    + 'balbuciou gagueja gaguejou geme gemeu',
};
const PRONOUN: Record<SpeechContext['lang'], RegExp> = { en: /^(?:she|he|they)\b/i, pt: /^(?:ela|ele|elas|eles)(?![\p{L}])/iu };
/** Which pronoun a word is: "elas" and "eles" are "they". */
const pronounWord = (w: string): Pronoun => {
  const f = w.toLowerCase();
  return f === 'she' || f === 'ela' ? 'she' : f === 'he' || f === 'ele' ? 'he' : 'they';
};
const SOMEONE: Record<SpeechContext['lang'], RegExp> = { en: /^(someone|somebody|everyone|everybody)\b/i, pt: /^(alguém|alguem|todos|todas)(?![\p{L}])/iu };
/** Verbs of speech that say how the words are said: kept as the line's manner when its attribution is taken out. */
const MANNER_VERBS = new Set(('whisper whispers whispered mutter mutters muttered murmur murmurs murmured shout shouts shouted snap snaps snapped '
  + 'growl growls growled hiss hisses hissed sigh sighs sighed laugh laughs laughed mumble mumbles mumbled stammer stammers stammered bark '
  + 'barks barked drawl drawls drawled rasp rasps rasped yell yells yelled cry cries cried plead pleads pleaded beg begs begged sneer sneers '
  + 'sneered groan groans groaned snort snorts snorted grumble grumbles grumbled purr purrs purred exclaim exclaims exclaimed chuckle chuckles '
  + 'chuckled scoff scoffs scoffed sussurra sussurrou murmura murmurou grita gritou exclama exclamou resmunga resmungou rosna rosnou sibila '
  + 'sibilou berra berrou suspira suspirou ri riu gagueja gaguejou balbucia balbuciou implora implorou geme gemeu').split(' '));
const YOU: Record<SpeechContext['lang'], RegExp> = { en: /^you\b/i, pt: /^(?:você|voce|tu)(?![\p{L}])/iu };
/** Words that open a noun phrase: "The stall keeper", "a Watchman", "uma mulher". */
const DETERMINER: Record<SpeechContext['lang'], RegExp> = { en: /^(?:one of the|another|the|an|a)\s+/i, pt: /^(?:um dos|uma das|outro|outra|uma|um|os|as|o|a)\s+/i };
/** A clause before the subject: "Before you can answer, a Watchman approaches", "De repente, Tobin diz". */
const LEADING_CLAUSE: Record<SpeechContext['lang'], RegExp> = {
  en: /^(?:before|after|when|as|while|once|then|suddenly|finally|still|without|with|behind|beside|across|inside|outside|at|in|on|from|for|by|meanwhile|now|again|instead|slowly|quickly|quietly|softly|eventually|moments later|at last|somewhere|nearby|elsewhere|overhead|below|above)\b[^,.!?"“”]{0,70},\s*/i,
  pt: /^(?:quando|enquanto|depois|antes|então|de repente|finalmente|ainda|sem|com|atrás|dentro|fora|no|na|em|por|agora|devagar|rapidamente|lentamente|logo|aos poucos|em algum lugar|perto|lá fora)(?![\p{L}])[^,.!?"“”]{0,70},\s*/iu,
};
/** Words that end a noun phrase: what comes next is what its person does. */
const NP_STOP = new Set(('is was are were has had does did can could will would who that which with from in at on and but to of for by as '
  + 'nod nods look looks turn turns step steps shake shakes smile smiles frown frowns glance glances lean leans shrug shrugs laugh laughs '
  + 'sigh sighs pause pauses stand stands sit sits wait waits watch watches stare stares point points reach reaches raise raises lower '
  + 'lowers cross crosses open opens close closes take takes give gives hand hands push pushes pull pulls walk walks move moves come comes '
  + 'go goes keep keeps hold holds eye eyes narrow narrows wipe wipes tap taps grin grins scowl scowls bow bows wave waves '
  + 'se que com de em na no da do está estava é era tem tinha e mas olha sorri acena balança cruza aponta ergue dá faz parece vira volta '
  + 'entra sai segura inclina franze encolhe levanta abaixa morde observa espera para fica').split(' '));
/** Capitalised words that open a sentence without being anyone's name. */
const NOT_A_NAME = new Set(('then there here it this that these those now somewhere suddenly finally still nobody everyone someone something '
  + 'nothing silence behind outside inside above below nearby elsewhere again later soon meanwhile yes no well ' + 'então ali aqui isso isto aquilo agora ninguém alguém algo nada silêncio depois sim não').split(' '));
/** Opening words of a noun phrase that do not belong in a label: "the nearest stall keeper" is a "stall keeper". */
const NP_SKIP = new Set('nearest other first second last same next closest mesmo mesma primeiro primeira'.split(' '));
/** Things that "say" what is written on them: their words are read, not spoken. */
const THINGS = /^(?:signs?|notes?|letters?|banners?|plaques?|inscriptions?|posters?|pages?|books?|scrolls?|maps?|labels?|carvings?|headlines?|boards?|placards?|messages?|cards?|ledgers?|writs?|placas?|bilhetes?|cartas?|cartaz|faixas?|inscrições|inscrição|páginas?|livros?|pergaminhos?|mapas?|rótulos?|mensagens?|avisos?|quadros?)$/i;
/** What may stand just before quoted words that are not speech: a name, a title, a word on a sign, a thought. */
const NOT_SPEECH = /\b(?:called|calls it|call it|named|titled|known as|labelled|labeled|marked|reads|read|words?|signed|as if to say|as if saying|thinks?|thought|wonders?|chamad[oa]s?|conhecid[oa]s? como|intitulad[oa]|escrito|palavras?|como se dissesse|pensa|pensou)\s*[:,]?\s*$/iu;
/**
 * A sentence about remembering, or about someone's words as such ("Hask's last words to you were",
 * "your own words come back to you", "as palavras do seu pai"): what follows was said some other time.
 */
const REMEMBERED = /\b(?:remembers?|remembered|recalls?|recalled|lembra|lembrou|recorda|recordou)\b|(?:\p{L}+['’]s|\b(?:your|his|her|their|my|our))\s+(?:own\s+|last\s+|first\s+|very\s+)?words?\b|\bpalavras?\s+d[eoa]s?\b/iu;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sentences = (s: string): string[] => s.split(/(?<=[.!?…])\s+(?=\S)/u).map((x) => x.trim()).filter(Boolean);
const endsSentence = (s: string): boolean => /[.!?…]['"”’)]*$/.test(s.trim());
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
const bare = (w: string): string => w.replace(/^["“”'‘’(]+|[,.;:!?…"“”'‘’)]+$/g, '');

interface Reader {
  lang: SpeechContext['lang'];
  names: RegExp | null;
  verbs: Set<string>;
  /** The words of what the player typed this turn (three letters or more, folded, common words left out). */
  said: Set<string>;
  /** The protagonist's names, folded. */
  you: Set<string>;
  /** Words for people: the usual ones and the roles and groups of the people here. */
  nouns: Set<string>;
  /** "She" or "he" by name, folded. */
  pronouns: Record<string, Gendered>;
}

/** Whether the story speaks of whoever a tag names as "she" or "he": as the people here are known, or by the words of a noun phrase ("the old woman"). */
function genderOf(r: Reader, tag: string): Gendered | null {
  const k = fold(tag);
  return (Object.hasOwn(r.pronouns, k) ? r.pronouns[k] : undefined) ?? pronounIn(tag);
}

/** Whether a pronoun may stand for whoever a tag names: "they" for anyone, "she" for anyone not known as "he". */
function fits(r: Reader, tag: string, word: Pronoun): boolean {
  if (word === 'they') return true;
  const g = genderOf(r, tag);
  return !g || g === word;
}

const foldWord = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
/** Words too common to tell a quote from the player's line. */
const COMMON = new Set(('the and you your yours her him his she they them their that this these those with for from what when where who why how '
  + 'ask asks asked tell tells told say says said into onto about there here then than are was were have has had not but all any '
  + 'que com para por uma você voce ela ele eles elas seu sua dos das nas nos pelo pela pergunta diz disse').split(' '));
/** Words of three letters or more, folded, for comparing a quote with what the player typed. */
const contentWords = (s: string): string[] => foldWord(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !COMMON.has(w));

/**
 * Whether quoted words repeat what the player typed: then they are the protagonist's ("We leave at dawn"
 * for 'I say: "We leave at dawn"'). Both ways, so that an answer that only takes up the player's question
 * ("Seen anyone from the Watch today? Every hour of it.") stays the other person's.
 */
function echoesPlayer(r: Reader, quote: string): boolean {
  const words = contentWords(quote);
  if (words.length < 3 || r.said.size < 3) return false;
  const inSaid = words.filter((w) => r.said.has(w)).length / words.length;
  const quoted = new Set(words);
  const inQuote = [...r.said].filter((w) => quoted.has(w)).length / r.said.size;
  return inSaid >= 0.6 && inQuote >= 0.6;
}

function readerFor(ctx: SpeechContext): Reader {
  const names = [...new Set(ctx.names.map((n) => n.trim()).filter((n) => n.length >= 2))].sort((a, b) => b.length - a.length);
  return {
    lang: ctx.lang,
    // Names as they are written, capitals and all: "the crowd" is not the Crowd.
    names: names.length ? new RegExp(`^(${names.map(escape).join('|')})(?:['’]s)?(?![\\p{L}\\d])`, 'u') : null,
    verbs: new Set(VERBS[ctx.lang].split(' ')),
    said: new Set(contentWords(ctx.said ?? '')),
    you: new Set((ctx.you ?? []).map((n) => foldWord(n).trim()).filter(Boolean)),
    nouns: new Set([...PERSON_NOUNS, ...(ctx.nouns ?? []).map((n) => singularOf(foldWord(n)))]),
    pronouns: ctx.pronouns ?? {},
  };
}

/** Whether a tag is the protagonist's ("you", or their name). */
const isYouTag = (r: Reader, tag: string): boolean => same(tag, 'you') || r.you.has(foldWord(tag).trim());

/** Whether who a clause is about is a person: a name, the protagonist, or a noun phrase with a word for people in it. */
function isPerson(r: Reader, who: Who | null): boolean {
  if (!who) return false;
  if (who.kind === 'you' || who.kind === 'pronoun') return true;
  if (who.kind !== 'name') return false;
  if (!who.np) return true;
  return who.tag.split(/[\s'’-]+/).some((w) => r.nouns.has(singularOf(foldWord(w))));
}

/** The people a sentence names or describes (known names, and noun phrases with a word for people), the protagonist left out. */
function peopleIn(r: Reader, sentence: string): Set<string> {
  const found = new Set<string>();
  const words = sentence.split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const rest = words.slice(i).join(' ');
    const m = nameAt(r, rest);
    // Past the whole name: "Captain Roth" is one person, not "Captain Roth" and then "Roth".
    if (m) { found.add(m[1]!.toLowerCase()); i += m[1]!.split(/\s+/).length - 1; continue; }
    if (DETERMINER[r.lang].test(rest)) {
      const who = subjectOf(r, rest, true);
      if (who?.kind === 'name' && who.np && isPerson(r, who)) found.add(who.tag.toLowerCase());
    }
  }
  return found;
}

/** Who a clause is about, from its first words. `strict`: a capitalised word that is not a known name does not count. */
function subjectOf(r: Reader, clause: string, strict: boolean): Who | null {
  const t = clause.trim().replace(/^[,;:—–-]\s*/, '').replace(LEADING_CLAUSE[r.lang], '');
  if (!t) return null;
  if (YOU[r.lang].test(t)) return { kind: 'you' };
  const pronoun = PRONOUN[r.lang].exec(t);
  if (pronoun) return { kind: 'pronoun', word: pronounWord(pronoun[0]) };
  // Someone the text does not name: "someone shouts", "alguém grita". A label, never anyone in particular.
  const someone = SOMEONE[r.lang].exec(t);
  if (someone) return { kind: 'name', tag: someone[1]![0]!.toUpperCase() + someone[1]!.slice(1).toLowerCase() };
  const named = nameAt(r, t);
  if (named) {
    // "Mira's letter" is the letter; "Mira's brother" is someone else; "Mira's voice" is Mira.
    const next = /^['’]s\s+([\p{L}]+)/u.exec(t.slice(named[1]!.length));
    if (next && THINGS.test(next[1]!)) return { kind: 'thing' };
    if (next && r.nouns.has(singularOf(foldWord(next[1]!)))) return { kind: 'name', tag: `${named[1]}'s ${next[1]}`, np: true };
    return { kind: 'name', tag: named[1]! };
  }
  const det = DETERMINER[r.lang].exec(t);
  if (det) {
    const np: string[] = [];
    for (const raw of t.slice(det[0].length).split(/\s+/)) {
      const w = bare(raw);
      const lower = w.toLowerCase();
      if (!w) break;
      if (np.length > 0 && (NP_STOP.has(lower) || /ly$/.test(lower) || (r.lang === 'en' && /(?:[^s]s|ed)$/.test(lower)))) break;
      if (np.length === 0 && NP_SKIP.has(lower)) continue;
      np.push(w);
      if (np.length >= 3 || /[,.;:!?…]$/.test(raw)) break;
    }
    if (!np.length) return null;
    return THINGS.test(np[np.length - 1]!) ? { kind: 'thing' } : { kind: 'name', tag: np.join(' '), np: true };
  }
  if (!strict) {
    // A name the story does not know yet: up to three capitalised words before a word in lower case ("Serra adds").
    const cap = /^((?:\p{Lu}[\p{L}'’-]+)(?:\s+(?:\p{Lu}[\p{L}'’-]+|of|da|de|do|dos|das)){0,3})(?=\s+\p{Ll})/u.exec(t);
    if (cap && !NOT_A_NAME.has(cap[1]!.split(/\s+/)[0]!.toLowerCase())) return { kind: 'name', tag: cap[1]! };
  }
  return null;
}

/** "she says", "Mira asks, frowning", "says Mira", "diz ela": a speaker named at the start of the words after a quote. */
function attributionAfter(r: Reader, after: string): Who | null {
  const t = after.trim().replace(/^[,;:—–-]\s*/, '');
  if (!t) return null;
  const words = t.split(/\s+/).map((w) => bare(w).toLowerCase());
  // Inverted: "says Mira", "pergunta ela".
  if (r.verbs.has(words[0] ?? '')) return subjectOf(r, t.slice(t.search(/\s/) + 1), false);
  const who = subjectOf(r, t, false);
  if (!who) return null;
  // The verb comes within a few words of the subject: "Mira says", "the old woman quietly says". (A thing
  // that "says" is returned as such: what it says is read, not spoken, and the caller leaves it alone.)
  return words.slice(1, 6).some((w) => r.verbs.has(w)) ? who : null;
}

/** "Mira turns to you and says," "Tobin asks:": a speaker named at the end of the words just before a quote. */
function attributionBefore(r: Reader, before: string): Who | null {
  const t = before.trim();
  if (!t || endsSentence(t)) return null;
  const last = sentences(t).pop() ?? '';
  const words = last.split(/\s+/).map((w) => bare(w).toLowerCase());
  if (!words.slice(-4).some((w) => r.verbs.has(w))) return null;
  return subjectOf(r, last, false);
}

/** Whether quoted words are speech, from their shape and from what stands around them. */
function isSpeech(r: Reader, quote: string, before: string, after: string): boolean {
  const q = quote.trim();
  const lead = sentences(before).pop() ?? '';
  if (!q || NOT_SPEECH.test(lead) || REMEMBERED.test(lead)) return false;
  // A name or a title inside a sentence that goes on after it ("they call the inn "the Drowned Rat" for a
  // reason"): no closing punctuation, and the sentence continues in lower case, with no verb of speech.
  if (!/[,.!?…—–-]$/.test(q) && /^\s*\p{Ll}/u.test(after) && !attributionAfter(r, after)) return false;
  return q.split(/\s+/).length >= 2 || /[,.!?…—–-]$/.test(q);
}

interface Line {
  tag: string;
  /** Spoken words, and gestures marked with a leading \u0001, in order. */
  segs: string[];
  manner: string | null;
  /** The speaker was inferred from words outside this reply (a "she" at its start): not certain. */
  guess: boolean;
}

/**
 * An attribution that adds nothing a bubble does not already show ("she says", "Mira asks", "diz ela"):
 * null when the words say more than who spoke. A verb that says how ("whispers") or a phrase after it
 * ("…, his voice low") is returned as a manner.
 */
function bareAttribution(r: Reader, gesture: string, tag: string): { manner: string | null; comma: boolean } | null {
  const raw = gesture.trim().replace(/^[,;:—–-]\s*/, '');
  // `comma`: the sentence goes on after it ("Well," she says, "I suppose…"), so the spoken parts join with a comma.
  const comma = /,\s*$/.test(raw);
  const t = raw.replace(/[.,:;]+$/, '');
  if (!t || sentences(t).length > 1) return null;
  const who = attributionAfter(r, t) ?? attributionBefore(r, `${t},`);
  if (!who || who.kind === 'thing') return null;
  if (who.kind === 'name' && !same(who.tag, tag)) return null;
  if (who.kind === 'you' && tag !== 'you') return null;
  const [head, ...rest] = t.split(/,\s*/);
  const words = head!.split(/\s+/);
  const lower = words.map((w) => bare(w).toLowerCase());
  const v = lower.findIndex((w) => r.verbs.has(w));
  if (v < 0) return null;
  // The subject stands before the verb ("Mira says", "the old woman says") or after it ("says Mira", "diz ela").
  const subjectLen = who.kind === 'name' ? who.tag.split(/\s+/).length : 1;
  const det = DETERMINER[r.lang].exec(head!)?.[0].trim().split(/\s+/).length ?? 0;
  const before = v === 0 ? [] : words.slice(det + subjectLen, v);
  const after = v === 0 ? words.slice(1 + subjectLen) : words.slice(v + 1);
  // Between the subject and the verb, an adverb at most ("she quietly says"); after it, a few words of how ("shouts from the crowd").
  if (before.length > 1 || (before.length === 1 && !/(?:ly|mente)$/i.test(bare(before[0]!)))) return null;
  if (after.length > 6) return null;
  const how = [...before.map(bare), ...(MANNER_VERBS.has(lower[v]!) ? [bare(words[v]!)] : []), ...after.map(bare)].join(' ').trim();
  const manner = [how, rest.join(', ').trim()].filter(Boolean).join(', ');
  // More than a bubble's header can show is story, not a manner: the attribution stays in the line as it is.
  if (manner.length > MANNER_MAX) return null;
  return { manner: manner || null, comma };
}

/** A line's parts in the shape parse.ts keeps them: spoken words first (an empty first entry when it opens with a gesture), then gestures and spoken words in turn. */
function sayPart(r: Reader, line: Line, raw: string): StoryPart {
  // Attributions that only say who spoke are taken out: the bubble's header says it.
  let manner = line.manner;
  const items: { spoken: boolean; text: string }[] = [];
  let comma = false; // how two spoken parts join where an attribution was taken out
  for (const s of line.segs) {
    const spoken = !s.startsWith('\u0001');
    const text = s.replace(/^\u0001/, '').trim();
    if (!text) continue;
    if (!spoken) {
      const plain = bareAttribution(r, text, line.tag);
      // Taken out only when it adds nothing the header will not show: a second manner stays as a gesture.
      if (plain && !(manner && plain.manner)) { if (plain.manner) manner = plain.manner; comma = plain.comma; continue; }
    }
    const prev = items[items.length - 1];
    if (prev && prev.spoken === spoken) {
      // Two spoken parts meet where an attribution was: the sentence ends where its comma was, unless it went on.
      prev.text = spoken ? `${comma ? prev.text : prev.text.replace(/,$/, '.')} ${text}` : `${prev.text} ${text}`;
    } else items.push({ spoken, text });
  }
  // A line that now ends on the comma before its attribution ends on a full stop.
  const lastItem = items[items.length - 1];
  if (lastItem?.spoken) lastItem.text = lastItem.text.replace(/,$/, '.');
  const segs = items.length && !items[0]!.spoken ? ['', ...items.map((x) => x.text)] : items.map((x) => x.text);
  const whole = segs.map((s, i) => (i % 2 === 0 ? (s ? `"${s}"` : '') : s)).filter(Boolean).join(' ');
  const text = whole.replace(/^"/, '').replace(/"$/, '');
  return {
    type: 'say', tag: line.tag, manner: manner ? manner.replace(/\s+/g, ' ').trim() : null, text,
    ...(segs.length > 1 ? { segs } : {}), ...(line.guess ? { guess: true as const } : {}), raw,
  };
}

/** The words after a line that still belong to it: its attribution, or a short first gesture by the same speaker. The rest is narration. */
function splitGesture(r: Reader, gesture: string, tag: string): { kept: string; rest: string } {
  const parts = sentences(gesture);
  let i = 0;
  for (; i < parts.length; i++) {
    const s = parts[i]!;
    const attributed = attributionAfter(r, s);
    // An attribution stays only when it is this line's ("she says", "Mira says"); one naming someone else opens the next line.
    if (attributed && ((attributed.kind === 'pronoun' && fits(r, tag, attributed.word)) || (attributed.kind === 'you' ? tag === 'you' : attributed.kind === 'name' && same(attributed.tag, tag)))) continue;
    if (attributed) break;
    if (i === 0 && s.length <= 120) {
      const who = subjectOf(r, s, true);
      if (/^\p{Ll}/u.test(s) || (who?.kind === 'pronoun' && fits(r, tag, who.word)) || (who?.kind === 'name' && same(who.tag, tag)) || (who?.kind === 'you' && tag === 'you')) continue;
    }
    break;
  }
  return { kept: parts.slice(0, i).join(' '), rest: parts.slice(i).join(' ') };
}

/** Who "she" means at a point of the reply, and whether that was learnt in this reply or carried in from before it. */
interface Focus { tag: string | null; fromContext: boolean }

/**
 * One narration paragraph read again, in the one shape weaker models write dialogue in: a lead of narration,
 * then the words of ONE speaker, with attributions and short gestures between them:
 *   Mira shakes her head. "Too risky," she says. "They'll catch you for sure."
 * The speaker is the one an attribution names ("she says", "Mira asks", "you ask"), or else the subject of
 * the lead ("Mira shakes her head."); "she" is whoever the reply was last about. Words between two quotes
 * stay inside the line as gestures: a novel gives a new speaker a new paragraph. Null, and the paragraph
 * left as it was, when it holds no speech, when its speaker cannot be found, or when it names two speakers.
 */
function repairParagraph(r: Reader, text: string, focusIn: Focus): { parts: StoryPart[]; focus: Focus } | null {
  if (!/["“”]/.test(text)) return null;
  const items = splitSpeech(text).map((s, i) => ({ spoken: i % 2 === 0, text: s.trim() })).filter((x) => x.text);
  if (!items.some((x) => x.spoken)) return null;
  const gestureAt = (k: number) => (items[k] && !items[k]!.spoken ? items[k]!.text : '');
  // Quoted words that are not speech (a name, a title, a sign, a thought, a memory): left as it was.
  for (let k = 0; k < items.length; k++) if (items[k]!.spoken && !isSpeech(r, items[k]!.text, gestureAt(k - 1), gestureAt(k + 1))) return null;

  let focus: Focus = { ...focusIn };
  const lead = items[0]!.spoken ? '' : items[0]!.text;
  const firstSpoken = items.findIndex((x) => x.spoken);
  const leadSentences = sentences(lead);
  const leadSentence = leadSentences[leadSentences.length - 1] ?? '';
  const leadSubject = leadSentence ? subjectOf(r, leadSentence, true) : null;
  const pronoun = (w: Who | null) => w?.kind === 'pronoun';

  /**
   * Who "she" means, read back through the lead from sentence `from`: the person a sentence is about
   * ("Mira looks around. The market is busy."), or the one other person in a sentence about the
   * protagonist ("You turn to the stall keeper."). Null when that sentence brings in someone else as well
   * ("Tobin bows to the old woman."): either could be "she". Undefined when the lead names nobody.
   */
  const antecedent = (from: number): { tag: string; guess: boolean } | null | undefined => {
    for (let k = from; k >= 0; k--) {
      const s = leadSentences[k]!;
      const subject = subjectOf(r, s, true);
      if (subject?.kind === 'you') {
        const others = peopleIn(r, s);
        if (others.size === 1) return { tag: [...others][0]!, guess: false };
        if (others.size > 1) return null;
      } else if (subject?.kind === 'name' && isPerson(r, subject)) {
        return [...peopleIn(r, s)].some((o) => !same(o, subject.tag)) ? null : { tag: subject.tag, guess: false };
      }
      // "She sets the cup down.", "The rain stops.": the same person goes on, or the sentence says nothing of who.
    }
    return undefined;
  };
  /**
   * Who "she" (or "he", "ela"…) is, or null when that is unclear. Never the protagonist. As an attribution
   * ("…," she says) the lead's last sentence counts; as the subject of that sentence ("He glances at Mira.
   * "…"") the people it acts on are not who "he" is, and only the sentences before it count. Never someone
   * the story speaks of the other way: a "she" is not a man the story calls "he".
   */
  const pronounSpeaker = (attribution: boolean, word: Pronoun): { tag: string; guess: boolean } | null => {
    const found = antecedent(leadSentences.length - (attribution ? 1 : 2));
    if (found !== undefined) return found && fits(r, found.tag, word) ? found : null;
    // A lead about a thing ("The door bangs open. "Run!" she shouts"): someone new, unnamed. Left as written.
    if (attribution && leadSubject && !isPerson(r, leadSubject)) return null;
    return focus.tag && fits(r, focus.tag, word) ? { tag: focus.tag, guess: focus.fromContext } : null;
  };
  /** The speaker an attribution or a subject names. A noun phrase speaks only when it is a person ("the old woman", not "the door"). */
  const speakerOf = (who: Who | null, named: boolean): { tag: string; guess: boolean } | null => {
    if (!who || who.kind === 'thing') return null;
    if (who.kind === 'you') return { tag: 'you', guess: false };
    if (who.kind === 'pronoun') return pronounSpeaker(true, who.word);
    // Named by a verb of speech ("the guard says"), any noun phrase is a speaker; as a mere subject, only a person.
    return named || isPerson(r, who) ? { tag: who.tag, guess: false } : null;
  };

  const byAfter = attributionAfter(r, gestureAt(firstSpoken + 1));
  const byBefore = attributionBefore(r, leadSentences.length ? leadSentence : '');
  if ([byAfter, byBefore, leadSubject].some((w) => w?.kind === 'thing')) return null;
  // An attribution decides alone; with none, the subject of the lead does.
  const attributed = byAfter ?? byBefore;
  let found = attributed ? speakerOf(attributed, true) : leadSubject && !pronoun(leadSubject) ? speakerOf(leadSubject, false) : leadSubject?.kind === 'pronoun' ? pronounSpeaker(false, leadSubject.word) : null;
  // No lead: the paragraph opens with the words, and the action after them is the speaker's ("…" She taps the page.).
  if (!found && !lead && !attributed) {
    const actor = subjectOf(r, sentences(gestureAt(firstSpoken + 1))[0] ?? '', true);
    if (actor?.kind === 'pronoun' && focus.tag && fits(r, focus.tag, actor.word)) found = { tag: focus.tag, guess: focus.fromContext };
    else if (actor?.kind === 'name' && isPerson(r, actor)) found = { tag: actor.tag, guess: false };
    // Words with nobody named that repeat what the player typed are the protagonist's ("We leave at dawn.").
    else if (!actor && items.filter((x) => x.spoken).every((x) => echoesPlayer(r, x.text))) found = { tag: 'you', guess: false };
  }
  if (!found) return null; // nobody can be named: left as it was
  const tag = found.tag;
  // Between the words, a named person or the protagonist acting is someone else; unnamed passers-by ("A few
  // fish-sellers push past you.") are only the scene. So is a "he" in a woman's line: someone else.
  const mine = (who: Who | null): boolean => !who || who.kind === 'thing' || (who.kind === 'pronoun' ? tag !== 'you' && fits(r, tag, who.word) : who.kind === 'you' ? tag === 'you' : who.np || same(who.tag, tag));
  // One speaker to a paragraph: an attribution, or someone else acting, between the words ("Tobin shakes his
  // head.", "She shrugs." after your words) means two speakers, too unsure to tell apart.
  for (let k = firstSpoken + 1; k < items.length; k += 2) {
    const last = k + 1 >= items.length;
    // After the last words only an attribution counts ("…," Tobin asks.); other narration there is just narration.
    for (const who of [attributionAfter(r, gestureAt(k)), last ? null : attributionBefore(r, gestureAt(k))]) if (who && !mine(who)) return null;
    if (!last) for (const sentence of sentences(gestureAt(k))) if (!mine(subjectOf(r, sentence, true))) return null;
  }

  const out: StoryPart[] = [];
  const line: Line = { tag, segs: [], manner: null, guess: found.guess };
  // A lead that is whole sentences is narration, kept with its line ("lead"). One that runs into the words
  // ("…stalls. Mira grabs your sleeve and says,") gives its last clause to the line and the rest to narration.
  if (lead) {
    if (endsSentence(lead)) out.push({ type: 'narration', text: lead, raw: text, lead: true });
    else {
      const before = leadSentences.slice(0, -1).join(' ');
      if (before) out.push({ type: 'narration', text: before, raw: text, lead: true });
      line.segs.push(`\u0001${leadSentence}`);
    }
  }
  let trailing = '';
  for (let k = firstSpoken; k < items.length; k++) {
    const it = items[k]!;
    if (it.spoken) { line.segs.push(it.text); continue; }
    if (k === items.length - 1) {
      // After the last words: the attribution (or a short gesture by the speaker) stays in the line; the rest is narration.
      const { kept, rest } = splitGesture(r, it.text, tag);
      if (kept) line.segs.push(`\u0001${kept}`);
      trailing = rest;
    } else line.segs.push(`\u0001${it.text}`);
  }
  out.push(sayPart(r, line, text));
  if (trailing) out.push({ type: 'narration', text: trailing, raw: text });
  // What "she" means from here on: the speaker (never the protagonist), or whoever the narration after the line is about.
  if (!isYouTag(r, tag)) focus = { tag, fromContext: found.guess && focus.fromContext };
  for (const sentence of sentences(trailing)) { const who = subjectOf(r, sentence, true); if (who?.kind === 'name' && isPerson(r, who)) focus = { tag: who.tag, fromContext: false }; }
  return { parts: out, focus };
}

/**
 * A known name at the start of some text. A one-word name followed by another capitalised word is part of
 * a longer name ("Lantern" in "the Lantern Market" is not the Lantern seller).
 */
function nameAt(r: Reader, text: string): RegExpExecArray | null {
  const m = r.names?.exec(text) ?? null;
  if (m && !/\s/.test(m[1]!) && /^\s+\p{Lu}/u.test(text.slice(m[0].length))) return null;
  return m;
}

/**
 * The parts of a reply with speech written as prose read back as spoken lines. Lines that already have a
 * tag, and narration with no speech in it, come out unchanged. Parts made from a paragraph carry it as
 * `raw`, so that a caller can still give that paragraph as it was written.
 */
export function repairSpeech(parts: StoryPart[], ctx: SpeechContext): StoryPart[] {
  const r = readerFor(ctx);
  const out: StoryPart[] = [];
  let focus: Focus = { tag: ctx.lastSpeaker && !isYouTag(r, ctx.lastSpeaker) ? ctx.lastSpeaker : null, fromContext: true };
  for (const part of parts) {
    if (part.type === 'say') {
      out.push(part);
      // A line tagged for the protagonist ("@you", "@Aren") is never what a later "she" means.
      if (!isYouTag(r, part.tag)) focus = { tag: part.tag, fromContext: false };
      continue;
    }
    const fixed = repairParagraph(r, part.text, focus);
    if (!fixed) {
      out.push(part);
      for (const sentence of sentences(part.text)) { const who = subjectOf(r, sentence, true); if (who?.kind === 'name' && isPerson(r, who)) focus = { tag: who.tag, fromContext: false }; }
      continue;
    }
    // A paragraph that began a part of a fight round (decision 125): its first piece begins it.
    const [head, ...rest] = fixed.parts;
    out.push(...(head && part.mark !== undefined ? [{ ...head, mark: part.mark }, ...rest] : fixed.parts));
    focus = fixed.focus;
  }
  return out;
}
