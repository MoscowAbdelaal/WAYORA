import Link from 'next/link';
import type { Metadata } from 'next';
import { Container } from '../components/layout/container';
import { Button } from '../components/ui/button';

export const metadata: Metadata = { title: 'Page not found', description: 'That route is not part of the WAYORA map.' };

export default function NotFound() {
  return <Container className="grid min-h-[62vh] place-items-center py-16"><section className="max-w-2xl text-center"><p className="font-display text-7xl font-bold tracking-tight text-brand sm:text-8xl">404</p><h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl">Looks like this route has wandered off.</h1><p className="mx-auto mt-4 max-w-xl text-muted">The page may have moved, or the address may be incomplete. Start again from a route that is open.</p><div className="mt-7 flex flex-wrap justify-center gap-3"><Link href="/"><Button>Back to home</Button></Link><Link href="/flights/search"><Button variant="outline">Search flights</Button></Link><Link href="/itineraries/explore" className="inline-flex min-h-11 items-center rounded-full px-4 font-semibold text-brand underline underline-offset-4">Explore itineraries</Link></div></section></Container>;
}
