import { Container } from './container';
import Link from 'next/link';

export function SiteFooter() {
  return <footer className="mt-auto border-t border-line bg-surface-muted/70 py-8 text-sm text-muted">
    <Container className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
      <p className="max-w-xl">WAYORA Travel Platform · German International University · Software Project I (Winter 2026)</p>
      <nav aria-label="Legal information" className="flex flex-wrap gap-x-5 gap-y-2">
        <Link href="/terms" className="rounded underline-offset-4 hover:text-foreground hover:underline">Terms &amp; Conditions</Link>
        <Link href="/privacy" className="rounded underline-offset-4 hover:text-foreground hover:underline">Privacy Policy</Link>
      </nav>
    </Container>
  </footer>;
}
