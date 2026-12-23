import { cn } from '../../../design-system';

const TONES = {
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  danger: 'bg-danger/10 text-danger',
};

/**
 * What the last scan did. message: { tone, text, code? } or null. The live
 * region stays on the page so screen readers hear each new message. Codes read
 * left to right, also in Urdu.
 */
export default function ScanMessage({ message, className }) {
  return (
    <div role="status" aria-live="polite" data-testid="scan-message" className={cn(!message && 'sr-only', className)}>
      {message && (
        <p className={cn('rounded-md px-3 py-2 text-body-sm font-medium', TONES[message.tone])}>
          {message.text}
          {message.code && (
            <bdi dir="ltr" className="ms-2 break-all font-semibold">
              {message.code}
            </bdi>
          )}
        </p>
      )}
    </div>
  );
}
