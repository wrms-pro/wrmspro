import { Tabs as BaseTabs, TabsContent, TabsList, TabsTrigger } from 'fumadocs-ui/components/tabs';
import type { ReactNode } from 'react';

/**
 * Tabs for MDX: `<Tabs items={['A b c', …]}>` with `<Tab value="A b c">`.
 *
 * Wraps Fumadocs' tabs in "advanced" mode so tab values are proper slugs.
 * Fumadocs' simple mode escapes only the first space in a label, which leaves
 * spaces in the generated `aria-controls` id and fails the ARIA validity
 * check for any multi-word tab label.
 */
function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function Tabs({ items, children }: { items: string[]; children: ReactNode }) {
  return (
    <BaseTabs defaultValue={slug(items[0] ?? '')}>
      <TabsList>
        {items.map((item) => (
          <TabsTrigger key={item} value={slug(item)}>
            {item}
          </TabsTrigger>
        ))}
      </TabsList>
      {children}
    </BaseTabs>
  );
}

export function Tab({ value, children }: { value: string; children: ReactNode }) {
  return <TabsContent value={slug(value)}>{children}</TabsContent>;
}
