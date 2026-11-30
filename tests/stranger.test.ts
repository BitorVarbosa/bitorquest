// Decision 108: a second hero in a world already played. A stranger's start gets the world as a newcomer
// finds it (a clean copy: no bonds, kin, party or knowledge of them, arriving in the street or town around the
// world's start, the first hero's companions not waiting there), and the texts that still speak of the first
// hero, or of the people tied to them, found by code, are rewritten once on the cheap model. The sample world's
// hand-written stranger version (lanternCoast.ts, TO_A_STRANGER) is the fixture for what the code must find.
import '../src/i18n/pt';
import { describe, expect, it } from 'vitest';
import { BudgetReached } from '../src/game/builder';
import { proposalFrom, startSeed } from '../src/game/creation';
import type { CharacterOut } from '../src/game/llm/architect';
import { mockArchitect } from '../src/game/llm/mockArchitect';
import { mockTransport } from '../src/game/llm/mock';
import { worldCore } from '../src/game/llm/prompts';
import { unknownNamedIn } from '../src/game/search';
import { RewriteOut, applyRewrites, firstHeroName, firstHeroTexts, legendsFrom, plainStranger, prepareStranger, rewriteEstimate, rewriteRequest, strangerPlan, strangerStart, strangerWorld, tieOf } from '../src/game/stranger';
import { newStory } from '../src/game/story';
import type { Story, UsageEntry, World, WorldTemplate } from '../src/game/types';
import { creationRules } from '../src/game/world';
import { glassRoadSeed } from '../src/packs/lanternCoast';
import { BALANCED, demoTemplate, harness } from './helpers';

/** Aren's coast, as "The Glass Road" has it, as a world in the library built for Aren. */
const arensWorld = (): World => structuredClone(glassRoadSeed().world);
const arensTemplate = (): WorldTemplate => ({
  id: 'lantern_coast', world: arensWorld(), source: { kind: 'description', text: 'A coast of canals.' }, premise: 'A courier of the Couriers’ Guild.', name: 'Aren',
  table: { narration: 'medium', prose: 'plain', romance: true, violence: 'moderate', leaveOut: '', language: 'en', companions: 2, suggestions: true },
  opening: { title: 'The Glass Road', chapter: 'Borrowed Seals', thread: 'Deliver the letter.', line: 'You stand on the bridge.', hour: 18, urgent: false },
  built: 0, cost: 0, simulated: true, version: 1,
});
const who = (template: WorldTemplate, name = 'Sam') => {
  const answer = mockArchitect({ step: 'character', input: { source: { kind: 'description', text: '' }, premise: 'A clerk.', name: 'Robin', table: { style: 'adventure', powers: 'focus', companions: 0, romance: true, violence: 'moderate', leaveOut: '', language: 'en', narration: 'medium' } }, done: {}, world: template.world }) as CharacterOut;
  return proposalFrom(answer, creationRules(template.world), name);
};

describe('the world as a stranger finds it', () => {
  it('has nobody bound to them, travelling with them or knowing them, and keeps everything else', () => {
    const source = arensWorld();
    const before = structuredClone(source);
    const w = strangerWorld(source);
    expect(source).toEqual(before); // a copy: the world in the library never changes
    for (const p of Object.values(w.people)) {
      expect(p).toMatchObject({ bond: 0, kind: 'friendship', inParty: false, pinned: false, met: false, valuesKnown: [], grievance: null, pendingMoment: null });
      expect(p.attitudeWhy).toBeUndefined();
      expect(p.quest).toBeUndefined();
      const was = before.people[p.id]!;
      // Someone they have never met has no opinion of them and is unknown until met or named; crowds keep their mood, but no hostility.
      if (p.tier !== 'extra' && p.count === 1) { expect(p.attitude).toBe('Neutral'); expect(p.unknown).toBe(true); }
      else expect(p.attitude).toBe(/hostil/i.test(was.attitude) ? 'Watchful' : was.attitude);
      // Their own lives stay: who they are, what they want and hide; where they are, unless they travelled with the first hero.
      expect([p.card, p.secret, p.wish]).toEqual([was.card, was.secret, was.wish]);
      if (!was.inParty) expect(p.placeId).toBe(was.placeId);
    }
    expect(w.people.lise!.kind).toBe('friendship'); // Aren's sister is nobody's sister now
    for (const place of Object.values(w.places)) if (place.id !== w.startPlace && place.kind !== 'world') expect(place.known).not.toBe('visited');
    expect(w.places[w.startPlace]!.known).toBe('visited');
    expect(w.factions.every((f) => f.standing === 'unknown to them')).toBe(true);
    expect(w.fronts).toEqual(before.fronts);
    expect(w.seeds).toEqual(before.seeds);
  });

  it('is in the story\'s language where the player reads it, and a hostile crowd is only watchful', () => {
    const source = arensWorld();
    source.people.watchmen!.attitude = 'Hostile';
    const w = strangerWorld(source, 'pt');
    expect(w.people.roth!.attitude).toBe('Neutro');
    expect(w.people.watchmen!.attitude).toBe('Atento');
    expect(w.factions[0]!.standing).toBe('desconhecido para eles');
  });

  it('arrives in the street or town around a start in a room or a building, and the first hero\'s companions are not waiting there', async () => {
    const template = await demoTemplate({ companions: 2 });
    const built = template.world;
    const party = Object.values(built.people).filter((p) => p.inParty);
    expect(party.length).toBeGreaterThan(0);
    const w = strangerWorld(built);
    const start = w.places[w.startPlace]!;
    expect(['district', 'settlement', 'site']).toContain(start.kind);
    expect(w.startPlace).toBe(strangerStart(built));
    // Each is where they live (the builder keeps it now), or somewhere near: never at the stranger's start.
    for (const p of party) {
      expect(w.people[p.id]!.placeId).not.toBe(w.startPlace);
      if (p.home) expect(w.people[p.id]!.placeId).toBe(p.home);
    }
    // A world built before homes were kept: they go somewhere near when they stood where the stranger arrives.
    const old = structuredClone(built);
    for (const p of Object.values(old.people)) { if (p.inParty) p.placeId = strangerStart(built); delete p.home; }
    const w2 = strangerWorld(old);
    for (const p of party) expect(w2.people[p.id]!.placeId).not.toBe(w2.startPlace);
  });
});

describe('what still speaks of the first hero', () => {
  it('is found by code: everything the sample world rewrote by hand that says so in words', () => {
    const found = new Set(firstHeroTexts(arensWorld(), ['Aren'], 'en').map((x) => x.key));
    // Lise was Aren's sister ("Your sister", "your height", "your room"), Hask gave him the letter, Dace was his age.
    for (const key of ['person:lise:role', 'person:lise:look', 'person:lise:card', 'person:hask:card', 'person:dace:look', 'person:dace:card']) expect(found).toContain(key);
    // Sela's texts speak of nobody's hero.
    expect([...found].some((k) => k.startsWith('person:sela:'))).toBe(false);
  });

  it('includes everything said of the people tied to them, whose ties may have no such word', () => {
    const template = arensTemplate();
    template.world.people.lise!.role = 'Older sister';
    expect(tieOf(template.world.people.lise!)).toContain('kin');
    const plan = strangerPlan(template, []);
    const keys = plan.texts.map((x) => x.key);
    expect(keys).toContain('person:lise:role');
    expect(keys).toContain('person:mira:card'); // she travelled with Aren
    expect(plan.ties.find((x) => x.id === 'lise')?.tie).toContain('kin');
    expect(JSON.stringify(rewriteRequest(plan.texts, plan.names, 'en', BALANCED, plan.ties).params.messages)).toContain('- [lise] Lise: kin');
  });

  it('looks for whole words, a name\'s own words, in the world\'s language, and never for a word a person or place of the world bears', () => {
    const w = arensWorld();
    w.people.sela!.card = 'Young apprentices fear her; she owes nothing to anyone.';
    w.people.hask!.secret = 'He knows Aren is being followed.';
    w.people.roth!.card = 'Aren’s rival since they were boys.';
    w.people.kessa!.card = 'Lise once sold her candles near the Lantern Market.';
    const found = firstHeroTexts(w, ['Aren Lantern'], 'en').map((x) => x.key);
    expect(found).not.toContain('person:sela:card'); // "Young" is not "you"
    expect(found).toContain('person:hask:secret'); // the first word of the hero's name
    expect(found).toContain('person:roth:card'); // "Aren’s", with a curly apostrophe
    expect(found).not.toContain('person:kessa:card'); // "Lantern" is a word of a place's name, Lise a person's
    w.people.sela!.card = 'Vende velas e cuida da sua loja.';
    w.people.roth!.card = 'Deve um favor a você desde o inverno.';
    w.people.kessa!.card = 'Confia pelo protagonista mais do que em si.';
    w.people.dace!.role = 'Sua irmã mais velha';
    w.people.mira!.card = 'Guarda um segredo para ti.';
    const pt = firstHeroTexts(w, [], 'pt').map((x) => x.key);
    for (const key of ['person:roth:card', 'person:kessa:card', 'person:dace:role', 'person:mira:card']) expect(pt).toContain(key);
    expect(pt).not.toContain('person:sela:card'); // "sua" in a card is far more often "her"
  });

  it('reaches the world\'s core, the names of places and the items of power, and survives a file without short names', () => {
    const w = arensWorld();
    w.core = `${w.core} Your guild owes you nothing.`;
    const somewhere = Object.values(w.places).find((p) => p.kind === 'building')!;
    somewhere.name = 'Your Old Room';
    for (const p of Object.values(w.people)) delete (p as { short?: string }).short;
    const keys = firstHeroTexts(w, ['Aren'], 'en').map((x) => x.key);
    expect(keys).toContain('world:core');
    expect(keys).toContain(`place:${somewhere.id}:name`);
  });

  it('is rewritten in place, each text where its key says and within its field', () => {
    const w = strangerWorld(arensWorld());
    const front = (w.fronts ?? [])[0]!;
    const seed = (w.seeds ?? [])[0];
    const n = applyRewrites(w, [
      { key: 'person:lise:role', text: 'Chandler on the second quay' },
      { key: 'person:lise:look', text: 'x '.repeat(200) },
      { key: `front:${front.id}:stages:0`, text: 'A new first stage.' },
      { key: 'place:nowhere_at_all:card', text: 'Nothing.' },
      { key: 'person:dace:card', text: '   ' }, // a card is never emptied
      { key: 'person:hask:secret', text: '' }, // a secret about nothing but the first hero goes
      { key: 'world:core', text: 'A coast of canals and forged seals.' },
      ...(seed ? [{ key: `seed:${seed.id}:wants`, text: 'Someone wants something.' }] : []),
    ]);
    expect(n).toBe(seed ? 6 : 5);
    expect(w.people.lise!.role).toBe('Chandler on the second quay');
    expect(w.people.lise!.look!.length).toBeLessThanOrEqual(90);
    expect(front.stages[0]).toBe('A new first stage.');
    expect(w.people.dace!.card).toBe(arensWorld().people.dace!.card);
    expect(w.people.hask!.secret).toBeUndefined();
    expect(w.core).toBe('A coast of canals and forged seals.');
    if (seed) expect(seed.wants).toBe('Someone wants something.');
  });

  it('goes out in one request on the scribe\'s model, with only the texts found, priced before it is sent', () => {
    const plan = strangerPlan(arensTemplate(), []);
    expect(plan.names).toEqual(['Aren']);
    const req = rewriteRequest(plan.texts, plan.names, 'en', BALANCED, plan.ties);
    expect(req.role).toBe('scribe');
    expect(req.params.model).toBe(BALANCED.scribe);
    expect(req.schema).toBe(RewriteOut);
    const body = JSON.stringify(req.params.messages);
    for (const x of plan.texts) expect(body).toContain(x.key);
    expect(body).not.toContain('person:sela:card');
    const cost = rewriteEstimate(plan.texts, BALANCED.scribe);
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBeLessThan(0.03);
    expect(rewriteEstimate([], BALANCED.scribe)).toBe(0);
  });
});

describe('making the world ready for a stranger', () => {
  const deps = (cap = 10) => {
    const usage: UsageEntry[] = [];
    return {
      usage,
      deps: { transport: mockTransport({ now: () => 0, streamDelay: 0 }), models: () => BALANCED, budget: { spentToday: () => 0, cap: () => cap, record: (u: UsageEntry) => { usage.push(u); } }, now: () => 0 },
    };
  };

  it('rewrites what spoke of the first hero in one request, and leaves the world in the library as it was', async () => {
    const template = arensTemplate();
    const before = structuredClone(template);
    const { usage, deps: d } = deps();
    const { world, rewritten } = await prepareStranger(template, [], d);
    expect(template).toEqual(before);
    expect(usage).toHaveLength(1);
    expect(rewritten).toBeGreaterThan(0);
    expect(world.people.lise!.role).toBe('Their sister, a chandler'); // as the demo rewrites it
    expect(world.people.lise!.inParty).toBe(false);
  });

  it('sends nothing when nothing speaks of the first hero, and nothing past the day\'s limit', async () => {
    const template = arensTemplate();
    // A world with no one tied to its first hero and no word of them left.
    template.world = strangerWorld(template.world);
    applyRewrites(template.world, firstHeroTexts(template.world, ['Aren'], 'en').map((x) => ({ key: x.key, text: 'A person of the coast.' })));
    const quiet = deps();
    expect((await prepareStranger(template, [], quiet.deps)).usage).toBeNull();
    expect(quiet.usage).toHaveLength(0);
    await expect(prepareStranger(arensTemplate(), [], deps(0).deps)).rejects.toBeInstanceOf(BudgetReached);
  });

  it('without the rewrite, tells the narrator that the texts speak of an earlier hero who is not the new one', () => {
    const template = arensTemplate();
    const world = plainStranger(template, []);
    expect(world.earlierHero).toBe('Aren');
    const story = newStory(startSeed(template, who(template), { id: 'p', seed: 1, start: 'stranger', world }), 0);
    expect(worldCore(story)).toContain('Some texts of this world were written about an earlier hero, Aren: Sam is not them, and is a stranger to everyone here.');
    expect(worldCore(newStory(startSeed(template, who(template), { id: 'q', seed: 1 }), 0))).not.toContain('earlier hero');
  });

  it('knows the first hero by the name given at the build, or by the first story begun in the world as it was built', () => {
    const template = arensTemplate();
    expect(firstHeroName(template, [])).toBe('Aren');
    delete template.name;
    const story = (name: string, created: number, start?: 'first' | 'stranger') => ({ world: { id: template.id }, protagonist: { name }, created, ...(start ? { start } : {}) }) as unknown as Story;
    expect(firstHeroName(template, [story('Robin', 20), story('Aren', 10)])).toBe('Aren');
    expect(firstHeroName(template, [story('Sam', 5, 'stranger'), story('Aren', 10, 'first')])).toBe('Aren');
    expect(firstHeroName(template, [])).toBeNull();
  });
});

describe('a stranger\'s start', () => {
  it('begins with nobody at their side, no task, an opening that offers, and the start recorded', async () => {
    const template = await demoTemplate({ companions: 2 });
    const before = structuredClone(template);
    const first = newStory(startSeed(template, who(template), { id: 'a', seed: 1, start: 'first' }), 0);
    const stranger = newStory(startSeed(template, who(template), { id: 'b', seed: 1, start: 'stranger' }), 0);
    expect(template).toEqual(before);
    // The first hero's start, as it was built.
    expect(first.threads.map((t) => t.id)).toEqual(['main']);
    expect(first.chapter.title).toBe(template.opening.chapter);
    expect(first.start).toBe('first');
    // A stranger's: alone, no task given, the world's name for a title, and an arrival that asks nothing.
    expect(stranger.start).toBe('stranger');
    expect(Object.values(stranger.world.people).filter((p) => p.inParty)).toEqual([]);
    expect(stranger.threads).toEqual([]);
    expect(stranger.title).toBe(template.world.name);
    expect(stranger.chapter.title).toBe('Arrival');
    expect(stranger.opening!.startsWith(`Sam has just arrived at ${stranger.world.places[strangerStart(template.world)]!.name}, a stranger here: nobody knows them yet, and nobody has asked anything of them.`)).toBe(true);
    expect(stranger.openingUrgent).toBe(false);
    expect(stranger.scenes[0]!.placeId).toBe(strangerStart(template.world));
    expect(stranger.scenes[0]!.cast.some((id) => template.world.people[id]?.inParty)).toBe(false);
  });

  it('opens with what is going on where they arrive, and the narrator is asked what brings a newcomer there', async () => {
    const template = arensTemplate();
    const at = strangerStart(template.world);
    template.world.seeds = [{ id: 'smugglers', title: 'Smugglers at the pier', placeId: at, wants: 'They want the pier.', obstacle: 'The Watch.', ifIgnored: 'They take it.', secret: 'The Watch is paid.' }];
    const story = newStory(startSeed(template, who(template), { id: 'c', seed: 1, start: 'stranger' }), 1_800_000_000_000);
    expect(story.opening).toContain('Here, something is going on that they could take up: Smugglers at the pier.');
    const h = harness({ story });
    await h.session.begin();
    const note = String(h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.at(-1)!.content);
    expect(note).toContain('who Sam is (from YOU) and what brings a newcomer here');
  });

  it('plays in the world made ready for it, when one is given', () => {
    const template = arensTemplate();
    const ready = strangerWorld(template.world);
    ready.people.lise!.role = 'Chandler on the second quay';
    const story = newStory(startSeed(template, who(template), { id: 'd', seed: 1, start: 'stranger', world: ready }), 0);
    expect(story.world.people.lise!.role).toBe('Chandler on the second quay');
  });

  it('meets people by any name the story gives them: once named, they are known', () => {
    const template = arensTemplate();
    const story = newStory(startSeed(template, who(template), { id: 'e', seed: 1, start: 'stranger' }), 0);
    const hask = story.world.people.hask!;
    expect(hask.unknown).toBe(true);
    expect(unknownNamedIn(story, 'You hear that Hask is looking for couriers.').map((p) => p.id)).toContain('hask');
  });
});

describe('legends', () => {
  it('are those of the stories that ended in the world, oldest first, the last three', () => {
    const story = (world: string, legend: string | null, at: number) => ({ world: { id: world }, ...(legend === null ? {} : { epilogue: { text: '', legend, at, cost: 0 } }) }) as unknown as Story;
    const stories = [story('w', 'Second', 20), story('w', 'First', 10), story('other', 'Elsewhere', 5), story('w', null, 0), story('w', '  ', 30), story('w', 'Third', 40), story('w', 'Fourth', 50)];
    expect(legendsFrom(stories, 'w')).toEqual(['Second', 'Third', 'Fourth']);
    expect(legendsFrom(stories, 'nowhere')).toEqual([]);
  });
});
