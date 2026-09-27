import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';
import { Callout } from 'fumadocs-ui/components/callout';
import { Card, Cards } from 'fumadocs-ui/components/card';
import { Step, Steps } from 'fumadocs-ui/components/steps';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';
import type { ReactNode } from 'react';
import { FeatureBadge, RoleBadge, StatusBadge } from './badges';
import { Flow } from './flow';
import { RelatedArticles } from './related';
import { Screenshot, Video } from './screenshot';
import { Tab, Tabs } from './tabs';

type Children = { children: ReactNode; title?: string };

/** Something worth knowing. */
function Note({ children, title }: Children) {
  return (
    <Callout type="info" title={title}>
      {children}
    </Callout>
  );
}

/** A faster or better way to do something. */
function Tip({ children, title }: Children) {
  return (
    <Callout type="idea" title={title ?? 'Tip'}>
      {children}
    </Callout>
  );
}

/** Something that can lose data, money or a customer's trust. */
function Warning({ children, title }: Children) {
  return (
    <Callout type="warn" title={title ?? 'Before you continue'}>
      {children}
    </Callout>
  );
}

/**
 * A limit or caveat readers should know about. In the review build this was a
 * "pending product confirmation" box carrying an internal tracking id; the id
 * stays in the source (it maps to docs/WRMS_DOCUMENTATION_AUDIT.md) but is not
 * shown to readers.
 */
function Unverified({ children }: { children: ReactNode; id?: string }) {
  return (
    <Callout type="info" title="Good to know">
      {children}
    </Callout>
  );
}

/** Question-and-answer list. Each item is a native disclosure, usable by keyboard. */
function FAQ({ children }: { children: ReactNode }) {
  return <Accordions type="multiple">{children}</Accordions>;
}

function Question({ q, children }: { q: string; children: ReactNode }) {
  return <Accordion title={q}>{children}</Accordion>;
}

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    Callout,
    Note,
    Tip,
    Warning,
    Unverified,
    Steps,
    Step,
    Tabs,
    Tab,
    Card,
    Cards,
    CardGrid: Cards,
    FAQ,
    Question,
    Screenshot,
    Video,
    Flow,
    RelatedArticles,
    StatusBadge,
    RoleBadge,
    FeatureBadge,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
