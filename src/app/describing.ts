// The fields a player describes someone in, as they are typed, and how they are read: the pencil on a
// profile, the companions who start a story, and the protagonist (at creation and on their sheet).
// An age is a whole number of years; a height is whole centimetres, or metres with either decimal mark
// ("162", "1.62", "1,62"); a build is a word or two; a temperament is up to four words or short
// phrases, separated by commas. What may change at all, and what happens then, is the game's
// (game/details.ts, game/session.ts). Here a screen finds out, while the player types, what would be
// refused, so that it says so before anything is pressed and nothing typed is quietly lost.
import type { Described } from '../game/creation';
import {
  AGE_MAX, TEMPERAMENT_MAX, TEMPERAMENT_WORD_MAX, ageEditProblem, bodyOf, cleanBuild, heightLabel, isMinor, looksYoung, parseHeight, temperamentOf,
} from '../game/details';
import type { DescribedHero, Session } from '../game/session';
import type { Person, Protagonist } from '../game/types';
import { lang, t, tn } from '../i18n';

type Clocked = { clock: { day: number } };
/** Age, height and build as the game reads them: each null when it is not known. */
export type Body = { age: number | null; height: number | null; build: string | null };

/**
 * Age, height and build as typed: "17", "1,62", "slight". `typingHeight` is set while the Height field
 * is being typed in, and cleared when it is left: a height is judged only then, as every height in
 * centimetres passes through one that cannot be read ("16" on the way to "162").
 */
export interface BodyForm { age: string; height: string; build: string; typingHeight?: boolean }
/**
 * Someone's description as typed: their words, their age, height and build, and their temperament on
 * one line ("proud, aloof"). After a picture that looks under 18, `seen` is set and `picture` holds the
 * look and the description as that picture wrote them ('' for a part it left empty): the age is held to
 * the picture while they are still its words (see pictureHeld). Another picture replaces both.
 */
export interface DescribeForm extends BodyForm {
  look: string; appearance: string; card: string; temperament: string;
  seen?: boolean; picture?: { look: string; appearance: string };
}
/** The protagonist's: no card and no temperament, as the player plays the personality. */
export interface HeroForm extends BodyForm { look: string; appearance: string }

/** Age, height and build as the fields start out: empty for what is not known, a height in whole centimetres. */
export function bodyForm(b: Body): BodyForm {
  return { age: b.age === null ? '' : String(b.age), height: b.height === null ? '' : String(b.height), build: b.build ?? '' };
}

/** Someone's description as it stands, to start typing from: their age today in the story, or on day 1 before one begins. */
export function personForm(p: Person, story?: Clocked): DescribeForm {
  return { look: p.look ?? '', appearance: p.appearance ?? '', card: p.card, ...bodyForm(bodyOf(p, story)), temperament: temperamentOf(p).join(', ') };
}

/** The protagonist's, as it stands in their story. */
export function heroForm(story: Clocked & { protagonist: Protagonist }): HeroForm {
  const me = story.protagonist;
  return { look: me.look ?? '', appearance: me.appearance ?? '', ...bodyForm(bodyOf(me, story)) };
}

/** An age as typed: null when the field is empty, undefined when it is not a whole number of years from 0 to AGE_MAX. */
export function typedAge(text: string): number | null | undefined {
  const s = text.trim();
  if (!s) return null;
  return /^\d{1,4}$/.test(s) && Number(s) <= AGE_MAX ? Number(s) : undefined;
}

/** A height as typed, in whole centimetres: null when the field is empty, undefined when it cannot be read as one (parseHeight's rules). */
export function typedHeight(text: string): number | null | undefined {
  const s = text.trim();
  return s ? parseHeight(s) ?? undefined : null;
}

/** Age, height and build as typed, read the way the game will read them; what cannot be read counts as not known. */
export function typedBody(form: BodyForm): Body {
  return { age: typedAge(form.age) ?? null, height: typedHeight(form.height) ?? null, build: cleanBuild(form.build) };
}

/**
 * What is wrong with an age as typed, in the interface language, or null. Not a number; missing where
 * one is `needed` (a protagonist being made); or a change the rules refuse, from `kept`, the age they
 * have now (null when none is known): see ageEditProblem.
 */
export function ageProblem(text: string, kept: number | null, phase: 'creation' | 'play', who: 'hero' | 'person', needed = false): string | null {
  const age = typedAge(text);
  // Digits past the oldest age are told the limit: they are a whole number of years already.
  if (age === undefined) return /^\d+$/.test(text.trim()) ? t('Ages go up to {max}.', { max: AGE_MAX }) : t('Write the age as a whole number of years.');
  if (age === null && needed) return t('Give your character an age.');
  const rule = ageEditProblem(kept, age, phase, who);
  return rule ? t(rule) : null;
}

/**
 * A word before an age under 18 is kept where it could never be raised again (see ageEditProblem): a
 * first age (`kept` is null: none is known, as for everyone in a story kept before ages existed, and
 * when a picture filled it in), or one lower than the age they have. A slip, "7" typed for "17", would
 * stay for good. Null otherwise, and for the protagonist being made, whose age may still be raised.
 */
export function loweringNote(text: string, kept: number | null, phase: 'creation' | 'play', who: 'hero' | 'person'): string | null {
  const age = typedAge(text);
  if (age === null || age === undefined || !isMinor(age) || (kept !== null && age >= kept)) return null;
  return ageEditProblem(age, age + 1, phase, who) ? t('Check it now: an age under 18 cannot be raised afterwards.') : null;
}

/** A number, with "cm" or "m" after it or neither: the one shape parseHeight reads (game/details.ts). */
const HEIGHT_SHAPE = /^\d+(?:[.,]\d+)?\s*(?:cm|m)?$/i;

/**
 * What is wrong with a height as typed, or null; nothing while it is still being typed (`typing`: see
 * BodyForm). A number that is only out of range is told the range, not how to write a height, which it
 * already follows: a giant's "3,5" is read as centimetres, and a phone's number keys have no "m". The
 * range is game/details.ts's: HEIGHT_MIN_CM to HEIGHT_MAX_CM, and a number up to 3 read as metres.
 */
export function heightProblem(text: string, typing = false): string | null {
  if (typing || typedHeight(text) !== undefined) return null;
  return HEIGHT_SHAPE.test(text.trim())
    ? t('Heights go from 30 cm to 5 m: above 3 m, write centimetres, such as 350.')
    : t('Write the height in centimetres, such as 162, or in metres, such as 1.62.');
}

/** What is wrong with a temperament as typed, or null: more than four, or one too long, would be cut without the player knowing. */
export function temperamentProblem(text: string): string | null {
  const words = text.split(/[,;\n]/).map((w) => w.trim().replace(/[.,;:]+$/, '')).filter(Boolean);
  const distinct = new Set(words.map((w) => w.toLowerCase()));
  return distinct.size > TEMPERAMENT_MAX || words.some((w) => w.length > TEMPERAMENT_WORD_MAX) ? t('Four at most, each a few words.') : null;
}

/** Words as they are compared with a picture's: lower case, and nothing but letters and digits, so that case, punctuation and spaces make no difference. */
const plain = (text: string): string => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
/** Small words that say nothing of how someone looks, left out when a part is compared with a picture's. */
const SMALL_WORDS = new Set([
  'the', 'and', 'with', 'her', 'his', 'their', 'for', 'from', 'that', 'this', 'into', 'onto', 'over', 'under', 'one', 'two', 'has', 'have',
  'are', 'was', 'were', 'very', 'who', 'whose', 'them', 'its', 'she', 'they', 'but', 'not',
  'uma', 'umas', 'uns', 'das', 'dos', 'com', 'que', 'para', 'por', 'sua', 'seu', 'suas', 'seus', 'nas', 'nos', 'ela', 'ele', 'tem', 'como',
  'mas', 'mais', 'muito', 'pela', 'pelo',
]);
/** The words of three letters or more in a text that say something, in that plain form. */
const wordsOf = (text: string): Set<string> =>
  new Set(text.normalize('NFC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length >= 3 && !SMALL_WORDS.has(w)));

/**
 * Whether a part of a description is still a picture's: at least half of the picture's own words of
 * three letters or more are still in it, whatever case, punctuation and spaces, so that a letter typed
 * and erased again, a typo put right, a phrase added or a word cut leaves it the picture's. A part with
 * no such word is the picture's while it is as the picture wrote it. A part the picture left empty was
 * never its words, whatever the field holds.
 */
function stillThePicture(now: string, then: string): boolean {
  const theirs = [...wordsOf(then)];
  if (!theirs.length) return plain(then) !== '' && plain(now) === plain(then);
  const mine = wordsOf(now);
  return theirs.filter((w) => mine.has(w)).length * 2 >= theirs.length;
}

/**
 * What holds the words of a picture that looks under 18 (`seen`: see withPicture), or null once
 * nothing does: 'words' while a part is still the picture's (stillThePicture), and 'young' while
 * neither is but the look and the description, whoever wrote them, still call them a child or a
 * teenager (looksYoung). So the hold ends only once the player has written most of both in their own
 * words, without those. A mark with no record of the picture's words (withPicture always leaves one)
 * holds: nothing tells the player's own apart.
 */
function pictureHold(form: DescribeForm): 'words' | 'young' | null {
  if (!form.seen) return null;
  const was = form.picture;
  if (!was || stillThePicture(form.look, was.look) || stillThePicture(form.appearance, was.appearance)) return 'words';
  return looksYoung(`${form.look}\n${form.appearance}`) ? 'young' : null;
}

/** Whether the words of a picture that looks under 18 still stand: see pictureHold. */
export const pictureHeld = (form: DescribeForm): boolean => pictureHold(form) !== null;

/** The refusal of a picture that looks under 18 for someone who is `age`, 18 or over; it says how the hold can be lifted. */
const adultRefusal = (name: string, age: number): string =>
  t('This picture looks like someone under 18, but {name} is {age}. Choose another picture, or describe them in your own words.', { name, age });

/**
 * Why the words of a picture that looks under 18 may not be kept, while they stand (pictureHeld), or
 * null: the person is 18 or over, by the age typed or else by `kept`, the age they have; or nobody can
 * tell, as no age is typed or kept (everyone in a story kept before ages existed), and they must be
 * given one first, which is then kept by the usual rules (under 18, a friendship from then on). `name`
 * is how they are named. Checked whenever the form is, not only when the words arrive, so that raising
 * the age afterwards, or emptying the one the picture filled in, never puts a child's likeness on an
 * adult. A group (`group`) has no age, and is never held.
 */
export function pictureProblem(form: DescribeForm, kept: number | null, name: string, group = false): string | null {
  const hold = group ? null : pictureHold(form);
  if (!hold) return null;
  const age = typedAge(form.age) ?? kept;
  if (age === null) return t('This picture looks like someone under 18, so {name} needs an age.', { name });
  if (isMinor(age)) return null;
  // Rewritten, but in words that still say young: the player is told which words hold it.
  return hold === 'young'
    ? t('These words still call {name} a child or a teenager, but {name} is {age}. Describe them without those words, or choose another picture.', { name, age })
    : adultRefusal(name, age);
}

/**
 * The first thing that keeps someone's description from being kept as typed, in the order of the
 * fields, or null. `kept` is the age they have now; `name` is how a problem names them; `group` is
 * whether they are a group (count over 1), who has no age.
 */
export function describeProblem(form: DescribeForm, kept: number | null, name: string, group = false): string | null {
  // Whether a story is under way makes no difference for a person: only the protagonist is free to be made older, at creation.
  return ageProblem(form.age, kept, 'play', 'person') ?? pictureProblem(form, kept, name, group)
    ?? heightProblem(form.height, form.typingHeight) ?? temperamentProblem(form.temperament);
}

/** The same for the protagonist: being made, they must be given an age; in play, the same rules as anyone. */
export function heroProblem(form: BodyForm, kept: number | null, phase: 'creation' | 'play'): string | null {
  return ageProblem(form.age, kept, phase, 'hero', phase === 'creation') ?? heightProblem(form.height, form.typingHeight);
}

/**
 * Why nothing typed in a dialog can be kept now, or null when it can: a turn is under way, or the story
 * is held (Session.held), as the game would refuse the words then. Each hold is named for what it is,
 * since only a turn under way ends by waiting.
 */
export function waitProblem(session: Pick<Session, 'busy' | 'held' | 'blocker'>): string | null {
  if (session.busy) return t('Wait for the turn to finish.');
  if (!session.held) return null;
  return session.blocker?.kind === 'elsewhere' ? t('This story is open in another window.') : t('The last turn did not go through. Sort that out in the story first.');
}

/**
 * The form with the player's own words in the look or the description. They do not lift a picture's
 * hold by being typed (a letter typed and erased again is no rewrite): it ends once the words are no
 * longer the picture's (see pictureHeld).
 */
export function byHand(form: DescribeForm, words: { look: string } | { appearance: string }): DescribeForm {
  return { ...form, ...words };
}

/** The description to keep, from the fields as typed. An age or a height that cannot be read is left out, so that it changes nothing. */
export function described(form: DescribeForm): Described {
  const age = typedAge(form.age);
  const height = typedHeight(form.height);
  return {
    look: form.look, appearance: form.appearance, card: form.card,
    ...(age !== undefined ? { age } : {}), ...(height !== undefined ? { height } : {}),
    build: form.build, temperament: form.temperament,
  };
}

/** The same for the protagonist. */
export function heroDescribed(form: HeroForm): DescribedHero {
  const age = typedAge(form.age);
  const height = typedHeight(form.height);
  return { look: form.look, appearance: form.appearance, ...(age !== undefined ? { age } : {}), ...(height !== undefined ? { height } : {}), build: form.build };
}

/**
 * What a picture's words do to a description being typed. They are refused when the picture looks
 * under 18 (`young`: by how old it says they look, or else by its own words, a child or a teenager) and
 * the person is 18 or over, by the age typed or else by `kept`, the age they have: a picture never puts
 * a child's likeness on an adult. Never for want of an age: someone with none is asked for one before
 * the words can be kept (pictureProblem). Nor for a group (`group`), who has no age. Otherwise its look
 * and description take the place of the words (a part it left empty stays as it was). A picture that
 * looks under 18 leaves `seen`, and in `picture` what it wrote, for pictureProblem to hold the age to
 * while they are still its words. Any other picture takes both away, except for a part it left empty,
 * which still holds the earlier picture's words. An empty Age is filled with how old they look in it,
 * when the answer said, for the player to change by the usual rules.
 */
export function withPicture(
  form: DescribeForm, words: { age: number | null; young: boolean; look: string; appearance: string }, kept: number | null, name: string, group = false,
): { form: DescribeForm } | { refused: string } {
  const age = typedAge(form.age) ?? kept;
  if (words.young && !group && age !== null && !isMinor(age)) return { refused: adultRefusal(name, age) };
  // A picture that looks under 18 never fills in an adult's age: "18 / Teenage girl…" leaves the age to be given.
  const fill = !form.age.trim() && words.age !== null && !(words.young && !isMinor(words.age)) ? { age: String(words.age) } : {};
  const next: DescribeForm = { ...form, look: words.look || form.look, appearance: words.appearance || form.appearance, ...fill };
  if (words.young) {
    next.seen = true;
    next.picture = { look: words.look, appearance: words.appearance };
    return { form: next };
  }
  // Only the latest picture counts: one that does not look under 18 takes back what an earlier one said,
  // but an answer that gave no look, or no description, left the earlier one's in the field.
  const earlier = form.seen ? form.picture : undefined;
  const left = earlier && { look: words.look ? '' : earlier.look, appearance: words.appearance ? '' : earlier.appearance };
  if (left && (left.look || left.appearance)) next.picture = left;
  else {
    delete next.seen;
    delete next.picture;
  }
  return { form: next };
}

/** "16 years old", "1.62 m" (with the interface's decimal mark) and the build as written: whichever of them is known. */
export function bodyWords(b: Body): string[] {
  return [
    b.age === null ? '' : tn(b.age, '{n} year old', '{n} years old'),
    b.height === null ? '' : heightLabel(b.height, lang()),
    b.build ?? '',
  ].filter(Boolean);
}

/** A temperament as the first sentence of a personality: "Proud, aloof, quick to laugh." Empty when there is none. */
export function temperamentSentence(words: string[]): string {
  const s = words.join(', ');
  return s ? `${s[0]!.toUpperCase()}${s.slice(1)}${/[.!?…]$/.test(s) ? '' : '.'}` : '';
}
