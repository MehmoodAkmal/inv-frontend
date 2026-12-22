import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { duplicateInfo, duplicateKey, useDuplicate } from './duplicates';

/**
 * The "already in your list" flow for customer forms: the server's 409 becomes a
 * notice (Save anyway / Turn it back on) instead of a dead end.
 *
 *   const flow = useDuplicateFlow({ editing, reactivateFn, onReactivated });
 *   onSubmit: (vals, { setFieldError }) => flow.guard(vals, (v) => send(v), setFieldError)
 *   const dup = flow.dupBox.forKey(duplicateKey(values));
 *   <DuplicateNotice info={dup} onSaveAnyway={() => flow.saveAnyway(handleSubmit)}
 *     onReactivate={() => flow.reactivate(dup, setServerError)} allowReactivate={flow.allowReactivate} />
 */
export default function useDuplicateFlow({ editing = false, reactivateFn, onReactivated }) {
  const { t } = useTranslation();
  const dupBox = useDuplicate();
  const forceRef = useRef(false);
  const [reactivating, setReactivating] = useState(false);

  /** Run a request: a duplicate refusal is shown as a notice (false), anything else is thrown to the form. */
  const guard = async (values, send, setFieldError) => {
    const force = forceRef.current;
    forceRef.current = false;
    try {
      await send(force ? { ...values, confirmDuplicate: true } : values);
      return true;
    } catch (err) {
      const info = duplicateInfo(err);
      if (!info) throw err;
      dupBox.show(info, duplicateKey(values));
      setFieldError?.('name', 'duplicates.nameField');
      return false;
    }
  };
  /** "Save anyway": the next submit carries confirmDuplicate. */
  const saveAnyway = (submit) => {
    forceRef.current = true;
    submit();
  };
  /** Turn the old record back on instead of adding a new one. */
  const reactivate = async (info, setServerError) => {
    setReactivating(true);
    try {
      const res = await reactivateFn(info.existingId);
      toast.success(t('duplicates.reactivated', { name: info.existingName ?? '' }));
      await onReactivated?.(res?.data?.data);
    } catch (err) {
      setServerError(err);
    } finally {
      setReactivating(false);
    }
  };
  return { dupBox, guard, saveAnyway, reactivate, reactivating, allowReactivate: !editing };
}
