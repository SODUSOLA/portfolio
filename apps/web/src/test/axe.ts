import axe from 'axe-core';

/**
 * Run axe (the accessibility rule engine Lighthouse uses) on a rendered element and return the
 * problems as readable strings. jsdom draws nothing, so rules that need real layout are turned
 * off: colour contrast is covered by the token check in the README, and the region rule expects
 * a whole page. Everything structural (names, roles, ARIA, headings, landmarks) still runs.
 */
export async function axeViolations(element: Element): Promise<string[]> {
  const results = await axe.run(element, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return results.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(' | ')})`,
  );
}
