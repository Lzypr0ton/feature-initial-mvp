import { chromium, type Browser } from 'playwright';
import axe from 'axe-core';
import { runRules } from '@gigw/rules';
import type { ScanResult, RuleResult, AuditContext } from '@gigw/shared';
import { validateTarget } from './security.js';
import { extractionScript } from './extract.js';

let browser: Browser | undefined;
const timeout = Number(process.env.SCAN_TIMEOUT || 30000);
const axeSeverity = (impact: string | null | undefined): RuleResult['severity'] => ({ minor: 'LOW', moderate: 'MEDIUM', serious: 'HIGH', critical: 'CRITICAL' }[impact || ''] as RuleResult['severity'] || 'MEDIUM');
async function getBrowser() { return browser ??= await chromium.launch({ headless: true }); }

const quality = (c: AuditContext): RuleResult[] => {
  const r = (id: string, status: RuleResult['status'], severity: RuleResult['severity'], message: string, recommendation: string, evidence: RuleResult['evidence'] = []) => ({ ruleId: id, status, severity, message, recommendation, evidence });
  const d = c.document, duplicate = d.ids.filter((x, i, a) => a.indexOf(x) !== i);
  const results = [
    r('QUALITY-DUPLICATE-ID', duplicate.length ? 'FAIL' : 'PASS', 'HIGH', duplicate.length ? `Duplicate IDs: ${[...new Set(duplicate)].join(', ')}` : 'No duplicate IDs detected.', 'Use unique id values.', duplicate.map(x => ({ url: c.url, selector: '#' + x, element: '', message: 'Duplicate id.' }))),
    r('QUALITY-META-DESCRIPTION', d.metaDescription ? 'PASS' : 'WARNING', 'LOW', d.metaDescription ? 'Meta description is present.' : 'Meta description is absent.', 'Add a concise meta description.'),
    r('QUALITY-VIEWPORT', d.viewport ? 'PASS' : 'WARNING', 'MEDIUM', d.viewport ? 'Viewport meta tag is present.' : 'Viewport meta tag is absent.', 'Add a responsive viewport meta tag.'),
    r('QUALITY-IFRAME-TITLE', d.iframes.every(x => x.title) ? 'PASS' : 'FAIL', 'MEDIUM', d.iframes.every(x => x.title) ? 'All iframes have titles.' : 'One or more iframes have no title.', 'Give every iframe a meaningful title.', d.iframes.filter(x => !x.title).map(x => ({ url: c.url, selector: x.selector, element: x.html, message: 'Iframe title missing.' }))),
    r('QUALITY-PDF-MANUAL', d.pdfLinks.length ? 'MANUAL' : 'NOT_APPLICABLE', 'INFO', d.pdfLinks.length ? `${d.pdfLinks.length} PDF link(s) detected; document accessibility needs manual verification.` : 'No PDF links detected.', 'Review each PDF using an accessible-PDF testing process.'),
    r('SECURITY-HTTPS', c.url.startsWith('https:') ? 'PASS' : 'WARNING', 'HIGH', c.url.startsWith('https:') ? 'Target uses HTTPS.' : 'Target does not use HTTPS.', 'Serve the website over HTTPS.'),
    r('SECURITY-HEADERS', ['content-security-policy', 'x-content-type-options', 'referrer-policy'].every(h => c.headers[h]) ? 'PASS' : 'WARNING', 'MEDIUM', 'Security headers were evaluated.', 'Configure CSP, X-Content-Type-Options and Referrer-Policy as appropriate.')
  ];
  if (c.status >= 400) results.unshift(r('SECURITY-HTTP-STATUS', 'WARNING', 'HIGH', 'Target returned HTTP ' + c.status + '. The server may restrict automated access or return an error page.', 'Verify the response and check whether the target allows authorised automated scanning.', [{ url: c.url, message: 'HTTP response status: ' + c.status + '.' }]));
  return results;
};

export async function scan(urlInput: string): Promise<ScanResult> {
  const id = crypto.randomUUID(), createdAt = new Date().toISOString();
  try {
    const url = await validateTarget(urlInput), b = await getBrowser();
    const ctx = await b.newContext({ ignoreHTTPSErrors: false, javaScriptEnabled: true, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(timeout);
    const errors: string[] = [];
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    // Many production sites keep analytics, polling, or websocket requests open,
    // so `networkidle` may never occur. A rendered DOM is available after
    // DOMContentLoaded; network idle is only a short, best-effort settling step.
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
    if (!response) throw new Error('No HTTP response received.');
    await page.waitForLoadState('networkidle', { timeout: Math.min(timeout, 5000) }).catch(() => undefined);
    const html = await page.content();
    const document = await page.evaluate(extractionScript) as AuditContext['document'];
    await page.addScriptTag({ content: axe.source });
    // Do not serialise a TypeScript callback into the page: it can capture the
    // server-side `document` value and esbuild's unavailable `__name` helper.
    const axeResults = await page.evaluate(`(async () => window.axe.run(window.document, { resultTypes: ['violations', 'incomplete', 'passes'] }))()`) as axe.AxeResults;
    const headers = Object.fromEntries(Object.entries(response.headers()).map(([k, v]) => [k.toLowerCase(), v]));
    const context: AuditContext = { url: page.url(), html, document, headers, status: response.status() };
    const ruleResults = [...await runRules(context), ...quality(context)];
    for (const v of axeResults.violations) ruleResults.push({ ruleId: `AXE-${v.id}`, status: 'FAIL', severity: axeSeverity(v.impact), message: v.help, recommendation: v.helpUrl, evidence: v.nodes.map((n: axe.NodeResult) => ({ url: page.url(), selector: n.target.join(', '), element: n.html, message: n.failureSummary || v.description })) });
    await ctx.close();
    const counts = { passed: 0, failed: 0, warnings: 0, manual: 0, errors: 0 };
    for (const x of ruleResults) { if (x.status === 'PASS') counts.passed++; if (x.status === 'FAIL') counts.failed++; if (x.status === 'WARNING') counts.warnings++; if (x.status === 'MANUAL') counts.manual++; if (x.status === 'ERROR') counts.errors++; }
    return { id, status: 'complete', url, createdAt, completedAt: new Date().toISOString(), summary: { ...counts, automatedPassRate: counts.passed + counts.failed ? Math.round(counts.passed / (counts.passed + counts.failed) * 100) : null }, ruleResults, axe: axeResults, limitations: ['Automated assessment — not an official GIGW/STQC certification.', 'Keyboard interaction, visual focus, content correctness and policy/governance evidence require human review.', ...errors.map(x => 'Console error: ' + x)] };
  } catch (e) {
    return { id, status: 'error', url: urlInput, createdAt, limitations: ['No assessment was completed.'], error: e instanceof Error ? e.message : 'Unknown scan error' };
  }
}
