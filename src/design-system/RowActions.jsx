import { useRef } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from './cn';

// Outline icons (24x24, stroke) for the common row actions. `icon` may also be a React node.
const ICONS = {
  edit: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z',
  view: 'M15 12a3 3 0 11-6 0 3 3 0 016 0zM2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z',
  ledger:
    'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  archive: 'M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4',
  delete:
    'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16',
  deactivate: 'M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636',
  reactivate:
    'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15',
  lock: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z',
  key: 'M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z',
  close: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z',
  open: 'M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14',
};

function ActionIcon({ icon }) {
  if (!icon) return <span className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (typeof icon !== 'string') return <span className="flex h-4 w-4 shrink-0 items-center">{icon}</span>;
  return (
    <svg
      className="h-4 w-4 shrink-0"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d={ICONS[icon] ?? ''} />
    </svg>
  );
}

const itemClass =
  'flex min-h-touch cursor-pointer select-none items-center gap-3 rounded-md px-3 py-1.5 text-body-sm text-fg outline-none ' +
  'data-[highlighted]:bg-fg/5 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60';
const dangerClass = 'text-danger data-[highlighted]:bg-danger/10';

const stop = (e) => e.stopPropagation();

/**
 * The ⋮ menu at the end of a table row or card.
 *
 *   <RowActions name={row.name} actions={[{ id, label, icon, onSelect | href, danger, hidden, disabled, reason }]} />
 *
 * - `hidden` items are dropped; with nothing left the menu is not shown at all.
 * - `danger` items come last, after a separator, in red.
 * - A `disabled` item shows its `reason` under the label and does nothing.
 * - The menu is not modal, and focus is not pulled back to ⋮ after an item was chosen,
 *   so a dialog opened by the item keeps focus.
 * - `align="end"` is logical (Radix passes the page direction), so it mirrors in Urdu.
 * - Clicks and keys never reach the row (rows that open a drawer on click stay quiet).
 */
export default function RowActions({ name, actions, className }) {
  const { t } = useTranslation();
  const chosen = useRef(false);

  const visible = (actions ?? []).filter((a) => a && !a.hidden);
  if (visible.length === 0) return null;
  const normal = visible.filter((a) => !a.danger);
  const danger = visible.filter((a) => a.danger);

  const renderItem = (action) => {
    const content = (
      <>
        <ActionIcon icon={action.icon} />
        <span className="flex min-w-0 flex-col">
          <span>{action.label}</span>
          {action.disabled && action.reason ? (
            <span className="text-caption text-muted">{action.reason}</span>
          ) : null}
        </span>
      </>
    );
    const select = () => {
      chosen.current = true;
      action.onSelect?.();
    };
    const classes = cn(itemClass, action.danger && dangerClass);
    if (action.href && !action.disabled) {
      return (
        <Menu.Item key={action.id} asChild className={classes} onSelect={select} textValue={action.label}>
          <Link to={action.href}>{content}</Link>
        </Menu.Item>
      );
    }
    return (
      <Menu.Item
        key={action.id}
        className={classes}
        disabled={Boolean(action.disabled)}
        onSelect={action.disabled ? undefined : select}
        textValue={action.label}
      >
        {content}
      </Menu.Item>
    );
  };

  return (
    <Menu.Root
      modal={false}
      onOpenChange={(open) => {
        if (open) chosen.current = false;
      }}
    >
      <Menu.Trigger
        type="button"
        aria-label={name ? t('common.moreActionsFor', { name }) : t('common.moreActions')}
        className={cn(
          'inline-flex min-h-touch min-w-touch items-center justify-center rounded-md text-muted hover:bg-fg/5 hover:text-fg data-[state=open]:bg-fg/5 data-[state=open]:text-fg',
          focusRing,
          className
        )}
        onClick={stop}
        onKeyDown={stop}
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.75" />
          <circle cx="12" cy="12" r="1.75" />
          <circle cx="12" cy="19" r="1.75" />
        </svg>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          side="bottom"
          sideOffset={4}
          collisionPadding={8}
          className="z-50 min-w-[11rem] rounded-lg border border-border bg-surface-raised p-1 text-fg shadow-lg"
          onClick={stop}
          onKeyDown={stop}
          onCloseAutoFocus={(e) => {
            // An item opened a dialog (or moved on): leave focus where that put it
            if (chosen.current) {
              e.preventDefault();
              chosen.current = false;
            }
          }}
        >
          {normal.length > 0 && <Menu.Group>{normal.map(renderItem)}</Menu.Group>}
          {normal.length > 0 && danger.length > 0 && <Menu.Separator className="my-1 h-px bg-border" />}
          {danger.length > 0 && <Menu.Group>{danger.map(renderItem)}</Menu.Group>}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
