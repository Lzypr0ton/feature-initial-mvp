import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Finding = { ruleId: string; status: string; severity: string; message: string; recommendation: string; evidence: { selector?: string; element?: string; message: string }[] };
type Result = { id: string; status: string; url: string; error?: string; summary?: { passed: number; failed: number; warnings: number; manual: number; errors: number; automatedPassRate: number | null }; ruleResults?: Finding[]; limitations: string[] };
const api = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:3001' : '');

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    grid: 'M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z',
    scan: 'M4 7V4h3 M17 4h3v3 M20 17v3h-3 M7 20H4v-3 M8 12h8 M12 8v8',
    clock: 'M12 8v4l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 3.1-.2-.1a1.7 1.7 0 0 0-1.8.3l-.1.1h-3.6l-.1-.2a1.7 1.7 0 0 0-1.5-1 1.7 1.7 0 0 0-1.5 1l-.1.2H5.5l-.1-.1a1.7 1.7 0 0 0-1.8-.3l-.2.1-1.8-3.1.1-.1A1.7 1.7 0 0 0 2 15l-.1-.1v-3.6L2 11a1.7 1.7 0 0 0-.3-1.8l-.1-.1 1.8-3.1.2.1a1.7 1.7 0 0 0 1.8-.3l.1-.1h3.6l.1.2a1.7 1.7 0 0 0 3 0l.1-.2h3.6l.1.1a1.7 1.7 0 0 0 1.8.3l.2-.1 1.8 3.1-.1.1a1.7 1.7 0 0 0-.3 1.8l.1.2v3.6l-.1.1Z',
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name] ?? paths.grid} /></svg>;
}

function App() {
  const [url, setUrl] = useState('');
  const [scan, setScan] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Finding>();
  const start = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setScan(undefined);
    try {
      const response = await fetch(api + '/api/scans', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
      const body = await response.json();
      if (!response.ok) { setScan({ id: '', status: 'error', url, limitations: [], error: body.error }); setBusy(false); return; }
      setScan(body);
    } catch { setScan({ id: '', status: 'error', url, limitations: [], error: 'Could not reach the scan service. Check that the API is running and try again.' }); setBusy(false); }
  };
  useEffect(() => {
    if (!scan || !['queued', 'running'].includes(scan.status)) return;
    const timer = setInterval(async () => {
      try { const response = await fetch(api + '/api/scans/' + scan.id); const body = await response.json(); setScan(body); if (!['queued', 'running'].includes(body.status)) setBusy(false); }
      catch { setBusy(false); clearInterval(timer); }
    }, 1000);
    return () => clearInterval(timer);
  }, [scan?.id, scan?.status]);
  const findings = scan?.ruleResults ?? [];
  const stats = useMemo(() => ({
    pass: findings.filter(f => f.status === 'PASS').length,
    fail: findings.filter(f => f.status === 'FAIL').length,
    warning: findings.filter(f => ['WARNING', 'MANUAL'].includes(f.status)).length,
  }), [findings]);

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#overview"><span className="brand-mark">g</span><span>gigw<span className="brand-light">.insights</span></span></a>
      <div className="workspace"><span className="workspace-icon">G</span><span><b>GovTech workspace</b><small>Compliance team</small></span><span className="chevron">⌄</span></div>
      <p className="nav-label">WORKSPACE</p>
      <nav><a className="nav-item active" href="#overview"><Icon name="grid" />Overview</a><a className="nav-item" href="#assessment"><Icon name="scan" />New assessment</a><a className="nav-item" href="#activity"><Icon name="clock" />Scan history</a></nav>
      <div className="sidebar-bottom"><div className="help-card"><span className="help-icon">✦</span><b>Need a hand?</b><p>Learn how to interpret your compliance results.</p><a href="https://guidelines.india.gov.in/" target="_blank" rel="noreferrer">View GIGW guidelines <span>↗</span></a></div><a className="nav-item" href="#settings"><Icon name="settings" />Settings</a><div className="profile"><div className="avatar">LT</div><span><b>Lzypr0ton</b><small>Administrator</small></span><span className="dots">···</span></div></div>
    </aside>

    <main className="main-content" id="overview">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>Overview</b></div><div className="top-actions"><span className="live-indicator"><i /> All systems operational</span><button className="icon-button" aria-label="Notifications">♧<i /></button><div className="avatar small-avatar">LT</div></div></header>
      <div className="page-content">
        <div className="page-heading"><div><p className="eyebrow">COMPLIANCE OVERVIEW</p><h1>Good morning, Lzypr0ton <span>✦</span></h1><p className="subtitle">Track website accessibility and GIGW compliance at a glance.</p></div><button className="primary-button" onClick={() => document.getElementById('url')?.focus()}><span>＋</span> New assessment</button></div>

        <section className="stats-grid" aria-label="Assessment summary">
          <article className="stat-card"><div className="stat-top"><span>Compliance score</span><span className="stat-icon violet">◉</span></div><div className="stat-value">{scan?.summary?.automatedPassRate ?? '—'}<small>{scan?.summary?.automatedPassRate != null ? '%' : ''}</small></div><div className="stat-foot"><span className="neutral-chip">{scan ? scan.status : 'Awaiting first scan'}</span><span>Automated checks</span></div><div className="mini-line purple-line"><svg viewBox="0 0 120 30" preserveAspectRatio="none"><path d="M1 23 C13 20 15 24 26 16 S42 20 52 12 S68 16 77 10 S95 17 105 6 S114 9 119 2" /></svg></div></article>
          <article className="stat-card"><div className="stat-top"><span>Checks passed</span><span className="stat-icon green">✓</span></div><div className="stat-value">{scan ? stats.pass : '—'}</div><div className="stat-foot"><span className="status-dot green-dot" />{scan ? 'Across this assessment' : 'Run an assessment to begin'}</div><div className="mini-line green-line"><svg viewBox="0 0 120 30" preserveAspectRatio="none"><path d="M1 26 C15 25 16 18 29 20 S44 14 53 17 S68 7 78 12 S92 5 102 8 S112 4 119 2" /></svg></div></article>
          <article className="stat-card"><div className="stat-top"><span>Needs attention</span><span className="stat-icon orange">!</span></div><div className="stat-value">{scan ? stats.fail : '—'}</div><div className="stat-foot"><span className="status-dot orange-dot" />{scan ? 'Failed checks to review' : 'Issues will appear here'}</div><div className="mini-line orange-line"><svg viewBox="0 0 120 30" preserveAspectRatio="none"><path d="M1 6 C13 10 17 4 28 11 S40 8 52 16 S67 11 79 20 S92 13 101 20 S112 24 119 27" /></svg></div></article>
          <article className="stat-card"><div className="stat-top"><span>Manual review</span><span className="stat-icon blue">⌕</span></div><div className="stat-value">{scan ? stats.warning : '—'}</div><div className="stat-foot"><span className="neutral-chip">Human review</span><span>Checks requiring context</span></div><div className="mini-line blue-line"><svg viewBox="0 0 120 30" preserveAspectRatio="none"><path d="M1 22 C10 12 19 24 29 18 S42 17 52 10 S68 17 79 12 S94 8 103 12 S113 7 119 4" /></svg></div></article>
        </section>

        <div className="dashboard-grid">
          <section className="panel assessment-panel" id="assessment"><div className="panel-heading"><div><h2>Start an assessment</h2><p>Enter a public website URL to run automated checks.</p></div><span className="panel-icon">↗</span></div>
            <form onSubmit={start}><label htmlFor="url">Website URL</label><div className="input-row"><span className="url-icon">◎</span><input id="url" required type="url" placeholder="https://example.gov.in" value={url} onChange={event => setUrl(event.target.value)} /><button disabled={busy}>{busy ? <><span className="spinner" /> Scanning</> : 'Run assessment'}</button></div><p className="form-note"><span>ⓘ</span> Automated assessment only. This does not provide official GIGW/STQC certification.</p></form>
          </section>
          <section className="panel score-panel"><div className="panel-heading"><div><h2>Assessment snapshot</h2><p>{scan ? new URL(scan.url).hostname : 'Your latest scan at a glance'}</p></div><span className="more">···</span></div><div className="score-content"><div className="donut-wrap"><div className="donut" style={{ '--pass': scan && findings.length ? `${stats.pass / findings.length * 100}%` : '0%' } as React.CSSProperties}><div><b>{scan?.summary?.automatedPassRate ?? '—'}{scan?.summary?.automatedPassRate != null && <small>%</small>}</b><span>Pass rate</span></div></div></div><div className="legend"><div><i className="legend-green"/><span>Passed</span><b>{scan ? stats.pass : '—'}</b></div><div><i className="legend-red"/><span>Failed</span><b>{scan ? stats.fail : '—'}</b></div><div><i className="legend-yellow"/><span>Review</span><b>{scan ? stats.warning : '—'}</b></div></div></div><div className="score-caption">{scan ? <><span className="status-dot green-dot"/> Latest assessment results</> : 'Run your first scan to see the breakdown'}</div></section>
        </div>

        <section className="panel findings-panel" id="activity"><div className="panel-heading findings-heading"><div><h2>Latest findings</h2><p>{scan ? `Results for ${scan.url}` : 'Review detected issues and recommendations'}</p></div>{scan && <span className="scan-date">Just now <span>⌄</span></span>}</div>
          {scan?.error && <div className="error-banner"><b>Assessment couldn’t start</b><span>{scan.error}</span></div>}
          {!scan && <div className="empty-state"><div className="empty-icon"><Icon name="scan" /></div><b>No assessment results yet</b><p>Run an assessment to see compliance checks, severity, and recommended fixes here.</p><button className="text-button" onClick={() => document.getElementById('url')?.focus()}>Start your first assessment <span>→</span></button></div>}
          {scan && findings.length > 0 && <div className="table-wrap"><table><thead><tr><th>CHECK</th><th>STATUS</th><th>SEVERITY</th><th>FINDING</th><th>RECOMMENDATION</th><th /></tr></thead><tbody>{findings.map((finding, index) => <tr key={finding.ruleId + index} onClick={() => setSelected(finding)}><td><code className="rule-code">{finding.ruleId}</code></td><td><span className={'badge ' + finding.status}>{finding.status.replace('_', ' ')}</span></td><td><span className="severity"><i className={finding.severity.toLowerCase()} />{finding.severity}</span></td><td className="finding-message">{finding.message}</td><td className="recommendation">{finding.recommendation}</td><td className="row-arrow">↗</td></tr>)}</tbody></table></div>}
          {scan && findings.length === 0 && !scan.error && <div className="empty-state compact"><b>No findings were returned</b><p>The scan finished without any reported checks.</p></div>}
        </section>
        {scan?.limitations?.length ? <section className="panel limitation-panel"><h2>Manual verification & limitations</h2><ul>{scan.limitations.map(item => <li key={item}>{item}</li>)}</ul></section> : null}
        <footer>GIGW Insights <span>•</span> Automated website assessment <span className="footer-right">Guidelines for Indian Government Websites</span></footer>
      </div>
      {selected && <div className="overlay" onMouseDown={event => { if (event.target === event.currentTarget) setSelected(undefined); }}><aside className="detail-drawer" role="dialog" aria-modal="true" aria-label="Finding details"><button className="close-button" onClick={() => setSelected(undefined)} aria-label="Close">×</button><p className="eyebrow">ASSESSMENT FINDING</p><span className={'badge ' + selected.status}>{selected.status.replace('_', ' ')}</span><h2>{selected.ruleId}</h2><p>{selected.message}</p><h3>Recommendation</h3><p>{selected.recommendation}</p><h3>Evidence</h3>{selected.evidence.map((evidence, index) => <div className="evidence" key={index}><code>{evidence.selector || 'Page-level check'}</code><p>{evidence.message}</p>{evidence.element && <pre>{evidence.element}</pre>}</div>)}</aside></div>}
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
