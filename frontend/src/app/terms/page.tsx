import type { Metadata } from 'next';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';

export const metadata: Metadata = { title: 'Terms & Conditions', description: 'Draft terms for using WAYORA travel planning and booking features.' };

const sections = [
  ['accounts', 'Accounts and eligibility', 'Keep your account information accurate and protect your sign-in details. You are responsible for activity performed through your account. WAYORA may restrict access when required by platform rules or account security needs.'],
  ['bookings', 'Bookings and payments', 'Flight and hotel availability, prices, and booking terms are supplied by the relevant provider and can change until the booking is confirmed. Payment processing is handled through Stripe where enabled. Review the provider details and final amount before submitting a payment.'],
  ['cancellations', 'Cancellations and refunds', 'Cancellation eligibility, timing, and refund amounts depend on the policy presented for the booking and the applicable provider rules. A cancellation request does not guarantee a refund. The booking record and payment status in WAYORA show the current processing state.'],
  ['content', 'User content', 'You keep responsibility for content you submit, including itinerary notes and community posts. Do not post content that you do not have permission to share or that violates another person’s rights. You grant WAYORA permission to display and process submitted content as needed to provide the platform features you use.'],
  ['acceptable-use', 'Acceptable use', 'Do not interfere with platform availability, attempt to access another account or resource without permission, misrepresent provider information, or use the service for unlawful activity.'],
  ['liability', 'Service availability and liability', 'WAYORA is a university software project. Features may be incomplete, unavailable, or changed during development. To the extent permitted by applicable law, the platform is provided without a guarantee of uninterrupted availability. Nothing in this draft excludes rights that cannot legally be excluded.'],
  ['changes', 'Changes to these terms', 'The terms may be updated as the platform and project requirements change. The date shown above identifies the current draft version; material changes should be reviewed before continuing to use the service.'],
  ['contact', 'Contact', 'For questions about this draft or the platform, contact the WAYORA project team through the official university project channel. No operational support email has been configured in this application.'],
] as const;

export default function TermsPage() {
  return <Container className="py-10 sm:py-14"><div className="mx-auto max-w-6xl"><PageHeader title="Terms & Conditions" description="A readable draft of the rules for using WAYORA." /><p className="mb-8 text-sm font-semibold text-muted">Last updated: December 1, 2026 · Draft for project review</p><div className="grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]"><nav aria-label="On this page" className="h-fit lg:sticky lg:top-28"><h2 className="font-display text-lg font-bold">On this page</h2><ul className="mt-3 grid gap-2 text-sm">{sections.map(([id, title]) => <li key={id}><a href={`#${id}`} className="text-brand underline-offset-4 hover:underline">{title}</a></li>)}</ul></nav><article className="max-w-3xl space-y-9"><div className="rounded-card border border-warning/40 bg-warning/10 p-4 text-sm text-foreground"><strong>Draft notice:</strong> This text is a good-faith product draft, not legal advice or a final agreement.</div>{sections.map(([id, title, body]) => <section id={id} key={id} className="scroll-mt-28"><h2 className="font-display text-2xl font-bold">{title}</h2><p className="mt-3 leading-7 text-muted">{body}</p></section>)}</article></div></div></Container>;
}
