# GEN-16 feedback states

Interactive frontend workflows use the shared `FeedbackMessage` component for
success, error, and recoverable failure feedback. Error messages are announced
with `role="alert"`; successful and informational updates use `role="status"`
with polite live updates. Recovery actions remain adjacent to the message (for
example, retry and return-home/policy actions), and loading states continue to
use the shared `Spinner` component.

The flight and hotel detail error boundaries expose retry and home navigation.
Policy review exposes retry and preserves the review state after failed acceptance.
Payment checkout exposes retry while a hold is valid, reports verification and
refund outcomes, and never leaves a failed request in an indefinite loading state.
All messages use responsive wrapping so actions remain usable on narrow screens.
