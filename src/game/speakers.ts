// Who a speaker tag names.
//
// The contract asks the narrator to tag a spoken line with the person's id from the packet ("@mira"). Claude
// does; weaker open models write the tag in many other ways, all seen in play on Venice:
//   - the person's name instead of the id ("@Lantern seller" for lantern_seller);
//   - the first word of a long name ("@keth" for "Keth daughter of Mor", id keth_mor);
//   - an id-shaped name for someone the world does not hold ("@mirall_quillhaven");
//   - a plain word for a bystander ("@woman", "@porter", "@guarda1");
//   - "@you", or the protagonist's own name, for the protagonist.
// A tag that names nobody is shown as a name a reader would write ("Mirall Quillhaven", "Woman", "Guarda 1"),
// never as code.
//
// A match is strong or weak. Strong: the id, the whole name, the short name or an alias; such a speaker may
// be brought into the scene from elsewhere. Weak: one word of a name, a group from one of its members, a
// role ("@scout" for the scout who is here); these only ever name someone already present, and only label
// the line. A wrong label is a slip; a wrong person walking into the scene is a story changed.
import type { Person, Story } from './types';

export type Speaker =
  | { kind: 'person'; person: Person; strong: boolean }
  | { kind: 'you' }
  | { kind: 'label'; name: string };

/** Lower case, accents off, "_" "-" "." as spaces: the shape in which tags and names are compared. */
export const fold = (s: string): string =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'").replace(/[_\-–—.]+/g, ' ').replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** Articles a bystander's label may start with, in the two languages stories are told in. */
const ARTICLE = /^(?:the|an|a|o|os|as|um|uma)\s+/i;
/** "one of the watchmen", "a member of the crowd", "crowd member", "um dos guardas": a member of a group. */
const MEMBER = /^(?:one of (?:the )?|a member of (?:the )?|um dos |uma das |um das |uma dos )(.+)$|^(.+?) (?:member|members|membro)$/i;
/** Words that open a name without being one: "@warden" is any warden, not Warden Kessa. */
const TITLES = new Set(('warden captain sergeant guard master mistress lord lady sir dame father mother brother sister old young little big '
  + 'doctor healer priest elder chief guildmaster magister king queen prince princess duke baron count uncle aunt grandma grandpa '
  + 'capitao capitão senhor senhora dona dom mestre irmao irmão irma irmã pai mae mãe velho velha').split(' '));
/** What the protagonist is called in a tag, besides their name. */
const YOU_WORDS = new Set(['you', 'voce', 'tu', 'yourself']);

/** A word in the singular, roughly, for matching a group ("watchmen" -> "watchman", "guards" -> "guard"). */
export function singular(w: string): string {
  if (w.endsWith('men')) return `${w.slice(0, -3)}man`;
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (/(?:ss|sh|ch|x)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  return w;
}

/** The ways a person may be named in a tag, for a strong match. */
function namesOf(p: Person): string[] {
  return [p.id, p.name, p.short, ...(p.aliases ?? [])].map(fold).filter(Boolean).flatMap((n) => [n, n.replace(ARTICLE, '')]);
}

/**
 * The person, the protagonist, or the label a tag stands for. `here` are the ids of the people present:
 * they win over anyone of the same name elsewhere, and only they can be found by a weak match.
 */
export function resolveSpeaker(story: Story, tag: string, here: readonly string[] = []): Speaker {
  const raw = tag.trim().replace(/^@+/, '').trim();
  const people = story.world.people;
  const present = new Set(here);
  // Someone the tag may name from anywhere: whoever is here, or one person of the world with a card. A
  // crowd or a bystander elsewhere never is: "@crowd" in the tavern is the tavern's crowd, not the
  // market's, and the contract itself asks for plain labels ("@Cook") for the unnamed.
  const reachable = (p: Person) => present.has(p.id) || (p.count === 1 && p.tier !== 'extra');
  // The id itself, as the contract asks (only people's own ids: a tag is the model's text).
  for (const key of [raw, raw.toLowerCase()]) {
    const p = Object.hasOwn(people, key) ? people[key] : undefined;
    if (p && reachable(p)) return { kind: 'person', person: p, strong: true };
  }
  const f = fold(raw);
  if (!f) return { kind: 'label', name: humanizeTag(raw) };
  if (YOU_WORDS.has(f) || fold(story.protagonist.name) === f) return { kind: 'you' };

  const rank = (p: Person) => (present.has(p.id) ? 0 : p.away ? 2 : 1);
  /** The one person a match points to: the nearest, or nobody when two are equally near. */
  const best = (list: Person[]): Person | null => {
    if (!list.length) return null;
    const sorted = [...list].sort((a, b) => rank(a) - rank(b));
    if (sorted.length > 1 && rank(sorted[0]!) === rank(sorted[1]!)) return null;
    return sorted[0]!;
  };
  const all = Object.values(people).filter(reachable);
  const bare = f.replace(ARTICLE, '');
  // Strong: the whole name, the short name, an alias, or the id written as words ("Lantern seller").
  const whole = best(all.filter((p) => namesOf(p).some((n) => n === f || n === bare)));
  if (whole) return { kind: 'person', person: whole, strong: true };

  // Weak matches, among the people present only.
  const near = all.filter((p) => present.has(p.id));
  const only = (list: Person[]): Person | null => (list.length === 1 ? list[0]! : null);
  // A member of a group that is here ("watchman" for "Watchmen ×2", "one of the wardens", "crowd member").
  const member = MEMBER.exec(bare);
  const groupWord = singular(((member?.[1] ?? member?.[2] ?? bare).split(' ').pop()) ?? '');
  const group = groupWord.length >= 3 ? only(near.filter((p) => p.count > 1 && fold(p.name).split(' ').some((w) => singular(w) === groupWord))) : null;
  if (group && (member || !bare.includes(' '))) return { kind: 'person', person: group, strong: false };
  if (!bare.includes(' ') && bare.length >= 3) {
    // The first word of the name of one person here ("keth" for "Keth daughter of Mor"). Never the last
    // word: in a world that names people by a parent, that is someone else's name.
    const first = only(near.filter((p) => p.count === 1 && fold(p.name).split(' ')[0] === bare));
    if (first) return { kind: 'person', person: first, strong: false };
    // The protagonist's first name.
    if (fold(story.protagonist.name).split(' ')[0] === bare) return { kind: 'you' };
  }
  // A role: "@scout" for the scout who is here, "@stall keeper" for the stallholder.
  const words = bare.split(' ').filter((w) => w.length >= 4).map(singular);
  if (words.length) {
    const byRole = only(near.filter((p) => p.count === 1 && !p.inParty && fold(p.role).split(' ').some((r) => words.some((w) => singular(r) === w || (w.length >= 5 && singular(r).startsWith(w))))));
    if (byRole) return { kind: 'person', person: byRole, strong: false };
  }
  // The first name of one person of the world who is elsewhere ("@Oren" for Oren Hask): the line is
  // theirs by name only, weakly: nobody is moved, and no stranger is made under their name.
  if (!bare.includes(' ') && bare.length >= 3 && !TITLES.has(bare)) {
    const elsewhere = only(all.filter((p) => p.count === 1 && !p.away && !present.has(p.id) && fold(p.name).split(' ')[0] === bare));
    if (elsewhere) return { kind: 'person', person: elsewhere, strong: false };
  }
  return { kind: 'label', name: humanizeTag(raw) };
}

/**
 * What the people present may be called in the narration, as it is written (capitals matter: "the crowd"
 * is not the Crowd): name, short name, aliases, the id as words ("Keth Mor" for keth_mor, which models
 * also write), and the first and last capitalised words of a longer name ("Renton" for "Robbin son of
 * Renton"). For reading speech written as prose (speech.ts); only people present, so a word of an absent
 * person's name never makes them a speaker.
 */
export function speechNames(people: readonly Person[]): string[] {
  const out = new Set<string>();
  for (const p of people) {
    for (const n of [p.name, p.short, ...(p.aliases ?? [])]) if (n?.trim()) out.add(n.trim());
    out.add(p.id.split('_').filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' '));
    // Single words of a name only for one person with a card: "Lantern" is not the Lantern seller, nor
    // "Market" the Market crowd. Never a parent's name: in "Keth daughter of Mor", "Mor" is someone else.
    if (p.count !== 1 || p.tier === 'extra' || !p.name.includes(' ')) continue;
    const patronymic = /\s(?:of|son|daughter|filho|filha|da|de|do|dos|das)\s/i.test(p.name);
    const words = p.name.split(/\s+/).filter((w) => /^\p{Lu}[\p{L}'’-]{2,}$/u.test(w) && !/^(?:The|An|Of|Son|Daughter|Filho|Filha|Uma|Um)$/.test(w));
    if (words.length) out.add(words[0]!);
    if (words.length > 1 && !patronymic) out.add(words[words.length - 1]!);
  }
  return [...out].filter((n) => n.length >= 2);
}

/** How the story speaks of one person: "she" or "he". */
export type Gendered = 'she' | 'he';

/**
 * Words that say a person is spoken of as "she" or as "he", in the two languages stories are told in (folded:
 * no accents): pronouns, and words for people that only one of the two can be. Words often about someone else
 * on a card are left out ("calls everyone sir", "swears by the gods", "counts every coin"), as is "avó"/"avô",
 * one word once folded.
 */
const SHE_WORDS = new Set(('she her hers herself woman girl lady wife widow mother daughter sister aunt niece grandmother granddaughter '
  + 'queen princess duchess baroness countess empress priestess nun abbess matron landlady hostess heiress sorceress maiden '
  + 'ela dela nela mulher menina garota moca esposa viuva mae filha irma tia sobrinha neta rainha princesa duquesa baronesa '
  + 'condessa imperatriz sacerdotisa freira dona donzela').split(' '));
const HE_WORDS = new Set(('he him his himself man boy lad gentleman husband widower father son brother uncle nephew grandfather grandson '
  + 'king prince duke baron emperor priest monk abbot landlord heir sorcerer wizard '
  + 'ele dele nele homem menino garoto rapaz moco marido viuvo pai filho irmao tio sobrinho neto rei principe duque barao '
  + 'conde imperador sacerdote padre monge dono').split(' '));
/** Pronouns count twice: a card says "he" of its person, while its nouns may be about anyone ("Calls every woman 'my lady'"). */
const PRONOUN_WORDS = new Set('she her hers herself he him his himself ela dela nela ele dele nele'.split(' '));

/**
 * Whether some words speak of a "she" or a "he": the one with at least twice the weight of the other, else
 * null. On a person's card the pronouns are nearly always their own; the nouns help when there are none ("An
 * old woman with a stall of paper lanterns").
 */
export function pronounIn(text: string): Gendered | null {
  let she = 0;
  let he = 0;
  for (const w of fold(text).split(' ')) {
    const weight = PRONOUN_WORDS.has(w) ? 2 : 1;
    if (SHE_WORDS.has(w)) she += weight;
    else if (HE_WORDS.has(w)) he += weight;
  }
  if (she > 0 && she >= 2 * he) return 'she';
  if (he > 0 && he >= 2 * she) return 'he';
  return null;
}

/** Whether a person is spoken of as "she" or "he", from their card and looks; null when these do not say, and for a group. */
export function pronounOf(p: Pick<Person, 'card' | 'role' | 'count'> & Partial<Pick<Person, 'look' | 'appearance'>>): Gendered | null {
  if (p.count !== 1) return null;
  return pronounIn([p.look, p.appearance, p.card, p.role].filter(Boolean).join(' '));
}

/**
 * "She" or "he" for the people here, under every name the reading of speech may call them by (speechNames)
 * and their id, folded. A name two people share is left out unless both are spoken of the same way.
 */
export function speechPronouns(people: readonly Person[]): Record<string, Gendered> {
  const seen = new Map<string, Set<Gendered | null>>();
  for (const p of people) {
    const g = pronounOf(p);
    for (const n of [p.id, ...speechNames([p])]) {
      const k = fold(n);
      if (k) seen.set(k, (seen.get(k) ?? new Set()).add(g));
    }
  }
  const out: Record<string, Gendered> = {};
  for (const [k, gs] of seen) {
    const [only] = [...gs];
    if (gs.size === 1 && only) out[k] = only;
  }
  return out;
}

/** A name as a line gives it: up to three words in capitals ("Mab", "Corin Corder", "Ana de Sá"). */
const NAME = String.raw`\p{Lu}[\p{L}'’-]*(?:\s+(?:(?:de|da|do|dos|das|of|van|von)\s+)?\p{Lu}[\p{L}'’-]*){0,2}`;
/**
 * How a speaker gives their own name, beyond doubt: "My name is Mab", "Name's Mab", "Mab. That's my name.",
 * "They call me Mab", "Meu nome é Mab", "Me chamo Mab". Not "I'm Mab" or "Call me Mab": a title, a nickname,
 * a joke ("I'm Fine") come that way too.
 */
const SELF_NAMED = [
  String.raw`\b[Mm]y name(?:['’]s| is)\s+(${NAME})`,
  String.raw`(?:^|[.!?…]\s+|\s)(?:[Tt]he )?[Nn]ame['’]s\s+(${NAME})`,
  String.raw`(?:^|[.,!?…—–]\s*)(${NAME})[.,!…—–]*\s+(?:[Tt]hat['’]s|[Tt]hat is|[Ii]t['’]s|[Ii]t is|[Ii]s)\s+my name\b`,
  String.raw`\b(?:I['’]m|I am) called\s+(${NAME})`,
  String.raw`\b(?:[Tt]hey|[Pp]eople|[Ff]olk|[Ee]veryone) calls? me\s+(${NAME})`,
  String.raw`\b[Mm]eu nome é\s+(${NAME})`,
  String.raw`\b(?:[Ee]u )?[Mm]e chamo\s+(${NAME})`,
  String.raw`\b[Mm]e chamam de\s+(${NAME})`,
  String.raw`(?:^|[.,!?…—–]\s*)(${NAME})[.,!…—–]*\s+(?:[ÉéEe]sse|[Ee]ste|[Éé]) (?:é )?(?:o )?meu nome\b`,
].map((s) => new RegExp(s, 'u'));
/** Words in capitals that open a sentence without being a name: "Yes. That's my name.", "It's Mab. That's my name." */
const NOT_NAMES = new Set(("yes no well that this it it's that's i'm so oh ah aye nay sure right fine okay ok and but or the a an "
  + 'sim nao bem isso isto e mas ou entao').split(' '));

/** The name a spoken line gives its own speaker, or null. */
export function selfNamed(words: string): string | null {
  for (const re of SELF_NAMED) {
    const m = re.exec(words);
    // Without the words in capitals that open a sentence: "It's Mab" is Mab.
    const parts = (m?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
    while (parts.length && NOT_NAMES.has(fold(parts[0]!))) parts.shift();
    if (parts.length) return parts.join(' ');
  }
  return null;
}

/** The first word of a person's names that is not a title: "Corin" for Corin Corder, "Roth" for Captain Roth. */
function firstNames(p: Person): Set<string> {
  const out = new Set<string>();
  for (const n of [p.name, p.short, ...(p.aliases ?? [])]) {
    const w = fold(n ?? '').replace(ARTICLE, '').split(' ').filter((x) => x && !TITLES.has(x));
    if (w[0]) out.add(w[0]);
  }
  return out;
}

/**
 * The name of whoever really speaks a line given to a person, when its own words show it is not theirs
 * (decision 127): it gives its speaker another name, and speaks of the person by name as someone else ("Mab.
 * That's my name. He was Corin.", tagged for Corin Corder). One without the other is not enough: someone may
 * give a false name, and anyone may say a name. Null when the line may well be theirs.
 */
export function speakerNamedIn(words: string, p: Person): string | null {
  const named = selfNamed(words);
  if (!named) return null;
  const mine = firstNames(p);
  const given = fold(named).replace(ARTICLE, '').split(' ').filter((x) => x && !TITLES.has(x));
  if (!given.length || given.some((w) => mine.has(w))) return null;
  const rest = ` ${fold(words.split(named).join(' '))} `;
  return [...mine].some((n) => n.length >= 3 && rest.includes(` ${n} `)) ? named : null;
}

/**
 * Who speaks a line: whoever its tag names (resolveSpeaker), unless its own words show it is someone else's
 * (speakerNamedIn): then whoever they name, a person of the story or a label. `words`: what is said aloud in
 * the line, without its gestures.
 */
export function lineSpeaker(story: Story, tag: string, words: string, here: readonly string[] = []): Speaker {
  const s = resolveSpeaker(story, tag, here);
  if (s.kind !== 'person') return s;
  const named = speakerNamedIn(words, s.person);
  if (!named) return s;
  const other = resolveSpeaker(story, named, here);
  // Never the protagonist: their words are the player's.
  return other.kind === 'you' ? { kind: 'label', name: humanizeTag(named) } : other;
}

/**
 * Whether a spoken line is the protagonist's: marked so (who "you"), or, on a line kept before lines were
 * resolved (who empty), tagged "you" or with the protagonist's name.
 */
export function isProtagonistLine(b: { who: string; name: string }, protagonist: string): boolean {
  if (b.who === 'you') return true;
  if (b.who) return false;
  const n = fold(b.name ?? '');
  return YOU_WORDS.has(n) || n === fold(protagonist);
}

/** The name a spoken line is shown under, in the log and in the book: the protagonist's own, the person's as the line keeps it, or a tag made readable. */
export function lineName(b: { who: string; name: string }, protagonist: string): string {
  return isProtagonistLine(b, protagonist) ? protagonist : b.who ? b.name : shownName(b.name ?? '');
}

/**
 * A tag that names nobody, as a reader would write it: "mirall_quillhaven" -> "Mirall Quillhaven",
 * "woman" -> "Woman", "guarda1" -> "Guarda 1", "the old woman" -> "Old woman". A tag with capitals is left
 * as it was written ("Lantern seller").
 */
export function humanizeTag(tag: string): string {
  const raw = tag.trim().replace(/^@+/, '');
  const idShaped = raw.includes('_');
  let s = raw.replace(/_+/g, ' ').replace(/(\p{L})(\d)/gu, '$1 $2').replace(/\s+/g, ' ').trim().replace(ARTICLE, '');
  if (!s) return raw;
  if (s === s.toLowerCase()) {
    s = idShaped ? s.replace(/(^|\s)(\p{L})/gu, (_m, sp: string, c: string) => sp + c.toUpperCase()) : s[0]!.toUpperCase() + s.slice(1);
  }
  return s;
}

/** A tag kept before tags were resolved (a say beat with no person): shown as a name when it looks like code. */
export function shownName(name: string): string {
  return /_|^[\p{Ll}\d\s-]+$/u.test(name.trim()) ? humanizeTag(name) : name;
}
