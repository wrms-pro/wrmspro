#!/usr/bin/env node
/**
 * Scaffold a blog post.
 *
 *   node scripts/new-post.mjs "What belongs on a workshop invoice"
 *
 * Creates content/blog/<slug>.md with `draft: true`, which keeps it off the
 * site and out of the sitemap until a person removes that line.
 *
 * That gate is the whole design. It is tempting to wire a model directly to
 * this script and publish on a schedule, and it is the one thing that would
 * actively damage the site: Google's scaled content abuse policy targets
 * publishing generated pages at volume without human review, and the penalty
 * applies to the domain rather than the page. A drafting aid that ends in a
 * pull request gets the leverage without the risk.
 *
 * The prompts below are for whoever writes the post -- a person, or a model
 * being asked for a first draft. They are the questions that separate an
 * article worth linking to from one that repeats what is already ranking.
 */

import { writeFile, mkdir, access } from 'fs/promises'
import { join } from 'path'

const title = process.argv.slice(2).join(' ').trim()

if (!title) {
  console.error('Usage: node scripts/new-post.mjs "Post title"')
  process.exit(1)
}

const slug = title
  .toLowerCase()
  .replace(/[^\w\s-]/g, '')
  .trim()
  .replace(/\s+/g, '-')
  .slice(0, 80)

const today = new Date().toISOString().slice(0, 10)
const dir = join(process.cwd(), 'content', 'blog')
const file = join(dir, `${slug}.md`)

const template = `---
title: ${title}
description:
publishedAt: ${today}
author: WRMS Pro
tags:
draft: true
---

<!--
  Before this is worth publishing:

  1. What does this say that the pages already ranking for it do not? If the
     answer is "nothing", the post will not rank and should not exist.
  2. Where does the specific knowledge come from -- a real job, a real
     invoice dispute, a real number? Generic advice reads as generic.
  3. Would a workshop owner send this to another workshop owner? That is the
     only link-building strategy that survives a policy update.
  4. Is every claim about the law, tax or safety checked against a primary
     source, and dated? Wrong compliance advice is worse than none.
  5. Set a description of roughly 70-160 characters. It is what shows in the
     result, and Google rewrites it when it is missing or unhelpful.

  Remove draft: true only once the above are true. Then run:
    node scripts/seo-audit.mjs
-->

##

`

async function main() {
  await mkdir(dir, { recursive: true })
  try {
    await access(file)
    console.error(`Refusing to overwrite: content/blog/${slug}.md already exists`)
    process.exit(1)
  } catch {
    // does not exist, which is what we want
  }
  await writeFile(file, template)
  console.log(`Created content/blog/${slug}.md (draft)`)
  console.log(`It will not appear on the site until draft: true is removed.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
