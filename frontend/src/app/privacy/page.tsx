import type { Metadata } from 'next';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';

export const metadata: Metadata = { title: 'Privacy Policy', description: 'Draft privacy information for WAYORA accounts, bookings, and travel plans.' };

const sections = [
  ['data', 'Information the platform handles', 'WAYORA may process account details such as name, email address, phone number, role, and preferred currency; booking information supplied for flight or hotel reservations; itinerary details; and content you choose to publish. The exact data depends on the features you use.'],
  ['cookies', 'Cookies and sign-in', 'Authentication uses httpOnly cookies so browser JavaScript cannot read the access or refresh token. The browser sends these cookies to the backend as part of authenticated requests. Theme preference may be stored separately in browser storage; it is not an authentication credential.'],
  ['payments', 'Payments', 'Where payment is enabled, Stripe processes payment details. WAYORA should receive payment status and booking references from the backend; payment-card credentials should not be stored by the frontend. Refer to Stripe’s own privacy information for its processing.'],
  ['use', 'How information is used', 'Information is used to provide sign-in, profile management, search, booking, payment-status, itinerary, and community features; protect accounts; and maintain the service.'],
  ['storage', 'Storage and security', 'Application records are stored by the backend using its configured database and service providers. The project uses access controls and password hashing, but no internet service can promise absolute security. Never share your password or session cookies.'],
  ['rights', 'Access, correction, and account deactivation', 'You can view and update the profile fields supported by the account page. Registered users can request account deactivation through the application; the backend may reject it while upcoming confirmed bookings exist. Deactivation preserves records needed by the platform and is not a hard delete.'],
  ['retention', 'Retention', 'Records are kept for the time needed to operate the platform and maintain booking, security, audit, and project records. Specific retention periods have not been configured in this project draft.'],
  ['third-parties', 'Third-party services', 'The platform may rely on MongoDB Atlas for database hosting and Stripe for payment processing, along with its deployment and email-delivery providers when configured. Those providers process information under their own terms.'],
  ['contact', 'Contact', 'For privacy questions, contact the WAYORA project team through the official university project channel. No privacy contact email has been configured in this application.'],
] as const;

export default function PrivacyPage() {
  return <Container className="py-10 sm:py-14"><div className="mx-auto max-w-6xl"><PageHeader title="Privacy Policy" description="What WAYORA handles when you plan, book, and share a trip." /><p className="mb-8 text-sm font-semibold text-muted">Last updated: December 1, 2026 · Draft for project review</p><div className="grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]"><nav aria-label="On this page" className="h-fit lg:sticky lg:top-28"><h2 className="font-display text-lg font-bold">On this page</h2><ul className="mt-3 grid gap-2 text-sm">{sections.map(([id, title]) => <li key={id}><a href={`#${id}`} className="text-brand underline-offset-4 hover:underline">{title}</a></li>)}</ul></nav><article className="max-w-3xl space-y-9"><div className="rounded-card border border-warning/40 bg-warning/10 p-4 text-sm text-foreground"><strong>Draft notice:</strong> This text is a good-faith product draft, not legal advice or a final privacy notice.</div>{sections.map(([id, title, body]) => <section id={id} key={id} className="scroll-mt-28"><h2 className="font-display text-2xl font-bold">{title}</h2><p className="mt-3 leading-7 text-muted">{body}</p></section>)}</article></div></div></Container>;
}
