import React from 'react';
import { Container } from './container';

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line bg-surface py-6 sm:py-8">
      <Container className="text-center text-xs leading-5 text-subtle">
        WAYORA Travel Platform · German International University · Software Project I (Winter 2026)
      </Container>
    </footer>
  );
}
