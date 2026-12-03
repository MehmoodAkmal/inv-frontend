import { BRANCH_BG_CLASSES } from '../../design-system';

const TOKENS = [
  ['surface', 'bg-surface'],
  ['surface-raised', 'bg-surface-raised'],
  ['border', 'bg-border'],
  ['text', 'bg-fg'],
  ['text-muted', 'bg-muted'],
  ['primary', 'bg-primary'],
  ['success', 'bg-success'],
  ['warning', 'bg-warning'],
  ['danger', 'bg-danger'],
  ['info', 'bg-info'],
];

export function ColorSwatches() {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {TOKENS.map(([name, cls]) => (
          <div key={name} className="flex items-center gap-2">
            <span
              className={`h-8 w-8 shrink-0 rounded-md ring-1 ring-fg/15 ${cls}`}
              aria-hidden="true"
            />
            <span className="text-caption text-muted">{name}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {BRANCH_BG_CLASSES.map((cls, i) => (
          <div key={cls} className="flex items-center gap-1.5">
            <span className={`h-6 w-6 rounded-full ring-1 ring-fg/15 ${cls}`} aria-hidden="true" />
            <span className="text-caption text-muted">branch-{i + 1}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const SIZES = [
  ['text-display', '32 · display'],
  ['text-title', '24 · title'],
  ['text-title-sm', '20 · title-sm'],
  ['text-body', '16 · body'],
  ['text-body-sm', '14 · body-sm'],
  ['text-caption', '12 · caption'],
];

export function TypeScale() {
  return (
    <div className="flex flex-col gap-1">
      {SIZES.map(([cls, label]) => (
        <p key={cls} className={`${cls} text-fg`}>
          {label}
        </p>
      ))}
      <p className="money text-body text-fg">Rs. 1,234,567.00 · tabular numbers (.money)</p>
      <p className="text-body text-fg" lang="ur" dir="rtl">
        گاہکوں کا ادھار — اردو متن
      </p>
    </div>
  );
}
