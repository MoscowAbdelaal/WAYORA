import React from 'react';
import { cn } from '../../lib/utils/cn';

export type ContainerProps = React.HTMLAttributes<HTMLDivElement> & {
  size?: 'default' | 'wide' | 'narrow';
};

const widths = {
  default: 'max-w-6xl',
  wide: 'max-w-7xl',
  narrow: 'max-w-3xl',
};

/** Shared page width and responsive horizontal gutters. */
export function Container({ size = 'default', className, ...props }: ContainerProps) {
  return (
    <div
      className={cn('mx-auto w-full px-4 sm:px-6 lg:px-8', widths[size], className)}
      {...props}
    />
  );
}
