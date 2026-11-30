// A start of the player's own (decision 111). In a world already played, a new hero can begin as the world was built
// (the first hero's start), as a stranger where it began (stranger.ts), or here: where and how the player's own words
// say. The world is first made what a stranger finds (the clean copy, with what spoke of the first hero rewritten);
// then one request on the builder's model writes the start (architect.ts ownStartRequest), and it is cleaned against
// that world here: ids that are not in it are left out, a start that is not a settlement or a place inside one stays
// the stranger's, and words become numbers by the rules (a stage word becomes a bond, decision 33). When the start
// is still a sketch, it is filled in before the story is made, since a story never "arrives" where it begins.
import { t } from '../i18n';
import { BudgetReached, Ids, Unusable, clamp } from './builder';
import { clip } from './cards';
import { ageOf, isMinor } from './details';
import { applyExpansion, cleanExpansion, personOf, seedsOf } from './expand';
import { OwnStartOut, expandRequestFor, ownStartRequest, type ExpandOut, type OwnHero } from './llm/architect';
import { costOf } from './llm/models';
import type { LlmResponse } from './llm/transport';
import { prepareStranger, type RewriteDeps } from './stranger';
import type { PlaceKind, StorySettings, Story, UsageEntry, World, WorldTemplate } from './types';
import { HUES } from './world';

/** Where a story may begin: a settlement, or a place inside one. */
const START_KINDS: readonly PlaceKind[] = ['settlement', 'district', 'building', 'site', 'room'];
/** A stage word as a bond: the first point of each stage (Acquaintance 1-19, Friendly 20-39, Trusted 40-59, Close 60-79). */
const STAGE_BOND = { acquaintance: 10, friendly: 25, trusted: 40, close: 60 } as const;
/** Someone who starts the story at the hero's side is at least Trusted, as the world builder's companions are. */
const BESIDE_BOND = STAGE_BOND.trusted;
const KINDS = ['friendship', 'romance', 'mentorship', 'rivalry', 'kinship'] as const;

/** How a start of the player's own opens: what startSeed takes in place of the world's opening. */
export interface OwnOpening { title: string; chapter: string; thread: string | null; line: string; hour: number; urgent: boolean }

/**
 * Clean a start against a world (the clean copy a stranger finds) and write it into that world: where the story
 * begins, how the hero stands with each power, who they know and travel with, people tied to them, situations near
 * the start with their outcomes, and what in motion touches it. Returns how the story opens. Throws Unusable when
 * nothing usable came back.
 */
export function applyOwnStart(world: World, raw: unknown, settings: StorySettings, day: number): { opening: OwnOpening; start: string } {
  const got = OwnStartOut.safeParse(raw);
  if (!got.success) throw new Unusable('The start was not in the shape that was asked for.');
  const o = got.data;
  const line = clip(o.opening ?? '', 400);
  if (line.length < 20) throw new Unusable('No opening came back.');

  // Where it begins. The hero has never been to the stranger's start, if it is somewhere else.
  const asked = world.places[o.start];
  const start = asked && START_KINDS.includes(asked.kind) ? asked.id : world.startPlace;
  if (start !== world.startPlace) {
    const was = world.places[world.startPlace];
    if (was?.known === 'visited') was.known = 'heard';
    world.startPlace = start;
  }
  world.places[start]!.known = 'visited';

  for (const f of world.factions) {
    const standing = clip(o.factions.find((x) => x.id === f.id)?.standing ?? '', 40);
    if (standing) f.standing = standing;
  }

  // Who they know: people of the world, as the premise says, and who starts at their side (as many as the table allows).
  // A love only in a story with romance, and only with someone known to be 18 or over (the hero's own age is held by the
  // story's settings: a story whose hero is under 18 has no romance).
  const adult = (p: Person) => { const age = ageOf(p, { clock: { day } }); return age !== null && !isMinor(age); };
  const loveOk = (kind: string, p: Person) => (kind === 'romance' && (!settings.romance || !adult(p)) ? 'friendship' : kind) as Person['kind'];
  let beside = 0;
  const join = (p: Person, travels: boolean) => {
    if (!travels || beside >= settings.companions) return;
    p.inParty = true;
    p.placeId = start;
    p.bond = Math.max(p.bond, BESIDE_BOND);
    beside++;
  };
  for (const k of o.known.slice(0, 5)) {
    const p = world.people[k.id];
    if (!p || p.count !== 1 || p.tier === 'extra' || p.away) continue;
    p.bond = STAGE_BOND[k.stage] ?? STAGE_BOND.acquaintance;
    const kind = KINDS.includes(k.kind) ? k.kind : 'friendship';
    p.kind = loveOk(kind, p);
    p.attitude = clip(k.attitude ?? '', 24) || p.attitude;
    // A reason written for a love that cannot be would speak of one: it is left out.
    if (k.why?.trim() && p.kind === kind) p.attitudeWhy = clip(k.why, 80);
    p.met = true;
    delete p.unknown;
    join(p, k.travels_with_you);
  }

  // People the premise ties them to, and situations near the start, cleaned as a place filled in cleans its own.
  const ids = new Ids([...Object.keys(world.places), ...Object.keys(world.people)]);
  const where = (id: unknown): string => {
    const place = world.places[String(id ?? '')];
    return place && START_KINDS.includes(place.kind) ? place.id : start;
  };
  const hueAt = Object.values(world.people).filter((p) => p.count === 1 && p.tier !== 'extra').length;
  o.people.slice(0, 3).forEach((x, i) => {
    if (typeof x?.name !== 'string' || !x.name.trim()) return;
    const p = personOf(x as ExpandOut['people'][number], ids, where, HUES[(hueAt + i) % HUES.length]!, day, world);
    p.bond = STAGE_BOND[x.stage] ?? STAGE_BOND.friendly;
    p.kind = loveOk(p.kind, p);
    // A tie written for a love that cannot be ("your sweetheart") would say one: it is left out.
    const tie = clip(x.tie ?? '', 80);
    if (tie && !(x.bond === 'romance' && p.kind !== 'romance')) p.tie = tie;
    p.met = true;
    delete p.unknown;
    join(p, x.travels_with_you);
    world.people[p.id] = p;
  });
  const seeds = seedsOf(o.situations, world, where, 3);
  if (seeds.length) (world.seeds ??= []).push(...seeds);

  for (const id of o.fronts) {
    const f = (world.fronts ?? []).find((x) => x.id === id);
    if (f && !f.touches.includes(start)) f.touches.push(start);
  }

  const opening: OwnOpening = {
    title: clip(o.title ?? '', 60), chapter: clip(o.chapter ?? '', 48), thread: o.thread?.trim() ? clip(o.thread, 160) : null,
    line, hour: Math.round(clamp(o.hour, 0, 23, 9)), urgent: o.urgent === true,
  };
  return { opening, start };
}
type Person = World['people'][string];

/** What a request cost, as a usage record. */
const usageOf = (res: LlmResponse, role: UsageEntry['role'], now: number): UsageEntry => ({
  at: now, role, model: res.model, ...res.usage, cost: res.cost ?? costOf(res.model, res.usage), simulated: res.simulated,
});

/**
 * A start of the player's own, ready for startSeed: the world as a stranger finds it (with what spoke of the first hero
 * rewritten), the start written into it, and the start filled in first when it is still a sketch. Throws BudgetReached
 * when today's limit is reached before a request, and an error to show when a request does not give a start: nothing is
 * begun then, and nothing but the requests made is spent.
 */
export async function prepareOwnStart(
  template: WorldTemplate, stories: Story[], hero: OwnHero, settings: StorySettings, deps: RewriteDeps, ledger = `world:${template.id}`,
): Promise<{ world: World; opening: OwnOpening; usage: UsageEntry[] }> {
  const usage: UsageEntry[] = [];
  // A hero under 18 has no romance in their story (decision 104): their start is written without it.
  if (typeof hero.age === 'number' && isMinor(hero.age)) settings = { ...settings, romance: false };
  let made0: Awaited<ReturnType<typeof prepareStranger>>;
  try {
    made0 = await prepareStranger(template, stories, deps, ledger);
  } catch (err) {
    if (err instanceof BudgetReached) throw err;
    // The stranger's start offers to begin without the rewrite; this one has no such way on.
    throw new Error(t('The world could not be made ready for your start this time. Nothing was begun: try again.'));
  }
  const { world, usage: rewrite } = made0;
  if (rewrite) usage.push(rewrite);
  const send = async (req: Parameters<RewriteDeps['transport']['send']>[0]): Promise<LlmResponse> => {
    if (deps.budget.spentToday() >= deps.budget.cap()) throw new BudgetReached();
    const res = await deps.transport.send(req);
    const entry = usageOf(res, 'architect', deps.now());
    deps.budget.record(entry, ledger);
    usage.push(entry);
    return res;
  };
  const res = await send(ownStartRequest(world, hero, settings, deps.models()));
  if (res.stop === 'max_tokens' || !res.parsed) throw new Error(t('The start did not come back this time. Nothing was begun: try again.'));
  let made: ReturnType<typeof applyOwnStart>;
  try {
    made = applyOwnStart(world, res.parsed, settings, 1);
  } catch {
    throw new Error(t('The start did not come back this time. Nothing was begun: try again.'));
  }
  // A story never arrives where it begins: a start that is a sketch is filled in now, or it would stay one line. The
  // start is paid for by then: when filling in fails (today's limit, the network, an answer that cannot be used), the
  // story still begins, and the narrator makes do with the one line.
  if (world.places[made.start]?.sketch && settings.fillPlaces !== false) {
    try {
      const filled = await send(expandRequestFor({ world, hero: { name: hero.name, line: hero.line }, settings, day: 1 }, made.start, deps.models()));
      if (filled.stop !== 'max_tokens' && filled.parsed) applyExpansion(world, cleanExpansion(filled.parsed as ExpandOut, world, made.start, 1));
    } catch { /* begun with the one line */ }
  }
  return { world, opening: made.opening, usage };
}
