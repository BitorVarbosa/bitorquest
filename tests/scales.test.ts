// Decision 112: power scales (the source's Escalas de Poder in our own names) and wards. Across scales a blow does
// ten times or a tenth for each scale between, a higher scale always lands something, and a contest of force against
// another scale needs no roll. A ward stops or halves ordinary blows, unless the attacker practises its way through;
// powers get through; a seal suspends it. Decision 113 replaced the floor: a fight lost before it begins to a higher
// scale is fought all the same, by the rules, hopeless, with the hero warned and acting first.
import { describe, expect, it } from 'vitest';
import { builtHarness, demoTemplate, harness } from './helpers';
import { worldFromFile, worldToFile } from '../src/game/worldFile';
import { act, cleanGift, fixedDice, hasPowers, makeCombatant, makeRng, maxHp, resolveAttack, scaledDamage, startCombat, winChance, type Gift, type NewCombatant } from '../src/engine';
import type { LlmRequest } from '../src/game/llm/transport';
import { standingLine, standingWords } from '../src/game/standing';
import { fightsLine, personCard, powerLine, protagonistCard } from '../src/game/cards';
import { narratorContract } from '../src/game/llm/prompts';
import { fromFile, toFile, SAVE_VERSION, upgrade } from '../src/game/save';
import { cleanScales, heroScales, holdScales, scaleIn } from '../src/game/scales';
import { heroWard } from '../src/game/standing';
import { newStory } from '../src/game/story';
import type { Scale } from '../src/game/scales';
import type { Story, World } from '../src/game/types';
import { fightStats } from '../src/game/world';
import { glassRoadSeed } from '../src/packs/lanternCoast';

const REF = { check: null, targets: [] as string[], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 5, why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false };
const fighter = (over: Partial<NewCombatant> = {}): NewCombatant => ({ id: 'a', name: 'A', side: 'you', strength: 3, skill: 2, armor: 1, hp: 500, ...over });
/** One blow on fixed dice: the damage it does. */
const blow = (attacker: NewCombatant, target: NewCombatant, seed = 5) => resolveAttack(1, makeCombatant(attacker), makeCombatant(target), makeRng(seed));

describe('power scales in a fight', () => {
  it('a blow does ten times the damage a scale down, a tenth (rounded down) a scale up', () => {
    expect(scaledDamage(3, 1, 0)).toBe(30);
    expect(scaledDamage(3, 2, 0)).toBe(300);
    expect(scaledDamage(29, 0, 1)).toBe(2);
    expect(scaledDamage(9, 0, 1)).toBe(0);
    expect(scaledDamage(5, 1, 1)).toBe(5);
    // Found on the same dice: the plain blow, and the same blow across a scale either way.
    let seed = 1;
    while (blow(fighter(), fighter({ id: 'b', side: 'foe', armor: 0, skill: 0 }), seed).damage === 0) seed++;
    const plain = blow(fighter(), fighter({ id: 'b', side: 'foe', armor: 0, skill: 0 }), seed);
    expect(blow(fighter({ scale: 1 }), fighter({ id: 'b', side: 'foe', armor: 0, skill: 0 }), seed).damage).toBe(plain.damage * 10);
    expect(blow(fighter(), fighter({ id: 'b', side: 'foe', armor: 0, skill: 0, scale: 1 }), seed).damage).toBe(Math.floor(plain.damage / 10));
  });

  it('a higher scale always lands its Strength for each scale between, even through a defence', () => {
    const wall = fighter({ id: 'b', side: 'foe', armor: 5, skill: 5 });
    let seed = 1;
    while (blow(fighter(), wall, seed).damage !== 0) seed++;
    expect(blow(fighter({ scale: 2 }), wall, seed).damage).toBe(3 * 2);
  });
});

describe('wards in a fight', () => {
  const hard = (ward: NewCombatant['ward'], extra: Partial<NewCombatant> = {}) => fighter({ id: 'b', side: 'you', armor: 0, skill: 0, ward, ...extra });
  it('stop an ordinary blow, let through those who practise their way through, halve with none, and give way to a seal', () => {
    let seed = 1;
    while (blow(fighter({ side: 'foe' }), hard(undefined), seed).damage < 4) seed++;
    const plain = blow(fighter({ side: 'foe' }), hard(undefined), seed).damage;
    expect(blow(fighter({ side: 'foe' }), hard({ through: 'haki' }), seed)).toMatchObject({ damage: 0, warded: 'stopped' });
    expect(blow(fighter({ side: 'foe', trains: ['haki'] }), hard({ through: 'haki' }), seed).damage).toBe(plain);
    expect(blow(fighter({ side: 'foe' }), hard({ through: null }), seed)).toMatchObject({ damage: Math.floor(plain / 2), warded: 'halved' });
    const sealed = makeCombatant(hard({ through: 'haki' }));
    sealed.sealed = 1;
    expect(resolveAttack(1, makeCombatant(fighter({ side: 'foe' })), sealed, makeRng(seed)).damage).toBe(plain);
  });

  it('are held to what the simulation bears: halving lifts a hero\'s chances by 0.4 at most, and foes with the way through fight as usual', () => {
    const heroes: NewCombatant[] = [
      { id: 'you', name: 'Hero', side: 'you', isProtagonist: true, strength: 2, skill: 2, armor: 1, hp: 10 },
      { id: 'you', name: 'Hero', side: 'you', isProtagonist: true, strength: 1, skill: 3, armor: 1, hp: 15 },
      { id: 'you', name: 'Hero', side: 'you', isProtagonist: true, strength: 3, skill: 3, armor: 2, hp: 15 },
    ];
    for (const level of ['able', 'dangerous'] as const) {
      const f = fightStats(level);
      const foe: NewCombatant = { id: 'foe', name: 'Foe', side: 'foe', strength: f.strength, skill: f.skill, armor: f.armor, hp: f.hp };
      for (const hero of heroes) {
        const plain = winChance([hero, foe], makeRng(7), 2500);
        const halved = winChance([{ ...hero, ward: { through: null } }, foe], makeRng(7), 2500);
        expect(halved - plain).toBeGreaterThanOrEqual(0);
        expect(halved - plain).toBeLessThanOrEqual(0.4);
        expect(winChance([{ ...hero, ward: { through: 'haki' } }, { ...foe, trains: ['haki'] }], makeRng(7), 2500)).toBeCloseTo(plain, 5);
      }
    }
  });
});

/** A story in a world of gifts, its hero with a ward. */
function warded(rank = 2, through: string | undefined = 'haki'): Story {
  const story = newStory(glassRoadSeed(), 0);
  story.world.rules.powers = 'gift';
  story.world.disciplines = [{ id: 'haki', name: 'Haki', text: 'Will made armour.', limit: '', kinds: ['damage'], move: { name: 'Strike', text: '', fight: 'damage' }, taught: true }] as Story['world']['disciplines'];
  story.protagonist.sheet.gift = { name: 'Smoke Body', text: 'Their body turns to smoke.', limit: 'Sea water binds it.', rank, kinds: ['ward', 'guard'], moves: [], ...(through ? { through } : {}) };
  return story;
}

describe('a ward on the hero', () => {
  it('works from rank 2, with its way through when that is a discipline of the world', () => {
    expect(heroWard(warded())).toEqual({ through: 'haki' });
    expect(heroWard(warded(1))).toBeNull();
    expect(heroWard(warded(2, 'nonsense'))).toEqual({ through: null });
    const plain = warded();
    plain.world.rules.powers = 'focus';
    expect(heroWard(plain)).toBeNull();
  });

  it('is told to the narrator as a rule, on its POWER line and in the contract, only when there is one', () => {
    const story = warded();
    expect(powerLine(story)).toContain('Ward: ordinary blows and weapons do nothing to you; Haki gets through.');
    expect(narratorContract(story)).toContain('A ward is a rule: what it wards off does nothing to');
    expect(powerLine(warded(2, ''))).toContain('Ward: ordinary blows and weapons do you half harm.');
    expect(narratorContract(warded(1))).not.toContain('A ward is a rule');
  });

  it('is kept by the save, in a version older copies refuse, and a way through needs the ward', () => {
    expect(SAVE_VERSION).toBe(4);
    const story = warded();
    const back = fromFile(toFile(story, [], 0)).story;
    expect(back.protagonist.sheet.gift).toMatchObject({ kinds: ['ward', 'guard'], through: 'haki' });
    expect(cleanGift({ name: 'X', text: 'x', rank: 2, kinds: ['damage'], through: 'haki', moves: [] })!.through).toBeUndefined();
    const old = structuredClone(story) as unknown as { version: number };
    old.version = 3;
    expect(upgrade(old as unknown as Story).story.version).toBe(4);
  });
});

describe('scales in a story', () => {
  it('are kept for a world only when someone is above the ordinary, with a hero\'s highest never above the world\'s', () => {
    expect(cleanScales(null)).toBeUndefined();
    expect(cleanScales({ highest: 'ordinary', hero: 'ordinary' })).toBeUndefined();
    expect(cleanScales({ highest: 'titan', hero: 'godlike' })).toEqual({ highest: 'titan', hero: 'titan' });
    expect(cleanScales({ highest: 'godlike', hero: 'small' })).toEqual({ highest: 'godlike', hero: 'godlike' });
    const world = { rules: { scales: { highest: 'titan' as const, hero: 'superhuman' as const } } } as Story['world'];
    expect(scaleIn(world, 'godlike')).toBeUndefined();
    expect(scaleIn(world, 'titan')).toBe('titan');
    expect(scaleIn(world, 'ordinary')).toBeUndefined();
    expect(heroScales(world)).toEqual(['ordinary', 'superhuman']);
  });

  it('are said where they differ from the hero\'s, and on the YOU line when the hero is above the ordinary', () => {
    const story = newStory(glassRoadSeed(), 0);
    expect(narratorContract(story)).not.toContain('Power scales:');
    story.world.rules.scales = { highest: 'godlike', hero: 'superhuman' };
    const roth = story.world.people.roth!;
    roth.scale = 'godlike';
    expect(fightsLine(roth, story.protagonist.scale)).toMatch(/^Fights: \w+, Godlike\.$/);
    expect(personCard(story, roth)).toContain(', Godlike.');
    expect(narratorContract(story)).toContain('Power scales: a scale beside "Fights:"');
    story.protagonist.scale = 'godlike';
    expect(fightsLine(roth, story.protagonist.scale)).not.toContain('Godlike');
    expect(protagonistCard(story)).toContain('Scale: Godlike.');
  });

  /** A story whose Godlike Roth, a dangerous fighter, is here; the hero ordinary. */
  const godHere = () => {
    const h = harness();
    const s = h.session;
    s.story.world.rules.scales = { highest: 'godlike', hero: 'ordinary' };
    const roth = s.story.world.people.roth!;
    roth.scale = 'godlike';
    roth.fight = fightStats('dangerous');
    roth.placeId = s.scene.placeId;
    if (!s.scene.cast.includes('roth')) s.scene.cast.push('roth');
    return h;
  };

  it('fight one the hero cannot win against a higher scale by the rules: hopeless, the hero warned and acting first (decision 113)', async () => {
    const h = godHere();
    const s = h.session;
    // Quicker than the hero: on these dice he would act first, were the fight not hopeless.
    s.story.world.people.roth!.fight!.skill = 6;
    s.story.rng = fixedDice(1);
    h.referee.push({ ...REF, kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    expect(s.notice).toBeNull();
    expect(s.scene.combat).toMatchObject({ hopeless: true });
    // The hero's blow came first, whatever the order of action rolled.
    const blows = s.lastTurn!.beats.filter((b) => b.type === 'attack') as { byYou: boolean }[];
    expect(blows[0]?.byYou).toBe(true);
    expect(s.scene.combat!.order[0]).toBe('you');
    expect(notesOf(h)).toContainEqual(expect.stringMatching(/^Far beyond you in power: (Captain )?Roth\. You cannot win this by force, so you act first: fight, get away or yield\.$/));
    expect(s.lastTurn!.engineNote).toMatch(/Far beyond .* in power: (Captain )?Roth\. .* cannot win this by force, so .* acts first/);
    expect(s.lastTurn!.engineNote).not.toContain('fight: none');
  });

  it('decide a contest of force that is not a blow without a roll', async () => {
    const h = godHere();
    const s = h.session;
    const rolls = s.story.rolls.length;
    h.referee.push({ ...REF, kind: 'act', check: { attribute: 'strength', skill: null, difficulty: 'medium', label: 'hold the door against Roth', opposed_by: 'roth' } });
    await s.submit('I hold the door shut against Roth.');
    expect(s.scene.combat ?? null).toBeNull();
    const check = s.lastTurn!.beats.find((b) => b.type === 'check') as { result: { die: number | null; outcome: string } } | undefined;
    expect(check?.result).toMatchObject({ die: null, passed: false, outcome: 'forward', scaled: -3 });
    expect(s.lastTurn!.engineNote).toMatch(/No roll: (Captain )?Roth is of a higher power scale./);
    expect(s.story.rolls.length).toBe(rolls + 1);
  });

  it('never decide a blow as a contest of force: a kick the referee filed as a test is a fight all the same (decision 113)', async () => {
    const h = godHere();
    const s = h.session;
    const rolls = s.story.rolls.length;
    h.referee.push({ ...REF, fight: { with: ['roth'], strikes: true, unseen: false, bout: false, aim: null }, kind: 'act', targets: ['roth'],
      check: { attribute: 'strength', skill: 'Athletics', difficulty: 'medium', label: "kick Roth's legs", opposed_by: 'roth', hazard: null } });
    await s.submit('Kick his legs.');
    expect(s.scene.combat).toBeTruthy();
    expect(s.lastTurn!.beats.some((b) => b.type === 'check')).toBe(false);
    expect(s.lastTurn!.engineNote).not.toContain('No roll');
    expect(s.story.rolls.length).toBeGreaterThan(rolls);
    expect((s.lastTurn!.beats.find((b) => b.type === 'attack') as { byYou: boolean } | undefined)?.byYou).toBe(true);
  });
});

describe('scales under every table style', () => {
  /** A story under a table style whose Roth, here in the scene, is of a scale and a fight level; the hero of another. */
  const setUp = (style: Story['settings']['style'], rothScale: Scale | undefined, level: 'able' | 'dangerous', heroScale?: Scale) => {
    const h = harness();
    const story = h.session.story;
    story.settings.style = style;
    story.world.rules.scales = { highest: 'titan', hero: 'superhuman' };
    const roth = story.world.people.roth!;
    if (rothScale) roth.scale = rothScale; else delete roth.scale;
    roth.fight = fightStats(level);
    roth.placeId = h.session.scene.placeId;
    if (!h.session.scene.cast.includes('roth')) h.session.scene.cast.push('roth');
    if (heroScale) story.protagonist.scale = heroScale;
    h.referee.push({ ...REF, kind: 'fight', targets: ['roth'] });
    return h;
  };

  for (const style of ['story', 'adventure', 'brutal'] as const) {
    it(`under ${style}: thinning cannot bridge a scale, so a fight against a scale above is hopeless (fought, the hero first), and one against a scale below is all but won`, async () => {
      const up = setUp(style, 'superhuman', 'able');
      await up.session.submit('I attack Roth.');
      expect(up.session.scene.combat).toMatchObject({ hopeless: true });
      expect(up.session.scene.odds).toBeLessThan(0.05);
      expect(up.session.scene.combat!.order[0]).toBe('you');

      const down = setUp(style, undefined, 'dangerous', 'superhuman');
      await down.session.submit('I attack Roth.');
      expect(down.session.scene.combat).toBeTruthy();
      expect(down.session.scene.odds).toBeGreaterThanOrEqual(0.95);
    });
  }

  it('count the side, not the hero alone: a companion of the higher scale makes the fight one to fight', async () => {
    const h = setUp('adventure', 'superhuman', 'able');
    const ally = Object.values(h.session.story.world.people).find((p) => p.inParty && p.fight?.fights);
    expect(ally).toBeTruthy();
    ally!.scale = 'superhuman';
    ally!.fight = fightStats('dangerous');
    await h.session.submit('I attack Roth.');
    expect(h.session.scene.combat).toBeTruthy();
    expect(h.session.scene.odds).toBeGreaterThanOrEqual(0.05);
  });

  it('leave a fight between equals as it was: one scale for everyone is the same fight', () => {
    const hero: NewCombatant = { id: 'you', name: 'Hero', side: 'you', isProtagonist: true, strength: 2, skill: 2, armor: 1, hp: 10 };
    const f = fightStats('able');
    const foe: NewCombatant = { id: 'foe', name: 'Foe', side: 'foe', strength: f.strength, skill: f.skill, armor: f.armor, hp: f.hp };
    const plain = winChance([hero, foe], makeRng(3), 1500);
    expect(winChance([{ ...hero, scale: 2 }, { ...foe, scale: 2 }], makeRng(3), 1500)).toBe(plain);
  });
});

const notesOf = (h: ReturnType<typeof harness>): string[] => h.session.lastTurn!.beats.flatMap((b) => (b.type === 'notes' ? b.notes.map((n) => ('text' in n ? n.text : '')) : []));
const asText = (req: LlmRequest): string => req.params.messages.map((m) => (typeof m.content === 'string' ? m.content : m.content.map((b) => (b.type === 'text' ? b.text : '')).join(''))).join('\n');

describe('after the review of decisions 110 to 112', () => {
  /** A built world of gifts, its hero with a damaging move, and hostile Titan guards with them in the square. */
  const rubber = (): Gift => ({
    name: 'Rubber Body', text: 'A body of rubber.', limit: 'Cannot swim.', rank: 2, kinds: ['damage', 'guard'],
    moves: [{ id: 'g1', name: 'Long Punch', tier: 1, text: 'A fist thrown from across the room.', fight: 'damage' }],
  });
  async function facingTitans() {
    const h = await builtHarness({ table: { powers: 'gift' } });
    const s = h.session;
    s.story.protagonist.sheet.gift = rubber();
    s.story.world.rules.scales = { highest: 'titan', hero: 'ordinary' };
    const guards = s.story.world.people.company_guards!;
    Object.assign(guards, { placeId: 'market_square', attitude: 'Hostile', scale: 'titan' });
    await s.travel('market_square');
    expect(s.scene.cast).toContain('company_guards');
    return h;
  }

  // Decision 113: such a power opens the fight, hopeless, and is the hero's first action in it, with what it costs.
  it('a damaging power turned on someone far beyond opens the fight, and is its first blow, paid for in it', async () => {
    const h = await facingTitans();
    const s = h.session;
    const energy = s.story.protagonist.sheet.energy;
    h.referee.push({ ...REF, kind: 'ability', ability: 'g1', targets: ['company_guards'] });
    await s.submit('I Long Punch the guards.');
    expect(s.notice).toBeNull();
    expect(s.scene.combat).toMatchObject({ hopeless: true });
    expect(s.story.protagonist.sheet.energy).toBeLessThan(energy);
    expect(s.lastTurn!.engineNote).toMatch(/Robin uses Long Punch, a move of their own power/);
    expect(s.lastTurn!.engineNote).not.toMatch(/\nmove: |\nability: |fight: none/);
  });

  it('so is a new use of a power: it opens the fight, and is tried there', async () => {
    const h = await facingTitans();
    const s = h.session;
    const rolls = s.story.rolls.length;
    h.referee.push({ ...REF, kind: 'ability', ability: 'own', improvise: { path: null, tier: 1, effect: 'damage' }, targets: ['company_guards'] });
    await s.submit('I stretch my arm and slam the guards into the wall.');
    expect(s.scene.combat).toMatchObject({ hopeless: true });
    expect(s.story.rolls.length).toBeGreaterThan(rolls);
    expect(s.lastTurn!.engineNote).toContain('tries ');
    expect(s.lastTurn!.engineNote).not.toContain('improvised:');
  });

  it('STANDING measures a hero above the ordinary against fighters of their own scale, as the cards read', () => {
    const story = newStory(glassRoadSeed(), 0);
    story.world.rules.scales = { highest: 'superhuman', hero: 'superhuman' };
    const plain = standingLine(story);
    story.protagonist.scale = 'superhuman';
    const raised = standingLine(story);
    // The same fights on other dice: each word is the same, or the next one along at most.
    const WORDS = [0.99, 0.8, 0.5, 0.2, 0].map(standingWords);
    const words = (line: string) => [...line.matchAll(/(?:weak|able|dangerous), ([^;.]+)/g)].map((m) => WORDS.indexOf(m[1]!));
    words(raised).forEach((w, i) => expect(Math.abs(w - words(plain)[i]!)).toBeLessThanOrEqual(1));
    expect(raised).not.toContain('dangerous, no match for you');
  });

  it('a seal can stop a hero whose only power is a ward', () => {
    const hero: NewCombatant = { id: 'you', name: 'Hero', side: 'you', isProtagonist: true, strength: 2, skill: 2, armor: 1, hp: 30, abilities: [], ward: { through: 'haki' } };
    expect(hasPowers(makeCombatant(hero))).toBe(true);
    const foe: NewCombatant = { id: 'foe', name: 'Foe', side: 'foe', strength: 2, skill: 2, armor: 1, hp: 30, power: { name: 'Sea stone', effect: { type: 'seal', turns: 1 } } };
    let sealed = false;
    for (let seed = 1; seed < 10 && !sealed; seed++) {
      const { combat, events } = startCombat([hero, foe], makeRng(seed));
      const all = [...events];
      for (let i = 0; i < 4 && !combat.over && combat.awaiting === 'action'; i++) all.push(...act(combat, { type: 'defend' }, makeRng(seed + i)));
      sealed = all.some((e) => e.type === 'power' && e.target === 'you');
    }
    expect(sealed).toBe(true);
  });

  it('a critical defence avoids the higher scale\'s minimum, as in the source', () => {
    let seen = 0;
    for (let seed = 1; seed < 400; seed++) {
      const ev = resolveAttack(1, makeCombatant({ id: 'a', name: 'A', side: 'foe', strength: 3, skill: 0, armor: 0, hp: 10, scale: 1 }), makeCombatant({ id: 'b', name: 'B', side: 'you', strength: 0, skill: 5, armor: 5, hp: 100 }), makeRng(seed));
      if (ev.attackTotal > ev.defenceTotal) continue;
      expect(ev.damage).toBe(ev.critDefence ? 0 : 3);
      if (ev.critDefence) seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a contest of force lost to a higher scale is softened by the table style, and a hazard on it is asked about first', async () => {
    for (const [style, outcome] of [['story', 'cost'], ['brutal', 'fail']] as const) {
      const h = harness();
      const s = h.session;
      s.story.settings.style = style;
      s.story.world.rules.scales = { highest: 'godlike', hero: 'ordinary' };
      const roth = s.story.world.people.roth!;
      Object.assign(roth, { scale: 'godlike', placeId: s.scene.placeId });
      if (!s.scene.cast.includes('roth')) s.scene.cast.push('roth');
      h.referee.push({ ...REF, kind: 'act', check: { attribute: 'strength', skill: null, difficulty: 'medium', label: 'wrestle Roth', opposed_by: 'roth' } });
      await s.submit('I wrestle Roth to the ground.');
      const check = s.lastTurn!.beats.find((b) => b.type === 'check') as { result: { outcome: string; scaled?: number } } | undefined;
      expect(check?.result).toMatchObject({ outcome, scaled: -3 });
      // Held against a hazard, a loss that is certain is asked about before it is tried.
      h.referee.push({ ...REF, kind: 'act', check: { attribute: 'strength', skill: null, difficulty: 'medium', label: 'hold the gate shut against Roth', opposed_by: 'roth', hazard: 'serious' } });
      await s.submit('I hold the gate shut against Roth.');
      expect(s.asking?.question).toBe('That is beyond you as you are: no roll could save it, and it can hurt you. Try it anyway?');
    }
  });

  it('the referee is told who is of another scale, so that a contest of force is rated as one; only in a world with scales', async () => {
    const h = harness();
    const s = h.session;
    const roth = s.story.world.people.roth!;
    Object.assign(roth, { scale: 'titan', placeId: s.scene.placeId });
    if (!s.scene.cast.includes('roth')) s.scene.cast.push('roth');
    h.referee.push({ ...REF, kind: 'talk' });
    await s.submit('I look Roth over.');
    expect(asText(h.requests.filter((r) => r.role === 'referee').at(-1)!)).not.toContain('POWER SCALES');
    s.story.world.rules.scales = { highest: 'titan', hero: 'ordinary' };
    h.referee.push({ ...REF, kind: 'talk' });
    await s.submit('I look Roth over again.');
    const text = asText(h.requests.filter((r) => r.role === 'referee').at(-1)!);
    expect(text).toMatch(/\[roth\] [^;]*Titan scale/);
    expect(text).toContain('POWER SCALES');
    expect(text).toContain('is a check on strength or resistance, with opposed_by');
  });

  it('judge the floor with the hero at full health: being hurt never lets them off a fight a healthy one would face', async () => {
    const h = harness();
    const s = h.session;
    const story = s.story;
    story.world.rules.scales = { highest: 'superhuman', hero: 'ordinary' };
    for (const p of Object.values(story.world.people)) p.inParty = false;
    story.protagonist.sheet = { ...story.protagonist.sheet, strength: 4, skill: 4, armor: 3, resistance: 5, hp: 1 };
    const roth = story.world.people.roth!;
    Object.assign(roth, { scale: 'superhuman', fight: fightStats('weak'), placeId: s.scene.placeId });
    if (!s.scene.cast.includes('roth')) s.scene.cast.push('roth');
    h.referee.push({ ...REF, kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    expect(s.notice ?? '').not.toMatch(/^Far beyond you/);
    expect(s.lastTurn!.engineNote).not.toContain('fight: none');
  });

  it('tell the narrator that a ward with no way through only halves, as its POWER line does', () => {
    expect(narratorContract(warded(2, ''))).toContain('A ward is a rule: what it wards off does');
    expect(narratorContract(warded(2, ''))).toContain('only half harm');
    expect(narratorContract(warded(2, ''))).not.toContain('unless its way through applies');
  });
});

describe('scales held to the world', () => {
  it('are cleaned, capped at the world\'s highest, and none at all without scales', () => {
    const world = { rules: { scales: { highest: 'superhuman', hero: 'superhuman' } }, people: { a: { scale: 'titan' }, b: { scale: 'ordinary' }, c: { scale: 'cosmic' }, d: { scale: 'small' } } } as unknown as World;
    const hero = { scale: 'godlike' as Scale };
    holdScales(world, hero);
    expect([world.people.a!.scale, world.people.b!.scale, world.people.c!.scale, world.people.d!.scale]).toEqual(['superhuman', undefined, undefined, 'small']);
    expect(hero.scale).toBe('superhuman');
    const junk = { rules: { scales: { highest: 'cosmic', hero: 'cosmic' } }, people: { a: { scale: 'titan' } } } as unknown as World;
    holdScales(junk);
    expect(junk.rules.scales).toBeUndefined();
    expect(junk.people.a!.scale).toBeUndefined();
  });

  it('reach a story begun after the library lowered or switched them off, while the library keeps its people\'s', async () => {
    const template = await demoTemplate();
    template.world.rules.scales = { highest: 'titan', hero: 'superhuman' };
    const someone = Object.values(template.world.people).find((p) => p.count === 1)!;
    someone.scale = 'titan';
    expect((await builtHarness({ template })).session.story.world.people[someone.id]!.scale).toBe('titan');
    const lowered = structuredClone(template);
    lowered.world.rules.scales = { highest: 'superhuman', hero: 'superhuman' };
    expect((await builtHarness({ template: lowered })).session.story.world.people[someone.id]!.scale).toBe('superhuman');
    const off = structuredClone(template);
    delete off.world.rules.scales;
    expect((await builtHarness({ template: off })).session.story.world.people[someone.id]!.scale).toBeUndefined();
    expect(off.world.people[someone.id]!.scale).toBe('titan');
  });

  it('are cleaned from a world file and from a story file', async () => {
    const template = await demoTemplate();
    const f = JSON.parse(worldToFile(template, 0));
    f.world.world.rules.scales = { highest: 'cosmic', hero: 'cosmic' };
    const someone = Object.keys(f.world.world.people)[0]!;
    f.world.world.people[someone].scale = 'cosmic';
    const back = worldFromFile(JSON.stringify(f));
    expect(back.world.rules.scales).toBeUndefined();
    expect(back.world.people[someone]!.scale).toBeUndefined();

    const story = newStory(glassRoadSeed(), 0);
    story.world.rules.scales = { highest: 'superhuman', hero: 'superhuman' };
    story.world.people.roth!.scale = 'godlike';
    (story.protagonist as { scale?: unknown }).scale = 'cosmic';
    const read = fromFile(toFile(story, [], 0)).story;
    expect(read.world.people.roth!.scale).toBe('superhuman');
    expect(read.protagonist.scale).toBeUndefined();
  });
});

// Decision 113 replaced the owner's choice of 2026-11-30 (one blow lands and the hero gets away): such an attack is a
// fight like any other, hopeless, with the hero warned and acting first, free to fight, get away or yield.
describe('an attack the narrator begins from far beyond', () => {
  const reply = (story: string, ...flags: string[]) => `${story}\n===\n${flags.join('\n')}`;
  /** Godlike Roth here, the hero ordinary and hardy (no blow takes their last hit point by chance), under a table style. */
  const facingGod = (style: Story['settings']['style'], hp?: number) => {
    const h = harness();
    const story = h.session.story;
    story.settings.style = style;
    story.world.rules.scales = { highest: 'godlike', hero: 'ordinary' };
    for (const p of Object.values(story.world.people)) p.inParty = false;
    story.protagonist.sheet = { ...story.protagonist.sheet, resistance: 5, armor: 5 };
    story.protagonist.sheet.hp = hp ?? maxHp(story.protagonist.sheet);
    const roth = story.world.people.roth!;
    // Quicker than the hero: on these dice he would act first, were the fight not hopeless.
    Object.assign(roth, { scale: 'godlike', fight: { ...fightStats('dangerous'), skill: 6 }, placeId: h.session.scene.placeId, attitude: 'Hostile' });
    story.rng = fixedDice(1);
    if (!h.session.scene.cast.includes('roth')) h.session.scene.cast.push('roth');
    h.referee.push({ ...REF, kind: 'talk' });
    h.narrator.push(reply('Roth raises a hand, and the air itself bends toward you.', 'time: 1', 'fight: roth'));
    return h;
  };
  const lost = async (h: ReturnType<typeof harness>) => {
    const before = h.session.story.protagonist.sheet.hp;
    await h.session.submit('I stand my ground.');
    return before - h.session.story.protagonist.sheet.hp;
  };

  for (const style of ['story', 'adventure', 'brutal'] as const) {
    it(`under ${style}: is fought, hopeless, with the hero warned and acting first; no blow lands before they choose`, async () => {
      const h = facingGod(style);
      expect(await lost(h)).toBe(0);
      const c = h.session.combat!;
      expect(c).toMatchObject({ hopeless: true, awaiting: 'action' });
      expect(c.order[0]).toBe('you');
      expect(h.session.story.tellNext ?? []).toEqual([]);
      expect(notesOf(h)).toContainEqual(expect.stringMatching(/^Far beyond you in power: (Captain )?Roth\. You cannot win this by force, so you act first: fight, get away or yield\.$/));
    });
  }

  it('and the hero may yield at once: the fight ends lost, alive, with no death test, even under Brutal', async () => {
    const h = facingGod('brutal');
    await lost(h);
    const hp = h.session.story.protagonist.sheet.hp;
    await h.session.combatAct({ type: 'yield' });
    const s = h.session;
    expect(s.scene.combat!.over).toBe('yielded');
    expect(s.story.over).toBeUndefined();
    expect(s.story.protagonist.sheet.hp).toBe(hp);
    expect(s.lastTurn!.engineNote).toMatch(/yields: the fight is over and lost\. Those who won take what they came for/);
    expect(s.lastTurn!.engineNote).not.toContain('Death test');
    expect(notesOf(h)).toContainEqual('You yield');
  });
});
