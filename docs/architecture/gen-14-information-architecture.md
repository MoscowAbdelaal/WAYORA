# GEN-14 information architecture and navigation

The frontend shell provides one consistent navigation landmark and one responsive
navigation model across the App Router. The navigation configuration contains only
routes currently available in the build, preventing links to unavailable mandatory
modules. The active item is derived from the current pathname and nested booking
steps remain in the booking section.

Every route renders inside the shared header/main/footer shell. The mobile menu is
keyboard-operable, exposes its expanded state, closes after navigation, and keeps
the existing booking draft in session storage; navigation does not clear user data.
