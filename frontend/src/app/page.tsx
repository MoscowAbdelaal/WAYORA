import Image from 'next/image';
import Link from 'next/link';
import { Container } from '../components/layout/container';
import { Button } from '../components/ui/button';
import { HomeFeaturedItineraries } from '../features/itineraries/home-featured-itineraries';
import { HomeRecommendations } from '../features/recommendations/home-recommendations';

const starts = [
  { title: 'Find a flight', detail: 'Compare available routes, dates, and cabin options.', href: '/flights/search', mark: 'SEARCH' },
  { title: 'Choose a stay', detail: 'Search hotels by place, dates, and the room you need.', href: '/hotels/search', mark: 'STAY' },
  { title: 'Shape the days', detail: 'Build a day-by-day plan or explore itineraries shared by travelers.', href: '/itineraries/explore', mark: 'PLAN' },
];

function ArrowIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" className="ml-2 size-4 transition-transform group-hover:translate-x-1 motion-reduce:transform-none" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 10h13m-5-5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function Home() {
  return <div>
    <Container className="pb-12 pt-7 sm:pb-16 sm:pt-10">
      <section aria-labelledby="home-title" className="relative isolate grid min-h-[36rem] overflow-hidden rounded-[1.75rem] bg-hero-surface text-white shadow-[var(--shadow-soft)] lg:min-h-[39rem] lg:grid-cols-[0.88fr_1.12fr]">
        <div className="absolute inset-0 -z-10 lg:inset-y-0 lg:left-[34%] lg:right-0">
          <Image src="/images/wayora-home.webp" alt="" fill priority sizes="(max-width: 1024px) 100vw, 60vw" className="object-cover" />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-hero-surface via-hero-surface/80 to-hero-surface/10 lg:from-hero-surface lg:via-hero-surface/35 lg:to-transparent" />
        </div>
        <div className="relative z-10 flex flex-col justify-end p-6 pb-9 sm:p-10 lg:justify-center lg:p-14 xl:p-16">
          <h1 id="home-title" className="max-w-[10ch] font-display text-5xl font-bold leading-[0.98] tracking-[-0.03em] text-white sm:text-6xl xl:text-7xl">A good trip starts before takeoff.</h1>
          <p className="mt-5 max-w-[38rem] text-base leading-7 text-white/85 sm:text-lg">Bring the route, the stay, and the days in between into one plan. Start with what you know; shape the rest as you go.</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link href="/flights/search"><Button size="lg" className="bg-accent text-foreground hover:brightness-95">Search flights</Button></Link><Link href="/itineraries/explore"><Button size="lg" variant="outline" className="border-white/70 bg-transparent text-white hover:bg-surface/10">Explore itineraries</Button></Link></div>
          <p className="mt-5 text-xs text-white/75">Flight and hotel availability appears in search and depends on current provider data.</p>
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute bottom-6 right-6 hidden items-center gap-3 text-xs font-semibold uppercase tracking-[0.14em] text-white/80 lg:flex"><svg viewBox="0 0 140 30" className="h-8 w-36" fill="none"><path d="M2 22c22 0 17-14 38-14s17 15 39 15 18-13 39-13h18" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 5"/><circle cx="2" cy="22" r="3" fill="var(--accent)"/><circle cx="136" cy="10" r="3" fill="var(--accent)"/></svg><span>One plan, many ways forward</span></div>
      </section>
    </Container>

    <section className="border-y border-line bg-surface py-14 sm:py-20" aria-labelledby="start-heading">
      <Container>
        <div className="mb-9 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><h2 id="start-heading" className="max-w-2xl font-display text-3xl font-bold tracking-tight sm:text-4xl">Start with the piece you know.</h2><p className="mt-3 max-w-2xl text-muted">Search is connected to current platform data. You can build the rest around it.</p></div><Link href="/hotels/search" className="group inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline">Browse stays<ArrowIcon /></Link></div>
        <ol className="grid divide-y divide-line border-y border-line md:grid-cols-3 md:divide-x md:divide-y-0">
          {starts.map((item) => <li key={item.href} className="group min-w-0 py-6 md:px-6 md:first:pl-0 md:last:pr-0"><Link href={item.href} className="block rounded-control focus-visible:outline-none"><div className="flex items-start justify-between gap-5"><div><h3 className="font-display text-xl font-bold sm:text-2xl">{item.title}</h3><p className="mt-2 max-w-sm text-sm leading-6 text-muted">{item.detail}</p></div><span aria-hidden="true" className="font-display text-xs font-bold uppercase tracking-[0.13em] text-brand/70">{item.mark}</span></div><span className="mt-5 inline-flex min-h-11 items-center text-sm font-bold text-brand">Open {item.title.toLowerCase()}<ArrowIcon /></span></Link></li>)}
        </ol>
      </Container>
    </section>

    <section className="py-14 sm:py-20" aria-labelledby="destination-heading">
      <Container>
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><h2 id="destination-heading" className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Destinations from shared trips.</h2><p className="mt-3 max-w-2xl text-muted">These public itineraries come from WAYORA’s live community feed. Availability and booking details are checked separately in search.</p></div><Link href="/itineraries/explore" className="group inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline">See all itineraries<ArrowIcon /></Link></div>
        <HomeFeaturedItineraries />
      </Container>
    </section>

    <section className="border-y border-line bg-surface py-14 sm:py-20" aria-label="Travel recommendations">
      <Container><HomeRecommendations /></Container>
    </section>

    <section className="bg-brand py-14 text-white sm:py-20 dark:text-background" aria-labelledby="wayora-heading">
      <Container className="grid gap-8 md:grid-cols-[1fr_auto] md:items-center"><div><h2 id="wayora-heading" className="max-w-2xl font-display text-3xl font-bold tracking-tight sm:text-4xl">Keep the details together. Keep the trip yours.</h2><p className="mt-4 max-w-2xl text-white/85 leading-7">Save your booking details, see provider policies before payment, and arrange the places you want to visit into an itinerary.</p></div><div className="flex flex-wrap gap-3"><Link href="/register"><Button size="lg" className="bg-accent text-foreground hover:brightness-95">Create an account</Button></Link><Link href="/blog"><Button variant="outline" size="lg" className="border-white/70 bg-transparent text-white hover:bg-surface/10">Read the journal</Button></Link></div></Container>
    </section>
    <section aria-labelledby="trust-heading" className="py-14 sm:py-18"><Container className="grid gap-8 border-t border-line pt-10 lg:grid-cols-[0.8fr_1.2fr]"><div><h2 id="trust-heading" className="font-display text-3xl font-bold tracking-tight">Know what happens at each step.</h2><p className="mt-3 max-w-xl leading-7 text-muted">WAYORA keeps the booking decision visible: review provider rules before payment and check the status of a booking from your account.</p></div><ul className="grid gap-5 sm:grid-cols-3"><li><p className="font-semibold">Your session</p><p className="mt-2 text-sm leading-6 text-muted">Sign-in uses httpOnly cookies. Authentication tokens are not exposed to browser storage.</p></li><li><p className="font-semibold">Before payment</p><p className="mt-2 text-sm leading-6 text-muted">Provider cancellation policies are shown in the booking flow before you continue to checkout.</p></li><li><p className="font-semibold">After booking</p><p className="mt-2 text-sm leading-6 text-muted">Booking details and status are available from the relevant booking section in your account.</p></li></ul></Container></section>
  </div>;
}
