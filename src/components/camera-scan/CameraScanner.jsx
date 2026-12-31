import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogClose, DialogContent, DialogFooter, cn } from '../../design-system';
import { useScanGuard } from '../../utils/useScanGuard';
import { loadDecoder } from './decoder';
import { signalRead } from './feedback';
import { createScanGate } from './scanGate';
import { useCameraStream } from './useCameraStream';

const DECODE_GAP_MS = 150;

const TONES = {
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  danger: 'bg-danger/10 text-danger',
};

// The whole screen on phones, a dialog in the middle on tablets and computers
const FULL_ON_PHONE = cn(
  'max-sm:left-0 max-sm:top-0 max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:w-screen max-sm:max-w-none',
  'max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 max-sm:data-[state=open]:animate-none'
);

function ScannerBody({ onCode, message, footer, paused, once, onClose }) {
  const { t } = useTranslation();
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const camera = useCameraStream(videoRef);
  const [gate] = useState(() => createScanGate());
  const [detector, setDetector] = useState(null);
  const [decoderFailed, setDecoderFailed] = useState(false);
  const [decoderTry, setDecoderTry] = useState(0);
  const [reads, setReads] = useState(0); // drives the flash
  const [faded, setFaded] = useState(0);
  const flash = reads > faded;
  const [torch, setTorch] = useState(null); // the track whose light is on
  const busy = useRef(false); // one decode at a time
  const finished = useRef(false);

  const latest = useRef({ onCode, paused, onClose, once });
  useLayoutEffect(() => {
    latest.current = { onCode, paused, onClose, once };
  });

  const [read] = useState(() => (code) => {
    if (finished.current || latest.current.paused) return;
    signalRead();
    setReads((n) => n + 1);
    latest.current.onCode(code);
    if (latest.current.once) {
      finished.current = true;
      latest.current.onClose();
    }
  });

  // A USB scanner used while the camera is open: same as a camera read, and its Enter presses nothing
  useScanGuard({ scopeRef: rootRef, onScan: read });

  useEffect(() => {
    let gone = false;
    loadDecoder().then(
      (loaded) => !gone && setDetector(loaded),
      () => !gone && setDecoderFailed(true)
    );
    return () => {
      gone = true;
    };
  }, [decoderTry]);

  useEffect(() => {
    if (!detector || camera.status !== 'live' || paused) return undefined;
    let stopped = false;
    let timer;
    gate.hold(Date.now());
    const tick = async () => {
      const video = videoRef.current;
      if (!busy.current && video && video.readyState >= 2) {
        busy.current = true;
        try {
          const found = await detector.detect(video);
          if (!stopped) {
            const now = Date.now();
            // One code per picture, so each is added before the next is looked at
            const hit = found.map((f) => String(f.rawValue ?? '').trim()).find((code) => code && gate.see(code, now));
            if (hit) read(hit);
          }
        } catch {
          // one bad picture: try the next
        } finally {
          busy.current = false;
        }
      }
      if (!stopped) timer = setTimeout(tick, DECODE_GAP_MS);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [detector, camera.status, paused, gate, read]);

  useEffect(() => {
    const timer = setTimeout(() => setFaded(reads), 200);
    return () => clearTimeout(timer);
  }, [reads]);

  const canTorch = Boolean(camera.track?.getCapabilities?.().torch);
  const torchOn = Boolean(torch) && torch === camera.track;
  const toggleTorch = () => {
    const track = camera.track;
    track
      .applyConstraints({ advanced: [{ torch: !torchOn }] })
      .then(() => setTorch(torchOn ? null : track))
      .catch(() => {});
  };

  const error = camera.error ?? (decoderFailed ? 'decoder' : null);
  const retry = () => {
    if (decoderFailed) {
      setDecoderFailed(false);
      setDecoderTry((n) => n + 1);
    }
    if (camera.error) camera.retry();
  };
  const wait = camera.status === 'starting' ? t('camera.starting') : !detector ? t('camera.loading') : null;

  return (
    <div ref={rootRef} className="flex flex-col gap-3" data-testid="camera-scanner">
      <div className="relative aspect-[4/3] max-h-[50dvh] w-full overflow-hidden rounded-lg bg-black">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          autoPlay
          muted
          playsInline
          aria-label={t('camera.video')}
        />
        {!error && !wait && (
          <div className="pointer-events-none absolute inset-x-8 inset-y-1/4 rounded-lg border-2 border-white/80" aria-hidden="true" />
        )}
        {flash && <div className="pointer-events-none absolute inset-0 bg-success/40" data-testid="camera-flash" aria-hidden="true" />}
        {!error && wait && (
          <p role="status" className="absolute inset-0 flex items-center justify-center px-4 text-center text-body-sm text-white">
            {wait}
          </p>
        )}
        {error && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-surface-raised p-4 text-center">
            <p className="text-body-sm font-medium text-fg">{t(`camera.errors.${error}`)}</p>
            <Button className="min-h-touch" onClick={retry}>
              {t('camera.retry')}
            </Button>
          </div>
        )}
      </div>

      <div role="status" aria-live="polite" data-testid="camera-message">
        {message && (
          // The key makes the same words be read out again after the next scan
          <p key={message.at} className={cn('rounded-md px-3 py-2 text-body-sm font-medium', TONES[message.tone])}>
            {message.text}
            {message.code && (
              <bdi dir="ltr" className="ms-2 break-all font-semibold">
                {message.code}
              </bdi>
            )}
          </p>
        )}
      </div>

      {message?.onAddOne && (
        <Button
          size="lg"
          variant="secondary"
          onClick={() => {
            signalRead();
            message.onAddOne();
          }}
        >
          {t('camera.addOne')}
        </Button>
      )}

      {(canTorch || camera.canSwitch) && (
        <div className="flex flex-wrap gap-2">
          {canTorch && (
            <Button variant="secondary" className="min-h-touch flex-1" aria-pressed={torchOn} onClick={toggleTorch}>
              {t(torchOn ? 'camera.lightOff' : 'camera.lightOn')}
            </Button>
          )}
          {camera.canSwitch && (
            <Button variant="secondary" className="min-h-touch flex-1" onClick={camera.switchCamera}>
              {t('camera.switch')}
            </Button>
          )}
        </div>
      )}

      {footer}

      <DialogFooter className="pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <DialogClose asChild>
          <Button size="lg" className="w-full">
            {t('camera.done')}
          </Button>
        </DialogClose>
      </DialogFooter>
    </div>
  );
}

/**
 * Scan barcodes with the camera. Stays open after a scan.
 *
 * onCode(code)  a code was read
 * message       what it did: { tone, text, code?, at?, onAddOne? } or null
 * footer        anything under the message
 * paused        keep the camera on but stop reading (a question is waiting)
 * once          close after the first code
 * onCloseAutoFocus  call preventDefault() to choose where focus goes; else back to the opener
 */
export default function CameraScanner({ open, onOpenChange, onCloseAutoFocus, ...props }) {
  const { t } = useTranslation();
  const opener = useRef(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('camera.title')}
        description={t('camera.hint')}
        className={FULL_ON_PHONE}
        onOpenAutoFocus={() => {
          opener.current = document.activeElement;
        }}
        onCloseAutoFocus={(e) => {
          onCloseAutoFocus?.(e);
          if (e.defaultPrevented) return;
          e.preventDefault();
          if (opener.current?.isConnected) opener.current.focus();
        }}
      >
        <ScannerBody {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
