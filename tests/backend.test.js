const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Use a throwaway data folder so tests never touch your real saved jobs
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'careermatch-test-'));
process.env.CAREERMATCH_DATA_DIR = DATA_DIR;

const {
  app,
  calculateDynamicMatchScore,
  buildSearchQuery,
  isExperienceLevelMatch,
  extractCvProfileData,
} = require('../jobswipe_backend');

let server;
let base;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(() => {
  server.close();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});

const sampleJob = {
  id: 'test_job_1',
  title: 'Data Analyst',
  company: 'Acme',
  location: 'Remote',
  description: 'We use SQL, Python and Tableau every day.',
  skills: ['SQL', 'Python', 'Tableau'],
  link: 'https://example.com/job/1',
  source: 'Remotive Direct',
};

test('GET /api/health returns ok', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('GET /api/jobs requires userId', async () => {
  const res = await fetch(`${base}/api/jobs`);
  assert.equal(res.status, 400);
});

test('right swipe is saved to disk and returned by /api/saved-jobs', async () => {
  const swipe = await fetch(`${base}/api/swipe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'me', jobId: sampleJob.id, direction: 'right', job: sampleJob }),
  });
  assert.equal(swipe.status, 200);

  const saved = await (await fetch(`${base}/api/saved-jobs?userId=me`)).json();
  assert.equal(saved.count, 1);
  assert.equal(saved.jobs[0].title, 'Data Analyst');

  const onDisk = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'user_data.json'), 'utf8'));
  assert.equal(onDisk.userSwipes.me[sampleJob.id], 'right');
  assert.equal(onDisk.savedJobs.me[sampleJob.id].company, 'Acme');
  assert.ok(onDisk.userSkillWeights.me.sql >= 1);
});

test('left swipe un-saves a job', async () => {
  await fetch(`${base}/api/swipe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'me', jobId: sampleJob.id, direction: 'left' }),
  });
  const saved = await (await fetch(`${base}/api/saved-jobs?userId=me`)).json();
  assert.equal(saved.count, 0);
});

test('match score is 0-100 and separates good from bad matches', () => {
  const profile = { skills: ['SQL', 'Python', 'Tableau'], roles: ['Data Analyst'] };
  const good = calculateDynamicMatchScore('nobody', sampleJob, '', 'Remote', 'mid', profile);
  const bad = calculateDynamicMatchScore('nobody', {
    id: 'x', title: 'Senior Sales Director', location: 'Berlin', description: 'Close enterprise deals.', skills: ['Salesforce'],
  }, '', 'Remote', 'mid', profile);

  assert.ok(good >= 80, `expected strong match, got ${good}`);
  assert.ok(bad <= 20, `expected weak match, got ${bad}`);
  assert.ok(good <= 100 && bad >= 0);
});

test('search query is built from resume roles and skills', () => {
  const q = buildSearchQuery({ keywords: '', roles: ['Data Analyst'], skills: ['SQL', 'Python'], category: 'all', expLevel: 'mid' });
  assert.equal(q, '"Data Analyst" SQL Python');

  const explicit = buildSearchQuery({ keywords: 'react', roles: ['Data Analyst'], skills: [], category: 'all', expLevel: 'junior' });
  assert.equal(explicit, 'Junior react');
});

test('experience filter blocks senior roles for entry-level searches', () => {
  assert.equal(isExperienceLevelMatch('Senior Engineer', '', 'entry'), false);
  assert.equal(isExperienceLevelMatch('Junior Engineer', '', 'entry'), true);
});

test('CV parser extracts skills and roles from text', () => {
  const parsed = extractCvProfileData('Jane Doe\nData Analyst\nSkills: SQL, Python, Tableau, Excel');
  assert.ok(parsed.skills.includes('SQL'));
  assert.ok(parsed.skills.includes('Python'));
  assert.ok(parsed.roles.includes('Data Analyst'));
  assert.equal(parsed.headline, 'Data Analyst');
});

test('profileSearch=1 searches by resume roles even with an auto-picked category', () => {
  // buildSearchQuery is what /api/jobs uses once it decides to search by profile
  const q = buildSearchQuery({ keywords: '', roles: ['Data Analyst'], skills: ['SQL'], category: 'data', expLevel: 'mid' });
  assert.equal(q, '"Data Analyst" SQL');
});

// ─── Resume upload (/api/parse-cv) ───────────────────────────────────────────
async function uploadCv(filename, type) {
  const form = new FormData();
  const bytes = fs.readFileSync(path.join(__dirname, 'fixtures', filename));
  form.append('cv', new Blob([bytes], { type }), filename);
  const res = await fetch(`${base}/api/parse-cv`, { method: 'POST', body: form });
  return { status: res.status, body: await res.json() };
}

for (const file of ['resume-reportlab.pdf', 'resume-chrome.pdf']) {
  test(`PDF resume is parsed: ${file}`, async () => {
    // resume-reportlab.pdf made the old pdf-parse v1 fail with "bad XRef entry"
    const { status, body } = await uploadCv(file, 'application/pdf');
    assert.equal(status, 200);
    assert.ok(body.extractedSkills.includes('SQL'));
    assert.ok(body.extractedSkills.includes('Tableau'));
    assert.deepEqual(body.extractedRoles, ['Data Analyst']);
  });
}

test('DOCX resume is parsed', async () => {
  const { status, body } = await uploadCv('resume.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(status, 200);
  assert.ok(body.extractedSkills.includes('React'));
  assert.deepEqual(body.extractedRoles, ['Frontend Engineer']);
});

test('scanned PDF with no text gives a clear error instead of empty results', async () => {
  const { status, body } = await uploadCv('scanned-no-text.pdf', 'application/pdf');
  assert.equal(status, 422);
  assert.match(body.error, /No readable text/);
});

test('unsupported file type gives a clear error', async () => {
  const form = new FormData();
  form.append('cv', new Blob([Buffer.from('fake image bytes')], { type: 'image/png' }), 'photo.png');
  const res = await fetch(`${base}/api/parse-cv`, { method: 'POST', body: form });
  assert.equal(res.status, 422);
  assert.match((await res.json()).error, /Unsupported file type/);
});
