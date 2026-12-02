// A world's own words for its powers (decision 123): what it calls the paths and the schools, the library's
// abilities renamed in its terms, and abilities of its own. The numbers stay the engine's everywhere.
import { describe, expect, it } from 'vitest';
import {
  ABILITIES, BASE_LIBRARY, STAGGER_FROM_TIER, abilityName, blankDraft, canAttempt, canLearn, canUseAbility, check, cleanWorldLibrary, commandOf,
  fixedDice, libraryFor, pathLabel, repair, schoolLabel, traitLabel, type Sheet, type WorldLibrary,
} from '../src/engine';
import { assemble, cleanStep, newDraft, type BuildInput } from '../src/game/builder';
import { protagonistCard } from '../src/game/cards';
import { characterRequest, stepRequest, stepTokens, type StepOut } from '../src/game/llm/architect';
import { mockArchitect } from '../src/game/llm/mockArchitect';
import type { LlmRequest } from '../src/game/llm/transport';
import { upgrade } from '../src/game/save';
import type { Story } from '../src/game/types';
import { checkWorld, creationRules, teachesOf } from '../src/game/world';
import { worldFromFile, worldToFile } from '../src/game/worldFile';
import { BALANCED, builtHarness, demoTemplate } from './helpers';

const text = (req: LlmRequest): string => req.params.messages.map((m) => (typeof m.content === 'string' ? m.content : m.content.map((b) => (b.type === 'text' ? b.text : '')).join(''))).join('\n');
const REF = { check: null, targets: [], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 1, why_impossible: null, ask: null, ask_options: [] };
const rolls = (story: Story, face: number) => { story.rng = fixedDice(face); };

const WORDS: WorldLibrary = {
  paths: { fire: { name: 'Ordnance', text: 'Guns and charges.' }, water: { name: 'Nanorepair', text: '' } },
  schools: { elemental: { name: 'The Engine Rite', text: 'Every system but optics and jamming.' } },
  abilities: { firedart: { name: 'Autocannon Burst', text: 'A short burst at someone within a stone’s throw.' } },
  signatures: [
    { id: 'overclock', name: 'Overclock', path: 'air', tier: 2, fight: 'guard', text: 'Push the thrusters past their limit for a moment.' },
    { id: 'emp', name: 'Pulse', path: 'dark', tier: 3, fight: 'stagger', text: 'Every machine in a building stalls.' },
  ],
};

const sheet = (over: Partial<Sheet> = {}): Sheet => ({
  strength: 1, skill: 3, resistance: 2, armor: 1, firepower: 0, hp: 10, energy: 10, paths: { air: 2, fire: 2 }, skills: [], advantages: [], disadvantages: [],
  abilities: ['firedart', 'overclock'], ...over,
});

describe('a world’s library', () => {
  it('renames the library’s abilities and keeps their numbers; its own get theirs from tier and kind', () => {
    const lib = libraryFor(cleanWorldLibrary(WORDS));
    expect(lib.byId.firedart).toMatchObject({ id: 'firedart', name: 'Autocannon Burst', path: 'fire', tier: 2, cost: 2, named: true, combat: ABILITIES.firedart!.combat });
    expect(lib.byId.spark).toBe(ABILITIES.spark); // not renamed: the library's own, translated where it is drawn
    expect(lib.byId.overclock).toMatchObject({ name: 'Overclock', path: 'air', tier: 2, cost: 2, named: true, signature: true, combat: { type: 'guard', value: 3, needsTarget: false } });
    expect(lib.byId.emp).toMatchObject({ tier: 3, cost: 3, combat: { type: 'stagger', needsTarget: true } });
    expect(lib.list).toHaveLength(38);
    // By path in the usual order, lowest tier first.
    expect(lib.list.filter((a) => a.path === 'air').map((a) => [a.id, a.tier])).toEqual([['featherstep', 1], ['whisper', 1], ['gale_push', 2], ['overclock', 2], ['windcallers_ear', 2], ['long_step', 3], ['stormcall', 4]]);
    expect(pathLabel('fire', lib)).toBe('Ordnance');
    expect(pathLabel('earth', lib)).toBe('Earth');
    expect(schoolLabel('elemental', lib)).toBe('The Engine Rite');
    expect(traitLabel('Elemental School', lib)).toBe('The Engine Rite');
    expect(traitLabel('Black School', lib)).toBe('Black School');
    expect(abilityName(lib.byId.firedart!)).toBe('Autocannon Burst');
    // The same words give the same library, and no words give the library as it is.
    const words = cleanWorldLibrary(WORDS)!;
    expect(libraryFor(words)).toBe(libraryFor(words));
    expect(libraryFor(undefined)).toBe(BASE_LIBRARY);
  });

  it('is held to what the rules allow, wherever it came from, and cleaning it twice changes nothing', () => {
    const raw = {
      paths: { fire: { name: '  Ordnance  ', text: 'x'.repeat(400) }, smoke: { name: 'Smoke', text: '' }, water: { name: '', text: 'nothing' } },
      schools: { white: { name: 'Optics', text: 'Light.' }, grey: { name: 'Grey', text: '' } },
      abilities: { firedart: { name: 'Burst', text: '' }, spark: { name: 'Flash', text: 'A flash.' }, nonsense: { name: 'No', text: 'No.' } },
      signatures: [
        { id: 'spark', name: 'Second Spark', path: 'fire', tier: 1, fight: 'damage', text: 'Another spark.' }, // a library id: renamed
        { id: 'shove', name: 'Shove', path: 'air', tier: 1, fight: 'stagger', text: 'A shove.' }, // a stagger takes tier 2
        { id: 'big', name: 'Big', path: 'earth', tier: 9, fight: 'heal', text: 'Very big.' },
        { id: 'odd', name: 'Odd', path: 'aether', tier: 1, fight: 'none', text: 'Not a path.' },
        { id: 'blank', name: 'Blank', path: 'dark', tier: 1, fight: 'damage', text: '' },
        ...['a', 'b', 'c', 'd', 'e'].map((x) => ({ id: x, name: x.toUpperCase(), path: 'light', tier: 1, fight: 'none', text: 'One more.' })),
      ],
    };
    const clean = cleanWorldLibrary(raw)!;
    expect(Object.keys(clean.paths!)).toEqual(['fire']);
    expect(clean.paths!.fire!.name).toBe('Ordnance');
    expect(clean.paths!.fire!.text.length).toBeLessThanOrEqual(160);
    expect(clean.schools).toEqual({ white: { name: 'Optics', text: 'Light.' } });
    // A name without its line is not kept: it would sit over the library's line, in another language.
    expect(clean.abilities).toEqual({ spark: { name: 'Flash', text: 'A flash.' } });
    expect(clean.signatures!.map((s) => [s.id, s.tier, s.fight])).toEqual([['spark_2', 1, 'damage'], ['shove', STAGGER_FROM_TIER, 'stagger'], ['big', 4, 'heal'], ['a', 1, 'none'], ['b', 1, 'none'], ['c', 1, 'none']]);
    expect(cleanWorldLibrary(clean)).toEqual(clean);
    expect(cleanWorldLibrary({})).toBeUndefined();
    expect(cleanWorldLibrary('nonsense')).toBeUndefined();
  });

  it('decides what can be used, attempted and learned: the world’s own abilities with the rest', () => {
    const lib = libraryFor(cleanWorldLibrary(WORDS));
    const s = sheet();
    expect(canUseAbility(s, 'overclock', 'focus', lib)).toMatchObject({ ok: true, cost: 2 });
    expect(canUseAbility(s, 'overclock', 'focus')).toEqual({ ok: false, reason: 'unknown' }); // not in the library as it is
    expect(commandOf(s, 'focus', lib).map((a) => a.name)).toEqual(['Autocannon Burst', 'Overclock']);
    expect(canAttempt(sheet({ abilities: [] }), 'overclock', lib)).toMatchObject({ ok: true, cost: 3, difficulty: 'hard' });
    expect(canAttempt(sheet({ abilities: [], paths: { dark: 2 } }), 'emp', lib)).toEqual({ ok: false, reason: 'focus' });
    expect(canLearn(sheet({ abilities: [] }), [{ id: 'overclock', by: 'osk' }], 'overclock', 1, 1, lib)).toBeNull();
    // In the Extreme mode a school commands the world's own abilities of its paths, at the mode's price.
    const extreme = sheet({ paths: {}, abilities: [], advantages: ['Black School'], energy: 20 });
    expect(commandOf(extreme, 'extreme', lib).map((a) => a.id)).toContain('emp');
    expect(canUseAbility(extreme, 'emp', 'extreme', lib)).toMatchObject({ ok: true, cost: 6 });
  });

  it('lets a new character start with an ability of the world’s own of the first two tiers, and no higher', () => {
    const lib = libraryFor(cleanWorldLibrary(WORDS));
    const rules = { level: 'champion' as const, powers: 'focus' as const, pathCap: 3, ancestries: [{ id: 'plain', name: 'Human', text: '', advantages: [], disadvantages: [] }], library: lib };
    const draft = { ...blankDraft(rules), name: 'Ana', paths: { air: 2, dark: 3 }, abilities: ['overclock', 'emp'] };
    const problems = check(draft, rules).problems.map((p) => p.text);
    expect(problems).toContain('Pulse is not common knowledge: it has to be found in the story.');
    expect(problems.some((p) => p.includes('Overclock'))).toBe(false);
    expect(check({ ...draft, paths: { air: 1 }, abilities: ['overclock'] }, rules).problems.map((p) => p.text)).toContain('Overclock needs Air 2; you have Air 1.');
    expect(check({ ...draft, paths: { fire: 1 }, abilities: ['spark'] }, rules).problems.map((p) => p.text)).not.toContain('Spark needs Ordnance 1; you have Ordnance 0.');
    expect(repair(draft, rules).draft.abilities).toEqual(['overclock']);
    // Without the world's library, its own abilities are unknown.
    expect(check(draft, { ...rules, library: undefined }).problems.map((p) => p.text)).toContain('“overclock” is not an ability the game knows.');
  });
});

const INPUT: BuildInput = {
  source: { kind: 'description', text: 'A mining valley where the ore is running out.' }, premise: 'A clerk.', name: 'Robin',
  table: { style: 'adventure', powers: 'focus', companions: 0, romance: false, violence: 'moderate', leaveOut: '', language: 'en', narration: 'medium' },
};
const withPowers = (powers: BuildInput['table']['powers']): BuildInput => ({ ...INPUT, table: { ...INPUT.table, powers } });

describe('the builder', () => {
  it('asks a world of paths or schools for its words, with the library listed, and no other world', () => {
    const done = { skeleton: mockArchitect({ step: 'skeleton', input: INPUT, done: {} }) as StepOut['skeleton'], fronts: mockArchitect({ step: 'fronts', input: INPUT, done: {} }) as StepOut['fronts'] };
    const asked = (powers: BuildInput['table']['powers']) => { const r = stepRequest('rules', withPowers(powers), [], done, BALANCED); return { said: text(r), tokens: r.params.max_tokens }; };
    for (const mode of ['focus', 'extreme'] as const) {
      const { said } = asked(mode);
      expect(said).toContain('THIS WORLD\'S POWERS.');
      expect(said).toContain('[firedart] Firedart (fire 2; in a fight: damage): A dart of flame at someone within a stone’s throw.');
      expect(said).toContain('[hush] Hush (dark 4): No sound leaves the room you stand in until you allow it.');
    }
    expect(asked('extreme').said).toContain('Name the three schools the same way.');
    expect(asked('focus').said).not.toContain('Name the three schools');
    for (const mode of ['off', 'gift'] as const) expect(asked(mode).said).not.toContain('THIS WORLD\'S POWERS');
    // Room for the answer: the words of thirty-six abilities and the world's own.
    expect(stepTokens('rules', 'focus')).toBeGreaterThan(stepTokens('rules', 'off') + 1500);
    expect(asked('focus').tokens).toBeGreaterThan(asked('off').tokens);
  });

  it('keeps what the step gave, says what it had to leave out, and the world carries it', () => {
    const input = withPowers('focus');
    const raw = mockArchitect({ step: 'rules', input, done: {} }) as StepOut['rules'];
    const full = cleanStep('rules', raw, {}, input);
    expect(full.notes).toEqual([]);
    expect(full.data.ability_names).toHaveLength(36);
    expect(full.data.own_abilities.map((a) => a.id)).toEqual(['seam_sense', 'canarys_warning', 'roof_fall']);
    const thin = cleanStep('rules', { ...raw, path_names: raw.path_names.slice(0, 4), ability_names: raw.ability_names.slice(0, 30), own_abilities: [...raw.own_abilities, { id: 'x', name: '', path: 'fire', tier: 1, fight: 'none', text: '' }] }, {}, input);
    expect(thin.notes).toEqual(['6 abilities kept their usual names.', '2 paths kept their usual names.', 'Abilities of the world’s own that were incomplete, or more than six, were left out.']);
    // A world without paths or schools keeps none of it.
    const off = cleanStep('rules', raw, {}, withPowers('off'));
    expect(off.data).toMatchObject({ path_names: [], school_names: [], ability_names: [], own_abilities: [] });
    const extreme = cleanStep('rules', mockArchitect({ step: 'rules', input: withPowers('extreme'), done: {} }) as StepOut['rules'], {}, withPowers('extreme'));
    expect(extreme.data.school_names.map((s) => s.name)).toEqual(['The Lamp', 'The Deep', 'The Four Crafts']);
    expect(cleanStep('rules', mockArchitect({ step: 'rules', input: withPowers('extreme'), done: {} }) as StepOut['rules'], {}, input).data.school_names).toEqual([]);
  });

  it('builds the world with its library: teachers teach its own abilities, and the world passes the check', async () => {
    const focus = await demoTemplate();
    const lib = libraryFor(focus.world.library);
    expect(lib.paths.earth?.name).toBe('Lodecraft');
    expect(lib.byId.stoneskin?.name).toBe('Rock Hide');
    expect(teachesOf({ path: 'earth', mastery: 'dabbler' }, 'focus', focus.world.library)).toEqual(['sure_footing', 'stoneskin', 'seam_sense']);
    expect(teachesOf({ path: 'earth', mastery: 'dabbler' }, 'focus')).toEqual(['stoneskin', 'sure_footing']);
    expect(checkWorld(focus.world)).toEqual([]);
    // A teacher of something the world does not have is found by the check.
    const broken = structuredClone(focus.world);
    delete broken.library;
    expect(checkWorld(broken)).toContain('Osk Marrow teaches "seam_sense", which is not an ability the game knows');
    // A draft kept by an earlier build has no library, and its world has none.
    const draft = newDraft('w2', INPUT, 0);
    for (const step of ['skeleton', 'fronts', 'rules', 'glossary', 'start', 'people', 'seeds'] as const) {
      const out = mockArchitect({ step, input: INPUT, done: draft.steps }) as never;
      draft.steps[step] = cleanStep(step, out, draft.steps, INPUT).data as never;
    }
    const { path_names: _p, school_names: _s, ability_names: _a, own_abilities: _o, ...older } = draft.steps.rules!;
    draft.steps.rules = older as StepOut['rules'];
    expect(assemble(draft).library).toBeUndefined();
    expect(checkWorld(assemble(draft))).toEqual([]);
  });

  it('offers a new character the world’s names and its own abilities', async () => {
    const focus = await demoTemplate();
    const asked = text(characterRequest(focus.world, { premise: 'a miner', name: '' }, 'champion', BALANCED));
    expect(asked).toContain('What this world calls the paths: fire is Forgecraft, water is Fen-Lore, air is Draughtcraft, earth is Lodecraft, light is Lampcraft, dark is Deepcraft.');
    expect(asked).toContain('[stoneskin] Rock Hide, earth 1');
    expect(asked).toContain('[seam_sense] Seam-Sense, earth 1, of this world');
    expect(asked).not.toContain('roof_fall'); // tier 3: found in the story
    const extreme = await demoTemplate({ powers: 'extreme' });
    expect(text(characterRequest(extreme.world, { premise: 'a miner', name: '' }, 'champion', BALANCED))).toContain('What this world calls them: the White School is The Lamp, the Black School is The Deep, the Elemental School is The Four Crafts; write the advantage as the list below names it.');
    expect(creationRules(extreme.world).library?.schools.elemental?.name).toBe('The Four Crafts');
  });
});

describe('in play', () => {
  it('the narrator and the referee read the world’s names; a path keeps its id for the referee', async () => {
    const h = await builtHarness();
    const s = h.session;
    expect(protagonistCard(s.story)).toContain('Paths Lodecraft 1. Abilities Rock Hide.');
    h.referee.push({ ...REF, kind: 'ability', ability: 'stoneskin' });
    await s.submit('I harden my skin.');
    const asked = text(h.requests[0]!);
    expect(asked).toContain('ABILITIES [stoneskin] Rock Hide (1 energy)');
    expect(asked).toContain('NOT LEARNED [sure_footing] Ladder Feet (earth 1); [seam_sense] Seam-Sense (earth 1)');
    expect(asked).toContain('PATHS [earth] Lodecraft 1');
    expect(s.lastTurn!.engineNote).toContain('ability: Robin uses Rock Hide (Harden your skin like seam-rock against the next blows.) It works as described.');
  });

  it('an ability of the world’s own is tried, found and learned like any other', async () => {
    const h = await builtHarness();
    const s = h.session;
    rolls(s.story, 1);
    s.story.protagonist.xp = 3;
    h.referee.push({ ...REF, kind: 'ability', ability: 'seam_sense' });
    await s.submit('I feel along the rock for a hollow.');
    expect(s.lastTurn!.engineNote).toContain('attempt: Robin tries Seam-Sense, which they have never learned (Feel where ore, a hollow or a weak roof runs through the rock, a stone’s throw around you.)');
    expect(s.story.protagonist.found).toEqual([{ id: 'seam_sense' }]);
    expect(s.learn('seam_sense')).toMatchObject({ passed: true });
    expect(s.story.protagonist.sheet.abilities).toEqual(['stoneskin', 'seam_sense']);
    expect(s.story.rolls.at(-1)!.label).toBe('learn Seam-Sense');
  });

  it('a story and a world file keep the library clean on every read', async () => {
    const h = await builtHarness();
    const raw = structuredClone(h.session.story) as unknown as Record<string, unknown> & { world: Record<string, unknown> };
    raw.world.library = { ...(raw.world.library as object), signatures: [{ id: 'Bad Id!', name: 'Bad', path: 'nowhere', tier: 2, fight: 'none', text: 'x' }] };
    const read = upgrade(raw).story;
    expect(read.world.library?.signatures).toBeUndefined();
    expect(read.world.library?.paths?.earth?.name).toBe('Lodecraft');
    raw.world.library = 'nonsense';
    expect(upgrade(raw).story.world.library).toBeUndefined();
    const template = await demoTemplate();
    const back = worldFromFile(worldToFile(template, 0));
    expect(back.world.library).toEqual(template.world.library);
  });
});
