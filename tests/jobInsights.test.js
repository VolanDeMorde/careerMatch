const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.CAREERMATCH_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'careermatch-insights-'));

const I = require('../sources/jobInsights');
const backend = require('../jobswipe_backend');

// Phrases below are taken from real postings (Greenhouse / Lever / Ashby / RemoteOK, Nov 2026)

test('location: remote reach is worldwide, regional, by country, or unclear', () => {
  const label = (loc, desc = '', hints = {}) => I.classifyLocation(loc, desc, hints).label;
  assert.equal(label('Remote - Global'), 'Remote · Worldwide');
  assert.equal(label('Worldwide', '', { workplaceType: 'remote' }), 'Remote · Worldwide');
  assert.equal(label('Remote', 'This role is fully remote, anywhere in the world.'), 'Remote · Worldwide');
  assert.equal(label('Remote - USA'), 'Remote · US only');
  assert.equal(label('Remote - San Francisco'), 'Remote · US only');
  assert.equal(label('Remote - Washington D.C.'), 'Remote · US only');
  assert.equal(label('Remote Canada'), 'Remote · Canada only');
  assert.equal(label('Remote - Europe'), 'Remote · Europe only');
  assert.equal(label('Remote - Latin America'), 'Remote · LATAM only');
  assert.equal(label('Remote', 'You must be based in the United Kingdom.'), 'Remote · UK only');
  assert.equal(label('Remote'), 'Remote · Countries not stated');
  assert.equal(label('USA', '', { workplaceType: 'remote' }), 'Remote · US only'); // Remotive/Jobicy are remote-only
  assert.equal(label('Hybrid - New York, NY'), 'Hybrid · New York, NY');
  assert.equal(label('San Mateo, CA, United States'), 'On-site · San Mateo, CA, United States');
});

test('"worldwide" describing the company is not a worldwide-remote job', () => {
  const loc = I.classifyLocation('Remote', 'We serve Claude to millions of users worldwide.');
  assert.equal(loc.remoteScope, 'unclear');
});

test('remote eligibility from your home country', () => {
  const emea = I.classifyLocation('Remote - EMEA');
  assert.equal(I.remoteEligibility(emea, 'Cyprus'), true);
  assert.equal(I.remoteEligibility(emea, 'United States'), false);
  assert.equal(I.remoteEligibility(I.classifyLocation('Remote - Global'), 'Brazil'), true);
  assert.equal(I.remoteEligibility(I.classifyLocation('Remote - USA'), 'Cyprus'), false);
  assert.equal(I.remoteEligibility(I.classifyLocation('Remote'), 'Cyprus'), 'unclear');
  assert.equal(I.normalizeCountry('usa'), 'United States');
  assert.equal(I.normalizeCountry('UK'), 'United Kingdom');
});

test('visa sponsorship: yes / no / unknown', () => {
  const v = (d) => I.detectVisa(d).visa;
  assert.equal(v('We are able to offer visa sponsorship for this role, but do require that someone is based in Spain.'), 'yes');
  assert.equal(v("Visa sponsorship: We do sponsor visas! However, we aren't able to successfully sponsor visas for every role and every candidate."), 'yes');
  assert.equal(v('✅ We can sponsor visas 📍This role can be based in our London office.'), 'yes');
  assert.equal(v('Please note that visa sponsorship is not available for this position.'), 'no');
  assert.equal(v('This role is not eligible for visa sponsorship, including H-1B transfers.'), 'no');
  assert.equal(v('You must be authorized to work in the United States without the need for employer sponsorship.'), 'no');
  assert.equal(v('Veeva Systems does not anticipate providing sponsorship for employment visa status (e.g., H-1B, OPT).'), 'no');
  assert.equal(v('Comply with export laws without sponsorship for an export license.'), 'unknown');
  assert.equal(v('Great team, great product.'), 'unknown');
  assert.equal(I.detectVisa('Company visa sponsorship and relocation assistance details will be provided.').relocation, true);
});

test('salary: ranges, currencies, hourly/monthly, and things that are not salaries', () => {
  const s = (t, o) => I.parseSalary(t, o);
  assert.equal(s('CAN base pay range per year: $145,000 - $205,000').text, 'CA$145K–CA$205K/yr');
  assert.equal(s('GBR base pay range per year: £113,000 - £161,000').currency, 'GBP');
  assert.equal(s('ESP base pay range per year: €86.000 - €122.000').text, '€86K–€122K/yr');
  assert.equal(s('Annual Salary: $285,000 &mdash; $380,000 USD').text, '$285K–$380K/yr');
  assert.equal(s('The range for this position in the Toronto area is CAD $40 - CAD $45 per hour. Salary ranges are dependent').text, 'CA$83K–CA$94K/yr');
  assert.equal(s('salary range for this position is estimated to be $10,500/month.').min, 126000);
  assert.equal(s('Starting Salary: $115,000 annually.').text, '$115K/yr');
  assert.equal(s('€70K – €90K • Offers Equity', { requireContext: false }).text, '€70K–€90K/yr');
  assert.equal(s('$50B+ GMV and 500k merchants'), null);
  const eur = s('Salary: €80,000 - €100,000');
  assert.ok(eur.approxUsd && eur.usdMin > 80000);
});

test('package perks', () => {
  const perks = I.detectPerks('Competitive salary plus equity, a 401(k) match, unlimited PTO, 16 weeks parental leave and a $1,000 learning budget.')
    .map((p) => p.key);
  assert.deepEqual(perks.sort(), ['equity', 'learning', 'parental', 'pto', 'retirement'].sort());
});

test('nomad-friendly = can be done from any country', () => {
  assert.equal(I.analyzeJob({ location: 'Remote - Global', description: '' }).nomadFriendly, true);
  assert.equal(I.analyzeJob({ location: 'Remote - USA', description: '' }).nomadFriendly, false);
  assert.equal(I.analyzeJob({ location: 'Remote', description: 'Digital nomads welcome.' }).nomadFriendly, true);
});

test('filters: where you can work, visa, nomad and salary', () => {
  const job = (location, description = '', extra = {}) => backend.withInsights({ location, description, salary: '', ...extra });
  const jobs = {
    global: job('Remote - Global', 'Salary: $90,000 - $120,000. We sponsor visas.'),
    emea: job('Remote - EMEA', 'Visa sponsorship is not available.'),
    usOnly: job('Remote - USA', 'Salary: $150,000 - $180,000'),
    unclear: job('Remote'),
    limassol: job('Limassol, Cyprus'),
    london: job('Hybrid - London, UK', 'Salary: £40,000 - £50,000'),
  };
  const pick = (q) => Object.keys(jobs).filter((k) => backend.passesWorkFilters(jobs[k], backend.parseWorkFilters(q)));

  // Living in Cyprus: worldwide + EMEA remote, unclear remote, and on-site/hybrid in Cyprus
  assert.deepEqual(pick({ country: 'Cyprus' }), ['global', 'emea', 'unclear', 'limassol']);
  assert.deepEqual(pick({ country: 'Cyprus', includeUnclear: '0' }), ['global', 'emea', 'limassol']);
  assert.deepEqual(pick({ country: 'Cyprus', workModes: 'remote', remoteReach: 'global' }), ['global']);
  assert.deepEqual(pick({ country: 'Cyprus', workModes: 'remote', remoteReach: 'any' }), ['global', 'emea', 'usOnly', 'unclear']);
  // Open to moving to London
  assert.deepEqual(pick({ country: 'Cyprus', workModes: 'hybrid,onsite', onsiteLocation: 'London' }), ['london']);
  // Visa
  assert.deepEqual(pick({ workModes: 'remote', remoteReach: 'any', visa: 'yes' }), ['global']);
  assert.ok(!pick({ workModes: 'remote', remoteReach: 'any', visa: 'not_no' }).includes('emea'));
  // Nomad
  assert.deepEqual(pick({ workModes: 'remote', remoteReach: 'any', nomad: '1' }), ['global']);
  // Salary: £50K ≈ $63K is below $80K; jobs without salary stay unless hidden
  assert.deepEqual(pick({ remoteReach: 'any', onsiteLocation: ' ', minSalaryUsd: '80000' }).sort(), ['emea', 'global', 'limassol', 'unclear', 'usOnly'].sort());
  assert.deepEqual(pick({ remoteReach: 'any', minSalaryUsd: '80000', hideNoSalary: '1' }).sort(), ['global', 'usOnly']);
});
