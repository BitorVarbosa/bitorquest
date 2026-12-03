// Decision 113: blows are always a fight, fought by its rules. The referee is asked on every turn whether blows are
// struck or about to be, by the character or at them, in earnest, in sport or by surprise; a strike filed as a test
// is a fight all the same, and so is an attack the narrator began without a fight line. A strike from hiding lands its
// first blow before anyone rolls for the order of action, as a blow like any other. The player says what their side
// fights for: those brought down are spared (knocked out or given up, alive, and out of the fight for the scene) or
// killed. A bout is fought by agreement until one side yields: nobody dies in it, and losing it is only losing. The
// player may always yield: the fight ends lost, never with a death test.
import { describe, expect, it } from 'vitest';
import { harness } from './helpers';
import { fixedDice, resolveDown, startCombat, act, type NewCombatant } from '../src/engine';
import { parseFlags } from '../src/game/llm/parse';
import { formatReminder, narratorContract, refereeSystem } from '../src/game/llm/prompts';
import { RefereeOut } from '../src/game/llm/schemas';
import type { LlmRequest } from '../src/game/llm/transport';
import type { Story } from '../src/game/types';
import { fightStats } from '../src/game/world';

type Fight = NonNullable<RefereeOut['fight']>;
const REF = { fight: null, check: null, targets: [] as string[], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 1, why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false };
const FIGHT = (over: Partial<Fight> = {}): Fight => ({ with: ['roth'], strikes: true, unseen: false, bout: false, aim: null, ...over });

/**
 * Captain Roth here, able to fight, and nobody travelling with the hero. `weak`: one blow brings him down. `long`: he
 * hardly lands a blow and takes many, so that a fight lasts. `strong`: he wins.
 */
function rothHere(opts: { style?: Story['settings']['style']; weak?: boolean; long?: boolean; strong?: boolean } = {}) {
  const h = harness();
  const s = h.session;
  const story = s.story;
  story.settings.style = opts.style ?? 'adventure';
  for (const p of Object.values(story.world.people)) p.inParty = false;
  const roth = story.world.people.roth!;
  Object.assign(roth, { placeId: s.scene.placeId, fight: fightStats('able') });
  if (opts.weak) Object.assign(roth.fight!, { hp: 1, armor: 0, skill: 0 });
  if (opts.long) Object.assign(roth.fight!, { hp: 60, strength: 0, skill: 0 });
  if (opts.strong) Object.assign(roth.fight!, { hp: 60, strength: 5, skill: 5 });
  if (!s.scene.cast.includes('roth')) s.scene.cast.push('roth');
  return h;
}
const note = (h: ReturnType<typeof harness>) => h.session.lastTurn!.engineNote;
const notesOf = (h: ReturnType<typeof harness>): string[] => h.session.lastTurn!.beats.flatMap((b) => (b.type === 'notes' ? b.notes.map((n) => ('text' in n ? n.text : '')) : []));
const asText = (req: LlmRequest): string => req.params.messages.map((m) => (typeof m.content === 'string' ? m.content : m.content.map((b) => (b.type === 'text' ? b.text : '')).join(''))).join('\n');

describe('always a fight', () => {
  it('asks the referee about blows first, on every turn', () => {
    expect(Object.keys(RefereeOut.shape)[0]).toBe('fight');
    const rules = refereeSystem('focus');
    expect(rules).toContain('Fights: a blow is never a test, the engine rolls it.');
    expect(rules).not.toMatch(/close combat|ranged attacks/);
  });

  it('a kick the referee filed as a test is a fight all the same: no test is rolled, the blow is', async () => {
    const h = rothHere({ weak: true });
    h.session.story.rng = fixedDice(4);
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'act', targets: ['roth'],
      check: { attribute: 'strength', skill: 'Athletics', difficulty: 'medium', label: "kick Roth's legs", opposed_by: 'roth', hazard: null } });
    await h.session.submit("Kick Roth's legs.");
    const beats = h.session.lastTurn!.beats;
    expect(beats.some((b) => b.type === 'check')).toBe(false);
    expect(beats.some((b) => b.type === 'attack' && b.byYou)).toBe(true);
    expect(note(h)).toMatch(/fight, round 1: .*Order of action: /);

    // Its answer to who is in the fight left empty, the one the blow is aimed at is in it all the same.
    const bare = rothHere({ weak: true });
    bare.session.story.rng = fixedDice(4);
    bare.referee.push({ ...REF, fight: FIGHT({ with: [] }), kind: 'act', targets: ['roth'],
      check: { attribute: 'strength', skill: 'Athletics', difficulty: 'medium', label: "kick Roth's legs", opposed_by: 'roth', hazard: null } });
    await bare.session.submit("Kick Roth's legs.");
    expect(bare.session.lastTurn!.beats.some((b) => b.type === 'attack' && b.byYou)).toBe(true);
    expect(bare.session.lastTurn!.beats.some((b) => b.type === 'check')).toBe(false);
  });

  it('someone attacking the character starts the fight whatever the player does: words are a guard, heading off is getting away', async () => {
    const talk = rothHere({ long: true });
    talk.referee.push({ ...REF, fight: FIGHT({ strikes: false }), kind: 'talk', targets: ['roth'] });
    await talk.session.submit('Why are you doing this, Roth?');
    expect(talk.session.combat).toBeTruthy();
    expect(note(talk)).toContain('Aren holds back and guards.');

    const run = rothHere({ long: true });
    run.session.story.rng = fixedDice(1);
    run.referee.push({ ...REF, fight: FIGHT({ strikes: false }), kind: 'move', move_to: 'canal_bridge' });
    await run.session.submit('I run for the canal bridge.');
    expect(run.session.scene.combat!.over).toBe('fled');
    expect(notesOf(run)).toContain('Aren got away');
  });

  it('someone merely spoken to while the character is attacked is not drawn into the fight', async () => {
    const h = rothHere({ long: true });
    const mira = h.session.story.world.people.mira!;
    Object.assign(mira, { placeId: h.session.scene.placeId, fight: fightStats('able'), attitude: 'Friendly' });
    if (!h.session.scene.cast.includes('mira')) h.session.scene.cast.push('mira');
    h.referee.push({ ...REF, fight: FIGHT({ strikes: false }), kind: 'talk', targets: ['mira'] });
    await h.session.submit('Mira, run for the Watch!');
    expect(Object.keys(h.session.combat!.fighters).sort()).toEqual(['roth', 'you']);
    // Nor is what is said to her read as the hero running: words said are not what the hero does.
    expect(note(h)).toContain('Aren holds back and guards.');
  });

  it('tells the referee who the fight is with while it is on, in a world without powers too', async () => {
    const h = rothHere({ long: true });
    h.session.story.world.rules.powers = 'off';
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
    await h.session.submit('I attack Roth.');
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
    await h.session.submit('I keep at him.');
    const asked = h.requests.filter((r) => r.role === 'referee').at(-1)!;
    expect(asText(asked)).toContain('A FIGHT IS ON with [roth].');
    expect(asText(asked)).not.toContain('Rate the tier');
  });

  it('a power that acts on someone who can fight opens the fight, a stagger as much as a blow; one that cannot be paid for opens nothing', async () => {
    const h = rothHere({ long: true });
    h.referee.push({ ...REF, kind: 'ability', ability: 'gale_push', targets: ['roth'] });
    await h.session.submit('I shove Roth back with a gust.');
    expect(h.session.combat).toBeTruthy();
    expect(note(h)).toContain('Aren uses Gale Push');

    const broke = rothHere({ long: true });
    broke.session.story.protagonist.sheet.energy = 0;
    broke.referee.push({ ...REF, kind: 'ability', ability: 'gale_push', targets: ['roth'] });
    await broke.session.submit('I shove Roth back with a gust.');
    expect(broke.session.scene.combat ?? null).toBeNull();
    expect(broke.session.notice).toMatch(/energy/);

    // A guard on oneself, with nobody attacking, is no fight.
    const calm = rothHere({ long: true });
    calm.referee.push({ ...REF, kind: 'ability', ability: 'featherstep', targets: [] });
    await calm.session.submit('I step lightly.');
    expect(calm.session.scene.combat ?? null).toBeNull();
  });
});

describe('a strike from hiding', () => {
  const sneak = (dice: number) => {
    const h = rothHere({ long: true });
    h.session.story.rng = fixedDice(dice);
    h.referee.push({ ...REF, fight: FIGHT({ unseen: true }), kind: 'fight', targets: ['roth'],
      check: { attribute: 'skill', skill: 'Crime', difficulty: 'medium', label: 'get close unseen', opposed_by: 'roth', hazard: null } });
    return h;
  };

  it('lands its first blow before anyone rolls for the order, when getting close unseen goes the hero\'s way', async () => {
    const h = sneak(1);
    await h.session.submit('I slip behind Roth and strike.');
    const beats = h.session.lastTurn!.beats;
    const checkAt = beats.findIndex((b) => b.type === 'check');
    const blowAt = beats.findIndex((b) => b.type === 'attack');
    expect(checkAt).toBeGreaterThanOrEqual(0);
    expect(blowAt).toBeGreaterThan(checkAt);
    expect((beats[blowAt] as { event: { surprise?: true } }).event.surprise).toBe(true);
    expect(note(h)).toMatch(/Unseen, before anyone can move, Aren strikes first: Aren attacks (Captain )?Roth/);
    expect(note(h).indexOf('Unseen')).toBeLessThan(note(h).indexOf('Order of action'));
    expect(notesOf(h)).toContain('Unseen: your first blow comes before anyone moves');
    // Then it is the hero's turn: the blow from hiding was this turn's action.
    expect(h.session.combat?.awaiting).toBe('action');
  });

  it('seen coming, the fight begins as any other', async () => {
    const h = sneak(6);
    await h.session.submit('I slip behind Roth and strike.');
    const blows = h.session.lastTurn!.beats.filter((b) => b.type === 'attack') as { event: { surprise?: true } }[];
    expect(blows.length).toBeGreaterThan(0);
    expect(blows.some((b) => b.event.surprise)).toBe(false);
    expect(note(h)).not.toContain('Unseen');
  });
});

describe('what a fight is for', () => {
  it('spared by default: brought down, they stay where they fell, and out of any fight for the rest of the scene', async () => {
    const h = rothHere({ weak: true });
    const s = h.session;
    s.story.rng = fixedDice(4);
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    for (let i = 0; i < 6 && s.combat?.awaiting === 'action'; i++) await s.combatAct({ type: 'attack', target: 'roth' });
    expect(s.scene.combat!.over).toBe('won');
    expect(note(h)).toContain('fights to bring them down, not to kill');
    expect(note(h)).toMatch(/The fight is over\. Down and alive \(knocked out, or giving up\), and still here: (Captain )?Roth\./);
    expect(s.scene.cast).toContain('roth');
    expect(s.scene.beaten).toEqual(['roth']);
    // The referee reads him as beaten; struck again, he is no fight.
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
    await s.submit('I kick him while he is down.');
    expect(asText(h.requests.filter((r) => r.role === 'referee').at(-1)!)).toMatch(/\[roth\] (Captain )?Roth \([^)]*beaten, out of the fight\)/);
    expect(note(h)).not.toContain('fight, round');
    expect(s.scene.stats.fightsWon).toBe(1);
  });

  it('fought to kill, they are dead, and it is kept', async () => {
    const h = rothHere({ weak: true });
    const s = h.session;
    s.story.rng = fixedDice(4);
    h.referee.push({ ...REF, fight: FIGHT({ aim: 'kill' }), kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth, to kill.');
    for (let i = 0; i < 6 && s.combat?.awaiting === 'action'; i++) await s.combatAct({ type: 'attack', target: 'roth' });
    expect(note(h)).toContain("Aren fights to kill. Whoever Aren's side brings down is dead.");
    expect(note(h)).toMatch(/Dead: (Captain )?Roth\./);
    expect(s.story.world.people.roth!.away).toMatchObject({ how: 'dead', why: 'killed in a fight with you' });
    expect(s.story.events.some((e) => /^You killed (Captain )?Roth\.$/.test(e.text))).toBe(true);
  });

  it('changes mid-fight, on the panel or in words, and the narrator is told once each time', async () => {
    const h = rothHere({ long: true });
    const s = h.session;
    s.story.rng = fixedDice(3);
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    s.setAim('kill');
    expect(s.combat!.aim).toBe('kill');
    await s.combatAct({ type: 'defend' });
    expect(note(h)).toContain("Aren fights to kill. Whoever Aren's side brings down is dead.");
    await s.combatAct({ type: 'defend' });
    expect(note(h)).not.toContain('fights to');
    h.referee.push({ ...REF, fight: FIGHT({ aim: 'spare' }), kind: 'fight', targets: ['roth'] });
    await s.submit('I try to knock him out, not kill him.');
    expect(s.combat!.aim).toBe('spare');
    expect(note(h)).toContain('Aren fights to bring them down, not to kill');
  });

  it('a fight saved before what it is for was kept is fought sparing, and told so', async () => {
    const h = rothHere({ long: true });
    const s = h.session;
    s.story.rng = fixedDice(3);
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    delete s.combat!.aim;
    delete s.combat!.aimTold;
    await s.combatAct({ type: 'defend' });
    expect(note(h)).toContain('Aren fights to bring them down, not to kill');
  });
});

describe('a bout', () => {
  it('begins from the narrator\'s line; brought down, the hero loses it and nothing worse, even under Brutal', async () => {
    const h = rothHere({ style: 'brutal', strong: true });
    const s = h.session;
    s.story.protagonist.sheet.hp = 1;
    h.referee.push({ ...REF, kind: 'act' });
    h.narrator.push('Roth rolls his shoulders and raises his fists. The crowd whistles.\n===\ntime: 1\nfight: roth | bout');
    await s.submit('I step into the ring.');
    expect(s.combat).toMatchObject({ bout: true });
    expect(notesOf(h)).toContain('A bout begins: until one side yields');
    for (let i = 0; i < 12 && s.combat?.awaiting === 'action'; i++) await s.combatAct({ type: 'defend' });
    expect(s.combat?.awaiting).toBe('down');
    expect(note(h)).toContain('This is a bout, fought by agreement: it ends when one side yields or goes down, and nobody dies in it.');
    await s.chooseDown('test');
    expect(s.story.over).toBeUndefined();
    expect(s.scene.combat!.over).toBe('lost');
    expect(note(h)).toContain('Aren is brought down and loses the bout: beaten, and nothing worse.');
    expect(note(h)).not.toContain('Death test');
    expect(s.lastTurn!.userText).toBe('I stay down: the bout is theirs.');
    expect(s.story.protagonist.sheet.hp).toBe(1);
  });

  it('begins from the referee\'s reading too; fighting to kill breaks it, and the narrator is told', async () => {
    const h = rothHere({ long: true });
    const s = h.session;
    s.story.rng = fixedDice(3);
    h.referee.push({ ...REF, fight: FIGHT({ bout: true }), kind: 'fight', targets: ['roth'] });
    await s.submit('I spar with Roth.');
    expect(s.combat).toMatchObject({ bout: true, aim: 'spare' });
    expect(notesOf(h)).toContain('A bout begins: until one side yields');
    s.setAim('kill');
    expect(s.combat!.bout).toBeUndefined();
    await s.combatAct({ type: 'defend' });
    expect(note(h)).toContain("Aren breaks the bout and fights to kill; the other side fights in earnest now too. Whoever Aren's side brings down is dead.");
  });

  it('does not draw in hostile bystanders, as a fight in earnest does', async () => {
    const h = rothHere({ long: true });
    const s = h.session;
    const kessa = s.story.world.people.kessa!;
    Object.assign(kessa, { placeId: s.scene.placeId, fight: fightStats('able'), attitude: 'Hostile' });
    if (!s.scene.cast.includes('kessa')) s.scene.cast.push('kessa');
    h.referee.push({ ...REF, fight: FIGHT({ bout: true }), kind: 'fight', targets: ['roth'] });
    await s.submit('I spar with Roth.');
    expect(Object.keys(s.combat!.fighters).sort()).toEqual(['roth', 'you']);
  });
});

describe('yielding', () => {
  it('ends the fight lost on the spot, with no death test; the winners take what they came for', async () => {
    const h = rothHere({ long: true });
    const s = h.session;
    s.story.rng = fixedDice(3);
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    const hp = s.story.protagonist.sheet.hp;
    // Words that refuse to give up are not giving up, and neither is asking someone else to.
    for (const words of ['I will never yield to you!', "I don't give up.", 'Surrender, Roth!']) {
      h.referee.push({ ...REF, kind: 'talk', targets: ['roth'] });
      await s.submit(words);
      expect(s.combat).toBeTruthy();
      expect(note(h)).not.toContain('yields');
    }
    h.referee.push({ ...REF, kind: 'talk', targets: ['roth'] });
    await s.submit('Enough. I yield.');
    expect(s.scene.combat!.over).toBe('yielded');
    expect(note(h)).toContain('fight, round');
    expect(note(h)).toContain('Aren yields. The fight is over.');
    expect(note(h)).toContain('Aren yields: the fight is over and lost. Those who won take what they came for: they may take Aren captive or rob them, but Aren lives.');
    expect(notesOf(h)).toContain('You yield');
    expect(s.story.over).toBeUndefined();
    expect(s.story.protagonist.sheet.hp).toBeGreaterThanOrEqual(Math.min(hp, 1));
  });

  it('in Portuguese words too, and from the panel in a bout, where it only loses the bout', async () => {
    const h = rothHere({ long: true });
    const s = h.session;
    s.story.rng = fixedDice(3);
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    h.referee.push({ ...REF, kind: 'talk', targets: ['roth'] });
    await s.submit('Chega. Eu me rendo.');
    expect(s.scene.combat!.over).toBe('yielded');

    const bout = rothHere({ long: true });
    bout.session.story.rng = fixedDice(3);
    bout.referee.push({ ...REF, fight: FIGHT({ bout: true }), kind: 'fight', targets: ['roth'] });
    await bout.session.submit('I spar with Roth.');
    await bout.session.combatAct({ type: 'yield' });
    expect(bout.session.lastTurn!.userText).toBe('I yield.');
    expect(note(bout)).toContain('Aren yields: the bout is over and lost, and nothing worse comes of it.');
  });
});

describe('what the narrator is told', () => {
  it('to stop before the blow lands and write the fight line, which names those fighting the hero; open models are told it last', () => {
    const h = harness();
    const story = h.session.story;
    const contract = narratorContract(story);
    expect(contract).toContain('When Aren is about to strike or be struck, even in sport or by surprise, stop before the blow lands and write fight:, which decides (| bout for a match or sparring).');
    expect(contract).toContain('fight: <ids of those fighting Aren, separated by commas>');
    expect(contract).not.toContain('"fight" only when blows are about to be exchanged');
    expect(formatReminder(story, h.session.scene)).toMatch(/When Aren is about to strike or be struck, stop before the blow lands and add fight: with the ids\.$/);
  });

  it('reads a bout on the fight line, after ids or an attacker\'s word, in English or Portuguese', () => {
    expect(parseFlags('fight: roth | bout')).toMatchObject({ fight: ['roth'], bout: true, attackers: [] });
    expect(parseFlags('fight: roth, kessa')).toMatchObject({ fight: ['roth', 'kessa'], bout: false });
    expect(parseFlags('fight: @Brawler | able | bout')).toMatchObject({ attackers: [{ name: 'Brawler', level: 'able', count: 1 }], bout: true });
    expect(parseFlags('fight: roth | luta amistosa')).toMatchObject({ fight: ['roth'], bout: true });
    expect(parseFlags('fight: @Wolves ×2 | dangerous')).toMatchObject({ attackers: [{ name: 'Wolves', level: 'dangerous', count: 2 }], bout: false });
  });
});

describe('in the engine', () => {
  const hero: NewCombatant = { id: 'you', name: 'Hero', side: 'you', isProtagonist: true, strength: 2, skill: 2, armor: 1, hp: 10 };
  const foe: NewCombatant = { id: 'foe', name: 'Foe', side: 'foe', strength: 2, skill: 5, armor: 1, hp: 30 };

  it('a blow from hiding comes before the order of action, and `first` acts first whatever the dice say', () => {
    const { events } = startCombat([hero, foe], fixedDice(3), { opening: { by: 'you', target: 'foe' } });
    expect(events[0]).toMatchObject({ type: 'attack', actor: 'you', target: 'foe', surprise: true });
    expect(events[1]).toMatchObject({ type: 'initiative' });
    expect(startCombat([hero, foe], fixedDice(3)).combat.order[0]).toBe('foe');
    expect(startCombat([hero, foe], fixedDice(3), { first: 'you' }).combat.order[0]).toBe('you');
  });

  it('yielding ends the fight; a bout has no death test in any style', () => {
    const { combat } = startCombat([hero, foe], fixedDice(3), { first: 'you' });
    const events = act(combat, { type: 'yield' }, fixedDice(3));
    expect(events).toEqual([{ type: 'yield', round: 1, actor: 'you' }, { type: 'end', result: 'yielded' }]);
    expect(combat.over).toBe('yielded');
    for (const style of ['story', 'adventure', 'brutal'] as const) {
      const down = startCombat([{ ...hero, hp: 1 }, { ...foe, strength: 5 }], fixedDice(6), { first: 'foe' }).combat;
      expect(down.awaiting).toBe('down');
      down.bout = true;
      expect(resolveDown(down, 'test', { resistance: 1, style, softenAvailable: false }, fixedDice(6))).toMatchObject({ outcome: 'defeated', die: null });
    }
  });
});

describe('advantages in a story fight (decision 126)', () => {
  it('Immortal: a failed death test under Brutal is a defeat, and the hero comes back with a hit point', async () => {
    const h = rothHere({ style: 'brutal', strong: true });
    const s = h.session;
    s.story.protagonist.sheet.hp = 1;
    s.story.protagonist.sheet.advantages.push('Immortal');
    s.story.rng = fixedDice(6);
    h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    for (let i = 0; i < 12 && s.combat?.awaiting === 'action'; i++) await s.combatAct({ type: 'defend' });
    expect(s.combat?.awaiting).toBe('down');
    await s.chooseDown('test');
    expect(s.story.over).toBeUndefined();
    expect(s.scene.combat!.over).toBe('lost');
    expect(note(h)).toContain('does not stay dead: they are Immortal');
    expect(notesOf(h)).toContain('Immortal: death does not keep you. You come back with 1 hit point.');
    expect(s.story.protagonist.sheet.hp).toBe(1);
    expect(s.story.protagonist.sheet.energy).toBeLessThanOrEqual(1);
  });

  it('Harmless Appearance: someone who has never fought the hero takes a free first blow, and only once', async () => {
    const start = async (opts: { harmless: boolean; fought?: boolean }) => {
      const h = rothHere({ strong: true });
      const s = h.session;
      if (opts.harmless) s.story.protagonist.sheet.advantages.push('Harmless Appearance');
      if (opts.fought) s.story.world.people.roth!.fought = true;
      s.story.rng = fixedDice(1);
      h.referee.push({ ...REF, fight: FIGHT(), kind: 'fight', targets: ['roth'] });
      await s.submit('I attack Roth.');
      return h;
    };
    const free = 'Harmless Appearance: your first blow comes before anyone moves';
    const caught = await start({ harmless: true });
    expect(notesOf(caught)).toContain(free);
    expect(note(caught)).toContain('Nobody took Aren for a fighter, and before anyone can move Aren strikes first');
    expect(caught.session.story.world.people.roth!.fought).toBe(true);
    expect(notesOf(await start({ harmless: false }))).not.toContain(free);
    expect(notesOf(await start({ harmless: true, fought: true }))).not.toContain(free);
  });
});
