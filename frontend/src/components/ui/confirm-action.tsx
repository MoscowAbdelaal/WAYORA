'use client';

import { createRoot } from 'react-dom/client';
import { ConfirmDialog } from './confirm-dialog';

type ConfirmActionOptions = {
  title: string;
  description: string;
  confirmLabel?: string;
};

/** Opens the shared, keyboard-accessible WAYORA dialog for imperative flows. */
export function confirmAction({ title, description, confirmLabel }: ConfirmActionOptions): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  return new Promise((resolve) => {
    const finish = (confirmed: boolean) => {
      resolve(confirmed);
      root.unmount();
      host.remove();
    };
    root.render(
      <ConfirmDialog
        open
        title={title}
        confirmLabel={confirmLabel}
        onCancel={() => finish(false)}
        onConfirm={() => finish(true)}
      >
        {description}
      </ConfirmDialog>,
    );
  });
}
