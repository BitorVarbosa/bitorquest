// Speaker tags as open models write them: every one names the right person, the protagonist, or reads as a name.
import { describe, expect, it } from 'vitest';
import { humanizeTag, lineName, lineSpeaker, pronounIn, pronounOf, resolveSpeaker, selfNamed, shownName, speakerNamedIn, speechPronouns } from '../src/game/speakers';
import { newStory } from '../src/game/story';
import type { Person, Story } from '../src/game/types';
import { glassRoadSeed } from '../src/packs/lanternCoast';

function story(): Story {
  const s = newStory(glassRoadSeed(), 0);
  // Long names of the kind open models build worlds with: a patronymic world, where the last word is a parent's name.
  const base = s.world.people.mira!;
  const add = (p: Partial<Person> & Pick<Person, 'id' | 'name'>) => { s.world.people[p.id] = { ...structuredClone(base), inParty: false, pinned: false, short: p.name.split(' ')[0]!, aliases: [], role: 'Stranger', ...p }; };
  add({ id: 'keth_mor', name: 'Keth daughter of Mor', placeId: 'lantern_market' });
  add({ id: 'orm_drew', name: 'Orm son of Drew', short: 'Orm', placeId: 'old_mill' });
  add({ id: 'ordo_vane', name: 'Ordo Vane', short: 'Ordo', placeId: 'guild_house' });
  return s;
}

const MARKET = ['mira', 'tobin', 'roth', 'fry_cook', 'lantern_seller', 'keth_mor', 'crowd', 'watchmen'];
const who = (s: Story, tag: string, here: string[] = MARKET) => {
  const r = resolveSpeaker(s, tag, here);
  return r.kind === 'person' ? `${r.person.id}${r.strong ? '' : '~'}` : r.kind === 'you' ? 'YOU' : `label:${r.name}`;
};

describe('speaker tags', () => {
  it('finds people by id, by name, by the id written as words, and by their short name, wherever they are', () => {
    const s = story();
    expect(who(s, 'mira')).toBe('mira');
    expect(who(s, 'Mira')).toBe('mira');
    expect(who(s, 'Lantern seller')).toBe('lantern_seller');
    expect(who(s, 'Fry cook')).toBe('fry_cook');
    expect(who(s, 'Keth Mor')).toBe('keth_mor'); // the id written as words
    expect(who(s, 'Captain Roth')).toBe('roth');
    expect(who(s, 'roth')).toBe('roth');
    expect(who(s, 'ordo')).toBe('ordo_vane'); // the owner's phone: "ordo" in a bubble; a short name works from anywhere
    expect(who(s, 'Orm')).toBe('orm_drew');
  });

  it('finds people here by one word of their name, a group from one of its members, or their role, and only as a weak match', () => {
    const s = story();
    expect(who(s, 'keth')).toBe('keth_mor'); // the short name
    expect(who(s, 'watchman')).toBe('watchmen~');
    expect(who(s, 'Watchmen')).toBe('watchmen');
    expect(who(s, 'one of the watchmen')).toBe('watchmen~');
    expect(who(s, 'crowd member')).toBe('crowd~');
    expect(who(s, 'stall keeper')).toBe('fry_cook~'); // the Fry cook is a Stallholder
  });

  it('never brings in someone from elsewhere on a word of their name, a title, or a parent’s name', () => {
    const s = story();
    expect(who(s, 'drew')).toBe('label:Drew'); // Orm son of Drew is at the mill: the last word is his father
    expect(who(s, 'warden')).toBe('label:Warden'); // Warden Kessa is not here
    expect(who(s, 'watchman', ['mira'])).toBe('label:Watchman'); // no watchmen here
    // Oren Hask is in his office: his first name names the line (a weak match moves nobody), and makes no second Oren.
    expect(who(s, 'Oren', ['mira'])).toBe('hask~');
  });

  it('never takes a group or a bystander of the world elsewhere for a speaker who goes by the same word', () => {
    const s = story();
    // The crowd, the fry cook and the watchmen are somewhere else in this scene: these are other people.
    for (const tag of ['Watchmen', 'crowd', 'Market crowd', 'Fry cook', 'cook']) expect(who(s, tag, ['mira', 'tobin'])).toMatch(/^label:/);
  });

  it('reads tags that are words of the language’s own machinery as plain names', () => {
    const s = story();
    for (const tag of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) expect(who(s, tag)).toMatch(/^label:/);
  });

  it('matches a name whichever apostrophe it is written with', () => {
    const s = story();
    s.world.people.mira!.aliases = ['Ma’s girl'];
    expect(who(s, "Ma's girl")).toBe('mira');
  });

  it('knows the protagonist', () => {
    const s = story();
    expect(who(s, 'you')).toBe('YOU');
    expect(who(s, 'Aren')).toBe('YOU');
    expect(who(s, 'você')).toBe('YOU');
  });

  it('writes a tag that names nobody as a name', () => {
    const s = story();
    expect(who(s, 'mirall_quillhaven')).toBe('label:Mirall Quillhaven'); // the owner's first screenshot
    expect(who(s, 'woman')).toBe('label:Woman');
    expect(who(s, 'porter')).toBe('label:Porter');
    expect(who(s, 'guarda1')).toBe('label:Guarda 1');
    expect(who(s, 'Cart-man')).toBe('label:Cart-man');
  });

  it('humanises tags kept before tags were resolved, and leaves real names alone', () => {
    expect(humanizeTag('young_man')).toBe('Young Man');
    expect(humanizeTag('the old woman')).toBe('Old woman');
    expect(shownName('mirall_quillhaven')).toBe('Mirall Quillhaven');
    expect(shownName('ordo')).toBe('Ordo');
    expect(shownName('Lantern seller')).toBe('Lantern seller');
    expect(shownName('Mira')).toBe('Mira');
  });

  it('shows a line under the protagonist’s name, the person’s, or its tag made readable, old lines included', () => {
    expect(lineName({ who: 'you', name: 'Aren' }, 'Aren')).toBe('Aren');
    expect(lineName({ who: '', name: 'you' }, 'Aren')).toBe('Aren'); // kept before lines were resolved
    expect(lineName({ who: '', name: 'Aren' }, 'Aren')).toBe('Aren');
    expect(lineName({ who: '', name: 'mirall_quillhaven' }, 'Aren')).toBe('Mirall Quillhaven');
    expect(lineName({ who: 'mira', name: 'Mira' }, 'Aren')).toBe('Mira');
  });
});

describe('whose line it is (decision 127)', () => {
  /** The owner's scene: Corin Corder, a carter, lies in the road; his widow had no card when she first spoke. */
  const withCorin = (): Story => {
    const s = story();
    s.world.people.corin_corder = { ...structuredClone(s.world.people.roth!), id: 'corin_corder', name: 'Corin Corder', short: 'Corin', aliases: [], role: 'Carter', placeId: 'lantern_market' };
    return s;
  };
  const ROAD = [...MARKET, 'corin_corder'];

  it('knows "she" and "he" from a card and looks, when they say', () => {
    const s = story();
    expect(pronounOf(s.world.people.roth!)).toBe('he'); // "…in his glove"
    expect(pronounOf(s.world.people.kessa!)).toBe('she'); // "her hair pinned tight"
    expect(pronounOf(s.world.people.lantern_seller!)).toBe('she'); // "An old woman with a stall…"
    expect(pronounOf(s.world.people.mira!)).toBeNull(); // her card never says
    expect(pronounOf(s.world.people.watchmen!)).toBeNull(); // a group
    // Nouns are often about someone else; pronouns are nearly always the person's own.
    expect(pronounIn('He calls every woman "my lady".')).toBeNull();
    expect(pronounIn('Mab’s husband, a carter. He drinks.')).toBe('he');
    // Both, nearly as often: unknown, and a "she" or a "he" may be them.
    expect(pronounIn('Mab’s husband. He drinks, and she worries.')).toBeNull();
    expect(pronounIn('Ela cuida da loja sozinha desde que o marido morreu.')).toBe('she');
  });

  it('gives the reading of speech "she" and "he" under every name a person goes by, and never a name two people share unless both agree', () => {
    const s = withCorin();
    const map = speechPronouns(ROAD.map((id) => s.world.people[id]!));
    expect(map).toMatchObject({ roth: 'he', 'captain roth': 'he', 'corin corder': 'he', corin: 'he', 'lantern seller': 'she' });
    expect(map.mira).toBeUndefined();
    const twin = { ...structuredClone(s.world.people.kessa!), id: 'corin_vell', name: 'Corin Vell', short: 'Corin' };
    expect(speechPronouns([s.world.people.corin_corder!, twin]).corin).toBeUndefined();
  });

  it('reads the name a speaker gives themselves, only when it is beyond doubt', () => {
    expect(selfNamed('Mab. That\'s my name. He was Corin.')).toBe('Mab');
    expect(selfNamed('Yes, Mab. That\'s my name.')).toBe('Mab');
    expect(selfNamed('It\'s Mab. That\'s my name.')).toBe('Mab');
    expect(selfNamed('My name is Mab Corder.')).toBe('Mab Corder');
    expect(selfNamed('Name\'s Mab.')).toBe('Mab');
    expect(selfNamed('They call me Red.')).toBe('Red');
    expect(selfNamed('Meu nome é Ana de Sá.')).toBe('Ana de Sá');
    expect(selfNamed('Me chamo Ana.')).toBe('Ana');
    for (const no of ['Yes. That\'s my name.', 'I\'m Mab.', 'Call me Mab.', 'I\'m Fine, thank you.', 'He was Corin.', 'My name is not yours to know.']) expect(selfNamed(no)).toBeNull();
  });

  it('gives a line to the name its words give, only when they also speak of the tagged person as someone else', () => {
    const s = withCorin();
    const corin = s.world.people.corin_corder!;
    expect(speakerNamedIn('Mab. That\'s my name. He was Corin.', corin)).toBe('Mab');
    expect(speakerNamedIn('Mab. That\'s my name.', corin)).toBeNull(); // someone may give a false name
    expect(speakerNamedIn('He was Corin.', corin)).toBeNull(); // anyone may say a name
    expect(speakerNamedIn('Corin. That\'s my name, and Corin Corder is my father\'s.', corin)).toBeNull(); // his own
    // A label for a name nobody has; a person of the story for one they have.
    expect(lineSpeaker(s, 'corin_corder', 'Mab. That\'s my name. He was Corin.', ROAD)).toEqual({ kind: 'label', name: 'Mab' });
    expect(lineSpeaker(s, 'corin_corder', 'My name is Roth, and Corin knows it.', ROAD)).toMatchObject({ kind: 'person', person: { id: 'roth' } });
    expect(lineSpeaker(s, 'corin_corder', 'Stand where you are.', ROAD)).toMatchObject({ kind: 'person', person: { id: 'corin_corder' } });
    // Never the protagonist: their words are the player's.
    expect(lineSpeaker(s, 'corin_corder', 'My name is Aren. Corin knows it.', ROAD)).toEqual({ kind: 'label', name: 'Aren' });
  });
});
