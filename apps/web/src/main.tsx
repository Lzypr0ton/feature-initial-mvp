import { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Finding = {
  ruleId: string;
  status: string;
  severity: string;
  message: string;
  recommendation: string;
  evidence: { url?: string; selector?: string; element?: string; message: string }[];
};
type Result = {
  id: string;
  status: string;
  url: string;
  createdAt?: string;
  completedAt?: string;
  error?: string;
  summary?: { passed: number; failed: number; warnings: number; manual: number; errors: number; automatedPassRate: number | null };
  ruleResults?: Finding[];
  aiSummary?: { text: string; generatedAt: string; model: string };
  checklist?: ChecklistState;
  limitations: string[];
};
type HistoryItem = Pick<Result, 'id' | 'url' | 'status' | 'createdAt' | 'completedAt' | 'summary' | 'aiSummary'> & { findingCount: number };
type View = 'overview' | 'findings' | 'checklist' | 'history';
type Filter = 'ALL' | 'FAIL' | 'WARNING' | 'MANUAL' | 'PASS';
type ChecklistState = Record<string, { checked: boolean; note: string }>;
type Theme = 'light' | 'dark';

const api = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:3001' : '');
const checklistKey = 'gigw-insights-manual-checklist-v1';
const checklistGroups = [
  {
    title: 'Keyboard and interaction',
    description: 'Check the page with a keyboard and assistive technology where available.',
    items: [
      { id: 'keyboard-access', title: 'Complete key actions using a keyboard', guidance: 'Use Tab, Shift+Tab, Enter, Space, and arrow keys where appropriate. Check that no task requires a pointer.' },
      { id: 'focus-visible', title: 'Focus is visible and follows a sensible order', guidance: 'Follow the focus indicator through the page. Confirm it is visible, logical, and not hidden behind sticky content.' },
      { id: 'skip-navigation', title: 'Repeated navigation can be bypassed', guidance: 'Check for a working skip link or another direct way to reach the main content.' },
      { id: 'controls-purpose', title: 'Controls have clear names and instructions', guidance: 'Review form labels, button names, validation messages, and instructions with a screen reader.' },
    ],
  },
  {
    title: 'Content and accessibility',
    description: 'Review meaning and context that an automated scan cannot reliably determine.',
    items: [
      { id: 'alt-context', title: 'Alternative text describes each image’s purpose', guidance: 'Check informative, decorative, and functional images in context. Confirm alt text is useful and not redundant.' },
      { id: 'content-language', title: 'Language changes and plain-language content are clear', guidance: 'Confirm page language metadata matches the main content and mark language changes where needed.' },
      { id: 'headings-links', title: 'Headings and links make sense out of context', guidance: 'Review heading structure and link text using a screen reader or by scanning the page outline.' },
      { id: 'content-accuracy', title: 'Content, dates, and contact details are accurate', guidance: 'Confirm information is current, understandable, and consistent with the responsible department.' },
    ],
  },
  {
    title: 'Governance and documents',
    description: 'Verify organisational evidence and documents with the responsible team.',
    items: [
      { id: 'policy-evidence', title: 'Required policies and governance evidence are available', guidance: 'Verify ownership, approvals, review procedures, privacy/security policies, and other applicable records.' },
      { id: 'pdf-review', title: 'Linked documents are accessible and current', guidance: 'Review PDF structure, reading order, tags, language, text alternatives, and version/date.' },
      { id: 'human-testing', title: 'Representative users and assistive technologies have been considered', guidance: 'Record manual testing performed, test environment, known issues, and follow-up actions.' },
    ],
  },
];
const checklistItems = checklistGroups.flatMap(group => group.items);

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    overview: 'M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z',
    findings: 'M4 5h16 M4 12h16 M4 19h10 M2 5h.01 M2 12h.01 M2 19h.01',
    checklist: 'M9 6h11 M9 12h11 M9 18h11 M3 6l1 1 2-2 M3 12l1 1 2-2 M3 18l1 1 2-2',
    history: 'M3 12a9 9 0 1 0 2.64-6.36L3 8 M3 3v5h5 M12 7v5l3 2',
    scan: 'M4 7V4h3 M17 4h3v3 M20 17v3h-3 M7 20H4v-3 M8 12h8 M12 8v8',
    info: 'M12 11v5 M12 8h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name] ?? paths.overview} /></svg>;
}

function statusLabel(status: string) {
  return status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
}

function StatusBadge({ status }: { status: string }) {
  const icons: Record<string, string> = { PASS: '✓', FAIL: '×', WARNING: '!', MANUAL: '◷', ERROR: '!', NOT_APPLICABLE: '–' };
  return <span className={`badge status-badge status-${status.toLowerCase()}`}><span aria-hidden="true">{icons[status] ?? '•'}</span>{statusLabel(status)}</span>;
}

function SeverityBadge({ severity }: { severity: string }) {
  const icons: Record<string, string> = { CRITICAL: '▲', HIGH: '▲', MEDIUM: '◆', LOW: '●', INFO: 'i' };
  return <span className={`badge severity-badge severity-${severity.toLowerCase()}`}><span aria-hidden="true">{icons[severity] ?? '•'}</span>{statusLabel(severity)}</span>;
}

function useManualChecklist() {
  const [state, setState] = useState<ChecklistState>(() => {
    try {
      const saved = localStorage.getItem(checklistKey);
      return saved ? JSON.parse(saved) as ChecklistState : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try { localStorage.setItem(checklistKey, JSON.stringify(state)); } catch { /* Checklist remains usable for this session. */ }
  }, [state]);
  const update = (id: string, patch: Partial<ChecklistState[string]>) => setState(previous => ({
    ...previous,
    [id]: { checked: previous[id]?.checked ?? false, note: previous[id]?.note ?? '', ...patch },
  }));
  return { state, update, replace: setState };
}

function explanationFor(finding: Finding) {
  const id = finding.ruleId.toUpperCase();
  if (id.includes('IMG') || id.includes('ALT')) return 'People who cannot see an image may rely on its text alternative to understand its content or purpose. Automated checks can detect missing alternatives, but a person must decide whether the description is meaningful in context.';
  if (id.includes('LANG')) return 'Assistive technologies use the declared language to pronounce and process text. A missing or invalid language declaration can make the page harder to understand.';
  if (id.includes('TITLE')) return 'A descriptive page title helps people identify the page in browser tabs, search results, and assistive technology.';
  if (id.includes('DUPLICATE-ID')) return 'Duplicate identifiers can cause labels, fragment links, and assistive technology references to point to the wrong element.';
  if (id.includes('IFRAME')) return 'A descriptive frame title helps people identify the purpose of embedded content before entering it.';
  if (id.includes('PDF')) return 'A PDF link was detected. The scan does not inspect the document’s reading order or accessibility, so it needs a separate review.';
  if (id.includes('HTTPS')) return 'HTTPS protects data exchanged with the site and helps visitors verify that they are using a secure connection.';
  if (id.includes('HEADER')) return 'Security response headers can reduce exposure to common browser-based attacks. Review the recommended headers against the site’s requirements.';
  if (id.startsWith('AXE-')) return 'This accessibility finding may make content or a task harder to perceive or operate, including for people using assistive technology. Review the affected element and test the proposed change in context.';
  return 'This automated check identified a condition that may affect usability, accessibility, or site quality. Review the evidence and recommendation with the page context before making a change.';
}

function exampleFor(finding: Finding) {
  const id = finding.ruleId.toUpperCase();
  if (id.startsWith('AXE-')) return 'Update the affected element according to the linked axe rule guidance, then verify the result with the page content and user task.';
  if (id.includes('A11Y-LANG')) return '<html lang="en">';
  if (id.includes('IMG') || id.includes('ALT')) return '<img src="photo.jpg" alt="Describe the image’s purpose">';
  if (id.includes('TITLE')) return '<title>Descriptive page title</title>';
  if (id.includes('IFRAME')) return '<iframe title="Description of embedded content" src="…"></iframe>';
  if (id.includes('META-DESCRIPTION')) return '<meta name="description" content="A concise page summary">';
  if (id.includes('VIEWPORT')) return '<meta name="viewport" content="width=device-width, initial-scale=1">';
  if (id.includes('DUPLICATE-ID')) return 'Use a unique id value for each element, then update labels and fragment links to match.';
  return finding.recommendation;
}

function recommendationFor(finding: Finding) {
  return finding.ruleId.startsWith('AXE-')
    ? 'Use the linked axe rule guidance to update the affected element, then verify the change in the page context.'
    : finding.recommendation;
}

function referenceFor(finding: Finding) {
  if (finding.ruleId.startsWith('GIGW-')) return { label: 'GIGW 3.0 guidelines', href: 'https://guidelines.india.gov.in/gigw3/' };
  if (finding.ruleId.startsWith('AXE-')) {
    try {
      const url = new URL(finding.recommendation);
      if (url.protocol === 'https:') return { label: 'Open axe rule guidance', href: url.href };
    } catch { /* Fall back to the general accessibility reference. */ }
    return { label: 'W3C accessibility guidance', href: 'https://www.w3.org/WAI/standards-guidelines/wcag/' };
  }
  return { label: 'Project methodology and limitations', href: 'https://github.com/Lzypr0ton/feature-initial-mvp/blob/main/docs/methodology.md' };
}

function App() {
  const [theme, setTheme] = useState<Theme>(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem('gigw-insights-theme'); } catch { /* Use the system setting when storage is unavailable. */ }
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [view, setView] = useState<View>('overview');
  const [url, setUrl] = useState('');
  const [scan, setScan] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string>();
  const [announcement, setAnnouncement] = useState('');
  const [copyError, setCopyError] = useState('');
  const [copiedId, setCopiedId] = useState<string>();
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const { state: checklist, update: updateChecklist, replace: replaceChecklist } = useManualChecklist();
  const findings = scan?.ruleResults ?? [];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('gigw-insights-theme', theme); } catch { /* Theme still applies for this session. */ }
  }, [theme]);

  const refreshHistory = useCallback(async () => {
    try {
      const response = await fetch(`${api}/api/scans`);
      if (!response.ok) throw new Error('Could not load saved assessments.');
      setHistory(await response.json() as HistoryItem[]);
      setHistoryError('');
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Could not load saved assessments.');
    }
  }, []);

  useEffect(() => { void refreshHistory(); }, []);

  useEffect(() => {
    if (!scan?.id || scan.status !== 'complete') return;
    const timer = window.setTimeout(() => {
      void fetch(`${api}/api/scans/${encodeURIComponent(scan.id)}/checklist`, {
        method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ checklist }),
      }).then(() => refreshHistory()).catch(() => undefined);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [scan?.id, scan?.status, checklist]);

  const counts = useMemo(() => ({
    passed: findings.filter(item => item.status === 'PASS').length,
    failed: findings.filter(item => item.status === 'FAIL').length,
    warnings: findings.filter(item => item.status === 'WARNING' || item.status === 'ERROR').length,
    manual: findings.filter(item => item.status === 'MANUAL').length,
  }), [findings]);
  const severityCounts = useMemo(() => ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'].map(severity => ({
    severity,
    count: findings.filter(item => item.severity.toUpperCase() === severity && item.status !== 'PASS').length,
  })).filter(item => item.count > 0), [findings]);
  const filteredFindings = useMemo(() => findings.filter(item => {
    const statusMatches = filter === 'ALL' || (filter === 'WARNING' ? item.status === 'WARNING' || item.status === 'ERROR' : item.status === filter);
    const haystack = `${item.ruleId} ${item.message} ${item.recommendation} ${item.evidence.map(entry => `${entry.url ?? ''} ${entry.selector ?? ''} ${entry.message}`).join(' ')}`.toLowerCase();
    return statusMatches && haystack.includes(query.trim().toLowerCase());
  }), [findings, filter, query]);

  const startAssessment = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setScan(undefined);
    replaceChecklist({});
    setExpanded(undefined);
    setView('overview');
    try {
      const response = await fetch(`${api}/api/scans`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setScan({ id: '', status: 'error', url, limitations: [], error: body.error ?? `The service returned HTTP ${response.status}.` });
        setBusy(false);
        return;
      }
      setScan(body as Result);
      void refreshHistory();
    } catch {
      setScan({ id: '', status: 'error', url, limitations: [], error: 'Could not connect to the assessment service. Check that the API is running and try again.' });
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!scan || !['queued', 'running'].includes(scan.status)) return;
    let stopped = false;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`${api}/api/scans/${encodeURIComponent(scan.id)}`);
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? `The service returned HTTP ${response.status}.`);
        if (stopped) return;
        setScan(body as Result);
        if (!['queued', 'running'].includes(body.status)) {
          setBusy(false);
          window.clearInterval(timer);
        }
      } catch (error) {
        if (stopped) return;
        setScan(previous => previous ? { ...previous, status: 'error', error: error instanceof Error ? error.message : 'Could not retrieve scan results.' } : previous);
        setBusy(false);
        window.clearInterval(timer);
      }
    }, 1000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [scan?.id, scan?.status]);

  const openSavedScan = async (id: string) => {
    try {
      const response = await fetch(`${api}/api/scans/${encodeURIComponent(id)}`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Could not open saved assessment.');
      setScan(body as Result);
      replaceChecklist((body.checklist ?? {}) as ChecklistState);
      setView('overview');
      setSummaryError('');
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Could not open saved assessment.');
    }
  };

  const generateSummary = async () => {
    if (!scan) return;
    setSummaryBusy(true); setSummaryError('');
    try {
      const response = await fetch(`${api}/api/scans/${encodeURIComponent(scan.id)}/summary`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh: Boolean(scan.aiSummary) }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Could not generate the AI summary.');
      setScan(previous => previous ? { ...previous, aiSummary: body.aiSummary } : previous);
      void refreshHistory();
    } catch (error) {
      setSummaryError(error instanceof Error ? error.message : 'Could not generate the AI summary.');
    } finally { setSummaryBusy(false); }
  };

  const copyRecommendation = async (finding: Finding, id: string) => {
    const text = exampleFor(finding);
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else throw new Error('Clipboard API is unavailable.');
      setCopiedId(id);
      setCopyError('');
      setAnnouncement('Recommendation copied to clipboard.');
    } catch {
      try {
        const input = document.createElement('textarea');
        input.value = text;
        input.setAttribute('readonly', '');
        input.className = 'clipboard-helper';
        document.body.append(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('Copy was blocked.');
        setCopiedId(id);
        setCopyError('');
        setAnnouncement('Recommendation copied to clipboard.');
      } catch {
        setCopiedId(undefined);
        setCopyError('Copy was blocked by the browser. Select and copy the recommendation manually.');
        setAnnouncement('Copy failed. Select the recommendation text and copy it manually.');
      }
    }
  };

  const completedItems = checklistItems.filter(item => checklist[item.id]?.checked).length;
  const activeLabel: Record<View, string> = { overview: 'Overview', findings: 'Findings', checklist: 'Manual Checklist', history: 'History' };

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#overview" onClick={event => { event.preventDefault(); setView('overview'); }} aria-label="GIGW Insights home">
        <span className="brand-mark" aria-hidden="true"><span>G</span></span>
        <span className="brand-name">GIGW <b>Insights</b></span>
      </a>
      <button className="theme-toggle" type="button" aria-pressed={theme === 'dark'} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} onClick={() => setTheme(current => current === 'dark' ? 'light' : 'dark')}><span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span><span className="theme-toggle-label">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span></button>
      <div className="profile" aria-label="Reviewer profile"><span className="profile-avatar">R</span><span className="profile-label">Reviewer</span></div>
    </header>

    <nav className="primary-nav" aria-label="Main navigation">
      {(['overview', 'findings', 'checklist', 'history'] as View[]).map(item => <button key={item} className={`nav-tab ${view === item ? 'active' : ''}`} aria-current={view === item ? 'page' : undefined} onClick={() => { setView(item); if (item === 'history') void refreshHistory(); }}>
        <Icon name={item} />{activeLabel[item] ?? 'History'}{item === 'findings' && scan && <span className="tab-count">{findings.length}</span>}
      </button>)}
    </nav>

    <main className="page-shell">
      <div className="assessment-card">
        <div className="assessment-copy"><span className="eyebrow">WEBSITE COMPLIANCE REVIEW</span><h1>Assess a website</h1><p>Run automated checks against a public website and review the evidence.</p></div>
        <form className="assessment-form" onSubmit={startAssessment}>
          <label htmlFor="target-url">Website URL</label>
          <div className="url-control"><span className="url-prefix" aria-hidden="true">↗</span><input id="target-url" name="url" type="url" required maxLength={2048} placeholder="https://example.gov.in" value={url} onChange={event => setUrl(event.target.value)} /><button type="submit" className="primary-button" disabled={busy}><Icon name="scan" />{busy ? 'Assessment running…' : 'Run assessment'}</button></div>
          <p className="form-help"><Icon name="info" /> Automated results are technical guidance and do not constitute official GIGW/STQC certification.</p>
        </form>
      </div>

    {scan?.status === 'error' || scan?.error ? <section className="callout callout-error" role="alert" aria-labelledby="error-title">
        <span className="callout-icon" aria-hidden="true">!</span><div><h2 id="error-title">{/403|forbidden/i.test(scan.error ?? '') ? 'The target website blocked the assessment' : 'Assessment could not be completed'}</h2><p>{shortError(scan.error) || 'The scanner returned an error. Check the target and try again.'}</p><p className="callout-help">Some websites block automated browsers, require sign-in, or restrict access by network. Check that the URL is public and that you are authorised to scan it.</p>{scan.error && scan.error.length > 180 && <details className="technical-details"><summary>Technical details</summary><pre>{scan.error}</pre></details>}</div>
      </section> : null}
      {scan?.status === 'complete' && scan.ruleResults?.some(item => item.ruleId === 'SECURITY-HTTP-STATUS') && <section className="callout callout-warning" role="status" aria-labelledby="http-warning-title">
        <span className="callout-icon" aria-hidden="true">!</span><div><h2 id="http-warning-title">The target returned an HTTP error response</h2><p>{scan.ruleResults.find(item => item.ruleId === 'SECURITY-HTTP-STATUS')?.message}</p><p className="callout-help">The page may be incomplete or blocked from automated access. Treat its findings as partial until the response is reviewed.</p></div>
      </section>}

      {view === 'overview' && <OverviewView scan={scan} findings={findings} counts={counts} severityCounts={severityCounts} busy={busy} summaryBusy={summaryBusy} summaryError={summaryError} onGenerateSummary={generateSummary} onNavigate={setView} />}
      {view === 'findings' && <FindingsView scan={scan} findings={filteredFindings} count={findings.length} filter={filter} query={query} expanded={expanded} copiedId={copiedId} copyError={copyError} onFilter={setFilter} onQuery={setQuery} onExpand={setExpanded} onCopy={copyRecommendation} />}
      {view === 'checklist' && <ChecklistView state={checklist} completed={completedItems} onUpdate={updateChecklist} />}
      {view === 'history' && <HistoryView history={history} error={historyError} onOpen={openSavedScan} />}

      <LimitationsNotice />
      <footer className="page-footer"><span>GIGW Insights</span><span>Automated technical assessment · Human review remains essential</span></footer>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
    </main>
  </div>;
}

function OverviewView({ scan, findings, counts, severityCounts, busy, summaryBusy, summaryError, onGenerateSummary, onNavigate }: {
  scan?: Result;
  findings: Finding[];
  counts: { passed: number; failed: number; warnings: number; manual: number };
  severityCounts: { severity: string; count: number }[];
  busy: boolean;
  summaryBusy: boolean;
  summaryError: string;
  onGenerateSummary: () => void;
  onNavigate: (view: View) => void;
}) {
  const score = scan?.summary?.automatedPassRate;
  const maxSeverity = Math.max(1, ...severityCounts.map(item => item.count));
  return <section className="view-section" aria-labelledby="overview-title">
    <div className="section-heading"><div><span className="eyebrow">OVERVIEW</span><h2 id="overview-title">Accessibility compliance overview</h2><p>{scan ? `Point-in-time results for ${safeHost(scan.url)}.` : 'Start an assessment to see checks and findings for a website.'}</p></div>
      {scan && <span className="scan-state"><span className={`state-dot ${scan.status === 'complete' ? 'complete' : 'pending'}`} />{scan.status === 'complete' ? 'Latest assessment' : statusLabel(scan.status)}</span>}
    </div>

    <div className="kpi-grid" aria-label="Current assessment summary">
      <article className="kpi-card score-card"><div className="kpi-head"><span>Compliance score</span><span className="kpi-icon indigo" aria-hidden="true">◉</span></div><div className="score-row"><div className="score-ring" style={{ '--score': `${score ?? 0}%` } as React.CSSProperties} aria-label={score == null ? 'No score yet' : `${score} percent automated pass rate`}><span>{score == null ? '—' : `${score}%`}</span></div><div><strong>{score == null ? 'Not assessed' : `${score}%`}</strong><small>Automated pass rate</small></div></div></article>
      <KpiCard label="Passed" value={scan ? counts.passed : '—'} detail="Checks passed" symbol="✓" tone="green" />
      <KpiCard label="Needs attention" value={scan ? counts.failed : '—'} detail="Failed checks to review" symbol="!" tone="amber" />
      <KpiCard label="Manual review" value={scan ? counts.manual : '—'} detail="Checks needing human judgment" symbol="◷" tone="blue" />
    </div>

    {busy && <div className="progress-banner" role="status"><span className="spinner" />Assessment is running. Results will appear here when the scan finishes.</div>}
    {(!scan || scan.status === 'error') && !busy && <div className="empty-panel"><div className="empty-symbol"><Icon name="scan" /></div><div><h3>Your assessment summary will appear here</h3><p>Enter a public website URL above to inspect its rendered page and review automated findings.</p></div><button className="secondary-button" onClick={() => onNavigate('findings')}>View findings workspace</button></div>}
    {scan?.status === 'complete' && <div className="overview-detail-grid">
      <section className="panel severity-panel" aria-labelledby="severity-title"><div className="panel-heading"><div><h3 id="severity-title">Findings by severity</h3><p>Point-in-time count of non-passing results</p></div><span className="panel-icon" aria-hidden="true">▥</span></div>
        {severityCounts.length ? <div className="severity-chart">{severityCounts.map(item => <div className="severity-row" key={item.severity}><span>{statusLabel(item.severity)}</span><div className="bar-track" role="img" aria-label={`${item.count} ${statusLabel(item.severity)} findings`}><span className={`bar-fill bar-${item.severity.toLowerCase()}`} style={{ width: `${Math.max(5, item.count / maxSeverity * 100)}%` }} /></div><b>{item.count}</b></div>)}</div> : <div className="chart-empty"><span aria-hidden="true">✓</span><p>No non-passing findings were returned.</p></div>}
      </section>
      <section className="panel result-panel" aria-labelledby="result-title"><div className="panel-heading"><div><h3 id="result-title">Assessment details</h3><p>Single scan · no historical trend data</p></div><span className="panel-icon panel-icon-green" aria-hidden="true">✓</span></div>
        <dl className="detail-list"><div><dt>Website</dt><dd className="wrap-value">{scan.url}</dd></div><div><dt>Result rows</dt><dd>{findings.length}</dd></div><div><dt>Warnings</dt><dd>{counts.warnings}</dd></div><div><dt>Completed</dt><dd>{scan.completedAt ? new Date(scan.completedAt).toLocaleString() : 'Time not provided'}</dd></div></dl>
        <button className="text-button" onClick={() => onNavigate('findings')}>Review all findings <span aria-hidden="true">→</span></button>
      </section>
    </div>}
    {scan?.status === 'complete' && <section className="panel ai-summary-panel" aria-labelledby="ai-summary-title">
      <div className="panel-heading"><div><span className="eyebrow">AI ASSISTED REVIEW</span><h3 id="ai-summary-title">Developer focus summary</h3><p>Generated from this scan’s structured findings. Review recommendations before applying them.</p></div><button className="secondary-button" onClick={onGenerateSummary} disabled={summaryBusy}>{summaryBusy ? 'Summarizing…' : scan.aiSummary ? 'Refresh summary' : 'Generate AI summary'}</button></div>
      {summaryError && <p className="inline-error" role="alert">{summaryError}</p>}
      {scan.aiSummary ? <><div className="ai-summary-text">{scan.aiSummary.text}</div><p className="ai-summary-meta">Generated {new Date(scan.aiSummary.generatedAt).toLocaleString()} using {scan.aiSummary.model}. AI guidance is advisory and grounded in the findings shown below.</p></> : <p className="ai-summary-empty">Generate a concise explanation of the main issues and what a developer should review first. Configure GEMINI_API_KEY for the free tier, or OPENAI_API_KEY, on the API server.</p>}
    </section>}
    {scan?.status === 'complete' && findings.length > 0 && <section className="panel preview-panel"><div className="panel-heading"><div><h3>Priority findings</h3><p>First items from this assessment</p></div><button className="text-button" onClick={() => onNavigate('findings')}>Open findings <span aria-hidden="true">→</span></button></div>
      <div className="preview-list">{findings.filter(item => item.status === 'FAIL' || item.status === 'WARNING').slice(0, 3).map((finding, index) => <div className="preview-row" key={`${finding.ruleId}-${index}`}><StatusBadge status={finding.status} /><SeverityBadge severity={finding.severity} /><span className="preview-title">{finding.message}</span><code>{finding.ruleId}</code></div>)}</div>
      {findings.every(item => item.status !== 'FAIL' && item.status !== 'WARNING') && <p className="no-priority">No failed or warning findings in this assessment.</p>}
    </section>}
  </section>;
}

function HistoryView({ history, error, onOpen }: { history: HistoryItem[]; error: string; onOpen: (id: string) => void }) {
  return <section className="view-section" aria-labelledby="history-title">
    <div className="section-heading"><div><span className="eyebrow">SAVED ASSESSMENTS</span><h2 id="history-title">Assessment history</h2><p>Completed and in-progress scans saved by this API service.</p></div><span className="summary-chip">{history.length} recent</span></div>
    {error && <div className="callout callout-error" role="alert"><span className="callout-icon" aria-hidden="true">!</span><div><h2>History could not be loaded</h2><p>{error}</p></div></div>}
    {history.length === 0 ? <div className="panel history-empty"><h3>No saved assessments yet</h3><p>Run a website assessment. Results will appear here and remain available after the API restarts when its data directory is persistent.</p></div> : <div className="panel history-table-wrap"><div className="history-table" role="table" aria-label="Saved assessments"><div className="history-row history-head" role="row"><span role="columnheader">Website</span><span role="columnheader">Date</span><span role="columnheader">Status</span><span role="columnheader">Findings</span><span role="columnheader">Action</span></div>{history.map(item => <div className="history-row" role="row" key={item.id}><span className="history-site" role="cell"><b>{safeHost(item.url)}</b><small>{item.url}</small></span><span role="cell">{item.completedAt ? new Date(item.completedAt).toLocaleString() : item.createdAt ? new Date(item.createdAt).toLocaleString() : '—'}</span><span role="cell"><StatusBadge status={item.status.toUpperCase()} /></span><span role="cell">{item.findingCount}</span><span role="cell"><button className="text-button" onClick={() => onOpen(item.id)}>Open assessment →</button></span></div>)}</div></div>}
  </section>;
}

function KpiCard({ label, value, detail, symbol, tone }: { label: string; value: string | number; detail: string; symbol: string; tone: string }) {
  return <article className="kpi-card"><div className="kpi-head"><span>{label}</span><span className={`kpi-icon ${tone}`} aria-hidden="true">{symbol}</span></div><strong className="kpi-value">{value}</strong><small>{detail}</small></article>;
}

function FindingsView({ scan, findings, count, filter, query, expanded, copiedId, copyError, onFilter, onQuery, onExpand, onCopy }: {
  scan?: Result;
  findings: Finding[];
  count: number;
  filter: Filter;
  query: string;
  expanded?: string;
  copiedId?: string;
  copyError: string;
  onFilter: (filter: Filter) => void;
  onQuery: (query: string) => void;
  onExpand: (id?: string) => void;
  onCopy: (finding: Finding, id: string) => void;
}) {
  const filters: { id: Filter; label: string; icon: string }[] = [
    { id: 'ALL', label: 'All', icon: '•' }, { id: 'FAIL', label: 'Failed', icon: '×' }, { id: 'WARNING', label: 'Warning', icon: '!' }, { id: 'MANUAL', label: 'Manual', icon: '◷' }, { id: 'PASS', label: 'Passed', icon: '✓' },
  ];
  return <section className="view-section" aria-labelledby="findings-title">
    <div className="section-heading"><div><span className="eyebrow">AUDIT RESULTS</span><h2 id="findings-title">Accessibility audit findings</h2><p>{scan ? `${count} result${count === 1 ? '' : 's'} from ${safeHost(scan.url)}.` : 'Run an assessment to review findings, evidence, and recommendations.'}</p></div>{scan?.status === 'complete' && <div className="heading-actions"><span className="summary-chip">{count} total result{count === 1 ? '' : 's'}</span><a className="export-button" href={`${api}/api/scans/${encodeURIComponent(scan.id)}/report`} target="_blank" rel="noreferrer">Open / print report <span aria-hidden="true">↗</span></a></div>}</div>
    <section className="panel findings-panel" aria-label="Filter and search findings">
      <div className="filter-toolbar"><div className="filter-block"><span className="control-label">Filter by status</span><div className="filter-chips" role="group" aria-label="Filter findings by status">{filters.map(item => <button key={item.id} type="button" className={`filter-chip filter-${item.id.toLowerCase()} ${filter === item.id ? 'selected' : ''}`} aria-pressed={filter === item.id} onClick={() => onFilter(item.id)}><span aria-hidden="true">{item.icon}</span>{item.label}</button>)}</div></div>
        <div className="search-block"><label className="control-label" htmlFor="finding-search">Search findings</label><div className="search-control"><span aria-hidden="true">⌕</span><input id="finding-search" type="search" placeholder="Search issue, rule, or page…" value={query} onChange={event => onQuery(event.target.value)} /></div></div>
      </div>
      {!scan && <div className="empty-panel compact-empty"><div className="empty-symbol"><Icon name="findings" /></div><div><h3>No findings to show yet</h3><p>Run an assessment to populate the findings list.</p></div></div>}
      {scan && ['queued', 'running'].includes(scan.status) && <div className="progress-banner" role="status"><span className="spinner" />Assessment is still running. Findings will appear when the scan finishes.</div>}
      {scan?.status === 'error' && <div className="empty-filter"><h3>There are no completed results</h3><p>Resolve the assessment error above and run a new scan.</p></div>}
      {scan?.status === 'complete' && <>
        <div className="result-count" aria-live="polite">Showing {findings.length} of {count} results</div>
        {findings.length === 0 ? <div className="empty-filter"><h3>No matching findings</h3><p>Try a different search term or status filter.</p></div> : <div className="finding-list">
          <div className="finding-column-head" aria-hidden="true"><span>Status</span><span>Severity</span><span>Issue title</span><span>Location / rule</span><span>Action</span></div>
          {findings.map((finding, index) => {
            const id = `${finding.ruleId}-${index}`;
            const open = expanded === id;
            const location = finding.evidence.find(item => item.url || item.selector);
            const reference = referenceFor(finding);
            return <article className={`finding-entry ${open ? 'is-open' : ''}`} key={id}>
              <button className="finding-summary" aria-expanded={open} aria-controls={`detail-${index}`} aria-label={`${statusLabel(finding.status)} status. ${statusLabel(finding.severity)} severity. ${finding.message}. Location: ${location?.selector || finding.ruleId}. ${open ? 'Hide' : 'Show'} details.`} onClick={() => onExpand(open ? undefined : id)}>
                <span><span className="sr-only">Status: </span><StatusBadge status={finding.status} /></span><span><span className="sr-only">Severity: </span><SeverityBadge severity={finding.severity} /></span><span className="finding-title"><span className="sr-only">Issue: </span>{finding.message}</span><span className="finding-location"><span className="sr-only">Location and rule: </span><code>{location?.selector || finding.ruleId}</code><small>{location?.url ? safeHost(location.url) : finding.ruleId}</small></span><span className="expand-icon" aria-hidden="true">{open ? '⌃' : '⌄'}</span>
              </button>
              <div className="finding-detail" id={`detail-${index}`} hidden={!open}>
                <div className="detail-copy"><h3>Why this matters</h3><p>{explanationFor(finding)}</p>{finding.evidence.length > 0 && <div className="evidence-box"><b>Scan evidence</b>{finding.evidence.slice(0, 5).map((entry, evidenceIndex) => <div className="evidence-item" key={evidenceIndex}><code>{entry.selector || entry.url || 'Page-level check'}</code><p>{entry.message}</p>{entry.element && <pre>{entry.element}</pre>}</div>)}</div>}
                  <div className="recommendation-heading"><h3>Fix recommendation</h3><button className="copy-button" onClick={() => onCopy(finding, id)} aria-label={copiedId === id ? `Recommendation for ${finding.ruleId} copied` : `Copy recommendation for ${finding.ruleId}`}><span aria-hidden="true">{copiedId === id ? '✓' : '▢'}</span>{copiedId === id ? 'Copied' : 'Copy'}</button></div><p>{recommendationFor(finding)}</p><pre className="code-example"><code>{exampleFor(finding)}</code></pre>{copyError && <p className="inline-error" role="status">{copyError}</p>}
                  <a className="reference-link" href={reference.href} target="_blank" rel="noreferrer">{reference.label}<span aria-hidden="true"> ↗</span></a>
                </div>
              </div>
            </article>;
          })}
        </div>}
      </>}
    </section>
  </section>;
}

function ChecklistView({ state, completed, onUpdate }: { state: ChecklistState; completed: number; onUpdate: (id: string, patch: Partial<ChecklistState[string]>) => void }) {
  const percent = Math.round(completed / checklistItems.length * 100);
  return <section className="view-section" aria-labelledby="checklist-title">
    <div className="section-heading"><div><span className="eyebrow">HUMAN REVIEW</span><h2 id="checklist-title">Manual verification checklist</h2><p>Record checks that need context, a person, or organisational evidence.</p></div><span className="summary-chip checklist-progress-label">{completed} / {checklistItems.length} completed</span></div>
    <section className="panel checklist-progress"><div className="progress-label"><span>Checklist progress</span><b>{percent}%</b></div><div className="progress-track" role="progressbar" aria-label="Manual checklist completion" aria-valuemin={0} aria-valuemax={checklistItems.length} aria-valuenow={completed}><span style={{ width: `${percent}%` }} /></div><p>When an assessment is open, checklist notes are saved with that assessment on the API server. They are not included in AI prompts.</p></section>
    <div className="checklist-groups">{checklistGroups.map(group => <section className="panel checklist-group" key={group.title}><div className="panel-heading"><div><h3>{group.title}</h3><p>{group.description}</p></div><span className="group-count">{group.items.filter(item => state[item.id]?.checked).length}/{group.items.length}</span></div>
      <div className="checklist-items">{group.items.map(item => <article className="checklist-item" key={item.id}><div className="check-item-main"><label className="checkbox-label"><input type="checkbox" checked={state[item.id]?.checked ?? false} onChange={event => onUpdate(item.id, { checked: event.target.checked })} /><span className="custom-checkbox" aria-hidden="true">{state[item.id]?.checked ? '✓' : ''}</span><span className="check-title">{item.title}</span></label><span className={`badge ${state[item.id]?.checked ? 'status-pass' : 'status-manual'}`}>{state[item.id]?.checked ? '✓ Reviewed' : '◷ Review'}</span></div><p>{item.guidance}</p><label className="note-label" htmlFor={`note-${item.id}`}>Reviewer note <span>(optional)</span></label><textarea id={`note-${item.id}`} rows={2} placeholder="Add evidence, context, or follow-up…" value={state[item.id]?.note ?? ''} onChange={event => onUpdate(item.id, { note: event.target.value })} /></article>)}</div>
    </section>)}</div>
  </section>;
}

function LimitationsNotice() {
  return <aside className="limitations-notice" aria-labelledby="limitations-title"><div className="limitations-icon" aria-hidden="true"><Icon name="info" /></div><div><h2 id="limitations-title">Know what automation can’t confirm</h2><p>This scan is not official GIGW/STQC certification. Keyboard and focus behavior, contextual alt-text quality, content accuracy, and governance or policy evidence need human verification.</p><a className="limitations-link" href="https://guidelines.india.gov.in/gigw3/" target="_blank" rel="noreferrer">Read the GIGW 3.0 guidelines <span aria-hidden="true">↗</span></a></div></aside>;
}

function safeHost(value: string) {
  try { return new URL(value).host; } catch { return value; }
}

function shortError(value?: string) {
  return value?.split(/\r?\n/).find(line => line.trim())?.slice(0, 240);
}

createRoot(document.getElementById('root')!).render(<App />);
