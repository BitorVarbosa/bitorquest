// Age, height, build and temperament: what someone is like that a model must not be left to drift on.
//
// An age is kept as the story day someone was born on (usually long before day 1), and worked out from
// the clock whenever it is read: it grows with the story by itself, a rewind takes it back with the
// clock, and nothing has to remember to raise it. Each birthday falls on a day of its own, from a hash
// of who it is, never from the story's dice. Height is in whole centimetres; build is a word or two;
// temperament is up to four words or short phrases anyone who knows them would use. A group (count
// over 1) has none of them. All of it is optional: whatever was kept before this has none, and every
// reader here takes absence, or a value a hand-edited file broke, as unknown.
//
// The world builder writes them, a place filled in writes them for its people, and the player may
// change them (an age only by the rules of ageEditProblem). The narrator and the scribe never do.
import { m } from '../i18n';
import type { BondKind, Person } from './types';

export const YEAR_DAYS = 365;
/** Romance is only ever between people this old or older, whatever a world's customs say. */
export const ADULT = 18;
export const AGE_MAX = 1000;
export const HEIGHT_MIN_CM = 30;
export const HEIGHT_MAX_CM = 500;
export const BUILD_MAX = 24;
export const TEMPERAMENT_MAX = 4;
export const TEMPERAMENT_WORD_MAX = 24;
/** What the protagonist's birthday is worked out from: they have no id of their own. */
export const HERO_KEY = 'you';

/** Whoever can carry the details: a person, or the protagonist (who has no temperament: the player plays it). */
export interface DetailsHolder {
  born?: number;
  height?: number;
  build?: string;
  temperament?: string[];
  count?: number;
  away?: { how: string; day: number };
}

/** The details as they are given: an age in years, a height in centimetres (or as the player typed it), a build, a temperament. */
export interface Details {
  age?: number | null;
  height?: number | string | null;
  build?: string | null;
  temperament?: string[] | string | null;
}

/** Where the story's clock is read from: a story, or nothing for a world that no story is played in yet (it counts from day 1). */
type Clocked = { clock: { day: number } };

const isGroup = (who: { count?: unknown }): boolean => typeof who.count === 'number' && who.count > 1;

// ---------- Ages ----------

/** A stable hash of a text (FNV-1a): the same key gives the same number on every device, every time. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * How far past a birthday a stated age is taken to be: 91 to 273 days, by a hash of whose it is (a
 * person's id, or HERO_KEY). An age given on a day then holds for at least three months either way, so
 * a 17 never turns 18 the next day, nor 16 the day before. Never drawn from the story's dice or the
 * world's: a draw from either would change every roll after it.
 */
export function birthdayOffset(key: string): number {
  return 91 + (hash(key) % 183);
}

/** The day someone who is `age` on `day` was born. */
export function bornFor(age: number, day: number, key: string): number {
  return day - age * YEAR_DAYS - birthdayOffset(key);
}

/** How old someone born on `born` is on `day`, or null when that is not known (no birth day, a broken one, or a day before it). Never more than AGE_MAX. */
export function ageOn(born: unknown, day: number): number | null {
  if (typeof born !== 'number' || !Number.isInteger(born) || !Number.isFinite(day) || day < born) return null;
  return Math.min(AGE_MAX, Math.floor((day - born) / YEAR_DAYS));
}

/** The day someone's age is counted to: the day they died, for the dead (they grow no older); otherwise the day given. */
function endDay(who: DetailsHolder, day: number): number {
  return who.away?.how === 'dead' && Number.isFinite(who.away.day) ? who.away.day : day;
}

/** Someone's age today in the story, or on day 1 for a world no story is played in yet. Null when it is not known, and for a group. */
export function ageOf(who: DetailsHolder, story?: Clocked): number | null {
  if (isGroup(who)) return null;
  return ageOn(who.born, endDay(who, story ? story.clock.day : 1));
}

export const isMinor = (age: number | null): boolean => age !== null && age < ADULT;

/** An age in whole years, from 0 to AGE_MAX, or null. Numbers only: reading one out of words is for whoever has the words. */
export function cleanAge(x: unknown): number | null {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= AGE_MAX ? Math.floor(x) : null;
}

/** The first number in a piece of text ("about 40", "17 years old", "1,000"), or null when it has no digits. */
export function firstNumberIn(text: string): number | null {
  const hit = /\d{1,3}(?:,\d{3})+(?![\d,])|\d+(?:[.,]\d+)?/.exec(text);
  if (!hit) return null;
  // A comma before three digits groups thousands; any other is a decimal comma.
  return Number(/^\d{1,3}(?:,\d{3})+$/.test(hit[0]) ? hit[0].replace(/,/g, '') : hit[0].replace(',', '.'));
}

// ---------- An age in a model's words ----------

/**
 * Every number written in digits: thousands grouped by a comma or, as in Portuguese, a point ("1,000",
 * "1.000"), and otherwise a whole number or one with a decimal point or comma ("16", "1,5").
 */
const DIGITS = /\d{1,3}([,.])\d{3}(?:\1\d{3})*(?!\d|[.,]\d)|\d+(?:[.,]\d+)?/g;
const EN_UNITS: Record<string, number> = {
  zero: 0, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const EN_TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const EN_DECADES: Record<string, number> = { twenties: 20, thirties: 30, forties: 40, fifties: 50, sixties: 60, seventies: 70, eighties: 80, nineties: 90 };
const PT_UNITS: Record<string, number> = {
  zero: 0, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16, dezessete: 17, dezassete: 17, dezoito: 18, dezenove: 19, dezanove: 19,
};
const PT_TENS: Record<string, number> = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, 'cinqüenta': 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const ONE: Record<string, number> = { one: 1, um: 1, uma: 1 };
const WORD_VALUE: Record<string, number> = { ...EN_UNITS, ...EN_TENS, ...EN_DECADES, ...PT_UNITS, ...PT_TENS, ...ONE };
/** Longest first, so that no word is taken for the start of a longer one. */
const any = (...words: Record<string, number>[]): string => words.flatMap((w) => Object.keys(w)).sort((a, b) => b.length - a.length).join('|');
const EN_ONE_TO_NINE = 'one|two|three|four|five|six|seven|eight|nine';
const PT_ONE_TO_NINE = 'um|uma|dois|duas|três|tres|quatro|cinco|seis|sete|oito|nove';
/**
 * Whole numbers in words, 0 to 99, in English and Portuguese: "sixteen", "twenty-four", "twenty four",
 * "vinte e quatro", and an English decade ("in her thirties" is 30). "One", "um" and "uma" are a number
 * only before a year ("one year old", "um ano") or in a compound ("twenty-one", "vinte e um"): "no one
 * knows", "the old one" and "uma adolescente" say nothing of an age.
 */
const NUMBER_WORDS = new RegExp(
  `\\b(?:(${any(EN_TENS)})(?:[\\s-]+(${EN_ONE_TO_NINE}))?|(${any(PT_TENS)})(?:\\s+e\\s+(${PT_ONE_TO_NINE}))?`
  + `|(${any(EN_DECADES, EN_UNITS, PT_UNITS)})|(one|um|uma)(?=[\\s-]+(?:years?|anos?)\\b))\\b`, 'g',
);
/** Words that multiply a number: "three hundred" is not 3, nor "trezentos e vinte" 20. */
const MULTIPLIERS = 'hundreds?|thousands?|millions?|billions?|dozens?|century|centuries|millennium|millennia|millenia|decades?|'
  + 'cem|cento|centos|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s|'
  + 'mil|milhão|milhões|milhao|milhoes|bilhão|bilhões|bilhao|bilhoes|dúzias?|duzias?|séculos?|seculos?|milênios?|milenios?|décadas?|decadas?';
/** A multiplier right after a number ("3 hundred", "three hundred"), or right before it, alone or with "and", "or" or "to" between ("trezentos e vinte", "a decade or two"). */
const MULTIPLIER_NEXT = new RegExp(`^[\\s-]*(?:${MULTIPLIERS})\\b`);
const MULTIPLIER_BEFORE = new RegExp(`(?<![\\wà-ÿ])(?:${MULTIPLIERS})(?:\\s+(?:and|or|to|e|ou|a))?[\\s-]*$`);
/** A unit shorter than a year right after a number: "6 months", "3-week-old", "seis meses". */
const SHORTER_NEXT = /^[\s-]*(?:months?|weeks?|days?|m[êe]s(?!\s+(?:que\s+vem|passado))|meses|semanas?(?!\s+que\s+vem)|dias?)\b/;

/** Every dash and minus sign, read as "-": "twenty–four" is 24, and "16–17" is 16. */
const DASHES = /[‐-―−]/g;
/** A word for years right after a number: "16 years", "16-year-old", "16 y/o", "16 y.o.", "16 anos". */
const YEAR_NEXT = /^[\s-]*(?:years?|yrs?|y\/o|y\.\s?o\.?|yo|anos?)(?![a-zà-ÿ])/;
/** …and "years old" or "anos", which a number after "like a" must have to be an age: "looks like a 16-year-old", not "a 10 year veteran". */
const YEAR_OLD_NEXT = /^[\s-]*(?:(?:years?|yrs?)[\s-]+old|y\/o|y\.\s?o\.?|y-?o|anos?)(?![a-zà-ÿ])/;

// What may come before or after a number that is not an age at all:
/** an ordinal ("2nd son", "3º filho"); */
const ORDINAL_NEXT = /^(?:st|nd|rd|th)\b|^[ºª°]/;
/**
 * a unit that is not a year ("1,62 m", "5'10\"", "2x", "a 2-time widow"). "In" is inches only with
 * nothing after it, so "turns 18 in 3 months" keeps its 18; "'s" is a decade ("her 30's"), not feet.
 */
const UNIT_NEXT = /^[\s-]*(?:(?:cm|mm|m|km|kg|g|lbs?|ft|feet|foot|inch(?:es)?|times?|vezes|x)(?![\wà-ÿ])|m(?=\d{2}(?!\d))|in\b(?!\s*[\wà-ÿ])|%)|^(?:['’](?!s\b)|["”′″])/;
/** …except that a quote after a number is not inches when the number is in quotes ("'16'", "“16”"). */
const QUOTE_BEFORE = /(?:^|[^\d'’"”′″])['‘"“]$|["“][^"”\n]*$/;
/** the inches after feet ("5'10", "5 ft 10", "6 foot 2"); */
const INCHES_BEFORE = /(?:\d\s*['’′]|\b(?:ft|feet|foot)|\dm)\s*$/;
/** a word joined to the number that is not about years ("nine-tailed", "a 5-star general"): "16-year-old", "16-ish" and "30-something" are ages; */
const JOINED_NEXT = /^-(?!(?:years?|yrs?|y\/o|yo|y-o|anos?|months?|weeks?|days?|mês|meses|semanas?|dias?|ish|something|odd|and)\b)[a-zà-ÿ]/;
/** a count of other people ("2 children", "three young sons", "2 boys and a girl"); */
const COUNT_NEXT = /^[\s-]+(?:(?!(?:years?|yrs?|anos?)\b)[a-zà-ÿ]+[\s-]+){0,2}(?:children|kids|sons|daughters|brothers|sisters|siblings|boys|girls|twins|wives|husbands|grandchildren|grandkids|grandsons|granddaughters|nephews|nieces|cousins|filhos|filhas|irmãos|irmãs|crianças|meninos|meninas|netos|netas|sobrinhos|sobrinhas|primos|primas)\b/;
/** a span of years counted from something else ("10 years younger", "5 anos atrás"), or a margin ("35 ± 5", "give or take 5 years"); */
const SPAN_NEXT = /^[\s-]*(?:(?:years?|yrs?)[\s-]+(?:younger|older|ago|before|after|later|earlier|since)|anos?\s+(?:mais\s+(?:nov[oa]|velh[oa])|atrás|atras|antes|depois))\b/;
const MARGIN_BEFORE = /(?:±|\+\s*\/\s*-|\+-|\bgive\s+or\s+take|\boff\s+by|\bmargem\s+de|\d[^\d]{0,16}\b(?:plus\s+or\s+minus|more\s+or\s+less|mais\s+ou\s+menos))\s*$/;
/** a year or a date after a word that makes it one ("born in 1990", "desde 1990"); */
const DATE_BEFORE = /(?:\bborn(?:\s+in)?|\bsince|\bin\s+the\s+year|\bnascid[oa]s?(?:\s+em)?|\bdesde|\bno\s+ano\s+de)\s*$/;
/** a place in a list or a rank ("Grade 12", "year 3 student", "person 1:", "#2", "1 of 3 heirs"); */
const PLACE_BEFORE = /(?:\b(?:grade|year|level|lvl|form|class|rank|tier|book|chapter|part|page|line|item|step|number|person|subject|image|picture|photo|figure|character|série|nível|parte|página|linha|pessoa|imagem|foto|figura|personagem)\s*#?|#|\bno\.|\bnº|(?:(?<!\d)\d+|\b(?:one|two|three|four|five|um|uma|dois|duas|três))\s+(?:of|de|em)(?:\s+(?:the|os|as))?)\s*$/;
const OF_NEXT = /^\s+(?:of|de|em)\s+(?:\d|one|two|three|four|five|them|which|those|these|whom)\b|^\s+(?:dos|das)\s+quais\b|^\s+(?:at\s+heart|de\s+espírito|por\s+dentro)\b/;
/** a count after a parent ("mother of 2", "father to 3", "mãe de 2", "mother of a 12-year-old"); */
const PARENT_BEFORE = /\b(?:(?:grand)?(?:mother|father|parent)|grand(?:ma|pa)|mom|mum|dad|mãe|mae|pai|av[óô]|avo)\s+(?:of|to|de)\s+(?:an?\s+|um\s+|uma\s+)?$/;
/** a place among siblings or others ("eldest of 3", "the youngest of four", "a mais nova de 4", "a segunda de 3"); */
const AMONG_BEFORE = /\b(?:eldest|oldest|youngest|older|younger|middle|second|third|fourth|fifth|\d+(?:st|nd|rd|th)|mais\s+(?:velh|nov)[oa]|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|caçul[oa])\s+(?:of|de|entre)\s+(?:the\s+|os\s+|as\s+)?$|\bof\s+the\s+$/;
/** someone else's age: a relative after "her", "his", "sua" and the like ("her son is 5", "her daughter aged 5", "his little brother, 8"), or before it ("a 12-year-old son", "filho de 12 anos"). */
const RELATIVES = 'sons?|daughters?|child|children|kids?|boys?|girls?|brothers?|sisters?|siblings?|husband|wife|nephews?|nieces?|grandsons?|granddaughters?|grandchildren|grandkids?|'
  + 'filh[oa]s?|irmã[os]?|irmãs|marido|esposa|sobrinh[oa]s?|net[oa]s?';
const RELATIVE_BEFORE = new RegExp(
  `(?:\\b(?:her|his|their|my|your|whose|its|sua|seu|suas|seus)\\s+(?:[a-zà-ÿ]+\\s+)?(?:${RELATIVES})`
  + `(?:\\s+(?:dela|dele|deles|delas))?(?:\\s+(?:is|was|are|were|aged|of|turned|turns|looks?|appears?|seems?|who\\s+is|é|era|de|com|tem|fez|faz))?`
  + `|\\b(?:filh[oa]s?|irmã[os]?|irmãs|sobrinh[oa]s?|net[oa]s?)\\s+(?:dela|dele|deles|delas)?\\s*(?:de|com|tem)`
  // A relative named with an age of their own, with no "her" before it: "kids aged 5", "son aged 12", "kids: 5".
  + `|\\b(?:kids?|children|sons?|daughters?|filh[oa]s?)\\s*(?:aged|of\\s+age|com|de\\s+idade|:))`
  + `(?:[\\s,:(]+(?:about|around|roughly|maybe|perhaps|approximately|aged|age|only|just|uns|umas|cerca\\s+de))*[\\s,:(]*$`,
);
const RELATIVE_NEXT = /^[\s-]*(?:(?:years?|yrs?)[\s-]+old|y\/o|anos)[\s-]+(?:sons?|daughters?|brothers?|sisters?|siblings?|nephews?|nieces?|grandsons?|granddaughters?|grandchild(?:ren)?|grandkids?|filh[oa]s?|irmã[os]?|irmãs|sobrinh[oa]s?|net[oa]s?)\b/;
/** a number in words after "the", "both" and the like ("one of the two", "between the two"); */
const THE_BEFORE = /\b(?:the|both|all|those|these|os|as|ambos|ambas|todos|todas)\s+$/;
/** What may stand between two numbers when the first counts what the second does: "2 or 3 children", "3, maybe 4 scars". */
const SHARED_BETWEEN = /^(?:-|\/)$|^\s*(?:to|or|a|ou|até|,?\s*(?:maybe|perhaps|possibly|probably|talvez))\s*$/;
/** …or someone with them, of an age in years ("with a 12-year-old beside him", "holding her 3-year-old"). */
const WITH_SOMEONE_BEFORE = /\b(?:with|has|have|had|having|holding|holds|carrying|carries|cradling|cradles|nursing|raising|raises|segurando|carregando|criando|beside|next\s+to|com)\s+(?:an?|her|his|their|um|uma|sua|seu)\s+$|\b(?:her|his|their|sua|seu)\s+$/;
/** …or of an age, in years or not ("carrying a toddler of 2", "holding a baby aged 1", "com uma criança de 3"). */
const WITH_SOMEONE_OF = /\b(?:with|holding|holds|carrying|carries|cradling|cradles|nursing|raising|segurando|carregando|criando|com)\s+(?:an?|her|his|their|um|uma|sua|seu)\s+[a-zà-ÿ]+\s+(?:of|aged|de)\s+$/;
/** an age when something happened ("sixteen when she married", "17 when the war began", "16 na época"). */
const WHEN_NEXT = /^\s+(?:when|at\s+the\s+time|back\s+then|quando|na\s+época)\b/;

// What may come before or after a number that may count something else: it is not the age when the text plainly gives another.
/** "With", "has" and the like ("30, with 2", "has 3 wars behind him"), with no year word after; */
const WITH_BEFORE = /\b(?:with|has|have|had|having)\s+$/;
/** an age when something happened, not the age now ("married at 16, now 40", "joined the guard at 15; 32 now", "since age 14", "casada aos 16"); */
const EVENT_BEFORE = /(?<!\b(?:put|peg|pegged|place|placed|pin|guess|estimate|set)\s+(?:her|him|them|it)\s+)\b(?:at|aos)\s+(?:the\s+age\s+of\s+|age\s+)?$|\bsince\s+(?:the\s+)?age(?:\s+of)?\s*$/;
/** a stretch of years ("for 5 years", "married 2 years", "há 5 anos"), with a year word after it; */
const TIME_BEFORE = /\b(?:for|after|within|in|há|faz|durante|por|married|wed|widowed|served|reigned|ruled|worked|lived|spent|studied|trained|casad[oa]|viúv[oa]|serviu|trabalhou|viveu)\s+$/;
/** years followed by something they were spent as or at ("5 years a widow", "10 years at court", "3 years married"), not by an age's own words; */
const SPENT_NEXT = /^[\s-]*(?:years?|yrs?|anos?)\s+(?!(?:old|young|of\s+age|de\s+idade|and|or|e|ou|ish|now|today|this|next|come|soon|by|já|in\s+(?:appearance|looks|body)|physically|biologically|apparent|agora|hoje|completos|feitos|but|though|although|mas|maybe|perhaps|possibly|probably|talvez|max|maximum|tops|if|give|more|less|plus)\b)[a-zà-ÿ]/;
// …and a count of things ("3 wars", "5 kings", "16 summers": see notCounted), which never leads when it is all there is (see ageIn).

/** What may stand between the two ends of a range or an alternative: "16-17", "16 or 17", "15 to 17", "16 a 17", "15 até 17". */
const RANGE_BETWEEN = /^\s*(?:-|\/|to|or|a|ou|até)\s*$/;
/** "And" between them, after "between" or "entre": "between 15 and 17", "between the ages of 15 and 17", "entre 15 e 17". */
const AND_BETWEEN = /^\s+(?:and|e)\s+$/;
const BETWEEN_BEFORE = /\b(?:between|entre)(?:\s+[a-zà-ÿ]+){0,3}\s+$/;
/**
 * Words right before a later number that say how old someone looks, or really is, or might be, with
 * at most three words such as "about" or "like a" between: "looks 25 but is 16", "1000 (looks 16)",
 * "appears 16 (actually 300)", "300, physically 16", "Looks 20; real age 15", "18, maybe 17", "18 (could
 * be 16)", "looks like a 16-year-old". Not "age", "aged", "is", "she's" or "he's" alone: those may be
 * about someone else ("her son is 5", "her daughter, aged 5"). After "a" or "an", the number must be
 * in years old ("looks like a 16-year-old"), as a noun may follow it ("looks like a 10 year veteran").
 */
const CUE_WORDS = 'looks?|looking|appears?|appearing|seems?|seeming|pass(?:es)?\\s+for|aparenta|aparentando|aparente|parece|parecendo'
  + '|actually|really|truly|in\\s+truth|in\\s+fact|in\\s+reality|na\\s+verdade|de\\s+fato|na\\s+real|na\\s+realidade'
  + '|(?:real|true|actual)\\s+age|idade\\s+(?:real|verdadeira)|physically|biologically|fisicamente|biologicamente|body\\s+of|corpo\\s+de'
  + '|though|although|but|or\\s+even|if\\s+not|maybe|perhaps|possibly|probably|could\\s+be|might\\s+be|may\\s+be|more\\s+like|as\\s+young\\s+as'
  + '|talvez|pode\\s+ser|possivelmente|provavelmente|quem\\s+sabe|ou\\s+até'
  + '|(?:peg|pegged|put|place|placed|pin|guess|estimate|set|clock|call)\\s+(?:her|him|them|it)\\s+(?:at|as)|(?:i[\'’]d|i\\s+would)\\s+(?:say|guess)|diria|chutaria'
  + '|though\\s+(?:she|he|they)(?:\\s+(?:is|are)|[\'’](?:s|re))|but\\s+(?:is|she\\s+is|he\\s+is|they\\s+are|she[\'’]s|he[\'’]s)|mas\\s+(?:tem|é)';
const CUE_FILLER = 'about|around|roughly|approximately|approx\\.?|maybe|perhaps|only|just|barely|like|to\\s+be|ter|tem|uns|umas|cerca\\s+de|apenas|só|mal|an?|um|uma';
const CUE_BEFORE = new RegExp(`\\b(?:${CUE_WORDS})((?:[\\s,:(]+(?:${CUE_FILLER})){0,3})[\\s,:~(]*$`);
/** …or right after it: "16 years in appearance", "16 physically", "16 na aparência". */
const CUE_AFTER = /^[\s-]*(?:(?:years?|yrs?)(?:[\s-]+old)?|anos?)?[\s,(]*(?:in\s+(?:appearance|looks|body)|by\s+(?:appearance|looks)|physically|biologically|na\s+aparência|de\s+aparência|fisicamente|biologicamente)\b/;
/**
 * Words right before a number, with at most one word between, that put the age just under it: "almost
 * 30" is 29, "about to turn 18" 17, "will be 18 in the spring" 17, "she'll be 18", "soon 18", "not
 * even 18", "ainda não tem 18", "fará 18" 17.
 */
const NEAR_BEFORE = /\b(?:almost|nearly|not\s+quite|not\s+yet|not\s+even|isn['’]t(?:\s+(?:yet|even))?|about\s+to\s+(?:turn|be)|will\s+(?:turn|be)|(?:she|he|they|i|you|we)['’]ll\s+(?:turn|be)|turning|turns|going\s+on|soon(?:\s+to\s+be)?|shy\s+of|short\s+of|approaching|nearing|close\s+to|pushing|verging\s+on|on\s+the\s+(?:verge|cusp|brink)\s+of|coming\s+up\s+on|perto\s+d[eoa]s?|beirando(?:\s+os)?|chegando\s+(?:a|aos|nos)|rumo\s+aos|just\s+under|barely\s+under|quase|prestes\s+a\s+(?:fazer|completar)|vai\s+(?:fazer|completar)|fará|completará|faz|completa|ainda\s+n[ãa]o|n[ãa]o\s+(?:tem|fez|completou|chega)|(?:doesn['’]t|does\s+not|didn['’]t|did\s+not)\s+(?:reach|turn))(?:\s+[a-zà-ÿ]+)?\s*$/;
/** …or right after it, ending what is said of it: "18 next month", "18 (in a few weeks)", "18 soon", "not 18 yet", "18 no mês que vem", "não tem 18 ainda". */
const NEAR_AFTER = /^(?:[\s-]*(?:years?|anos?)(?:[\s-]+old)?)?[\s,;:(-]*(?:next\s+(?:week|month|year|spring|summer|autumn|fall|winter|birthday)|soon|shortly|yet|ainda|in\s+(?:a\s+(?:few|couple(?:\s+of)?)|[a-z]+|\d+)\s+(?:days?|weeks?|months?)|later\s+this\s+year|(?:very|pretty)\s+soon|daqui\s+a\s+pouco|daqui\s+a\s+(?:uns|umas)\s+[a-zà-ÿ]+|in\s+(?:the\s+)?(?:spring|summer|autumn|fall|winter)|in\s+(?:a|one|\d+)\s+years?|this\s+(?:spring|summer|autumn|fall|winter|year)|come\s+(?:spring|summer|autumn|fall|winter)|daqui\s+a\s+(?:um|uma|\d+|poucos|poucas)\s+[a-zà-ÿ]+|(?:no\s+|n[oa]\s+)?(?:mês|semana|ano)\s+que\s+vem|em\s+breve|logo|incomplet[oa]s)\s*\)?\s*(?:[.;,!?]|$)/;
/** Words that say an age is only claimed ("claims to be 18", "allegedly 19", "18 (she says)", "diz ter 18"): an adult's age said so says nothing (see qualified). */
const DOUBT_BEFORE = /\b(?:claims?|claimed|claiming|says?\s+(?:she|he|they)\s+(?:is|are)|says?\s+(?:she|he|they)['’](?:s|re)|supposedly|allegedly|reportedly|purportedly|ostensibly|pretends?\s+to\s+be|passing\s+as|diz\s+(?:ter|que\s+tem)|alega\s+ter|supostamente|alegadamente)(?:\s+to\s+be)?\s*$/;
const DOUBT_AFTER = /^(?:[\s-]*(?:years?|yrs?|anos?)(?:[\s-]+old)?)?[\s,;:(-]*(?:(?:or\s+so\s+)?(?:she|he|they)\s+(?:says?|said|claims?|claimed)|claimed|supposedly|allegedly|reportedly|on\s+paper|according\s+to\s+(?:her|him|them)|by\s+(?:her|his|their)\s+(?:own\s+)?(?:account|word)|(?:ela|ele)\s+diz|segundo\s+(?:ela|ele))\b/;
/** Words right before a number that set the most the age can be: "under 18", "up to 18", "under the age of 18", "younger than 21", "not older than 18", "menos de 18", "abaixo dos 18", "<18". */
const BOUND_BEFORE = /(?:\b(?:under|below|beneath|less\s+than|younger\s+than|at\s+most|up\s+to|no\s+more\s+than|not\s+more\s+than|no\s+older\s+than|not\s+older\s+than|not\s+over|max(?:imum)?|menos\s+(?:de|que)|abaixo\s+d[eoa]s?|no\s+máximo|até|menor\s+(?:de|que)|mais\s+nov[oa]\s+(?:do\s+)?que)|<=?|=<|≤|(?:^|[^a-zà-ÿ])(?:sub|u)-?)(?:\s+(?:the\s+)?age(?:\s+of)?|\s+(?:a\s+)?idade\s+de)?[\s-]*$/;
/**
 * …and words right after it that do, with "years old", "-ish" or "or so" before them: "18 or younger",
 * "18, possibly a little younger", "18 (could be younger)", "18 and under", "18 at the most", "18 max",
 * "18, if that", "18 ou menos", "18, pode ser mais nova".
 */
const BOUND_AFTER = /^(?:[\s-]*(?:years?|yrs?|anos?)(?:[\s-]+old)?)?(?:-?ish|\s+or\s+so)?[\s,;:(.…?!-]*(?:(?:but|though|although|or|and|yet|mas|ou|e|porém)\s+)?(?:(?:she|he|they|ela|ele)\s+)?(?:(?:(?:could|might|may)(?:\s+(?:even|well|easily))?\s+be|maybe|perhaps|possibly|probably|likely|or(?:\s+even)?|and)\s+(?:a\s+(?:bit|little)\s+|slightly\s+|even\s+|a\s+year\s+or\s+two\s+|(?:a\s+)?(?:few|couple(?:\s+of)?)\s+years?\s+)?(?:younger|less|under|below|lower)|at\s+best|at\s+the\s+(?:very\s+)?oldest|pode\s+(?:ter\s+|ser\s+)?(?:um\s+pouco\s+)?(?:menos|mais\s+nov[oa]|mais\s+jovem)|(?:quem\s+sabe|pode\s+ser\s+que|talvez\s+nem|até|pouco)\s+(?:menos|isso)|if\s+not\s+younger|if\s+that|at\s+(?:the\s+(?:very\s+)?)?most|max(?:imum)?|tops|ou\s+menos|ou\s+(?:até\s+)?mais\s+nov[oa]|no\s+máximo|se\s+tanto|(?:talvez|pode\s+ser|possivelmente)\s+(?:um\s+pouco\s+)?(?:menos|mais\s+nov[oa]|mais\s+jovem))\b/;
/** "Looks younger" right after an age of 18 or under: a year off ("18 (looks younger)"); after an older one it says nothing of the age ("40, looks younger"). */
const LOOKS_YOUNGER_AFTER = /^(?:[\s-]*(?:years?|yrs?|anos?)(?:[\s-]+old)?)?[\s,;:(-]*(?:(?:but|though|mas|porém)\s+)?(?:(?:she|he|they|ela|ele)\s+)?(?:looks?|appears?|seems?|parece|aparenta)\s+(?:ter\s+|ser\s+)?(?:a\s+(?:bit|little)\s+|um\s+pouco\s+|even\s+)?(?:younger|mais\s+nov[oa]|mais\s+jovem|menos)(?![\wà-ÿ])/;
/** What may stand right after an age and belong to it: years, "-ish", "'s" ("her 30's"), "+", or "F" ("16F", "16/F"). */
const AGE_TAIL = /^(?:[\s-]*(?:(?:years?|yrs?)(?:[\s-]+old)?|y\/o|y\.\s?o\.?|yo|anos?(?:\s+de\s+idade)?)(?![a-zà-ÿ])|-?ish\b|['’]?s\b|\+|\s?\/?\s?f\b)?/;
/** Words ending in "s" that are no plural of a thing counted, after a number ("16 seems likely", "16 pelos traços", "18 anos feitos"). */
const NOT_PLURAL = new Set([
  'is', 'was', 'has', 'as', 'his', 'hers', 'its', 'this', 'thus', 'plus', 'minus', 'perhaps', 'always', 'sometimes', 'besides', 'unless', 'yes',
  'news', 'seems', 'looks', 'appears', 'sounds', 'feels', 'fits', 'suits', 'matches', 'says', 'shows', 'suggests', 'indicates', 'means', 'makes',
  'gives', 'goes', 'comes', 'does', 'gets', 'keeps', 'stays', 'tops', 'towards', 'afterwards', 'nowadays', 'whereas', 'years', 'yrs', 'months',
  'weeks', 'days', 'hours', 'anos', 'meses', 'semanas', 'dias', 'horas', 'mais', 'menos', 'mas', 'depois', 'atrás', 'atras', 'através', 'apenas',
  'talvez', 'pelos', 'pelas', 'nos', 'nas', 'das', 'dos', 'aos', 'às', 'vezes', 'ambos', 'ambas', 'feitos', 'feitas', 'completos', 'completas', 'mês',
]);
/** Plurals that do not end in "s". */
const PLURALS = new Set(['children', 'people', 'men', 'women', 'teeth', 'feet', 'mice', 'geese', 'oxen', 'dice', 'sheep', 'deer', 'fish', 'crew', 'cattle', 'folk']);
/** Words that may follow a 1 that is the start of an age, not a count of one thing ("1 or 2 years old"). */
const AFTER_ONE = new Set(['or', 'and', 'to', 'ou', 'e', 'a', 'até', 'maybe', 'perhaps']);
/** Words after which what follows a number is no longer what it counts: "16 with braids", "16 given her face", "16 seems likely". */
const LINKS = new Set([
  'with', 'and', 'or', 'but', 'in', 'on', 'at', 'of', 'from', 'by', 'for', 'to', 'given', 'judging', 'based', 'considering', 'because', 'due',
  'if', 'though', 'although', 'than', 'as', 'like', 'the', 'is', 'was', 'are', 'seems', 'looks', 'appears', 'sounds', 'feels', 'fits', 'i', 'she',
  'he', 'they', 'e', 'ou', 'com', 'em', 'de', 'da', 'do', 'na', 'no', 'pelo', 'pela', 'pelos', 'pelas', 'segundo', 'por', 'para', 'mas',
  'porém', 'se', 'que', 'é', 'eu', 'ela', 'ele', 'parece', 'aparenta',
]);
/** Whether a word is a plural of things counted ("scars", "tranças", "children"), not a verb or another word ending in "s" ("seems", "pelos"). */
const isPlural = (word: string): boolean =>
  PLURALS.has(word) || (word.length > 2 && word.endsWith('s') && !/(?:ss|us)$/.test(word) && !NOT_PLURAL.has(word));
/**
 * Whether what follows a number leaves it free to be an age, that is, it counts no things. A plural
 * right after it, or after a word or two that describe it, says it counts things ("3 scars", "two
 * swords", "3 visible tattoos", "duas tranças", "2 children"), and so does a word after a 1 ("1 eye": a
 * 1-year-old is written in years) or "o'clock"; years, a stop, a bracket, a word that links on ("16 with
 * braids", "16 given her face", "16 seems likely") or none of these leave it free ("16 or so", "16
 * slight girl"). So a way of saying an age that no list foresaw is still an age, and only a count is not.
 */
function notCounted(n: number, rest: string): boolean {
  if (YEAR_NEXT.test(rest)) return true;
  const tail = rest.slice(AGE_TAIL.exec(rest)?.[0].length ?? 0);
  const words = /^\s+([a-zà-ÿ]+(?:['’][a-zà-ÿ]+)?(?:\s+[a-zà-ÿ]+(?:['’][a-zà-ÿ]+)?){0,2})/.exec(tail)?.[1]?.split(/\s+/) ?? [];
  if (!words.length) return true;
  if (/^o['’]clock$/.test(words[0]!)) return false;
  if (Math.floor(n) === 1) return AFTER_ONE.has(words[0]!);
  for (const word of words) {
    if (LINKS.has(word)) return true;
    if (isPlural(word)) return false;
  }
  return true;
}

/** The words a child or a teenager is described with: see looksYoung. */
const YOUNG = new RegExp(
  '\\b(?:child|kid(?![\\s-]+(?:gloves?|leather|boots?|skin|sister|brother))|teen|teens|teenage|teenaged|teenager|adolescent|adolescence|underage|under-age'
  + '|preteen|pre-teen|tween|toddler|infant|little\\s+(?:girl|boy)|school(?:girl|boy)(?![\\s-]+(?:uniform|outfit|costume|style|look|skirt|grin|charm|smile|crush))'
  + '|criança|adolescente|adolescência|menor de idade|garotinh[ao]|menininh[ao]|(?<!(?:uniforme|roupa|fantasia|saia|estilo|look|blusa|camisa|meias?)\\s+(?:de\\s+|estilo\\s+)?)colegial'
  + '|(?:of\\s+)?school\\s+age|idade\\s+escolar'
  + '|childlike\\s+(?:face|features|body|frame|build|proportions|appearance|looks?)'
  + '|(?:traços|feições|rosto|corpo|jeito|aparência|ar|cara|ainda)\\s+(?:bem\\s+|muito\\s+|ainda\\s+)?(?:adolescentes|infantis|infantil))(?![\\wà-ÿ])',
  'i',
);
/** The words a child or a teenager someone else is called, as nouns. */
const YOUNG_NOUNS = 'child|kid|teenager|adolescent|toddler|infant|baby|little\\s+(?:girl|boy)';
/** What may follow such a noun and still be about the person it describes: a feature of theirs ("with a child's face", "with a teen girl's face", "with teen acne"). */
const OWN_FEATURE = '(?![\'’]s\\b|[ \\t-]*(?:like|ish|face|features|looks?|body|build|frame|proportions|appearance|eyes|voice|figure|physique|slouch|gait|glow|stature|acne|skin|complexion|grin|smile|girl|boy)\\b)';
/**
 * A word for a child or a teenager that is about someone else, or about the past: a child or a
 * teenager someone has, holds or once was ("with a child", "holding a toddler", "her child", "mother of
 * a teen", "a child in her arms", "former child soldier", "since she was a teenager"), a relative after
 * "her" or "with a" ("her teenage son", "with a teen daughter"), a manner of speaking ("a child of the
 * war", "a teen at heart"), and the same in Portuguese ("segurando uma criança", "seu filho
 * adolescente", "criança no colo", "desde criança"). A word that says how the person looks, or names
 * them, is never one ("with a child's face", "with a teen girl's face", "a slight teen figure", "the
 * innkeeper's teenage daughter", "a teenage bride", "filha adolescente do taverneiro").
 */
const YOUNG_ELSEWHERE = new RegExp(
  // With, holding or the parent of a child or a teenager, as a noun.
  `\\b(?:with|has|have|had|holding|carrying|cradling|nursing|raising|feeding|pushing|babysits?|babysitting|nanny\\s+to|tutoring|(?:grand)?(?:mother|father|parent)\\s+(?:of|to)`
  + `|(?:reads?|reading|sings?|singing|talks?|talking)\\s+(?:[a-zà-ÿ]+\\s+){0,3}to)\\s+(?:an?\\s+|two\\s+|three\\s+|\\d+\\s+)?(?:[a-zà-ÿ]+\\s+)?(?:${YOUNG_NOUNS}|teens?)\\b${OWN_FEATURE}`
  // Theirs: "her child", "his kid" (but "her child-like grin", "her child's face" and "her adolescent features" are hers).
  + `|\\b(?:her|his|their|my|your|whose)\\s+(?:[a-zà-ÿ]+\\s+)?(?:${YOUNG_NOUNS})\\b${OWN_FEATURE}`
  // A relative after "her", "and" or "with a": "her teenage son", "her two teenage daughters", "Mother and teenage daughter", "with a teen daughter".
  + '|\\b(?:her|his|their|my|your|whose|and|(?:with|has|have|had|(?:mother|father|parent)\\s+of)\\s+(?:an?|her|his|their|two|three|\\d+))(?:\\s+(?:two|three|four|twin|\\d+))?\\s+(?:child|kid|teen|teenage|teenaged)\\s+(?:sons?|daughters?|brothers?|sisters?|siblings?)\\b'
  // Once, and no longer: "former child soldier", "ex-child star", "since she was a teenager".
  + '|\\b(?:former|ex|once\\s+a)[\\s-]+(?:[a-zà-ÿ]+\\s+)?(?:child|kid|teen|teenage|teenaged|teenager|adolescent)(?:\\s+[a-zà-ÿ]+)?'
  + '|\\b(?:since|when|from\\s+when|as)\\s+(?:she|he|they|i)\\s+(?:was|were)\\s+(?:an?\\s+|still\\s+an?\\s+)?(?:child|kid|teen|teenager|adolescent)\\b'
  // Held without a verb: "a child in her arms", "a baby on his back".
  + '|\\b(?:child|kid|baby|toddler|infant)\\s+(?:in|on)\\s+(?:her|his|their)\\s+(?:arms|lap|hip|back|shoulders)\\b'
  + '|\\b(?:child|kid|teen|teenager|adolescent)\\s+(?:of\\s+the|at\\s+heart)\\b'
  // Said not to be one: "an adult, not a teenager", "rather than a child".
  + '|\\b(?:not|rather\\s+than|instead\\s+of|no\\s+longer)\\s+(?:an?\\s+)?(?:child|kid|teen|teenager|adolescent)\\b'
  // The same in Portuguese.
  + '|\\b(?:segurando|carregando|com|tem|mãe\\s+de|pai\\s+de|ex)\\s+(?:uma?\\s+)?(?:criança|adolescente|bebê|garotinh[ao]|menininh[ao])(?![\\wà-ÿ])(?!\\s+(?:no\\s+rosto|nos\\s+traços))'
  + '|(?:\\b(?:(?:seus?|suas?|meus?|minhas?|nossos?|nossas?)\\s+|(?:com|e|tem|segurando|carregando)\\s+(?:(?:o|a|os|as|um|uma|seus?|suas?)\\s+)?|(?:do|da|dos|das|ao|aos|pelo|pela|pelos|pelas)\\s+)'
  + '|(?<![\\wà-ÿ])(?:à|às)\\s+)(?:filh[oa]s?|irmã[os]?|irmãs|sobrinh[oa]s?|net[oa]s?)\\s+(?:adolescentes?|crianças?)(?![\\wà-ÿ])'
  + '|(?<![\\wà-ÿ])n[ãa]o\\s+(?:é\\s+)?(?:uma?\\s+)?(?:criança|adolescente)(?![\\wà-ÿ])'
  + '|\\b(?:criança|bebê)\\s+(?:no\\s+colo|nos\\s+braços)(?![\\wà-ÿ])|\\b(?:desde|quando\\s+era)\\s+(?:uma?\\s+)?(?:criança|adolescente)(?![\\wà-ÿ])',
  'gi',
);

/**
 * Whether words call someone a child or a teenager: the words PICTURE_SYSTEM asks a picture's answer
 * to use for someone who looks under 18, which ageIn also takes to name an age no number under 20
 * gives. They are words for one person, so a plural that may be about others ("a woman holding two
 * children", "kids", "teenagers") does not count, except the Portuguese plural that goes with a face or
 * features ("traços adolescentes"); nor do words about someone else ("holding a child", "her teenage
 * son", "a teen at heart": see YOUNG_ELSEWHERE). Not "boy", "girl", "young" or "minor" (nor "menino",
 * "menina", "jovem"): too many adults are described with them. Not kid gloves, kid leather, kid boots,
 * kid skin, nor a kid sister. Used by ageIn, pictureWords and the screens that keep a picture's words.
 */
export function looksYoung(text: string): boolean {
  return YOUNG.test(text.normalize('NFC').replace(YOUNG_ELSEWHERE, ' '));
}

/** The value of a number in digits, as DIGITS finds it: "1,000" and "1.000" are 1000, "1,5" is 1.5. */
const digitValue = (hit: RegExpMatchArray): number => Number(hit[1] ? hit[0].split(hit[1]).join('') : hit[0].replace(',', '.'));
/** The value of a number in words, as NUMBER_WORDS finds it. */
function wordValue(hit: RegExpMatchArray): number {
  const [, enTens, enUnit, ptTens, ptUnit, single, one] = hit;
  return enTens ? EN_TENS[enTens]! + (enUnit ? WORD_VALUE[enUnit]! : 0)
    : ptTens ? PT_TENS[ptTens]! + (ptUnit ? WORD_VALUE[ptUnit]! : 0)
      : WORD_VALUE[(single ?? one)!]!;
}

/** Whether a word is a whole number in words, English or Portuguese ("sixteen", "vinte", "thirties"), as ageIn reads them. */
export const isNumberWord = (word: string): boolean => Object.hasOwn(WORD_VALUE, word.normalize('NFC').toLowerCase());

/** How much of a text the age readers read: far more than any age or picture answer, so that a runaway answer costs nothing. */
const AGE_TEXT_MAX = 2000;
/** How much is read around each number: a few words either side, all any of the rules look at. */
const CONTEXT = 120;
/** A text as the age readers read it: its start, NFC, lower case, every dash a "-". */
const forAges = (text: string): string => text.slice(0, AGE_TEXT_MAX).normalize('NFC').toLowerCase()
  // A dash between a number and a word is a pause, not a word joined to the number: "about 16—hard to say".
  .replace(/(\d)\s*[–—]\s*(?=[a-zà-ÿ])/g, '$1 - ')
  .replace(DASHES, '-');

/**
 * Words that may stand with an age of 18 and leave it plain: years, a label, how it is seen ("looks",
 * "appears to be", "I'd say"), who it is, and words that say it is reached ("over", "at least", "or
 * older", "turned", "maior de idade"). Anything else, "about", "maybe", "but could be younger", "or so
 * she says", a "?" or a "~", leaves an age of 18 unsure (see ageIn, step 6).
 */
const PLAIN_AT_ADULT = new Set([
  'year', 'years', 'yr', 'yrs', 'y', 'o', 'yo', 'old', 'ano', 'anos', 'de', 'idade',
  'age', 'aged', 'apparent', 'apparently', 'estimated', 'estimate', 'est', 'aparente', 'estimada', 'estimado',
  'looks', 'look', 'looking', 'appears', 'appear', 'appearing', 'seems', 'seem', 'to', 'be', 'aparenta', 'aparentando', 'parece', 'ter', 'tem',
  'com', 'is', 'are', 'she', 'he', 'they', 'ela', 'ele', 'é', 'i', 'd', 'would', 'say',
  'the', 'a', 'an', 'in', 'this', 'picture', 'image', 'photo', 'photograph', 'person', 'girl', 'boy', 'woman', 'man', 'female', 'male', 'f',
  'figure', 'subject', 'character', 'individual', 'garota', 'garoto', 'menina', 'menino', 'mulher', 'homem', 'moça', 'rapaz', 'pessoa', 'na',
  'no', 'imagem', 'foto', 'retrato',
  'exactly', 'over', 'least', 'at', 'plus', 'full', 'fully', 'already', 'now', 'currently', 'adult', 'adulta', 'adulto', 'legal', 'maior',
  'exatamente', 'já', 'completou', 'completos', 'completo', 'feitos', 'fez', 'turned', 'or', 'older', 'more', 'mais', 'ou', 'up', 'and', 'e', 'acima',
  // Reached a while ago: "just turned 18", "barely 18", "18 last month", "acabou de fazer 18".
  'just', 'barely', 'last', 'recently', 'ago', 'month', 'months', 'week', 'weeks', 'spring', 'summer', 'autumn', 'fall', 'winter',
  'acabou', 'fazer', 'recém', 'recentemente', 'passado', 'passada', 'mês',
  // And more ways of saying the same: "18 years of age", "Looks like 18", "Young adult, 18", "acabou de completar 18 anos".
  'of', 'completar', 'completados', 'completadas', 'completada', 'completado',
]);
/** Whether a text that gives an age of 18 says nothing else that may put it lower: only plain words, numbers of 18 or more, and no "?", "~" or "≈". */
function plainAdult(s: string, found: Numbers): boolean {
  if (/[?~≈]/.test(s) || found.some((x) => !x.measure && Math.floor(x.n) < ADULT)) return false;
  // "Young adult", "young woman" and "looks like" name an adult, or how the age is seen; "young-looking" alone does not.
  const plain = s.replace(/['’]s\b/g, ' is').replace(/\b(?:young\s+(?:adult|woman|man|lady)|looks?\s+like|jovem\s+adult[ao]|(?:uma?\s+)?jovem\s+de)\b/g, ' ');
  return plain.split(/[^a-zà-ÿ]+/).every((w) => !w || PLAIN_AT_ADULT.has(w) || isNumberWord(w));
}
/** A word that makes an age of 18 only roughly so, right before or after it: "looks about 18", "18-ish", "18 or so". */
const ROUGH_BEFORE = /(?:\b(?:about|around|roughly|approximately|approx|circa|uns|umas|cerca\s+de|por\s+volta\s+de|em\s+torno\s+de)|[~≈])\s*$/;
const ROUGH_AFTER = /^(?:-?ish\b|\s+or\s+so\b|\s+give\s+or\s+take\b|\s*\?)/;
/** Words, anywhere, that put an age of 19 in doubt: younger, under, only claimed ("19, but could be younger", "19, or so she says", "19?"). */
const LOWER_OR_DOUBT = /\b(?:younger|(?<!more\s+or\s+)less|under|below|lower|beneath|minor|underage|claims?|claimed|claiming|says|said|according|supposedly|allegedly|reportedly|purportedly|ostensibly|papers?|mais\s+nov[oa]|mais\s+jovem|abaixo|menor|diz|segundo|alega|supostamente|alegadamente)(?![\wà-ÿ])|\?/;

/**
 * Every number in a text, in digits or in words, in the order written, with what is around each: none
 * that a word next to it multiplies ("3 hundred", "three hundred", "trezentos e vinte", "a decade or
 * two"), nor the start of a range whose end is multiplied ("two or three hundred").
 */
function numbersIn(s: string) {
  const all = [
    // Two decimals or more are a measure, never an age in years ("1,70", "about 1.62").
    ...[...s.matchAll(DIGITS)].map((h) => ({ n: digitValue(h), start: h.index, end: h.index + h[0].length, decimals: !h[1] && /[.,]\d\d/.test(h[0]), word: false })),
    ...[...s.matchAll(NUMBER_WORDS)].map((h) => ({ n: wordValue(h), start: h.index, end: h.index + h[0].length, decimals: false, word: true })),
  ].sort((a, b) => a.start - b.start);
  const multiplied = all.map((f) => MULTIPLIER_NEXT.test(s.slice(f.end)) || MULTIPLIER_BEFORE.test(s.slice(0, f.start)));
  for (let i = all.length - 2; i >= 0; i--) {
    if (multiplied[i + 1] && RANGE_BETWEEN.test(s.slice(all[i]!.end, all[i + 1]!.start))) multiplied[i] = true;
  }
  const found = all.filter((_, i) => !multiplied[i]);
  // What is read around a number is a few words either side, so that a long text costs no more per number.
  const before = (i: number): string => s.slice(Math.max(0, found[i]!.start - CONTEXT), found[i]!.start);
  const after = (i: number): string => s.slice(found[i]!.end, found[i]!.end + CONTEXT);
  // Whether number i and the next one are the two ends of a range or an alternative.
  const ranged = (i: number): boolean => {
    if (i + 1 >= found.length) return false;
    const between = s.slice(found[i]!.end, found[i + 1]!.start);
    return RANGE_BETWEEN.test(between) || (AND_BETWEEN.test(between) && BETWEEN_BEFORE.test(before(i)));
  };
  const read = found.map((f, i) => {
    const b = before(i);
    const a = after(i);
    const unit = UNIT_NEXT.test(a) && !(QUOTE_BEFORE.test(b) && /^['’"”]/.test(a));
    const years = YEAR_NEXT.test(a);
    const hedged = BOUND_AFTER.test(a) || NEAR_AFTER.test(a);
    const cue = CUE_BEFORE.exec(b);
    const free = notCounted(f.n, a);
    // A count of people or things, or a unit: what the start of "2 or 3 children" also counts.
    const counts = unit || COUNT_NEXT.test(a) || (!free && !hedged);
    return {
      n: f.n, before: b, after: a, ranged: ranged(i), counts,
      /** Never an age: a unit, an ordinal, a place, a count, a span, a date, someone else's. */
      measure: f.decimals || (f.word && THE_BEFORE.test(b)) || unit || ORDINAL_NEXT.test(a) || COUNT_NEXT.test(a) || SPAN_NEXT.test(a) || DATE_BEFORE.test(b) || INCHES_BEFORE.test(b)
        || JOINED_NEXT.test(a) || MARGIN_BEFORE.test(b) || PLACE_BEFORE.test(b) || AMONG_BEFORE.test(b) || OF_NEXT.test(a) || PARENT_BEFORE.test(b)
        || RELATIVE_BEFORE.test(b) || RELATIVE_NEXT.test(a) || (WITH_SOMEONE_BEFORE.test(b) && YEAR_OLD_NEXT.test(a)) || WITH_SOMEONE_OF.test(b),
      /** Maybe a count, an age at something, or a stretch of years: not the age when the text plainly gives another. */
      counting: (WITH_BEFORE.test(b) && !years && !ranged(i)) || (EVENT_BEFORE.test(b) && !NEAR_BEFORE.test(b)) || (TIME_BEFORE.test(b) && years)
        || (SPENT_NEXT.test(a) && !hedged) || (!free && !hedged) || WHEN_NEXT.test(a),
      shorter: SHORTER_NEXT.test(a),
      /** After a word for how old someone looks or really is, or might be; after "a" or "an", only in years old. */
      cued: !!cue && (!/(?:^|[\s,:(])(?:an?|um|uma)$/.test(cue[1]!) || YEAR_OLD_NEXT.test(a)),
      /** Followed as an age may be: by anything but a thing counted (see notCounted). */
      shaped: free,
    };
  });
  // The first number of "2 or 3 children" or "3, maybe 4 scars" counts what the last one does: never an age.
  // So does the first of "1 or 2 years older" or "5-6 ft": whatever the last one measures.
  for (let i = read.length - 2; i >= 0; i--) {
    const between = s.slice(found[i]!.end, found[i + 1]!.start);
    if (!SHARED_BETWEEN.test(between) || YEAR_NEXT.test(read[i]!.after)) continue;
    const joined = /^(?:-|\/)$|^\s+(?:to|or|ou|a|até)\s+$/.test(between);
    if (read[i + 1]!.counts) read[i]!.measure = read[i]!.counts = true;
    else if (joined && read[i + 1]!.measure) read[i]!.measure = true;
  }
  // …and the last of "kids aged 5 and 7" is someone else's, as the first is.
  for (let i = 1; i < read.length; i++) {
    if (read[i - 1]!.measure && !read[i - 1]!.counts && /^\s*(?:and|e|&)\s*$/.test(s.slice(found[i - 1]!.end, found[i]!.start))) read[i]!.measure = true;
  }
  return read;
}
type Numbers = ReturnType<typeof numbersIn>;

/**
 * A number's age after its own qualifier, or null when it says nothing of whether they are an adult:
 * see ageIn, step 4. `boundAfter` is a bound written after it, or after the range it starts. An age of
 * 18 or over that is only claimed ("claims to be 18", "19 (she says)") says nothing either.
 */
function qualified(x: Numbers[number], boundAfter: boolean): number | null {
  const n = Math.floor(x.n);
  // A time after an age that is already reached ("turned 18 in spring") puts nothing off.
  const near = NEAR_BEFORE.test(x.before) || (NEAR_AFTER.test(x.after) && !/\b(?:turned|fez|completou)\s+$/.test(x.before));
  // "Just under 20" is nearly 20, not a bound.
  const bound = (!near && BOUND_BEFORE.test(x.before)) || boundAfter || (n <= ADULT && LOOKS_YOUNGER_AFTER.test(x.after));
  if ((bound && n > ADULT) || (n >= ADULT && (DOUBT_BEFORE.test(x.before) || DOUBT_AFTER.test(x.after)))) return null;
  return near || bound ? Math.max(0, n - 1) : n;
}

/**
 * An age in whole years, read out of what a model wrote where an age was asked for, or null. As an age
 * decides who may be a love, the words are read the younger way wherever they hedge, and when they
 * give an adult's age and also a child's that is not explained as something else, nobody can tell, and
 * the age is null; but only the numbers that are the age count, so that an adult is not stored as a
 * child, whose age could then never be raised. Dashes and minus signs are read as "-" first.
 *
 * 1. Numbers are read in digits ("1,000" and "1.000" are 1000) and in words, in English or Portuguese,
 *    up to 99 ("sixteen", "twenty-four", "vinte e quatro", "in her thirties"), in the order written.
 *    "One", "um" and "uma" are a number only before a year word or in a compound. A number that a word
 *    next to it multiplies is not read ("3 hundred", "three hundred", "trezentos e vinte", "a decade or
 *    two"), nor the start of a range whose end is ("two or three hundred").
 * 2. A number is never an age when it is an ordinal ("2nd son"); a unit that is not a year follows it
 *    ("5'10\"", "1,62 m", "2x"), or a count of people ("2 children", "três filhos"), or a span ("10
 *    years younger", "5 anos atrás"); it is the inches after feet ("5 ft 10"), a word is joined to it
 *    ("nine-tailed"), it is a margin ("35 ± 5", "give or take 5"), a place ("Grade 12", "year 3", "1 of
 *    3"), a count after a parent ("mother of 2", "mãe de 2"), someone else's ("her son is 5", "a
 *    12-year-old son"), or a year ("born in 1990", "desde 1990"). It is not the age when the text
 *    plainly gives another (one not said as a look or a guess, and followed as an age is: "40", "40
 *    now", "40 years old") and it follows "with", "has" and the like, with no year word after it
 *    ("30, with 2"); an age at something ("married at 16, now 40", "since age 14"); a stretch of years
 *    ("widow for 5 years, 40", "5 years a widow, 45"), or it counts things ("veteran of 3 wars, 40").
 * 3. The first number that may be an age and does not count months, weeks or days is always a
 *    candidate ("8 days short of 18": 18). A later one is a candidate only as the other end of a range
 *    or an alternative whose start is one ("16-17", "16 or 17", "between 15 and 17", "entre 15 e 17",
 *    "16 a 17"), after a word for how old someone looks, really is or might be (see CUE_BEFORE: "looks
 *    25 but is 16", "1000 (looks 16)", "300, physically 16", "18, maybe 17", "18 (could be 16)"), or
 *    after one that it is nearly reached ("17, will be 18 next month"). "Age", "aged" and "is" are not
 *    such words, as they may be about someone else. Months, weeks or days count as 0, and only when
 *    there is no candidate in years ("6 months" is 0, "16 years and 3 months" 16).
 * 4. The age is the smallest candidate, each after its own qualifier. A word saying the number is not
 *    reached yet, before it or after it, takes a year off ("almost 30" is 29; "about to turn 18", "18
 *    next month", "not 18 yet" and "8 days short of 18" 17; "just under 20" is 19, nearly 20 rather
 *    than a bound). An upper bound before it ("under", "up to", "younger than", "menos de", "<") or
 *    after it ("or younger", "possibly a little younger", "could be younger", "at the most", "max", "ou
 *    menos") takes a year off a number of 18 or less ("under 18", "18 max" and "18, possibly younger"
 *    are 17), and drops a larger one, which does not say whether the person is an adult ("under 20",
 *    "younger than 21", "30 or younger"); a bound written after a range is the whole range's. "Looks
 *    younger" takes a year off 18 or less, and says nothing of an older age ("40, looks younger" is 40).
 *    With no candidate left, the age is null. Such a word anywhere else changes nothing: "18, almost
 *    always smiling" is 18, and "40, born under the old king" 40. "Over 18", "18+" and "at least 18"
 *    are 18.
 * 5. Words for a child or a teenager (looksYoung) with no candidate under 20 give null, unless they are
 *    about someone else ("with a child", "former child soldier", "kid sister"): the words name an age the
 *    numbers do not ("late teens to early 20s", "300, looks like a child"). "19, a teen" is 19.
 * 6. An age of 18 or over is null when another number that may be the age, and is not a candidate, is
 *    under 18 after its own qualifier: "Looks 20; age 15 in truth", read neither way, is nobody's age.
 * The result goes through cleanAge, so more than AGE_MAX is null.
 */
export function ageIn(text: string): number | null {
  const s = forAges(text);
  const found = numbersIn(s);
  const plainAge = found.some((x) => !x.measure && !x.counting && !x.shorter && !x.cued && x.shaped);
  const isAge = found.map((x) => !x.measure && !(x.counting && plainAge));

  // A number that may count something, with nothing after it to say it is an age, never leads ("keeper of 7 keys").
  const lead = found.findIndex((x, i) => isAge[i] && !x.shorter && !(x.counting && !x.shaped));
  if (lead < 0) return found.some((x, i) => isAge[i] && x.shorter) && !found.some((x, i) => isAge[i] && !x.shorter) ? 0 : null;
  const candidate = found.map((_, i) => i === lead);
  for (let i = lead + 1; i < found.length; i++) {
    const x = found[i]!;
    candidate[i] = isAge[i]! && !x.shorter && ((candidate[i - 1]! && found[i - 1]!.ranged) || x.cued || NEAR_BEFORE.test(x.before) || CUE_AFTER.test(x.after));
  }
  // A bound written after a range is the whole range's: "18 or 19, possibly younger".
  const boundAfter = found.map((x) => BOUND_AFTER.test(x.after));
  for (let i = found.length - 2; i >= 0; i--) if (boundAfter[i + 1] && candidate[i + 1] && found[i]!.ranged) boundAfter[i] = true;

  const ages = found.flatMap((x, i) => {
    if (!candidate[i]) return [];
    const age = qualified(x, boundAfter[i]!);
    return age === null ? [] : [age];
  });
  if (!ages.length || (looksYoung(s) && !ages.some((a) => a < 20))) return null;
  const age = Math.min(...ages);
  if (isMinor(age)) return cleanAge(age);
  const minorBesides = found.some((x, i) => isAge[i] && !candidate[i] && !x.shorter && isMinor(qualified(x, boundAfter[i]!)));
  // Right at 18 or 19, an adult's age stands only when nothing written with it may put it lower. An 18
  // that is the younger reading of an older age ("19, possibly 18") is the least they may be, and only
  // a word for younger or a claim puts it in doubt.
  const unsure = found.some((x, i) => {
    const n = Math.floor(x.n);
    if (!candidate[i] || qualified(x, boundAfter[i]!) !== n) return false;
    if (n === ADULT && i !== lead && Math.floor(found[lead]!.n) > ADULT) return LOWER_OR_DOUBT.test(s) || ROUGH_BEFORE.test(x.before) || ROUGH_AFTER.test(x.after);
    return n === ADULT ? !plainAdult(s, found) : n === ADULT + 1 && LOWER_OR_DOUBT.test(s);
  });
  // A margin that reaches under 18 leaves it unsure too: "19, plus or minus 2", "18 ± 2".
  const margin = found.some((x) => x.measure && MARGIN_BEFORE.test(x.before) && age - Math.floor(x.n) < ADULT);
  return minorBesides || unsure || margin ? null : cleanAge(age);
}

/**
 * Whether a text gives anyone an age under 18 in years, in digits or in words, wherever it is: "a
 * slight 16-year-old girl", "15 years old", "15 y.o.", "de 15 anos", "aged 15", "Age: 15", "fifteen
 * years of age", "almost 18 years old". It may be about someone else, so it is never an age to keep:
 * only a sign that a picture may show someone under 18. A span or a stretch of time ("5 years ago",
 * "for 3 years", "há 5 anos") is not an age, nor is the age of someone they are with or are related to
 * ("holding her 5-year-old", "a 12-year-old son"), nor a measure (see numbersIn).
 */
export function saysMinorAge(text: string): boolean {
  return numbersIn(forAges(text)).some((x) => {
    // Someone else's ("a woman holding her 5-year-old") is not a sign: see numbersIn.
    if (x.measure || /\b(?:for|in|after|within|por|durante|há)\s+$/.test(x.before)) return false;
    if (!YEAR_NEXT.test(x.after) && !/\b(?:aged?|idade)[ \t]*[:=]?[ \t]*$/.test(x.before)) return false;
    return isMinor(qualified(x, BOUND_AFTER.test(x.after)));
  });
}

/**
 * Whether a line gives a number under 18 that is shaped like an age, wherever it is in the line: one
 * that is never something else as ageIn reads numbers (a count, a unit, an ordinal, a place, a date, a
 * span, someone else's), nor maybe something else, and that is followed as an age is: by nothing, a
 * stop, years, "-ish", or a word such as "or", "maybe" or "now". So "The girl looks about 16.", "Female,
 * 16", "16 or so", "Probably 15, could be 16" and "18 (could be 16)" give one, and "Tall, broad, two
 * swords on his back", "3 scars across his face" and "Here are the 3 lines" do not. 18 with a word
 * that puts it just under ("almost 18", "18 max") counts. Only a sign that a picture may show someone
 * under 18: never an age to keep.
 */
export function minorNumberIn(text: string): boolean {
  return numbersIn(forAges(text)).some((x) => !x.measure && !x.counting && !x.shorter && x.shaped && isMinor(qualified(x, BOUND_AFTER.test(x.after))));
}

/** Whether a line gives any number shaped like an age, as minorNumberIn reads them, whatever the age: "about 40", "16 or so", but not "the 3 lines" or "person 1". */
export function ageNumberIn(text: string): boolean {
  return numbersIn(forAges(text)).some((x) => !x.measure && !x.counting && x.shaped);
}

/** The smallest number in a line that may be an age, in whole years as written (no count, measure, place or someone else's), or null: "under 20" gives 20. */
export function smallestAgeNumber(text: string): number | null {
  const ns = numbersIn(forAges(text)).filter((x) => !x.measure && !x.counting && !x.shorter).map((x) => Math.floor(x.n));
  return ns.length ? Math.min(...ns) : null;
}

/** The smallest upper bound a line sets on an age, or null: "under 25" and "25 or younger" give 25, "younger than 21" 21. */
export function boundIn(text: string): number | null {
  const ns = numbersIn(forAges(text)).filter((x) => !x.measure && !x.counting && (BOUND_BEFORE.test(x.before) || BOUND_AFTER.test(x.after))).map((x) => Math.floor(x.n));
  return ns.length ? Math.min(...ns) : null;
}

// ---------- Height, build, temperament ----------

/** A number, in centimetres or metres, as whole centimetres in range. Without a unit, 0.3 to 3 is metres. */
function centimetres(n: number, unit?: string): number | null {
  if (!Number.isFinite(n)) return null;
  const cm = Math.round(unit === 'm' || (!unit && n >= 0.3 && n <= 3) ? n * 100 : n);
  return cm >= HEIGHT_MIN_CM && cm <= HEIGHT_MAX_CM ? cm : null;
}

/**
 * A height as whole centimetres, or null. Takes a number (162, or 1.62 as metres) or the same written
 * as text, with a decimal point or comma and "cm" or "m" after it ("162 cm", "1,62 m"). Feet and
 * inches, and anything else, are not read.
 */
export function parseHeight(x: unknown): number | null {
  if (typeof x === 'number') return centimetres(x);
  if (typeof x !== 'string') return null;
  const hit = /^(\d+(?:[.,]\d+)?)\s*(cm|m)?$/i.exec(x.trim());
  return hit ? centimetres(Number(hit[1]!.replace(',', '.')), hit[2]?.toLowerCase()) : null;
}

/**
 * The first height in a piece of text a model wrote ("about 1,62 m tall", "170cm"), by the rules of
 * parseHeight, and metres and centimetres written together as in Brazil or France ("1m62", "1 m 62",
 * "1 metro e 62"), which is never taken for the metre alone. Feet or inches, or no digits at all, give null.
 */
export function heightIn(text: string): number | null {
  const hit = /(\d)\s*(?:m|met(?:re|er)s?|metros?)\s*(?:(?:e|and)\s+)?(\d{2})(?!\d)|(\d+(?:[.,]\d+)?)\s*(cm|m(?![a-z])|ft|feet|foot|in(?:ch(?:es)?)?(?![a-z])|['’′"”″])?/i.exec(text);
  if (!hit) return null;
  if (hit[1]) return centimetres(Number(hit[1]) * 100 + Number(hit[2]), 'cm');
  const unit = hit[4]?.toLowerCase();
  if (unit && unit !== 'cm' && unit !== 'm') return null;
  return centimetres(Number(hit[3]!.replace(',', '.')), unit);
}

/** One line, at most `max` characters, cut at a word boundary (in the middle of a word only when it is all one word), without a bullet in front or punctuation at the end. */
function cut(text: string, max: number): string {
  let s = text.replace(/\s+/g, ' ').trim();
  if (s.length > max) {
    const at = s.slice(0, max + 1).lastIndexOf(' ');
    s = at > 0 ? s.slice(0, at) : s.slice(0, max);
  }
  return s.replace(/^[\s\-–—•*.,;:]+/, '').replace(/[\s.,;:]+$/, '');
}

/** A build in a word or two ("slight", "broad-shouldered"), or null. */
export function cleanBuild(x: unknown): string | null {
  return typeof x === 'string' ? cut(x, BUILD_MAX) || null : null;
}

/** Words that only lead into what follows them, in English and Portuguese: a phrase cut short never ends on one. */
const CONNECTORS = new Set([
  'to', 'of', 'and', 'or', 'the', 'a', 'an', 'with', 'for', 'in', 'on', 'at', 'but', 'by', 'from',
  'de', 'do', 'da', 'dos', 'das', 'e', 'ou', 'o', 'os', 'as', 'com', 'para', 'em', 'no', 'na', 'nos', 'nas', 'por', 'que',
]);

/** One temperament word or phrase, cut to length where a word ends, and then without a word left dangling at its end ("fiercely loyal to"). Empty when nothing is left. */
function temperamentWord(text: string): string {
  const w = cut(text, TEMPERAMENT_WORD_MAX);
  if (text.replace(/\s+/g, ' ').trim().length <= TEMPERAMENT_WORD_MAX) return w;
  const words = w.split(' ');
  while (words.length && CONNECTORS.has(words[words.length - 1]!.toLowerCase())) words.pop();
  return words.join(' ').replace(/[\s\-–—.,;:]+$/, '');
}

/**
 * A temperament: up to TEMPERAMENT_MAX words or short phrases, each one line of at most
 * TEMPERAMENT_WORD_MAX characters, none twice (whatever the case). Takes a list, or one text with them
 * separated by commas, semicolons or lines; an item of a list is split the same way, so that a model's
 * "quick to anger, slow to forgive" is two phrases, not one cut in the middle, and the words always
 * come back the same when they are joined with commas and split again. Anything else is an empty list.
 * Cleaning what was cleaned changes nothing.
 */
export function cleanTemperament(x: unknown): string[] {
  const items = Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : typeof x === 'string' ? [x] : [];
  const out: string[] = [];
  for (const part of items.flatMap((v) => v.split(/[,;\n]/))) {
    if (out.length === TEMPERAMENT_MAX) break;
    const w = temperamentWord(part);
    if (w && !out.some((o) => o.toLowerCase() === w.toLowerCase())) out.push(w);
  }
  return out;
}

// ---------- Reading them ----------

/** Age, height and build as cards and screens show them: each null when unknown. A group has none. Safe on anything a file holds. */
export function bodyOf(who: DetailsHolder, story?: Clocked): { age: number | null; height: number | null; build: string | null } {
  if (isGroup(who)) return { age: null, height: null, build: null };
  return { age: ageOf(who, story), height: parseHeight(who.height), build: cleanBuild(who.build) };
}

/** A temperament as cards and screens show it, held to the same limits as when it is written. A group has none. */
export function temperamentOf(who: { temperament?: unknown; count?: number }): string[] {
  return isGroup(who) || !Array.isArray(who.temperament) ? [] : cleanTemperament(who.temperament);
}

/** A height for the screen, in metres with the language's decimal mark: "1.62 m", "1,62 m". */
export function heightLabel(cm: number, lang: 'en' | 'pt'): string {
  const metres = (cm / 100).toFixed(2);
  return `${lang === 'pt' ? metres.replace('.', ',') : metres} m`;
}

/**
 * The kind of a bond as it may be shown or sent anywhere: a love is a friendship when the person is
 * known to be under 18, or when the story has no romance. Every place that shows or sends a bond's kind
 * goes through this, so a kind stored before an age was known, or before a rewind, never slips through.
 */
export function kindShown(story: Clocked & { settings: { romance: boolean } }, p: DetailsHolder & { kind: BondKind }): BondKind {
  return p.kind === 'romance' && (!story.settings.romance || isMinor(ageOf(p, story))) ? 'friendship' : p.kind;
}

// ---------- Changing them ----------

/**
 * Why an age may not be changed from `current` to `next` (null: unknown or emptied), or null when it may.
 * A known age can be changed but not taken away. An age under 18 is never raised: people that young
 * grow older with the story, so that nobody is made an adult by an edit. The one exception is the
 * protagonist while they are being made, whose age is the player's to choose. Lowering is always
 * allowed, and so is a first age. In English, marked for translation: callers pass it through t().
 */
export function ageEditProblem(current: number | null, next: number | null, phase: 'creation' | 'play', who: 'hero' | 'person'): string | null {
  if (current !== null && next === null) return m('A known age can be changed but not removed.');
  if (current !== null && next !== null && current < ADULT && next > current && !(who === 'hero' && phase === 'creation')) return m('Ages under 18 cannot be raised: they grow older with the story.');
  return null;
}

/**
 * Put details on a person or the protagonist, cleaned. A detail not given is left as it is; null or
 * empty words take it away (the rules about removing an age are the caller's: see ageEditProblem). An
 * age is kept as the day they were born, counted back from `day`, the day it is true on (for the dead,
 * the day they died); it is worked out again only when the age given differs from the one they have,
 * so that giving the same age twice never moves a birthday. `key` is the person's id, or HERO_KEY. A
 * group keeps none of them. Nothing is ever set to null or NaN: a key is there with a good value, or
 * it is not there.
 */
export function setDetails(target: DetailsHolder, d: Details, day: number, key: string): void {
  if (isGroup(target)) {
    delete target.born; delete target.height; delete target.build; delete target.temperament;
    return;
  }
  if (d.age !== undefined) {
    const age = cleanAge(d.age);
    const end = endDay(target, day);
    if (age === null) delete target.born;
    else if (ageOn(target.born, end) !== age) target.born = bornFor(age, end, key);
  }
  if (d.height !== undefined) {
    const height = parseHeight(d.height);
    if (height === null) delete target.height; else target.height = height;
  }
  if (d.build !== undefined) {
    const build = cleanBuild(d.build);
    if (build === null) delete target.build; else target.build = build;
  }
  if (d.temperament !== undefined) {
    const words = cleanTemperament(d.temperament);
    if (words.length) target.temperament = words; else delete target.temperament;
  }
}

/**
 * A love written for someone known to be under 18 on `day` becomes a friendship; with `everyone`
 * (a story whose protagonist is under 18), every love does. Returns how many were changed.
 */
export function loveToFriendship(world: { people: Record<string, Person> }, day: number, everyone = false): number {
  let changed = 0;
  for (const p of Object.values(world.people)) {
    if (p.kind === 'romance' && (everyone || isMinor(ageOf(p, { clock: { day } })))) { p.kind = 'friendship'; changed += 1; }
  }
  return changed;
}

/**
 * Bring the details that a file, or an older or newer version of the app, left on someone into shape,
 * refusing nothing: a birth day that is not a number, a height out of range and a build that is not
 * words are dropped, and a group keeps none. With `lists` 'keep' (a saved story, whose undo records may
 * point into a list as it was) a temperament that is a list is left for the readers to filter, and only
 * one that is not a list at all is dropped; with 'clean' (a world file) it is cleaned too.
 */
export function tidyDetails(who: Record<string, unknown>, lists: 'clean' | 'keep'): void {
  const group = isGroup(who);
  if ('born' in who) {
    if (!group && typeof who.born === 'number' && Number.isFinite(who.born)) who.born = Math.floor(who.born);
    else delete who.born;
  }
  if ('height' in who) {
    const height = group ? null : parseHeight(who.height);
    if (height === null) delete who.height; else who.height = height;
  }
  if ('build' in who) {
    const build = group ? null : cleanBuild(who.build);
    if (build === null) delete who.build; else who.build = build;
  }
  if ('temperament' in who) {
    if (lists === 'clean') {
      const words = group ? [] : cleanTemperament(who.temperament);
      if (words.length) who.temperament = words; else delete who.temperament;
    } else if (!Array.isArray(who.temperament)) delete who.temperament;
  }
}
