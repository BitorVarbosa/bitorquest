// Decision 106: what the narrator is shown. The player leads, and only what code says presses (with ENGINE
// results and dangers that arise); force against the protagonist goes through the engine; every card says how
// someone fights and the YOU line how the protagonist measures up; threads at rest and situations a journey
// away are leads, not pushes; who the protagonist is reaches every scene; and every fact the player may keep
// reaches the narrator whole.
import { describe, expect, it } from 'vitest';
import { BUDGET, FACTS_MAX, buildPacket, dueSoon, exitsFrom, personCard, pressingNow, protagonistCard, threadInPlay } from '../src/game/cards';
import { proposalFrom, startSeed } from '../src/game/creation';
import type { CharacterOut } from '../src/game/llm/architect';
import { mockArchitect } from '../src/game/llm/mockArchitect';
import { parseFlags } from '../src/game/llm/parse';
import { narratorContract } from '../src/game/llm/prompts';
import { standingLine, standingWords } from '../src/game/standing';
import { newStory, startScene } from '../src/game/story';
import type { Commitment, Front, Story, Thread, WorldTemplate } from '../src/game/types';
import { creationRules, fightStats, fighterLevelOf, numbersLevel } from '../src/game/world';
import { worldFromFile, worldToFile } from '../src/game/worldFile';
import { glassRoadSeed } from '../src/packs/lanternCoast';
import { demoTemplate, harness } from './helpers';

const reply = (story: string, ...flags: string[]) => `${story}\n===\n${flags.join('\n')}`;
const ACT = { kind: 'act', check: null, targets: [], mentions: [], recall: [], move_to: null, ability: null, minutes: 1, why_impossible: null };
const lastNote = (h: ReturnType<typeof harness>): string => String(h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.at(-1)!.content);

describe('the contract', () => {
  it('says the player leads, what may press, and that force against the protagonist goes through the engine', () => {
    const story = newStory(glassRoadSeed(), 0);
    const c = narratorContract(story);
    expect(c).toContain('The player leads: threads, situations and things in motion are offers, not a script');
    expect(c).toContain('Nobody repeats a request or a warning already given in this scene unless something new has happened; only PRESSING lines, ENGINE results and dangers arising here may press.');
    // Decision 113: when blows are about to land, in sport or by surprise as well, the narrator stops and the fight decides.
    expect(c).toContain('someone whose card says "Fights: no" or "keeps out of fights" never harms Aren by force. When Aren is about to strike or be struck, even in sport or by surprise, stop before the blow lands and write fight:, which decides (| bout for a match or sparring). Only a fight or an ENGINE "hurt:" line wounds Aren: other failures stop short of harm, and threats wait for the player.');
    expect(c).toContain('fight: @<label for someone with no id> | <weak, able or dangerous>');
    expect(c).toContain('never taking over or steering Aren back to a task');
    expect(c).toContain('raise a NEARBY one only if Aren asks around. ALSO OPEN threads are titles only: leave them be unless the player takes one up.');
    // The traits are true; the player's own words on who they are settle nothing (decision 75).
    expect(c).toContain('The traits on the YOU line are true of Aren');
    expect(c).toContain('"Who:" is how the player sees Aren; it settles nothing.');
    // Other people's powers stop no ENGINE result either: said in a world of gifts only.
    expect(c).not.toContain("other people's power words");
    story.world.rules.powers = 'gift';
    expect(narratorContract(story)).toContain("Nor do other people's power words ever stop an ENGINE result: tell how it lands.");
  });
});

describe('how people fight, and how the protagonist measures up', () => {
  it('every card says how someone fights, read back from the numbers the rules gave them, and never cut', () => {
    expect(fighterLevelOf(undefined)).toBe('no');
    for (const level of ['no', 'weak', 'able', 'dangerous'] as const) {
      expect(fighterLevelOf(fightStats(level))).toBe(level);
      expect(fighterLevelOf(fightStats(level, true))).toBe(level);
      expect(numbersLevel(fightStats(level))).toBe(level);
    }
    const story = newStory(glassRoadSeed(), 0);
    const w = story.world.people;
    expect(personCard(story, w.roth!)).toContain('Fights: dangerous.');
    expect(personCard(story, w.watchmen!)).toMatch(/×\d+ — .* Fights: weak\.$/);
    // Someone with a fighter's numbers who keeps out of fights is said to, so a cold villain is not played as a timid one.
    expect(personCard(story, w.kessa!)).toContain('Fights: dangerous, keeps out of fights.');
    expect(personCard(story, w.lantern_seller!)).toContain('Fights: no.');
    w.roth!.card = 'Says little. '.repeat(80);
    expect(personCard(story, w.roth!)).toContain('… Fights: dangerous.');
  });

  it('STANDING is worked out on dice of its own, the same for the same numbers, in the cards\' words', () => {
    const story = newStory(glassRoadSeed(), 0);
    const dice = story.rng.state;
    const line = standingLine(story);
    expect(line).toMatch(/^STANDING one against one, by "Fights:": weak, [a-z ]+; able, [a-z ]+; dangerous, [a-z ]+\.$/);
    expect(story.rng.state).toBe(dice);
    expect(standingLine(story)).toBe(line);
    expect(protagonistCard(story)).toContain(line);
    // Hurt or rested, the measure is of the protagonist at full health.
    story.protagonist.sheet.hp = 1;
    expect(standingLine(story)).toBe(line);
    // Overwhelming numbers are told as such; ordinary ones as the opposite.
    Object.assign(story.protagonist.sheet, { strength: 5, skill: 5, armor: 5, resistance: 5 });
    expect(standingLine(story)).toBe('STANDING one against one, by "Fights:": weak, no match for you; able, no match for you; dangerous, no match for you.');
    Object.assign(story.protagonist.sheet, { strength: 0, skill: 1, armor: 0, resistance: 1, firepower: 0, abilities: [] });
    expect(standingLine(story)).toMatch(/dangerous, far beyond you\.$/);
    expect([0.99, 0.8, 0.5, 0.2, 0.01].map(standingWords)).toEqual(['no match for you', 'a fight you usually win', 'an even fight', 'usually too much for you', 'far beyond you']);
  });

  it('the YOU line gives who the protagonist is and their traits budgets of their own: a long sheet costs neither', () => {
    const story = newStory(glassRoadSeed(), 0);
    const me = story.protagonist;
    me.about = 'Raised by the Guild after the fever took her parents; would rather lose a race than lose a letter.';
    me.line = 'a courier who '.repeat(80);
    const card = protagonistCard(story);
    expect(card).toContain('Who: Raised by the Guild after the fever took her parents; would rather lose a race than lose a letter.');
    expect(card).toContain('Drawbacks Code: the letter always arrives; Dependent: Lise, your sister; Hunted: the baron’s agents; Curious to a fault. Advantages Patron: Couriers’ Guild.');
    expect(card).toContain('STANDING one against one,');
  });
});

describe('an attacker with no id', () => {
  it('is read from the fight line by a label and a word, beside ids, with a count after × only', () => {
    expect(parseFlags('fight: @Mugger | weak').attackers).toEqual([{ name: 'Mugger', level: 'weak', count: 1 }]);
    expect(parseFlags('fight: Wolves ×3 | able').attackers).toEqual([{ name: 'Wolves', level: 'able', count: 3 }]);
    expect(parseFlags('fight: @Wolves x 9 | able').attackers).toEqual([{ name: 'Wolves', level: 'able', count: 3 }]);
    expect(parseFlags('fight: @Rex | Dangerous.').attackers).toEqual([{ name: 'Rex', level: 'dangerous', count: 1 }]);
    expect(parseFlags('fight: @Mugger | fearsome').attackers).toEqual([]);
    expect(parseFlags('fight: @Mugger | no').attackers).toEqual([]);
    const both = parseFlags('fight: roth, @Mugger | weak\nfight: kessa');
    expect(both.fight).toEqual(['roth', 'kessa']);
    expect(both.attackers).toEqual([{ name: 'Mugger', level: 'weak', count: 1 }]);
  });

  it('is made for the scene with the numbers for that word, and the engine fights them', async () => {
    const h = harness();
    const s = h.session;
    h.referee.push(ACT);
    h.narrator.push(reply('A man with a knife steps out of the alley. "Your purse."', 'time: 1', 'fight: @Mugger | weak'));
    await s.submit('I keep my hands where he can see them.');
    expect(s.combat).not.toBeNull();
    const id = s.scene.cast.find((x) => s.scene.visitors?.[x]?.made)!;
    const mugger = s.story.world.people[id]!;
    expect(mugger.name).toBe('Mugger');
    expect(mugger.fight).toEqual(fightStats('weak'));
    expect(s.combat!.fighters[id]?.side).toBe('foe');
  });

  it('is someone here who fights when the label names them; someone here who cannot is not taken for them', async () => {
    const h = harness();
    const s = h.session;
    const watch = s.story.world.people.watchmen!;
    watch.placeId = s.scene.placeId;
    if (!s.scene.cast.includes('watchmen')) s.scene.cast.push('watchmen');
    const people = Object.keys(s.story.world.people).length;
    const numbers = structuredClone(watch.fight);
    h.referee.push(ACT);
    h.narrator.push(reply('The watchmen close in.', 'time: 1', 'fight: @Watchman | dangerous'));
    await s.submit('I stand my ground.');
    expect(s.combat?.fighters.watchmen?.side).toBe('foe');
    expect(Object.keys(s.story.world.people).length).toBe(people); // nobody made
    expect(watch.fight).toEqual(numbers); // the word never changes someone of the world
  });

  it('is a stranger made for the scene when the label only loosely fits someone here who cannot fight', async () => {
    const h = harness();
    const s = h.session;
    const seller = s.story.world.people.lantern_seller!;
    seller.placeId = s.scene.placeId;
    if (!s.scene.cast.includes('lantern_seller')) s.scene.cast.push('lantern_seller');
    h.referee.push(ACT);
    h.narrator.push(reply('A hooded figure lunges.', 'time: 1', 'fight: @Hooded stranger | able'));
    await s.submit('I watch the crowd.');
    const made = Object.values(s.combat?.fighters ?? {}).find((f) => f.side === 'foe');
    expect(made?.name).toBe('Hooded stranger');
    expect(s.combat?.fighters.lantern_seller).toBeUndefined();
  });

  it('never gives someone of the world numbers by a word, nor a fight to someone who keeps out of fights', async () => {
    const h = harness();
    const s = h.session;
    const kessa = s.story.world.people.kessa!;
    kessa.placeId = s.scene.placeId;
    s.scene.cast.push('kessa');
    const people = Object.keys(s.story.world.people).length;
    h.referee.push(ACT);
    h.narrator.push(reply('Kessa raises a hand.', 'time: 1', 'fight: @Kessa | dangerous'));
    await s.submit('I wait to see what she does.');
    expect(s.combat).toBeNull();
    expect(kessa.fight?.fights).toBe(false);
    expect(Object.keys(s.story.world.people).length).toBe(people); // and nobody is made under her name
  });

  it('comes once a scene, from the first label of a reply, and a fight with someone made is tuned to the table style', async () => {
    const h = harness();
    const s = h.session;
    s.story.settings.style = 'story';
    Object.assign(s.story.protagonist.sheet, { strength: 0, skill: 1, armor: 0, firepower: 0, abilities: [] });
    h.referee.push(ACT);
    h.narrator.push(reply('Two figures block the lane.', 'time: 1', 'fight: @Brute | dangerous', 'fight: @Thug | dangerous'));
    await s.submit('I walk on.');
    const foes = Object.values(s.combat!.fighters).filter((f) => f.side === 'foe');
    expect(foes.map((f) => f.name)).toEqual(['Brute']);
    // Thinned until the fight comes into the Story style's band, or as thin as it can be.
    expect(s.scene.odds! >= 0.9 || foes[0]!.hp === 1).toBe(true);
    // A second label in the same scene brings nobody.
    s.scene.combat = null;
    const people = Object.keys(s.story.world.people).length;
    h.referee.push(ACT);
    h.narrator.push(reply('Another one comes.', 'time: 1', 'fight: @Bruiser | weak'));
    await s.submit('I look around.');
    expect(s.combat).toBeNull();
    expect(Object.keys(s.story.world.people).length).toBe(people);
  });
});

describe('threads', () => {
  const thread = (id: string, kind: Thread['kind'], movedOn?: number): Thread => ({ id, title: `The ${id}`, kind, status: 'open', next: `Next for ${id}`, clues: [{ text: `A clue to ${id}`, day: 1 }], since: 1, ...(movedOn !== undefined ? { movedOn } : {}) });

  it('carry their next step and clues on the day they moved and the next; the rest are titles', () => {
    const story = newStory(glassRoadSeed(), 0);
    const today = story.clock.day;
    story.threads = [thread('road', 'main', today - 1), thread('seal', 'mystery', today - 2), thread('debt', 'small')];
    const packet = buildPacket(story, { n: 30, placeId: story.scenes[0]!.placeId, cast: [] });
    expect(packet).toContain('THREADS\n[road] The road Next: Next for road Clues: A clue to road');
    expect(packet).toContain('ALSO OPEN [seal] The seal · [debt] The debt');
    expect(packet).not.toContain('Next for seal');
    expect(packet).not.toContain('A clue to debt');
    const road = story.threads[0]!;
    expect([0, 1, 2].map((k) => threadInPlay(road, road.movedOn! + k))).toEqual([true, true, false]);
  });

  it('list the ones at rest within a budget, counting the rest', () => {
    const story = newStory(glassRoadSeed(), 0);
    story.threads = Array.from({ length: 12 }, (_, i) => ({ ...thread(`t${i}`, 'small'), title: `A long-standing matter number ${i} that nobody has settled yet` }));
    const line = buildPacket(story, { n: 30, placeId: story.scenes[0]!.placeId, cast: [] }).split('\n').find((l) => l.startsWith('ALSO OPEN '))!;
    expect(line.length).toBeLessThanOrEqual(BUDGET.alsoOpen);
    expect(line).toMatch(/ · and \d+ more$/);
  });

  it('kept before the game noted when they moved, count as moved on the day the story is opened', () => {
    const story = newStory(glassRoadSeed(), 0);
    for (const t of story.threads) delete t.movedOn;
    const h = harness({ story });
    const open = h.session.story.threads.filter((t) => t.status === 'open');
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((t) => t.movedOn === story.clock.day)).toBe(true);
    expect(h.session.story.threads.filter((t) => t.status === 'done').every((t) => t.movedOn === undefined)).toBe(true);
  });

  it('are in play when a story begins, and moved by next steps, clues and new threads', async () => {
    const h = harness();
    const s = h.session;
    expect(s.story.threads.filter((t) => t.status === 'open').every((t) => t.movedOn === s.story.clock.day)).toBe(true);
    s.story.threads.find((t) => t.id === 'lens')!.movedOn = 1;
    h.referee.push(ACT);
    h.narrator.push(reply('You think it over.', 'time: 1', 'thread: lens | clue | Sela keeps a ledger of lenses.', 'new-thread: Who is following you?'));
    await s.submit('I think it all over.');
    expect(s.story.threads.find((t) => t.id === 'lens')!.movedOn).toBe(s.story.clock.day);
    expect(s.story.threads.at(-1)!.movedOn).toBe(s.story.clock.day);
  });

  it('at rest, taken up by the player, are told once in the turn note and are in play again', async () => {
    const h = harness();
    const s = h.session;
    const seal = s.story.threads.find((t) => t.id === 'seal')!;
    seal.movedOn = s.story.clock.day - 5;
    h.referee.push({ ...ACT, recall: ['seal'] });
    h.narrator.push(reply('You turn it over in your mind.', 'time: 1'));
    await s.submit('I think about who copied the baron’s seal.');
    expect(lastNote(h)).toContain('thread [seal] Who copied the baron’s seal? Clues: The wax on the Brinehold copy was still soft.');
    expect(seal.movedOn).toBe(s.story.clock.day);
  });
});

describe('a situation a journey away', () => {
  it('is a lead only, its title, where and who wants what, and is not counted as seen until the protagonist is there', () => {
    const story = newStory(glassRoadSeed(), 0);
    const here = story.scenes[0]!.placeId;
    const exit = exitsFrom(story, here)[0]!;
    story.world.seeds = [{ id: 'smugglers', title: 'Smugglers at the pier', placeId: exit.place.id, wants: 'They want the pier.', obstacle: 'The Watch.', ifIgnored: 'They take it.', secret: 'The Watch is paid.' }];
    story.seedsSeen = {};
    const near = startScene(story, here);
    expect(near.packet).toContain(`NEARBY Smugglers at the pier (at ${exit.place.name}, ${exit.minutes} min away): They want the pier.`);
    expect(near.packet).not.toContain('The Watch is paid');
    expect(story.seedsSeen.smugglers).toBeUndefined();
    const there = startScene(story, exit.place.id);
    expect(there.packet).toContain('SITUATION [smugglers] Smugglers at the pier. They want the pier.');
    expect(story.seedsSeen.smugglers).toBe(story.clock.day);
  });
});

describe('what presses', () => {
  const quiet = (): Story => {
    const story = newStory(glassRoadSeed(), 0);
    story.world.fronts = [];
    story.commitments = [];
    story.contest = null;
    return story;
  };
  const promise = (dueLabel: string, extra: Partial<Commitment> = {}): Commitment => ({ id: 'c', text: 'Bring Lise her medicine', dueLabel, dueDay: null, done: false, ...extra });

  it('is worked out by code: an effort under way, a promise due soon, something about to move that people here talk of, an urgent opening', () => {
    const story = quiet();
    const scene = story.scenes[0]!;
    const today = story.clock.day;
    expect(pressingNow(story, scene)).toEqual([]);
    story.contest = { label: 'the chase', goal: 3, limit: 3, wins: 0, losses: 0, placeId: scene.placeId, since: { ...story.clock } };
    story.commitments = [
      promise('tonight', { id: 'c1', day: today }),
      promise('tomorrow', { id: 'c2', text: 'Repay Roth', day: today - 3 }),
      promise('three days from now', { id: 'c3', text: 'Write to the Guild', day: today }),
      promise('tonight', { id: 'c4', text: 'An old promise' }),
      promise('at the full moon', { id: 'c5', text: 'Meet at the mill', dueDay: today + 1 }),
    ];
    const levy: Front = { id: 'levy', name: 'The levy', goal: 'One child from each house.', stages: ['Riders post the notice.', 'The taking.', 'The march.'], news: ['Riders post the levy notice.', null, null], stage: 1, touches: [scene.placeId], since: { day: today - 10, minute: 0 } };
    story.world.fronts = [levy, { ...levy, id: 'quiet', name: 'Out of sight' }];
    // Only the levy has been talked about here.
    story.events.push({ id: 'e_levy', sceneId: scene.id, clock: { day: today - 3, minute: 0 }, placeId: scene.placeId, text: 'Riders post the levy notice.', importance: 2, reach: 'public', actors: [], witnesses: [], told: [], front: 'levy' });
    expect(pressingNow(story, scene)).toEqual(['the chase, under way', 'a promise due tonight: Bring Lise her medicine', 'a promise due at the full moon: Meet at the mill', 'The levy may come to its next stage any day now']);
    expect(buildPacket(story, scene)).toContain('PRESSING the chase, under way · a promise due tonight: Bring Lise her medicine');
    // An opening the builder marked as an emergency presses in the story's first scene only, until it is dealt with.
    story.contest = null; story.commitments = []; story.world.fronts = [];
    story.openingUrgent = true;
    expect(pressingNow(story, scene)).toEqual(['the emergency the story opens on, until it is dealt with']);
    expect(pressingNow(story, { n: scene.n + 1, placeId: scene.placeId })).toEqual([]);
    story.openingUrgent = false;
    expect(pressingNow(story, scene)).toEqual([]);
  });

  it('reads a promise by the day it is due when one is kept, else by its words, in either language, as whole words', () => {
    const at = (dueLabel: string, day = 5) => dueSoon(promise(dueLabel, { day }), 5);
    expect(['tonight', 'by dawn', 'before dawn', 'Tomorrow morning', 'by sundown', 'esta noite', 'amanhã cedo', 'ao amanhecer', 'antes do anoitecer', 'à noite'].map((w) => at(w))).toEqual(Array(10).fill(true));
    expect(['when you can', 'next week', 'nowhere soon', 'someday', 'quando puder', 'three days from now', 'the day after tomorrow', 'a week from today', 'for now', 'depois de amanhã', 'daqui a dois dias'].map((w) => at(w))).toEqual(Array(11).fill(false));
    expect(at('tonight', 3)).toBe(false);
    expect(dueSoon(promise('whenever', { dueDay: 6 }), 5)).toBe(true);
    expect(dueSoon(promise('tonight', { dueDay: 9 }), 5)).toBe(false);
    expect(dueSoon(promise('tonight', { dueDay: 2 }), 5)).toBe(true); // overdue
    // The sample story's promise to meet Tobin's master tonight, kept with its day, presses.
    const story = newStory(glassRoadSeed(), 0);
    expect(pressingNow(story, story.scenes[0]!)).toContain('a promise due tonight: Meet Tobin’s master at the Old Mill.');
  });

  it('is said once in a turn note when it comes to press in the middle of a scene', async () => {
    const h = harness();
    const s = h.session;
    s.story.world.fronts = [];
    s.story.commitments = [];
    for (const say of ['"I will," you say.', 'You look around.', 'You wait.']) h.narrator.push(reply(say, 'time: 1', ...(say.startsWith('"') ? ['promise: Bring Lise her medicine | tonight'] : [])));
    h.referee.push(ACT, ACT, ACT);
    await s.submit('I promise to bring Lise her medicine tonight.');
    expect(s.story.commitments.at(-1)!.day).toBe(s.story.clock.day);
    await s.submit('I look around.');
    expect(lastNote(h)).toContain('pressing: a promise due tonight: Bring Lise her medicine');
    await s.submit('I wait a moment.');
    expect(lastNote(h)).not.toContain('pressing:');
  });
});

describe('what the player keeps as true', () => {
  it('reaches the narrator whole: every fact that may be kept fits its card and the packet', () => {
    const story = newStory(glassRoadSeed(), 0);
    const text = (i: number) => `Fact ${i} `.padEnd(FACTS_MAX.chars, 'x');
    story.facts = [
      ...Array.from({ length: FACTS_MAX.about }, (_, i) => ({ id: `f${i}`, about: 'mira', text: text(i), sceneId: 's1', day: 1 })),
      ...Array.from({ length: FACTS_MAX.story }, (_, i) => ({ id: `g${i}`, about: '', text: text(i + 10), sceneId: 's1', day: 1 })),
    ];
    const card = personCard(story, story.world.people.mira!);
    for (let i = 0; i < FACTS_MAX.about; i++) expect(card).toContain(text(i));
    const packet = buildPacket(story, story.scenes[0]!);
    for (let i = 0; i < FACTS_MAX.story; i++) expect(packet).toContain(text(i + 10));
  });

  it('let go before the next turn, is never told; kept, is told without its id', async () => {
    const h = harness();
    const s = h.session;
    expect(s.keepFact('mira', 'Mira cannot swim.')).toBeNull();
    expect(s.keepFact('', 'It is the rainy season.')).toBeNull();
    s.dropFact(s.story.facts!.find((f) => f.text === 'Mira cannot swim.')!.id);
    h.referee.push(ACT);
    h.narrator.push(reply('Rain drums on the roof.', 'time: 1'));
    await s.submit('I listen to the rain.');
    expect(lastNote(h)).toContain('kept: the player keeps this as true from now on: It is the rainy season.');
    expect(lastNote(h)).not.toContain('cannot swim');
    expect(lastNote(h)).not.toMatch(/fact:/);
  });
});

describe('a new story', () => {
  const proposal = async (template: WorldTemplate, about?: string) => {
    const answer = mockArchitect({ step: 'character', input: { source: { kind: 'description', text: '' }, premise: 'A clerk.', name: 'Robin', table: template.table as never }, done: {}, world: template.world }) as CharacterOut;
    return proposalFrom(about === undefined ? answer : { ...answer, about }, creationRules(template.world), 'Robin');
  };

  it('keeps who the protagonist is from the proposal, the player’s premise, and whether the opening is urgent', async () => {
    const template = await demoTemplate();
    expect(template.opening.urgent).toBe(false); // said either way by every new build
    const who = await proposal(template, 'A clerk who counts. '.repeat(30));
    expect(who.about.length).toBeLessThanOrEqual(300);
    const calm = newStory(startSeed(template, who, { id: 'a', seed: 1, premise: 'A clerk of the Lodge who notices the numbers do not add up.' }), 0);
    expect(calm.protagonist.about).toBe(who.about);
    expect(calm.premise).toBe('A clerk of the Lodge who notices the numbers do not add up.');
    expect(calm.openingUrgent).toBe(false);
    expect(calm.scenes[0]!.packet).toContain(`Who: ${who.about}`);
    const urgent = newStory(startSeed({ ...template, opening: { ...template.opening, urgent: true } }, who, { id: 'b', seed: 1 }), 0);
    expect(urgent.openingUrgent).toBe(true);
    expect(urgent.premise).toBeUndefined();
    expect(urgent.scenes[0]!.packet).toContain('PRESSING the emergency the story opens on, until it is dealt with');
    // A proposal with no "who you are" at all (an open model may leave it out) is still a proposal.
    expect((await proposal(template, null as unknown as string)).about).toBe('');
  });

  it('opens on an emergency, on what the protagonist could take up, or (a world built before) as written', async () => {
    const template = await demoTemplate();
    const who = await proposal(template);
    const opening = async (urgent: boolean | undefined) => {
      const { urgent: _, ...rest } = template.opening;
      const h = harness({ story: newStory(startSeed({ ...template, opening: urgent === undefined ? rest : { ...rest, urgent } }, who, { id: 'o', seed: 3 }), 1_800_000_000_000) });
      await h.session.begin();
      return lastNote(h);
    };
    expect(await opening(true)).toContain('then what has just happened, which Robin must answer now, from this:');
    expect(await opening(false)).toContain('then what is going on around them that they could take up, from this:');
    expect(await opening(undefined)).toContain('then what has just happened, from this:');
  });

  it('a world file keeps whether the opening is urgent', async () => {
    const template = await demoTemplate();
    for (const urgent of [true, false]) expect(worldFromFile(worldToFile({ ...template, opening: { ...template.opening, urgent } }, 0)).opening.urgent).toBe(urgent);
    const { urgent: _, ...old } = template.opening;
    expect(worldFromFile(worldToFile({ ...template, opening: old }, 0)).opening.urgent).toBeUndefined();
  });
});
