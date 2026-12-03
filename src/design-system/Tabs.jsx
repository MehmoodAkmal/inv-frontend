import * as RadixTabs from '@radix-ui/react-tabs';
import { cn, focusRing } from './cn';

export const Tabs = RadixTabs.Root;

export function TabsList({ className, ...props }) {
  return (
    <RadixTabs.List
      className={cn(
        'inline-flex max-w-full gap-1 overflow-x-auto border-b border-border',
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }) {
  return (
    <RadixTabs.Trigger
      className={cn(
        '-mb-px inline-flex min-h-touch items-center whitespace-nowrap border-b-2 border-transparent px-4 text-body-sm font-medium text-muted',
        'hover:text-fg data-[state=active]:border-primary data-[state=active]:text-fg disabled:opacity-50',
        focusRing,
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }) {
  return <RadixTabs.Content className={cn('pt-4 focus:outline-none', className)} {...props} />;
}
