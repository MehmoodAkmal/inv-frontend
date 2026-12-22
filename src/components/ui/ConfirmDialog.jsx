import { useTranslation } from 'react-i18next';
import Modal from './Modal';
import Spinner from './Spinner';

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  loading = false,
  children,
}) {
  const { t } = useTranslation();
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <p className="text-sm text-gray-600 mb-6 dark:text-muted">{message}</p>
      {children ? <div className="mb-6">{children}</div> : null}
      <div className="flex justify-end gap-3">
        <button className="btn-secondary" onClick={onClose} disabled={loading}>
          {t('common.cancel')}
        </button>
        <button className="btn-danger" onClick={onConfirm} disabled={loading}>
          {loading ? <Spinner size="sm" className="me-2" /> : null}
          {t('common.confirm')}
        </button>
      </div>
    </Modal>
  );
}
