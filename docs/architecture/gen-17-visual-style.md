# GEN-17 visual style conventions

WAYORA uses a small shared visual vocabulary rather than module-specific UI
libraries. The global stylesheet defines the brand blue, surfaces, borders,
muted text, and control/card radii. Shared `Button`, `Card`, `StatusBadge`, and
`TextField` components consume the same spacing, focus, border, and typography
conventions.

Forms use a visible label, a minimum touch-friendly control height, keyboard focus
ring, and associated hint/error text. Buttons share loading/disabled behavior and
focus treatment. Cards use the same border, surface, radius, padding, and shadow.
Status badges use the same semantic colors across modules. Responsive layouts use
wrapping/flex or grid breakpoints so controls remain usable on narrow screens.
