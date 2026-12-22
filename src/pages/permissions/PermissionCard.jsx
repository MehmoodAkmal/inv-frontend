import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Card, Checkbox } from '../../design-system';

/**
 * One set of access boxes, grouped by module. Used for a role (Permissions) and
 * for one person (StaffPermissions).
 *
 * `changed` lists the unsaved "module.action" keys. For one person, `isCustom`
 * says whether a box has its own setting or follows the shop setting.
 */
export default function PermissionCard({
  title,
  subtitle,
  permissions,
  catalog,
  changed = [],
  isCustom,
  onToggle,
}) {
  const { t } = useTranslation();
  const [openModules, setOpenModules] = useState(() => new Set());
  const toggleModule = (module) =>
    setOpenModules((current) => {
      const next = new Set(current);
      if (next.has(module)) next.delete(module);
      else next.add(module);
      return next;
    });
  const enabledCount = Object.entries(catalog).reduce(
    (total, [module, actions]) =>
      total + actions.filter((action) => permissions?.[module]?.[action]).length,
    0
  );
  const totalCount = Object.values(catalog).reduce((total, actions) => total + actions.length, 0);
  const changedModules = new Set(changed.map((key) => key.split('.')[0]));
  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-4 bg-primary/5 border-b border-border flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-fg ">{title}</h2>
          <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {changed.length > 0 && (
            <Badge variant="warning">{t('permissions.unsavedRole', { count: changed.length })}</Badge>
          )}
          <Badge variant="primary">
            <bdi>{t('permissions.enabledCount', { enabled: enabledCount, total: totalCount })}</bdi>
          </Badge>
        </div>
      </div>
      <div className="divide-y divide-border">
        {Object.entries(catalog).map(([module, actions]) => {
          const isOpen = openModules.has(module);
          const enabled = actions.filter((action) => permissions?.[module]?.[action]).length;
          return (
            <div key={module}>
              <button
                type="button"
                onClick={() => toggleModule(module)}
                aria-expanded={isOpen}
                className="w-full px-5 py-3 flex items-center justify-between text-start hover:bg-fg/5 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <svg
                    className="w-4 h-4 text-muted rtl:-scale-x-100"
                    aria-hidden="true"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d={isOpen ? 'M5 9l7 7 7-7' : 'M9 5l7 7-7 7'}
                    />
                  </svg>
                  <span className="text-sm font-semibold text-fg">
                    {t(`permissions.modules.${module}`, { defaultValue: module })}
                  </span>
                  {changedModules.has(module) && (
                    <>
                      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-warning" />
                      <span className="sr-only">{t('permissions.changed')}</span>
                    </>
                  )}
                  {isCustom && actions.some((action) => isCustom(module, action)) && (
                    <Badge variant="info">{t('permissions.custom')}</Badge>
                  )}
                </span>
                <span className="text-xs text-muted">
                  <bdi dir="ltr">{enabled}/{actions.length}</bdi>
                </span>
              </button>
              {isOpen && (
                <div className="px-5 pb-4 grid grid-cols-2 gap-x-4">
                  {actions.map((action) => (
                    <Checkbox
                      key={action}
                      label={t(`permissions.actions.${action}`, { defaultValue: action })}
                      hint={
                        isCustom &&
                        (isCustom(module, action) ? (
                          <Badge variant="info">{t('permissions.custom')}</Badge>
                        ) : (
                          t('permissions.shopSetting')
                        ))
                      }
                      checked={Boolean(permissions?.[module]?.[action])}
                      onChange={() => onToggle(module, action)}
                      className="rounded-lg px-2 hover:bg-fg/5"
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
