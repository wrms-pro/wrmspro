/** Top-level documentation sections, in navigation order. */
export const SECTIONS = [
  { slug: 'getting-started', title: 'Getting Started' },
  { slug: 'workshop', title: 'Workshop Operations' },
  { slug: 'inventory', title: 'Inventory' },
  { slug: 'billing', title: 'Quotes & Billing' },
  { slug: 'customer-experience', title: 'Customer Experience' },
  { slug: 'administration', title: 'Administration' },
  { slug: 'tutorials', title: 'Tutorials' },
  { slug: 'troubleshooting', title: 'Troubleshooting' },
  { slug: 'developer', title: 'Developer' },
  { slug: 'resources', title: 'Resources' },
] as const;

export type Section = (typeof SECTIONS)[number];

export function sectionOf(url: string): Section | undefined {
  const slug = url.replace(/^\/docs\/?/, '').split('/')[0];
  return SECTIONS.find((s) => s.slug === slug);
}
