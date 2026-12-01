'use client';

import './globals.css';

export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <html lang="en" data-theme="light"><body className="grid min-h-screen place-items-center bg-background p-6 text-foreground"><main className="max-w-lg text-center"><p className="font-display text-sm font-bold uppercase tracking-[0.14em] text-danger">WAYORA</p><h1 className="mt-3 font-display text-3xl font-bold">A page error interrupted the app.</h1><p className="mt-3 text-muted">Your account and bookings remain on the server. Reload this screen to try again.</p><button type="button" onClick={retry} className="mt-6 min-h-11 rounded-full bg-brand px-5 font-semibold text-white">Reload page</button></main></body></html>;
}
