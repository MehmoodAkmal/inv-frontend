import { Link } from 'react-router-dom';
import DirectionProvider from '../../i18n/DirectionProvider';
import LanguageSwitch from '../../navigation/LanguageSwitch';
import GallerySections from './GallerySections';

/**
 * Dev-only page (/dev/components): every design-system component and its states,
 * shown side by side in light and dark. Pop-ups (dialog, drawer, menus, tooltips)
 * open on top of the page and follow the page theme, not the panel.
 */
export default function ComponentGallery() {
  return (
    <DirectionProvider>
      <div className="min-h-screen bg-surface text-fg">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-raised px-4 py-3">
          <div>
            <h1 className="text-title-sm font-bold">Design system gallery</h1>
            <p className="text-caption text-muted">Development only · src/design-system</p>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitch />
            <Link
              to="/dashboard"
              className="text-body-sm font-medium text-primary underline underline-offset-4"
            >
              Back to app
            </Link>
          </div>
        </header>
        <div className="grid gap-0 xl:grid-cols-2">
          <div className="ds-light bg-surface p-4 text-fg sm:p-6">
            <p className="mb-4 text-caption font-semibold uppercase tracking-wide text-muted">
              Light
            </p>
            <GallerySections />
          </div>
          <div className="dark bg-surface p-4 text-fg sm:p-6">
            <p className="mb-4 text-caption font-semibold uppercase tracking-wide text-muted">
              Dark
            </p>
            <GallerySections />
          </div>
        </div>
      </div>
    </DirectionProvider>
  );
}
