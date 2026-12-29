import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Button,
  EmptyState,
  FormError,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  buttonVariants,
} from '../../design-system';
import { UnsavedChangesDialog, messageText, parseServerError, useFocusOnError, useUnsavedChangesGuard } from '../../forms';
import { saveRates } from '../../services/rateService';
import { isNoResponse } from '../../utils/network';
import { formatDay } from '../dayclose/dayCloseUtils';
import ListSkeleton from '../stock/parts/ListSkeleton';
import RateHistory from './RateHistory';
import RateRow, { RateHeader } from './RateRow';
import { RATES_TODAY, refreshAfterRates, useRates } from './rateQueries';
import { applyChanged, applySaved, changedWhileTyping, planRates, rateInUse } from './rateRules';
import useKeyboardInset from './useKeyboardInset';

const NO_ERRORS = { form: null, rows: {} };

/**
 * Today's rates (owner only): one field per daily-rate product, one Save.
 * What is typed lives here until it is saved, so a failed save, no internet,
 * a reloaded list or a look at the history never loses it.
 */
export default function RatesPage() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const query = useRates();
  const items = query.data?.items ?? [];
  const day = query.data?.day;

  const [typed, setTyped] = useState({}); // { [itemId]: { value, lastRate } }
  const [changedIds, setChangedIds] = useState([]); // rows a 409 named, marked until the next save
  const [serverError, setServerError] = useState(NO_ERRORS);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false); // a second tap before the button turns off
  const saveButton = useRef(null);
  const { formRef, formErrorRef, focusError } = useFocusOnError();
  const keyboard = useKeyboardInset();

  const plan = planRates(items, day, typed);
  const invalid = Object.keys(plan.errors).length;
  const notSet = items.filter((i) => i.rateDay !== day).length;

  const type = (item) => (value) => {
    setTyped((all) => ({
      ...all,
      [item.id]: { value, lastRate: all[item.id]?.value ? all[item.id].lastRate : item.rate },
    }));
    setServerError((e) => ({ form: null, rows: { ...e.rows, [item.id]: undefined } }));
  };

  /** Resolves to true when everything was saved. */
  const save = async () => {
    if (busy.current) return false;
    setTried(true);
    setServerError(NO_ERRORS);
    if (invalid) {
      focusError();
      return false;
    }
    if (!plan.lines.length) return false;
    const { lines } = plan;
    busy.current = true;
    setSaving(true);
    try {
      const res = await saveRates(lines);
      qc.setQueryData(RATES_TODAY, (old) => applySaved(old, lines, res?.data?.data?.day));
      setTyped({});
      setChangedIds([]);
      setTried(false);
      toast.success(t('rates.saved'));
      refreshAfterRates(qc);
      return true;
    } catch (err) {
      const data = err.response?.data;
      if (data?.code === 'RATES_CHANGED') {
        const changed = data.changed ?? [];
        qc.setQueryData(RATES_TODAY, (old) => applyChanged(old, changed));
        setChangedIds(changed.map((c) => c.itemId));
        setServerError({ form: 'rates.changedElsewhere', rows: {} });
        refreshAfterRates(qc);
      } else {
        const parsed = parseServerError(err, { lists: ['rates'] });
        const rows = Object.fromEntries(
          Object.entries(parsed.lineErrors.rates ?? {}).map(([i, e]) => [lines[i]?.itemId, e.text])
        );
        setServerError({
          // Sending the same rates again changes nothing, so trying again is safe
          form: isNoResponse(err) ? 'validation.networkSafe' : (parsed.formError ?? 'validation.fixErrors'),
          rows,
        });
      }
      focusError();
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const guard = useUnsavedChangesGuard({ when: plan.typedCount > 0, onSave: save });
  const formMessage = messageText(t, serverError.form);

  const focusNext = (input) => {
    const fields = [...formRef.current.querySelectorAll('[data-rate]')];
    const next = fields[fields.indexOf(input) + 1] ?? saveButton.current;
    next?.focus();
    next?.scrollIntoView?.({ block: 'center' });
  };

  let today;
  if (query.isPending) today = <ListSkeleton rows={6} className="h-24 md:h-14" />;
  else if (!query.data) {
    today = <FormError message={messageText(t, parseServerError(query.error).formError)} onRetry={() => query.refetch()} />;
  } else if (!items.length) {
    today = (
      <EmptyState
        title={t('rates.empty')}
        action={
          <Link to="/items" className={buttonVariants()}>
            {t('nav.items.products')}
          </Link>
        }
      />
    );
  } else {
    const hasWork = plan.lines.length > 0 || invalid > 0;
    today = (
      <form
        ref={formRef}
        noValidate
        style={{ paddingBottom: keyboard }}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="md:rounded-lg md:border md:border-border md:bg-surface-raised md:shadow-sm">
          <RateHeader />
          <ul className="flex flex-col gap-3 md:gap-0 md:divide-y md:divide-border">
            {items.map((item) => (
              <RateRow
                key={item.id}
                item={item}
                value={typed[item.id]?.value ?? ''}
                rate={rateInUse(item, typed)}
                isSet={item.rateDay === day}
                changedElsewhere={changedIds.includes(item.id) || changedWhileTyping(item, typed)}
                error={tried && plan.errors[item.id] ? t(plan.errors[item.id]) : serverError.rows[item.id]}
                disabled={saving}
                onChange={type(item)}
                onEnter={focusNext}
              />
            ))}
          </ul>
        </div>
        {(hasWork || formMessage) && (
          <div
            style={{ bottom: keyboard }}
            className="sticky z-10 -mx-4 -mb-6 mt-4 flex flex-col gap-2 border-t border-border bg-surface-raised px-4 py-3 lg:-mx-6 lg:px-6"
          >
            <FormError ref={formErrorRef} message={formMessage} />
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
              {plan.belowCost > 0 && (
                <p className="text-body-sm font-medium text-warning">{t('rates.belowCostCount', { count: plan.belowCost })}</p>
              )}
              {hasWork && (
                <Button ref={saveButton} type="submit" loading={saving} className="h-auto min-h-11 whitespace-normal py-2">
                  {plan.changed + invalid > 0
                    ? t('rates.save', { changed: plan.changed + invalid, same: plan.same })
                    : t('rates.keep')}
                </Button>
              )}
            </div>
          </div>
        )}
      </form>
    );
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        title={t('rates.title')}
        description={
          items.length > 0
            ? `${formatDay(day, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })} · ${
                notSet ? t('rates.notSet', { count: notSet }) : t('rates.allSet')
              }`
            : undefined
        }
      />
      <Tabs defaultValue="today">
        <TabsList>
          <TabsTrigger value="today">{t('rates.tabToday')}</TabsTrigger>
          <TabsTrigger value="history">{t('rates.history')}</TabsTrigger>
        </TabsList>
        <TabsContent value="today">{today}</TabsContent>
        <TabsContent value="history">
          <RateHistory products={items} />
        </TabsContent>
      </Tabs>
      <UnsavedChangesDialog
        guard={guard}
        count={plan.typedCount}
        errorText={formMessage ?? t('validation.fixErrors')}
      />
    </div>
  );
}
