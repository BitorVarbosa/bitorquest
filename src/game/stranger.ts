// A second hero in a world already played (decision 108).
//
// A built world is its first hero's: the companions at their side, the sister, the guildmaster who gave
// them the letter, the opening that is theirs. A new hero who comes as a stranger gets the same world as
// a newcomer finds it: the same places, people, powers and things in motion, with nobody knowing them,
// nobody at their side and nothing begun (strangerWorld). Texts that still speak of the first hero ("your
// sister", "gave you the letter"), and everything said of the people tied to them, are found by code,
// never by a model (firstHeroTexts), and only those are rewritten, once, on the cheap model
// (rewriteRequest). The world in the library never changes: the first hero's own start stays as built.
import { z } from 'zod';
import { t, tl } from '../i18n';
import { BudgetReached } from './builder';
import { APPEARANCE_MAX, CARD_MAX, LOOK_MAX, clip } from './cards';
import { costOf, modelInfo } from './llm/models';
import type { ModelChoice } from './llm/requests';
import type { LlmRequest, MessageParams, MockHints, Transport } from './llm/transport';
import type { Budget } from './session';
import type { Person, Place, PlaceKind, Story, UsageEntry, World, WorldTemplate } from './types';
import { neighbours } from './world';

type Lang = 'en' | 'pt';

/** Kinds of place a newcomer arrives in. A start in a building or a room (often the first hero's home or work) becomes the street or town around it. */
const OPEN: readonly PlaceKind[] = ['district', 'settlement', 'site'];

/**
 * Where a stranger arrives: the world's start when it is a street, a town or a site; otherwise the nearest
 * place around it that is one. The world's own start when there is none.
 */
export function strangerStart(world: World): string {
  for (let id: string | null = world.startPlace, i = 0; id && i < 12; i++) {
    const place: Place | undefined = world.places[id];
    if (!place) break;
    if (OPEN.includes(place.kind)) return place.id;
    id = place.parent;
  }
  return world.startPlace;
}

/**
 * The world as a stranger finds it, as a copy: nobody has a bond with them, a kinship, a romance or a
 * grudge; nobody has met them or travels with them; nobody has a moment waiting, a quest given or values
 * shown; everyone they have not met is unknown to them until met or named in the story (decision 44);
 * a crowd that was hostile to the first hero is only watchful; places once visited are only heard of; how
 * the powers of the world regard them is unknown. They arrive in the street or town around the world's start
 * (strangerStart), and the first hero's companions are not waiting there for them: each is where they live,
 * or nearby. Things in motion and situations stay as built, and so do people's own lives, wishes and secrets.
 * Words the player reads (attitudes, standings) are in the story's language.
 */
export function strangerWorld(world: World, language: Lang = 'en'): World {
  const w = structuredClone(world);
  const start = strangerStart(w);
  const formerParty = new Set(Object.values(w.people).filter((p) => p.inParty).map((p) => p.id));
  const near = neighbours(w, start).sort((a, b) => a.minutes - b.minutes).map((n) => n.id).find((id) => w.places[id]);
  for (const p of Object.values(w.people)) {
    Object.assign(p, { bond: 0, kind: 'friendship', inParty: false, pinned: false, met: false, valuesKnown: [], grievance: null, pendingMoment: null, smallGains: { day: 0, points: 0 } });
    // A person has no opinion of someone they have never met; crowds keep their mood, but no grudge against the first hero.
    if (p.tier !== 'extra' && p.count === 1) { p.attitude = tl(language, 'Neutral'); p.unknown = true; }
    else if (/hostil/i.test(p.attitude)) p.attitude = tl(language, 'Watchful');
    delete p.attitudeWhy;
    delete p.quest;
    delete p.travelled;
    delete p.cardOwed;
    // The first hero's companions were placed at their side: a stranger finds each of them where they live, or nearby.
    if (formerParty.has(p.id) && (p.placeId === w.startPlace || p.placeId === start)) {
      const home = p.home && w.places[p.home] && p.home !== start ? p.home : null;
      p.placeId = home ?? (p.placeId !== start ? p.placeId : near ?? p.placeId);
    }
  }
  w.startPlace = start;
  for (const place of Object.values(w.places)) if (place.known === 'visited' && place.kind !== 'world') place.known = 'heard';
  const at = w.places[start];
  if (at) at.known = 'visited';
  for (const f of w.factions) f.standing = tl(language, 'unknown to them');
  return w;
}

/** A text of a world, by where it lives ("person:lise:card"), as it stands. */
export interface HeroText { key: string; text: string }

/** Words that address or name the hero a world was written for, in the world's language. */
const ADDRESS: Record<Lang, string[]> = {
  en: ['you', 'your', 'yours', 'yourself', "you're", "you've", "you'll", "you'd", 'protagonist', "protagonist's"],
  pt: ['você', 'vocês', 'tu', 'ti', 'te', 'contigo', 'teu', 'tua', 'teus', 'tuas', 'protagonista'],
};
/** Words that mean "your" in a role ("Sua irmã mais velha") but far more often "his" or "her" anywhere else. */
const ROLE_ADDRESS: Record<Lang, string[]> = { en: [], pt: ['seu', 'sua', 'seus', 'suas'] };

/** Whether a text says these words, as whole words, whatever their case ("you" is not in "young"). */
function says(text: string, words: string): boolean {
  const quoted = words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${quoted}(?![\\p{L}\\p{N}])`, 'iu').test(text.replace(/’/g, "'"));
}

/** The fields of a person that can speak of the first hero, and those that may be left empty when they spoke of nothing else. */
const PERSON_FIELDS = ['role', 'card', 'look', 'appearance', 'secret', 'wish'] as const;
const OPTIONAL = new Set(['appearance', 'secret', 'wish', 'news']);

/** Every text of a world a first hero can be spoken of in, by key. */
function textsOf(w: World): HeroText[] {
  const out: HeroText[] = [];
  const add = (key: string, text: string | null | undefined) => { if (typeof text === 'string' && text.trim()) out.push({ key, text }); };
  add('world:core', w.core);
  for (const p of Object.values(w.people)) for (const k of PERSON_FIELDS) add(`person:${p.id}:${k}`, p[k]);
  for (const s of w.seeds ?? []) for (const k of ['title', 'wants', 'obstacle', 'ifIgnored', 'secret', 'news'] as const) add(`seed:${s.id}:${k}`, s[k]);
  for (const f of w.fronts ?? []) {
    add(`front:${f.id}:name`, f.name);
    add(`front:${f.id}:goal`, f.goal);
    f.stages.forEach((x, i) => add(`front:${f.id}:stages:${i}`, x));
    (f.news ?? []).forEach((x, i) => add(`front:${f.id}:news:${i}`, x));
  }
  for (const place of Object.values(w.places)) { add(`place:${place.id}:name`, place.name); add(`place:${place.id}:card`, place.card); add(`place:${place.id}:brief`, place.brief); }
  for (const r of w.relics ?? []) { add(`relic:${r.id}:name`, r.name); add(`relic:${r.id}:text`, r.text); }
  return out;
}

/** How someone was tied to the first hero, in a few words; null when they were not. Read from the world as it was built, before the clean copy. */
export function tieOf(p: Person): string | null {
  const ties: string[] = [];
  if (p.kind === 'kinship') ties.push('kin');
  else if (p.kind === 'romance') ties.push('their love');
  else if (p.kind === 'mentorship') ties.push('mentor or pupil');
  else if (p.kind === 'rivalry') ties.push('rival');
  else if (p.bond > 0) ties.push('a friend');
  if (p.inParty) ties.push('travelled with them');
  if (p.grievance) ties.push('held a grudge against them');
  if (p.attitudeWhy?.trim()) ties.push(`felt "${p.attitude}" towards them because ${p.attitudeWhy.trim()}`);
  return ties.length ? ties.join('; ') : null;
}

/**
 * The words that name a first hero: the name, and each word of it of three letters or more that is no word of
 * the name of a person, a place, a faction or the world itself ("Aren" of "Aren Vale", not "Vale" in a world
 * with a Cinder Vale). A name a person of the world bears is never looked for: that would take them for the hero.
 */
function heroWords(world: World, names: string[]): string[] {
  const taken = new Set([
    ...Object.values(world.people).flatMap((p) => [p.name, p.short ?? '', ...(p.aliases ?? [])]),
    ...Object.values(world.places).map((p) => p.name), ...world.factions.map((f) => f.name), world.name,
  ].flatMap((n) => [n.trim().toLowerCase(), ...n.toLowerCase().split(/[^\p{L}\p{N}]+/u)]).filter(Boolean));
  const out = new Set<string>();
  for (const name of names.map((n) => n.trim()).filter(Boolean)) {
    if (name.length >= 2 && !taken.has(name.toLowerCase())) out.add(name);
    for (const part of name.split(/[^\p{L}\p{N}'’-]+/u)) if (part.length >= 3 && /^\p{Lu}/u.test(part) && !taken.has(part.toLowerCase())) out.add(part);
  }
  return [...out];
}

/**
 * The texts of a world that speak of its first hero, found by code, all of them, with no cap: only these go
 * out to be rewritten.
 * - Any text that names them, or says "you", "your", "the protagonist" in the world's language (in Portuguese
 *   also "seu" and "sua" in a role, where they mean "your": "Sua irmã").
 * - Every text of the people `tied` to them (kin, a love, a mentor, a rival, a friend, companions: tieOf, read
 *   from the world as built), whose ties may be written with no such word ("Older sister").
 * People's roles, cards, looks, secrets and wishes; situations; things in motion; places' names, cards and
 * briefs; items of power; and the world's core, which reaches the narrator every turn.
 */
export function firstHeroTexts(world: World, names: string[], language: Lang, tied: ReadonlySet<string> = new Set()): HeroText[] {
  const marks = [...ADDRESS[language], ...heroWords(world, names)];
  return textsOf(world).filter((x) => {
    const [kind, id, field] = x.key.split(':');
    if (kind === 'person' && tied.has(id!)) return true;
    if (field === 'role' && ROLE_ADDRESS[language].some((m) => says(x.text, m))) return true;
    return marks.some((m) => says(x.text, m));
  });
}

/** The longest a field may be after it is rewritten: its own cap where it has one, else about the length it had. */
function capOf(key: string, was: string): number {
  const field = key.split(':')[2];
  if (field === 'look') return LOOK_MAX;
  if (field === 'appearance') return APPEARANCE_MAX;
  if (key.startsWith('person:') && field === 'card') return CARD_MAX;
  return Math.max(80, Math.ceil(was.length * 1.5));
}

/**
 * Put rewritten texts in place, each where its key says, within its field's length. An empty text removes a
 * secret, a wish, an appearance or a piece of news that spoke of nothing but the first hero; it changes no
 * other field. Keys that name nothing change nothing. Returns how many texts changed.
 */
export function applyRewrites(world: World, rewrites: HeroText[]): number {
  let n = 0;
  const now = new Map(textsOf(world).map((x) => [x.key, x.text]));
  for (const { key, text } of rewrites) {
    const [kind, id, field, index] = key.split(':');
    const was = now.get(key);
    if (was === undefined) continue;
    const said = (text ?? '').replace(/\s+/g, ' ').trim();
    if (said === was) continue;
    if (!said && !OPTIONAL.has(field!)) continue;
    const put = said ? clip(said, capOf(key, was)) : '';
    if (kind === 'world' && id === 'core') world.core = put;
    else if (kind === 'person') {
      const p = world.people[id!] as unknown as Record<string, unknown> | undefined;
      if (!p) continue;
      if (put) p[field!] = put; else delete p[field!];
    } else if (kind === 'seed') {
      const s = (world.seeds ?? []).find((x) => x.id === id) as unknown as Record<string, unknown> | undefined;
      if (!s) continue;
      if (put) s[field!] = put; else delete s[field!];
    } else if (kind === 'place') {
      const place = world.places[id!] as unknown as Record<string, unknown> | undefined;
      if (place) place[field!] = put;
    } else if (kind === 'relic') {
      const r = (world.relics ?? []).find((x) => x.id === id) as unknown as Record<string, unknown> | undefined;
      if (r) r[field!] = put;
    } else if (kind === 'front') {
      const f = (world.fronts ?? []).find((x) => x.id === id);
      if (!f) continue;
      if (field === 'stages' && index !== undefined) f.stages[Number(index)] = put;
      else if (field === 'news' && index !== undefined && f.news) f.news[Number(index)] = put || null;
      else if (field === 'name' || field === 'goal') f[field] = put;
    }
    n += 1;
  }
  return n;
}

/** The answer to a rewrite: every text given, by its key. */
export const RewriteOut = z.object({
  texts: z.array(z.object({ key: z.string(), text: z.string() })).describe('Every text given, by its key, rewritten; one that needs no change is returned exactly as it was.'),
});

const REWRITE_SYSTEM = `You prepare a role-playing world for a new hero. Its texts were written for an earlier hero, who is spoken of in them as "you", "your", "the protagonist" or by name, and some people were tied to that hero (listed under TIES). The new hero is a stranger here: nobody knows them, and nobody is their kin, love, friend, mentor, rival, creditor or debtor. Rewrite each text you are given so that it speaks of no hero at all: what belonged to the earlier hero (a sister, a debt, a letter given to them, their room) becomes part of the person's own life or is left out, and a tie listed under TIES is no longer there. Keep every other name, place, fact and secret, the tone and about the same length, in the language the text is written in. Never address the reader as "you". A text that does not speak of the earlier hero is returned exactly as it was; a secret, a wish or a piece of news that was about nothing but the earlier hero may be returned empty.`;

const user = (text: string): MessageParams['messages'][number] => ({ role: 'user', content: [{ type: 'text', text }] });

/** What the demo transport needs to answer a request that is not a turn. */
const BLANK_HINTS: MockHints = {
  you: '', input: '', place: '', opening: false, outcome: null, checkLabel: null, cast: [], exits: [], abilities: [], attemptable: [], teachable: [], threads: [],
  fight: null, fightOver: null, moment: null, aside: false, clarified: false, movedTo: null, held: null, turn: 0,
};

/** One request on the cheap model (the scribe's): the texts that spoke of the first hero, rewritten for a stranger. */
export function rewriteRequest(texts: HeroText[], names: string[], language: Lang, models: ModelChoice, ties: { id: string; name: string; tie: string }[] = []): LlmRequest {
  const body = [
    `THE EARLIER HERO: ${names.length ? `${names.join(', ')}, also spoken of as "you" or "the protagonist"` : 'spoken of as "you" or "the protagonist"'}.`,
    ...(ties.length ? ['TIES to the earlier hero, none of which holds now:', ...ties.map((x) => `- [${x.id}] ${x.name}: ${x.tie}`)] : []),
    'TEXTS, one to a line, each as its key, a colon, then the text:',
    ...texts.map((x) => `${x.key}: ${x.text.replace(/\s+/g, ' ').trim()}`),
    ...(language === 'pt' ? ['LANGUAGE The texts are in Brazilian Portuguese: keep them in it.'] : []),
  ].join('\n');
  const chars = texts.reduce((sum, x) => sum + x.text.length, 0);
  const model = models.scribe;
  const info = modelInfo(model);
  const params: MessageParams = {
    model,
    max_tokens: Math.min(16000, 300 + Math.ceil(chars / 3) + texts.length * 16),
    system: REWRITE_SYSTEM,
    messages: [user(body)],
    ...(info.thinkingOff ? { thinking: info.thinkingOff as MessageParams['thinking'] } : {}),
    output_config: { effort: 'low' },
  };
  return { role: 'scribe', params, schema: RewriteOut, hints: { ...BLANK_HINTS, rewrite: texts } };
}

/** What rewriting these texts costs, about, in dollars: the instructions and texts read, the texts written again. */
export function rewriteEstimate(texts: HeroText[], model: string): number {
  if (!texts.length) return 0;
  const chars = texts.reduce((sum, x) => sum + x.text.length + x.key.length + 4, 0);
  const m = modelInfo(model);
  return ((400 + chars / 4) * m.input + (chars / 4 + texts.length * 6) * m.output) / 1_000_000;
}

/**
 * The name of the hero a world was built for: the one given when it was built, else the protagonist of the
 * first story begun in it as it was built (never a stranger's). Null when neither is known.
 */
export function firstHeroName(template: WorldTemplate, stories: Story[]): string | null {
  if (template.name?.trim()) return template.name.trim();
  const first = stories.filter((s) => s.world.id === template.id && s.start !== 'stranger').sort((a, b) => a.created - b.created)[0];
  return first?.protagonist.name.trim() || null;
}

/** What a stranger's start needs: the world's clean copy, the first hero's names, the people tied to them, and the texts that still speak of them. */
export function strangerPlan(template: WorldTemplate, stories: Story[]): { world: World; names: string[]; ties: { id: string; name: string; tie: string }[]; texts: HeroText[] } {
  const language: Lang = template.table.language === 'pt' ? 'pt' : 'en';
  const world = strangerWorld(template.world, language);
  const name = firstHeroName(template, stories);
  const names = name ? [name] : [];
  const ties = Object.values(template.world.people).map((p) => ({ id: p.id, name: p.name, tie: tieOf(p) })).filter((x): x is { id: string; name: string; tie: string } => !!x.tie);
  return { world, names, ties, texts: firstHeroTexts(world, names, language, new Set(ties.map((x) => x.id))) };
}

/**
 * The clean copy alone, for a stranger's start without the rewrite (when it cannot be had): the narrator is told,
 * in the world's own words (worldCore), that texts here may speak of an earlier hero who is not the new one.
 */
export function plainStranger(template: WorldTemplate, stories: Story[]): World {
  const plan = strangerPlan(template, stories);
  if (plan.texts.length) plan.world.earlierHero = plan.names[0] ?? 'someone else';
  return plan.world;
}

export interface RewriteDeps {
  transport: Transport;
  models: () => ModelChoice;
  budget: Budget;
  now: () => number;
}

/**
 * The world for a stranger's start: the clean copy, with every text that spoke of the first hero rewritten,
 * in one request, and only when there is something to rewrite. Throws BudgetReached when today's limit is
 * reached, and an error when the request does not go through or comes back with nothing to use: nothing
 * is started then, and nothing but the request is spent.
 */
export async function prepareStranger(template: WorldTemplate, stories: Story[], deps: RewriteDeps, ledger = `world:${template.id}`): Promise<{ world: World; usage: UsageEntry | null; rewritten: number }> {
  const plan = strangerPlan(template, stories);
  if (!plan.texts.length) return { world: plan.world, usage: null, rewritten: 0 };
  if (deps.budget.spentToday() >= deps.budget.cap()) throw new BudgetReached();
  const res = await deps.transport.send(rewriteRequest(plan.texts, plan.names, template.table.language === 'pt' ? 'pt' : 'en', deps.models(), plan.ties));
  const usage: UsageEntry = { at: deps.now(), role: 'scribe', model: res.model, ...res.usage, cost: res.cost ?? costOf(res.model, res.usage), simulated: res.simulated };
  deps.budget.record(usage, ledger);
  const out = RewriteOut.safeParse(res.parsed);
  if (!out.success || !out.data.texts.length) throw new Error(t('The world could not be made ready for a stranger this time. Nothing was started: try again, or begin without it.'));
  const wanted = new Set(plan.texts.map((x) => x.key));
  const rewritten = applyRewrites(plan.world, out.data.texts.filter((x) => wanted.has(x.key)));
  return { world: plan.world, usage, rewritten };
}

/** The legends of heroes whose stories in a world have ended, oldest first, the last few: a new hero there hears them (decision 94). */
export function legendsFrom(stories: Story[], worldId: string, max = 3): string[] {
  return stories
    .filter((s) => s.world.id === worldId && !!s.epilogue?.legend?.trim())
    .sort((a, b) => a.epilogue!.at - b.epilogue!.at)
    .map((s) => s.epilogue!.legend.trim())
    .slice(-max);
}
