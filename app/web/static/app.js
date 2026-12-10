const askForm = document.getElementById('askForm');
const apiKeyEl = document.getElementById('apiKey');
const questionEl = document.getElementById('question');
const askBtn = document.getElementById('askBtn');
const outputEl = document.getElementById('output');
const sourcesOut = document.getElementById('sourcesOut');
const auditOut = document.getElementById('auditOut');
const themeToggle = document.getElementById('themeToggle');

const THEME_KEY = 'ska-theme';

function teamTagClass(team) {
  const t = (team || '').toLowerCase();
  if (t === 'hr') return 'hr';
  if (t === 'finance') return 'finance';
  if (t === 'all' || t === 'general') return 'general';
  if (t === 'anonymous') return 'anonymous';
  return 'general';
}

function createPill(text, tone) {
  const pill = document.createElement('span');
  pill.className = `status-pill ${tone}`;
  pill.textContent = text;
  return pill;
}

function createTeamTag(team) {
  const tag = document.createElement('span');
  tag.className = `team-tag ${teamTagClass(team)}`;
  tag.textContent = team || 'unknown';
  return tag;
}

function applyTheme(mode) {
  const root = document.documentElement;
  if (mode === 'light' || mode === 'dark') {
    root.setAttribute('data-theme', mode);
  } else {
    root.removeAttribute('data-theme');
  }
  const icon = themeToggle?.querySelector('.theme-icon');
  if (icon) {
    icon.textContent = mode === 'light' ? '☀️' : mode === 'dark' ? '🌙' : '◐';
  }
}

function initTheme() {
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === 'light' || stored === 'dark') {
    applyTheme(stored);
    return;
  }
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light');
}

themeToggle?.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme')
    || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = current === 'dark' ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, next);
  applyTheme(next);
});

document.querySelectorAll('.preset').forEach((btn) => {
  btn.addEventListener('click', () => {
    apiKeyEl.value = btn.dataset.key;
    questionEl.value = btn.dataset.q;
    listSources();
    questionEl.focus();
  });
});

apiKeyEl.addEventListener('change', () => listSources());

questionEl.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    askForm.requestSubmit();
  }
});

askForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = apiKeyEl.value;
  const question = questionEl.value.trim();
  if (!question) {
    questionEl.focus();
    return;
  }

  askBtn.disabled = true;
  askBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span>Querying…';
  outputEl.classList.add('is-loading');
  outputEl.replaceChildren(createPill('Querying assistant…', 'warn'));

  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['X-API-Key'] = key;

  try {
    const res = await fetch('/ask', {
      method: 'POST',
      headers,
      body: JSON.stringify({ question }),
    });

    const rawText = await res.text();
    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      outputEl.replaceChildren(createPill(`HTTP ${res.status}`, 'danger'));
      const errDiv = document.createElement('div');
      errDiv.className = 'answer-text';
      errDiv.textContent = rawText;
      outputEl.appendChild(errDiv);
      return;
    }

    if (!res.ok) {
      const row = document.createElement('div');
      row.className = 'status-row';
      row.appendChild(createPill(`HTTP ${res.status}`, 'danger'));
      const pre = document.createElement('div');
      pre.className = 'answer-text';
      pre.textContent = data.detail || JSON.stringify(data, null, 2);
      outputEl.replaceChildren(row, pre);
    } else {
      const row = document.createElement('div');
      row.className = 'status-row';
      const tone = data.outcome === 'answered' ? 'ok' : 'warn';
      row.appendChild(createPill(`HTTP 200 · ${data.outcome}`, tone));

      const ans = document.createElement('div');
      ans.className = 'answer-text';
      ans.textContent = data.answer;

      outputEl.replaceChildren(row, ans);

      const cites = data.citations || [];
      if (cites.length > 0) {
        const citeWrap = document.createElement('div');
        citeWrap.className = 'cite-section';
        const heading = document.createElement('div');
        heading.className = 'cite-heading';
        heading.textContent = `Citations (${cites.length})`;
        const ul = document.createElement('ul');
        ul.className = 'cite-list';
        for (const c of cites) {
          const li = document.createElement('li');
          li.className = 'cite-item';
          const strong = document.createElement('strong');
          strong.textContent = c.title;
          li.appendChild(strong);
          li.append(` — ${c.section} (v${c.version})`);
          ul.appendChild(li);
        }
        citeWrap.append(heading, ul);
        outputEl.appendChild(citeWrap);
      }
    }
    loadAudit();
  } catch (err) {
    outputEl.replaceChildren(createPill('Network Error', 'danger'));
    const msg = document.createElement('div');
    msg.className = 'answer-text';
    msg.textContent = String(err);
    outputEl.appendChild(msg);
  } finally {
    outputEl.classList.remove('is-loading');
    askBtn.disabled = false;
    askBtn.textContent = 'Ask Assistant';
  }
});

async function listSources() {
  const key = apiKeyEl.value;
  const headers = {};
  if (key) headers['X-API-Key'] = key;

  try {
    const res = await fetch('/tools/list_sources', { headers });
    const data = await res.json();
    if (!res.ok) {
      sourcesOut.replaceChildren(createPill(`HTTP ${res.status}`, 'danger'));
      const detail = document.createElement('div');
      detail.className = 'muted-hint';
      detail.textContent = data.detail || JSON.stringify(data);
      sourcesOut.appendChild(detail);
    } else {
      const row = document.createElement('div');
      row.className = 'status-row';
      row.appendChild(createPill(`Visible: ${data.sources.length} docs`, 'ok'));

      const ul = document.createElement('ul');
      ul.className = 'source-list';
      for (const s of data.sources) {
        const li = document.createElement('li');
        li.className = 'source-item';
        li.append(createTeamTag(s.team));
        const label = document.createElement('span');
        label.textContent = `${s.title} (v${s.version})`;
        li.appendChild(label);
        ul.appendChild(li);
      }
      sourcesOut.replaceChildren(row, ul);
    }
    loadAudit();
  } catch (err) {
    sourcesOut.textContent = 'Error: ' + err;
  }
}

async function loadAudit() {
  try {
    const res = await fetch('/audit-preview');
    const data = await res.json();
    const entries = (data.entries || []).slice().reverse();
    if (entries.length === 0) {
      const li = document.createElement('li');
      li.className = 'audit-item muted-hint';
      li.textContent = 'No audit entries yet.';
      auditOut.replaceChildren(li);
      return;
    }
    const items = entries.map((e) => {
      const li = document.createElement('li');
      li.className = 'audit-item';
      const meta = document.createElement('div');
      meta.className = 'audit-meta';
      meta.appendChild(createTeamTag(e.team || 'unknown'));
      const time = e.timestamp ? new Date(e.timestamp).toLocaleTimeString() : '';
      const rest = document.createElement('span');
      rest.textContent = `${e.tool} · ${e.outcome} · ${time}`;
      meta.appendChild(rest);
      const query = document.createElement('div');
      query.textContent = e.query || '—';
      li.append(meta, query);
      return li;
    });
    auditOut.replaceChildren(...items);
  } catch (err) {
    const li = document.createElement('li');
    li.className = 'audit-item muted-hint';
    li.textContent = 'Error loading audit log: ' + err;
    auditOut.replaceChildren(li);
  }
}

document.getElementById('mcpSourcesBtn').addEventListener('click', listSources);
document.getElementById('refreshSourcesBtn').addEventListener('click', listSources);
document.getElementById('refreshAuditBtn').addEventListener('click', loadAudit);

initTheme();
listSources();
loadAudit();