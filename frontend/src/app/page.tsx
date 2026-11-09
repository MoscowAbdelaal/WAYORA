import { Card } from '../components/ui/card';
import { StatusBadge } from '../components/ui/status-badge';
import { env } from '../lib/config/env';

export default function Home() {
  const apiOrigin = env.apiUrl.replace(/\/api\/?$/, '');
  const domains = [
    {
      title: 'Flights & Inventory',
      owner: 'Sokkary & Azzazy',
      description: 'Search scheduled flights, manage cabin categories, seat hold expiry, and e-ticket generation.',
      status: 'Scheduled',
    },
    {
      title: 'Hotels & Rooms',
      owner: 'Abu Arab',
      description: 'Manage hotel properties, room availability intervals, stay pricing, and eligible guest reviews.',
      status: 'Scheduled',
    },
    {
      title: 'Payments & Refunds',
      owner: 'Mesbah',
      description: 'Stripe test mode integration, policy acceptance tracking, webhooks, and policy-based refunds.',
      status: 'Scheduled',
    },
    {
      title: 'Itineraries & Budgeting',
      owner: 'Maleeka',
      description: 'Day-by-day itinerary planning, city clustering, multi-currency budgeting with FXRatesAPI, and cloning.',
      status: 'Scheduled',
    },
    {
      title: 'Blog & Community',
      owner: 'Ritaj',
      description: 'Travel stories, draft/publish lifecycle, comments, single-user likes, and content reporting.',
      status: 'Scheduled',
    },
    {
      title: 'Auth & Administration',
      owner: 'Moscow',
      description: 'Cookie-based authentication, RBAC guards, account suspension, audit logs, and provider oversight.',
      status: 'Active',
    },
  ];

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* Header */}
      <header className="border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-xl font-bold tracking-tight text-blue-600 dark:text-blue-400">WAYORA</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-medium">
              Software Project I · Winter 2026
            </span>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="max-w-6xl mx-auto px-6 py-12">
        <section className="mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 mb-4">
            ● Foundation Ready
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl text-zinc-900 dark:text-zinc-50 mb-4">
            Travel Planning & Booking Platform
          </h1>
          <p className="text-lg text-zinc-600 dark:text-zinc-400 max-w-3xl mb-8 leading-relaxed">
            WAYORA connects flight booking, hotel reservations, day-by-day itinerary planning, currency-converted budgeting, and travel stories into a unified system with strict role-based access control.
          </p>

          {/* Primary next steps */}
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">API connection address</div>
              <div className="text-sm font-mono text-zinc-800 dark:text-zinc-200 mt-0.5">{env.apiUrl}</div>
            </div>
            <div className="flex gap-2">
              <a
                href={`${apiOrigin}/api/docs`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-xs"
              >
                Read API documentation ↗
              </a>
              <a
                href={`${apiOrigin}/api/health`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                Check API health ↗
              </a>
            </div>
          </div>
        </section>

        {/* Team Modules */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Project modules
            </h2>
            <span className="text-xs text-zinc-500">8 Members · 66 Mandatory Requirements</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {domains.map((domain) => (
              <Card key={domain.title} title={domain.title} subtitle={`Owner: ${domain.owner}`}>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-4">{domain.description}</p>
                <div className="flex items-center justify-between pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <span className="text-xs text-zinc-500">Current status</span>
                  <StatusBadge status={domain.status} />
                </div>
              </Card>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800 mt-16 py-8 text-center text-xs text-zinc-500">
        WAYORA Travel Platform · German International University · Software Project I (Winter 2026)
      </footer>
    </div>
  );
}
