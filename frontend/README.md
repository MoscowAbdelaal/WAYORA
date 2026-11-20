# WAYORA shared UI replacements

This package contains replacements for the frontend files present in the supplied `Pasted text (2)(1).txt`.

## Apply
1. Back up the current files.
2. Copy the `components/` directory into the matching frontend source directory (merge, do not delete unrelated components).
3. Keep your existing `lib/utils/cn`, `lib/config/navigation`, and `components/ui/badge` files.
4. Run the project's lint, type-check, test, and production build commands.

## Existing project assumptions
- Next.js App Router, React and TypeScript.
- Tailwind CSS is already configured.
- The project already provides semantic utility classes used by the original snippets: `bg-surface`, `text-foreground`, `border-line`, `bg-brand`, `text-brand`, `ring-ring`, `bg-brand-soft`, `text-brand-soft-fg`, `bg-success-soft`, `text-success`, `bg-warning-soft`, `text-warning`, `bg-danger-soft`, `text-danger`, `bg-danger-solid`, `hover:bg-danger-solid-hover`, `bg-surface-muted`, `text-muted`, and `text-subtle`.
- `cn()` is already provided at `lib/utils/cn`.
- `primaryNav` and `NavItem` are already provided at `lib/config/navigation`.
- `Badge` is already provided at `components/ui/badge`.

If your Tailwind theme does not define those semantic classes, these components will need to be aligned with your actual `tailwind.config` / global stylesheet before they can build.

## Important scope boundary
These are frontend shared-component replacements only. They do not implement backend favourites, SMTP delivery, password reset, email verification, or empty API response behavior. Those require the actual NestJS modules, schemas, DTOs, controllers, services, and tests. The attached files did not include those backend sources.
