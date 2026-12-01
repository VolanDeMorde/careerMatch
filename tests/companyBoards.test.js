const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.CAREERMATCH_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'careermatch-boards-'));
// A tiny company list so the test only "fetches" three boards
const companiesPath = path.join(process.env.CAREERMATCH_DATA_DIR, 'companies.json');
fs.writeFileSync(companiesPath, JSON.stringify({ greenhouse: ['acme'], lever: ['leverco'], ashby: ['ashbyco', 'missing'] }));
process.env.CAREERMATCH_COMPANIES_PATH = companiesPath;

const boards = require('../sources/companyBoards');
const backend = require('../jobswipe_backend');

// Fake responses shaped like the real Greenhouse / Lever / Ashby / RemoteOK APIs (checked Nov 2026)
const FAKE = {
  'boards-api.greenhouse.io': { jobs: [
    { id: 1, title: 'Junior Software Engineer', company_name: 'Acme', location: { name: 'Remote - US' }, absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/1', updated_at: '2026-11-20T10:00:00Z',
      content: '&lt;p&gt;Build web apps with React and TypeScript.&lt;/p&gt;&lt;h3&gt;Requirements&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;JavaScript fundamentals&lt;/li&gt;&lt;/ul&gt;' },
    { id: 2, title: 'Account Executive', company_name: 'Acme', location: { name: 'NYC' }, absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/2', content: '' },
  ]},
  'api.lever.co': [
    { id: 'abc', text: 'Frontend Developer', categories: { location: 'Berlin', commitment: 'Full-time' }, workplaceType: 'remote', hostedUrl: 'https://jobs.lever.co/leverco/abc', createdAt: 1795000000000,
      description: '<p>Vue and CSS.</p>', lists: [{ text: 'What you bring', content: '<li>HTML and CSS experience</li>' }] },
  ],
  'api.ashbyhq.com': { jobs: [
    { id: 'x1', title: 'AI Engineer', location: 'Europe', isRemote: true, employmentType: 'FullTime', jobUrl: 'https://jobs.ashbyhq.com/ashbyco/x1', publishedAt: '2026-11-01T00:00:00Z', descriptionHtml: '<p>Python, PyTorch and LLMs.</p>', compensation: { compensationTierSummary: '€70K – €90K' } },
    { id: 'x2', title: 'Head of Marketing', location: 'London', jobUrl: 'https://jobs.ashbyhq.com/ashbyco/x2', descriptionHtml: '' },
  ]},
  'remoteok.com': [
    { legal: 'API Terms of Service: please link back' },
    { id: '9', position: 'Full Stack Developer', company: 'Remoteco', location: 'Worldwide', url: 'https://remoteok.com/remote-jobs/9', description: '<p>Node.js</p>', date: '2026-11-24T00:00:00Z' },
  ],
};

const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  const u = new URL(String(url));
  if (u.hostname === '127.0.0.1') return realFetch(url, opts);
  if (u.pathname.endsWith('/missing')) return { ok: false, status: 404, json: async () => ({}) };
  const body = FAKE[u.hostname];
  if (!body) return { ok: false, status: 503, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => body };
};
test.after(() => { global.fetch = realFetch; });

test('developer-role filter keeps dev jobs and drops the rest', () => {
  for (const t of ['Software Engineer Intern', 'Junior Frontend Developer', 'Machine Learning Engineer', 'iOS Engineer', 'QA Engineer', 'Analyst, Early Career (Full Stack)']) {
    assert.ok(boards.isTechRole(t), `should keep: ${t}`);
  }
  for (const t of ['Accounting Intern', 'Senior Lead, AI Pricing & Margin Strategy', 'Engineering Manager', 'Sales Engineer', 'Senior Customer Engineer', 'Account Executive', 'Senior Electrical Engineer', 'API Support Engineer']) {
    assert.ok(!boards.isTechRole(t), `should drop: ${t}`);
  }
});

test('collects from every board, drops non-dev roles, reports failures', async () => {
  const { jobs, reports } = await boards.collectCompanyJobs();
  assert.deepEqual(jobs.map((j) => j.title).sort(), ['AI Engineer', 'Frontend Developer', 'Full Stack Developer', 'Junior Software Engineer']);
  const missing = reports.find((r) => r.board === 'missing');
  assert.equal(missing.ok, false);
  assert.match(missing.error, /404/);
  assert.equal(reports.filter((r) => r.ok).length, 4); // 3 company boards + RemoteOK
});

test('jobs are normalized into full cards with skills, location and real apply links', async () => {
  const { jobs } = await boards.collectCompanyJobs();
  const cards = Object.fromEntries(jobs.map((j) => [j.title, backend.enrichJob(j)]));

  const gh = cards['Junior Software Engineer'];
  assert.equal(gh.company, 'Acme');
  assert.equal(gh.link, 'https://job-boards.greenhouse.io/acme/jobs/1');
  assert.ok(gh.skills.includes('React') && gh.skills.includes('TypeScript'));
  assert.doesNotMatch(gh.description, /&lt;|<p>/); // entity-encoded HTML was decoded and cleaned
  assert.deepEqual(gh.qualifications, ['JavaScript fundamentals']);

  assert.equal(cards['Frontend Developer'].location, 'Remote - Berlin');
  assert.equal(cards['AI Engineer'].location, 'Remote - Europe');
  assert.equal(cards['AI Engineer'].salary, '€70K – €90K');
  assert.equal(cards['Full Stack Developer'].link, 'https://remoteok.com/remote-jobs/9');
});

test('/api/jobs includes company-board jobs and ranks them for a junior web dev profile', async () => {
  await backend.refreshCompanyJobs();
  assert.equal(backend.getCompanyJobsPool().length, 4);
  assert.ok(backend.companyBoardsStatus.lastRefresh);

  const server = backend.app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const q = 'userId=me&roles=Frontend%20Developer&skills=React,TypeScript,JavaScript&location=Remote&experienceLevel=entry&limit=10';
    const data = await (await realFetch(`${base}/api/jobs?${q}`)).json();
    const titles = data.jobs.map((j) => j.title);
    assert.ok(titles.includes('Junior Software Engineer'));
    assert.ok(titles.includes('Frontend Developer'));
    assert.equal(data.jobs[0].title, 'Junior Software Engineer'); // React + TypeScript + junior = best match

    const status = await (await realFetch(`${base}/api/sources/status`)).json();
    assert.equal(status.boards.length, 5);
    assert.equal(status.jobCount, 4);
  } finally {
    server.close();
  }
});

test('displayNames in config set how Lever/Ashby companies are shown', async () => {
  fs.writeFileSync(companiesPath, JSON.stringify({ ashby: ['ashbyco'], displayNames: { ashbyco: 'AshbyCo Inc.' } }));
  const { jobs } = await boards.collectCompanyJobs();
  assert.equal(jobs.find((j) => j.title === 'AI Engineer').company, 'AshbyCo Inc.');
});
