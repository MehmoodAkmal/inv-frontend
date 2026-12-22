import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Badge, Button, Card, CardHeader, Checkbox, EmptyState, FormError, MoneyInput, PageHeader, Skeleton, buttonVariants, cn } from '../../../design-system';
import { messageText, parseServerError } from '../../../forms';
import { startLedger } from '../../../services/ledgerService';
import { useMoney } from '../../dayclose/useMoney';
import { Amount } from '../LedgerFrame';
import { openingProposalQuery, useLedgerStatus } from '../ledgerQueries';
import { accountName, formatDay } from '../ledgerRules';
import {
  groupLines,
  currentValues,
  liveCapital,
  newStartKey,
  reviewRows,
  startAmounts,
  startFailure,
  typedTotal,
  validateAmounts,
} from './startRules';

const STEPS = ['check', 'computed', 'typed', 'review'];

/** Branch name, or "Head office" for a line that belongs to no branch. */
function useBranchLabel() {
  const { t } = useTranslation();
  return (name) => name || t('accounts.start.headOffice');
}

function StepList({ step }) {
  const { t } = useTranslation();
  const at = STEPS.indexOf(step);
  return (
    <ol className="flex flex-wrap gap-2" aria-label={t('accounts.start.stepsLabel')}>
      {STEPS.map((s, i) => (
        <li
          key={s}
          aria-current={i === at ? 'step' : undefined}
          className={cn(
            'flex min-h-touch items-center gap-2 rounded-full border px-3 text-body-sm font-medium',
            i === at ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted'
          )}
        >
          <span className="money" dir="ltr">
            {i + 1}
          </span>
          {t(`accounts.start.steps.${s}`)}
        </li>
      ))}
    </ol>
  );
}

/** Step 1: what could go wrong, in plain words. */
function CheckStep({ proposal, resuming, ack, onAck }) {
  const { t } = useTranslation();
  const pre = proposal.preflight ?? { canStart: true, blocks: [], warnings: [] };
  const blocks = resuming ? [] : (pre.blocks ?? []);
  const warnings = pre.warnings ?? [];
  const label = useBranchLabel();
  return (
    <div className="flex flex-col gap-4" data-testid="step-check">
      <p className="rounded-md bg-info/10 p-3 text-body-sm font-medium text-info">{t('accounts.start.check.when')}</p>

      {blocks.map((b) => (
        <div key={b.code} role="alert" className="rounded-md border border-danger/30 bg-danger/10 p-3" data-testid={`block-${b.code}`}>
          <p className="text-body-sm font-semibold text-danger">
            {t(`accounts.start.blocks.${b.code}`, { defaultValue: b.message, count: b.count ?? 0 })}
          </p>
          {Array.isArray(b.closes) && b.closes.length > 0 && (
            <ul className="mt-2 list-disc ps-5 text-body-sm text-fg">
              {b.closes.map((c) => (
                <li key={c.id}>
                  {label(c.branchName)} · <span dir="ltr">{c.date}</span>
                </li>
              ))}
            </ul>
          )}
          {b.code === 'LEDGER_PENDING_CLOSES' && (
            <Link to="/day-close" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'mt-3')}>
              {t('accounts.start.check.openApprovals')}
            </Link>
          )}
        </div>
      ))}

      {warnings.length > 0 && (
        <div className="flex flex-col gap-2" data-testid="warnings">
          <p className="text-body-sm font-semibold text-fg">{t('accounts.start.check.warningsTitle')}</p>
          <ul className="flex flex-col gap-2">
            {warnings.map((w) => (
              <li key={w.code} className="rounded-md border border-warning/40 bg-warning/10 p-3 text-body-sm text-fg" data-testid={`warning-${w.code}`}>
                {w.code === 'INACTIVE_MONEY_ACCOUNTS' && w.accounts?.length
                  ? (
                    <>
                      {t('accounts.start.warnings.INACTIVE_MONEY_ACCOUNTS_LIST')}
                      <ul className="mt-1 list-disc ps-5">
                        {w.accounts.map((a, i) => (
                          <li key={`${a.name}-${i}`} className="ds-name">
                            {a.branchName ? `${a.name} · ${label(a.branchName)}` : a.name}
                          </li>
                        ))}
                      </ul>
                    </>
                  )
                  : t(`accounts.start.warnings.${w.code}`, { defaultValue: w.message })}
              </li>
            ))}
          </ul>
          <Checkbox label={t('accounts.start.check.ack')} checked={ack} onChange={onAck} />
        </div>
      )}

      {blocks.length === 0 && warnings.length === 0 && (
        <p className="rounded-md bg-success/10 p-3 text-body-sm font-medium text-success" data-testid="all-clear">
          {t('accounts.start.check.allClear')}
        </p>
      )}
    </div>
  );
}

/** Step 2: the figures the app worked out by itself. */
function ComputedStep({ proposal }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const label = useBranchLabel();
  const groups = groupLines(proposal.lines);
  return (
    <div className="flex flex-col gap-4" data-testid="step-computed">
      <p className="text-body-sm text-muted">{t('accounts.start.computed.intro', { date: formatDay(proposal.asOf, i18n.language) })}</p>
      {groups.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-body-sm text-muted">
          {t('accounts.start.computed.empty')}
        </p>
      ) : (
        groups.map((g) => (
          <Card key={g.group} data-testid={`group-${g.group}`}>
            <CardHeader
              title={t(`accounts.start.groups.${g.group}`)}
              description={t(`accounts.start.groupHints.${g.group}`)}
              action={
                <Amount className="text-body font-bold text-fg" >{money(g.total)}</Amount>
              }
            />
            <ul className="divide-y divide-border">
              {g.lines.map((l, i) => (
                <li key={`${l.account}-${l.branchId ?? 'ho'}-${i}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                  <div className="min-w-0">
                    <p className="text-body-sm font-medium text-fg">{label(l.branchName)}</p>
                    <p className="text-caption text-muted">{t(`accounts.start.sources.${l.source}`, { defaultValue: l.source ?? '' })}</p>
                  </div>
                  <Amount className="text-body-sm font-semibold text-fg">{money(l.amount)}</Amount>
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
    </div>
  );
}

/** Step 3: the money only the owner knows. */
function TypedStep({ proposal, values, onEdit, errors, showErrors, touched }) {
  const { t, i18n } = useTranslation();
  const label = useBranchLabel();
  const accounts = proposal.typedAccounts ?? [];
  return (
    <div className="flex flex-col gap-4" data-testid="step-typed">
      <p className="text-body-sm text-muted">{t('accounts.start.typed.intro')}</p>
      <p className="rounded-md bg-fg/5 p-3 text-body-sm text-muted">{t('accounts.start.typed.noNumbers')}</p>
      {accounts.length === 0 && <p className="text-body-sm text-muted">{t('accounts.start.typed.none')}</p>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {accounts.map((a) => {
          const id = String(a.accountId);
          const key = errors[id];
          const hint = [a.isDrawer ? t('accounts.start.typed.drawerHint') : null, a.isCashWithOwner ? t('accounts.start.typed.ownerHint') : null]
            .filter(Boolean)
            .join(' ');
          return (
            <Card key={id} className="flex flex-col gap-2 p-4" data-testid={`typed-${id}`}>
              <div className="flex flex-wrap items-center gap-2 text-caption text-muted">
                <span>{label(a.branchName)}</span>
                <span aria-hidden="true">·</span>
                <span>{t(`moneyAccounts.kinds.${a.moneyKind}`, { defaultValue: '' })}</span>
                {a.last4 && (
                  <span dir="ltr" className="money">
                    {t('moneyAccounts.last4', { last4: a.last4 })}
                  </span>
                )}
                {a.isDrawer && <Badge variant="primary">{t('moneyAccounts.drawer')}</Badge>}
              </div>
              <MoneyInput
                label={accountName({ systemKey: a.systemKey, name: a.name }, t, i18n.language)}
                required
                hint={hint || undefined}
                value={values[id] ?? ''}
                onChange={(v) => onEdit(id, v)}
                error={(showErrors || touched[id]) && key ? t(`accounts.start.errors.${key}`) : undefined}
              />
              {a.prefilled && <p className="text-caption text-muted">{t('accounts.start.typed.prefilled')}</p>}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/** Step 4: the live capital figure, what will happen, the confirm box. */
function ReviewStep({ proposal, values, confirm, onConfirm }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const label = useBranchLabel();
  const rows = reviewRows(proposal, values);
  const cap = proposal.ownerCapital ?? {};
  const capital = liveCapital(proposal, values);
  const money_ = typedTotal(proposal, values);
  return (
    <div className="flex flex-col gap-4" data-testid="step-review">
      <Card className="flex flex-col gap-3 p-4">
        <p className="text-body-sm text-muted">{t('accounts.start.review.capitalTitle')}</p>
        <p className="money text-title font-bold text-fg" data-testid="live-capital" aria-live="polite">
          <span dir="ltr">{money(capital)}</span>
        </p>
        <p className="text-body-sm text-muted">{t('accounts.start.review.capitalHow')}</p>
        <dl className="grid grid-cols-1 gap-2 border-t border-border pt-3 text-body-sm">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted">{t('accounts.start.review.assets')}</dt>
            <dd><Amount className="font-semibold text-fg">{money(cap.derivedAssets)}</Amount></dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted">{t('accounts.start.review.typedMoney')}</dt>
            <dd><Amount className="font-semibold text-fg" >{money(money_)}</Amount></dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted">{t('accounts.start.review.supplierDues')}</dt>
            <dd><Amount className="font-semibold text-fg">{money(cap.supplierDues)}</Amount></dd>
          </div>
        </dl>
      </Card>

      <Card data-testid="review-accounts">
        <CardHeader
          title={t('accounts.start.review.accountsTitle')}
          description={t('accounts.start.review.accountsHint')}
          action={<Amount className="text-body font-bold text-fg">{money(money_)}</Amount>}
        />
        {rows.length === 0 ? (
          <p className="px-4 py-3 text-body-sm text-muted">{t('accounts.start.review.noAccounts')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2" data-testid={`review-row-${r.id}`}>
                <div className="min-w-0">
                  <p className="text-body-sm font-medium text-fg">{accountName({ systemKey: r.systemKey, name: r.name }, t, i18n.language)}</p>
                  <p className="text-caption text-muted">
                    {label(r.branchName)}
                    {r.moneyKind ? ` · ${t(`moneyAccounts.kinds.${r.moneyKind}`, { defaultValue: '' })}` : ''}
                    {r.zero ? ` · ${t('accounts.start.review.zeroNote')}` : ''}
                  </p>
                </div>
                <Amount className="text-body-sm font-semibold text-fg">{r.amount === null ? '—' : money(r.amount)}</Amount>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="rounded-md bg-fg/5 p-3">
        <p className="text-body-sm font-semibold text-fg">{t('accounts.start.review.willHappen')}</p>
        <ul className="mt-1 list-disc ps-5 text-body-sm text-muted">
          <li>{t('accounts.start.review.p1')}</li>
          <li>{t('accounts.start.review.p2')}</li>
          <li>{t('accounts.start.review.p3')}</li>
        </ul>
      </div>

      <Checkbox label={t('accounts.start.review.confirm')} checked={confirm} onChange={onConfirm} />
    </div>
  );
}

function DoneScreen({ result }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const warn = result?.consistency && result.consistency.ok === false;
  return (
    <div className="mx-auto max-w-[720px] space-y-5" data-testid="start-done">
      <PageHeader title={t('accounts.start.done.title')} description={t('accounts.start.done.detail')} />
      <Card className="flex flex-col gap-3 p-4">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-body-sm text-muted">{t('accounts.start.done.startDate')}</dt>
            <dd className="mt-0.5 text-body font-semibold text-fg" data-testid="done-date">
              {formatDay(result?.startDate, i18n.language)}
            </dd>
          </div>
          <div>
            <dt className="text-body-sm text-muted">{t('accounts.start.done.capital')}</dt>
            <dd className="mt-0.5 text-body font-semibold text-fg" data-testid="done-capital">
              <Amount>{money(result?.capital)}</Amount>
            </dd>
          </div>
        </dl>
        {warn && (
          <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" role="status">
            {t('accounts.start.done.checkWarn')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Link to="/accounts/trial-balance" className={buttonVariants({ variant: 'primary' })}>
            {t('accounts.start.done.trialBalance')}
          </Link>
          <Link to="/accounts/ledger" className={buttonVariants({ variant: 'secondary' })}>
            {t('accounts.start.done.generalLedger')}
          </Link>
        </div>
      </Card>
    </div>
  );
}

function Wizard({ resuming, onDone }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const proposalQuery = useQuery(openingProposalQuery());
  const [key] = useState(newStartKey); // one Idempotency-Key for the whole session
  const [override, setOverride] = useState(null); // the fresh proposal after PROPOSAL_CHANGED
  const [step, setStep] = useState(resuming ? 'typed' : 'check');
  const [edits, setEdits] = useState({});
  const [ack, setAck] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [changed, setChanged] = useState(false);
  const [pendingNote, setPendingNote] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [formError, setFormError] = useState(null);

  const proposal = override ?? proposalQuery.data ?? null;
  const values = currentValues(proposal, edits);
  const errors = validateAmounts(proposal, values);
  const touched = Object.fromEntries(Object.keys(edits).map((k) => [k, true]));

  const start = useMutation({
    mutationFn: () => startLedger({ amounts: startAmounts(proposal, values), proposalHash: proposal.proposalHash }, key).then((r) => r?.data?.data),
    onMutate: () => setFormError(null),
    onSuccess: (data) => {
      toast.success(t('accounts.start.toast.started'));
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['moneyAccounts'] });
      onDone(data ?? {});
    },
    onError: (err) => {
      const failure = startFailure(err);
      if (failure.kind === 'started') {
        qc.invalidateQueries({ queryKey: ['ledger'] });
        onDone(null);
        return;
      }
      if (failure.kind === 'proposalChanged' && failure.proposal) {
        setOverride(failure.proposal);
        setChanged(true);
        setConfirm(false);
        setAck(false);
        setStep('computed');
        return;
      }
      if (failure.kind === 'pendingCloses') {
        setOverride(null);
        setPendingNote(true);
        setConfirm(false);
        setStep('check');
        proposalQuery.refetch();
        return;
      }
      setFormError(messageText(t, parseServerError(err).formError) ?? t('accounts.start.errors.start'));
    },
  });

  if (proposalQuery.isError && !proposal) {
    if (proposalQuery.error?.response?.data?.code === 'LEDGER_STARTED') return <Navigate to="/accounts/trial-balance" replace />;
    return (
      <FormError
        message={messageText(t, parseServerError(proposalQuery.error).formError) ?? t('accounts.start.errors.load')}
        onRetry={() => proposalQuery.refetch()}
      />
    );
  }
  if (!proposal) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const pre = proposal.preflight ?? { canStart: true, blocks: [], warnings: [] };
  const canStart = resuming || pre.canStart !== false;
  const needsAck = (pre.warnings ?? []).length > 0 && !ack;
  const hasErrors = Object.keys(errors).length > 0;
  const idx = STEPS.indexOf(step);

  const next = () => {
    if (step === 'check' && (!canStart || needsAck)) return;
    if (step === 'typed') {
      setShowErrors(true);
      if (hasErrors) return;
    }
    setStep(STEPS[idx + 1]);
  };
  const back = () => setStep(STEPS[Math.max(0, idx - 1)]);
  const refresh = () => {
    setOverride(null);
    setPendingNote(false);
    proposalQuery.refetch();
  };

  const nextDisabled = step === 'check' && (!canStart || needsAck);

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <PageHeader title={t('accounts.start.title')} description={t('accounts.start.description')} />

      {resuming && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-3" role="status" data-testid="resume-notice">
          <p className="text-body-sm font-semibold text-warning">{t('accounts.start.resume.title')}</p>
          <p className="text-body-sm text-fg">{t('accounts.start.resume.detail')}</p>
        </div>
      )}
      {changed && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-3" role="status" data-testid="changed-note">
          <p className="text-body-sm font-semibold text-warning">{t('accounts.start.changed')}</p>
        </div>
      )}
      {pendingNote && step === 'check' && (
        <FormError message={t('accounts.start.pendingBack')} />
      )}

      <StepList step={step} />

      {step === 'check' && <CheckStep proposal={proposal} resuming={resuming} ack={ack} onAck={setAck} />}
      {step === 'computed' && <ComputedStep proposal={proposal} />}
      {step === 'typed' && (
        <TypedStep
          proposal={proposal}
          values={values}
          errors={errors}
          touched={touched}
          showErrors={showErrors}
          onEdit={(id, v) => {
            setFormError(null);
            setEdits((e) => ({ ...e, [id]: v }));
          }}
        />
      )}
      {step === 'review' && <ReviewStep proposal={proposal} values={values} confirm={confirm} onConfirm={setConfirm} />}

      {start.isPending && (
        <p className="rounded-md bg-info/10 p-3 text-body-sm font-medium text-info" role="status" data-testid="start-progress">
          {t('accounts.start.starting')}
        </p>
      )}
      <FormError message={formError} onRetry={step === 'review' && confirm ? () => start.mutate() : undefined} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {idx > 0 && (
            <Button variant="secondary" onClick={back} disabled={start.isPending}>
              {t('accounts.start.back')}
            </Button>
          )}
          {step === 'check' && (
            <Button variant="ghost" onClick={refresh}>
              {t('accounts.start.check.again')}
            </Button>
          )}
        </div>
        {step !== 'review' ? (
          <Button onClick={next} disabled={nextDisabled}>
            {t('accounts.start.next')}
          </Button>
        ) : (
          <Button size="lg" loading={start.isPending} disabled={!confirm || start.isPending || hasErrors} onClick={() => start.mutate()}>
            {t('accounts.start.startButton')}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Start ledger (owner): the go-live of the books. Four steps: check, what the
 * app computed, what you type, review and Start. Every problem shows inline.
 */
export default function StartLedgerPage() {
  const { t } = useTranslation();
  const status = useLedgerStatus();
  const [done, setDone] = useState(null); // { ...result } after Start, {} when it had already started

  if (done) return <DoneScreen result={done} />;
  if (status.isLoading) return <Skeleton className="mx-auto h-40 w-full max-w-[860px]" />;
  if (status.isError) {
    return <FormError message={t('accounts.start.errors.load')} onRetry={() => status.refetch()} />;
  }
  const s = status.data;
  // Already started (and finished): the books are the place to be
  if (done === false || (s?.started && !s.openingPending)) return <Navigate to="/accounts/trial-balance" replace />;
  if (!s) return <EmptyState title={t('accounts.start.errors.load')} />;
  return <Wizard resuming={s.openingPending === true} onDone={(r) => setDone(r ?? false)} />;
}
