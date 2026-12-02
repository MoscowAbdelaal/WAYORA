"use client";

import {
  useEffect,
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type InputHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "../../components/ui/button";
import { TextField } from "../../components/ui/text-field";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { dashboardMessage } from "./access";
import { backendFieldErrors, type FieldErrors } from "./validation";

export const ValidationContext = createContext<FieldErrors>({});

export const inputStyle =
  "min-h-10 w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950";
export function Select({
  label,
  name,
  options,
  defaultValue = "",
  value,
  onChange,
}: {
  label: string;
  name: string;
  options: readonly string[];
  defaultValue?: string;
  value?: string;
  onChange?: (event: React.ChangeEvent<HTMLSelectElement>) => void;
}) {
  const id = useId();
  const errors = useContext(ValidationContext);
  const error = errors[name];
  return (
    <div className="flex flex-col gap-1 text-sm font-medium">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        name={name}
        {...(value === undefined ? { defaultValue } : { value })}
        onChange={onChange}
        className={inputStyle}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option || "All"}
          </option>
        ))}
      </select>
      {error && (
        <span
          id={`${id}-error`}
          role="alert"
          className="text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </span>
      )}
    </div>
  );
}
export function Field({
  label,
  name,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  hint?: string;
}) {
  const id = useId();
  const errors = useContext(ValidationContext);
  return (
    <TextField
      {...props}
      id={props.id ?? id}
      label={label}
      name={name}
      hint={hint}
      error={errors[name]}
      autoComplete={
        props.autoComplete ??
        (props.type === "password" ? "new-password" : "off")
      }
    />
  );
}
export function formValues(form: HTMLFormElement) {
  return Object.fromEntries(
    [...new FormData(form).entries()].map(([key, value]) => [
      key,
      key === "temporaryPassword" ? String(value) : String(value).trim(),
    ]),
  );
}
export function Table({
  headers,
  children,
}: {
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="max-w-full overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-700">
      <table className="w-full text-left text-sm">
        <thead className="bg-zinc-100 dark:bg-zinc-900">
          <tr>
            {headers.map((header) => (
              <th
                key={header}
                className="whitespace-nowrap p-3 font-semibold"
                scope="col"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {children}
        </tbody>
      </table>
    </div>
  );
}
export function Cell({ children }: { children: ReactNode }) {
  return <td className="max-w-sm break-words p-3 align-top">{children}</td>;
}
export function Pager({
  page,
  totalPages,
  total,
  busy,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  busy: boolean;
  onPage: (page: number) => void;
}) {
  return (
    <nav
      aria-label="Results pagination"
      className="flex flex-wrap items-center gap-3"
    >
      <Button
        variant="outline"
        disabled={busy || page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </Button>
      <p className="text-sm">
        Page {page} of {Math.max(1, totalPages)} · {total} results
      </p>
      <Button
        variant="outline"
        disabled={busy || page >= totalPages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
export interface StaffSession {
  verify: () => Promise<void>;
  failure: (error: unknown) => void;
}

export function ConfirmDialog({
  title,
  description,
  busy,
  onCancel,
  onConfirm,
  restoreFocusTo,
}: {
  title: string;
  description: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  restoreFocusTo?: HTMLElement | null;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const busyRef = useRef(busy);
  const cancelRef = useRef(onCancel);
  const ids = useId();
  useEffect(() => {
    busyRef.current = busy;
    cancelRef.current = onCancel;
  }, [busy, onCancel]);
  useEffect(() => {
    const previous =
      restoreFocusTo ?? (document.activeElement as HTMLElement | null);
    const inertStates = new Map<HTMLElement, boolean>();
    function makeBackgroundInert() {
      for (const child of document.body.children) {
        if (
          child instanceof HTMLElement &&
          child !== overlay.current &&
          !inertStates.has(child)
        ) {
          inertStates.set(child, child.inert);
          child.inert = true;
        }
      }
    }
    makeBackgroundInert();
    const observer = new MutationObserver(makeBackgroundInert);
    observer.observe(document.body, { childList: true });
    function containFocus(event: FocusEvent) {
      if (
        event.target instanceof Node &&
        !dialog.current?.contains(event.target)
      )
        dialog.current?.focus();
    }
    function keys(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!busyRef.current) cancelRef.current();
      }
      if (event.key !== "Tab") return;
      const controls = [
        ...(dialog.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
        ) ?? []),
      ];
      const index = controls.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      if (!controls.length) dialog.current?.focus();
      else
        controls[
          index < 0
            ? event.shiftKey
              ? controls.length - 1
              : 0
            : (index + (event.shiftKey ? -1 : 1) + controls.length) %
              controls.length
        ].focus();
    }
    document.addEventListener("focusin", containFocus);
    document.addEventListener("keydown", keys, true);
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", containFocus);
      document.removeEventListener("keydown", keys, true);
      for (const [element, inert] of inertStates) element.inert = inert;
      const target = previous?.isConnected
        ? previous
        : document.querySelector<HTMLElement>(
            "main button:not(:disabled), main a[href]",
          );
      target?.focus();
    };
  }, [restoreFocusTo]);
  useEffect(() => {
    if (busy) dialog.current?.focus();
  }, [busy]);
  return createPortal(
    <div
      ref={overlay}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div
        ref={dialog}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        aria-describedby={`${ids}-description`}
        className="w-full max-w-lg space-y-5 rounded-xl bg-surface p-6 shadow-xl dark:bg-zinc-900"
      >
        <h2 id={`${ids}-title`} className="text-lg font-semibold">
          {title}
        </h2>
        <p id={`${ids}-description`} className="break-words text-sm">
          {description}
        </p>
        <div className="flex gap-3">
          <Button variant="outline" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" isLoading={busy} onClick={onConfirm}>
            Confirm action
          </Button>
        </div>
        {busy && <p role="status">Submitting action. Please wait.</p>}
      </div>
    </div>,
    document.body,
  );
}

/** Capture the reviewed payload once. No write occurs until confirmation and fresh server identity checks. */
export function ActionForm({
  session,
  title,
  description,
  children,
  prepare,
  onDone,
}: {
  session: StaffSession;
  title: string;
  description: string;
  children: ReactNode;
  prepare: (values: Record<string, string>) => {
    description: string;
    run: () => Promise<string>;
  };
  onDone?: (message: string) => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState<ReturnType<typeof prepare>>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [outcome, setOutcome] = useState("");
  const submitting = useRef(false);
  const [restoreFocusTo, setRestoreFocusTo] = useState<HTMLElement | null>(
    null,
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setOutcome("");
    setFieldErrors({});
    try {
      setRestoreFocusTo(document.activeElement as HTMLElement | null);
      setPending(prepare(formValues(event.currentTarget)));
    } catch (failure) {
      setError(dashboardMessage(failure));
      setFieldErrors(backendFieldErrors(failure));
    }
  }
  async function confirm() {
    if (!pending || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await session.verify();
      const result = await pending.run();
      setOutcome(result);
      form.current?.reset();
      onDone?.(result);
    } catch (failure) {
      setError(dashboardMessage(failure));
      setFieldErrors(backendFieldErrors(failure));
      session.failure(failure);
    } finally {
      submitting.current = false;
      setBusy(false);
      setPending(undefined);
    }
  }
  return (
    <section className="space-y-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-700">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{description}</p>
      <ValidationContext.Provider value={fieldErrors}>
        <form
          ref={form}
          onSubmit={submit}
          className="grid gap-4 sm:grid-cols-2"
          onChange={(event) => {
            const control = event.target;
            if (
              !(control instanceof HTMLInputElement) &&
              !(control instanceof HTMLSelectElement)
            )
              return;
            setFieldErrors((previous) => {
              const next = { ...previous };
              delete next[control.name];
              return next;
            });
          }}
        >
          <fieldset disabled={busy || !!pending} className="contents">
            {children}
            <div className="sm:col-span-2">
              <Button
                type="submit"
                onClick={(event) => event.currentTarget.focus()}
              >
                Review action
              </Button>
            </div>
          </fieldset>
        </form>
      </ValidationContext.Provider>
      {error && (
        <FeedbackMessage tone="error" title="Action failed">
          {error}
        </FeedbackMessage>
      )}
      {outcome && (
        <FeedbackMessage tone="success" title="Action completed">
          {outcome}
        </FeedbackMessage>
      )}
      {pending && (
        <ConfirmDialog
          title={title}
          description={pending.description}
          busy={busy}
          restoreFocusTo={restoreFocusTo}
          onCancel={() => {
            setPending(undefined);
            const password = form.current?.querySelector<HTMLInputElement>(
              'input[type="password"]',
            );
            if (password) password.value = "";
          }}
          onConfirm={() => void confirm()}
        />
      )}
    </section>
  );
}
