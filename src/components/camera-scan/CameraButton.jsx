import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, cn } from '../../design-system';
import { primeBeep } from './feedback';

/**
 * Camera scanning is switched off for now: no button, so the scanner can't be
 * opened anywhere (Counter, Stock in, product form). USB scanners still work.
 * To bring it back, set VITE_CAMERA_SCAN=on and build again.
 */
const cameraScanOn = () => import.meta.env.VITE_CAMERA_SCAN === 'on';

/** True when this device has a camera the page may use (needs HTTPS or localhost). */
function useHasCamera() {
  const [has, setHas] = useState(false);
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) return undefined;
    let gone = false;
    const check = async () => {
      let found = true; // cannot list them: offer the button, opening it will tell
      try {
        if (media.enumerateDevices) found = (await media.enumerateDevices()).some((d) => d.kind === 'videoinput');
      } catch {
        // keep the button
      }
      if (!gone) setHas(found);
    };
    check();
    media.addEventListener?.('devicechange', check);
    return () => {
      gone = true;
      media.removeEventListener?.('devicechange', check);
    };
  }, []);
  return has;
}

/** Opens the camera scanner. Not shown while switched off or on a device without a camera. */
export default function CameraButton(props) {
  return cameraScanOn() ? <OpenCameraButton {...props} /> : null;
}

function OpenCameraButton({ onClick, className, ...props }) {
  const { t } = useTranslation();
  const hasCamera = useHasCamera();
  if (!hasCamera) return null;
  return (
    <Button
      variant="secondary"
      size="icon"
      className={cn('shrink-0', className)}
      aria-label={t('camera.open')}
      title={t('camera.open')}
      onClick={() => {
        primeBeep();
        onClick();
      }}
      {...props}
    >
      <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3 9a2 2 0 012-2h1.5l1.4-2h8.2l1.4 2H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
        />
        <circle cx="12" cy="13" r="3.5" />
      </svg>
    </Button>
  );
}
