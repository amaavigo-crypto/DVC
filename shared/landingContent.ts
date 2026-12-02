/**
 * Every piece of text on the public landing site, in one place.
 *
 * - `DEFAULT_TEXT` holds the wording that ships with the app. A platform administrator can override any
 *   entry from the "Landing page" screen; an empty override means "use this default".
 * - `FIELDS` lists the entries in the order the admin screen shows them, grouped by page and section.
 * - `SEO_DEFAULTS` holds the search-engine title, description and share-preview text for each page.
 *
 * Pure TypeScript (no React, no Node imports) so the browser, the server and the admin screen can all use it.
 *
 * Text conventions:
 *   *word*   shows the word in the highlight colour (the coloured words in headlines)
 *   {year}   is replaced by the current year
 *   {rotor}  in the home headline marks where the rotating word goes
 */

export interface ContentField {
  key: string;
  page: string;
  section: string;
  label: string;
  multiline: boolean;
}

export interface LandingPageDef {
  id: string;
  label: string;
  /** Public path of the page (absent for groups that appear on several pages). */
  path?: string;
  note?: string;
}

export interface SeoFields {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  noindex: boolean;
}

export interface LandingOverrides {
  text: Record<string, string>;
  seo: Record<string, Partial<SeoFields>>;
  updatedAt?: string;
  updatedBy?: string;
}

export const EMPTY_OVERRIDES: LandingOverrides = { text: {}, seo: {} };

export const SITE_NAME = 'Amaavigo Document Version Control';

// --------------------------------------------------------------------------------------------------------
// Registry
// --------------------------------------------------------------------------------------------------------

export const DEFAULT_TEXT: Record<string, string> = {};
export const FIELDS: ContentField[] = [];

function f(page: string, section: string, key: string, label: string, value: string, multiline?: boolean) {
  if (key in DEFAULT_TEXT) throw new Error(`Duplicate landing content key: ${key}`);
  DEFAULT_TEXT[key] = value;
  FIELDS.push({ key, page, section, label, multiline: multiline ?? value.length > 60 });
}

/** Registers `title` and `text` for each pair, as `<prefix>.<n>.title` / `<prefix>.<n>.text`. */
function cards(page: string, section: string, prefix: string, label: string, items: [string, string][]) {
  items.forEach(([title, text], i) => {
    f(page, section, `${prefix}.${i + 1}.title`, `${label} ${i + 1}: heading`, title);
    f(page, section, `${prefix}.${i + 1}.text`, `${label} ${i + 1}: text`, text);
  });
}

// Site-wide: top strip, menu, footer and the closing call-to-action band
f('site', 'Top strip', 'site.strip.text', 'Announcement text', 'Every policy, every version, every acknowledgement in one place.');
f('site', 'Top strip', 'site.strip.link', 'Link text', 'See how it works');
f('site', 'Menu', 'site.nav.features', 'Features', 'Features', false);
f('site', 'Menu', 'site.nav.security', 'Security', 'Security', false);
f('site', 'Menu', 'site.nav.how', 'How it works', 'How it works', false);
f('site', 'Menu', 'site.nav.pricing', 'Pricing', 'Pricing', false);
f('site', 'Menu', 'site.nav.signin', 'Sign in button', 'Sign in', false);
f('site', 'Menu', 'site.nav.getstarted', 'Get started button', 'Get started', false);
f('site', 'Call-to-action band (bottom of most pages)', 'site.cta.kicker', 'Small label', 'GET STARTED');
f('site', 'Call-to-action band (bottom of most pages)', 'site.cta.title', 'Heading', 'Know who has read *what*, and which version.');
f('site', 'Call-to-action band (bottom of most pages)', 'site.cta.text', 'Text', 'Bring your policies and documents under version control, with reviews, acknowledgements and a full audit trail.');
f('site', 'Call-to-action band (bottom of most pages)', 'site.cta.primary', 'First button', 'Sign in', false);
f('site', 'Call-to-action band (bottom of most pages)', 'site.cta.secondary', 'Second button', 'See the features', false);
f('site', 'Footer', 'site.footer.tagline', 'Tagline', 'Document version control for policies, procedures and anything your people must read and acknowledge.');
f('site', 'Footer', 'site.footer.platform', 'Column heading', 'Product', false);
f('site', 'Footer', 'site.footer.signin', 'Sign-in button', 'Sign in', false);
f('site', 'Footer', 'site.footer.copyright', 'Copyright line ({year} is the current year)', '© {year} Amaavigo. All rights reserved.', false);

// Home
f('home', 'Top banner', 'home.hero.eyebrow', 'Small label above the headline', 'DOCUMENT VERSION CONTROL');
f('home', 'Top banner', 'home.hero.title', 'Headline ({rotor} is where the rotating word goes)', 'Policies that are always *current*, always {rotor}');
f('home', 'Top banner', 'home.hero.rotor', 'Rotating words (comma separated)', 'reviewed, acknowledged, traceable, compliant');
f('home', 'Top banner', 'home.hero.text', 'Intro paragraph', 'Draft, review, approve and publish documents with a full version history. Employees acknowledge each version and you see exactly who has and has not.');
f('home', 'Top banner', 'home.hero.primary', 'First button', 'Sign in', false);
f('home', 'Top banner', 'home.hero.secondary', 'Second button', 'See the features', false);
f('home', 'Top banner', 'home.hero.proof1', 'Tick line 1', 'Version history for every document', false);
f('home', 'Top banner', 'home.hero.proof2', 'Tick line 2', 'Acknowledgement tracking', false);
f('home', 'Top banner', 'home.hero.proof3', 'Tick line 3', 'Complete audit trail', false);
f('home', 'Why', 'home.why.kicker', 'Small label', 'WHY IT MATTERS');
f('home', 'Why', 'home.why.title', 'Heading', 'One source of truth for *every* document');
f('home', 'Why', 'home.why.text', 'Text', 'Stop chasing email threads and shared drives. Everything people must read lives here, with its history.');
cards('home', 'Why', 'home.why', 'Card', [
  ['Versions you can trust', 'Every change is a new version with its own number, author and approval. Older versions stay on record.'],
  ['Reviews that move', 'Creators send versions to reviewers, who approve or send them back with comments. Nothing goes live unreviewed.'],
  ['Proof of acknowledgement', 'See who has read and acknowledged the current version, who is overdue, and nudge them from one screen.'],
  ['Ready for audit', 'Every action is written to an audit log, so you can show what changed, when and who approved it.'],
]);
f('home', 'Security', 'home.security.kicker', 'Small label', 'SECURITY');
f('home', 'Security', 'home.security.title', 'Heading', 'Each company sees only *its own* documents');
f('home', 'Security', 'home.security.text', 'Text', 'Companies are kept apart, access follows roles, and files are private and served through signed links.');
f('home', 'Security', 'home.security.link', 'Link text', 'Read about security', false);
f('home', 'How it works', 'home.how.kicker', 'Small label', 'HOW IT WORKS');
f('home', 'How it works', 'home.how.title', 'Heading', 'From draft to *acknowledged* in four steps');
cards('home', 'How it works', 'home.how', 'Step', [
  ['Draft', 'A creator uploads a document or writes a new version and describes what changed.'],
  ['Review', 'Reviewers compare it with the previous version, then approve it or send it back.'],
  ['Publish', 'Approved versions go live and the people who must read them are notified.'],
  ['Acknowledge', 'Employees read and acknowledge. You track completion and chase the rest.'],
]);
f('home', 'Questions', 'home.faq.kicker', 'Small label', 'QUESTIONS');
f('home', 'Questions', 'home.faq.title', 'Heading', 'Good to *know*');

// Features
f('features', 'Top banner', 'features.hero.kicker', 'Small label', 'FEATURES');
f('features', 'Top banner', 'features.hero.title', 'Heading', 'Everything you need to run *policy governance*');
f('features', 'Top banner', 'features.hero.text', 'Intro paragraph', 'Creators, reviewers and employees each get a portal built for their part of the job.');
cards('features', 'Feature cards', 'features.card', 'Card', [
  ['Version history', 'Numbered versions with change notes and a side-by-side comparison against the previous one.'],
  ['Review and approval', 'A review queue for approvers, with send-back comments and a clear status on every version.'],
  ['Acknowledgements', 'Employees acknowledge the current version. Reminders and overdue lists keep completion high.'],
  ['Compliance tracking', 'See completion by document, department and person, with exports for audits.'],
  ['Policy suggestions', 'Employees suggest improvements to a policy and the owners can accept or decline them.'],
  ['Audit trail', 'Who created, reviewed, published or deleted what, and when, in one filterable log.'],
]);

// Security
f('security', 'Top banner', 'security.hero.kicker', 'Small label', 'SECURITY');
f('security', 'Top banner', 'security.hero.title', 'Heading', 'Your documents, *handled carefully*');
f('security', 'Top banner', 'security.hero.text', 'Intro paragraph', 'Access is limited by company and role, files are private, and important actions are recorded.');
cards('security', 'Points', 'security.point', 'Point', [
  ['Companies kept apart', 'Every record belongs to one company and every request is checked against it on the server.'],
  ['Role-based access', 'Creators, reviewers and employees only see what their role allows. Admins can build custom roles.'],
  ['Private files', 'Uploaded files are not public. They are served through short-lived signed links.'],
  ['A record of decisions', 'Approvals, changes and acknowledgements are logged and cannot be quietly edited away.'],
]);

// How it works
f('how', 'Top banner', 'how.hero.kicker', 'Small label', 'HOW IT WORKS');
f('how', 'Top banner', 'how.hero.title', 'Heading', 'Set up in an *afternoon*');
f('how', 'Top banner', 'how.hero.text', 'Intro paragraph', 'Sign up, get approved, add your people and publish your first document.');
cards('how', 'Steps', 'how.step', 'Step', [
  ['Set up your company', 'Sign up with your work email. A platform administrator approves your company.'],
  ['Add people and roles', 'Invite creators, reviewers and employees, and group them into departments.'],
  ['Publish documents', 'Upload documents, route them for review and publish the approved version.'],
  ['Track acknowledgements', 'Watch completion in real time and follow up with the people who are behind.'],
]);
f('how', 'Questions', 'how.faq.kicker', 'Small label', 'QUESTIONS');
f('how', 'Questions', 'how.faq.title', 'Heading', 'Common *questions*');

// Pricing
f('pricing', 'Top banner', 'pricing.hero.kicker', 'Small label', 'PRICING');
f('pricing', 'Top banner', 'pricing.hero.title', 'Heading', 'Simple, *per-user* pricing');
f('pricing', 'Top banner', 'pricing.hero.text', 'Intro paragraph', 'Pick the number of users you need and how often you want to pay.');
f('pricing', 'Plans', 'pricing.popular', 'Tag on the popular plan', 'Most popular', false);
f('pricing', 'Plans', 'pricing.per', 'Text after the price', 'per user a month', false);
f('pricing', 'Plans', 'pricing.button', 'Plan button', 'Get started', false);
f('pricing', 'Plans', 'pricing.note', 'Note under the plans', 'Prices are in Indian rupees. GST is added on the invoice.');

// Questions and answers
const FAQ: [string, string][] = [
  ['Who is it for?', 'Any company that needs people to read and acknowledge policies, procedures or other controlled documents, and needs proof that they did.'],
  ['Can we keep our existing documents?', 'Yes. Upload them as version one and carry on from there. Later versions are tracked against it.'],
  ['What happens to old versions?', 'They stay on record and can be compared, but employees are only asked to acknowledge the current version.'],
  ['Can employees suggest changes?', 'Yes. Any employee can suggest a change to a policy and the owners decide what to do with it.'],
  ['How do you keep our data separate?', 'Each company has its own records and every request is checked against the company on the server, so one company can never see another.'],
];
FAQ.forEach(([q, a], i) => {
  f('faq', 'Questions and answers', `faq.${i + 1}.q`, `Question ${i + 1}`, q, false);
  f('faq', 'Questions and answers', `faq.${i + 1}.a`, `Answer ${i + 1}`, a);
});
export const FAQ_COUNT = FAQ.length;

// --------------------------------------------------------------------------------------------------------
// Pages (the list the admin screen shows) and search-engine text
// --------------------------------------------------------------------------------------------------------

export const PAGES: LandingPageDef[] = [
  { id: 'site', label: 'Menu, strip, footer, call-to-action', note: 'Menu, top strip, footer and the closing call-to-action band. Shown on every page.' },
  { id: 'home', label: 'Home', path: '/' },
  { id: 'features', label: 'Features', path: '/features' },
  { id: 'security', label: 'Security', path: '/security' },
  { id: 'how', label: 'How it works', path: '/how-it-works' },
  { id: 'pricing', label: 'Pricing', path: '/pricing', note: 'Appears on the site only once a plan is published under Plans & billing, where the plans and prices are set.' },
  { id: 'faq', label: 'Questions and answers', note: 'Shown on Home and How it works.' },
];

/** Pages that have their own address and therefore their own search-engine fields. */
export const SEO_PAGES = PAGES.filter((p) => p.path);

const seo = (title: string, description: string, ogTitle: string, ogDescription: string): SeoFields => ({ title, description, ogTitle, ogDescription, ogImage: '', noindex: false });

export const SEO_DEFAULTS: Record<string, SeoFields> = {
  home: seo(
    'Document Version Control | Amaavigo',
    'Draft, review, approve and publish policies with full version history, track employee acknowledgements and keep an audit trail of every change.',
    'Amaavigo Document Version Control',
    'Policies that are always current, reviewed and acknowledged, with a complete audit trail.',
  ),
  features: seo(
    'Features | Amaavigo Document Version Control',
    'Version history, review and approval, acknowledgement tracking, compliance reports, policy suggestions and a full audit trail in one workspace.',
    'Everything for policy governance',
    'Versions, reviews, acknowledgements, compliance tracking and an audit trail.',
  ),
  security: seo(
    'Security and access control | Amaavigo DVC',
    'Each company sees only its own documents. Role-based access, private signed file links and an audit trail of important actions.',
    'Your documents, handled carefully',
    'Access limited by company and role, files kept private and important actions recorded.',
  ),
  'how-it-works': seo(
    'How it works | Amaavigo Document Version Control',
    'Sign up, add your people and roles, publish documents through review, and track who has acknowledged each version. Set up in an afternoon.',
    'Set up in an afternoon',
    'Draft, review, publish and track acknowledgements in four steps.',
  ),
  pricing: seo(
    'Pricing | Amaavigo Document Version Control',
    'See Amaavigo Document Version Control plans and per-user pricing. Prices are in Indian rupees, with GST added on the invoice.',
    'Amaavigo pricing',
    'Simple per-user plans. Choose the users you need and how often you pay.',
  ),
};

/** SEO key for a page id (the SEO map is keyed by page id, with 'how' stored as 'how-it-works'). */
export const seoKeyForPage = (pageId: string) => (pageId === 'how' ? 'how-it-works' : pageId);

export function normalizePath(path: string): string {
  const clean = (path || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
}

/** The SEO key (a key of SEO_DEFAULTS) for a public path, or null if the path is not a landing page. */
export function seoKeyForPath(path: string): string | null {
  const p = normalizePath(path);
  if (p === '/') return 'home';
  if (p === '/features') return 'features';
  if (p === '/security') return 'security';
  if (p === '/how-it-works') return 'how-it-works';
  if (p === '/pricing') return 'pricing';
  return null;
}

/** Every public landing path, for the sitemap. */
export const LANDING_PATHS: string[] = ['/', '/features', '/security', '/how-it-works', '/pricing'];

export function resolveSeo(seoKey: string, overrides: LandingOverrides): SeoFields {
  const base = SEO_DEFAULTS[seoKey] || SEO_DEFAULTS.home;
  const o = overrides.seo?.[seoKey] || {};
  const pick = (k: 'title' | 'description' | 'ogTitle' | 'ogDescription' | 'ogImage') => (typeof o[k] === 'string' && o[k]!.trim() ? o[k]!.trim() : base[k]);
  return {
    title: pick('title'),
    description: pick('description'),
    ogTitle: pick('ogTitle'),
    ogDescription: pick('ogDescription'),
    ogImage: pick('ogImage'),
    noindex: typeof o.noindex === 'boolean' ? o.noindex : base.noindex,
  };
}

// --------------------------------------------------------------------------------------------------------
// Validation (used by the server before saving)
// --------------------------------------------------------------------------------------------------------

export const MAX_TEXT_LENGTH = 2000;

const clean = (v: unknown, max: number) =>
  String(v ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);

/**
 * Keeps only known keys, trims values, drops entries that equal the default or are empty, and enforces length limits.
 * Returns what to store: only real differences from the defaults.
 */
export function sanitizeOverrides(input: any): LandingOverrides {
  const out: LandingOverrides = { text: {}, seo: {} };
  const text = input && typeof input.text === 'object' && input.text ? input.text : {};
  for (const key of Object.keys(DEFAULT_TEXT)) {
    if (!(key in text)) continue;
    const v = clean(text[key], MAX_TEXT_LENGTH);
    if (v && v !== DEFAULT_TEXT[key]) out.text[key] = v;
  }
  const seo = input && typeof input.seo === 'object' && input.seo ? input.seo : {};
  for (const seoKey of Object.keys(SEO_DEFAULTS)) {
    const o = seo[seoKey];
    if (!o || typeof o !== 'object') continue;
    const base = SEO_DEFAULTS[seoKey];
    const kept: Partial<SeoFields> = {};
    for (const [k, max] of [['title', 200], ['description', 400], ['ogTitle', 200], ['ogDescription', 400], ['ogImage', 500]] as const) {
      const v = clean(o[k], max);
      if (v && v !== base[k]) kept[k] = v;
    }
    if (kept.ogImage && !/^https?:\/\//i.test(kept.ogImage) && !kept.ogImage.startsWith('/')) delete kept.ogImage;
    if (typeof o.noindex === 'boolean' && o.noindex !== base.noindex) kept.noindex = o.noindex;
    if (Object.keys(kept).length) out.seo[seoKey] = kept;
  }
  return out;
}

// --------------------------------------------------------------------------------------------------------
// Reading text
// --------------------------------------------------------------------------------------------------------

export function textFor(key: string, overrides: LandingOverrides | undefined, vars?: Record<string, string>): string {
  const o = overrides?.text?.[key];
  let value = typeof o === 'string' && o.trim() ? o : DEFAULT_TEXT[key] ?? '';
  if (vars) for (const [k, v] of Object.entries(vars)) value = value.split(`{${k}}`).join(v);
  return value;
}

/** Splits `Some *highlighted* words` into plain and highlighted pieces. */
export function splitHighlights(text: string): { text: string; hl: boolean }[] {
  const parts: { text: string; hl: boolean }[] = [];
  const re = /\*([^*]+)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), hl: false });
    parts.push({ text: m[1], hl: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), hl: false });
  return parts;
}

/** The same text with the highlight marks removed (for titles, descriptions and alt text). */
export const stripHighlights = (text: string) => text.replace(/\*([^*]+)\*/g, '$1');
