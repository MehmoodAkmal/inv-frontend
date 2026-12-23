import { useState } from 'react';
import InstallAppDialog from './InstallAppDialog';
import { showInstallPrompt } from './installPrompt';
import { useInstallApp } from './useInstallApp';

/**
 * For any "Install app" control. `visible` is false inside the installed app.
 * Render `dialog` outside menus and drawers, so it stays open when they close.
 */
export function useInstallAction() {
  const kind = useInstallApp();
  const [open, setOpen] = useState(false);

  const install = () => {
    if (kind !== 'prompt') {
      setOpen(true);
      return;
    }
    // If the browser refuses its dialog, the manual steps are shown instead
    showInstallPrompt().catch(() => setOpen(true));
  };

  return {
    visible: kind !== 'installed',
    install,
    dialog: <InstallAppDialog open={open} onOpenChange={setOpen} kind={kind} />,
  };
}
