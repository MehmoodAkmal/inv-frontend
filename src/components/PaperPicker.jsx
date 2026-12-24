import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RadioGroup } from '../design-system';
import { PAPERS, readReceiptPaper, saveReceiptPaper } from '../utils/receiptPaper';

/** 80 mm or 58 mm paper, next to a print button. Remembered on this device; printing reads it from there. */
export default function PaperPicker({ className }) {
  const { t } = useTranslation();
  const [paper, setPaper] = useState(readReceiptPaper);
  return (
    <RadioGroup
      variant="pills"
      className={className}
      label={t('receipt.paper')}
      value={paper}
      onChange={(v) => {
        saveReceiptPaper(v);
        setPaper(v);
      }}
      options={PAPERS.map((mm) => ({ value: mm, label: t('receipt.paperMm', { mm }) }))}
    />
  );
}
