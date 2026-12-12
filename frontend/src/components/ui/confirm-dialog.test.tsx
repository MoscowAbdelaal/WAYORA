import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './confirm-dialog';

describe('ConfirmDialog', () => {
  afterEach(() => {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  function mockDialogApi() {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', ''); } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open'); } });
  }

  it('opens modally and exposes cancel and confirm actions', () => {
    mockDialogApi();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmDialog open title="Deactivate account?" onCancel={onCancel} onConfirm={onConfirm}>This action signs you out.</ConfirmDialog>);
    expect(screen.getByRole('dialog', { name: 'Deactivate account?' })).toHaveAttribute('open');
    expect(screen.getByRole('dialog', { name: 'Deactivate account?' })).toHaveClass('fixed', 'inset-0', 'm-auto');
    expect(screen.getByText('This action signs you out.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('prevents closing while a destructive request is in progress', () => {
    mockDialogApi();
    const onCancel = vi.fn();
    render(<ConfirmDialog open busy title="Deleting" onCancel={onCancel} onConfirm={vi.fn()}>Please wait.</ConfirmDialog>);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Working…' })).toBeDisabled();
  });
});
