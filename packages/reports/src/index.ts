import type { ScanResult } from '@gigw/shared';

const escape = (value: string) => value.replace(/[&<>'"]/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  "'": '&#39;',
  '"': '&quot;',
}[character]!));

export function htmlReport(scan: ScanResult) {
  const rows = (scan.ruleResults ?? []).map(result => {
    const location = result.evidence.find(item => item.selector || item.url);
    let axeReference = '';
    if (result.ruleId.startsWith('AXE-')) {
      try {
        const reference = new URL(result.recommendation);
        if (reference.protocol === 'https:') axeReference = reference.href;
      } catch { /* The row remains readable without an external reference. */ }
    }
    const recommendation = axeReference
      ? 'Review the axe rule guidance and update the affected element in context.'
      : result.recommendation;
    return '<tr>' +
      '<td><span class="badge status-' + escape(result.status.toLowerCase()) + '">' + escape(result.status) + '</span></td>' +
      '<td><span class="badge severity-' + escape(result.severity.toLowerCase()) + '">' + escape(result.severity) + '</span></td>' +
      '<td><strong>' + escape(result.message) + '</strong><br><code>' + escape(result.ruleId) + '</code></td>' +
      '<td class="wrap">' + escape(location?.selector || location?.url || 'Page-level check') + (location?.url ? '<br><small>' + escape(location.url) + '</small>' : '') + '</td>' +
      '<td>' + escape(recommendation) + (axeReference ? '<br><a href="' + escape(axeReference) + '">Axe rule details</a>' : '') + '</td>' +
      '</tr>';
  }).join('') || '<tr><td colspan="5">No findings were returned.</td></tr>';
  const summary = escape(JSON.stringify(scan.summary ?? {}, null, 2));
  const limitations = scan.limitations.map(item => '<li>' + escape(item) + '</li>').join('');

  return '<!doctype html>' +
    '<html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>GIGW assessment report</title>' +
    '<style>' +
    '*{box-sizing:border-box}' +
    'body{font:14px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;margin:2rem auto;padding:0 1rem;max-width:1200px;color:#172033}' +
    'h1,h2{line-height:1.25}h1{font-size:1.7rem;margin:.2rem 0 .8rem}h2{font-size:1.2rem;margin:1.6rem 0 .6rem}' +
    'p{overflow-wrap:anywhere}.notice{background:#fff7df;padding:.8rem 1rem;border-left:4px solid #986400;border-radius:4px}.meta{overflow-wrap:anywhere}' +
    'pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f6fa;padding:.8rem;border-radius:5px}' +
    'table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border:1px solid #b9c3d0;padding:.55rem;text-align:left;vertical-align:top;overflow-wrap:anywhere;word-break:normal}th{background:#edf1f7;color:#172033}' +
    'col.status{width:11%}col.severity{width:12%}col.finding{width:27%}col.location{width:20%}col.recommendation{width:30%}' +
    'code{white-space:pre-wrap;overflow-wrap:anywhere;font:.9em ui-monospace,SFMono-Regular,Consolas,monospace}small{color:#37445a}' +
    '.badge{display:inline-block;padding:.12rem .4rem;border:1px solid;border-radius:4px;font-size:.78rem;font-weight:700;white-space:normal}' +
    '.status-pass{color:#075c42;background:#e3f4ed;border-color:#83c9ae}.status-fail{color:#8e1f2c;background:#fff0f0;border-color:#e3a3aa}.status-warning,.status-error{color:#704600;background:#fff5dc;border-color:#e2c27c}.status-manual{color:#3e347e;background:#f0edff;border-color:#b5a9e8}' +
    '.severity-critical,.severity-high{color:#861b2c;background:#fff0f0;border-color:#df9ea6}.severity-medium{color:#704900;background:#fff7dc;border-color:#dfc579}.severity-low{color:#15536f;background:#eaf6fb;border-color:#9acbde}.severity-info{color:#43516a;background:#f0f3f8;border-color:#c3ccd9}' +
    '@media print{@page{size:A4 landscape;margin:14mm}body{max-width:none;margin:0;padding:0;font-size:9pt;color:#000}.notice{background:#fff;border:1px solid #777}table{width:100%;table-layout:fixed}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}th,td{padding:5pt;overflow-wrap:anywhere;word-break:normal}h1,h2{break-after:avoid-page}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#000}}' +
    '</style></head><body>' +
    '<h1>GIGW Insights — Website Assessment Report</h1>' +
    '<p class="notice"><strong>Automated assessment only.</strong> This report is not an official GIGW/STQC certification. Human review and organisational evidence are required.</p>' +
    '<p class="meta"><strong>Target:</strong> ' + escape(scan.url) + '<br><strong>Scan ID:</strong> ' + escape(scan.id) + '<br><strong>Status:</strong> ' + escape(scan.status) + '</p>' +
    '<h2>Automated summary</h2><pre>' + summary + '</pre>' +
    '<h2>Findings and recommendations</h2>' +
    '<table><colgroup><col class="status"><col class="severity"><col class="finding"><col class="location"><col class="recommendation"></colgroup>' +
    '<thead><tr><th>Status</th><th>Severity</th><th>Issue / rule</th><th>Location</th><th>Recommendation</th></tr></thead>' +
    '<tbody>' + rows + '</tbody></table>' +
    '<h2>Manual verification and limitations</h2><ul>' + limitations + '</ul></body></html>';
}
