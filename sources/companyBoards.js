/**
 * Company job boards: reads jobs straight from employers' public hiring-system feeds
 * (Greenhouse, Lever, Ashby) plus RemoteOK. None of these need an API key — they are
 * the public feeds companies' own careers pages are built on.
 *
 * Each normalizer returns a "raw" job: { id, title, company, location, descriptionHtml,
 * link, source, type, updated, salary, workplaceType }. Descriptions are kept whole here so
 * salary / visa details near the end aren't lost; the backend trims them after analysis. The backend enriches it (skills, sections, geo-lock).
 */
const fs = require('fs');
const path = require('path');

const COMPANIES_PATH = process.env.CAREERMATCH_COMPANIES_PATH || path.join(__dirname, '..', 'config', 'companies.json');
const REQUEST_TIMEOUT_MS = 20000;
const CONCURRENCY = 6;

// ─── Which roles to keep ────────────────────────────────────────────────────
// Big companies post every kind of job; keep hands-on developer roles only.
// The title must name a developer-type role. Words like "intern" or "AI" alone aren't
// enough ("Accounting Intern", "AI Pricing Strategy"), and managers / customer-facing
// engineering roles are left out.
const TECH_ROLE = /\b(engineer|engineering|developer|programmer|software|swe|sde|front[- ]?end|back[- ]?end|full[- ]?stack|ios|android|machine learning|data scientist|devops|sre|site reliability|qa|sdet)\b/i;
const NON_DEV_ROLE = /\b(electrical|mechanical|hardware|civil|chemical|manufacturing|manager|director|head of|vp|vice president|chief|sales|account executive|customer engineer|solutions engineer|sales engineer|support|recruit(er|ing)|marketing|legal|counsel|finance|accountant|payroll|customer success|executive assistant)\b/i;

function isTechRole(title = '') {
  return TECH_ROLE.test(title) && !NON_DEV_ROLE.test(title);
}

// Greenhouse sends HTML with its tags entity-encoded (&lt;p&gt;); decode before cleaning.
function decodeEntities(str = '') {
  return String(str)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

const titleCase = (s) => s.replace(/(^|[-_\s])(\w)/g, (_m, sep, c) => (sep ? ' ' : '') + c.toUpperCase());

// ─── Normalizers (one per hiring system) ────────────────────────────────────
function fromGreenhouse(board, j, name) {
  return {
    id: `gh_${board}_${j.id}`,
    title: j.title || 'Position',
    company: name || j.company_name || titleCase(board),
    location: (j.location && j.location.name) || 'Location not specified',
    descriptionHtml: decodeEntities(j.content || ''),
    link: j.absolute_url,
    source: 'Greenhouse',
    type: 'Full Time',
    updated: j.updated_at || j.first_published || '',
    salary: 'See posting',
  };
}

function fromLever(board, j, name) {
  const c = j.categories || {};
  const remote = j.workplaceType === 'remote';
  const lists = (j.lists || []).map((l) => `<h3>${l.text}</h3>${l.content}`).join('');
  const range = j.salaryRange && j.salaryRange.min
    ? `${j.salaryRange.currency || ''} ${j.salaryRange.min} - ${j.salaryRange.max}`.trim()
    : 'See posting';
  return {
    id: `lever_${board}_${j.id}`,
    title: j.text || 'Position',
    company: name || titleCase(board),
    location: remote && !/remote/i.test(c.location || '') ? `Remote - ${c.location || 'Anywhere'}` : (c.location || 'Location not specified'),
    descriptionHtml: `${j.description || ''}${lists}${j.additional || ''}`,
    link: j.hostedUrl || j.applyUrl,
    source: 'Lever',
    workplaceType: j.workplaceType || '',
    type: c.commitment || 'Full Time',
    updated: j.createdAt ? new Date(j.createdAt).toISOString() : '',
    salary: range,
  };
}

function fromAshby(board, j, name) {
  const comp = j.compensation || {};
  return {
    id: `ashby_${board}_${j.id}`,
    title: j.title || 'Position',
    company: name || titleCase(board),
    location: j.isRemote && !/remote/i.test(j.location || '') ? `Remote - ${j.location || 'Anywhere'}` : (j.location || 'Location not specified'),
    descriptionHtml: (j.descriptionHtml || ''),
    link: j.jobUrl || j.applyUrl,
    source: 'Ashby',
    workplaceType: j.isRemote ? 'remote' : String(j.workplaceType || '').toLowerCase().replace('onsite', 'onsite'),
    type: j.employmentType === 'FullTime' ? 'Full Time' : (j.employmentType || 'Full Time'),
    updated: j.publishedAt || '',
    salary: comp.compensationTierSummary || comp.scrapeableCompensationSalarySummary || 'See posting',
  };
}

function fromRemoteOk(j) {
  return {
    id: `remoteok_${j.id}`,
    title: j.position || 'Position',
    company: j.company || 'Company',
    location: j.location ? `Remote - ${j.location}` : 'Remote',
    descriptionHtml: (j.description || ''),
    // RemoteOK's API terms ask that you link back to their listing, so use their page URL
    link: j.url,
    source: 'RemoteOK',
    workplaceType: 'remote', // RemoteOK only lists remote jobs
    type: 'Full Time',
    updated: j.date || '',
    salary: j.salary_min ? `$${j.salary_min} - $${j.salary_max}` : 'See posting',
  };
}

const BOARDS = {
  greenhouse: {
    url: (b) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b)}/jobs?content=true`,
    list: (data) => data.jobs,
    normalize: fromGreenhouse,
  },
  lever: {
    url: (b) => `https://api.lever.co/v0/postings/${encodeURIComponent(b)}?mode=json`,
    list: (data) => data,
    normalize: fromLever,
  },
  ashby: {
    url: (b) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b)}?includeCompensation=true`,
    list: (data) => data.jobs,
    normalize: fromAshby,
  },
};

async function getJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'CareerMatch/1.0 (personal job search)', ...headers },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Fetch one company's board. Never throws; returns { jobs, report }. */
async function fetchBoard(ats, board, name) {
  const cfg = BOARDS[ats];
  try {
    const items = cfg.list(await getJson(cfg.url(board)));
    if (!Array.isArray(items)) throw new Error('unexpected response format');
    const jobs = items
      .map((j) => cfg.normalize(board, j, name))
      .filter((j) => j.link && isTechRole(j.title));
    return { jobs, report: { ats, board, ok: true, totalPostings: items.length, techJobs: jobs.length } };
  } catch (err) {
    return { jobs: [], report: { ats, board, ok: false, error: err.message } };
  }
}

async function fetchRemoteOk() {
  try {
    const data = await getJson('https://remoteok.com/api');
    // The first element is RemoteOK's legal notice, not a job
    const items = (Array.isArray(data) ? data : []).filter((j) => j && j.id && j.position);
    const jobs = items.map(fromRemoteOk).filter((j) => j.link && isTechRole(j.title));
    return { jobs, report: { ats: 'remoteok', board: 'remoteok', ok: true, totalPostings: items.length, techJobs: jobs.length } };
  } catch (err) {
    return { jobs: [], report: { ats: 'remoteok', board: 'remoteok', ok: false, error: err.message } };
  }
}

function loadCompanies() {
  const cfg = JSON.parse(fs.readFileSync(COMPANIES_PATH, 'utf8'));
  const names = cfg.displayNames || {};
  const list = [];
  for (const ats of Object.keys(BOARDS)) {
    for (const board of cfg[ats] || []) {
      const b = String(board).trim();
      list.push({ ats, board: b, name: names[b] });
    }
  }
  return list;
}

/** Run tasks with a concurrency limit so we don't hammer anyone. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

/** Collect jobs from every configured company board + RemoteOK. */
async function collectCompanyJobs() {
  const companies = loadCompanies();
  const results = await mapLimit(companies, CONCURRENCY, ({ ats, board, name }) => fetchBoard(ats, board, name));
  results.push(await fetchRemoteOk());

  // De-duplicate by link (the same job can appear on RemoteOK and a company board)
  const seen = new Set();
  const jobs = [];
  for (const r of results) {
    for (const j of r.jobs) {
      if (seen.has(j.link)) continue;
      seen.add(j.link);
      jobs.push(j);
    }
  }
  return { jobs, reports: results.map((r) => r.report) };
}

module.exports = {
  collectCompanyJobs,
  fetchBoard,
  isTechRole,
  decodeEntities,
  fromGreenhouse,
  fromLever,
  fromAshby,
  fromRemoteOk,
};
