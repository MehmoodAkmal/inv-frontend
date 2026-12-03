import * as RadixTooltip from '@radix-ui/react-tooltip';
import { cn } from './cn';

export const TooltipProvider = RadixTooltip.Provider;

/**
 * Short hint shown on hover and keyboard focus. The child must be focusable
 * (a button or link). Don't put essential information only in a tooltip.
 */
export default function Tooltip({ content, side = 'top', children, className }) {
  return (
    <RadixTooltip.Provider delayDuration={300}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content
            side={side}
            sideOffset={6}
            className={cn(
              'z-50 max-w-xs rounded-md bg-fg px-2.5 py-1.5 text-caption font-medium text-surface-raised shadow-md',
              className
            )}
          >
            {content}
            <RadixTooltip.Arrow className="fill-fg" />
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}
