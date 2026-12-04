-- One-time safe cleanup removing legacy seeded blog post slugs so automated
-- daily publishing starts cleanly without erasing customer or workshop data.

DELETE FROM "blog_tags_on_posts"
WHERE "postId" IN (
  SELECT "id" FROM "blog_posts"
  WHERE "slug" IN (
    'grow-your-auto-repair-business-with-modern-workshop-software',
    '5-ways-australian-workshops-cut-turnaround-time',
    'navigating-australian-consumer-law-statutory-warranties',
    'top-5-preventative-maintenance-checks-sydney',
    'modern-turbocharged-engines-synthetic-oil',
    'australian-consumer-law-and-mechanic-warranties',
    'how-to-reduce-workshop-turnaround-time-with-digital-work-orders',
    'the-complete-guide-to-digital-vehicle-inspections-and-customer-trust',
    'understanding-australian-consumer-law-acl-for-independent-mechanics',
    'what-belongs-on-a-workshop-invoice'
  )
);

DELETE FROM "blog_posts"
WHERE "slug" IN (
  'grow-your-auto-repair-business-with-modern-workshop-software',
  '5-ways-australian-workshops-cut-turnaround-time',
  'navigating-australian-consumer-law-statutory-warranties',
  'top-5-preventative-maintenance-checks-sydney',
  'modern-turbocharged-engines-synthetic-oil',
  'australian-consumer-law-and-mechanic-warranties',
  'how-to-reduce-workshop-turnaround-time-with-digital-work-orders',
  'the-complete-guide-to-digital-vehicle-inspections-and-customer-trust',
  'understanding-australian-consumer-law-acl-for-independent-mechanics',
  'what-belongs-on-a-workshop-invoice'
);
