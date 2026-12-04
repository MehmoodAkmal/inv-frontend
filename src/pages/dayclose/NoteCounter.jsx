import { useTranslation } from 'react-i18next';
import { MoneyInput } from '../../design-system';
import NumberInput from '../stock/parts/NumberInput';
import { NOTES, noteTotal } from './dayCloseUtils';
import { useMoney } from './useMoney';

/**
 * Count the drawer note by note: how many of each note, plus coins as one
 * amount. onChange({ counts, coins, total }) on every change.
 */
export default function NoteCounter({ counts, coins, onChange }) {
  const { t } = useTranslation();
  const money = useMoney();
  const total = noteTotal(counts, coins);
  const set = (nextCounts, nextCoins) =>
    onChange({ counts: nextCounts, coins: nextCoins, total: noteTotal(nextCounts, nextCoins) });

  return (
    <fieldset className="rounded-md border border-border p-3" data-testid="note-counter">
      <legend className="px-1 text-body-sm font-semibold text-fg">{t('dayClose.notes.title')}</legend>
      <ul className="flex flex-col gap-2">
        {NOTES.map((note) => {
          const n = Number(counts[note]) || 0;
          return (
            <li key={note} className="grid grid-cols-[5.5rem_minmax(0,6rem)_1fr] items-center gap-2">
              <span className="money text-body-sm font-semibold text-fg" dir="ltr">
                {money(note)} ×
              </span>
              <NumberInput
                aria-label={t('dayClose.notes.howMany', { note: money(note) })}
                value={counts[note] ?? ''}
                onChange={(v) => set({ ...counts, [note]: v }, coins)}
                maxLength={5}
              />
              <span className="money text-end text-body-sm text-muted">{n ? money(n * note) : '–'}</span>
            </li>
          );
        })}
      </ul>
      <MoneyInput
        label={t('dayClose.notes.coins')}
        value={coins}
        onChange={(v) => set(counts, v)}
        className="mt-3"
      />
      <p className="mt-3 flex items-center justify-between border-t border-border pt-3 text-body font-semibold text-fg">
        <span>{t('dayClose.notes.total')}</span>
        <span className="money" data-testid="note-total">{money(total)}</span>
      </p>
    </fieldset>
  );
}
