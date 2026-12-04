import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { BranchDot, Button, Select, buttonVariants, cn } from '../../../design-system';
import LanguageSwitch from '../../../navigation/LanguageSwitch';
import ThemeSwitch from '../../../navigation/ThemeSwitch';
import { useOnline } from '../offline/connectivity';
import { useSaleSync } from '../offline/saleSyncContext';
import { useCounterBranch } from '../useCounterBranch';
import CounterIcon from './CounterIcon';
import CounterUserMenu from './CounterUserMenu';
import { ConnectionChip, WaitingChip } from './StatusChips';
import WaitingDialog from './WaitingDialog';

function BranchControl() {
  const { t } = useTranslation();
  const { isOwner, branchId, branchName, branches, choose } = useCounterBranch();
  if (!isOwner) {
    return (
      <span className="flex min-w-0 items-center gap-2 text-body-sm font-semibold text-fg" data-testid="counter-branch">
        <BranchDot className="bg-primary" colorClass="bg-primary" />
        <span className="truncate">{branchName || t('shell.yourBranch')}</span>
      </span>
    );
  }
  return (
    <Select
      aria-label={t('counter.branch.choose')}
      value={branchId ?? undefined}
      onValueChange={choose}
      placeholder={t('counter.branch.choose')}
      options={branches.map((b) => ({ value: b._id, label: b.name }))}
      className="min-w-0 w-full max-w-[13rem]"
      triggerClassName="h-11 w-full min-w-0 font-semibold [&>span:first-child]:truncate"
    />
  );
}

/** Counter top bar: branch, connection, waiting sales, today's sales, language, theme, account. */
export default function CounterTopBar() {
  const { t } = useTranslation();
  const online = useOnline();
  const { pathname } = useLocation();
  const { waitingCount, attentionCount, syncing, sendNow } = useSaleSync();
  const [listOpen, setListOpen] = useState(false);
  const onSales = pathname.startsWith('/pos/sales');

  const send = async () => {
    const res = await sendNow();
    if (res?.sent?.length) toast.success(t('counter.queue.sent', { count: res.sent.length }));
    else if (res?.stopped) toast.error(t('counter.queue.stillOffline'));
  };

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border bg-surface-raised px-2 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <BranchControl />
        <ConnectionChip online={online} />
        <WaitingChip
          waiting={waitingCount}
          attention={attentionCount}
          syncing={syncing}
          onClick={() => setListOpen(true)}
        />
        {waitingCount > 0 && online && (
          <Button size="sm" variant="ghost" className="hidden text-info md:inline-flex" onClick={send} loading={syncing}>
            {t('counter.queue.sendNow')}
          </Button>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Link
          to={onSales ? '/pos' : '/pos/sales'}
          className={cn(buttonVariants({ variant: 'ghost', size: 'md' }), 'hidden h-12 px-3 sm:inline-flex')}
        >
          <CounterIcon name={onSales ? 'cart' : 'clock'} className="h-5 w-5 text-muted" />
          <span className="hidden lg:inline">{onSales ? t('counter.top.newSale') : t('counter.top.todaysSales')}</span>
          <span className="lg:hidden sr-only">{onSales ? t('counter.top.newSale') : t('counter.top.todaysSales')}</span>
        </Link>
        <span className="hidden md:contents">
          <LanguageSwitch />
          <ThemeSwitch />
        </span>
        <CounterUserMenu />
      </div>
      <WaitingDialog open={listOpen} onOpenChange={setListOpen} online={online} />
    </header>
  );
}
