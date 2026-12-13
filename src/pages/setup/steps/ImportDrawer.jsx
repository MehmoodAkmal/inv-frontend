import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Drawer, DrawerContent, FormError, Textarea, cn, focusRing } from '../../../design-system';
import { createCategory } from '../../../services/categoryService';
import { createItem } from '../../../services/itemService';
import { EXAMPLE_CSV, categoriesToCreate, readImport } from '../csvImport';
import { runImport } from '../runImport';
import ProgressBar from '../parts/ProgressBar';
import Notice from '../parts/Notice';
import ImportPreview from './ImportPreview';

function downloadExample() {
  const blob = new Blob([EXAMPLE_CSV], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'products-example.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ImportFlow({ categories, items, onClose }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileError, setFileError] = useState(false);
  const [stage, setStage] = useState('input'); // input | preview | running | summary
  const [check, setCheck] = useState(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState(null);
  const stopped = useRef(false);
  // Closing the panel stops the import after the product being saved
  useEffect(() => () => {
    stopped.current = true;
  }, []);

  const readFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(false);
    const reader = new FileReader();
    reader.onload = () => {
      setText(String(reader.result ?? ''));
      setFileName(file.name);
    };
    // Shown under the file button, not in a toast
    reader.onerror = () => {
      setFileName('');
      setFileError(true);
    };
    reader.readAsText(file);
  };

  const runCheck = () => {
    const r = readImport(text, {
      names: items.map((i) => i.name),
      skus: items.map((i) => i.sku),
      barcodes: items.map((i) => i.barcode),
    });
    setCheck(r);
    setStage('preview');
  };

  const start = async () => {
    setStage('running');
    stopped.current = false;
    const res = await runImport({
      rows: check.rows,
      categories,
      api: { createCategory, createItem },
      onProgress: setProgress,
      shouldStop: () => stopped.current,
    });
    qc.invalidateQueries({ queryKey: ['setup'] });
    qc.invalidateQueries({ queryKey: ['items'] });
    qc.invalidateQueries({ queryKey: ['categories'] });
    setResult(res);
    setStage('summary');
    if (res.created.length) toast.success(t('setup.import.createdToast', { count: res.created.length }));
  };

  const good = check?.rows.filter((r) => r.errors.length === 0) ?? [];
  const badCount = (check?.rows.length ?? 0) - good.length;
  const newCats = check ? categoriesToCreate(check.rows, categories) : [];

  if (stage === 'input') {
    return (
      <div className="flex flex-col gap-4 px-4 pb-4">
        <p className="text-body-sm text-muted">{t('setup.import.intro')}</p>
        <Notice tone="info" title={t('setup.import.columnsTitle')}>
          <p>{t('setup.import.columnsBody')}</p>
          <button type="button" onClick={downloadExample} className={cn('mt-2 min-h-touch rounded font-semibold text-primary underline', focusRing)}>
            {t('setup.import.downloadExample')}
          </button>
        </Notice>
        <div>
          <label className={cn('inline-flex min-h-touch cursor-pointer items-center gap-2 rounded-md border border-border bg-surface-raised px-4 text-body-sm font-semibold text-fg hover:bg-surface focus-within:ring-2 focus-within:ring-ring')}>
            <input type="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only" onChange={readFile} />
            {t('setup.import.chooseFile')}
          </label>
          {fileName && <p className="mt-1 text-caption text-muted">{t('setup.import.fileLoaded', { name: fileName })}</p>}
          {fileError && <FormError message={t('setup.import.fileError')} className="mt-2" />}
        </div>
        <Textarea
          label={t('setup.import.pasteLabel')}
          dir="ltr"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={EXAMPLE_CSV}
          textareaClassName="font-mono text-caption"
        />
        <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-border bg-surface-raised px-4 py-3">
          <Button onClick={runCheck} disabled={!text.trim()} className="flex-1">
            {t('setup.import.checkList')}
          </Button>
        </div>
      </div>
    );
  }

  if (stage === 'preview') {
    return (
      <div className="flex flex-col gap-4 px-4 pb-4">
        {check.missingColumns.length > 0 ? (
          <Notice tone="danger" title={t('setup.import.missingColumns')}>
            {check.missingColumns.map((c) => t(`setup.import.columns.${c}`)).join(', ')}
          </Notice>
        ) : check.rows.length === 0 ? (
          <Notice tone="warning">{t('setup.import.noRows')}</Notice>
        ) : (
          <>
            <p className="text-body-sm text-fg">
              {t('setup.import.readyCount', { count: good.length })}
              {badCount > 0 && <span className="text-danger"> {t('setup.import.problemCount', { count: badCount })}</span>}
            </p>
            {check.tooMany && <Notice tone="warning">{t('setup.import.tooMany', { max: check.rows.length })}</Notice>}
            {newCats.length > 0 && (
              <p className="text-body-sm text-muted">{t('setup.import.newCategories', { names: newCats.join(', ') })}</p>
            )}
            <ImportPreview rows={check.rows} />
          </>
        )}
        <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-border bg-surface-raised px-4 py-3">
          <Button variant="secondary" onClick={() => setStage('input')}>
            {t('setup.back')}
          </Button>
          <Button onClick={start} disabled={good.length === 0} className="flex-1">
            {t('setup.import.start', { count: good.length })}
          </Button>
        </div>
      </div>
    );
  }

  if (stage === 'running') {
    return (
      <div className="flex flex-col gap-3 px-4 pb-4" aria-live="polite">
        <p className="text-body-sm font-medium text-fg">{t('setup.import.running', { done: progress.done, total: progress.total })}</p>
        <ProgressBar value={progress.done} max={progress.total || 1} label={t('setup.import.progressLabel')} />
        <Button variant="secondary" onClick={() => {
            stopped.current = true;
          }} className="self-start">
          {t('setup.import.stop')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 px-4 pb-4" aria-live="polite">
      <Notice tone={result.created.length ? 'success' : 'warning'} title={t('setup.import.summaryTitle')}>
        {t('setup.import.summary', { created: result.created.length, skipped: result.skipped.length })}
      </Notice>
      {result.skipped.length > 0 && (
        <div>
          <h3 className="mb-2 text-body-sm font-semibold text-fg">{t('setup.import.skippedTitle')}</h3>
          <ul className="divide-y divide-border rounded-md border border-border">
            {result.skipped.map((s) => (
              <li key={s.line} className="px-3 py-2 text-body-sm">
                <p className="font-medium text-fg">
                  {t('setup.import.rowName', { line: s.line, name: s.name || '—' })}
                </p>
                <p className="text-caption text-danger">
                  {[s.error ? t(s.error.key, s.error.values) : null, s.message].filter(Boolean).join(' — ')}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-border bg-surface-raised px-4 py-3">
        <Button onClick={onClose} className="flex-1">
          {t('setup.import.done')}
        </Button>
      </div>
    </div>
  );
}

/** "Import from a spreadsheet" side panel: paste or upload → check → import → summary. */
export default function ImportDrawer({ open, onOpenChange, categories, items }) {
  const { t } = useTranslation();
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent title={t('setup.import.title')} className="w-[min(56rem,100vw)]">
        {open && <ImportFlow categories={categories} items={items} onClose={() => onOpenChange(false)} />}
      </DrawerContent>
    </Drawer>
  );
}
