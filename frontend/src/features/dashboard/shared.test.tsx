import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ActionForm, Field, Select, ValidationContext } from "./shared";

function setup(
  run = vi.fn().mockResolvedValue("Saved"),
  verify = vi.fn().mockResolvedValue(undefined),
) {
  const failure = vi.fn();
  const view = render(
    <>
      <button>Outside action</button>
      <ActionForm
        session={{ verify, failure }}
        title="Test action"
        description="Test operation"
        prepare={() => ({ description: "Confirm this operation?", run })}
      >
        <Field label="Email" name="email" type="email" required />
        <Select
          label="Role"
          name="role"
          options={["Hotel Moderator", "Airline Moderator"]}
        />
      </ActionForm>
    </>,
  );
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "test@example.com" },
  });
  return { ...view, run, verify, failure };
}
function review() {
  fireEvent.click(screen.getByRole("button", { name: "Review action" }));
}
describe("Accessible dashboard validation", () => {
  it("maps structured backend errors to shared text fields and selects, preserving the general error", async () => {
    const apiError = {
      statusCode: 400,
      message: "Validation failed",
      error: [
        { field: "email", messages: ["Email already exists"] },
        { field: "role", messages: ["Role is not allowed"] },
      ],
    };
    setup(vi.fn().mockRejectedValue(apiError));
    review();
    fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
    await screen.findByText("Email already exists");
    for (const [label, message] of [
      ["Email", "Email already exists"],
      ["Role", "Role is not allowed"],
    ]) {
      const control = screen.getByLabelText(label),
        error = screen.getByText(message);
      expect(control).toHaveAttribute("aria-invalid", "true");
      expect(control).toHaveAttribute("aria-describedby", error.id);
    }
    expect(screen.getByText("Validation failed")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("required");
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "new@example.com" },
    });
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid");
  });
  it("combines hint and field error references and generates distinct IDs for duplicate field names", () => {
    render(
      <ValidationContext.Provider value={{ email: "Check email" }}>
        <Field label="First email" name="email" hint="Use your work email" />
        <Field label="Second email" name="email" />
      </ValidationContext.Provider>,
    );
    const first = screen.getByLabelText("First email"),
      second = screen.getByLabelText("Second email");
    expect(first.id).not.toBe(second.id);
    const references = first.getAttribute("aria-describedby")!.split(" ");
    expect(references).toHaveLength(2);
    for (const id of references)
      expect(document.getElementById(id)).not.toBeNull();
  });
  it("ignores unknown malformed field metadata without losing a general network error", async () => {
    setup(
      vi
        .fn()
        .mockRejectedValue({
          statusCode: 0,
          message: "Network unavailable",
          error: [{ field: "email", messages: [42] }],
        }),
    );
    review();
    fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
    await screen.findByText("Network unavailable");
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid");
  });
});
describe("Modal containment and confirmed writes", () => {
  it("makes background inert, wraps keyboard focus, cancels with Escape and restores the opener", () => {
    const { container, run } = setup();
    const opener = screen.getByRole("button", { name: "Review action" });
    review();
    expect(container.inert).toBe(true);
    const dialog = screen.getByRole("alertdialog");
    const cancel = within(dialog).getByRole("button", { name: "Cancel" }),
      confirm = within(dialog).getByRole("button", { name: "Confirm action" });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(confirm).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(Boolean(container.inert)).toBe(false);
    expect(opener).toHaveFocus();
    expect(run).not.toHaveBeenCalled();
  });
  it("redirects attempted background focus back into the dialog", () => {
    setup();
    const outside = screen.getByRole("button", { name: "Outside action" });
    review();
    act(() => outside.focus());
    expect(screen.getByRole("alertdialog")).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(
      screen.getByRole("button", { name: "Confirm action" }),
    ).toHaveFocus();
  });
  it("keeps focus inside during a pending write, blocks Escape and prevents duplicate mutations", async () => {
    let finish!: (value: string) => void;
    const run = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    const { container } = setup(run);
    review();
    const confirm = screen.getByRole("button", { name: "Confirm action" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveFocus();
    expect(confirm).toBeDisabled();
    expect(container.inert).toBe(true);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(dialog).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dialog).toBeInTheDocument();
    await act(async () => finish("Saved"));
    await screen.findByText("Saved");
    expect(Boolean(container.inert)).toBe(false);
    expect(screen.getByRole("button", { name: "Review action" })).toHaveFocus();
  });
  it("does not execute a write if fresh server identity verification fails", async () => {
    const run = vi.fn();
    setup(run, vi.fn().mockRejectedValue({ statusCode: 401 }));
    review();
    fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
    await screen.findByText(/Your session has ended/);
    expect(run).not.toHaveBeenCalled();
  });
  it("restores pre-existing inert state and contains newly inserted background elements", async () => {
    const previous = document.createElement("div");
    previous.inert = true;
    document.body.append(previous);
    const { unmount } = setup();
    review();
    const added = document.createElement("button");
    document.body.append(added);
    await waitFor(() => expect(added.inert).toBe(true));
    unmount();
    expect(previous.inert).toBe(true);
    expect(Boolean(added.inert)).toBe(false);
    previous.remove();
    added.remove();
  });
});

describe("Dashboard form control alignment", () => {
  it("uses the same sizing, surface, border, and focus treatment for text and select controls", () => {
    render(
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Account email" name="email" type="email" />
        <Select label="Account status" name="status" options={["", "Active", "Suspended"]} />
      </div>,
    );

    const controls = [screen.getByLabelText("Account email"), screen.getByLabelText("Account status")];
    for (const control of controls) {
      expect(control).toHaveClass(
        "h-11",
        "w-full",
        "rounded-control",
        "border-line",
        "bg-surface",
        "focus:ring-2",
        "focus:ring-brand/25",
      );
    }
  });
});
