import { useTranslation } from 'react-i18next';
import { Drawer, DrawerContent } from '../../design-system';
import SupplierForm from './SupplierForm';

/** Drawer to add a supplier (supplier = null) or edit one. */
export default function SupplierFormDrawer({ open, onOpenChange, supplier, onSaved }) {
  const { t } = useTranslation();
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        title={supplier ? t('suppliers.form.editTitle') : t('suppliers.form.addTitle')}
        className="w-[min(28rem,100vw)]"
      >
        {open && (
          <div className="px-4 pb-4">
            <SupplierForm
              key={supplier?._id ?? 'new'}
              supplier={supplier}
              onDone={(saved) => {
                onOpenChange(false);
                onSaved?.(saved);
              }}
            />
          </div>
        )}
      </DrawerContent>
    </Drawer>
  );
}
