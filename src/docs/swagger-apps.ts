import type { OpenAPIObject } from '@nestjs/swagger';
import { DocsAppEnum } from './docs-app.enum';
import { OVERVIEW_SECTIONS } from './swagger-overview';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const METHODS: Method[] = ['get', 'post', 'put', 'patch', 'delete'];

/** Where one controller tag goes: the app(s) and the group name there. */
type TagRoute = {
  name: string;
  description: string;
  apps: DocsAppEnum[];
  /** A different group name on one app's page. */
  nameIn?: Partial<Record<DocsAppEnum, string>>;
  /** For a tag whose routes serve different apps: the apps of one route. */
  appsOf?: (path: string, method: Method) => DocsAppEnum[];
};

const { ADMIN, CUSTOMER, PARTNER } = DocsAppEnum;
const ALL = [ADMIN, CUSTOMER, PARTNER];

/**
 * Every @ApiTags name, in the order each app's page lists its groups. A
 * tag missing here fails the Swagger test, so new controllers get placed.
 */
export const TAG_ROUTES: Record<string, TagRoute> = {
  // ------------------------------------------------------------ admin app
  'Admin Auth': {
    name: 'Auth',
    description: 'Log in, invitations, verify email, tokens, password reset',
    apps: [ADMIN],
  },
  'Admin Dashboard': {
    name: 'Dashboard',
    description: 'Overview cards, charts and recent activity',
    apps: [ADMIN],
  },
  'Admin Notifications': {
    name: 'Notifications',
    description: 'The bell: list, unread count, mark read',
    apps: [ADMIN],
  },
  'Admin Orders': {
    name: 'Bookings & Orders',
    description:
      'Bookings table, details, status, cancel, deployment tracker, campaign report',
    apps: [ADMIN],
  },
  'Admin Billboards': {
    name: 'Boards',
    description: 'All boards, add/edit, review (approve / request changes)',
    apps: [ADMIN],
  },
  'Admin Media Partners': {
    name: 'Media Partners',
    description: 'Partners table, applications, details, manage',
    apps: [ADMIN],
  },
  'Media Partner': {
    name: 'Media Partners',
    description: 'Partners table, applications, details, manage',
    apps: [ADMIN],
  },
  'Admin Media Partner IDs': {
    name: 'Media Partner IDs',
    description: 'Create and assign partner ID codes',
    apps: [ADMIN],
  },
  'Admin Customers': {
    name: 'Customers',
    description:
      'Customers table, details, booking and payment history, manage',
    apps: [ADMIN],
  },
  'Admin Transactions': {
    name: 'Transactions',
    description: 'Payments table, details, export, refunds',
    apps: [ADMIN],
  },
  'Admin Expenses': {
    name: 'Expenses',
    description: 'Expenses table and receipts',
    apps: [ADMIN],
  },
  'Admin Discounts': {
    name: 'Discounts',
    description: 'Discounts and hot deals',
    apps: [ADMIN],
  },
  'Admin Watch Billboards': {
    name: 'Watch Board',
    description: 'Who watches which boards; nudge or remove',
    apps: [ADMIN],
  },
  'Admin Services': {
    name: 'Services',
    description: 'Service requests (quotes and ARCON vetting)',
    apps: [ADMIN],
  },
  'Admin Subscribers': {
    name: 'Subscribers',
    description: 'Newsletter subscribers and export',
    apps: [ADMIN],
  },
  Blogs: {
    name: 'Blog',
    description: 'Blog posts and comments',
    apps: [ADMIN, CUSTOMER],
    nameIn: { [CUSTOMER]: 'Website: Blog' },
    // Publishing is the admin's; reading and commenting the website's.
    appsOf: (path, method) =>
      method === 'post' && path === '/blogs'
        ? [ADMIN]
        : path === '/blogs/assets'
          ? [ADMIN, CUSTOMER]
          : [CUSTOMER],
  },
  'Settings: Admin Profile': {
    name: 'Settings: Admin Profile',
    description: 'Your profile and password',
    apps: [ADMIN],
  },
  'Settings: Team Members': {
    name: 'Settings: Team Members',
    description: 'Invite, edit, deactivate team members',
    apps: [ADMIN],
  },
  'Settings: Roles & Permissions': {
    name: 'Settings: Roles & Permissions',
    description: 'Roles and the sections they open',
    apps: [ADMIN],
  },
  'Settings: Payment & Checkout Fees': {
    name: 'Settings: Payment & Checkout Fees',
    description: 'The checkout fee',
    apps: [ADMIN],
  },
  'Settings: Commission Configuration': {
    name: 'Settings: Commission Configuration',
    description: 'Booking commission and referral rewards',
    apps: [ADMIN],
  },

  // --------------------------------------------------- customer web app
  'User Auth': {
    name: 'Auth',
    description: 'Sign up, verify email, log in, tokens, password reset',
    apps: [CUSTOMER],
  },
  Billboards: {
    name: 'Billboards',
    description: 'Search, board details, frequently booked, favourites',
    apps: [CUSTOMER],
  },
  'Watch Board (customers)': {
    name: 'Watch Board',
    description: 'My Watchlist: cards, list, watch / remove',
    apps: [CUSTOMER],
  },
  Carts: {
    name: 'Cart',
    description: 'Cart items',
    apps: [CUSTOMER],
  },
  Orders: {
    name: 'Checkout & Orders',
    description:
      'Booking summary, place order (pay now or later), resume & pay',
    apps: [CUSTOMER],
  },
  Payments: {
    name: 'Payments',
    description: 'Verify a Paystack payment after checkout',
    apps: [CUSTOMER],
  },
  'My Dashboard': {
    name: 'Dashboard',
    description:
      'Cards, outstanding payment, invoice (and PDF), expiring campaign, active campaigns, recent activity',
    apps: [CUSTOMER],
  },
  'My Bookings': {
    name: 'My Bookings',
    description:
      'Cards, list, details, track campaign, campaign report, renew, cancel',
    apps: [CUSTOMER],
  },
  'My Transactions': {
    name: 'Transaction',
    description: 'Total paid, outstanding, transaction history',
    apps: [CUSTOMER],
  },
  'My Notifications': {
    name: 'Notifications',
    description: 'Notification & Updates, unread count, mark read',
    apps: [CUSTOMER],
  },
  'My Settings': {
    name: 'Settings',
    description: 'Personal information and change password',
    apps: [CUSTOMER],
  },
  Referrals: {
    name: 'Referrals',
    description: 'My referral code and rewards',
    apps: [CUSTOMER],
  },
  Services: {
    name: 'Services',
    description: 'Print / TV / Radio / Digital quotes, ARCON vetting',
    apps: [CUSTOMER],
  },
  'Help & Support': {
    name: 'Help & Support',
    description: 'Support contacts',
    apps: [CUSTOMER],
  },
  'Contact Us': {
    name: 'Website: Contact Us',
    description: 'The Contact Us form',
    apps: [CUSTOMER],
  },
  Newsletters: {
    name: 'Website: Newsletter',
    description: 'Join and leave the newsletter',
    apps: [CUSTOMER],
  },
  Requests: {
    name: 'Website: Media Plan & Consultation',
    description: 'Media plan and consultation requests',
    apps: [CUSTOMER],
  },

  // ---------------------------------------------------- media partner app
  'Media Partner Auth': {
    name: 'Auth',
    description: 'Get started, verify email, log in, tokens, password reset',
    apps: [PARTNER],
  },
  'Media Partner Registration': {
    name: 'Registration & Profile',
    description: 'The 3-step registration, uploads, submit, my profile',
    apps: [PARTNER],
  },
  'Media Partner Billboards': {
    name: 'My Boards',
    description: 'Add, edit and list my boards',
    apps: [PARTNER],
  },

  // -------------------------------------------------------------- shared
  Files: {
    name: 'Files (uploads)',
    description: 'Upload files and images; returns fileUrl and previewUrl',
    apps: ALL,
  },
  'App Health': {
    name: 'App Health',
    description: 'Is the server up',
    apps: [],
  },
};

export const APP_PAGES: Record<
  DocsAppEnum,
  { title: string; path: string; label: string; intro: string }
> = {
  [ADMIN]: {
    title: 'VAAD API: Admin',
    path: 'api/admin',
    label: 'Admin',
    intro:
      'Routes for the admin dashboard (log in with POST /auth/admins/login). Each group below matches a sidebar page.',
  },
  [CUSTOMER]: {
    title: 'VAAD API: Customer web app',
    path: 'api/customer',
    label: 'Customer',
    intro:
      'Routes for the website and the customer dashboard (log in with POST /auth/users/login). Website groups need no login.',
  },
  [PARTNER]: {
    title: 'VAAD API: Media partner',
    path: 'api/partner',
    label: 'Media partner',
    intro:
      'Routes for the media partner app (log in with POST /auth/media-partners/login).',
  },
};

/** The group name of a tag on one app's page. */
const nameOn = (route: TagRoute, app: DocsAppEnum) =>
  route.nameIn?.[app] ?? route.name;

/**
 * Group order on the customer page, where the website groups (no login)
 * come after the signed-in pages. Other pages follow TAG_ROUTES order.
 */
const CUSTOMER_ORDER = [
  'Auth',
  'Billboards',
  'Watch Board',
  'Cart',
  'Checkout & Orders',
  'Payments',
  'Dashboard',
  'My Bookings',
  'Transaction',
  'Notifications',
  'Settings',
  'Referrals',
  'Services',
  'Help & Support',
  'Website: Blog',
  'Website: Contact Us',
  'Website: Newsletter',
  'Website: Media Plan & Consultation',
  'Files (uploads)',
];

/** The apps one route belongs to, or null when its tag is not mapped. */
function appsOfRoute(tag: string, path: string, method: Method) {
  const route = TAG_ROUTES[tag];
  if (!route) return null;
  return route.appsOf ? route.appsOf(path, method) : route.apps;
}

/** Tags used by routes that TAG_ROUTES does not place (should be none). */
export function unplacedTags(document: OpenAPIObject) {
  const missing = new Set<string>();
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of METHODS) {
      const operation = item[method];
      if (!operation) continue;
      const tag = operation.tags?.[0] ?? '(no tag)';
      if (!appsOfRoute(tag, path, method)) missing.add(tag);
    }
  }
  return [...missing];
}

function overviewOf(app: DocsAppEnum) {
  return OVERVIEW_SECTIONS.filter((section) => section.apps.includes(app))
    .map((section) => section.text)
    .join('\n\n');
}

/** Drops component schemas no remaining route (or schema) points to. */
function pruneSchemas(document: OpenAPIObject) {
  const schemas = document.components?.schemas;
  if (!schemas) return;
  const used = new Set<string>();
  const visit = (value: unknown) => {
    const text = JSON.stringify(value) ?? '';
    for (const [, name] of text.matchAll(/#\/components\/schemas\/([^"]+)/g)) {
      if (used.has(name)) continue;
      used.add(name);
      visit(schemas[name]);
    }
  };
  visit(document.paths);
  for (const name of Object.keys(schemas)) {
    if (!used.has(name)) delete schemas[name];
  }
}

/**
 * One app's Swagger document: only its routes, grouped under the names in
 * TAG_ROUTES (in that order), with the overview sections it needs.
 */
export function appDocument(
  full: OpenAPIObject,
  app: DocsAppEnum,
): OpenAPIObject {
  const document = structuredClone(full);
  const used = new Set<string>();

  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of METHODS) {
      const operation = item[method];
      if (!operation) continue;
      const tag = operation.tags?.[0] ?? '';
      const apps = appsOfRoute(tag, path, method) ?? [];
      if (!apps.includes(app)) {
        delete item[method];
        continue;
      }
      const name = nameOn(TAG_ROUTES[tag], app);
      operation.tags = [name];
      used.add(name);
    }
    if (!METHODS.some((method) => item[method])) delete document.paths[path];
  }

  const groups = new Map<string, string>();
  for (const route of Object.values(TAG_ROUTES)) {
    const name = nameOn(route, app);
    if (route.apps.includes(app) && used.has(name) && !groups.has(name)) {
      groups.set(name, route.description);
    }
  }
  const rank = (name: string) => {
    const index = app === CUSTOMER ? CUSTOMER_ORDER.indexOf(name) : -1;
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  document.tags = [...groups]
    .map(([name, description], index) => ({ name, description, index }))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.index - b.index)
    .map(({ name, description }) => ({ name, description }));

  const page = APP_PAGES[app];
  document.info = {
    ...document.info,
    title: page.title,
    description: `${page.intro}\n\n${overviewOf(app)}`,
  };
  pruneSchemas(document);
  return document;
}

/**
 * The page with everything: groups prefixed with their app ("Admin ·
 * Boards", "Customer · My Bookings", ...), admin first, then customer,
 * media partner and shared.
 */
export function allDocument(full: OpenAPIObject): OpenAPIObject {
  const document = structuredClone(full);
  const prefixOf = (apps: DocsAppEnum[]) =>
    apps.length === 1 ? APP_PAGES[apps[0]].label : 'Shared';
  const order: string[] = [];
  const descriptions = new Map<string, string>();

  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of METHODS) {
      const operation = item[method];
      if (!operation) continue;
      const tag = operation.tags?.[0] ?? '';
      const route = TAG_ROUTES[tag];
      if (!route) continue;
      const apps = appsOfRoute(tag, path, method) ?? [];
      const placed = apps.length ? apps : route.apps;
      const label = placed.length === 1 ? nameOn(route, placed[0]) : route.name;
      const name = `${prefixOf(placed)} · ${label}`;
      operation.tags = [name];
      descriptions.set(name, route.description);
    }
  }
  // Group order: TAG_ROUTES order within each prefix; customer groups
  // follow the customer page's order (CUSTOMER_ORDER).
  for (const prefix of ['Admin', 'Customer', 'Media partner', 'Shared']) {
    const names: string[] = [];
    for (const route of Object.values(TAG_ROUTES)) {
      for (const label of [route.name, ...Object.values(route.nameIn ?? {})]) {
        const name = `${prefix} · ${label}`;
        if (descriptions.has(name) && !names.includes(name)) names.push(name);
      }
    }
    if (prefix === 'Customer') {
      const rank = (name: string) => {
        const index = CUSTOMER_ORDER.indexOf(name.slice(prefix.length + 3));
        return index < 0 ? Number.MAX_SAFE_INTEGER : index;
      };
      names.sort((a, b) => rank(a) - rank(b));
    }
    order.push(...names);
  }
  document.tags = order.map((name) => ({
    name,
    description: descriptions.get(name),
  }));

  const links = Object.values(APP_PAGES)
    .map((page) => `- **${page.label}:** [/${page.path}](/${page.path})`)
    .join('\n');
  document.info = {
    ...document.info,
    title: 'VAAD API: all routes',
    description: [
      'Every route, grouped by app. Each app also has its own page with only its routes (pick one in the top bar, or open):',
      links,
      '',
      OVERVIEW_SECTIONS.map((section) => section.text).join('\n\n'),
    ].join('\n'),
  };
  return document;
}
