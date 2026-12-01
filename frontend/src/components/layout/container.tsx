import type { HTMLAttributes } from 'react';

export function Container({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`mx-auto w-full max-w-[88rem] px-4 sm:px-6 lg:px-8 ${className}`} {...props} />;
}
