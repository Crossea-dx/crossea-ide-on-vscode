'use strict';

const { SUPPORTED_LOCALES, getMessages } = require('./i18n');

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Render self-contained, strict-CSP HTML for the VS Code / Cursor / Windsurf Activity Bar WebviewView.
 */
function renderSidebarHtml({
  nonce,
  locale,
  alwaysOn = true,
  overview = null,
  hasApiKey = false,
  version = '1.2.1',
}) {
  const { locale: activeLocale, dict: t } = getMessages(locale);
  const planText =
    overview && overview.ok
      ? String(overview.planName || overview.tierId || 'FREE').toUpperCase()
      : '—';
  const remainingText =
    overview && overview.ok
      ? `${Number(overview.creditBalance || 0).toLocaleString()} / ${Number(overview.monthlyCredits || 0).toLocaleString()} cr`
      : '—';
  const topUpText =
    overview && overview.ok && Number.isFinite(Number(overview.topUpBalance))
      ? `${Number(overview.topUpBalance).toLocaleString()} cr`
      : null;

  const localeOptions = SUPPORTED_LOCALES.map(
    (loc) =>
      `<option value="${escapeHtml(loc.id)}"${loc.id === activeLocale ? ' selected' : ''}>${escapeHtml(loc.label)}</option>`
  ).join('');

  return `<!doctype html>
<html lang="${escapeHtml(activeLocale)}">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${escapeHtml(nonce)}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Crossea IDE-ON</title>
  <style>
    :root {
      --bg: var(--vscode-sideBar-background, #1e1e1e);
      --card: var(--vscode-editor-background, #252526);
      --fg: var(--vscode-foreground, #cccccc);
      --muted: var(--vscode-descriptionForeground, #9da5b4);
      --border: var(--vscode-panel-border, #3c3c3c);
      --accent: #1e4d5c;
      --accent-hover: #256175;
      --btn-fg: #ffffff;
      --btn-sec-bg: var(--vscode-button-secondaryBackground, #3a3d41);
      --btn-sec-fg: var(--vscode-button-secondaryForeground, #ffffff);
      --on-color: #1f8a5b;
      --off-color: #7c8590;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 12px;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--vscode-font-family, system-ui, -apple-system, sans-serif);
      font-size: 12.5px;
      line-height: 1.5;
    }
    .stack { display: flex; flex-direction: column; gap: 10px; }
    .hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 8px; }
    .brand h1 { margin: 0; font-size: 13.5px; font-weight: 700; }
    .brand p { margin: 0; font-size: 11px; color: var(--muted); }
    .lang {
      background: var(--card);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 3px 6px;
      font-size: 11px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 11px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .title { margin: 0; font-size: 12.5px; font-weight: 600; }
    .pill {
      display: inline-block;
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
      width: fit-content;
    }
    .pill-on { background: rgba(31, 138, 91, 0.18); color: var(--on-color); }
    .pill-off { background: rgba(124, 133, 144, 0.22); color: var(--off-color); }
    .switch {
      position: relative;
      width: 44px;
      height: 24px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--off-color);
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
    }
    .switch.is-on { background: var(--accent); border-color: var(--accent); }
    .thumb {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #ffffff;
      transition: transform 0.15s ease;
    }
    .switch.is-on .thumb { transform: translateX(20px); }
    .muted { margin: 0; font-size: 11.5px; color: var(--muted); }
    .notice {
      border-left: 3px solid var(--accent);
      background: rgba(30, 77, 92, 0.12);
    }
    .notice-off {
      border-color: var(--accent);
      border-left-width: 4px;
      background: rgba(30, 77, 92, 0.2);
    }
    .notice-title { font-size: 12px; font-weight: 700; margin: 0; }
    .metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .metric {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 6px 8px;
    }
    .metric span { display: block; font-size: 10.5px; color: var(--muted); }
    .metric strong { font-size: 13px; }
    .btn {
      width: 100%;
      border: 1px solid transparent;
      border-radius: 6px;
      padding: 7px 9px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-align: center;
    }
    .btn-primary { background: var(--accent); color: var(--btn-fg); }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-sec { background: var(--btn-sec-bg); color: var(--btn-sec-fg); border-color: var(--border); }
    .btn-link {
      background: transparent;
      border: none;
      color: var(--vscode-textLink-foreground, #4ea8c3);
      font-size: 11.5px;
      cursor: pointer;
      padding: 0;
    }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .cmd-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
    .cmd-list li {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 5px 7px;
    }
    .cmd-list code {
      display: block;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
      font-weight: 600;
      color: var(--vscode-textLink-foreground, #4ea8c3);
    }
    .cmd-list span { font-size: 11px; color: var(--muted); }
  </style>
</head>
<body>
  <div class="stack">
    <header class="hdr">
      <div class="brand">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
          <rect x="2.5" y="2.5" width="19" height="19" rx="4.5" stroke="currentColor" stroke-width="1.8"/>
          <path d="M15.4 8.6A4.8 4.8 0 1 0 15.4 15.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          <circle cx="15.6" cy="12" r="1.5" fill="currentColor"/>
        </svg>
        <div>
          <h1>Crossea IDE-ON</h1>
          <p>${escapeHtml(t.subtitle)} · v${escapeHtml(version)}</p>
        </div>
      </div>
      <select id="locale-select" class="lang" aria-label="Language">
        ${localeOptions}
      </select>
    </header>

    <section class="card">
      <div class="row">
        <div>
          <div class="title">${escapeHtml(t.toggleTitle)}</div>
          <div class="pill ${alwaysOn ? 'pill-on' : 'pill-off'}">
            ${escapeHtml(alwaysOn ? t.stateOn : t.stateOff)}
          </div>
        </div>
        <button
          id="toggle-btn"
          type="button"
          role="switch"
          aria-checked="${alwaysOn ? 'true' : 'false'}"
          class="switch ${alwaysOn ? 'is-on' : ''}"
          aria-label="${escapeHtml(t.toggleTitle)}"
        >
          <span class="thumb"></span>
        </button>
      </div>
      <p class="muted">${escapeHtml(alwaysOn ? t.descOn : t.descOff)}</p>
    </section>

    <section class="card notice ${alwaysOn ? '' : 'notice-off'}">
      <p class="notice-title">${escapeHtml(t.slashNoticeTitle)}</p>
      <p class="muted" style="color: var(--fg);">${escapeHtml(t.slashNoticeBody)}</p>
    </section>

    <section class="card">
      <div class="row">
        <h2 class="title">${escapeHtml(t.balanceTitle)}</h2>
        ${
          hasApiKey
            ? `<button id="refresh-btn" type="button" class="btn-link">${escapeHtml(t.refreshBtn)}</button>`
            : ''
        }
      </div>
      ${
        overview && overview.ok
          ? `<div class="metrics">
              <div class="metric"><span>${escapeHtml(t.planLabel)}</span><strong>${escapeHtml(planText)}</strong></div>
              <div class="metric"><span>${escapeHtml(t.remainingLabel)}</span><strong>${escapeHtml(remainingText)}</strong></div>
              ${
                topUpText !== null
                  ? `<div class="metric" style="grid-column: 1 / -1;"><span>${escapeHtml(t.topUpLabel)}</span><strong>${escapeHtml(topUpText)}</strong></div>`
                  : ''
              }
            </div>`
          : `<p class="muted">${escapeHtml(t.notConfigured)}</p>`
      }
      <div class="grid2">
        <button id="charge-btn" type="button" class="btn btn-primary">${escapeHtml(t.chargeBtn)}</button>
        <button id="pricing-btn" type="button" class="btn btn-sec">${escapeHtml(t.pricingBtn)}</button>
      </div>
      <button id="key-btn" type="button" class="btn btn-sec">
        ${escapeHtml(hasApiKey ? t.clearKeyBtn : t.setKeyBtn)}
      </button>
    </section>

    <section class="card">
      <h2 class="title">${escapeHtml(t.commandsTitle)}</h2>
      <ul class="cmd-list">
        <li><code>/crossea</code><span>${escapeHtml(t.cmdSlash)}</span></li>
        <li><code>ide_run_standard_course</code><span>${escapeHtml(t.cmdCourse)}</span></li>
        <li><code>ide_search_tools</code><span>${escapeHtml(t.cmdSearch)}</span></li>
      </ul>
      <div class="grid2">
        <button id="commands-btn" type="button" class="btn btn-sec">${escapeHtml(t.commandsBtn)}</button>
        <button id="hub-btn" type="button" class="btn btn-sec">${escapeHtml(t.hubBtn)}</button>
      </div>
      <button id="mcp-btn" type="button" class="btn btn-sec">${escapeHtml(t.workspaceMcpBtn)}</button>
    </section>
  </div>
  <script nonce="${escapeHtml(nonce)}">
    const vscode = acquireVsCodeApi();
    const send = (type, payload) => vscode.postMessage({ type, ...(payload || {}) });
    document.getElementById('toggle-btn')?.addEventListener('click', () => send('toggleAlwaysOn'));
    document.getElementById('refresh-btn')?.addEventListener('click', () => send('refreshBalance'));
    document.getElementById('charge-btn')?.addEventListener('click', () => send('openTopUp'));
    document.getElementById('pricing-btn')?.addEventListener('click', () => send('openPricing'));
    document.getElementById('commands-btn')?.addEventListener('click', () => send('openCommands'));
    document.getElementById('hub-btn')?.addEventListener('click', () => send('openSetupHub'));
    document.getElementById('mcp-btn')?.addEventListener('click', () => send('configureWorkspaceMcp'));
    document.getElementById('key-btn')?.addEventListener('click', () => send(${hasApiKey ? "'clearApiKey'" : "'setApiKey'"}));
    document.getElementById('locale-select')?.addEventListener('change', (ev) => send('setLocale', { locale: ev.target.value }));
  </script>
</body>
</html>`;
}

module.exports = {
  renderSidebarHtml,
};
