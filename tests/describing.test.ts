// The fields a player describes someone in, as typed (app/describing.ts): what is read from them, what
// is refused before anything is pressed, what a picture's words do to them, and that what the screens
// hand the game is what the game expects.
import '../src/i18n/pt';
import { afterEach, describe, expect, it } from 'vitest';
import { blankDraft } from '../src/engine';
import { APPEARANCE_MAX, LOOK_MAX } from '../src/game/cards';
import { ageOf } from '../src/game/details';
import { startSeed } from '../src/game/creation';
import { pictureWords } from '../src/game/llm/requests';
import { creationRules } from '../src/game/world';
import { setLang } from '../src/i18n';
import {
  ageProblem, bodyWords, byHand, describeProblem, described, heightProblem, heroDescribed, heroForm, heroProblem, loweringNote, personForm,
  pictureHeld, temperamentProblem, temperamentSentence, typedAge, typedBody, typedHeight, waitProblem, withPicture, type DescribeForm,
} from '../src/app/describing';
import { lanternCoastTemplate } from '../src/packs/lanternCoast';
import { harness } from './helpers';

const form =(over: Partial<DescribeForm> = {}): DescribeForm => ({ look: '', appearance: '', card: '', age: '', height: '', build: '', temperament: '', ...over });
/** The form a picture's words gave, when they were not refused. */
const kept = (r: { form: DescribeForm } | { refused: string }): DescribeForm => {
  if (!('form' in r)) throw new Error(`refused: ${r.refused}`);
  return r.form;
};
const refusal = (name: string, age: number): string => `This picture looks like someone under 18, but ${name} is ${age}. Choose another picture, or describe them in your own words.`;
const askAge = (name: string): string => `This picture looks like someone under 18, so ${name} needs an age.`;
const stillYoung = (name: string, age: number): string =>
  `These words still call ${name} a child or a teenager, but ${name} is ${age}. Describe them without those words, or choose another picture.`;
const HEIGHT_FORMAT = 'Write the height in centimetres, such as 162, or in metres, such as 1.62.';
const HEIGHT_RANGE = 'Heights go from 30 cm to 5 m: above 3 m, write centimetres, such as 350.';

afterEach(() => setLang('en'));

describe('what is read from the fields', () => {
  it('reads an age as a whole number of years, and says when it is not one', () => {
    expect(typedAge('')).toBeNull();
    expect(typedAge('  ')).toBeNull();
    expect(typedAge(' 17 ')).toBe(17);
    expect(typedAge('0')).toBe(0);
    expect(typedAge('1000')).toBe(1000);
    for (const bad of ['1001', '17.5', '17,5', '-3', 'seventeen', '17 years', '1e2']) expect(typedAge(bad), bad).toBeUndefined();
  });

  it('reads a height in centimetres or metres, with either decimal mark, and nothing else', () => {
    expect(typedHeight('')).toBeNull();
    for (const ok of ['162', ' 162 ', '1.62', '1,62', '162 cm', '1,62 m', '162cm']) expect(typedHeight(ok), ok).toBe(162);
    for (const bad of ['5\'4"', '5 ft 4', '64 in', '20', '600', 'tall', '1,6,2']) expect(typedHeight(bad), bad).toBeUndefined();
    expect(typedBody({ age: 'x', height: '1,75', build: '  wiry  ' })).toEqual({ age: null, height: 175, build: 'wiry' });
  });

  it('says, in the interface language, what keeps an age from being kept', () => {
    expect(ageProblem('abc', null, 'play', 'person')).toBe('Write the age as a whole number of years.');
    // Being made, the protagonist must be given one, and may be given any.
    expect(ageProblem('', null, 'creation', 'hero', true)).toBe('Give your character an age.');
    expect(ageProblem('35', 16, 'creation', 'hero', true)).toBeNull();
    // Anyone else, before or during a story: a known age is never taken away, and never raised under 18.
    expect(ageProblem('', 30, 'play', 'person')).toBe('A known age can be changed but not removed.');
    expect(ageProblem('', null, 'play', 'person')).toBeNull();
    expect(ageProblem('25', 16, 'play', 'person')).toBe('Ages under 18 cannot be raised: they grow older with the story.');
    expect(ageProblem('17', 16, 'play', 'hero')).toBe('Ages under 18 cannot be raised: they grow older with the story.');
    expect(ageProblem('15', 16, 'play', 'person')).toBeNull();
    expect(ageProblem('40', 30, 'play', 'person')).toBeNull();
    expect(ageProblem('12', null, 'play', 'person')).toBeNull();
    setLang('pt');
    expect(ageProblem('25', 16, 'play', 'person')).toBe('Idades abaixo de 18 anos não podem ser aumentadas: elas avançam com a história.');
    expect(ageProblem('x', null, 'play', 'person')).toBe('Escreva a idade como um número inteiro de anos.');
  });

  it('refuses a fifth temperament word, or one too long, instead of dropping it unseen', () => {
    expect(temperamentProblem('')).toBeNull();
    expect(temperamentProblem('proud, aloof, quick to laugh, kind')).toBeNull();
    expect(temperamentProblem('proud; aloof\nquick to laugh.')).toBeNull();
    // The same word twice is kept once, so it is not a fifth.
    expect(temperamentProblem('proud, aloof, kind, sly, Proud')).toBeNull();
    expect(temperamentProblem('proud, aloof, kind, sly, loud')).toBe('Four at most, each a few words.');
    expect(temperamentProblem('quick to laugh at anything at all')).toBe('Four at most, each a few words.');
    expect(heightProblem('1,62')).toBeNull();
    expect(heightProblem('5 ft')).toBe('Write the height in centimetres, such as 162, or in metres, such as 1.62.');
  });

  it('gives the first problem in the order of the fields', () => {
    expect(describeProblem(form({ age: '25', height: 'tall', temperament: 'a, b, c, d, e' }), 16, 'Tobin')).toBe('Ages under 18 cannot be raised: they grow older with the story.');
    expect(describeProblem(form({ age: '15', height: 'tall', temperament: 'a, b, c, d, e' }), 16, 'Tobin')).toBe('Write the height in centimetres, such as 162, or in metres, such as 1.62.');
    expect(describeProblem(form({ age: '15', height: '1,50', temperament: 'a, b, c, d, e' }), 16, 'Tobin')).toBe('Four at most, each a few words.');
    expect(describeProblem(form({ age: '15', height: '1,50', temperament: 'a, b' }), 16, 'Tobin')).toBeNull();
    // The words of a picture that looks under 18 come after the age (whose rules come first) and before the height.
    expect(describeProblem(form({ age: '25', height: 'tall', seen: true }), 16, 'Tobin')).toBe('Ages under 18 cannot be raised: they grow older with the story.');
    expect(describeProblem(form({ age: '25', height: 'tall', seen: true }), 30, 'Tobin')).toBe(refusal('Tobin', 25));
    expect(heroProblem({ age: '', height: '', build: '' }, null, 'creation')).toBe('Give your character an age.');
    // In play a protagonist kept before ages existed may still be described without one.
    expect(heroProblem({ age: '', height: '', build: '' }, null, 'play')).toBeNull();
    expect(heroProblem({ age: '', height: '', build: '' }, 21, 'play')).toBe('A known age can be changed but not removed.');
  });

  it('tells a number that is only out of range its range, not how to write it', () => {
    // An ancient elf: a whole number of years already, past the oldest age.
    expect(ageProblem('1200', null, 'play', 'person')).toBe('Ages go up to 1000.');
    expect(ageProblem('9999', 30, 'play', 'person')).toBe('Ages go up to 1000.');
    expect(ageProblem('1000', null, 'play', 'person')).toBeNull();
    // A giant in metres past 3 (read as centimetres), a fairy, a tower: numbers written the way the field reads them.
    for (const out of ['3,5', '3.5', '25', '501', '0', '600 cm', '6 m']) expect(heightProblem(out), out).toBe(HEIGHT_RANGE);
    for (const ok of ['1,62', '350', '3,5 m', '30', '500', '3']) expect(heightProblem(ok), ok).toBeNull();
    // What is not such a number is still told how to write one.
    for (const bad of ['5 ft', 'tall', '1,6,2', '1,', '-3']) expect(heightProblem(bad), bad).toBe(HEIGHT_FORMAT);
    expect(ageProblem('17.5', null, 'play', 'person')).toBe('Write the age as a whole number of years.');
    setLang('pt');
    expect(ageProblem('1200', null, 'play', 'person')).toBe('A idade vai até 1000.');
    expect(heightProblem('3,5')).toBe('A altura vai de 30 cm a 5 m: acima de 3 m, escreva em centímetros, como 350.');
  });

  it('says nothing of a height while it is being typed, and judges it once the field is left', () => {
    // "16" on the way to "162", "1," on the way to "1,62": said nothing of while the field is being typed in.
    for (const part of ['16', '1,', '17']) {
      expect(heightProblem(part, true), part).toBeNull();
      expect(heightProblem(part), part).not.toBeNull();
    }
    const typing = form({ age: '26', height: '17', typingHeight: true });
    expect(describeProblem(typing, 26, 'Mira')).toBeNull();
    expect(describeProblem({ ...typing, typingHeight: false }, 26, 'Mira')).toBe(HEIGHT_RANGE);
    expect(describeProblem(form({ age: '26', height: '17' }), 26, 'Mira')).toBe(HEIGHT_RANGE);
    expect(heroProblem({ age: '21', height: '1,', build: '', typingHeight: true }, 21, 'play')).toBeNull();
    expect(heroProblem({ age: '21', height: '1,', build: '', typingHeight: false }, 21, 'play')).toBe(HEIGHT_FORMAT);
    // At creation the age is still needed, whatever the height.
    expect(heroProblem({ age: '', height: '1,', build: '', typingHeight: true }, null, 'creation')).toBe('Give your character an age.');
    // Whatever is being typed, a height that cannot be read is never handed to the game, nor is what the screen notes of the form.
    expect(described(typing)).not.toHaveProperty('height');
    expect(Object.keys(described({ ...typing, height: '1,70', seen: true }))).toEqual(['look', 'appearance', 'card', 'age', 'height', 'build', 'temperament']);
    expect(Object.keys(heroDescribed({ look: '', appearance: '', age: '21', height: '17', build: '', typingHeight: true }))).toEqual(['look', 'appearance', 'age', 'build']);
  });

  it('warns before an age is lowered under 18, as it can never be raised again', () => {
    const note = 'Check it now: an age under 18 cannot be raised afterwards.';
    expect(loweringNote('16', 26, 'play', 'person')).toBe(note);
    expect(loweringNote('15', 16, 'play', 'person')).toBe(note);
    expect(loweringNote(' 7 ', 17, 'play', 'person')).toBe(note);
    expect(loweringNote('16', 21, 'play', 'hero')).toBe(note);
    for (const [text, was] of [['20', 26], ['16', 16], ['17', 16], ['18', 30], ['', 26], ['x', 26]] as const) {
      expect(loweringNote(text, was, 'play', 'person'), `${was} to ${text}`).toBeNull();
    }
    // The protagonist being made may still be raised: nothing to warn of.
    expect(loweringNote('16', 21, 'creation', 'hero')).toBeNull();
    setLang('pt');
    expect(loweringNote('16', 26, 'play', 'person')).toBe('Confira bem: uma idade abaixo de 18 anos não pode ser aumentada depois.');
  });

  it('warns of a first age under 18 too, which can never be raised either', () => {
    const note = 'Check it now: an age under 18 cannot be raised afterwards.';
    // No age known before (as for everyone in a story kept before ages existed): the first one given.
    expect(loweringNote('7', null, 'play', 'person')).toBe(note);
    expect(loweringNote('17', null, 'play', 'hero')).toBe(note);
    for (const text of ['18', '40', '', 'x']) expect(loweringNote(text, null, 'play', 'person'), text).toBeNull();
    // The protagonist being made may still be raised.
    expect(loweringNote('16', null, 'creation', 'hero')).toBeNull();
    // An age a picture filled in for someone with no age is a first age like any other.
    const pell = kept(withPicture(form(), { age: 15, young: true, look: 'a slight girl', appearance: 'A slight girl in a red scarf.' }, null, 'Pell'));
    expect(loweringNote(pell.age, null, 'play', 'person')).toBe(note);
  });

  it('says why a dialog waits, by what holds it', async () => {
    expect(waitProblem({ busy: false, held: false, blocker: null })).toBeNull();
    expect(waitProblem({ busy: true, held: false, blocker: null })).toBe('Wait for the turn to finish.');
    // A turn that failed: waiting will not end it.
    const h = harness();
    const s = h.session;
    await s.submit('I look around.');
    expect(waitProblem(s)).toBeNull();
    h.narratorErrors.push(new Error('overloaded'));
    await s.submit('I wait.');
    expect(s.held).toBe(true);
    expect(waitProblem(s)).toBe('The last turn did not go through. Sort that out in the story first.');
    // The story opened in another window.
    s.holdElsewhere();
    expect(waitProblem(s)).toBe('This story is open in another window.');
    setLang('pt');
    expect(waitProblem(s)).toBe('Esta história está aberta em outra janela.');
    expect(waitProblem({ busy: true, held: false, blocker: null })).toBe('Espere o turno terminar.');
  });
});

describe('what a picture does to the fields', () => {
  // How the picture's answer is read (game/llm/requests.ts pictureWords): under 18 by the age it gave, or else by its words.
  const words = (age: number | null, young = age !== null && age < 18) => ({ age, young, look: 'a red scarf', appearance: 'A tall figure in a red scarf.' });
  const teen = { age: null, young: true, look: 'a slight teenager in a red scarf', appearance: 'A slight teenage girl in a red scarf, braids.' };

  it('is refused when it looks under 18 and the person is 18 or over, by the age typed or else the one kept', () => {
    expect(withPicture(form({ age: '26' }), words(12), 26, 'Mira')).toEqual({ refused: refusal('Mira', 26) });
    // The age typed counts first, even over one kept…
    expect(withPicture(form({ age: '25' }), words(15), null, 'Wren')).toEqual({ refused: refusal('Wren', 25) });
    // …and the one kept when the field was emptied or cannot be read.
    expect(withPicture(form({ age: '' }), words(15), 30, 'Roth')).toHaveProperty('refused');
    expect(withPicture(form({ age: 'old' }), words(15), 30, 'Roth')).toHaveProperty('refused');
    setLang('pt');
    expect(withPicture(form({ age: '26' }), words(12), 26, 'Mira')).toEqual({ refused: 'Esta imagem parece mostrar alguém com menos de 18 anos, mas Mira tem 26 anos. Escolha outra imagem ou descreva a pessoa com as suas palavras.' });
  });

  it('is refused for an adult when the answer gave no number but its words say a child or a teenager', () => {
    expect(withPicture(form({ age: '26' }), teen, 26, 'Mira')).toEqual({ refused: refusal('Mira', 26) });
    expect(withPicture(form(), teen, 26, 'Mira')).toEqual({ refused: refusal('Mira', 26) });
    // As the answer comes back from a model that wrote the age in words, or left it out.
    for (const answer of [
      'Apparent age: late teens\na slight girl in a red scarf\nA slight teenage girl with braids.',
      'Teenager\na slight girl in a red scarf\nA slight girl with braids.',
      'a slight girl in a red scarf\nA slight teenage girl with braids.',
    ]) expect(withPicture(form({ age: '26' }), pictureWords(answer, LOOK_MAX, APPEARANCE_MAX), 26, 'Mira'), answer).toHaveProperty('refused');
    // For someone whose age is not known, the words are put in, and no age is filled in: none was read.
    expect(withPicture(form(), teen, null, 'Pell')).toEqual({ form: form({ look: teen.look, appearance: teen.appearance, seen: true, picture: { look: teen.look, appearance: teen.appearance } }) });
    // An adult's answer with no number, and one with an adult's number, are put in as they are.
    expect(withPicture(form({ age: '26' }), pictureWords('Adult\na tall man in a grey coat\nA tall man in a grey coat.', LOOK_MAX, APPEARANCE_MAX), 26, 'Roth')).toHaveProperty('form');
    expect(withPicture(form({ age: '40' }), pictureWords('34\na tall man in a grey coat\nA tall man in a grey coat.', LOOK_MAX, APPEARANCE_MAX), 40, 'Roth')).toHaveProperty('form');
  });

  it('otherwise puts its words in, and fills an empty age with how old they look', () => {
    const empty = withPicture(form({ look: 'old look', appearance: 'Old words.' }), words(34), null, 'Pell');
    expect(empty).toEqual({ form: form({ look: 'a red scarf', appearance: 'A tall figure in a red scarf.', age: '34' }) });
    // A picture of a child for someone whose age is not known: their age is filled in, for the rules to take from there,
    // and the words are marked as a picture's that looks under 18, with what it wrote.
    expect(withPicture(form(), words(12), null, 'Pell')).toEqual({ form: form({
      look: 'a red scarf', appearance: 'A tall figure in a red scarf.', age: '12', seen: true, picture: { look: 'a red scarf', appearance: 'A tall figure in a red scarf.' },
    }) });
    // An age already typed is left as it is; so is a part the picture said nothing of, which is not recorded as its words.
    expect(withPicture(form({ age: '16', look: 'keep me' }), { age: 12, young: true, look: '', appearance: 'Small.' }, 16, 'Tobin')).toEqual({ form: form({
      age: '16', look: 'keep me', appearance: 'Small.', seen: true, picture: { look: '', appearance: 'Small.' },
    }) });
    expect(withPicture(form({ age: '26' }), words(30), 26, 'Mira')).toEqual({ form: form({ age: '26', look: 'a red scarf', appearance: 'A tall figure in a red scarf.' }) });
    // An answer that gave no age changes no age.
    expect(withPicture(form(), words(null), 40, 'Roth')).toEqual({ form: form({ look: 'a red scarf', appearance: 'A tall figure in a red scarf.' }) });
  });

  it('holds the age to the picture until the words are kept: raising it afterwards is refused', () => {
    // Someone whose age is not known: the picture fills in 15, and typing 25 over it is refused.
    const pell = kept(withPicture(form(), words(15), null, 'Pell'));
    expect(pell).toMatchObject({ age: '15', seen: true });
    expect(describeProblem(pell, null, 'Pell')).toBeNull();
    expect(describeProblem({ ...pell, age: '25' }, null, 'Pell')).toBe(refusal('Pell', 25));
    // Lowered to 16 for the picture, then raised back to 26: refused.
    const mira = kept(withPicture(form({ age: '16' }), words(15), 26, 'Mira'));
    expect(describeProblem(mira, 26, 'Mira')).toBeNull();
    expect(describeProblem({ ...mira, age: '26' }, 26, 'Mira')).toBe(refusal('Mira', 26));
    // So with an answer that gave no number: the words alone held it.
    expect(describeProblem({ ...kept(withPicture(form({ age: '16' }), teen, 26, 'Mira')), age: '26' }, 26, 'Mira')).toBe(refusal('Mira', 26));
    // Changing anything else does not lift it…
    expect(describeProblem({ ...mira, age: '26', height: '170', build: 'lean', card: 'A scout.', temperament: 'proud' }, 26, 'Mira')).toBe(refusal('Mira', 26));
    // …but another picture that does not look under 18 does,
    const again = kept(withPicture({ ...mira, age: '26' }, words(30), 26, 'Mira'));
    expect(again).not.toHaveProperty('seen');
    expect(again).not.toHaveProperty('picture');
    expect(describeProblem(again, 26, 'Mira')).toBeNull();
    // and so do the player's own words, once both the look and the description are theirs: one alone leaves the other the picture's.
    expect(describeProblem(byHand({ ...mira, age: '26' }, { look: 'a green hood' }), 26, 'Mira')).toBe(refusal('Mira', 26));
    expect(describeProblem(byHand({ ...mira, age: '26' }, { appearance: 'A tall woman in a green hood.' }), 26, 'Mira')).toBe(refusal('Mira', 26));
    expect(describeProblem(byHand(byHand({ ...mira, age: '26' }, { look: 'a green hood' }), { appearance: 'A tall woman in a green hood.' }), 26, 'Mira')).toBeNull();
    // Typing in them only puts the words in: the mark and the picture's words stay with the form.
    expect(byHand(mira, { look: 'a green hood' })).toEqual({ ...mira, look: 'a green hood' });
    // A picture that looks under 18 after one that did not marks the words again.
    expect(kept(withPicture({ ...again, age: '16' }, words(15), 26, 'Mira'))).toHaveProperty('seen', true);
  });

  it('holds while the words are still the picture’s, or still call them a child or a teenager', () => {
    // Pell's age is not known; the picture's words say teenage.
    const pell = kept(withPicture(form(), teen, null, 'Pell'));
    expect(pictureHeld(pell)).toBe(true);
    // Words added to the description: the look is still the picture's, and both still say teenage.
    const scarred = byHand(pell, { appearance: `${pell.appearance} A scar.` });
    expect(describeProblem({ ...scarred, age: '25' }, null, 'Pell')).toBe(refusal('Pell', 25));
    // Both rewritten, but still calling her a teenager, whoever wrote it: the player is told which words hold it.
    const stillTeen = byHand(byHand(pell, { look: 'a girl with a scar' }), { appearance: 'A teenager with a scar on her chin.' });
    expect(describeProblem({ ...stillTeen, age: '25' }, null, 'Pell')).toBe(stillYoung('Pell', 25));
    // A teenager who is someone else holds nothing.
    const mother = byHand(byHand(pell, { look: 'a tall woman in a green hood' }), { appearance: 'A tall woman; her teenage son travels with her.' });
    expect(pictureHeld(mother)).toBe(false);

    // A picture whose youth is only on its age line: the words themselves say nothing young.
    const answer = pictureWords('15\nA slight girl with braids\nFreckles.', LOOK_MAX, APPEARANCE_MAX);
    expect(answer).toMatchObject({ age: 15, young: true, look: 'A slight girl with braids', appearance: 'Freckles.' });
    const wren = kept(withPicture(form(), answer, null, 'Wren'));
    expect(wren).toMatchObject({ age: '15', seen: true, picture: { look: 'A slight girl with braids', appearance: 'Freckles.' } });
    // A letter typed and erased again in the description, then 25: still the picture's words.
    const typedOnce = byHand(wren, { appearance: 'Freckles.x' });
    const erased = byHand(typedOnce, { appearance: 'Freckles.' });
    expect(describeProblem({ ...erased, age: '25' }, null, 'Wren')).toBe(refusal('Wren', 25));
    // Nor do case, punctuation or spaces make them the player's own.
    const retyped = byHand(byHand(wren, { look: 'a slight girl, with  braids!' }), { appearance: 'freckles' });
    expect(describeProblem({ ...retyped, age: '25' }, null, 'Wren')).toBe(refusal('Wren', 25));
    // Only the description rewritten: the look is still the picture's.
    const half = byHand(wren, { appearance: 'A tall woman, broad in the shoulder, with a scar on her chin.' });
    expect(describeProblem({ ...half, age: '25' }, null, 'Wren')).toBe(refusal('Wren', 25));
    // Both touched up while the age the picture filled in stands, then raised: still the picture's words.
    const touched = byHand(byHand(wren, { look: 'A slight girl with braids, green eyes' }), { appearance: 'Freckles. She hums when she works.' });
    expect(describeProblem(touched, null, 'Wren')).toBeNull();
    expect(describeProblem({ ...touched, age: '25' }, null, 'Wren')).toBe(refusal('Wren', 25));
    // A word cut from each, or a letter added to each, changes nothing either.
    const trimmed = byHand(byHand(wren, { look: 'A girl with braids' }), { appearance: 'Freckles' });
    expect(describeProblem({ ...trimmed, age: '25' }, null, 'Wren')).toBe(refusal('Wren', 25));
    const lettered = byHand(byHand(wren, { look: 'A slight girl with braidss' }), { appearance: 'Frecklesy.' });
    expect(describeProblem({ ...lettered, age: '25' }, null, 'Wren')).toBe(refusal('Wren', 25));
    // Nor does cutting them down to their words: small words such as "with" never count.
    const keywords = byHand(byHand(wren, { look: 'slight girl, braids' }), { appearance: 'freckled' });
    expect(describeProblem({ ...keywords, age: '25' }, null, 'Wren')).toBe(refusal('Wren', 25));
    // A new look that shares only small words with the picture's is the player's own.
    const sharesSmall = byHand(byHand(wren, { look: 'a tall woman with a hood' }), { appearance: 'A scar on her chin.' });
    expect(pictureHeld(sharesSmall)).toBe(false);
    // Both rewritten in the player's own words, with nothing young in them: kept for 25.
    const own = byHand(half, { look: 'a tall woman in a green hood' });
    expect(pictureHeld(own)).toBe(false);
    expect(describeProblem({ ...own, age: '25' }, null, 'Wren')).toBeNull();
    // A later picture that does not look under 18 lifts it too, whatever the words were…
    const later = kept(withPicture({ ...erased, age: '25' }, words(30), null, 'Wren'));
    expect(pictureHeld(later)).toBe(false);
    expect(describeProblem(later, null, 'Wren')).toBeNull();
    // …but not for a part its answer left empty, where the earlier picture's words still are.
    const ageOnly = pictureWords('34', LOOK_MAX, APPEARANCE_MAX);
    expect(ageOnly).toMatchObject({ age: 34, young: false, look: '', appearance: '' });
    const nothingNew = kept(withPicture(erased, ageOnly, null, 'Wren'));
    expect(nothingNew).toMatchObject({ look: 'A slight girl with braids', appearance: 'Freckles.', seen: true });
    expect(describeProblem({ ...nothingNew, age: '25' }, null, 'Wren')).toBe(refusal('Wren', 25));
    const lookOnly = kept(withPicture(erased, { age: 30, young: false, look: 'a tall woman in a grey coat', appearance: '' }, null, 'Wren'));
    expect(lookOnly.picture).toEqual({ look: '', appearance: 'Freckles.' });
    expect(describeProblem({ ...lookOnly, age: '25' }, null, 'Wren')).toBe(refusal('Wren', 25));
    expect(describeProblem({ ...byHand(lookOnly, { appearance: 'Tall, in a grey coat.' }), age: '25' }, null, 'Wren')).toBeNull();

    // A part the picture left empty was never its words: the look kept from before is the player's.
    const tobin = kept(withPicture(form({ age: '16', look: 'a red cap' }), { age: 15, young: true, look: '', appearance: 'Small and slight.' }, 26, 'Tobin'));
    expect(tobin.picture).toEqual({ look: '', appearance: 'Small and slight.' });
    expect(describeProblem({ ...byHand(tobin, { appearance: 'A tall man with a red cap.' }), age: '26' }, 26, 'Tobin')).toBeNull();
    // Nor is an empty field the picture's, when the picture left that part empty too.
    const bare = kept(withPicture(form({ age: '16' }), { age: 15, young: true, look: '', appearance: 'Small and slight.' }, 26, 'Tobin'));
    expect(bare.look).toBe('');
    expect(describeProblem({ ...byHand(bare, { appearance: 'A tall man.' }), age: '26' }, 26, 'Tobin')).toBeNull();
    // Nothing of this is handed to the game.
    expect(Object.keys(described(pell))).toEqual(['look', 'appearance', 'card', 'age', 'height', 'build', 'temperament']);
  });

  it('never fills in an adult’s age from a picture that looks under 18', () => {
    // "18" over a look that calls her a teenager: young, so the 18 is not put in the field, and an age is asked for.
    const answer = pictureWords('18\nTeenage girl with braids\nA slender teenage girl with braids and a school bag.', LOOK_MAX, APPEARANCE_MAX);
    expect(answer).toMatchObject({ age: 18, young: true });
    const mira = kept(withPicture(form(), answer, null, 'Mira'));
    expect(mira).toMatchObject({ age: '', seen: true, look: 'Teenage girl with braids' });
    expect(describeProblem(mira, null, 'Mira')).toBe(askAge('Mira'));
    // An age under 18 it reads is filled in as before.
    expect(kept(withPicture(form(), pictureWords('16\nA slight girl\nFreckles.', LOOK_MAX, APPEARANCE_MAX), null, 'Wren')).age).toBe('16');
  });

  it('asks for an age before the words are kept for someone whose age is not known', () => {
    const pell = kept(withPicture(form(), teen, null, 'Pell'));
    expect(describeProblem(pell, null, 'Pell')).toBe(askAge('Pell'));
    // Under 18, kept as any other age (a friendship from then on, by the game); 18 or over, refused.
    expect(describeProblem({ ...pell, age: '15' }, null, 'Pell')).toBeNull();
    expect(describeProblem({ ...pell, age: '25' }, null, 'Pell')).toBe(refusal('Pell', 25));
    // An age the picture filled in, emptied again: asked for again.
    const filled = kept(withPicture(form(), words(15), null, 'Pell'));
    expect(describeProblem(filled, null, 'Pell')).toBeNull();
    expect(describeProblem({ ...filled, age: '' }, null, 'Pell')).toBe(askAge('Pell'));
    // Rewritten in the player's own words, they are no longer the picture's: nothing to ask.
    expect(describeProblem(byHand(byHand(pell, { look: 'a tall figure' }), { appearance: 'A tall figure in a grey coat.' }), null, 'Pell')).toBeNull();
    // A picture is never refused for want of an age: the words go in, and the foot asks.
    expect(withPicture(form(), teen, null, 'Pell')).toHaveProperty('form');
    // A group has no age: the words of a picture hold nothing for one, and are not refused for one either.
    expect(describeProblem(pell, null, 'The dockhands', true)).toBeNull();
    expect(describeProblem({ ...pell, age: '25' }, null, 'The dockhands', true)).toBeNull();
    expect(withPicture(form({ age: '25' }), teen, null, 'The dockhands', true)).toHaveProperty('form');
    setLang('pt');
    expect(describeProblem(pell, null, 'Pell')).toBe('Esta imagem parece mostrar alguém com menos de 18 anos, então Pell precisa de uma idade.');
  });

  it('holds a starting companion to it too, before the story begins', () => {
    const template = lanternCoastTemplate();
    const mira = template.world.people.mira!;
    mira.inParty = true;
    // A world kept before ages existed: nobody in it has one.
    delete mira.born;
    expect(ageOf(mira)).toBeNull();
    const f = kept(withPicture(personForm(mira), words(15), ageOf(mira), 'Mira'));
    expect(f.age).toBe('15');
    // As the character screen checks each companion the player described before the story can begin.
    expect(describeProblem(f, ageOf(mira), 'Mira')).toBeNull();
    expect(describeProblem({ ...f, age: '25' }, ageOf(mira), 'Mira')).toBe(refusal('Mira', 25));
  });
});

describe('the line and the sentence', () => {
  it('says what is known, with the interface’s decimal mark', () => {
    expect(bodyWords({ age: 16, height: 162, build: 'slight' })).toEqual(['16 years old', '1.62 m', 'slight']);
    expect(bodyWords({ age: 1, height: null, build: null })).toEqual(['1 year old']);
    expect(bodyWords({ age: null, height: null, build: null })).toEqual([]);
    setLang('pt');
    expect(bodyWords({ age: 16, height: 162, build: 'esguia' })).toEqual(['16 anos', '1,62 m', 'esguia']);
    expect(bodyWords({ age: 1, height: 75, build: null })).toEqual(['1 ano', '0,75 m']);
  });

  it('makes a temperament the first sentence of a personality', () => {
    expect(temperamentSentence(['proud', 'aloof', 'quick to laugh'])).toBe('Proud, aloof, quick to laugh.');
    expect(temperamentSentence(['loud!'])).toBe('Loud!');
    expect(temperamentSentence([])).toBe('');
  });
});

describe('what the screens hand the game', () => {
  it('starts from what is kept, and a form left as it was changes nothing', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I look around.');
    const mira = s.story.world.people.mira!;
    const before = structuredClone(s.story);
    expect(personForm(mira, s.story)).toMatchObject({ age: '26', height: '170', build: 'lean', temperament: 'guarded, steady, fair-minded' });
    expect(s.describePerson('mira', described(personForm(mira, s.story)))).toBeNull();
    expect(heroForm(s.story)).toMatchObject({ age: '21', height: '175', build: 'wiry' });
    expect(s.describeHero(heroDescribed(heroForm(s.story)))).toBeNull();
    // Nothing kept, nothing told, nothing to take back.
    expect(s.story).toEqual(before);
  });

  it('gives the game what was typed, and leaves out what could not be read', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I look around.');
    const tobin = s.story.world.people.tobin!;
    expect(s.describePerson('tobin', described({ ...personForm(tobin, s.story), age: '15', height: '1,7', temperament: 'proud, aloof' }))).toBeNull();
    expect(s.story.tellNext).toEqual(['described (Tobin): On their card from now on: Age 15; 1.70 m; temperament: proud, aloof.']);
    expect(tobin.height).toBe(170);
    // An age or a height that cannot be read is not handed over at all, so it never empties what is kept.
    expect(described(form({ age: 'x', height: 'tall', build: '', temperament: '' }))).toEqual({ look: '', appearance: '', card: '', build: '', temperament: '' });
    expect(described(form({ age: '', height: '' }))).toMatchObject({ age: null, height: null });
    expect(heroDescribed({ look: '', appearance: '', age: '20', height: '1.8', build: 'lean' })).toEqual({ look: '', appearance: '', age: 20, height: 180, build: 'lean' });
  });

  it('starts a story with the protagonist and the companions as the player typed them', () => {
    const template = lanternCoastTemplate();
    const mira = template.world.people.mira!;
    mira.inParty = true;
    // As the character screen hands them over: the companion's fields read by described(), the protagonist's by typedBody().
    const companion = described({ ...personForm(mira), age: '17', build: 'wiry', temperament: 'sharp, wary' });
    const body = typedBody({ age: '30', height: '1,80', build: 'broad' });
    const draft = { ...blankDraft(creationRules(template.world)), name: 'Ash' };
    const seed = startSeed(template, { draft, carrying: [], ...body, companions: { mira: companion } }, { id: 's', seed: 1 });
    const m = seed.world.people.mira!;
    expect(ageOf(m, { clock: seed.clock })).toBe(17);
    expect(m.build).toBe('wiry');
    expect(m.temperament).toEqual(['sharp', 'wary']);
    expect(ageOf(seed.protagonist, { clock: seed.clock })).toBe(30);
    expect(seed.protagonist).toMatchObject({ height: 180, build: 'broad' });
    // An empty Age is what the screen refuses to begin with; the game refuses it too.
    expect(() => startSeed(template, { draft, carrying: [], ...typedBody({ age: '', height: '', build: '' }) }, { id: 't', seed: 1 })).toThrow(/Give your character an age/);
  });
});
