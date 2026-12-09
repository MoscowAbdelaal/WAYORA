import Link from 'next/link';
import { Container } from '../../components/layout/container';
import { Button } from '../../components/ui/button';
import { PageHeader } from '../../components/layout/page-header';

export const metadata = { title: 'Access unavailable' };

export default function ForbiddenPage() {
  return (
    <Container className="grid min-h-[60vh] place-items-center py-16">
      <section className="max-w-xl text-center">
        <p className="font-display text-6xl font-bold text-brand">403</p>
        <PageHeader
          title="This route is not on your map."
          description="The signed-in role on this account does not have access to this area. Your account and bookings are unchanged."
          centered
        />
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/">
            <Button>Go to WAYORA home</Button>
          </Link>
          <Link href="/flights/search">
            <Button variant="outline">Search flights</Button>
          </Link>
        </div>
      </section>
    </Container>
  );
}
