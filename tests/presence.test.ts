// Whoever speaks in the telling is in the scene and can be spoken to, whatever the model wrote: a person of
// the world from another place comes in (and goes back when the protagonist leaves), a speaker the world
// does not hold is made for the scene (and is gone when it ends), and an open model's speech written as
// prose becomes spoken lines. Claude's prose is never read as speech.
import { describe, expect, it } from 'vitest';
import { fixedDice } from '../src/engine';
import { castOf, personCard } from '../src/game/cards';
import { registerModel } from '../src/game/llm/models';
import type { ModelChoice } from '../src/game/llm/requests';
import type { Beat, GameEvent } from '../src/game/types';
import { harness } from './helpers';

registerModel({ id: 'venice:gemma-4-uncensored', label: 'Gemma 4 Uncensored', input: 0.1625, output: 0.5, cacheRead: 0.1625, thinkingOff: { type: 'disabled' }, structured: true, vision: false, thinks: false });
const OPEN: ModelChoice = { narrator: 'venice:gemma-4-uncensored', referee: 'claude-haiku-5-5', scribe: 'claude-haiku-5-5', effort: 'low' };

type H = ReturnType<typeof harness>;
const here = (h: H) => castOf(h.session.story, h.session.scene.placeId);
const says = (h: H) => (h.session.lastTurn?.beats ?? []).filter((b): b is Extract<Beat, { type: 'say' }> => b.type === 'say');
const lastNote = (h: H) => h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.at(-1)!.content as string;
const scribeText = (h: H) => {
  const m = h.requests.filter((r) => r.role === 'scribe').at(-1)!.params.messages.at(-1)!;
  return typeof m.content === 'string' ? m.content : m.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
};
/** The scribe's answer when nothing in the scene is worth recording. */
const SCRIBE = { summary: 'You were there.', story_so_far: '', events: [], attitudes: [], people: [], fronts: [], looks: [], chapter: null };
/** The referee's answer, less its kind. */
const REF = { check: null, targets: [] as string[], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 1, why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false };
/** A strike to kill (decision 113): whoever it brings down is dead, and out of the cast. Those spared stay in it. */
const KILL = (id: string) => ({ ...REF, kind: 'fight', targets: [id], fight: { with: [id], strikes: true, unseen: false, bout: false, aim: 'kill' } });
const BURN = 'Small and white-haired, a jeweller’s loupe on a chain, ink on both cuffs and a burn scar across the back of one hand.';
/** More locals at the place being played (met, a small bond), there from the scene's start: a crowded scene. */
const addLocals = (h: H, names: string[]) => {
  const { story, scene } = h.session;
  for (const n of names) {
    const id = n.toLowerCase();
    story.world.people[id] = { ...structuredClone(story.world.people.sela!), id, name: n, short: n, aliases: [], placeId: scene.placeId, met: true, bond: 5, appearance: '' };
    scene.cast.push(id);
  }
};

describe('who is here', () => {
  it('brings a person of the world who speaks here into the scene; they stay while the story stays, and go back when it leaves', async () => {
    const h = harness();
    const s = h.session;
    const home = s.story.world.people.sela!.placeId;
    expect(here(h)).not.toContain('sela');
    h.narrator.push('Someone pushes through the crowd.\n\n@sela (out of breath): "There you are. I have been looking for you all evening."\n===\ntime: 2');
    await s.submit('I look around.');
    expect(says(h).map((b) => [b.who, b.name])).toEqual([['sela', s.story.world.people.sela!.name]]);
    expect(here(h)).toContain('sela');
    expect(s.scene.visitors).toEqual({ sela: { from: home, first: true } }); // never met before: her card comes in full
    // The next turn tells the narrator who she is, once.
    await s.submit('I ask her what she wants.', 'sela');
    expect(lastNote(h)).toContain('card [sela] ');
    await s.submit('I nod.');
    expect(lastNote(h)).not.toContain('card [sela] ');
    // The scene ends but the story stays here: she is still here, in the next scene and its packet.
    const n = s.scene.n;
    h.narrator.push('Night falls over the market.\n===\ntime: 30\nend: scene');
    await s.submit('I stand by the stall a while longer.');
    expect(s.scene.n).toBe(n + 1);
    expect(here(h)).toContain('sela');
    expect(s.scene.packet).toContain('[sela] ');
    await s.submit('I ask Sela to walk with me.');
    expect(lastNote(h)).not.toContain('card [sela] '); // the packet has her card already
    // The protagonist leaves: she goes back where she was.
    await s.travel('guild_house');
    expect(s.story.world.people.sela!.placeId).toBe(home);
    expect(here(h)).not.toContain('sela');
  });

  it('makes a person for a speaker the world does not hold, who can be spoken to, and is gone when the scene ends', async () => {
    const h = harness();
    const s = h.session;
    h.narrator.push('A porter sets down his load.\n\n@porter: "Watch your step, courier."\n\n@mirall_quillhaven: "You came in person. Good."\n===\ntime: 1');
    await s.submit('I look around.');
    const lines = says(h);
    expect(lines.map((b) => b.name)).toEqual(['Porter', 'Mirall Quillhaven']);
    for (const b of lines) {
      const p = s.story.world.people[b.who]!;
      expect([p.tier, p.count, p.short]).toEqual(['extra', 1, b.name]);
      expect(here(h)).toContain(p.id);
    }
    const mirall = lines[1]!.who;
    await s.submit('Ask what the job is.', mirall);
    expect(h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.at(-2)!.content).toEqual([{ type: 'text', text: '(to Mirall Quillhaven) Ask what the job is.', cache_control: { type: 'ephemeral' } }]);
    // No bond or mood to keep for someone who is there for a scene.
    h.narrator.push('@mirall_quillhaven: "Fine."\n===\ntime: 1\nbond: mirall_quillhaven | meaningful | +value | You listened.\nattitude: mirall_quillhaven | warm | you listened');
    await s.submit('I listen.');
    expect(s.story.world.people[mirall]!.bond).toBe(0);
    expect(s.story.world.people[mirall]!.pendingMoment).toBeNull();
    // The scene ends: they are gone, and a later speaker by the same name is someone new.
    h.narrator.push('The day ends.\n===\ntime: 400\nend: scene');
    await s.submit('I rest.');
    expect(s.story.world.people[mirall]).toBeUndefined();
    expect(says(h)).toEqual([]);
    const kept = s.story.scenes.flatMap((sc) => sc.turns).flatMap((t) => t.beats).filter((b): b is Extract<Beat, { type: 'say' }> => b.type === 'say');
    expect(kept.some((b) => b.name === 'Mirall Quillhaven')).toBe(true); // the log still shows the name
  });

  it('gives every line of a made speaker in the same reply to the same person', async () => {
    const h = harness();
    h.narrator.push('@Porter: "Two letters went to Tessaly."\n\n@Porter: "Who is in Tessaly?"\n\n@Porter: "Nobody knows."\n===\ntime: 1');
    await h.session.submit('I listen.');
    const ids = says(h).map((b) => b.who);
    expect(new Set(ids).size).toBe(1);
    // An id no world builder can produce, never given again in another scene.
    expect(ids[0]).toBe(`porter__${h.session.scene.id}`);
  });

  it('does not make people of words that are nobody', async () => {
    const h = harness();
    const before = Object.keys(h.session.story.world.people).length;
    h.narrator.push('@Voices: "The bridge! The bridge is closing!"\n===\ntime: 1');
    await h.session.submit('I listen.');
    expect(says(h)[0]!.name).toBe('Voices');
    expect(Object.keys(h.session.story.world.people).length).toBe(before);
  });

  it('brings someone in on "met:" only when the reply names them', async () => {
    const h = harness();
    h.narrator.push('The street is quiet.\n===\ntime: 1\nmet: sela');
    await h.session.submit('I look around.');
    expect(here(h)).not.toContain('sela');
    // Only talked about, in someone else's words: she stays at the mill.
    h.narrator.push('@mira: "We should go and see Sela at the mill tomorrow."\n===\ntime: 1\nmet: sela');
    await h.session.submit('I listen.');
    expect(here(h)).not.toContain('sela');
    h.narrator.push('Sela waves from the mill road and comes over.\n===\ntime: 1\nmet: sela');
    await h.session.submit('I wave back.');
    expect(here(h)).toContain('sela');
  });

  it('reads a tag that is a word of the language’s own machinery as a name, and changes nothing else', async () => {
    const h = harness();
    h.narrator.push('@__proto__: "Hello."\n\n@constructor: "Stand back, the scaffold is loose."\n===\ntime: 1');
    await h.session.submit('I look around.');
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'placeId')).toBe(false);
    expect(({} as Record<string, unknown>).placeId).toBeUndefined();
    expect(says(h).map((b) => b.name)).toEqual(['Proto', 'Constructor']);
    expect(h.session.scene.cast.every((id) => typeof id === 'string' && !!h.session.story.world.people[id])).toBe(true);
  });

  it('keeps who was made for the scene when a scene only breaks because it grew long', async () => {
    const h = harness();
    const s = h.session;
    h.narrator.push('@mirall_quillhaven: "You came in person. Good. Sit."\n===\ntime: 1');
    await s.submit('I look around.');
    const mirall = says(h)[0]!.who;
    const long = 'The rain runs down the shutters and the lamps of the market burn low while the stalls are packed away for the night. '.repeat(220);
    h.narrator.push(`${long.trim()}\n\n@mirall_quillhaven: "So. Will you take the job or not?"\n===\ntime: 1`);
    const n = s.scene.n;
    await s.submit('Ask what the job is.', mirall);
    expect(s.scene.n).toBe(n + 1); // a new scene, the same moment
    expect(s.story.world.people[mirall]).toBeDefined();
    expect(here(h)).toContain(mirall);
    await s.submit('I take the job.', mirall);
    expect(h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.at(-2)!.content).toEqual([{ type: 'text', text: '(to Mirall Quillhaven) I take the job.', cache_control: { type: 'ephemeral' } }]);
    // A real end lets them go.
    h.narrator.push('The day ends.\n===\ntime: 400\nend: scene');
    await s.submit('I rest.');
    expect(s.story.world.people[mirall]).toBeUndefined();
  });

  it('tells the narrator in full who someone is the first time they come in, however the next turn goes', async () => {
    // The player names her straight away: the card that names her is the full one.
    const a = harness();
    a.session.story.world.people.sela!.appearance = BURN;
    a.narrator.push('Someone pushes through the crowd.\n\n@sela (out of breath): "There you are."\n===\ntime: 2');
    await a.session.submit('I look around.');
    await a.session.submit('I ask Sela what she wants.', 'sela');
    expect(lastNote(a)).toContain('burn scar');
    // Once: the next scene's packet has her in a few words.
    a.narrator.push('Night falls over the market.\n===\ntime: 30\nend: scene');
    await a.session.submit('I wait.');
    expect(here(a)).toContain('sela');
    expect(a.session.scene.packet).not.toContain('burn scar');
    // The player does not name her: the next turn's note has her card, in full, once.
    const c = harness();
    c.session.story.world.people.sela!.appearance = BURN;
    c.narrator.push('Someone pushes through the crowd.\n\n@sela (out of breath): "There you are."\n===\ntime: 2');
    await c.session.submit('I look around.');
    await c.session.submit('I nod.');
    expect(lastNote(c)).toContain('burn scar');
    c.narrator.push('Night falls over the market.\n===\ntime: 30\nend: scene');
    await c.session.submit('I wait.');
    expect(c.session.scene.packet).not.toContain('burn scar');
    // The scene breaks on the reply that brought her in: the next scene's packet has her in full.
    const b = harness();
    b.session.story.world.people.sela!.appearance = BURN;
    b.narrator.push('@sela (out of breath): "There you are."\n===\ntime: 30\nend: scene');
    await b.session.submit('I look around.');
    expect(b.session.scene.packet).toContain('burn scar');
  });

  it('tells the narrator in full who someone is when the protagonist goes straight to their place with them', async () => {
    // By the map, the turn after she spoke: she has gone home, and is there on arrival.
    const a = harness();
    const home = a.session.story.world.people.sela!.placeId;
    a.session.story.world.people.sela!.appearance = BURN;
    a.narrator.push('@sela (out of breath): "There you are. Come to the mill with me."\n===\ntime: 2');
    await a.session.submit('I look around.');
    await a.session.travel(home);
    expect(a.session.scene.placeId).toBe(home);
    expect(here(a)).toContain('sela');
    expect(a.session.scene.packet).toContain('burn scar');
    // In the very reply that brought her in.
    const b = harness();
    b.session.story.world.people.sela!.appearance = BURN;
    b.narrator.push(`@sela (out of breath): "Come to the mill with me."\n\nYou follow her up the mill road.\n===\ntime: 30\nmove: ${home}`);
    await b.session.submit('I go with her.');
    expect(b.session.scene.placeId).toBe(home);
    expect(b.session.scene.packet).toContain('burn scar');
  });

  it('keeps someone met who spoke for the first time as the scene ended, when the scribe saw them go or die', async () => {
    for (const change of ['moved', 'died'] as const) {
      const h = harness();
      const s = h.session;
      const home = s.story.world.people.sela!.placeId;
      h.narrator.push('@sela (out of breath): "There you are. I must run back to the mill."\n===\ntime: 30\nmet: sela\nend: scene');
      h.scribe.push({ ...SCRIBE, people: [{ who: 'sela', change, to: change === 'moved' ? home : null, why: change === 'moved' ? 'went home to the mill' : 'fell from the bridge' }] });
      await s.submit('I look around.');
      const sela = s.story.world.people.sela!;
      expect([change, sela.met]).toEqual([change, true]);
      expect(here(h)).not.toContain('sela');
      expect(s.scene.visitors?.sela).toBeUndefined(); // not carried into a scene she is not in
    }
  });

  it('shows the scribe the id of someone in the scene however the tag was written, and any other tag as the model wrote it', async () => {
    const h = harness();
    const you = h.session.story.protagonist.name;
    // "Oren" is the first name of Oren Hask, who is elsewhere: a stranger's line, which brings nobody in.
    // Mirall Quillhaven is made for the scene, and gone by the time the scribe reads it.
    h.narrator.push(`@Oren (shyly): "You are the courier everyone talks about."\n\n@Mira: "Ignore him."\n\n@Lantern seller: "Two coppers a lamp."\n\n@mirall_quillhaven: "A word, courier."\n\n@${you}: "I am listening."\n===\ntime: 30\nend: scene`);
    await h.session.submit('I look around.');
    const text = scribeText(h);
    expect(text).toContain('Oren: "You are the courier everyone talks about."');
    expect(text).toContain('mira: "Ignore him."');
    expect(text).toContain('lantern_seller: "Two coppers a lamp."');
    expect(text).toContain('mirall_quillhaven: "A word, courier."');
    expect(text).toContain('you: "I am listening."');
    expect(text).not.toContain('hask:');
  });

  it('describes someone in full on arrival when the scene broke on the reply that brought them in, and only once', async () => {
    const h = harness();
    const s = h.session;
    const home = s.story.world.people.sela!.placeId;
    s.story.world.people.sela!.appearance = BURN;
    h.narrator.push('@sela (out of breath): "There you are. Come to the mill."\n===\ntime: 30\nend: scene');
    await s.submit('I look around.');
    expect(s.scene.turns).toEqual([]); // the next scene, not played yet: its packet is never sent
    await s.travel(home);
    expect(s.scene.placeId).toBe(home);
    expect(s.scene.packet).toContain('burn scar');
    // Described once: the next scene there has her in a few words.
    h.narrator.push('The mill falls quiet.\n===\ntime: 30\nend: scene');
    await s.submit('I wait.');
    expect(s.scene.placeId).toBe(home);
    expect(here(h)).toContain('sela');
    expect(s.scene.packet).not.toContain('burn scar');
  });

  it('describes someone in full at the next meeting when the scribe saw them go home as the scene ended', async () => {
    const h = harness();
    const s = h.session;
    const market = s.scene.placeId;
    const home = s.story.world.people.sela!.placeId;
    s.story.world.people.sela!.appearance = BURN;
    h.narrator.push('@sela (out of breath): "I cannot stay. The mill."\n===\ntime: 30\nend: scene');
    h.scribe.push({ ...SCRIBE, people: [{ who: 'sela', change: 'moved', to: home, why: 'went home to the mill' }] });
    await s.submit('I look around.');
    expect(here(h)).not.toContain('sela');
    // Elsewhere first: nothing to tell about her there.
    await s.travel('guild_house');
    await s.travel(market);
    expect(h.requests.some((r) => JSON.stringify(r.params).includes('burn scar'))).toBe(false);
    await s.travel(home);
    expect(s.scene.placeId).toBe(home);
    expect(s.scene.packet).toContain('burn scar');
  });

  it('keeps someone made for the scene through a cut for length wherever the scribe put them, and lets them go at its real end', async () => {
    for (const change of ['moved', 'died'] as const) {
      const h = harness();
      const s = h.session;
      h.narrator.push('@mirall_quillhaven: "You came in person. Good. Sit."\n===\ntime: 1');
      await s.submit('I look around.');
      const mirall = says(h)[0]!.who;
      const long = 'The rain runs down the shutters and the lamps of the market burn low while the stalls are packed away for the night. '.repeat(220);
      h.narrator.push(`${long.trim()}\n\n@mirall_quillhaven: "So. Will you take the job or not?"\n===\ntime: 1`);
      h.scribe.push({ ...SCRIBE, people: [{ who: mirall, change, to: change === 'moved' ? 'guild_house' : null, why: 'gone' }] });
      const n = s.scene.n;
      await s.submit('Ask what the job is.', mirall);
      expect(s.scene.n).toBe(n + 1);
      expect([change, s.scene.visitors?.[mirall]]).toEqual([change, { from: 'nowhere', carried: true, made: true }]);
      h.narrator.push('The day ends.\n===\ntime: 400\nend: scene');
      await s.submit('I rest.');
      expect([change, s.story.world.people[mirall]]).toEqual([change, undefined]);
    }
  });

  it('tells the narrator who someone is who came into the scene and is asked along at once', async () => {
    // Within the packet's eight cards' reach, and past it in a crowded market.
    for (const crowd of [[], ['Abel', 'Bram', 'Cora', 'Dunn']]) {
      const h = harness();
      const s = h.session;
      s.story.world.people.tobin!.inParty = false; // room in the party (two companions at this table)
      addLocals(h, crowd);
      h.narrator.push('@lise: "There you are. I closed the shop early to find you."\n===\ntime: 2');
      await s.submit('I look around.');
      expect(here(h)).toContain('lise');
      await s.submit('Lise, come with me.', 'lise');
      expect(s.story.world.people.lise!.inParty).toBe(true);
      expect([crowd.length, lastNote(h).split('card [lise] ').length]).toEqual([crowd.length, 2]); // her card, once
    }
  });

  it('describes someone in full when they come in after "met:" named them only in talk', async () => {
    const h = harness();
    const s = h.session;
    s.story.world.people.sela!.appearance = BURN;
    h.narrator.push('@mira: "We should go and see Sela at the mill tomorrow."\n===\ntime: 1\nmet: sela');
    await s.submit('I listen.');
    expect(here(h)).not.toContain('sela');
    h.narrator.push('Sela waves from the mill road and comes over.\n===\ntime: 1\nmet: sela');
    await s.submit('I wave back.');
    expect(here(h)).toContain('sela');
    await s.submit('I nod to her.');
    expect(lastNote(h)).toContain('burn scar');
  });

  it('gives the last word of a foe beaten this turn to them, without bringing them back or making a stranger', async () => {
    const h = harness();
    const s = h.session;
    const knifeman = s.story.world.people.knifeman!;
    knifeman.placeId = s.scene.placeId;
    knifeman.fight = { ...knifeman.fight!, hp: 1, armor: 0, skill: 0, fights: true };
    s.scene.cast.push('knifeman');
    const before = Object.keys(s.story.world.people).length;
    h.referee.push(KILL('knifeman'));
    h.narrator.push('Your blow lands and he goes down.\n\n@knifeman (with his last breath): "Curse you."\n===\ntime: 1');
    await s.submit('I attack the knifeman.');
    expect(s.story.world.people.knifeman!.away).toBeDefined(); // beaten before the narrator told it
    expect(says(h).map((b) => [b.who, b.name])).toEqual([['knifeman', knifeman.name]]);
    expect(Object.keys(s.story.world.people).length).toBe(before);
    expect(here(h)).not.toContain('knifeman');
  });

  it('leaves at their place whoever has a parting word as the protagonist sets off, and makes nobody on the way', async () => {
    const h = harness();
    const s = h.session;
    const market = s.scene.placeId;
    const before = Object.keys(s.story.world.people).length;
    h.narrator.push('You leave the market behind.\n\n@roth (calling after you): "Do not come back empty-handed."\n\n@Porter: "Mind the cart!"\n\nThe Guild House rises ahead.\n===\ntime: 1');
    await s.travel('guild_house');
    expect(s.scene.placeId).toBe('guild_house');
    expect(says(h).map((b) => b.who)).toEqual(['roth', '']);
    expect(s.story.world.people.roth!.placeId).toBe(market);
    expect(here(h)).not.toContain('roth');
    expect(Object.keys(s.story.world.people).length).toBe(before);
  });

  it('keeps a full card owed to someone the packet only listed, when a fight on the first turn shortens the cast', async () => {
    const h = harness();
    const s = h.session;
    const story = s.story;
    const market = s.scene.placeId;
    // A crowded market: four more locals, so that Sela, owed her full card, comes just past the packet's cards.
    addLocals(h, ['Abel', 'Bram', 'Cora', 'Dunn']);
    story.world.people.sela!.appearance = BURN;
    const kessa = story.world.people.kessa!;
    kessa.placeId = market;
    kessa.fight = { ...kessa.fight!, hp: 1, armor: 0, skill: 0, fights: true };
    h.narrator.push('@sela (out of breath): "There you are."\n===\ntime: 30\nend: scene');
    await s.submit('I look around.');
    expect(s.scene.cast.indexOf('sela')).toBe(8); // past the eight cards: under ALSO HERE
    expect(s.scene.packet).not.toContain('burn scar');
    // The first turn of the scene: Kessa, before her in the cast, is beaten at once.
    story.rng = fixedDice(6);
    h.referee.push(KILL('kessa'));
    await s.submit('I attack Warden Kessa.');
    expect(story.world.people.kessa!.away).toBeDefined();
    expect(story.world.people.sela!.cardOwed).toBe(true);
  });

  it('describes in full someone met for the first time past a crowded packet’s cards, with the first card that goes out for them', async () => {
    const locals = ['Abel', 'Bram', 'Cora', 'Dunn', 'Edda'];
    // A crowded market: five more locals, so that Sela, never met, comes just past the packet's cards when the
    // next scene opens there. That packet only names her, under ALSO HERE, and she is met from then on.
    const crowded = async () => {
      const h = harness();
      const s = h.session;
      addLocals(h, locals);
      Object.assign(s.story.world.people.sela!, { placeId: s.scene.placeId, appearance: BURN });
      h.narrator.push('The lamps are lit along the market.\n===\ntime: 30\nend: scene');
      await s.submit('I wait.');
      expect(s.scene.cast.indexOf('sela')).toBe(8); // past the eight cards
      expect(s.scene.packet).toContain('\nALSO HERE [sela] ');
      expect(s.scene.packet).not.toContain('burn scar');
      expect(s.story.world.people.sela!.met).toBe(true);
      return h;
    };
    // The locals go home and the scene ends: in the next one she is among the packet's cards.
    const thinned = async (h: H) => {
      for (const n of locals) h.session.story.world.people[n.toLowerCase()]!.placeId = 'old_mill';
      h.narrator.push('The stallholders pack up and go.\n===\ntime: 30\nend: scene');
      await h.session.submit('I wait.');
      expect(h.session.scene.packet).toContain('\n[sela] ');
      return h.session.scene.packet;
    };
    // The player names her: the card that names her is the full one, and only that one.
    const a = await crowded();
    await a.session.submit('I ask Sela what she wants.');
    expect(lastNote(a)).toContain('card [sela] ');
    expect(lastNote(a)).toContain('burn scar');
    expect(await thinned(a)).not.toContain('burn scar');
    // Nobody names her: the next packet that gives her a card describes her in full.
    const b = await crowded();
    expect(await thinned(b)).toContain('burn scar');
  });

  it('gives someone the packet only listed their card when named, after a fight took someone ahead of them out of the cast', async () => {
    const h = harness();
    const s = h.session;
    const story = s.story;
    const market = s.scene.placeId;
    // A crowded market with Warden Kessa in it: Sela, never met, comes just past the packet's cards when the next scene opens.
    addLocals(h, ['Abel', 'Bram', 'Cora', 'Dunn']);
    Object.assign(story.world.people.sela!, { placeId: market, appearance: BURN });
    const kessa = story.world.people.kessa!;
    kessa.placeId = market;
    kessa.fight = { ...kessa.fight!, hp: 1, armor: 0, skill: 0, fights: true };
    h.narrator.push('The lamps are lit along the market.\n===\ntime: 30\nend: scene');
    await s.submit('I wait.');
    const n = s.scene.n;
    expect(s.scene.cast.indexOf('sela')).toBe(8); // past the eight cards: under ALSO HERE
    // Kessa, ahead of her in the cast, is beaten at once: Sela is now among the cast's first eight, still without a card.
    story.rng = fixedDice(6);
    h.referee.push(KILL('kessa'));
    await s.submit('I attack Warden Kessa.');
    expect([s.scene.n, s.scene.cast.indexOf('sela')]).toEqual([n, 7]);
    // Named, she is given her card, in full (never described), once; someone the packet carded is not given theirs again.
    await s.submit('I ask Sela what she wants, and Mira what she makes of her.');
    expect(lastNote(h)).toContain('card [sela] ');
    expect(lastNote(h)).toContain('burn scar');
    expect(lastNote(h)).not.toContain('card [mira] ');
    expect(story.world.people.sela!.cardOwed).toBeUndefined();
    await s.submit('I ask Sela about the lens.');
    expect(lastNote(h)).not.toContain('card [sela] ');
    const sent = JSON.stringify(h.requests.filter((r) => r.role === 'narrator').at(-1)!.params);
    expect(sent.split('card [sela] ').length - 1).toBe(1); // the first is still in front of the narrator
  });

  it('lists someone made for the scene without empty parts', async () => {
    const h = harness();
    const s = h.session;
    h.narrator.push('@Porter: "Mind your step, courier."\n===\ntime: 1');
    await s.submit('I look around.');
    const id = `porter__${s.scene.id}`;
    await s.submit('I ask the porter the way.', id);
    const referee = JSON.stringify(h.requests.filter((r) => r.role === 'referee').at(-1)!.params);
    expect(referee).toContain(`[${id}] Porter`);
    expect(referee).not.toContain('Porter ()');
    expect(personCard(s.story, s.story.world.people[id]!, s.scene)).toMatch(new RegExp(`^\\[${id}\\] Porter\\. No bond\\.`));
  });

  it('describes someone never met who is only named as it always did, wherever the scene is', async () => {
    const h = harness();
    const s = h.session;
    const story = s.story;
    const at = (placeId: string, daysAgo: number, text: string, actors: string[] = []): GameEvent => ({
      id: `e_${placeId}_${daysAgo}_${text.length}`, sceneId: 's1', clock: { ...story.clock, day: story.clock.day - daysAgo }, placeId, text,
      importance: 2, reach: 'local', actors, witnesses: ['sela'], told: [],
    });
    story.events.push(at(s.scene.placeId, 1, 'Mira bought a lens from Sela.', ['mira']), at('old_mill', 0, 'The mill wheel stopped for an hour.'), at('old_mill', 0, 'A crate of lenses came in cracked.'));
    const sela = story.world.people.sela!;
    expect(sela.met).toBe(false);
    // What she knows is chosen as for anyone met elsewhere, not as if she were about to be met here.
    const asAlways = personCard(story, sela, undefined, true);
    expect(personCard(story, sela, s.scene, true)).not.toBe(asAlways); // the scene would change it
    await s.submit('I ask Mira about Sela.');
    expect(lastNote(h)).toContain(`card ${asAlways}`);
  });

  it('undoes all of it with the telling: another take starts from the story as the engine left it', async () => {
    const h = harness();
    const s = h.session;
    const before = Object.keys(s.story.world.people).length;
    h.narrator.push('@porter: "Watch your step."\n\n@sela: "Courier!"\n===\ntime: 1');
    await s.submit('I look around.');
    expect(Object.keys(s.story.world.people).length).toBe(before + 1);
    h.narrator.push('Nobody speaks to you.\n===\ntime: 1');
    await s.anotherTake();
    expect(Object.keys(s.story.world.people).length).toBe(before);
    expect(here(h)).not.toContain('sela');
    expect(s.scene.visitors).toBeUndefined();
  });
});

describe('an open model', () => {
  it('has its speech written as prose read as spoken lines, the protagonist’s own words theirs', async () => {
    const h = harness({ models: OPEN });
    const s = h.session;
    h.narrator.push('You turn to Tobin. "Keep your voice down," you say. "What did you hear?"\n\nTobin looks around nervously. "The Watch is looking for a courier," he whispers.\n===\ntime: 1');
    await s.submit('Ask Tobin what he heard.', 'tobin');
    expect(says(h).map((b) => [b.who, b.name, b.manner, b.segs ?? [b.text]])).toEqual([
      ['you', s.story.protagonist.name, null, ['Keep your voice down. What did you hear?']],
      ['tobin', 'Tobin', 'whispers', ['The Watch is looking for a courier.']],
    ]);
  });

  it('has a bystander speaking in prose made a person for the scene, but never brings anyone in on a guess', async () => {
    const h = harness({ models: OPEN });
    const s = h.session;
    h.narrator.push('The porter sets down his load. "Watch your step, courier," he says.\n===\ntime: 1');
    await s.submit('I look around.');
    expect(says(h).map((b) => b.name)).toEqual(['Porter']);
    expect(here(h)).toContain(says(h)[0]!.who);
    // A reply that opens with "she", carried in from before it: a guess, which moves nobody.
    h.narrator.push('"Over here," she calls, waving from the mill road.\n===\ntime: 1');
    await s.submit('I look for Sela.', null);
    expect(here(h)).not.toContain('sela');
  });

  it('is reminded of the shape at the end of each request, and shown its own replies in that shape', async () => {
    const h = harness({ models: OPEN });
    const s = h.session;
    h.narrator.push('Mira shakes her head. "Too risky," she says.\n===\ntime: 1');
    await s.submit('Ask Mira what she thinks.', 'mira');
    expect(s.lastTurn!.shaped).toBe('Mira shakes her head.\n\n@mira: "Too risky."\n===\ntime: 1');
    await s.submit('I nod.');
    const msgs = h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages;
    expect(msgs.find((m) => m.role === 'assistant')!.content).toBe('Mira shakes her head.\n\n@mira: "Too risky."\n===\ntime: 1');
    const note = msgs.at(-1)!.content as string;
    expect(note).toMatch(/\nFORMAT: every line someone speaks aloud is a paragraph of its own.*Never write words for Aren that the player did not give/);
    expect(note).not.toContain('@you');
    // Never kept: the engine note stored with the turn has no reminder.
    expect(s.lastTurn!.engineNote).not.toContain('FORMAT:');
  });

  it('is not shown the protagonist’s words under a tag, nor a speaker it only guessed', async () => {
    const h = harness({ models: OPEN });
    const s = h.session;
    const reply = 'You turn to Tobin. "Keep your voice down," you say.\n\n"Over here," she calls from the stall.\n===\ntime: 1';
    h.narrator.push(reply);
    await s.submit('Tell Tobin to keep his voice down.');
    expect(s.lastTurn!.shaped).toBeUndefined(); // both paragraphs stay as written, so nothing to keep
  });

  it('is never shown words it gave the protagonist on its own, as a tagged line or as a bare one', async () => {
    const h = harness({ models: OPEN });
    const s = h.session;
    h.narrator.push('The fry cook leans over her counter.\n\n@fry_cook: "You lot asked about the Watch?"\n\n@you: "We didn\'t ask."\n===\ntime: 1');
    await s.submit('I keep my head down and listen in on the talk nearby.');
    expect(s.lastTurn!.shaped).toBeDefined();
    expect(s.lastTurn!.shaped).not.toContain('We didn');
    expect(s.lastTurn!.shaped).toContain('You lot asked about the Watch?');
  });

  it('is shown a reply that repeats itself as it came, rather than nothing', async () => {
    const h = harness({ models: OPEN });
    const s = h.session;
    const story = 'The Watchmen at the bridge end are going through couriers\' bags with weary efficiency.\n\n@mira (low): "They are checking couriers. We need to cross before the gates close."';
    h.narrator.push(`${story}\n===\ntime: 1`);
    await s.submit('I look around.');
    h.narrator.push(`${story}\n===\ntime: 1`);
    await s.submit('I wait.');
    await s.submit('I wait some more.');
    const replies = h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.filter((m) => m.role === 'assistant').map((m) => m.content as string);
    expect(replies).toHaveLength(2);
    for (const r of replies) expect(r).toContain('checking couriers');
  });

  it('never shows the narrator an example tag nobody has: a scene with no one named in it gets no made-up id', async () => {
    const h = harness({ models: OPEN });
    const s = h.session;
    for (const id of s.scene.cast) { const p = s.story.world.people[id]; if (p && p.count === 1 && p.tier !== 'extra' && !p.inParty) p.placeId = 'old_mill'; }
    for (const p of Object.values(s.story.world.people)) if (p.inParty) p.inParty = false, p.placeId = 'old_mill';
    s.scene.cast = s.scene.cast.filter((id) => s.story.world.people[id]?.placeId === s.scene.placeId);
    await s.submit('I look around.');
    const note = lastNote(h);
    expect(note).toContain('FORMAT:');
    expect(note).toContain('their id from the packet');
    expect(note).not.toMatch(/@person|@\w+_id/);
  });

  it('never takes the protagonist for the "she" of a reply because their line, kept before lines were marked, was the last one', async () => {
    const h = harness({ models: OPEN });
    const s = h.session;
    const old = { n: 0, input: '', to: null, clock: { ...s.story.clock }, userText: '', engineNote: '', reply: '', usage: [], cost: 0, suggestions: [], groups: [0], beats: [{ type: 'say', who: '', name: 'you', manner: null, text: 'I did.' }] };
    s.scene.turns.push(old as unknown as (typeof s.scene.turns)[number]);
    h.narrator.push('"Then go before the bells," she says, glancing at the gate.\n===\ntime: 1');
    await s.submit('I nod.');
    expect(says(h).map((b) => b.who)).not.toContain('you');
  });
});

describe('Claude', () => {
  it('is sent exactly what it wrote, with no reminder, and its prose is read as before', async () => {
    const h = harness();
    const s = h.session;
    const before = Object.keys(s.story.world.people).length;
    h.narrator.push('Mira shakes her head. "Too risky," she says.\n\nThe porter sets down his load. "Watch your step," he says.\n===\ntime: 1');
    await s.submit('Ask Mira what she thinks.', 'mira');
    expect(s.lastTurn!.shaped).toBeUndefined();
    expect(says(h)).toEqual([]);
    expect(Object.keys(s.story.world.people).length).toBe(before);
    await s.submit('I nod.');
    const msgs = h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages;
    expect(msgs.find((m) => m.role === 'assistant')!.content).toBe('Mira shakes her head. "Too risky," she says.\n\nThe porter sets down his load. "Watch your step," he says.\n===\ntime: 1');
    expect(JSON.stringify(msgs)).not.toContain('FORMAT:');
  });
});

describe('lines given to the wrong person, and tags left in narration (decision 127)', () => {
  /** The owner's scene (DeepSeek V4.1 Flash on Venice): Corin Corder, a carter of the world, lies in the road; his widow has no card yet. */
  const addCorin = (h: H, card: string) => {
    const { story, scene } = h.session;
    story.world.people.corin_corder = {
      ...structuredClone(story.world.people.roth!), id: 'corin_corder', name: 'Corin Corder', short: 'Corin', aliases: [], role: 'Carter', tier: 'recurring',
      card, look: 'broad, sunburnt, a carter’s leather apron', appearance: '', placeId: scene.placeId, met: true,
    };
    scene.cast.push('corin_corder');
  };
  const HE = 'A carter who hauls salt on the north road. He counts every coin twice.';
  const narrationOf = (h: H) => (h.session.lastTurn?.beats ?? []).filter((b) => b.type === 'narration').map((b) => (b as { text: string }).text);

  it('shows a woman’s first words, tagged with a man’s id, under the name she gives, and makes her someone to talk to', async () => {
    const h = harness({ models: OPEN });
    addCorin(h, HE);
    h.narrator.push('She looks down at the man in the ruts a long while.\n\n@corin_corder (quiet, cracked): "Mab. That\'s my name. He was Corin."\n===\ntime: 1');
    await h.session.submit('I ask her who he was.');
    const [line] = says(h);
    expect(line).toMatchObject({ name: 'Mab', manner: 'quiet, cracked' });
    expect(here(h)).toContain(line!.who);
    // The model is shown the line under her name from now on.
    expect(h.session.lastTurn!.shaped).toContain(`@${line!.who} (quiet, cracked): "Mab. That's my name. He was Corin."`);
    // And so is the scribe, which never records it as his.
    h.narrator.push('Night falls over the road.\n===\ntime: 30\nend: scene');
    await h.session.submit('I wait with her.');
    expect(scribeText(h)).toContain('Mab: "Mab. That\'s my name. He was Corin."');
    expect(scribeText(h)).not.toContain('corin_corder: "Mab');
  });

  it('is told whose the example tag is, and that narration has none', async () => {
    const h = harness({ models: OPEN });
    await h.session.submit('I look around.');
    expect(lastNote(h)).toMatch(/starts with the speaker's own tag, like @mira: "Words\." for Mira \(a plain label for anyone with no id\)\. Narration has no tag\./);
  });

  it('never gives a woman’s first words, written as prose, to the man who spoke last', async () => {
    const h = harness({ models: OPEN });
    addCorin(h, HE);
    const s = h.session;
    h.narrator.push('@corin_corder: "Stand where you are."\n===\ntime: 1');
    await s.submit('I look around.');
    h.narrator.push('She looks down at the man in the ruts a long while.\n\n"I knew him," she says, quiet, cracked.\n===\ntime: 1');
    await s.submit('I ask her who he was.');
    expect(says(h)).toEqual([]);
    expect(narrationOf(h).at(-1)).toBe('"I knew him," she says, quiet, cracked.');
  });

  it('shows such a line under the name it gives when nothing says whether he is a "he"', async () => {
    const h = harness({ models: OPEN });
    addCorin(h, 'A carter who hauls salt on the north road.');
    const s = h.session;
    h.narrator.push('@corin_corder: "Stand where you are."\n===\ntime: 1');
    await s.submit('I look around.');
    h.narrator.push('She looks down at the man in the ruts.\n\n"Mab. That\'s my name. He was Corin," she says, quiet, cracked.\n===\ntime: 1');
    await s.submit('I ask her name.');
    // Her "she" was only a guess, so nobody is made for it; the line is hers by name.
    expect(says(h).map((b) => [b.who, b.name])).toEqual([['', 'Mab']]);
  });

  it('shows narration a model opened with the player’s tag without it, names people tagged inside it, and is shown it so', async () => {
    const h = harness({ models: OPEN });
    h.narrator.push('@aren — you say it to Tobin and he steps in at once. You nod at @tobin, and @mira watches the gate.\n===\ntime: 1');
    await h.session.submit('I tell Tobin to keep watch.', 'tobin');
    const told = 'You say it to Tobin and he steps in at once. You nod at Tobin, and Mira watches the gate.';
    expect(narrationOf(h)).toEqual([told]);
    expect(h.session.lastTurn!.shaped).toBe(`${told}\n===\ntime: 1`);
    // An "@" that names nobody of the story is the story's own: a handle on a screen.
    h.narrator.push('The board by the door reads: posted by @nightowl99.\n===\ntime: 1');
    await h.session.submit('I read the board.');
    expect(narrationOf(h)).toEqual(['The board by the door reads: posted by @nightowl99.']);
  });
});
