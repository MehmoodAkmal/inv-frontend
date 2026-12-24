import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useAuth } from '../../../context/AuthContext';
import { BranchDot, Button, Select, buttonVariants, cn } from '../../../design-system';
import LanguageSwitch from '../../../navigation/LanguageSwitch';
import NavIcon from '../../../navigation/navIcons';
import ThemeSwitch from '../../../navigation/ThemeSwitch';
import { useOnline } from '../offline/connectivity';
import { useSaleSync } from '../offline/saleSyncContext';
import { useCounterBranch } from '../useCounterBranch';
import { needsAttention, othersInShop } from '../unsentSales';
import CounterIcon from './CounterIcon';
import CounterUserMenu from './CounterUserMenu';
import { ConnectionChip, WaitingChip } from './StatusChips';
import WaitingDialog from './WaitingDialog';

function BranchControl() {
  const { t } = useTranslation();
  const { isOwner, branchId, branchName, branches, multiBranch, choose } = useCounterBranch();
  if (!isOwner || !multiBranch) {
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

/** Counter top bar: main menu, branch, connection, waiting sales, today's sales, language, theme, account. */
export default function CounterTopBar() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const online = useOnline();
  const { pathname } = useLocation();
  // Cashiers work only at the Counter; everyone else can go back to the app
  const showMainMenu = user?.role !== 'cashier';
  const { waitingCount, attentionCount, others = [], syncing, sendNow } = useSaleSync();
  const othersHere = othersInShop(others, user);
  const [listOpen, setListOpen] = useState(false);
  const [stillOffline, setStillOffline] = useState(false);
  // Today's sales and Check stock lead back to the Counter
  const awayFromSelling = pathname.startsWith('/pos/');

  // Could not reach the server: open the waiting list, which says so inline.
  const send = async () => {
    setStillOffline(false);
    const res = await sendNow();
    if (res?.sent?.length) toast.success(t('counter.queue.sent', { count: res.sent.length }));
    else if (res?.stopped) {
      setStillOffline(true);
      setListOpen(true);
    }
  };

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border bg-surface-raised px-2 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {showMainMenu && (
          <>
            <Link
              to="/dashboard"
              aria-label={t('counter.top.backToApp')}
              className={cn(buttonVariants({ variant: 'ghost', size: 'md' }), 'h-12 shrink-0 gap-2 px-2 sm:px-3')}
              data-testid="counter-main-menu"
            >
              <NavIcon name="home" className="h-5 w-5 text-muted" />
              <span className="hidden lg:inline">{t('counter.top.mainMenu')}</span>
            </Link>
            <span className="h-8 w-px shrink-0 bg-border" aria-hidden="true" />
          </>
        )}
        <BranchControl />
        <ConnectionChip online={online} />
        <WaitingChip
          waiting={waitingCount}
          attention={attentionCount}
          others={othersHere.length}
          othersAttention={othersHere.filter(needsAttention).length}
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
          to={awayFromSelling ? '/pos' : '/pos/sales'}
          className={cn(buttonVariants({ variant: 'ghost', size: 'md' }), 'hidden h-12 px-3 sm:inline-flex')}
        >
          <CounterIcon name={awayFromSelling ? 'cart' : 'clock'} className="h-5 w-5 text-muted" />
          <span className="hidden lg:inline">{awayFromSelling ? t('counter.top.newSale') : t('counter.top.todaysSales')}</span>
          <span className="lg:hidden sr-only">{awayFromSelling ? t('counter.top.newSale') : t('counter.top.todaysSales')}</span>
        </Link>
        <span className="hidden md:contents">
          <LanguageSwitch />
          <ThemeSwitch />
        </span>
        <CounterUserMenu />
      </div>
      <WaitingDialog
        open={listOpen}
        onOpenChange={setListOpen}
        online={online}
        stillOffline={stillOffline}
        onStillOffline={setStillOffline}
      />
    </header>
  );
}
