// Decision 111: a start of the player's own, in a world already played; worlds written to be shared by heroes (a
// person's tie to the first hero in a field of its own); places filled in without a live story; and situations of
// filled-in places that can end by themselves, the one left alone longest first.
import { describe, expect, it } from 'vitest';
import { BALANCED, demoTemplate, harness } from './helpers';
import { bondLine } from '../src/game/cards';
import { proposalFrom, startSeed } from '../src/game/creation';
import { bornFor } from '../src/game/details';
import { cleanExpansion } from '../src/game/expand';
import { expandRequestFor, ownStartRequest, type CharacterOut, type ExpandOut } from '../src/game/llm/architect';
import { mockTransport } from '../src/game/llm/mock';
import { mockArchitect } from '../src/game/llm/mockArchitect';
import type { LlmRequest, Transport } from '../src/game/llm/transport';
import { applyOwnStart, prepareOwnStart } from '../src/game/ownStart';
import { newStory } from '../src/game/story';
import { strangerWorld } from '../src/game/stranger';
import type { StorySettings, UsageEntry, WorldTemplate } from '../src/game/types';
import { lapseSeeds } from '../src/game/whereabouts';
import { creationRules } from '../src/game/world';
import { glassRoadSeed } from '../src/packs/lanternCoast';

const asText = (x: unknown) => JSON.stringify(x);
const settingsOf = (template: WorldTemplate, more: Partial<StorySettings> = {}): StorySettings => ({ style: template.world.rules.style, ...template.table, ...more });
const HERO = { name: 'Ash', line: 'a letter-carrier who lost her way', about: 'Raised in the hills, owes nobody anything.', premise: 'Ash comes down from the hills to find her sister.' };

function watched(): { transport: Transport; sent: LlmRequest[] } {
  const inner = mockTransport({ now: () => 0, streamDelay: 0 });
  const sent: LlmRequest[] = [];
  return { sent, transport: { simulated: true, send: (req, o) => { sent.push(req); return inner.send(req, o); } } };
}

describe('a start of the player\'s own', () => {
  it('is written against the world: a start inside a settlement, who the hero knows, people tied to them, situations with outcomes', async () => {
    const template = await demoTemplate();
    const world = strangerWorld(template.world);
    const town = Object.values(world.places).find((p) => p.kind === 'settlement' && p.id !== world.startPlace)!;
    const someone = Object.values(world.people).find((p) => p.count === 1 && p.tier !== 'extra')!;
    const front = world.fronts![0]!;
    const raw = {
      ...mockArchitect({ step: 'own', input: { source: { kind: 'description', text: '' }, premise: HERO.premise, name: HERO.name, table: { ...template.table, style: 'adventure', powers: 'focus' } }, done: {}, world }) as object,
      start: town.id,
      known: [{ id: someone.id, stage: 'trusted', kind: 'romance', attitude: 'Warm', why: 'they grew up together', travels_with_you: true }, { id: 'nobody_here', stage: 'close', kind: 'kinship', attitude: 'x', why: null, travels_with_you: false }],
      fronts: [front.id, 'no_such_front'],
    };
    const { opening, start } = applyOwnStart(world, raw, settingsOf(template, { romance: false, companions: 1 }), 1);
    expect(start).toBe(town.id);
    expect(world.startPlace).toBe(town.id);
    expect(world.places[town.id]!.known).toBe('visited');
    const known = world.people[someone.id]!;
    expect(known).toMatchObject({ bond: 40, kind: 'friendship', met: true, inParty: true, placeId: town.id }); // no romance in this story
    expect(known.unknown).toBeUndefined();
    const sister = Object.values(world.people).find((p) => p.tie?.includes('younger sister'))!;
    expect(sister).toMatchObject({ kind: 'kinship', bond: 60, met: true });
    expect(world.seeds!.at(-1)!.news).toContain('double toll');
    expect(front.touches).toContain(town.id);
    expect(world.factions.every((f) => f.standing === 'unknown')).toBe(true);
    expect(opening).toMatchObject({ hour: 8, urgent: false, chapter: 'New Faces' });
    expect(opening.thread).toContain('vouch');
  });

  it('stays at the stranger\'s start when the place asked for is a region or not in the world, and refuses an answer with no opening', async () => {
    const template = await demoTemplate();
    const world = strangerWorld(template.world);
    const before = world.startPlace;
    const region = Object.values(world.places).find((p) => p.kind === 'region')!;
    const base = mockArchitect({ step: 'own', input: { source: { kind: 'description', text: '' }, premise: '', name: 'Ash', table: { ...template.table, style: 'adventure', powers: 'focus' } }, done: {}, world }) as Record<string, unknown>;
    expect(applyOwnStart(world, { ...base, start: region.id }, settingsOf(template), 1).start).toBe(before);
    expect(applyOwnStart(strangerWorld(template.world), { ...base, start: 'atlantis' }, settingsOf(template), 1).start).toBe(before);
    expect(() => applyOwnStart(strangerWorld(template.world), { ...base, opening: 'Hi.' }, settingsOf(template), 1)).toThrow();
  });

  it('reads the world in brief with the new hero, the player\'s words and their wish, on the builder\'s model', async () => {
    const template = await demoTemplate();
    const req = ownStartRequest(strangerWorld(template.world), HERO, settingsOf(template, { notes: { telling: '', story: 'A mystery with a twist' } }), BALANCED);
    const text = asText(req.params.messages);
    expect(req.role).toBe('architect');
    expect(text).toContain('THE MAP, one line a place');
    expect(text).toContain('PEOPLE, one line each');
    expect(text).toContain(HERO.premise);
    expect(text).toContain('WHAT THE PLAYER WANTS FROM THIS STORY (a wish, not an order): A mystery with a twist');
  });

  it('is made ready in full, the start filled in when it is still a sketch, and begins a story there with its own opening', async () => {
    const template = await demoTemplate();
    const { transport, sent } = watched();
    const usage: UsageEntry[] = [];
    const settings = settingsOf(template);
    const made = await prepareOwnStart(template, [], HERO, settings, { transport, models: () => BALANCED, budget: { spentToday: () => 0, cap: () => 100, record: (e) => { usage.push(e); } }, now: () => 0 });
    const roles = sent.map((r) => r.architect?.step ?? r.role);
    expect(roles).toContain('own');
    expect(roles.filter((x) => x === 'expand')).toHaveLength(1); // the start was a sketch: filled in first
    expect(made.world.places[made.world.startPlace]!.sketch).toBeUndefined();
    expect(usage.length).toBe(sent.length);
    const answer = mockArchitect({ step: 'character', input: { source: { kind: 'description', text: '' }, premise: HERO.premise, name: 'Ash', table: { ...template.table, style: 'adventure', powers: 'focus' } }, done: {}, world: template.world }) as CharacterOut;
    const who = proposalFrom(answer, creationRules(template.world), 'Ash');
    const story = newStory(startSeed(template, who, { id: 'own', seed: 3, start: 'own', world: made.world, own: made.opening }), 0);
    expect(story.start).toBe('own');
    expect(story.title).toBe(made.opening.title);
    expect(story.opening).toBe(made.opening.line);
    expect(story.threads[0]!.title).toBe(made.opening.thread);
    expect(story.scenes[0]!.placeId).toBe(made.world.startPlace);
    expect(story.clock.minute).toBe(8 * 60);
  });

  it('sends nothing past today\'s limit', async () => {
    const template = await demoTemplate();
    const { transport, sent } = watched();
    await expect(prepareOwnStart(template, [], HERO, settingsOf(template), { transport, models: () => BALANCED, budget: { spentToday: () => 5, cap: () => 5, record: () => {} }, now: () => 0 })).rejects.toThrow();
    expect(sent.filter((r) => r.architect?.step === 'own')).toHaveLength(0);
  });
});

describe('worlds written to be shared', () => {
  it('keep a tie to the first hero in a field of its own, said beside the bond, and a stranger\'s copy drops it', async () => {
    const template = await demoTemplate();
    const story = newStory(glassRoadSeed(), 0);
    const mira = story.world.people.mira!;
    mira.tie = 'your oldest friend';
    expect(bondLine(story, mira)).toContain('(your oldest friend)');
    template.world.people[Object.keys(template.world.people)[0]!]!.tie = 'your sister';
    expect(Object.values(strangerWorld(template.world).people).some((p) => p.tie)).toBe(false);
  });

  it('fill in a place without a live story, and the situations they write can end by themselves', async () => {
    const template = await demoTemplate();
    const world = strangerWorld(template.world);
    const sketch = Object.values(world.places).find((p) => p.sketch)!;
    const req = expandRequestFor({ world, hero: { name: 'Ash', line: 'a letter-carrier' }, settings: settingsOf(template), day: 1 }, sketch.id, BALANCED);
    expect(asText(req.params.messages)).toContain('THE PROTAGONIST: Ash, a letter-carrier. They arrive here for the first time on day 1.');
    const x = cleanExpansion(mockArchitect(req.architect!) as ExpandOut, world, sketch.id, 1);
    expect(x.seeds.every((s) => !!s.news)).toBe(true);
  });

  it('let the situation left alone longest end first', () => {
    const h = harness();
    const story = h.session.story;
    // A town other than the one the story is in: in the protagonist's own town a situation is the narrator's to play.
    const home = new Set<string>();
    for (let id: string | null = story.world.startPlace; id; id = story.world.places[id]?.parent ?? null) home.add(id);
    const away = Object.values(story.world.places).find((p) => p.kind === 'settlement' && !home.has(p.id))!;
    story.world.seeds = [
      { id: 'newer', title: 'Newer', placeId: away.id, wants: '', obstacle: '', ifIgnored: '', secret: '', news: 'The newer one ended.' },
      { id: 'older', title: 'Older', placeId: away.id, wants: '', obstacle: '', ifIgnored: '', secret: '', news: 'The older one ended.' },
    ];
    story.seedsSeen = { newer: 5, older: 1 };
    story.clock.day = 12;
    const ended = lapseSeeds(story, story.world.startPlace);
    expect(ended.map((x) => x.seed.id)).toEqual(['older']);
  });
});

describe('a start of the player\'s own, after the review', () => {
  const deps = (transport: Transport, usage: UsageEntry[] = [], spent = () => 0, cap = 100) => ({ transport, models: () => BALANCED, budget: { spentToday: spent, cap: () => cap, record: (e: UsageEntry) => { usage.push(e); } }, now: () => 0 });
  const ownOf = (world: ReturnType<typeof strangerWorld>, template: WorldTemplate) => mockArchitect({ step: 'own', input: { source: { kind: 'description', text: '' }, premise: HERO.premise, name: HERO.name, table: { ...template.table, style: 'adventure', powers: 'focus' } }, done: {}, world }) as Record<string, unknown> & { people: Record<string, unknown>[] };

  it('is written without romance for a hero under 18, whom it says is under 18', async () => {
    const template = await demoTemplate({ romance: true });
    const { transport, sent } = watched();
    await prepareOwnStart(template, [], { ...HERO, age: 15 }, settingsOf(template, { romance: true }), deps(transport));
    const own = asText(sent.find((r) => r.architect?.step === 'own')!.params.messages);
    expect(own).toContain('Age 15: under 18, so nobody is written as a love of theirs or as drawn to them.');
    expect(own).toContain('Romance: none');
  });

  it('keeps a love only with someone known to be 18 or over, and leaves out words written for one that cannot be', async () => {
    const template = await demoTemplate({ romance: true });
    const world = strangerWorld(template.world);
    const [unknownAge, grown] = Object.values(world.people).filter((p) => p.count === 1 && p.tier !== 'extra');
    delete unknownAge!.born;
    grown!.born = bornFor(30, 1, grown!.id);
    const base = ownOf(world, template);
    const love = (id: string) => ({ id, stage: 'close', kind: 'romance', attitude: 'Warm', why: 'lovers once', travels_with_you: false });
    const raw = { ...base, known: [love(unknownAge!.id), love(grown!.id)], people: [{ ...base.people[0], id: 'sweetheart', name: 'Dell Marrow', bond: 'romance', tie: 'your sweetheart', age: null }] };
    applyOwnStart(world, raw, settingsOf(template, { romance: true }), 1);
    expect(world.people[unknownAge!.id]!.kind).toBe('friendship');
    expect(world.people[unknownAge!.id]!.attitudeWhy).toBeUndefined();
    expect(world.people[grown!.id]).toMatchObject({ kind: 'romance', attitudeWhy: 'lovers once' });
    const dell = Object.values(world.people).find((p) => p.name === 'Dell Marrow')!;
    expect(dell.kind).toBe('friendship');
    expect(dell.tie).toBeUndefined();
  });

  it('puts whoever starts at the hero\'s side at Trusted at least, as the builder\'s companions are', async () => {
    const template = await demoTemplate();
    const world = strangerWorld(template.world);
    const someone = Object.values(world.people).find((p) => p.count === 1 && p.tier !== 'extra')!;
    const raw = { ...ownOf(world, template), known: [{ id: someone.id, stage: 'acquaintance', kind: 'friendship', attitude: 'Wary', why: null, travels_with_you: true }] };
    applyOwnStart(world, raw, settingsOf(template, { companions: 1 }), 1);
    expect(world.people[someone.id]).toMatchObject({ inParty: true, bond: 40 });
  });

  it('still begins when filling in its start fails, since the start is paid for', async () => {
    const template = await demoTemplate();
    const inner = mockTransport({ now: () => 0, streamDelay: 0 });
    const failing: Transport = { simulated: true, send: async (req, o) => { if (req.architect?.step === 'expand') throw new Error('network down'); return inner.send(req, o); } };
    const usage: UsageEntry[] = [];
    const made = await prepareOwnStart(template, [], HERO, settingsOf(template), deps(failing, usage));
    expect(made.world.places[made.world.startPlace]!.sketch).toBe(true);
    expect(usage.map((u) => u.role)).toContain('architect');
    // Today's limit reached after the start was written: begun all the same, with nothing more sent.
    const { transport, sent } = watched();
    const paid: UsageEntry[] = [];
    const later = await prepareOwnStart(template, [], HERO, settingsOf(template), deps(transport, paid, () => (paid.some((u) => u.role === 'architect') ? 10 : 0), 5));
    expect(sent.map((r) => r.architect?.step).filter(Boolean)).toEqual(['own']);
    expect(later.world.places[later.world.startPlace]!.sketch).toBe(true);
  });

  it('says plainly when the world could not be made ready for it, offering no way on it does not have', async () => {
    const template = await demoTemplate();
    const tied = Object.values(template.world.people).find((p) => p.count === 1 && p.tier !== 'extra')!;
    tied.role = 'your younger sister';
    const inner = mockTransport({ now: () => 0, streamDelay: 0 });
    const useless: Transport = { simulated: true, send: async (req, o) => (req.role === 'scribe' ? { ...(await inner.send(req, o)), parsed: { texts: [] } } : inner.send(req, o)) };
    await expect(prepareOwnStart(template, [], HERO, settingsOf(template), deps(useless))).rejects.toThrow('The world could not be made ready for your start this time. Nothing was begun: try again.');
  });

  it('tells the builder the world\'s power scales, and the hero\'s sheet and scale', async () => {
    const template = await demoTemplate();
    const world = strangerWorld(template.world);
    world.rules.scales = { highest: 'titan', hero: 'superhuman' };
    const answer = mockArchitect({ step: 'character', input: { source: { kind: 'description', text: '' }, premise: HERO.premise, name: 'Ash', table: { ...template.table, style: 'adventure', powers: 'focus' } }, done: {}, world: template.world }) as CharacterOut;
    const draft = proposalFrom(answer, creationRules(template.world), 'Ash').draft;
    const own = asText(ownStartRequest(world, { ...HERO, draft, scale: 'superhuman' }, settingsOf(template), BALANCED).params.messages);
    expect(own).toContain('POWER SCALES in this world: from Ordinary up to Titan');
    expect(own).toContain('Power scale: Superhuman.');
    expect(own).toContain(`Their sheet: Strength ${draft.attributes.strength}, Skill ${draft.attributes.skill}`);
    const place = Object.values(world.places).find((p) => p.sketch)!;
    expect(asText(expandRequestFor({ world, hero: { name: 'Ash', line: 'x' }, settings: settingsOf(template), day: 1 }, place.id, BALANCED).params.messages)).toContain('POWER SCALES in this world');
    delete world.rules.scales;
    expect(asText(ownStartRequest(world, HERO, settingsOf(template), BALANCED).params.messages)).not.toContain('POWER SCALES');
  });
});
