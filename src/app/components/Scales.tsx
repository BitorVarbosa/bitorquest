// Power scales (decision 112), as the player sees them: the hero's, chosen where a story begins, and a world's, set in
// the library. Each scale is ten times the one before; nobody's is bought.
import { SCALES, SCALE_STEP, type Scale } from '../../game/scales';
import type { PeopleNorm } from '../../game/world';
import { m, t } from '../../i18n';

export const SCALE_LABEL: Record<Scale, string> = { small: m('Small'), ordinary: m('Ordinary'), superhuman: m('Superhuman'), titan: m('Titan'), godlike: m('Godlike') };

/** How strong most people of a world are (decision 121), as the player reads it. */
export const PEOPLE_LABEL: Record<PeopleNorm, string> = { ordinary: m('Most people here do not fight: about 2 to 4 points'), hardy: m('Most people here can hold their own: about 4 to 7 points'), martial: m('Most people here are trained fighters: about 7 to 11 points') };

/** A choice of scale among `options`, as a row of buttons. */
export function ScaleSeg({ value, options, onChange, label }: { value: Scale; options: readonly Scale[]; onChange: (scale: Scale) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((s) => <button key={s} type="button" aria-pressed={value === s} onClick={() => onChange(s)}>{t(SCALE_LABEL[s])}</button>)}
    </div>
  );
}

/** The scales from `from` up to `to`, in order. */
export const scalesBetween = (from: Scale, to: Scale): Scale[] => SCALES.filter((s) => SCALE_STEP[s] >= SCALE_STEP[from] && SCALE_STEP[s] <= SCALE_STEP[to]);
