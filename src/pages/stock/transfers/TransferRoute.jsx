import { useTranslation } from 'react-i18next';
import { BranchDot, branchColorClass } from '../../../design-system';
import { idOf, nameOf } from '../stockShared';

/** "Lahore → Multan" with branch colour dots (arrow flips in Urdu). */
export default function TransferRoute({ transfer, branches, className }) {
  const { t } = useTranslation();
  const from = transfer.fromBranchId;
  const to = transfer.toBranchId;
  return (
    <span className={className}>
      <span className="inline-flex items-center gap-1.5">
        <BranchDot colorClass={branchColorClass(idOf(from), branches)} />
        {nameOf(from, branches)}
      </span>
      <span aria-hidden="true" className="mx-1.5 text-muted rtl:inline-block rtl:-scale-x-100">→</span>
      <span className="sr-only">{t('transfers.to')}</span>
      <span className="inline-flex items-center gap-1.5">
        <BranchDot colorClass={branchColorClass(idOf(to), branches)} />
        {nameOf(to, branches)}
      </span>
    </span>
  );
}
