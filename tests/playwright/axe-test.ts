import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * Automated axe checks for routes that render without a signed-in session.
 * Authenticated pages still need a manual keyboard/NVDA pass and an axe run
 * with a real session (see docs/PERF_A11Y_REPORT.md); never treat this suite
 * as covering signed-in screens.
 */
const PUBLIC_ROUTES = [
  "/",
  "/sign-in",
  "/sign-up",
  "/reset",
  "/privacy",
  "/terms",
];

test.describe("accessibility axe checks (public routes)", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`no WCAG A/AA violations: ${route}`, async ({ page }) => {
      await page.goto(route, { waitUntil: "networkidle" });

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "section508"])
        .analyze();

      expect(
        results.violations,
        `Axe violations on ${route}: ${results.violations
          .map((violation) => violation.id)
          .join(", ")}`,
      ).toEqual([]);
    });
  }
});
