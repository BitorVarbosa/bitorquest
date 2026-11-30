// How someone looks and who they are, in the player's words: before a story begins, for the companions
// who start it at the protagonist's side, and later on the profile of anyone met. Their age, height and
// build are one row of short fields, which the protagonist's own (at creation and on their sheet) share.
// A picture can be put into words for the looks; the picture itself is never kept.
import { Fragment, useState } from 'react';
import { APPEARANCE_MAX, CARD_MAX, LOOK_MAX } from '../../game/cards';
import { startingCompanions } from '../../game/creation';
import { BUILD_MAX, TEMPERAMENT_MAX, TEMPERAMENT_WORD_MAX, ageOf } from '../../game/details';
import type { Person, WorldTemplate } from '../../game/types';
import { t, tn } from '../../i18n';
import { Avatar, Icon, who } from '../ui';
import { useApp } from '../app';
import {
  ageProblem, bodyWords, byHand, heightProblem, loweringNote, personForm, temperamentProblem, withPicture, type Body, type BodyForm, type DescribeForm,
} from '../describing';
import { PictureButton, seesPictures } from './Picture';

/** How old someone is, how tall, and their build, in one line: "16 years old · 1.62 m · slight". Nothing when none of it is known. */
export function BodyLine({ body }: { body: Body }) {
  const words = bodyWords(body);
  if (!words.length) return null;
  // Each part stays whole, and a line breaks only after a dot, never before one.
  return <span className="body-line">{words.map((w, i) => <Fragment key={i}>{i > 0 && '\u00a0· '}<span>{w}</span></Fragment>)}</span>;
}

/**
 * Age, height and build, in one row of short fields, with what they are for under it. `ageWhy` is what
 * is wrong with the age as typed (the caller knows which rules apply: whose age, before or during a
 * story), said under the row as it is typed; `note` is a line after it that is not a problem. A height
 * is judged only once its field is left (see BodyForm), not at "16" on the way to "162". The lines
 * under the row are tied to their fields, to be read with them, and are not announced as they appear:
 * the foot of the dialog or page says the first problem, once.
 */
export function BodyFields({ id, value, onChange, ageWhy, note }: { id: string; value: BodyForm; onChange: (next: BodyForm) => void; ageWhy: string | null; note?: string | null }) {
  const heightWhy = heightProblem(value.height, value.typingHeight);
  const ageTold = [ageWhy ? `${id}-age-why` : '', note ? `${id}-note` : ''].filter(Boolean).join(' ');
  return (
    <div className="f">
      <div className="ds-row">
        <div className="f ds-age">
          <label className="label" htmlFor={`${id}-age`}>{t('Age')}</label>
          <input
            className={`input${ageWhy ? ' is-bad' : ''}`} id={`${id}-age`} type="text" inputMode="numeric" maxLength={4} autoComplete="off" aria-invalid={!!ageWhy}
            aria-describedby={ageTold || undefined} value={value.age} onChange={(e) => onChange({ ...value, age: e.target.value })}
          />
        </div>
        <div className="f ds-height">
          <label className="label" htmlFor={`${id}-height`}>{t('Height')}</label>
          {/* Centimetres, as kept; metres are read too, with either decimal mark. */}
          <div className={`input-row${heightWhy ? ' is-bad' : ''}`}>
            <input
              className="input" id={`${id}-height`} type="text" inputMode="decimal" maxLength={8} autoComplete="off" aria-invalid={!!heightWhy}
              aria-describedby={heightWhy ? `${id}-cm ${id}-height-why` : `${id}-cm`} value={value.height}
              onChange={(e) => onChange({ ...value, height: e.target.value, typingHeight: true })}
              onBlur={() => { if (value.typingHeight) onChange({ ...value, typingHeight: false }); }}
            />
            <span className="ds-unit" id={`${id}-cm`}>cm</span>
          </div>
        </div>
        <div className="f ds-build">
          <label className="label" htmlFor={`${id}-build`}>{t('Build ((body))')}</label>
          {/* Short enough to be read whole in a phone's narrow field. */}
          <input className="input" id={`${id}-build`} type="text" maxLength={BUILD_MAX} autoComplete="off" value={value.build} onChange={(e) => onChange({ ...value, build: e.target.value })} placeholder={t('slight, stocky')} />
        </div>
      </div>
      {ageWhy && <p className="help t-err" id={`${id}-age-why`}>{ageWhy}</p>}
      {heightWhy && <p className="help t-err" id={`${id}-height-why`}>{heightWhy}</p>}
      {note && <p className="help" id={`${id}-note`}>{note}</p>}
      <p className="help">{t('Kept as numbers that grow older with the story: leave ages out of the words.')}</p>
    </div>
  );
}

/**
 * The parts of someone's description: at a glance; their age, height and build; in full, with a picture
 * for the looks; who they are, and their temperament. `kept` is the age they have now (null when none is
 * known), which the age typed is checked against. A picture that looks under 18 is refused for someone
 * 18 or over: `onRefused` takes the reason to where the caller shows problems (a dialog's foot), and
 * without it the reason is shown under the picture button. Words a picture gave hold the age to it while
 * they are still the picture's, or still call them a child or a teenager, and someone with no age must
 * be given one before they are kept (describeProblem says so in the foot): typing in them is not enough
 * to lift it, only both rewritten in the player's own words. A group has no age, so none of this, nor
 * the note on a first age, is said of one.
 */
export function DescribeFields({ p, value, onChange, kept, language, ledger, onRefused }: {
  p: Person; value: DescribeForm; onChange: (next: DescribeForm) => void; kept: number | null; language: 'en' | 'pt'; ledger?: string; onRefused?: (why: string) => void;
}) {
  const id = `ds-${p.id}`;
  const group = p.count > 1;
  const [refused, setRefused] = useState<string | null>(null);
  // The model chosen for pictures may not see them: then the button says so, and this line would promise what it cannot do.
  const models = useApp().models();
  const sees = seesPictures(models.vision ?? models.scribe);
  const change = (next: DescribeForm) => { setRefused(null); onChange(next); };
  const temperWhy = temperamentProblem(value.temperament);
  return (
    <div className="stack describe">
      <div className="f">
        <label className="label" htmlFor={`${id}-look`}>{t('At a glance')}</label>
        <input className="input" id={`${id}-look`} type="text" maxLength={LOOK_MAX} autoComplete="off" value={value.look} onChange={(e) => change(byHand(value, { look: e.target.value }))} placeholder={t('For example: grey fedora, gold watch')} />
        <p className="help">{t('A few words the narrator keeps to in every scene.')}</p>
      </div>
      <BodyFields
        id={id} value={value} onChange={(b) => change({ ...value, ...b })}
        ageWhy={ageProblem(value.age, kept, 'play', 'person')} note={group ? null : loweringNote(value.age, kept, 'play', 'person')}
      />
      <div className="f">
        <label className="label" htmlFor={`${id}-app`}>{t('How they look')}</label>
        <textarea className="input" id={`${id}-app`} rows={3} maxLength={APPEARANCE_MAX} value={value.appearance} onChange={(e) => change(byHand(value, { appearance: e.target.value }))} />
        <div className="pic-row">
          <PictureButton who={`${p.name}, ${p.role}`} language={language} ledger={ledger} onWords={(words) => {
            const r = withPicture(value, words, kept, p.short || p.name, group);
            if ('form' in r) change(r.form);
            else if (onRefused) onRefused(r.refused);
            else setRefused(r.refused);
          }} />
        </div>
        {/* Before a story begins there is no dialog foot to say it, so this line is the one announcement. */}
        {refused && <p className="help t-err" role="alert">{refused}</p>}
        {sees && <p className="help">{t('A screenshot or any picture of how they should look is put into words here, once, and then forgotten: only the words are kept, and you can change them.')}</p>}
      </div>
      <div className="f">
        <label className="label" htmlFor={`${id}-card`}>{t('Who they are')}</label>
        <textarea className="input" id={`${id}-card`} rows={3} maxLength={CARD_MAX} value={value.card} onChange={(e) => change({ ...value, card: e.target.value })} />
        <p className="help">{t('Their personality and how they talk: the narrator plays them from this.')}</p>
      </div>
      <div className="f">
        <label className="label" htmlFor={`${id}-temper`}>{t('Temperament')}</label>
        <textarea
          className={`input ds-temper${temperWhy ? ' is-bad' : ''}`} id={`${id}-temper`} rows={2} maxLength={TEMPERAMENT_MAX * (TEMPERAMENT_WORD_MAX + 2)} aria-invalid={!!temperWhy}
          aria-describedby={temperWhy ? `${id}-temper-why` : undefined}
          value={value.temperament} onChange={(e) => change({ ...value, temperament: e.target.value })} placeholder={t('Up to four words anyone who knows them would use: proud, aloof, quick to laugh.')}
        />
        {temperWhy && <p className="help t-err" id={`${id}-temper-why`}>{temperWhy}</p>}
      </div>
    </div>
  );
}

/**
 * Before a story begins: the people who start it at the protagonist's side, one row each, opened to be
 * described. Nothing is required, and nothing is spent unless a picture is put into words. Only those
 * the player changed are in `value`.
 */
export function StartingCompanions({ template, value, onChange }: { template: WorldTemplate; value: Record<string, DescribeForm>; onChange: (next: Record<string, DescribeForm>) => void }) {
  const people = startingCompanions(template);
  const [open, setOpen] = useState<string | null>(null);
  if (!people.length) return null;
  const language = template.table.language === 'pt' ? 'pt' : 'en';
  return (
    <section className="sec">
      <div className="sec-h"><h2>{t('Who travels with you')}</h2><span className="t-xs t-2">{tn(people.length, '{n} companion', '{n} companions')}</span></div>
      <p className="help comp-intro">{t('They start the story at your side. If the world builder did not get them right, say how they look and who they are, in your own words or from a picture. This is optional.')}</p>
      <div className="card card-flush">
        {people.map((p) => {
          const d = value[p.id] ?? personForm(p);
          const isOpen = open === p.id;
          return (
            <div key={p.id} className={`comp${isOpen ? ' is-open' : ''}`}>
              <button type="button" className={`row comp-h ${who(p)}`} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.id)}>
                <Avatar person={p} />
                <span className="grow"><span className="row-t">{p.name}</span><span className="row-s">{d.look.trim() || p.role}</span></span>
                <Icon name={isOpen ? 'up' : 'edit'} size={18} />
              </button>
              {isOpen && (
                <div className="comp-b">
                  {/* Before a story begins, everyone's age is counted on its first day. */}
                  <DescribeFields p={p} value={d} kept={ageOf(p)} language={language} ledger={`world:${template.id}`} onChange={(next) => onChange({ ...value, [p.id]: next })} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
