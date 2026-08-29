import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

/**
 * Every audit action the code writes must have a label in every locale.
 *
 * A missing one is not a crash: next-intl returns a placeholder, so the raw
 * key reaches the dashboard and the console fills with MISSING_MESSAGE. That
 * is exactly how `scheduled_message.create` shipped, so this closes the gap
 * rather than the individual keys.
 */
const ROOT = process.cwd();
const LOCALES = fs
  .readdirSync(path.join(ROOT, "messages"))
  .filter((d) => fs.statSync(path.join(ROOT, "messages", d)).isDirectory());

/** Audit actions are namespaced with a dot or an underscore; bare words in the
 *  `action:` position belong to permissions, API payloads and test fixtures.
 *
 *  Both quote styles. This matched only double quotes until now, and the
 *  project's own formatter prefers single -- so the scan was blind to 73 of the
 *  ~122 actions the code emits, including every vehicle, customer, quote,
 *  inventory and tire-hotel event. A test whose whole purpose is "no action
 *  ships without a label" was checking two fifths of them. */
function emittedActions(): string[] {
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && entry.name !== "__tests__") walk(full);
      } else if (/\.tsx?$/.test(entry.name)) {
        const src = fs.readFileSync(full, "utf-8");
        // Every quoted dotted string on the rest of the line, not just one
        // sitting immediately after the colon. `action: x ? "a.grant" :
        // "a.revoke"` matched neither branch before, so an action chosen by a
        // ternary was invisible to a check that exists to catch exactly that.
        for (const line of src.matchAll(/action:([^\n]*)/g)) {
          for (const m of line[1].matchAll(/["']([a-zA-Z][\w]*\.[\w.]+)["']/g)) {
            found.add(m[1]);
          }
        }
      }
    }
  };
  walk(path.join(ROOT, "src"));
  return [...found].sort();
}

/**
 * Platform-level events, which are never rendered and so need no label.
 *
 * They are written by `withSuperAdmin` with no organisation, and `logAudit`
 * stores an empty organisationId as NULL. Both readers of the table --
 * `auditActions` and the backup export -- filter by `organizationId`, so a
 * NULL-organisation row reaches neither. Nothing renders them, which is the
 * whole premise of the check below: a missing label matters because the raw
 * key reaches the dashboard.
 *
 * They are recorded so the operator can answer "who deleted this workshop's
 * organisation?" from the database, which is where a platform question is
 * answered.
 *
 * If an admin audit view is ever built, these five need labels in every
 * locale, and this exemption has to go with it.
 */
const PLATFORM_ONLY = new Set([
  "admin.user.delete",
  "admin.organization.delete",
  "admin.superAdmin.grant",
  "admin.superAdmin.revoke",
  "admin.systemSettings.update",
]);

const ACTIONS = emittedActions().filter((a) => !PLATFORM_ONLY.has(a));

/** Guards the exemption itself: an entry naming an action nobody emits is dead. */
const EMITTED = new Set(emittedActions());

describe("audit action labels", () => {
  it("finds the audit actions the code emits", () => {
    expect(ACTIONS.length).toBeGreaterThan(110);
    expect(ACTIONS).toContain("inspection.create");
  });

  it("every exempted action is still emitted somewhere", () => {
    const stale = [...PLATFORM_ONLY].filter((a) => !EMITTED.has(a));
    expect(
      stale,
      "PLATFORM_ONLY names an action the code no longer writes; delete the entry"
    ).toEqual([]);
  });

  it("no exempted action is written with an organisation", () => {
    // The exemption rests on these never reaching a tenant's audit screen.
    // withSuperAdmin is the only wrapper that logs without an organisation, so
    // they have to come from there.
    const superAdminSources = fs
      .readdirSync(path.join(ROOT, "src/features/admin/Actions"))
      .filter((f) => f.endsWith(".ts"))
      .map((f) => fs.readFileSync(path.join(ROOT, "src/features/admin/Actions", f), "utf-8"))
      .join(String.fromCharCode(10));
    for (const action of PLATFORM_ONLY) {
      expect(
        superAdminSources,
        `${action} is exempted as platform-level but is not emitted from a super-admin action`
      ).toContain(action);
    }
  });

  it.each(LOCALES)("%s has a label for every emitted action", (locale) => {
    const actions = JSON.parse(
      fs.readFileSync(path.join(ROOT, "messages", locale, "audit.json"), "utf-8")
    ).actions as Record<string, string>;

    const missing = ACTIONS.filter((a) => !(a.replaceAll(".", "_") in actions));
    expect(missing, `missing in ${locale}: ${missing.join(", ")}`).toEqual([]);
  });

  it("keeps every locale on the same set of action keys as English", () => {
    const keysFor = (locale: string) =>
      Object.keys(
        JSON.parse(
          fs.readFileSync(path.join(ROOT, "messages", locale, "audit.json"), "utf-8")
        ).actions
      ).sort();
    const en = keysFor("en");
    for (const locale of LOCALES) {
      expect(keysFor(locale), `${locale} drifted from en`).toEqual(en);
    }
  });
});
