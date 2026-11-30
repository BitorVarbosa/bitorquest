// Age, height, build and temperament (decision 104): the rules in src/game/details.ts, and every place
// that writes them before a story is played: the world builder, a place filled in, the start of a
// story, a world file and an older or imported story.
import { describe, expect, it } from 'vitest';
import { BUILD_STEPS, assemble, cleanStep, newDraft, type BuildInput, type StepId } from '../src/game/builder';
import { describe as describePerson, proposalFrom, startSeed, startingCompanions } from '../src/game/creation';
import {
  ADULT, AGE_MAX, HERO_KEY, ageEditProblem, ageIn, ageOf, ageOn, birthdayOffset, bodyOf, bornFor, cleanAge, cleanBuild, cleanTemperament,
  firstNumberIn, heightIn, heightLabel, isMinor, kindShown, looksYoung, loveToFriendship, minorNumberIn, parseHeight, saysMinorAge, setDetails, temperamentOf, tidyDetails,
} from '../src/game/details';
import { applyExpansion, cleanExpansion } from '../src/game/expand';
import { ARCHITECT_SYSTEM, CharacterOut, ExpandOut, PeopleOut, characterRequest, expandRequest, stepRequest, type StepOut } from '../src/game/llm/architect';
import { mockArchitect } from '../src/game/llm/mockArchitect';
import { jsonShape, mended, structured } from '../src/game/llm/openai';
import type { LlmRequest } from '../src/game/llm/transport';
import { upgrade } from '../src/game/save';
import { newStory } from '../src/game/story';
import type { Person, Story } from '../src/game/types';
import { checkWorld, creationRules } from '../src/game/world';
import { worldFromFile, worldToFile } from '../src/game/worldFile';
import { glassRoadSeed, lanternCoast, lanternCoastTemplate } from '../src/packs/lanternCoast';
import { BALANCED, builtHarness, demoTemplate } from './helpers';

const day = (d: number) => ({ clock: { day: d } });
const text = (req: LlmRequest): string => [
  ...(Array.isArray(req.params.system) ? req.params.system.map((b) => b.text) : [req.params.system ?? '']),
  ...req.params.messages.map((m) => (typeof m.content === 'string' ? m.content : m.content.map((b) => (b.type === 'text' ? b.text : '')).join(''))),
].join('\n');
/** A person of the sample world, with nothing of the new details on them. */
const someone = (over: Partial<Person> = {}): Person => {
  const p = structuredClone(lanternCoast.people.roth!);
  delete p.born; delete p.height; delete p.build; delete p.temperament;
  return Object.assign(p, over);
};

const INPUT: BuildInput = {
  source: { kind: 'description', text: 'A mining valley where the ore is running out.' },
  premise: 'A clerk of the Miners’ Lodge.', name: 'Robin',
  table: { style: 'adventure', powers: 'focus', companions: 2, romance: true, violence: 'moderate', leaveOut: '', language: 'en', narration: 'medium' },
};
/** The demo builder's steps before `step`, cleaned and kept as a build keeps them. */
function stepsBefore(step: StepId, input = INPUT): Partial<StepOut> {
  const done: Partial<StepOut> = {};
  for (const s of BUILD_STEPS) {
    if (s.id === step) break;
    (done as Record<string, unknown>)[s.id] = cleanStep(s.id, mockArchitect({ step: s.id, input, done }) as never, done, input).data;
  }
  return done;
}

describe('ages', () => {
  it('a birthday falls 91 to 273 days past a stated age, the same for the same key on every call', () => {
    const offsets = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const key = `person_${i}`;
      const o = birthdayOffset(key);
      expect(o).toBeGreaterThanOrEqual(91);
      expect(o).toBeLessThanOrEqual(273);
      expect(birthdayOffset(key)).toBe(o);
      offsets.add(o);
    }
    expect(offsets.size).toBeGreaterThan(100); // spread over the range, not one day for everyone
    expect(birthdayOffset(HERO_KEY)).toBe(birthdayOffset('you'));
  });

  it('an age given on a day reads the same three months either way, and one more a year on', () => {
    for (let i = 0; i < 300; i++) {
      const key = `k${i * 7919}`;
      const age = i % 101;
      for (const d of [1, 12, 400, -50]) {
        const born = bornFor(age, d, key);
        expect(Number.isInteger(born)).toBe(true);
        expect(ageOn(born, d)).toBe(age);
        expect(ageOn(born, d - 90)).toBe(age);
        expect(ageOn(born, d + 90)).toBe(age);
        expect(ageOn(born, d + 365)).toBe(age + 1);
      }
    }
    // A 17 never turns 18 the next day, whoever it is.
    for (const key of ['tobin', 'wren', 'mira', HERO_KEY]) expect(ageOn(bornFor(17, 30, key), 31)).toBe(17);
  });

  it('reads nothing from a birth day that is not a whole number, or a day before it, and never more than the most there is', () => {
    for (const bad of ['x', '-6000', Number.NaN, Infinity, 1.5, null, undefined, {}]) expect(ageOn(bad, 10)).toBeNull();
    expect(ageOn(20, 10)).toBeNull(); // not born yet
    expect(ageOn(10, 10)).toBe(0);
    expect(ageOn(-1e9, 1)).toBe(AGE_MAX);
    expect(ageOn(0, Number.NaN)).toBeNull();
  });

  it('the dead grow no older; a template counts from day 1; a group has no age', () => {
    const p = someone({ born: bornFor(30, 10, 'roth') });
    expect(ageOf(p)).toBe(30); // day 1, nine days before the age was given: the birthday is months away
    expect(ageOf(p, day(10))).toBe(30);
    expect(ageOf(p, day(10 + 3650))).toBe(40);
    p.away = { how: 'dead', why: 'killed by the wardens', day: 10 };
    expect(ageOf(p, day(10 + 3650))).toBe(30);
    p.away = { how: 'left', why: 'went upriver', day: 10 };
    expect(ageOf(p, day(10 + 3650))).toBe(40);
    expect(ageOf(someone(), day(10))).toBeNull();
    expect(ageOf({ born: bornFor(30, 10, 'x'), count: 4 }, day(10))).toBeNull();
    expect(isMinor(17)).toBe(true);
    expect(isMinor(ADULT)).toBe(false);
    expect(isMinor(null)).toBe(false);
  });

  it('cleans an age to whole years from 0 to the most there is, and reads the first number in words', () => {
    expect([16, 16.9, 0, 1000, 1001, -1, Number.NaN, Infinity, '16', null, undefined].map(cleanAge)).toEqual([16, 16, 0, 1000, null, null, null, null, null, null, null]);
    expect(['about 40', '17 years old', 'forty', '1,000 years', '1,5', '', 'aged 9.'].map(firstNumberIn)).toEqual([40, 17, null, 1000, 1.5, null, 9]);
  });

  it('reads an age out of a model’s words the younger way wherever they hedge', () => {
    const table: [string, number | null][] = [
      ['16', 16], ['about 40', 40], ['mid-30s', 30], ['16-17', 16], ['18+', 18], ['over 18', 18], ['at least 18', 18], ['0', 0],
      // Below the number: a year less, never 18 for someone who is not yet.
      ['under 18', 17], ['below 18', 17], ['almost 18', 17], ['nearly 18', 17], ['not yet 18', 17], ['<18', 17], ['18 or younger', 17],
      ['menos de 18', 17], ['quase 18', 17], ['menor de 18 anos', 17], ['Apparent age: under 18', 17],
      // The smallest number, whatever else is said.
      ['looks 25 but is 16', 16], ['1000 (looks 16)', 16], ['300 years (looks 16)', 16], ['1,000, looks 16', 16], ['34 (born 1990)', 34],
      // Thousands, with a comma or a point; more than the most there is is not an age.
      ['1,000 years', 1000], ['1.000 anos', 1000], ['2,000', null], ['born 1990', null],
      // Less than a year.
      ['6 months', 0], ['seis meses', 0], ['six months', 0], ['2 years and 6 months', 2],
      // In words, English and Portuguese, up to 99.
      ['sixteen', 16], ['Seventeen', 17], ['twenty-four', 24], ['twenty four', 24], ['forty', 40], ['in her thirties', 30], ['early twenties', 20],
      ['dezesseis', 16], ['dezasseis', 16], ['vinte e quatro', 24], ['vinte e um anos', 21], ['quinze ou dezesseis', 15], ['just shy of eighteen', 17],
      ['one year old', 1], ['um ano', 1],
      // Nothing that names no number, and never the small number of a large one.
      ['three hundred', null], ['trezentos', null], ['3 hundred', null], ['mil anos', null], ['a decade or two', null],
      ['teenager', null], ['late teens', null], ['unknown', null], ['', null],
      // "One" and "uma" that are not a number.
      ['no one knows', null], ['the old one', null], ['uma adolescente', null],
    ];
    for (const [words, age] of table) expect(ageIn(words), words).toBe(age);
  });

  it('takes only the numbers that are the age, so that an adult is never read as a child', () => {
    const table: [string, number | null][] = [
      // A number that counts something else, or measures it, is not the age.
      ['28, mother of 2', 28], ['Mother of 2, 28', 28], ['28, mãe de 2', 28], ['34, though she looks 10 years younger', 34], ['45 (5 years a widow)', 45],
      ['30, with 2 children', 30], ['2 children, 30', 30], ['about 30, 2nd son of the duke', 30], ['30 (5\'10")', 30], ['forty, father of three', 40],
      ['quarenta, pai de três', 40], ['28; her son is 5', 28], ['28, her daughter aged 5', 28], ['born in 1990, 34', 34],
      // …but a number after "of" is the age when it is the only one, and so is the start of a range.
      ['a girl of 16', 16], ['de 15 a 17 anos', 15], ['tem 16 anos', 16],
      // Every dash is a dash.
      ['twenty\u2013four', 24], ['twenty\u2014four', 24], ['16\u201317', 16],
      // Ranges and alternatives, and how old they look or really are: the younger.
      ['16 or 17', 16], ['between 15 and 17', 15], ['entre 15 e 17', 15], ['16 a 17 anos', 16],
      ['appears 16 (actually 300)', 16], ['looks 25 but is 16', 16], ['1000 (looks 16)', 16], ['300 years (looks 16)', 16],
      // Words for a teenager or a child with no number under 20 to go with them: unknown.
      ['late teens to early 20s', null], ['late teens or early twenties', null], ['300, looks like a child', null], ['19, a teen', 19], ['teenager, 16', 16],
      // Nearly there, or at most: a year less; an upper bound over 18 does not say they are an adult.
      ['18, possibly younger', 17], ['18, maybe younger', 17], ['about to turn 18', 17], ['turns 18 in 3 months', 17], ['going on 18', 17],
      ['8 days short of 18', 17], ['prestes a fazer 18', 17], ['ainda não tem 18', 17], ['almost 30', 29], ['under 18', 17], ['under 20', null],
      ['younger than 21', null], ['30 or younger', null], ['up to 18', 17], ['18 max', 17],
      // The same words about something else change nothing, except right at 18, where only a plain age is an adult's.
      ['18, almost always smiling', null], ['40, born under the old king', 40], ['16 years and 3 months', 16], ['over 18', 18], ['at least 18', 18],
      // The younger end of a range wherever it is written, and a bound after a range is the whole range's.
      ['17 or 16', 16], ['18 or 19, possibly younger', 17], ['between the ages of 15 and 17', 15],
      // More ways of saying the same: an age and its bound apart, a look, a number in quotes, a count or a unit after a hyphen or an adjective.
      ['under the age of 18', 17], ['30, but looks like a 16-year-old', 16], ['\'16\'', 16], ['“16”', 16], ['a 2-time widow, 40', 40],
      ['2 grown children, 30', 30], ['will be 18 in the spring', 17], ['faz 18 no mês que vem', 17], ['just under 20', 19],
    ];
    for (const [words, age] of table) expect(ageIn(words), words).toBe(age);
  });

  it('reads a hedge or a second age wherever it is written, and leaves out what only counts, measures or happened at an age', () => {
    const table: [string, number | null][] = [
      // Numbers in words and in digits together, in the order written.
      ['sixteen (looks 20)', 16], ['1000 (looks sixteen)', 16], ['thirty-two (mother of 2)', 32], ['forty, father of 3', 40], ['dezesseis (aparenta 20)', 16],
      ['two or three hundred years old', null], ['a thousand years old, looks twelve', 12],
      // Not reached yet, said after the number or another way.
      ['18 next month', 17], ['not 18 yet', 17], ['isn’t 18 yet', 17], ['she’ll be 18 next month', 17], ['18 (in a few weeks)', 17], ['soon 18', 17],
      ['fará 18 em breve', 17], ['não tem 18 ainda', 17], ['18 no mês que vem', 17], ['faz 18 mês que vem', 17], ['18 anos incompletos', 17],
      ['não chega aos 18', 17], ['17, will be 18 next month', 17],
      // At most, said after the number or another way.
      ['18 (could be younger)', 17], ['18, perhaps a bit younger', 17], ['18 and under', 17], ['18 at the most', 17], ['18, if that', 17],
      ['18 ou mais nova', 17], ['18 anos ou menos', 17], ['18 years old, possibly younger', 17], ['18 (looks younger)', 17], ['not older than 18', 17],
      ['abaixo dos 18', 17], ['<= 18', 17], ['U18', 17], ['sub-18', 17],
      // How old they look, really are or might be, after more words than before.
      ['Looks 20; real age 15', 15], ['300, physically 16', 16], ['1000 (in the body of a 16-year-old)', 16], ['18 (maybe 16)', 16], ['20, could be 16', 16],
      ['18? more like 15', 15], ['20, mas na real tem 16', 16], ['early 20s (but could be as young as 17)', 17], ['20, though she’s 15', 15],
      ['18, maybe 17', 17], ['looks 20, actually 15', 15], ['1000 (aparenta 16)', 16], ['25 (na verdade 16)', 16],
      // An adult's age that is only claimed says nothing; nor does one beside a child's that nothing explains.
      ['claims to be 18', null], ['18 (she says)', null], ['claims 19, actually 16', 16], ['An 18-year-old? No, 16', null],
      // An age at something, a stretch of years, someone else's, a place, a measure, a count: not the age.
      ['Married at 16, now 40', 40], ['knighted at 16, now 24', 24], ['Joined the guard at 15; 32 now', 32], ['casada aos 16, hoje com 40', 40],
      ['since age 14 at sea; 28', 28], ['widow for 5 years, 40', 40], ['married 2 years, 25', 25], ['10 years at court, 35', 35], ['viúva há 5 anos, 40', 40],
      ['her son is 12; she is 45', 45], ['a 12-year-old son, 40', 40], ['40, mother of a 12-year-old', 40], ['34 (her son, about 6, is beside her)', 34],
      ['Grade 12, 20', 20], ['year 3 student, 19', 19], ['2nd son of the duke, 30', 30], ['one of 3 sisters, 25', 25], ['1 of 3 heirs, 28', 28],
      ['5\'10, 30', 30], ['5 ft 10, 30', 30], ['Thirty-four, 5 ft 6', 34], ['5 ft 6 in tall, about 30', 30], ['about 1.70', null], ['1,70', null],
      ['veteran of 2 wars, 40', 40], ['30, 2 or 3 children', 30], ['Ageless, keeper of 7 keys', null], ['about 35, give or take 5 years', 35], ['35 ± 5', 35],
      ['28; looks like a 10 year veteran', 28], ['30, looks like a 5-star general', 30], ['two-faced, about forty', 40], ['in her 30\'s', 30],
      // Looking younger says nothing of an adult's age, and a child or a teenager who is someone else changes nothing.
      ['40, looks younger', 40], ['21, though she looks younger', 21], ['36, former child soldier', 36], ['45, has a teenage daughter', 45],
      ['50, a child of the war', 50], ['33, adolescent at heart', 33], ['28, the duke’s kid sister', 28],
    ];
    for (const [words, age] of table) expect(ageIn(words), words).toBe(age);
  });

  it('right at 18 or 19, takes an adult’s age only when it is written plainly', () => {
    const table: [string, number | null][] = [
      // Plain: years, a label, how it is seen, who it is, and words that say it is reached.
      ['18', 18], ['18 years old', 18], ['Age: 18', 18], ['Apparent age: 18', 18], ['18-20', 18], ['18 or 19', 18], ['18+', 18], ['18 or older', 18],
      ['just turned 18', 18], ['barely 18', 18], ['18 last month', 18], ['acabou de fazer 18', 18], ['fez 18 mês passado', 18], ['18 feitos', 18],
      ['tem 18 anos', 18], ['maior de idade, 18', 18], ['I’d say 18', 18], ['she is 18', 18], ['Looks 18', 18], ['eighteen', 18],
      // Anything else leaves 18 unsure, or under 18 when the words say it is not reached yet.
      ['about 18', null], ['18ish', null], ['18?', null], ['~18', null], ['18, though I am not sure', null], ['18, or so she says', null],
      ['18, according to her', null], ['18 (or so she claims)', null], ['Possibly underage, around 18', null], ['18 tomorrow', null],
      ['18, but could be younger', 17], ['approaching 18', 17], ['close to 18', 17], ['under-18', 17], ['perto dos 18', 17], ['chegando aos 18', 17],
      // At 19, only a word for younger or a claim does; 18 as the younger reading of an older age is the least they may be.
      ['19', 19], ['about 19', 19], ['19, a teen', 19], ['19, but could be younger', null], ['19 (or so she claims)', null], ['19?', null],
      ['19, possibly 18', 18], ['20, could be 18', 18],
      // More plain ways of saying 18, and more that are not: a margin that reaches under 18, a rough 18 even as the younger reading.
      ['18 years of age', 18], ['She’s 18', 18], ['Young adult, 18', 18], ['acabou de completar 18 anos', 18], ['Looks like 18', 18], ['≈18', null],
      ['19, plus or minus 2', null], ['18 ± 2', null], ['19 ± 2', null], ['1000 (looks about 18)', null], ['Elf, 120 years old, looks around 18', null],
      ['early 20s, maybe 18ish', null], ['20, maybe 18', 18], ['18 in spring', 17], ['18 in a year', 17], ['turned 18 in spring', 18],
      ['18 (young-looking)', null], ['18, looks young', null], ['18, parece jovem', null], ['like 18', null], ['A young woman of 18', 18],
      ['Looks like an 18-year-old', 18], ['uma jovem de 18 anos', 18], ['Jovem adulta, 18 anos', 18], ['41, ao lado da filha adolescente', 41],
      // Rules that keep a minor from passing for an adult, each pinned on its own.
      ['Looks 20. Is 16.', null], ['Early 20s, maybe 18?', null], ['19, though she looks younger', null], ['19, says her mother', null],
      // A dash between a number and a word is a pause.
      ['About 16—hard to say', 16], ['40—married at 16', 40], ['16—maybe younger', 15],
    ];
    for (const [words, age] of table) expect(ageIn(words), words).toBe(age);
  });

  it('takes another age said in more ways, and leaves out more that only counts, measures or is someone else’s', () => {
    const table: [string, number | null][] = [
      ['16-yo', 16], ['18 (looks like a 16-yo)', 16], ['"about 16"', 16], ['300 years old, 16 years in appearance', 16], ['18, though I’d peg her at 16', 16],
      ['20, though 16 is possible', 16], ['40, viúva faz 5 anos', 40], ['25, plus or minus 5', 25], ['Uns 30, mais ou menos 5', 30],
      ['Around 40 (her son looks about 12)', 40], ['35, 1m70', 35], ['40, eldest of 3', 40], ['28, a mais nova de 4', 28], ['50, grandmother of 5', 50],
      ['25, parece mais nova', 25], ['45, mother of a teen', 45], ['22, sixteen at heart', 22], ['45 (sixteen when she married)', 45],
      ['34, kids aged 5 and 7', 34], ['40 — son aged 12', 40], ['40 (and her 12-year-old)', 40], ['30, maybe 1 or 2 years older', 30],
      ['30, maybe 5 years older', 30], ['26 — 5 foot 2', 26], ['About 30, carrying a toddler of 2', 30],
    ];
    for (const [words, age] of table) expect(ageIn(words), words).toBe(age);
  });

  it('finds a number under 18 shaped like an age anywhere in a line, and nothing in a count or a measure', () => {
    for (const line of ['The girl looks about 16.', 'Female, 16', '16 or so', 'Probably 15, could be 16', '18 (could be 16)', 'Not quite 18', 'Up to 18',
      '16 | slight build', '16. Slight girl', 'Uns 16, por aí', 'How old they look in the picture: 16', '16F', '16 with youthful features',
      'Probably 16 given the school uniform', '16 seems likely', 'Idade aparente: 16 pelos traços', 'A girl of about 16 with braids', '16 slight girl']) {
      expect(minorNumberIn(line), line).toBe(true);
    }
    for (const line of ['Tall, broad, two swords on his back', '3 scars across his face', 'Alta, duas tranças, olhos verdes', 'Here are the 3 lines',
      'Woman, 3 earrings', 'Man holding 2 children', 'Description of person 1', 'about 40', '1,70 m', '5\'10', '3, maybe 4 scars', 'One of the two',
      'Late 30s, 3 visible tattoos', 'A rugged man, 5 o’clock shadow', 'Man, 1 eye', 'About 30, carrying a toddler of 2', 'About 35, the older of the 2']) {
      expect(minorNumberIn(line), line).toBe(false);
    }
  });

  it('knows the words for a child or a teenager, said of one person', () => {
    for (const words of ['a child', 'a kid', 'teen', 'late teens', 'a teenage girl', 'a teenager', 'an adolescent', 'adolescence', 'underage', 'under-age',
      'a preteen', 'a pre-teen', 'a tween', 'uma criança', 'uma adolescente', 'adolescência', 'menor de idade']) expect(looksYoung(words), words).toBe(true);
    // Not a plural that may be about others, nor words too many adults are described with, nor kid gloves.
    for (const words of ['a woman holding two children', 'kids', 'teenagers', 'adolescents', 'crianças', 'adolescentes', 'a boy', 'a girl', 'young',
      'a minor', 'menino', 'menina', 'jovem', 'kid gloves', 'between', '']) expect(looksYoung(words), words).toBe(false);
    // The Portuguese plural that goes with a face or features, a childlike face, and the words however they are composed.
    for (const words of ['Garota magra de traços adolescentes', 'Uma garota magra, de feições adolescentes, tranças e sardas.', 'Rosto e corpo ainda adolescentes',
      'rosto infantil', 'a childlike face', 'her teenage face', 'uma criança'.normalize('NFD'), 'a small girl with a child’s face', 'she has a child’s build',
      'with a teenager’s frame', 'in their late teens', 'A slight girl with a teen girl’s face', 'A lanky boy with teen acne', 'A slim girl with a slight teen figure',
      'The innkeeper’s teenage daughter, slight, with red braids', 'A teenage bride in a white veil', 'Filha adolescente do taverneiro, magra e sardenta',
      'a little girl in a sundress', 'a schoolgirl with braids', 'a toddler', 'uma garotinha', 'A slight girl of school age', 'her adolescent features',
      'his adolescent face', 'She still has her child’s face', 'a teen boy with a sullen teen slouch', 'not yet a teenager', 'more like a teenager']) {
      expect(looksYoung(words), words).toBe(true);
    }
    // Someone else, or a manner of speaking.
    for (const words of ['a tall woman holding a child', 'with a child', 'her child', 'a tall woman; her teenage son travels with her', 'mother of a child',
      'a former child soldier', 'her kid sister', 'a child of the war', 'a teen at heart', 'duas adolescentes', 'humor infantil', 'mother of a teen',
      'segurando uma criança', 'com uma criança no colo', 'seu filho adolescente', 'with a teen in tow', 'with two teens at her side',
      'a woman with a teen daughter', 'com a filha adolescente', 'a woman, a child in her arms', 'mulher de capa cinza, criança no colo',
      'a scout since she was a teenager', 'a burn scar from when she was a child', 'batedora desde adolescente', 'a woman in a schoolgirl uniform',
      'A woman holding a child close to her chest.', 'with a child clinging to her skirt', 'A woman holding a child\nA tall woman.',
      'her two teenage daughters stand beside her', 'Mother and teenage daughter', 'ao lado do filho adolescente', 'abraçada à filha adolescente',
      'reading a book to a little boy', 'pushing a toddler on a swing', 'nanny to a little girl', 'a schoolboy grin', 'a plaid schoolgirl skirt',
      'uniforme colegial', 'saia xadrez estilo colegial', 'de mãos dadas com uma menininha', 'an adult, not a teenager', 'clearly an adult, not a teen']) {
      expect(looksYoung(words), words).toBe(false);
    }
  });

  it('finds an age under 18 in years anywhere in words, whoever it is about', () => {
    for (const words of ['a slight 16-year-old girl', '15 years old', 'de 15 anos', 'aged 15', 'fifteen years of age', 'almost 18 years old', 'a one-year-old',
      'Age: 15', 'a 15 y.o. girl']) {
      expect(saysMinorAge(words), words).toBe(true);
    }
    // An adult's age, a number with no year word, a stretch of time, and someone they hold or are related to are not.
    for (const words of ['a 30-year-old', 'about 16', '3 scars', 'two swords', 'served for 3 years', '5 years ago', 'há 5 anos', 'three hundred years old',
      'a woman holding her 5-year-old', 'with a 12-year-old beside him', 'her 12-year-old daughter', 'Middle-aged\n2. Tall woman']) {
      expect(saysMinorAge(words), words).toBe(false);
    }
  });
});

describe('height, build and temperament', () => {
  it('reads a height in centimetres or metres, with a point or a comma, and never in feet', () => {
    const good: [unknown, number][] = [
      [162, 162], ['162', 162], ['162 cm', 162], ['162cm', 162], [1.62, 162], ['1.62', 162], ['1,62', 162], ['1,62 m', 162], ['1.62m', 162],
      [' 175 ', 175], [162.4, 162], [3, 300], [0.3, 30], [2.5, 250], ['30', 30], [500, 500],
    ];
    for (const [given, cm] of good) expect(parseHeight(given), String(given)).toBe(cm);
    for (const bad of ['5\'4"', '5 ft 4 in', '64 in', 'tall', '', '162 m', '1.62 cm', '-162', 29, 501, 4, -162, Number.NaN, Infinity, null, undefined, {}, [162]]) {
      expect(parseHeight(bad), String(bad)).toBeNull();
    }
    // In a model's words: the first height in them, by the same rules.
    expect(['about 1,62 m tall', '170cm', 'around 1.80 metres', '162 cm (5 ft 4 in)', 'She is 5\'4"', '5 ft 4 in', '64 inches', 'tall'].map(heightIn))
      .toEqual([162, 170, 180, 162, null, null, null, null]);
    // Metres and centimetres written together are never the metre alone.
    expect(['1m62', '1 m 62', '2m10', '1m 62cm', '1 metro e 62', '1m', '170 cm, or 1m62 in her boots'].map(heightIn)).toEqual([162, 162, 210, 162, 162, 100, 170]);
    expect(heightLabel(162, 'en')).toBe('1.62 m');
    expect(heightLabel(162, 'pt')).toBe('1,62 m');
    expect(heightLabel(70, 'en')).toBe('0.70 m');
  });

  it('keeps a build to a word or two on one line, cut where a word ends', () => {
    expect(cleanBuild('  broad-shouldered  ')).toBe('broad-shouldered');
    expect(cleanBuild('slight.')).toBe('slight');
    expect(cleanBuild('slight\nand quick')).toBe('slight and quick');
    expect(cleanBuild('very broad shouldered and heavy set')).toBe('very broad shouldered');
    expect(cleanBuild('x'.repeat(40))).toBe('x'.repeat(24));
    for (const bad of ['', '   ', '.', 42, null, undefined, ['slight']]) expect(cleanBuild(bad)).toBeNull();
  });

  it('keeps a temperament to four short words or phrases, none twice, from a list or a line', () => {
    expect(cleanTemperament(['proud', 'Proud', ' aloof ', 'quick to laugh', 'kind', 'brave'])).toEqual(['proud', 'aloof', 'quick to laugh', 'kind']);
    expect(cleanTemperament('proud; aloof\nkind, brave, shy')).toEqual(['proud', 'aloof', 'kind', 'brave']);
    expect(cleanTemperament([1, null, 'calm.', '- wry'])).toEqual(['calm', 'wry']);
    expect(cleanTemperament(['a very long phrase that goes on and on and on'])).toEqual(['a very long phrase that']);
    for (const bad of [42, null, undefined, '', ', ,', {}, []]) expect(cleanTemperament(bad)).toEqual([]);
    for (const w of cleanTemperament(['x'.repeat(60), 'y z '.repeat(30)])) expect(w.length).toBeLessThanOrEqual(24);
  });

  it('splits an item of a list as a line is split, and never leaves a phrase cut on a word that leads nowhere', () => {
    expect(cleanTemperament(['Quick to laugh, slow to forgive'])).toEqual(['Quick to laugh', 'slow to forgive']);
    expect(cleanTemperament(['proud', 'quick to anger, slow to forgive'])).toEqual(['proud', 'quick to anger', 'slow to forgive']);
    expect(cleanTemperament(['kind, if gruff', 'proud', 'loyal', 'sly'])).toEqual(['kind', 'if gruff', 'proud', 'loyal']);
    expect(cleanTemperament(['proud; aloof\nquick to laugh'])).toEqual(['proud', 'aloof', 'quick to laugh']);
    // Cut where a word ends, then without the words that only led into what was cut.
    expect(cleanTemperament(['fiercely loyal to friends'])).toEqual(['fiercely loyal']);
    expect(cleanTemperament(['generosa com todos os que conhece'])).toEqual(['generosa com todos']);
    expect(cleanTemperament(['the of and xxxxxxxxxxxxxxxxxxxxxxxxx'])).toEqual([]);
    // A short phrase is the player's or the model's own, and is left as it is.
    expect(cleanTemperament(['easy to'])).toEqual(['easy to']);
    // Cleaning what was cleaned changes nothing, and the words come back the same joined with commas and split again.
    const messy = [['Quick to laugh, slow to forgive', 'a very long phrase that goes on and on'], ['fiercely loyal to friends', 'proud'], 'kind, if gruff; sly\nloyal', ['- wry.', 'x'.repeat(40)]];
    for (const x of messy) {
      const once = cleanTemperament(x);
      expect(cleanTemperament(once), JSON.stringify(x)).toEqual(once);
      expect(cleanTemperament(once.join(', ')), JSON.stringify(x)).toEqual(once);
    }
  });

  it('leaves every temperament of the sample coast and the demo world as it is written', async () => {
    const people = [...Object.values(lanternCoast.people), ...Object.values((await demoTemplate()).world.people)].filter((p) => p.temperament);
    expect(people.length).toBeGreaterThan(15);
    for (const p of people) expect(cleanTemperament(p.temperament), p.id).toEqual(p.temperament);
  });

  it('reads whatever a file holds safely, and a group as having none', () => {
    const broken = { born: 'long ago', height: 'tall', build: 7, temperament: 'proud' } as unknown as Person;
    expect(bodyOf(broken, day(1))).toEqual({ age: null, height: null, build: null });
    expect(temperamentOf(broken)).toEqual([]);
    expect(temperamentOf({ temperament: [1, 'shy', 'Shy'] as unknown as string[] })).toEqual(['shy']);
    const sound = someone({ born: bornFor(30, 1, 'roth'), height: 185, build: 'heavy-set', temperament: ['dogged'] });
    expect(bodyOf(sound, day(1))).toEqual({ age: 30, height: 185, build: 'heavy-set' });
    expect(temperamentOf(sound)).toEqual(['dogged']);
    const group = { ...sound, count: 4 };
    expect(bodyOf(group, day(1))).toEqual({ age: null, height: null, build: null });
    expect(temperamentOf(group)).toEqual([]);
  });
});

describe('the bond kind that is shown', () => {
  it('a love is a friendship for anyone under 18, and in a story with no romance', () => {
    const on = { ...day(1), settings: { romance: true } };
    const off = { ...day(1), settings: { romance: false } };
    const young = someone({ kind: 'romance', born: bornFor(16, 1, 'roth') });
    const grown = someone({ kind: 'romance', born: bornFor(30, 1, 'roth') });
    const unknown = someone({ kind: 'romance' });
    expect(kindShown(on, young)).toBe('friendship');
    expect(kindShown(on, grown)).toBe('romance');
    expect(kindShown(on, unknown)).toBe('romance');
    expect(kindShown(off, grown)).toBe('friendship');
    expect(kindShown(off, someone({ kind: 'kinship' }))).toBe('kinship');
    expect(kindShown(on, someone({ kind: 'rivalry', born: bornFor(12, 1, 'roth') }))).toBe('rivalry');
    // Someone who died at 17 stays 17, however long the story goes on.
    const lost = someone({ kind: 'romance', born: bornFor(17, 1, 'roth'), away: { how: 'dead', why: 'drowned', day: 1 } });
    expect(kindShown({ ...day(5000), settings: { romance: true } }, lost)).toBe('friendship');
  });
});

describe('changing an age', () => {
  it('may change a known age but not remove it, never raises one under 18, and lets the protagonist be made at any age', () => {
    const REMOVED = 'A known age can be changed but not removed.';
    const RAISED = 'Ages under 18 cannot be raised: they grow older with the story.';
    expect(ageEditProblem(17, null, 'play', 'person')).toBe(REMOVED);
    expect(ageEditProblem(40, null, 'creation', 'hero')).toBe(REMOVED);
    expect(ageEditProblem(null, null, 'play', 'person')).toBeNull();
    expect(ageEditProblem(null, 5, 'play', 'person')).toBeNull(); // a first age, whatever it is
    expect(ageEditProblem(null, 40, 'play', 'hero')).toBeNull();
    expect(ageEditProblem(17, 18, 'play', 'person')).toBe(RAISED);
    expect(ageEditProblem(15, 16, 'creation', 'person')).toBe(RAISED); // a companion, before the story begins
    expect(ageEditProblem(17, 30, 'play', 'hero')).toBe(RAISED);
    expect(ageEditProblem(17, 30, 'creation', 'hero')).toBeNull();
    expect(ageEditProblem(17, 12, 'play', 'person')).toBeNull(); // lowering, always
    expect(ageEditProblem(30, 12, 'play', 'hero')).toBeNull();
    expect(ageEditProblem(30, 45, 'play', 'person')).toBeNull();
    expect(ageEditProblem(17, 17, 'play', 'person')).toBeNull();
  });

  it('puts details on cleaned, moves a birthday only when the age changes, and never leaves a null or a NaN', () => {
    const p = someone();
    setDetails(p, { age: 30, height: '1,85', build: '  heavy-set. ', temperament: 'dogged; by the book' }, 100, 'roth');
    expect(p.born).toBe(bornFor(30, 100, 'roth'));
    expect(ageOf(p, day(100))).toBe(30);
    expect(p).toMatchObject({ height: 185, build: 'heavy-set', temperament: ['dogged', 'by the book'] });
    // The same age again, months later, keeps the birthday where it was.
    const born = p.born;
    setDetails(p, { age: 30 }, 160, 'roth');
    expect(p.born).toBe(born);
    setDetails(p, { age: 31 }, 160, 'roth');
    expect(ageOf(p, day(160))).toBe(31);
    // Not given: left alone. Emptied: taken away.
    setDetails(p, {}, 160, 'roth');
    expect(p).toMatchObject({ height: 185, build: 'heavy-set' });
    setDetails(p, { age: null, height: null, build: '', temperament: [] }, 160, 'roth');
    for (const k of ['born', 'height', 'build', 'temperament'] as const) expect(k in p, k).toBe(false);
    setDetails(p, { age: Number.NaN, height: Number.NaN, build: '   ', temperament: ', ;' }, 160, 'roth');
    for (const k of ['born', 'height', 'build', 'temperament'] as const) expect(k in p, k).toBe(false);
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
    // For the dead, the age is the one they died at.
    p.away = { how: 'dead', why: 'killed', day: 50 };
    setDetails(p, { age: 40 }, 400, 'roth');
    expect(ageOf(p, day(400))).toBe(40);
    expect(ageOf(p, day(4000))).toBe(40);
    // A group keeps none of it.
    const group = someone({ count: 3, born: 5, height: 170, build: 'x', temperament: ['y'] });
    setDetails(group, { age: 30, height: 170 }, 1, 'g');
    for (const k of ['born', 'height', 'build', 'temperament'] as const) expect(k in group, k).toBe(false);
  });

  it('a love written for someone under 18 becomes a friendship, or every love does', () => {
    const world = { people: { a: someone({ id: 'a', kind: 'romance', born: bornFor(16, 1, 'a') }), b: someone({ id: 'b', kind: 'romance', born: bornFor(25, 1, 'b') }), c: someone({ id: 'c', kind: 'romance' }) } };
    expect(loveToFriendship(world, 1)).toBe(1);
    expect(Object.values(world.people).map((p) => p.kind)).toEqual(['friendship', 'romance', 'romance']);
    expect(loveToFriendship(world, 1, true)).toBe(2);
    expect(Object.values(world.people).every((p) => p.kind === 'friendship')).toBe(true);
  });

  it('holds what a file left to its shapes without refusing anything; a saved story keeps its lists for the readers', () => {
    const clean = { born: -7000.5, height: '1,70 m', build: 'lean.', temperament: 'proud, Proud, aloof' } as Record<string, unknown>;
    tidyDetails(clean, 'clean');
    expect(clean).toEqual({ born: -7001, height: 170, build: 'lean', temperament: ['proud', 'aloof'] });
    const junk = { born: 'x', height: 9999, build: 42, temperament: 7 } as Record<string, unknown>;
    tidyDetails(junk, 'clean');
    expect(junk).toEqual({});
    const kept = { temperament: ['a', 2] } as Record<string, unknown>;
    tidyDetails(kept, 'keep');
    expect(kept.temperament).toEqual(['a', 2]);
    const line = { temperament: 'a, b' } as Record<string, unknown>;
    tidyDetails(line, 'keep');
    expect('temperament' in line).toBe(false);
    const group = { count: 5, born: 1, height: 170, build: 'big', temperament: ['loud'] } as Record<string, unknown>;
    tidyDetails(group, 'clean');
    expect(group).toEqual({ count: 5 });
  });
});

describe('what the world builder is asked for', () => {
  it('age, height, build and temperament before the looks and the card, as numbers that may be null and never with a range', () => {
    const keys = Object.keys(PeopleOut.shape.people.element.shape);
    for (const k of ['age', 'height_cm', 'build', 'temperament']) {
      expect(keys.indexOf(k)).toBeLessThan(keys.indexOf('card'));
      expect(keys.indexOf(k)).toBeLessThan(keys.indexOf('look'));
    }
    const person = (jsonShape(PeopleOut) as { properties: { people: { items: { properties: Record<string, Record<string, unknown>> } } } }).properties.people.items.properties;
    expect(person.age!.type).toEqual(['number', 'null']);
    expect(person.height_cm!.type).toEqual(['number', 'null']);
    expect(JSON.stringify(jsonShape(PeopleOut))).not.toMatch(/"(minimum|maximum|maxItems|exclusiveMinimum)"/);
    expect(String(person.bond!.description)).toContain('romance only for someone 18 or over');
    const hero = Object.keys(CharacterOut.shape);
    expect(hero.indexOf('age')).toBeLessThan(hero.indexOf('look'));
    expect(String((jsonShape(CharacterOut) as { properties: Record<string, { description?: string }> }).properties.age!.description)).toContain('18 or over unless the premise makes them younger');
  });

  it('asks a place filled in for its people’s ages now, as they are counted from that day, and the world for them as the story begins', () => {
    const ageField = (schema: typeof PeopleOut | typeof ExpandOut) => (jsonShape(schema) as { properties: { people: { items: { properties: { age: Record<string, unknown> } } } } }).properties.people.items.properties.age;
    expect(ageField(ExpandOut)).toEqual({ type: ['number', 'null'], description: 'Their age in whole years now, as the protagonist arrives; null only for a group or a being with no age.' });
    expect(ageField(PeopleOut)).toEqual({ type: ['number', 'null'], description: 'Their age in whole years when the story begins; null only for a group or a being with no age.' });
    expect(JSON.stringify(jsonShape(ExpandOut))).not.toMatch(/"(minimum|maximum|exclusiveMinimum)"|story begins/);
  });

  it('says once in each request that ages stay out of the words, and that romance is only between people 18 or over', async () => {
    expect(ARCHITECT_SYSTEM).toContain('Romance is only ever between people 18 or over, whatever the setting');
    expect(ARCHITECT_SYSTEM).not.toContain('Everyone in a romance is an adult');
    const done = stepsBefore('people');
    const people = text(stepRequest('people', INPUT, [], done, BALANCED));
    expect(people).toContain('No ages in years in any text: age has its own field.');
    expect(people).toContain('loves (18 or over)');
    expect(text(stepRequest('people', { ...INPUT, table: { ...INPUT.table, romance: false } }, [], done, BALANCED))).not.toContain('loves');
    const t = await demoTemplate();
    expect(text(characterRequest(t.world, { premise: 'A clerk.', name: 'Robin' }, 'champion', BALANCED))).toContain('No ages in years in any text');
    const h = await builtHarness();
    expect(text(expandRequest(h.session.story, 'stonewater', BALANCED))).toContain('For anyone under 18, say in their look whether they are a child or a teenager.');
  });
});

describe('the world builder', () => {
  it('keeps them in the answer’s terms, and puts ages on the world as birth days counted from day 1; a group has none', async () => {
    const done = stepsBefore('people');
    const kept = cleanStep('people', mockArchitect({ step: 'people', input: INPUT, done }) as StepOut['people'], done, INPUT).data;
    expect(kept.people.find((p) => p.id === 'bram')).toMatchObject({ age: 46, height_cm: 183, build: 'broad', temperament: ['steady', 'stubborn'] });
    const t = await demoTemplate();
    const { bram, wren, lodge_crews: crowd } = t.world.people;
    expect(ageOf(bram!)).toBe(46);
    expect(bram).toMatchObject({ born: bornFor(46, 1, 'bram'), height: 183, build: 'broad', temperament: ['steady', 'stubborn'] });
    expect(ageOf(wren!)).toBe(17);
    for (const k of ['born', 'height', 'build', 'temperament'] as const) expect(k in crowd!, k).toBe(false);
    expect(checkWorld(t.world)).toEqual([]);
    // No ages in their words.
    expect(JSON.stringify(t.world.people)).not.toMatch(/\b(seventeen|sixty)\b/i);
  });

  it('makes a love written for someone under 18, or whose age is not known, a friend, and says so', () => {
    const done = stepsBefore('people');
    const raw = mockArchitect({ step: 'people', input: INPUT, done }) as StepOut['people'];
    const ysolde = raw.people.find((p) => p.id === 'ysolde')!;
    expect(ysolde.bond).toBe('romance');
    // An adult's love is left as it was, with nothing to say.
    const adult = cleanStep('people', raw, done, INPUT);
    expect(adult.data.people.find((p) => p.id === 'ysolde')!.bond).toBe('romance');
    expect(adult.notes).toEqual([]);
    ysolde.age = 16;
    const { data, notes } = cleanStep('people', raw, done, INPUT);
    expect(data.people.find((p) => p.id === 'ysolde')!.bond).toBe('friendship');
    expect(notes).toContain('1 person written as a love was not known to be 18 or over; they are a friend instead.');
    raw.people.find((p) => p.id === 'tam')!.bond = 'romance';
    raw.people.find((p) => p.id === 'tam')!.age = 15;
    expect(cleanStep('people', raw, done, INPUT).notes).toContain('2 people written as loves were not known to be 18 or over; they are friends instead.');
    // An age left out could be any age: a love needs one known to be 18 or over.
    ysolde.age = null;
    const unknown = cleanStep('people', raw, done, INPUT);
    expect(unknown.data.people.find((p) => p.id === 'ysolde')!.bond).toBe('friendship');
    expect(unknown.notes).toContain('2 people written as loves were not known to be 18 or over; they are friends instead.');
  });

  it('reads a love’s age written in words the younger way, and holds the answer to the same rule', () => {
    const done = stepsBefore('people');
    const answer = mockArchitect({ step: 'people', input: INPUT, done }) as StepOut['people'];
    const plain = cleanStep('people', answer, done, INPUT).data;
    // As an open model not held to the schema may write it: a love "under 18".
    const loose = structuredClone(answer) as unknown as { people: Record<string, unknown>[] };
    const at = (id: string) => loose.people.find((p) => p.id === id)!;
    at('ysolde').age = 'under 18';
    const read = structured(JSON.stringify(loose), PeopleOut) as StepOut['people'];
    expect(read.people.find((p) => p.id === 'ysolde')!.age).toBe(17);
    const under = cleanStep('people', read, done, INPUT);
    expect(under.data.people.find((p) => p.id === 'ysolde')!.bond).toBe('friendship');
    expect(under.notes).toEqual(['1 person written as a love was not known to be 18 or over; they are a friend instead.']);
    // "Sixteen" is 16, and an age left out is not known: both loves are friends.
    at('ysolde').age = 'sixteen';
    Object.assign(at('tam'), { bond: 'romance' });
    delete at('tam').age;
    const mendedAnswer = mended(loose, jsonShape(PeopleOut) as never) as StepOut['people'];
    expect(PeopleOut.safeParse(mendedAnswer).success).toBe(true);
    expect([mendedAnswer.people.find((p) => p.id === 'ysolde')!.age, mendedAnswer.people.find((p) => p.id === 'tam')!.age]).toEqual([16, null]);
    const both = cleanStep('people', mendedAnswer, done, INPUT);
    expect(both.data.people.filter((p) => p.id === 'ysolde' || p.id === 'tam').map((p) => p.bond)).toEqual(['friendship', 'friendship']);
    expect(both.notes).toEqual(['2 people written as loves were not known to be 18 or over; they are friends instead.']);
    // Nobody else is touched, and the groups (who are nobody's love) are as they were.
    expect(both.data.people.filter((p) => p.id !== 'ysolde' && p.id !== 'tam')).toEqual(plain.people.filter((p) => p.id !== 'ysolde' && p.id !== 'tam'));
    expect(both.data.crowds).toEqual(plain.crowds);
    // The world put together from it has neither as a love.
    const draft = newDraft('w', INPUT, 0);
    Object.assign(draft.steps, done, { people: both.data });
    draft.steps.seeds = cleanStep('seeds', mockArchitect({ step: 'seeds', input: INPUT, done: draft.steps }) as never, draft.steps, INPUT).data;
    const world = assemble(draft);
    expect([world.people.ysolde!.kind, world.people.tam!.kind]).toEqual(['friendship', 'friendship']);
    expect([ageOf(world.people.ysolde!), ageOf(world.people.tam!)]).toEqual([16, null]);
    expect(checkWorld(world)).toEqual([]);
  });

  it('never reads a love’s other numbers for her age: "28, mother of 2" stays a love of 28', () => {
    const done = stepsBefore('people');
    const answer = mockArchitect({ step: 'people', input: INPUT, done }) as StepOut['people'];
    const loose = structuredClone(answer) as unknown as { people: Record<string, unknown>[] };
    loose.people.find((p) => p.id === 'ysolde')!.age = '28, mother of 2';
    const mendedAnswer = mended(loose, jsonShape(PeopleOut) as never) as StepOut['people'];
    expect(mendedAnswer.people.find((p) => p.id === 'ysolde')!.age).toBe(28);
    const kept = cleanStep('people', mendedAnswer, done, INPUT);
    expect(kept.data.people.find((p) => p.id === 'ysolde')).toMatchObject({ age: 28, bond: 'romance' });
    expect(kept.notes).toEqual([]);
    const draft = newDraft('w', INPUT, 0);
    Object.assign(draft.steps, done, { people: kept.data });
    draft.steps.seeds = cleanStep('seeds', mockArchitect({ step: 'seeds', input: INPUT, done: draft.steps }) as never, draft.steps, INPUT).data;
    const world = assemble(draft);
    expect(world.people.ysolde!.kind).toBe('romance');
    expect(ageOf(world.people.ysolde!)).toBe(28);
    expect(kindShown({ clock: { day: 1 }, settings: { romance: true } }, world.people.ysolde!)).toBe('romance');
    expect(checkWorld(world)).toEqual([]);
  });

  it('a draft kept before ages were asked for still makes a sound world, with nobody’s age known', () => {
    const draft = newDraft('old', INPUT, 0);
    Object.assign(draft.steps, stepsBefore('seeds'));
    draft.steps.seeds = cleanStep('seeds', mockArchitect({ step: 'seeds', input: INPUT, done: draft.steps }) as never, draft.steps, INPUT).data;
    for (const p of draft.steps.people!.people) for (const k of ['age', 'height_cm', 'build', 'temperament'] as const) delete (p as Record<string, unknown>)[k];
    const world = assemble(draft);
    expect(checkWorld(world)).toEqual([]);
    expect(Object.values(world.people).some((p) => p.born !== undefined || p.height !== undefined || p.build !== undefined || p.temperament !== undefined)).toBe(false);
  });

  it('the world’s check finds details out of shape', async () => {
    const w = structuredClone((await demoTemplate()).world);
    w.people.lodge_crews!.born = 5;
    w.people.bram!.born = 1.5;
    w.people.osk!.height = 1.58;
    w.people.pell!.build = 'thin.';
    w.people.sable!.temperament = [];
    expect(checkWorld(w)).toEqual([
      'the birth day of Bram Tolliver is not a whole number',
      'the height of Osk Marrow is not a whole number of centimetres from 30 to 500',
      'the temperament of Mistress Sable Hale is not a list of up to 4 short words',
      'the build of Pell Corrin is not a word or two',
      'Lodge crews are a group, and a group has no age, height, build or temperament',
    ].sort((a, b) => checkWorld(w).indexOf(a) - checkWorld(w).indexOf(b)));
  });
});

describe('a place filled in', () => {
  const answerFor = (world: Story['world'], id: string): ExpandOut => {
    const p = world.places[id]!;
    return mockArchitect({ step: 'expand', input: { ...INPUT, table: { ...INPUT.table, romance: true } }, done: {}, place: { id, name: p.name, kind: p.kind, taken: [...Object.keys(world.places), ...Object.keys(world.people)] } }) as ExpandOut;
  };

  it('counts its people’s ages from the day it is written, the same in every copy; a group has none; nobody under 18 is a love', async () => {
    const t = await demoTemplate();
    const w = structuredClone(t.world);
    const raw = answerFor(w, 'stonewater');
    raw.people[0]!.age = 15;
    raw.people[0]!.bond = 'romance';
    raw.people[1]!.bond = 'romance';
    const x = cleanExpansion(raw, w, 'stonewater', 400);
    expect(x.day).toBe(400);
    const [keeper, host] = x.people;
    expect(ageOf(keeper!, day(400))).toBe(15);
    expect(keeper!.kind).toBe('friendship');
    expect(ageOf(host!, day(400))).toBe(41);
    expect(host!.kind).toBe('romance');
    expect(host).toMatchObject({ height: 174, build: 'broad', temperament: ['canny', 'generous'] });
    const crowd = x.people.find((p) => p.count > 1)!;
    for (const k of ['born', 'height', 'build', 'temperament'] as const) expect(k in crowd, k).toBe(false);
    // Two copies of a story given the same expansion agree.
    const copy = structuredClone(t.world);
    applyExpansion(w, x);
    applyExpansion(copy, x);
    expect(copy.people[keeper!.id]).toEqual(w.people[keeper!.id]);
    expect(checkWorld(w)).toEqual([]);
  });

  it('reads ages written in words the younger way, and makes a love whose age is not known to be 18 or over a friend', async () => {
    const t = await demoTemplate();
    const w = structuredClone(t.world);
    const loose = structuredClone(answerFor(w, 'stonewater')) as unknown as { people: Record<string, unknown>[] };
    const [keeper, host, carter] = loose.people;
    // As an open model not held to the schema may write them.
    Object.assign(keeper!, { bond: 'romance', age: 'sixteen' });
    Object.assign(host!, { bond: 'romance' });
    delete host!.age;
    Object.assign(carter!, { bond: 'romance', age: 'twenty-nine' });
    const raw = mended(loose, jsonShape(ExpandOut) as never) as ExpandOut;
    expect(ExpandOut.safeParse(raw).success).toBe(true);
    const x = cleanExpansion(raw, w, 'stonewater', 400);
    const [k, h, c] = x.people;
    expect([ageOf(k!, day(400)), ageOf(h!, day(400)), ageOf(c!, day(400))]).toEqual([16, null, 29]);
    expect([k!.kind, h!.kind, c!.kind]).toEqual(['friendship', 'friendship', 'romance']);
    // The groups are as they were: nobody's love, and with none of the details.
    const plain = cleanExpansion(answerFor(structuredClone(t.world), 'stonewater'), structuredClone(t.world), 'stonewater', 400);
    expect(x.people.filter((p) => p.count > 1)).toEqual(plain.people.filter((p) => p.count > 1));
    applyExpansion(w, x);
    expect(checkWorld(w)).toEqual([]);
  });

  it('in a story, on the day it is reached, however late in the story that is', async () => {
    const h = await builtHarness();
    const s = h.session;
    await s.begin();
    s.story.clock.day = 400; // more than a year in: an age counted from day 1 would read a year too old by now
    await s.travel('stonewater');
    expect(s.blocker).toBeNull();
    const keeper = s.story.world.people.stonewater_keeper!;
    expect(ageOf(keeper, s.story)).toBe(52);
  });
});

describe('starting a story', () => {
  async function start(heroAge: number | null, table: Partial<BuildInput['table']> = {}) {
    const template = await demoTemplate({ companions: 2, romance: true, ...table });
    const answer = mockArchitect({ step: 'character', input: INPUT, done: {}, world: template.world }) as CharacterOut;
    const who = { ...proposalFrom(answer, creationRules(template.world), 'Robin'), age: heroAge };
    return { template, who };
  }

  it('needs the protagonist’s age, and keeps it as a birth day with their height and build', async () => {
    const { template, who } = await start(24);
    expect(proposalFrom(mockArchitect({ step: 'character', input: INPUT, done: {}, world: template.world }) as CharacterOut, creationRules(template.world), 'Robin'))
      .toMatchObject({ age: 24, height: 172, build: 'wiry' });
    const story = newStory(startSeed(template, { ...who, height: 181, build: 'lanky' }, { id: 's', seed: 1 }), 0);
    expect(story.protagonist).toMatchObject({ born: bornFor(24, 1, HERO_KEY), height: 181, build: 'lanky' });
    expect(ageOf(story.protagonist, story)).toBe(24);
    expect(story.settings.romance).toBe(true);
    expect(story.world.people.ysolde!.kind).toBe('romance');
    expect(() => startSeed(template, { ...who, age: null }, { id: 'x', seed: 1 })).toThrow(/cannot start a story: Give your character an age/);
    expect(() => startSeed(template, { draft: who.draft, carrying: [] }, { id: 'x', seed: 1 })).toThrow(/Give your character an age/);
    // A proposal that came back without one leaves it for the player to give.
    expect(proposalFrom({ ...(mockArchitect({ step: 'character', input: INPUT, done: {}, world: template.world }) as CharacterOut), age: null, height_cm: 9000, build: null }, creationRules(template.world), 'R'))
      .toMatchObject({ age: null, height: null, build: '' });
  });

  it('with a protagonist under 18, has no romance at all: the setting is off and every love is a friendship', async () => {
    const { template, who } = await start(15);
    expect(template.world.people.ysolde!.kind).toBe('romance');
    const seed = startSeed(template, who, { id: 's', seed: 1, settings: { romance: true } });
    expect(seed.settings.romance).toBe(false);
    expect(Object.values(seed.world.people).some((p) => p.kind === 'romance')).toBe(false);
    expect(seed.world.people.ysolde!.kind).toBe('friendship');
    expect(ageOf(seed.protagonist, day(1))).toBe(15);
    expect(template.world.people.ysolde!.kind).toBe('romance'); // the world in the library is not changed
  });

  it('with an adult protagonist, keeps romance, and makes a love written for someone under 18 a friendship', async () => {
    const { template, who } = await start(30);
    const t = structuredClone(template);
    t.world.people.wren!.kind = 'romance'; // seventeen
    const seed = startSeed(t, who, { id: 's', seed: 1 });
    expect(seed.settings.romance).toBe(true);
    expect(seed.world.people.wren!.kind).toBe('friendship');
    expect(seed.world.people.ysolde!.kind).toBe('romance');
  });

  it('puts the player’s age, height, build and temperament on starting companions, by the rules for an age', async () => {
    const { template, who } = await start(24);
    expect(startingCompanions(template).map((p) => p.id)).toEqual(['wren', 'ysolde']);
    const words = { look: '', appearance: '', card: '' };
    // Wren is seventeen: she cannot be made older, but she can be made younger, and the rest is put on either way.
    const raised = startSeed(template, { ...who, companions: { wren: { ...words, age: 25, height: 158, build: 'small', temperament: 'bold, quiet' } } }, { id: 's', seed: 1 });
    expect(ageOf(raised.world.people.wren!, day(1))).toBe(17);
    expect(raised.world.people.wren).toMatchObject({ height: 158, build: 'small', temperament: ['bold', 'quiet'] });
    const lowered = startSeed(template, { ...who, companions: { wren: { ...words, age: 15, build: '' } } }, { id: 's', seed: 1 });
    expect(ageOf(lowered.world.people.wren!, day(1))).toBe(15);
    expect('build' in lowered.world.people.wren!).toBe(false);
    // Ysolde made sixteen is nobody's love from then on.
    const young = startSeed(template, { ...who, companions: { ysolde: { ...words, age: 16 } } }, { id: 's', seed: 1 });
    expect(young.world.people.ysolde!.kind).toBe('friendship');
    expect(young.settings.romance).toBe(true);
    // describe() says why an age was left as it was.
    const wren = structuredClone(template.world.people.wren!);
    expect(describePerson(wren, { ...words, age: 30 })).toBe('Ages under 18 cannot be raised: they grow older with the story.');
    expect(describePerson(wren, { ...words, age: null })).toBe('A known age can be changed but not removed.');
    expect(ageOf(wren, day(1))).toBe(17);
    expect(describePerson(wren, { ...words, age: 16 })).toBeNull();
    expect(ageOf(wren, day(1))).toBe(16);
  });
});

describe('a world file and a saved story', () => {
  it('a world file has its details held to their shapes, and is not refused for them', async () => {
    const t = await demoTemplate();
    const file = JSON.parse(worldToFile(t, 0)) as { world: { world: { people: Record<string, Record<string, unknown>> } } };
    const people = file.world.world.people;
    Object.assign(people.bram!, { born: 'long ago', height: 9999, build: 42, temperament: 'steady, stubborn, Steady' });
    Object.assign(people.wren!, { height: '1,60 m', build: '  slight,\n quick  ', born: -6000.25 });
    Object.assign(people.lodge_crews!, { born: -20000, temperament: ['loud'] });
    const back = worldFromFile(JSON.stringify(file));
    const { bram, wren, lodge_crews: crowd } = back.world.people;
    for (const k of ['born', 'height', 'build'] as const) expect(k in bram!, k).toBe(false);
    expect(bram!.temperament).toEqual(['steady', 'stubborn']);
    expect(wren).toMatchObject({ height: 160, build: 'slight, quick', born: -6001 });
    for (const k of ['born', 'height', 'build', 'temperament'] as const) expect(k in crowd!, k).toBe(false);
    expect(checkWorld(back.world)).toEqual([]);
  });

  it('an older or imported story has its details held to their shapes before it is checked; a temperament list is left as it was', () => {
    const raw = JSON.parse(JSON.stringify(newStory(glassRoadSeed(), 0))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    Object.assign(raw.world.people.mira, { born: 'x', height: 1.7, build: ' lean. ' });
    raw.world.people.tobin.temperament = 'curious'; // not a list: dropped
    raw.world.people.roth.temperament = ['dogged', 7]; // a list: an undo record may point into it, so it stays, and readers filter it
    raw.world.people.crowd.born = 5; // a group
    Object.assign(raw.protagonist, { born: -7800.6, height: 'tall', build: '' });
    const { story } = upgrade(raw);
    const { mira, tobin, roth, crowd } = story.world.people;
    expect('born' in mira!).toBe(false);
    expect(mira).toMatchObject({ height: 170, build: 'lean' });
    expect('temperament' in tobin!).toBe(false);
    expect(roth!.temperament).toEqual(['dogged', 7]);
    expect(temperamentOf(roth!)).toEqual(['dogged']);
    expect('born' in crowd!).toBe(false);
    expect(story.protagonist.born).toBe(-7801);
    expect('height' in story.protagonist).toBe(false);
    expect('build' in story.protagonist).toBe(false);
  });
});

describe('the sample coast', () => {
  const AGES = { mira: 26, tobin: 16, roth: 47, kessa: 38, lise: 23, hask: 62, dace: 21, sela: 71 };

  it('has everyone at the age meant on day 1, and the same on day 12, when the Glass Road is picked up', () => {
    const t = lanternCoastTemplate();
    const known = Object.values(t.world.people).filter((p) => p.born !== undefined);
    expect(Object.fromEntries(known.map((p) => [p.id, ageOf(p, day(1))]))).toEqual(AGES);
    const story = newStory(glassRoadSeed(), 0);
    expect(story.clock.day).toBe(12);
    for (const [id, age] of Object.entries(AGES)) expect(ageOf(story.world.people[id]!, story), id).toBe(age);
    // Aren is 21: his sister two years older, Dace his age, as their words say.
    const aren = ageOf(story.protagonist, story)!;
    expect(aren).toBe(21);
    expect(ageOf(story.world.people.lise!, story)).toBe(aren + 2);
    expect(ageOf(story.world.people.dace!, story)).toBe(aren);
    expect(story.world.people.lise!.height).toBe(story.protagonist.height); // "your height"
    expect(Object.values(story.world.people).every((p) => p.count === 1 || (p.born === undefined && p.temperament === undefined))).toBe(true);
    expect(checkWorld(story.world)).toEqual([]);
  });

  it('keeps ages out of the words, and says nothing to a stranger of their own age or height', () => {
    const tobin = lanternCoast.people.tobin!;
    expect(`${tobin.look} ${tobin.card}`).not.toMatch(/sixteen/i);
    expect(tobin.look).toContain('teenager');
    const t = lanternCoastTemplate();
    for (const p of [t.world.people.lise!, t.world.people.dace!]) expect(`${p.look} ${p.card}`, p.id).not.toMatch(/\byou(r)?\b/i);
    expect(t.world.people.lise!.look).toContain('wax on her apron');
    expect(checkWorld(t.world)).toEqual([]);
  });
});
