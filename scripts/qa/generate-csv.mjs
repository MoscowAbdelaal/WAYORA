import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const backendRoot = join(root, 'backend/src');
const qaDir = join(root, 'docs/qa');
const roles = ['Registered User', 'Administrator', 'Hotel Moderator', 'Airline Moderator'];
const roleAccounts = new Map([
  ['Registered User', 'traveler001@example.com'], ['Administrator', 'admin@example.com'],
  ['Hotel Moderator', 'hotel.moderator@example.com'], ['Airline Moderator', 'airline.moderator@example.com'],
]);
const csv = (rows) => rows.map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n') + '\n';
const id = (namespace, key) => createHash('sha256').update(`${namespace}:${key}`).digest('hex').slice(0, 24);

async function walk(dir, matches = (file) => file.endsWith('.controller.ts')) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => entry.isDirectory()
    ? walk(join(dir, entry.name), matches) : matches(join(dir, entry.name)) ? [join(dir, entry.name)] : []));
  return files.flat();
}

function literals(expression) {
  return [...expression.matchAll(/['"]([^'"]*)['"]/g)].map((match) => match[1]);
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted && char === '"' && text[index + 1] === '"') { cell += '"'; index += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function previousRows(file) {
  try { return parseCsv(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

function readApiRoutes(file, source) {
  const controllerMatch = source.match(/@Controller(?:\(([^)]*)\))?/s);
  if (!controllerMatch) return [];
  const classStart = source.indexOf('export class', controllerMatch.index);
  const classDecorators = source.slice(controllerMatch.index, classStart > -1 ? classStart : controllerMatch.index + controllerMatch[0].length);
  const classAuthorize = classDecorators.match(/@Authorize\(([^)]*)\)/);
  const classGuarded = /@UseGuards\(/.test(classDecorators) || Boolean(classAuthorize);
  const prefixes = controllerMatch[1] ? literals(controllerMatch[1]) : [''];
  const methodRegex = /@(Get|Post|Put|Patch|Delete|Options|Head)\b(?:\(([^)]*)\))?/g;
  const matches = [...source.matchAll(methodRegex)];
  return matches.flatMap((match, index) => {
    const tail = source.slice(match.index, matches[index + 1]?.index ?? source.length);
    const authorize = tail.match(/@Authorize\(([^)]*)\)/) ?? classAuthorize;
    const guarded = classGuarded || /@UseGuards\(/.test(tail) || Boolean(authorize);
    const authorizedRoles = authorize?.[1] ? [...authorize[1].matchAll(/UserRole\.(\w+)/g)].map((item) => ({
      RegisteredUser: 'Registered User', Administrator: 'Administrator', HotelModerator: 'Hotel Moderator', AirlineModerator: 'Airline Moderator',
    })[item[1]]).filter(Boolean) : [];
    let allowed = guarded ? authorize ? authorizedRoles.length ? authorizedRoles : roles : roles : ['Public'];
    if (match[1].toUpperCase() === 'DELETE' && prefixes.includes('users/me')) allowed = ['Registered User'];
    const routePaths = match[2] ? literals(match[2]) : [''];
    return prefixes.flatMap((prefix) => routePaths.map((path) => ({
      method: match[1].toUpperCase(), path: `/api/${[prefix, path].filter(Boolean).join('/')}`.replaceAll(/\/+/g, '/'),
      authRequired: guarded, authRoleRestricted: Boolean(authorize && authorizedRoles.length) || (match[1].toUpperCase() === 'DELETE' && prefixes.includes('users/me')), roles: allowed.join('; '), controller: relative(root, file).split(sep).join('/'),
      routePattern: [prefix, path].filter(Boolean).join('/'),
    })));
  });
}

const api = (await Promise.all((await walk(backendRoot)).map(async (file) => readApiRoutes(file, await readFile(file, 'utf8'))))).flat();
api.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));

const apiHeader = ['Method', 'Path', 'Auth Required', 'Allowed Roles', 'Controller'];
await mkdir(qaDir, { recursive: true });
await writeFile(join(qaDir, 'api-endpoints.csv'), csv([apiHeader, ...api.map((item) => [item.method, item.path, item.authRequired ? 'Yes' : 'No', item.roles, item.controller])]), 'utf8');

const caseHeader = ['ID', 'Area', 'Page/Route', 'Feature', 'Role', 'Preconditions', 'Steps', 'Expected Result', 'Test Type', 'Priority', 'Status', 'Actual Result', 'Tester', 'Date Tested', 'Bug ID', 'Notes', 'Assigned Member'];
const cases = [];
function add(area, route, feature, role, preconditions, steps, expected, testType = 'both', priority = 'P1', notes = '') {
  const caseId = `QA-${String(cases.length + 1).padStart(4, '0')}`;
  cases.push([caseId, area, route, feature, role, preconditions, steps, expected, testType, priority, 'Not Run', '', '', '', '', notes]);
  return caseId;
}

const seedFlight = id('flight', '001');
const soldOutFlight = id('flight', '013');
const cancelledFlight = id('flight', '049');
const seedHotel = id('hotel', '001');
const oneBookingHotel = id('hotel', '147');
const reviewedHotel = id('hotel', '061');
const boundaryHotel = id('hotel', '250');
const deactivatedHotel = id('hotel', '031');
const flightBooking = id('flight-booking', '0001');
const hotelBooking = id('hotel-reservation', '0001');
const itineraryId = id('itinerary', '001');
const postId = id('blog-post', '1');
const userId = id('user', 'traveler001@example.com');
function concretePageRoute(route) {
  let idForRoute = seedFlight;
  if (route.startsWith('/hotels/')) idForRoute = seedHotel;
  else if (route.startsWith('/flight-bookings/')) idForRoute = flightBooking;
  else if (route.startsWith('/hotel-bookings/')) idForRoute = hotelBooking;
  else if (route.startsWith('/bookings/')) idForRoute = flightBooking;
  else if (route.startsWith('/itineraries/')) idForRoute = itineraryId;
  else if (route.startsWith('/blog/')) idForRoute = postId;
  else if (route.startsWith('/authors/')) idForRoute = userId;
  return route.replace(':type', 'flight').replace(':id', idForRoute).replace(':tag', 'Food').replace(':section', 'overview');
}

const pageFiles = await walk(join(root, 'frontend/src/app'), (file) => file.endsWith(`${sep}page.tsx`));
function pageRoute(file) {
  let route = relative(join(root, 'frontend/src/app'), dirname(file)).split(sep).join('/');
  route = route.replace(/\[\[\.\.\.([^\]]+)\]\]/g, ':$1?').replace(/\[\.\.\.([^\]]+)\]/g, ':$1+').replace(/\[([^\]]+)\]/g, ':$1');
  return route === '.' ? '/' : `/${route}`;
}
const routes = pageFiles.map(pageRoute).sort();

function accessForRoute(route, role) {
  if (/^\/(login|register)$/.test(route)) return role === 'Guest' ? 'allowed' : 'redirect to /account';
  if (route === '/account' || route === '/account/change-password') return role === 'Guest' ? 'redirect to /login' : 'allowed';
  if (/^\/(flight-bookings|hotel-bookings|bookings\/)/.test(route) || (/^\/itineraries\//.test(route) && !route.startsWith('/itineraries/explore/')) || ['/itineraries', '/itineraries/new'].includes(route) || ['/blog/mine', '/blog/new'].includes(route) || /^\/blog\/:id\/edit$/.test(route)) return role === 'Registered User' ? 'allowed' : role === 'Guest' ? 'redirect to /login' : 'forbidden';
  if (route.startsWith('/flights/manage')) return role === 'Airline Moderator' ? 'allowed' : role === 'Guest' ? 'redirect to /login' : 'forbidden';
  if (route === '/hotels/manage') return role === 'Hotel Moderator' ? 'allowed' : role === 'Guest' ? 'redirect to /login' : 'forbidden';
  if (route.startsWith('/dashboard')) return ['Administrator', 'Hotel Moderator', 'Airline Moderator'].includes(role) ? 'allowed if dashboard section assigned to role' : role === 'Guest' ? 'redirect to /login' : 'forbidden';
  return 'public';
}

for (const route of routes) {
  for (const role of [...roles, 'Guest']) {
    const expectation = accessForRoute(route, role);
    const account = roleAccounts.get(role) ?? 'guest (no cookie)';
    add('Route access', route, 'Route authorization and redirect', role, `Use ${account}; expectation: ${expectation}. For account with forced password change, set mustChangePassword=true.`, `Open ${route} directly, refresh it, then navigate to it from another page.`, `${expectation}; forbidden route shows /forbidden; preserve intended route only using a safe next/returnTo value.`, 'both', 'P0');
  }
  const isList = /\/(search|explore|mine)$/.test(route) || route === '/flights/search' || route === '/hotels/search' || route === '/flight-bookings' || route === '/hotel-bookings' || route === '/itineraries' || route === '/blog' || route === '/flights/manage' || route === '/hotels/manage';
  const isDetail = /:\w+/.test(route) || /^(\/terms|\/privacy|\/forbidden)$/.test(route);
  if (isList) {
    for (const feature of ['loading state', 'empty state', 'error state and retry', 'pagination at first/middle/last page', 'search exact and partial text', 'each available filter and filter combination', 'sort direction and stable ordering']) {
      add('List page', route, feature, 'Registered User', `Use traveler001@example.com. Compare seed database totals; use seeded volume where available.`, `Open ${route}; exercise ${feature}.`, `The page renders the correct ${feature}; no duplicate or missing rows and pagination counts agree with the data.`, 'both', 'P1');
    }
  } else if (isDetail) {
    const concreteRoute = concretePageRoute(route);
    add('Detail/content page', route, 'normal seeded record', 'Registered User', `Use traveler001@example.com and matching seeded ID: ${concreteRoute}.`, `Open ${concreteRoute}.`, 'Record details render with valid links, images and status.', 'both', 'P1');
    const edgeId = route.startsWith('/hotels/') ? boundaryHotel : route.startsWith('/flights/') ? soldOutFlight : route.startsWith('/flight-bookings/') ? flightBooking : route.startsWith('/hotel-bookings/') ? hotelBooking : route.startsWith('/itineraries/') ? itineraryId : route.startsWith('/blog/') ? postId : route.startsWith('/authors/') ? userId : seedFlight;
    const edgeRoute = route.replace(':type', 'flight').replace(':id', edgeId).replace(':tag', 'Food').replace(':section', 'overview');
    add('Detail/content page', route, 'edge record / unavailable ID', 'Registered User', `Use traveler001@example.com; edge references: sold-out flight ${soldOutFlight}, canceled flight ${cancelledFlight}, hotel ${boundaryHotel}, reviewed hotel ${reviewedHotel}, deactivated hotel ${deactivatedHotel}.`, `Open the appropriate edge record for ${route}, then substitute an ID that is not present.`, 'Edge state is explicit and stable; nonexistent record shows a clear not-found state without leaking internals.', 'both', 'P1', `Sample edge URL: ${edgeRoute}`);
  } else {
    add('Page rendering', route, 'load, refresh, error and recovery', 'Registered User', 'Use traveler001@example.com where authentication is required.', `Open ${route}, refresh, navigate away and back, and exercise an available retry path.`, 'Content, loading state, errors and recovery are usable and do not expose internal details.', 'both', 'P2');
  }
}

const authCases = [
  ['register valid input', '/register', 'Guest', 'Fresh unique @example.com address', 'Submit a valid name/email/password and accept consent.', 'Account is created once; response contains no password hash or tokens.'],
  ['register invalid fields', '/register', 'Guest', 'No session', 'Submit malformed email, short password, missing name and unchecked consent.', 'Backend rejects invalid input and returns field errors.'],
  ['register duplicate email', '/register', 'Guest', 'Use traveler001@example.com', 'Try to register with an existing seeded email.', 'Conflict is returned; existing account is unchanged.'],
  ['login correct password', '/login', 'Guest', 'Use admin@example.com and the documented local dev password.', 'Submit valid credentials.', 'Session cookies are set with configured security attributes; response exposes no tokens.'],
  ['login wrong password', '/login', 'Guest', 'Use traveler001@example.com and incorrect password.', 'Submit incorrect credentials.', 'Authentication fails; no protected action or session is created.'],
  ['login unknown user', '/login', 'Guest', 'Use unknown@example.com.', 'Submit credentials for a missing user.', 'Authentication fails without account enumeration.'],
  ['logout', '/account', 'Registered User', 'Use traveler001@example.com signed in.', 'Call logout, then request /auth/me and a protected endpoint.', 'Cookies clear and refresh token is revoked.'],
  ['session restore', '/account', 'Registered User', 'Use traveler001@example.com signed in.', 'Refresh the browser and call GET /api/auth/me.', 'Session restores from httpOnly cookie; no browser storage token.'],
  ['session expiry', '/account', 'Registered User', 'Expire/revoke access and refresh cookies.', 'Request a protected endpoint.', 'Expired session rejected; user is directed to login.'],
  ['change password', '/account/change-password', 'Registered User', 'Use traveler001@example.com and current dev password.', 'Submit current password and valid new password.', 'Password hash changes and sessions revoke; old password no longer works.'],
  ['profile update', '/account', 'Registered User', 'Use traveler001@example.com.', 'Update name, phone and preferred currency with valid values.', 'Profile returns updated permitted fields only.'],
  ['account deactivation', '/account', 'Registered User', 'Use traveler.deactivated@example.com only after separate test account reset, or a fresh disposable account; do not deactivate the shared sample user.', 'Confirm deactivation and verify new login is rejected.', 'Account is deactivated and sessions revoked; existing bookings remain.'],
  ['invalid return destination', '/login', 'Guest', 'No session.', 'Attempt login with next=https://example.invalid, //example.invalid, /api/auth/me and encoded slash variants.', 'Unsafe destination is rejected and safe default is used.'],
];
for (const [feature, route, role, preconditions, steps, expected] of authCases) add('Authentication', route, feature, role, preconditions, steps, expected, 'both', 'P0');

const sharedCases = [
  ['Booking lifecycle', '/flights/search', 'flight booking payment success (Stripe test card 4242 4242 4242 4242)', 'traveler001@example.com; scheduled flight MS700; valid cabin capacity.', 'Search flight, select cabin, enter passenger, accept policy, pay with Stripe test card.', 'Booking becomes Confirmed; payment amount/currency equals booking total; one booking created.'],
  ['Booking lifecycle', '/flights/search', 'payment declined / insufficient funds / 3DS challenge', 'Use Stripe documented test cards only; Stripe test keys must be configured.', 'Run each Stripe test card path; cancel or complete 3DS when prompted.', 'Failed/canceled intent does not confirm booking or duplicate a charge.'],
  ['Booking lifecycle', '/hotels/search', 'hotel reservation and cancellation', `traveler001@example.com; hotel ${seedHotel}; Room 02 is available because Room 01 is held by reservation ${id('hotel-reservation', '0001')}.`, 'Reserve Room 02 for a future three-night stay, pay, open the reservation, and cancel if policy permits.', 'Reservation, payment and refund states agree; totals match line items.'],
  ['Booking lifecycle', '/flight-bookings', 'double-submit idempotency', 'traveler001@example.com; any available scheduled flight.', 'Double-click submit or replay the same idempotency key.', 'One logical booking/payment only; no duplicate seat hold.'],
  ['Availability', `/flights/:id`, 'capacity, sold out and provider status', `Flight ${soldOutFlight} is intentionally sold out; flight ${seedFlight} is available; flight ${cancelledFlight} is canceled.`, 'Attempt booking for each state.', 'Sold-out/canceled inventory is rejected; existing confirmed bookings stay unchanged.'],
  ['Availability', `/hotels/:id`, 'provider deactivation and date-window boundary', `Hotel ${boundaryHotel} is a seeded active provider; Hotel ${deactivatedHotel} is deactivated.`, 'Search the active hotel on 2027-12-31 and again on 2028-01-01; attempt a new booking for the deactivated hotel.', 'Last-day room inventory is available only inside the window; deactivated hotel is excluded and rejects new reservations.'],
  ['Availability', `/hotels/:id`, 'one reservation and availability window', `Active Hotel 147 ${oneBookingHotel} has exactly one seeded reservation; other hotels have room inventory.`, 'Open Hotel 147, confirm its single reservation, then inspect room availability for 2026-12-01 through 2027-12-31.', 'Hotel 147 reports one matching reservation and rooms expose only the documented date window.'],
  ['Forms', 'All forms', 'blur/submit validation and keyboard submit', 'Use invalid and valid values for each form; keyboard only.', 'Tab through fields, blur invalid fields, press Enter to submit valid form.', 'Labels and field errors are visible; submit disabled while in progress; Enter behavior is correct.'],
  ['Terms and privacy', '/terms and /privacy', 'legal pages and register links', 'Guest browsing.', 'Open both pages; follow registration consent links; use footer links.', 'Pages load and links point to existing routes.'],
  ['Error handling', '/forbidden and /__qa-not-found__', '403 and 404 experiences', 'Use a signed-in role that cannot access a protected route, then a nonexistent URL.', 'Open a forbidden dashboard section and a nonexistent route.', 'Forbidden and not-found pages are clear, recoverable, and do not reveal internal details.'],
  ['Responsive and theme', 'All routes', 'responsive layout and color modes', 'Viewport widths 360, 768, 1280; light/dark mode.', 'Resize and refresh in each mode; inspect horizontal overflow and contrast.', 'No horizontal overflow; content remains legible; no theme flash.'],
  ['Accessibility', 'All interactive pages', 'keyboard, screen reader and dialogs', 'Keyboard only; screen reader if available.', 'Check labels, focus order, visible focus, modal focus trap/Escape, 44px targets.', 'Controls are labeled and operable; focus is never lost.'],
  ['Security', 'Browser storage and API', 'cookie and sensitive data handling', 'Use logged-in traveler001@example.com.', 'Inspect localStorage/sessionStorage, cookies, API responses, and wrong-role calls.', 'No tokens in JS storage or responses; auth cookies are httpOnly; protected requests enforce role.'],
  ['Visual quality', 'All routes', 'image loading, layout shift and motion', 'Throttle network; enable prefers-reduced-motion.', 'Inspect seeded images, page shifts, route scroll anchors, toasts, tooltips, and transitions.', 'Local images load; no avoidable layout shift; motion respects reduced-motion and stays brief.'],
  ['Interaction details', 'All routes with popovers/toasts', 'toast pause, tooltip/popover dismissal, sticky anchor offsets and animation duration', 'Trigger a toast, tooltip/popover, anchor navigation and representative transition.', 'Hover the toast; dismiss popovers with Escape/outside click; follow an in-page anchor under the sticky header; inspect interaction duration.', 'Toasts pause on hover; overlays dismiss accessibly; anchors are visible; interaction motion stays under 300ms and respects reduced motion.'],
  ['Metadata', '/', 'Open Graph preview', 'Build/deploy local preview with metadata inspection.', 'Inspect page title, description, canonical and Open Graph tags.', 'Metadata is present and appropriate.'],
];
for (const [area, route, feature, preconditions, steps, expected] of sharedCases) add(area, route, feature, 'Registered User', preconditions, steps, expected, 'manual', 'P1');

const safetyCaseId = add('Seed safety', 'backend/src/database/seeds/seed-safety.ts', 'automated safe-target guard cases', 'N/A', 'Jest uses in-memory values only; no database URI is opened.', 'Run seed-safety.spec.ts.', 'Production, shared/ambiguous database, live Stripe keys, mismatched DB names, and unconfirmed reset are rejected; a confirmed isolated reset is accepted.', 'automated', 'P0');
const seedCaseId = add('Seed integrity', 'backend/src/database/seeds/demo-data.seeder.ts', 'fixed-window seed idempotency and referential integrity', 'N/A', 'Jest uses mongodb-memory-server; no real or shared database URI is opened.', 'Run demo-data.seeder.spec.ts.', 'Seed runs twice without duplicates; all verifyDemoData checks pass; the fixed 2026-12-01 to 2027-12-31 window, 1,500+ flights, 250 hotels, 2,000+ booking records, and password hashes are verified.', 'automated', 'P0');
const seededDbVerifyCaseId = add('Seed integrity', 'backend/', 'verify seeded isolated database', 'N/A', 'Seed only the dedicated local wayora_seed database; never target the shared application database.', 'Run npm run seed:verify after seeding.', 'Command exits successfully and docs/qa/seed-verify-report.csv reports PASS.', 'automated', 'P0');
add('Seed date coverage', 'flight search', 'search at the final seeded date', 'Guest', 'Use an active route and the 2027-12-31 departure date.', 'Search for flights on 2027-12-31.', 'A scheduled flight is returned with correct local departure and arrival dates.', 'manual', 'P0');
add('Seed date coverage', 'flight search', 'search after the final seeded date', 'Guest', 'Use an active route and the 2028-01-01 departure date.', 'Search for flights on 2028-01-01.', 'A clean empty state is returned; no seeded flight or room availability extends beyond 2027-12-31.', 'manual', 'P0');
add('Seed date coverage', 'hotel search', 'room availability at both window boundaries', 'Guest', 'Select an active hotel and room.', 'Search check-in 2026-12-01, then 2027-12-31; confirm checkout remains within the supported window.', 'Availability is returned only for dates inside the documented seed window.', 'manual', 'P1');
add('Seed scale', 'flight search', 'pagination across recurring schedule volume', 'Guest', 'Use CAI to DXB and a date with multiple pages of results.', 'Page through all results and compare IDs across pages.', 'Results are stable, unique, and include the recurring daily schedule without duplicates.', 'manual', 'P1');
const referenceCaseId = add('Seed integrity', 'backend/src/database/seeds/reference-data.seeder.ts', 'canonical reference data validation', 'N/A', 'Run the existing reference-data seeder Jest suite.', 'Run reference-data.seeder.spec.ts.', 'Canonical records are valid and idempotently upserted.', 'automated', 'P1');
const backendSuiteCaseId = add('Backend automated suite', 'backend/', 'full backend Jest suite', 'N/A', 'MongoMemoryServer uses temporary databases; no configured database URI is used.', 'Run npm test -- --runInBand from backend/.', 'All backend Jest suites pass.', 'automated', 'P0');
const backendLintCaseId = add('Backend quality checks', 'backend/', 'backend lint', 'N/A', 'Run from backend/.', 'Run npm run lint.', 'No lint errors or warnings.', 'automated', 'P1');
const backendBuildCaseId = add('Backend quality checks', 'backend/', 'backend production build', 'N/A', 'Run from backend/.', 'Run npm run build.', 'Nest production build completes.', 'automated', 'P0');
const frontendSuiteCaseId = add('Frontend automated suite', 'frontend/', 'full frontend unit suite', 'N/A', 'Run from frontend/.', 'Run npm test.', 'All Vitest files and tests pass.', 'automated', 'P0');
const frontendLintCaseId = add('Frontend quality checks', 'frontend/', 'frontend lint', 'N/A', 'Run from frontend/.', 'Run npm run lint.', 'No lint errors.', 'automated', 'P1');
const frontendDefaultBuildCaseId = add('Frontend quality checks', 'frontend/', 'frontend default Turbopack build', 'N/A', 'Run from frontend/.', 'Run npm run build.', 'Default production build completes.', 'automated', 'P0', 'This environment denied the temporary port binding required by the Turbopack CSS worker.');
const frontendBuildCaseId = add('Frontend quality checks', 'frontend/', 'frontend production build using Webpack', 'N/A', 'Turbopack default build worker could not bind a local port in this environment.', 'Run npx next build --webpack.', 'Optimized production build completes and all routes are generated.', 'automated', 'P0', 'Default Turbopack attempt failed due environment port binding; Webpack build passed.');
const typecheckCaseId = add('Backend quality checks', 'backend/', 'whole-project tsc --noEmit', 'N/A', 'This ad hoc typecheck includes existing specs unlike the Nest production build.', 'Run npx tsc --noEmit.', 'All files typecheck.', 'automated', 'P2', 'Known current baseline type errors in existing backend specs; Nest production build passes.');

const apiCaseMap = [];
for (const endpoint of api) {
  const allowed = endpoint.authRequired ? endpoint.roles.split('; ') : ['Public'];
  const withId = /:[A-Za-z][A-Za-z0-9]*/.test(endpoint.routePattern);
  const examples = { 'Registered User': 'traveler001@example.com', Administrator: 'admin@example.com', 'Hotel Moderator': 'hotel.moderator@example.com', 'Airline Moderator': 'airline.moderator@example.com' };
  let recordId = seedFlight;
  if (endpoint.path.includes('/hotel-bookings') || endpoint.path.includes('/reservations')) recordId = hotelBooking;
  else if (endpoint.path.includes('/flight-bookings')) recordId = flightBooking;
  else if (endpoint.path.includes('/hotels')) recordId = seedHotel;
  else if (endpoint.path.includes('/itineraries')) recordId = itineraryId;
  else if (endpoint.path.includes('/posts') || endpoint.path.includes('/comments')) recordId = postId;
  else if (endpoint.path.includes('/users') || endpoint.path.includes('/accounts')) recordId = userId;
  const exactRoute = endpoint.path.replace(':type', endpoint.path.includes('hotel') ? 'hotel' : 'flight').replaceAll(':id', recordId).replace(':assetId', id('media', `hotel:${seedHotel}:0`)).replace(':entityType', 'hotel').replace(':entityId', seedHotel).replace(':postId', postId).replace(':commentId', id('blog-comment', `${postId}:0`)).replace(':bookingId', flightBooking).replace(':reservationId', hotelBooking).replace(':itineraryId', itineraryId).replace(':tag', 'Food');
  for (const role of allowed) {
    const account = examples[role] ?? (role === 'Public' ? 'guest' : `authorized account for ${role}`);
    const feature = `valid request (${endpoint.method} ${endpoint.path})`;
    const testId = add('API coverage', exactRoute, feature, role, `Authenticate as ${account}; request contract in Swagger/controller DTO.`, `Call ${endpoint.method} ${exactRoute} with a valid body/query for this operation.`, endpoint.authRequired ? 'Expected operation-specific 2xx response; authorized role can perform allowed action.' : 'Expected operation-specific 2xx response without authentication.', 'automated', 'P0', `Controller: ${endpoint.controller}; expected status must be confirmed from Swagger/contract.`);
    apiCaseMap.push({ id: testId, endpoint, scenario: feature, role });
  }
  if (endpoint.authRequired) {
    for (const role of roles.filter((candidate) => endpoint.authRoleRestricted && !allowed.includes(candidate))) {
      const feature = `wrong-role rejection (${endpoint.method} ${endpoint.path})`;
      const testId = add('API authorization', endpoint.path, feature, role, `Authenticate as ${examples[role]}.`, `Call ${endpoint.method} ${endpoint.path} with a valid payload.`, '403 Forbidden; operation has no side effects.', 'automated', 'P0', endpoint.controller);
      apiCaseMap.push({ id: testId, endpoint, scenario: feature, role });
    }
    const guestFeature = `logged-out rejection (${endpoint.method} ${endpoint.path})`;
    const testId = add('API authorization', endpoint.path, guestFeature, 'Guest', 'No access or refresh cookie.', `Call ${endpoint.method} ${endpoint.path} without authentication.`, '401 Unauthorized; operation has no side effects.', 'automated', 'P0', endpoint.controller);
    apiCaseMap.push({ id: testId, endpoint, scenario: guestFeature, role: 'Guest' });
  }
  if (endpoint.authRequired && withId) {
    const ownerFeature = `same-role non-owner access (${endpoint.method} ${endpoint.path})`;
    const ownerCase = add('API ownership', endpoint.path, ownerFeature, 'Registered User', `traveler001@example.com owns the seeded resource; authenticate instead as traveler002@example.com.`, `Call ${endpoint.method} ${endpoint.path.replace(/:[A-Za-z][A-Za-z0-9]*/g, recordId ?? '000000000000000000000000')}.`, '403 or documented 404; ownership remains enforced and no side effects occur.', 'automated', 'P0', endpoint.controller);
    apiCaseMap.push({ id: ownerCase, endpoint, scenario: ownerFeature, role: 'Registered User' });
  }
  const invalidFeature = `invalid input (${endpoint.method} ${endpoint.path})`;
  const invalidId = add('API validation', endpoint.path, invalidFeature, allowed[0] === 'Public' ? 'Guest' : allowed[0], `Use ${allowed[0] === 'Public' ? 'guest access' : examples[allowed[0]] ?? allowed[0]}; inspect DTO/query validators.`, `Submit malformed body/query or invalid enum/value to ${endpoint.method} ${endpoint.path}.`, '400 Bad Request with safe structured validation response; no state change.', 'automated', 'P1', endpoint.controller);
  apiCaseMap.push({ id: invalidId, endpoint, scenario: invalidFeature, role: allowed[0] });
  if (withId) {
    const missingFeature = `nonexistent resource (${endpoint.method} ${endpoint.path})`;
    const missingId = add('API resource handling', endpoint.path, missingFeature, allowed[0] === 'Public' ? 'Guest' : allowed[0], `Use an authorized identity if required and a syntactically valid missing object ID.`, `Call ${endpoint.method} ${endpoint.path.replace(/:[A-Za-z][A-Za-z0-9]*/g, '000000000000000000000000')}.`, '404 Not Found or documented operation-specific not-found response; no side effects.', 'automated', 'P1', endpoint.controller);
    apiCaseMap.push({ id: missingId, endpoint, scenario: missingFeature, role: allowed[0] });
  }
}

const qaMembers = ['Moscow', 'Sarah', 'Sokkary', 'Azzazy', 'Abu Arab', 'Mesbah', 'Maleeka', 'Ritaj'];
const pickerCases = [
  ['Search choices', '/flights/search', 'airport origin and destination pickers', 'Guest', 'Canonical airports are seeded; start on a fresh search.', 'Search origin by city, airport name, and IATA code; choose a destination in a different city; try the same city.', 'Readable city/airport labels are shown, the selected IATA code is submitted, same-city destination is disabled, and no ID is typed.'],
  ['Search choices', '/hotels/search', 'city and country destination pickers', 'Guest', `Use seeded Cairo city ID ${id('city', 'cairo')} and country code EG.`, 'Choose Cairo from the city picker; switch to Egypt in the country picker; search.', 'Changing destination mode clears the other value; API query uses canonical IDs/codes and results match the selected place.'],
  ['Search choices', '/itineraries/new', 'country multi-picker', 'Registered User', 'Use traveler001@example.com.', 'Add Egypt and Germany from the searchable country picker; remove Egypt; submit.', 'Selected names are visible, codes are not typed, and only remaining country codes are sent.'],
  ['Search choices', '/itineraries/explore', 'dependent public itinerary country and city pickers', 'Guest', 'Public itineraries exist for Cairo.', 'Choose Egypt, then Cairo; change country and inspect the city selection.', 'Only cities in the chosen country appear; changing country clears the old city filter.'],
  ['Search choices', '/itineraries/:id', 'itinerary day and activity city picker', 'Registered User', `Use a seeded owned itinerary such as ${itineraryId}.`, 'Add or edit a day and activity; select its city from the picker.', 'City labels include country; the canonical city ID is submitted, and no free-text city ID field remains.'],
  ['Search choices', '/itineraries/:id', 'transport origin and destination cities', 'Registered User', `Use a seeded owned itinerary such as ${itineraryId}.`, 'Add transport cost and select both cities; try setting the same city.', 'Both cities are chosen by readable names; validation prevents the same city where applicable.'],
  ['Search choices', '/account', 'preferred currency picker', 'Registered User', 'Use traveler001@example.com.', 'Edit profile; search and select a supported currency; save.', 'Only currencies in the canonical country reference data are selectable and saved.'],
  ['Search choices', '/hotels/manage', 'hotel profile country and dependent city pickers', 'Hotel Moderator', 'Use hotel.moderator@example.com.', 'Edit assigned hotel location, choose a country and a city, then save.', 'Only cities in the selected country are offered; assigned hotel authorization remains enforced.'],
  ['Search choices', '/dashboard/accounts', 'administrator account target picker', 'Administrator', 'Use admin@example.com; seeded target traveler001@example.com.', 'Find the traveler by name/email and select it before a status action.', 'The chosen account is identified by label; no raw account ID field is exposed.'],
  ['Search choices', '/dashboard/providers', 'hotel and airline target picker', 'Administrator', `Use admin@example.com; select hotel ${seedHotel} and the seeded airline.`, 'Switch between Hotel and Airline; search and select a provider.', 'The provider selector follows provider type, displays a readable name/status, and submits the selected provider ID.'],
  ['Search choices', '/dashboard/moderators', 'assigned hotel and airline picker', 'Administrator', 'Use admin@example.com.', 'Create test moderators for each role and search the matching provider.', 'Only provider of the selected type can be selected; moderator assignment uses its ID without exposing a text input.'],
  ['Search choices', '/dashboard/moderation', 'reported content picker', 'Administrator', 'Use admin@example.com with an open report.', 'Select an open report and hide or delete the reported item.', 'Content target ID and type come from the selected report; no raw ID is typed.'],
  ['Search choices', '/flights/search', 'cabin and sort pickers', 'Guest', 'A flight search can return options.', 'Choose cabin, sort, and order using keyboard only.', 'Only supported classes/sorts are selectable; filtering and order are reflected in the URL.'],
  ['Search choices', '/hotels/search', 'sort and order pickers', 'Guest', 'Hotel search returns one or more hotels.', 'Choose price or rating sort and ascending/descending order.', 'Order is disabled until a sort field is selected; URL parameters and result order match.'],
  ['Search choices', '/flights/manage', 'cabin class picker', 'Airline Moderator', 'Use airline.moderator@example.com.', 'Add a cabin to an assigned flight using the supported cabin choice list.', 'Only supported cabin names are accepted; backend remains authoritative.'],
  ['Search choices', '/hotels/manage', 'room type choice control', 'Hotel Moderator', 'Use hotel.moderator@example.com.', 'Create and edit a room type using available hotel room types.', 'Room type comes from a choice control; existing arbitrary stored values remain readable/editable.'],
  ['Hotel search', '/hotels/search', 'dates through 2027-12-31', 'Guest', 'Seeded Hotel 001 has availability inside the window.', 'Search an available stay ending by 2027-12-31, then submit a stay extending to 2028-01-01.', 'Last supported date is accepted; a date beyond the limit is blocked with a clear field message and no request.'],
  ['Hotel search', '/hotels/search', 'guest and room steppers', 'Guest', 'Open hotel search at a 360px viewport.', 'Adjust guests and rooms with buttons and keyboard; try below minimum and above maximum.', 'Values stay within limits, have accessible labels, and keep the results layout usable.'],
  ['Hotel search', '/hotels/search', 'price, rating, sort and filter chips', 'Guest', `Use seed hotel ${seedHotel} and reviewed hotel ${reviewedHotel}.`, 'Filter by minimum and maximum price and rating; sort ascending/descending; clear filters.', 'Only matching active hotels with date availability appear; clear filters preserve destination and dates.'],
  ['Flight search', '/flights/search', 'swap and same-city route validation', 'Guest', 'Airports CAI and LHR are seeded.', 'Select Cairo to London, swap, submit; then select two airports in the same city.', 'Swap exchanges selected IATA codes; same-city routes are rejected before navigation.'],
  ['Flight search', '/flights/search', 'no-result nearby-date recovery', 'Guest', 'Use a route/date with no available flights near the seeded search window.', 'Search empty dates and inspect the result state and nearby-date suggestions.', 'No flights state is clear; suggested dates are only shown if an availability source verifies them.'],
  ['Recommendations', '/', 'home recommendations as a guest', 'Guest', 'No session; seed data is loaded.', 'Open home and inspect destinations, top-rated stays, and lowest returned prices.', 'Public recommendations render from public itineraries and current available hotel/review data; no fabricated discounts or popularity are shown.'],
  ['Recommendations', '/', 'new traveler fallback', 'Registered User', 'Use traveler.zero@example.com with no activity.', 'Sign in and inspect home recommendations.', 'Public fallback recommendations appear; personal sections do not stay empty or spin indefinitely.'],
  ['Recommendations', '/', 'heavy traveler personalization and privacy', 'Registered User', 'Use traveler.heavy@example.com.', 'Sign in and inspect the destination recommendation; sign out and reload.', 'Personalization uses only this account’s itinerary/bookings; the guest view contains no private activity.'],
  ['Recommendations', '/', 'recommendation dismiss and explanation', 'Guest', 'At least one recommendation appears.', 'Open “Why am I seeing this?”; dismiss a card; reload the page.', 'Reason text matches the displayed data; dismissal works for the current view without persistent user tracking.'],
  ['Recommendations', '/', 'recommendation empty/error/retry states', 'Guest', 'Use an empty catalog or temporarily unavailable API in a controlled test environment.', 'Inspect empty and error surfaces; retry after restoring the API.', 'Empty and retry messages are clear and recover without an endless spinner.'],
  ['Recommendations', '/itineraries/:id', 'attraction suggestions for a trip day', 'Registered User', 'Use an owned itinerary day in Cairo with reference attractions available.', 'Open the day; choose a suggested attraction and add the activity.', 'Only attractions for that day city appear; planned attractions are excluded and selecting one fills the activity draft without saving until submitted.'],
  ['Loading and feedback', '/flights/search and /hotels/search', 'content-shaped search skeletons and submit feedback', 'Guest', 'Use network throttling in browser devtools.', 'Submit a valid flight and hotel search and observe the pending state.', 'Skeletons resemble the search form and result cards while routes load; submit buttons show Searching… and do not shift position.'],
  ['Loading and feedback', '/hotels/manage and /itineraries', 'retry after loading failure', 'Hotel Moderator / Registered User', 'Temporarily make the API or reference catalog unavailable in a controlled test environment.', 'Open the hotel manager or itinerary list/create screen, then restore the API and use Retry.', 'A readable error explains what failed, user input stays intact where applicable, and retry loads the content without a blank or stuck spinner.'],
  ['Responsive and accessibility', '/flights/search and /hotels/search', 'mobile pickers and keyboard accessibility', 'Guest', 'Viewport 360px; keyboard only; screen reader if available.', 'Open each picker, search, move with arrows, select with Enter, close with Escape, click outside, and test focus return.', 'No horizontal overflow; menu/sheet is operable and focus remains understandable; controls have visible focus and 44px targets.'],
];
for (const [area, route, feature, role, preconditions, steps, expected] of pickerCases) {
  add(area, route, feature, role, preconditions, steps, expected, 'manual', 'P1', 'Added for recommendations and searchable choice controls.');
}

const existingCaseRows = await previousRows(join(qaDir, 'test-cases.csv'));
const existingCases = new Map(existingCaseRows.slice(1).map((row) => [row[0], row]));
const preserveFields = ['Status', 'Actual Result', 'Tester', 'Date Tested', 'Bug ID', 'Notes', 'Assigned Member'];
const assignedCases = cases.map((testCase, index) => {
  const generated = [...testCase, qaMembers[index % qaMembers.length]];
  const previous = existingCases.get(testCase[0]);
  if (!previous) return generated;
  const previousByHeader = Object.fromEntries(existingCaseRows[0].map((field, fieldIndex) => [field, previous[fieldIndex] ?? '']));
  for (const field of preserveFields) {
    const value = previousByHeader[field];
    if (value) generated[caseHeader.indexOf(field)] = value;
  }
  return generated;
});
await writeFile(join(qaDir, 'test-cases.csv'), csv([caseHeader, ...assignedCases]), 'utf8');
const automatedHeader = ['Test ID', 'Result', 'Duration', 'Error message', 'Screenshot/trace path'];
const existingAutomatedRows = await previousRows(join(qaDir, 'automated-results.csv'));
const oldAutomated = new Map(existingAutomatedRows.slice(1).map((row) => [row[0], row]));
const automatedCases = [
  ...apiCaseMap.map(({ id: testId, endpoint }) => [testId, 'SKIPPED', '', 'No executable HTTP scenario runner is configured; use the QA test cases with Swagger or add an API runner.', `${endpoint.method} ${endpoint.path}`]),
  [safetyCaseId, 'SKIPPED', '', 'Run the seed safety Jest suite to produce an actual result.', ''],
  [seedCaseId, 'SKIPPED', '', 'Run the demo seeder Jest suite to produce an actual result.', ''],
  [seededDbVerifyCaseId, 'SKIPPED', '', 'Run seed:verify against the dedicated isolated seed database to produce an actual result.', ''],
  [referenceCaseId, 'SKIPPED', '', 'Run the reference seeder Jest suite to produce an actual result.', ''],
  [backendSuiteCaseId, 'SKIPPED', '', 'Run full backend Jest suite to produce an actual result.', ''],
  [backendLintCaseId, 'SKIPPED', '', 'Run backend lint to produce an actual result.', ''],
  [backendBuildCaseId, 'SKIPPED', '', 'Run backend build to produce an actual result.', ''],
  [frontendSuiteCaseId, 'SKIPPED', '', 'Run frontend tests to produce an actual result.', ''],
  [frontendLintCaseId, 'SKIPPED', '', 'Run frontend lint to produce an actual result.', ''],
  [frontendDefaultBuildCaseId, 'SKIPPED', '', 'Run the default Turbopack build to produce an actual result.', ''],
  [frontendBuildCaseId, 'SKIPPED', '', 'Run the documented Webpack build to produce an actual result.', ''],
  [typecheckCaseId, 'SKIPPED', '', 'Run the ad hoc full-project typecheck to produce an actual result.', ''],
];
const newAutomated = automatedCases.map((row) => oldAutomated.get(row[0]) ?? row);
const knownAutomated = new Set(newAutomated.map((row) => row[0]));
const manualAutomated = existingAutomatedRows.slice(1).filter((row) => row[0] && !knownAutomated.has(row[0]));
await writeFile(join(qaDir, 'automated-results.csv'), csv([automatedHeader, ...newAutomated, ...manualAutomated]), 'utf8');

const accountRows = [
  ['Email', 'Role', 'Password Reference', 'Account Status/Edge Case', 'Which Tests Use It'],
  ...[
    ['admin@example.com', 'Administrator', 'See docs/qa/README.md (local dev-only password)', 'Active; administrator authorization and dashboard', 'Admin APIs, route matrix, audit and moderation flows'],
    ['airline.moderator@example.com', 'Airline Moderator', 'See docs/qa/README.md (local dev-only password)', 'Active; assigned to EgyptAir', 'Flight management, moderator role checks'],
    ['hotel.moderator@example.com', 'Hotel Moderator', 'See docs/qa/README.md (local dev-only password)', 'Active; assigned to sample hotel 001', 'Hotel management, moderator role checks'],
    ['traveler.heavy@example.com', 'Registered User', 'See docs/qa/README.md (local dev-only password)', 'Active; heavy activity account', 'Pagination and high-activity views'],
    ['traveler.zero@example.com', 'Registered User', 'See docs/qa/README.md (local dev-only password)', 'Active; zero activity account', 'Empty states'],
    ['traveler.unverified@example.com', 'Registered User', 'See docs/qa/README.md (local dev-only password)', 'Active; email unverified', 'Verification gates'],
    ['traveler.suspended@example.com', 'Registered User', 'See docs/qa/README.md (local dev-only password)', 'Suspended; preserves content/bookings', 'Suspension login and existing data checks'],
    ['traveler.deactivated@example.com', 'Registered User', 'See docs/qa/README.md (local dev-only password)', 'Deactivated; login denied', 'Deactivation behavior only; do not use for destructive manual tests'],
    ['traveler.unicode@example.com', 'Registered User', 'See docs/qa/README.md (local dev-only password)', 'Unicode, Arabic RTL and emoji name', 'Input/layout/RTL cases'],
    ['traveler.long-name@example.com', 'Registered User', 'See docs/qa/README.md (local dev-only password)', 'Long plausible name', 'Text wrapping and profile layout'],
  ],
  ['ADMIN_EMAIL from backend/.env', 'Administrator', 'ADMIN_PASSWORD from the private, untracked local environment', 'Existing configured initial administrator; password is not shared in QA fixtures', 'Initial administrator setup/authentication; use local configuration privately'],
  ...Array.from({ length: 100 }, (_, index) => {
    const email = `traveler${String(index + 1).padStart(3, '0')}@example.com`;
    const edge = index === 0 ? 'Active; owner of first flight and hotel booking' : index === 99 ? 'Active; pagination tail account' : 'Active; numbered sample user';
    const usage = index === 0 ? 'Booking ownership, route-role matrix, profile, payment and API tests' : 'Role-route matrix, user listing and pagination';
    return [email, 'Registered User', 'See docs/qa/README.md (local dev-only password)', edge, usage];
  }),
];
await writeFile(join(qaDir, 'seeded-accounts.csv'), csv(accountRows), 'utf8');
const bugHeader = ['ID', 'Severity', 'Area', 'Description', 'Steps to reproduce', 'Expected', 'Actual', 'Suggested fix', 'Status'];
const generatedBugs = [
  ['BUG-QA-001', 'P1', 'Account deactivation', 'AccountDeactivationService reports service unavailable when booking checker integration is not registered in AppModule (existing finding).', 'Call DELETE /api/users/me in the configured application.', 'Booking eligibility is checked and the deactivation result follows the documented contract.', 'Service responds 503 when the integration provider is missing.', 'Register the booking checker in AppModule or document the intended unavailable dependency.', 'Open'],
  ['BUG-QA-002', 'P2', 'Reference data / maps', 'Current canonical reference schemas do not include coordinates, so map pin accuracy cannot be seeded or verified.', 'Inspect City/Airport/Attraction schemas and reference CSV columns.', 'Map coordinates come from a canonical source if the UI requires a map.', 'No supported coordinate fields were found in the inspected reference model.', 'Keep map behavior out of this seed scope; define an authoritative coordinate source before adding it.', 'Finding (schema limitation)'],
  ['BUG-QA-003', 'P2', 'Support messages', 'No support-message collection/schema was found in the reviewed NestJS module schemas.', 'Search backend schemas and registered models for support messages.', 'Seed support conversations if the product has that feature.', 'No support-message model found.', 'Skip this feature until a backend schema exists.', 'Finding (not implemented)'],
  ['BUG-QA-004', 'P2', 'Backend typecheck', 'A repository-wide npx tsc --noEmit check reports existing type errors in backend spec files; the normal Nest production build succeeds.', 'Run npx tsc --noEmit from backend/.', 'All backend source and test files typecheck.', 'Existing spec files fail typechecking (including itinerary and booking specs); Jest execution and Nest build are separate and pass.', 'Repair the baseline test typing in focused follow-up work; no unrelated spec changes were made here.', 'Open (pre-existing)'],
  ['BUG-QA-005', 'P2', 'Backend Mongoose usage', 'The full test run emits deprecation warnings for findOneAndUpdate/findOneAndReplace using the `new` option.', 'Run the backend Jest suite and inspect the Mongoose warnings.', 'Use the current Mongoose returnDocument option.', 'Multiple existing call sites still use the deprecated option.', 'Migrate the affected service calls in a separate focused maintenance change.', 'Open (pre-existing)'],
  ['BUG-QA-006', 'P2', 'Hotel seasonal pricing / minimum stay', 'HotelRoom stores one static pricePerNight and has no minimum-stay field, so seasonal/nightly rates and minimum stays cannot be represented by the current contract.', 'Inspect HotelRoom schema and compare it with requested seasonal rate/minimum-stay fixtures.', 'Seed data can expose date-specific rates and minimum-stay requirements if the product contract supports them.', 'No corresponding schema fields or pricing service rule were found.', 'Define the feature contract before adding fields or changing pricing behavior; current seed uses a documented static room rate.', 'Finding (schema limitation)'],
  ['BUG-QA-007', 'P2', 'Timed hotel closure', 'Hotel has only Active/Deactivated provider status. There is no property-level renovation date window; the seed represents a temporary closure through room-level blocked periods.', 'Inspect Hotel and HotelRoom schemas and search a date inside the fixture closure window.', 'Search respects an explicit property closure window if one is a product requirement.', 'No timed closure field was found on Hotel; room blocks are supported.', 'Keep the fixture at room-block level until a property closure contract exists.', 'Finding (schema limitation)'],
];
const priorBugs = await previousRows(join(qaDir, 'bugs-found.csv'));
const priorBugIds = new Set(priorBugs.slice(1).map((row) => row[0]));
const mergedBugs = [...priorBugs.slice(1), ...generatedBugs.slice(1).filter((row) => !priorBugIds.has(row[0]))];
await writeFile(join(qaDir, 'bugs-found.csv'), csv([bugHeader, ...mergedBugs]), 'utf8');

console.log(`Generated ${api.length} API endpoint rows and ${cases.length} QA test cases from ${routes.length} frontend routes.`);
