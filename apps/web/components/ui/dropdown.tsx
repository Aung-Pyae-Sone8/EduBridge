'use client';

import * as Dropdown from '@radix-ui/react-dropdown-menu';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const Menu = Dropdown.Root;
export const MenuTrigger = Dropdown.Trigger;
export const MenuLabel = Dropdown.Label;
export const MenuSeparator = Dropdown.Separator;

export function MenuContent({
  className,
  children,
  ...props
}: ComponentProps<typeof Dropdown.Content>) {
  return (
    <Dropdown.Portal>
      <Dropdown.Content
        align="end"
        sideOffset={8}
        className={cn(
          'z-50 min-w-52 rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-lg',
          className,
        )}
        {...props}
      >
        {children}
      </Dropdown.Content>
    </Dropdown.Portal>
  );
}
export function MenuItem({
  className,
  ...props
}: ComponentProps<typeof Dropdown.Item>) {
  return (
    <Dropdown.Item
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-muted data-disabled:opacity-50 [&_svg]:size-4',
        className,
      )}
      {...props}
    />
  );
}
