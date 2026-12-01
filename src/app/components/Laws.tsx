// Laws of a world (decision 109): the player's own sentences, kept and sent word for word. One editor, used where a
// world is made (under the description), at its review, on its card in the library, and in a story's settings.
import { useEffect, useRef, useState } from 'react';
import { LAWS, cleanLaws } from '../../game/laws';
import { CORE_MAX } from '../../game/world';
import { t } from '../../i18n';
import { Icon } from '../ui';

/** What a law may say, said wherever laws are written. */
export function LawsHelp() {
  return <p className="help">{t('A law rules something out, for everyone: “There is no magic”, “The dead stay dead”, “Nobody flies”. Write it as a fact, not an order. It never names anyone, you included, never makes anything certain to succeed, and never changes what the dice decide.')}</p>;
}

/**
 * The laws as a list to edit: one law to a line, at most eight, each at most 160 characters. Changes reach
 * `onChange` cleaned, when a line is left or let go, so a law half typed goes nowhere.
 */
export function LawsEditor({ laws, onChange, disabled = false }: { laws: string[]; onChange: (laws: string[]) => void; disabled?: boolean }) {
  const [rows, setRows] = useState<string[]>(laws);
  // Laws changed from elsewhere (found in a description, a step built again) replace those shown, unless a line is being typed.
  const typing = useRef(false);
  const joined = laws.join('\n');
  useEffect(() => { if (!typing.current) setRows(joined ? joined.split('\n') : []); }, [joined]);
  const commit = (next: string[]) => {
    typing.current = false;
    const clean = cleanLaws(next);
    setRows(clean);
    if (clean.join('\n') !== joined) onChange(clean);
  };
  const full = rows.filter((r) => r.trim()).length >= LAWS.max;
  return (
    <div className="laws">
      {rows.length > 0 && (
        <ul className="law-list">
          {rows.map((law, i) => (
            <li key={i}>
              <Icon name="lock" size={16} className="t-2" />
              <input
                className="input grow" value={law} maxLength={LAWS.chars} disabled={disabled} aria-label={t('Law {n}', { n: i + 1 })}
                autoFocus={i === rows.length - 1 && law === ''}
                placeholder={t('For example: There is no magic.')}
                onChange={(e) => { typing.current = true; const v = e.target.value; setRows((was) => was.map((r, j) => (j === i ? v : r))); }}
                onBlur={() => commit(rows)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(rows); } }}
              />
              <button type="button" className="ib" disabled={disabled} onClick={() => commit(rows.filter((_, j) => j !== i))} aria-label={t('Let this law go')}><Icon name="x" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      {!full && !rows.some((r) => !r.trim()) && (
        <button type="button" className="btn btn-quiet btn-fit" disabled={disabled} onClick={() => { typing.current = true; setRows([...rows, '']); }}>
          <Icon name="plus" size={16} />{t('Add a law')}
        </button>
      )}
      {full && <p className="help">{t('{n} laws at most. Let one go to add another.', { n: LAWS.max })}</p>}
    </div>
  );
}

/** The laws, only to read: as the library card and an imported world show them. */
export function LawsList({ laws }: { laws: string[] }) {
  if (!laws.length) return null;
  return (
    <ul className="law-list is-read">
      {laws.map((law) => <li key={law}><Icon name="lock" size={16} className="t-2" /><span className="grow">{law}</span></li>)}
    </ul>
  );
}

/**
 * What the narrator is always told of a world (decision 117), to read and change: at a world's review, on its card in the
 * library, and in a story's settings. It may hold spoilers, so it is closed until opened. A change is kept with Save, and
 * `onSave` says why not, or null. `where` says, once saved, where the change reaches.
 */
export function CoreEditor({ core, onSave, where, disabled = false, id }: { core: string; onSave: (text: string) => string | null; where: string; disabled?: boolean; id: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(core);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { setText(core); }, [core]);
  const changed = text !== core;
  if (!open) return <button type="button" className="btn btn-quiet btn-fit" onClick={() => setOpen(true)}><Icon name="eye" size={16} />{t('Show what the narrator is told (spoilers)')}</button>;
  const save = () => { const why = onSave(text); setProblem(why); setSaved(!why); };
  return (
    <div className="stack-s">
      <label className="label" htmlFor={id}>{t('What the narrator is always told of this world')}</label>
      <textarea className="input core-box" id={id} rows={9} maxLength={CORE_MAX} value={text} disabled={disabled} onChange={(e) => { setText(e.target.value); setProblem(null); setSaved(false); }} />
      <p className="help">{t('{n} of {max} characters. It is sent with every turn, so each sentence costs a little every turn.', { n: text.length, max: CORE_MAX })}</p>
      {problem && <p className="help t-err" role="alert">{problem}</p>}
      {saved && !changed && <p className="help" role="status">{where}</p>}
      <div className="inline">
        {changed && <button type="button" className="btn btn-primary btn-fit" disabled={disabled} onClick={save}><Icon name="check" size={16} />{t('Save')}</button>}
        {changed && <button type="button" className="btn btn-fit" onClick={() => { setText(core); setProblem(null); }}>{t('Cancel')}</button>}
        {!changed && <button type="button" className="btn btn-quiet btn-fit" onClick={() => { setOpen(false); setSaved(false); }}><Icon name="eye-off" size={16} />{t('Hide again')}</button>}
      </div>
    </div>
  );
}
