import type { MetadataRoute } from "next";
import { SITE_URL, absoluteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        disallow: [
          // Per-customer documents. These URLs carry a specific person's
          // invoice, quote or vehicle history behind an unguessable token;
          // they are reachable by design and indexable by accident.
          "/share/invoice/",
          "/share/status-report/",
          "/api/public/share/invoice/",
          "/api/public/files/",
          // Sign-in and sign-up have nothing to offer a searcher, and
          // indexing them competes with the pages that do.
          "/auth/",
        ],
      },
    ],
    // Without this a crawler only finds the sitemap if it is submitted in
    // Search Console. Naming it here means anything that reads robots.txt
    // finds it too.
    sitemap: absoluteUrl("/sitemap.xml"),
    host: SITE_URL,
  };
}
