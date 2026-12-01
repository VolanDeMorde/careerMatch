/**
 * Job insights: reads a posting's location text and description and works out
 *   - workplace:   remote / hybrid / onsite
 *   - remote reach: worldwide, a region (e.g. Europe), or specific countries
 *   - visa sponsorship: yes / no / unknown (+ relocation support)
 *   - salary: parsed range, annualized, with an approximate USD equivalent
 *   - package: equity, bonus, health, pension/401k, PTO, parental leave, learning budget...
 *
 * All rules were written against ~4,300 real postings (Greenhouse, Lever, Ashby,
 * RemoteOK, Remotive, Jobicy, Arbeitnow) in Nov 2026. Everything is a best-effort read
 * of free text: "unknown" means the posting doesn't say, not that the answer is no.
 */

// ─── Geography ───────────────────────────────────────────────────────────────
// country -> { aliases, regions }. Regions are what remote postings restrict to.
const EU = ['Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'France',
  'Germany', 'Greece', 'Hungary', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Netherlands', 'Poland',
  'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden'];
const EUROPE_NON_EU = ['United Kingdom', 'Switzerland', 'Norway', 'Iceland', 'Serbia', 'Ukraine', 'Bosnia and Herzegovina',
  'North Macedonia', 'Albania', 'Montenegro', 'Moldova', 'Georgia', 'Armenia', 'Turkey'];
const MIDDLE_EAST = ['United Arab Emirates', 'Saudi Arabia', 'Israel', 'Qatar', 'Jordan', 'Lebanon', 'Egypt', 'Bahrain', 'Kuwait', 'Oman'];
const AFRICA = ['South Africa', 'Nigeria', 'Kenya', 'Egypt', 'Morocco', 'Ghana', 'Tunisia', 'Rwanda', 'Uganda', 'Ethiopia'];
const NORTH_AMERICA = ['United States', 'Canada', 'Mexico'];
const LATAM = ['Mexico', 'Brazil', 'Argentina', 'Colombia', 'Chile', 'Peru', 'Uruguay', 'Costa Rica', 'Ecuador', 'Guatemala',
  'Dominican Republic', 'Panama', 'Bolivia', 'Paraguay', 'Venezuela', 'El Salvador', 'Honduras'];
const ASIA = ['India', 'Singapore', 'Japan', 'China', 'Hong Kong', 'South Korea', 'Taiwan', 'Philippines', 'Vietnam', 'Indonesia',
  'Malaysia', 'Thailand', 'Pakistan', 'Bangladesh', 'Sri Lanka', 'Nepal'];
const OCEANIA = ['Australia', 'New Zealand'];

const REGIONS = {
  eu: EU,
  europe: [...EU, ...EUROPE_NON_EU],
  emea: [...EU, ...EUROPE_NON_EU, ...MIDDLE_EAST, ...AFRICA],
  'middle east': MIDDLE_EAST,
  africa: AFRICA,
  'north america': NORTH_AMERICA,
  latam: LATAM,
  americas: [...new Set([...NORTH_AMERICA, ...LATAM])],
  asia: ASIA,
  apac: [...ASIA, ...OCEANIA],
  oceania: OCEANIA,
};
const REGION_ALIASES = {
  eu: ['eu', 'european union', 'eu timezones?'],
  europe: ['europe', 'european', 'cet', 'cest', 'european timezones?'],
  emea: ['emea'],
  'middle east': ['middle east', 'mena'],
  africa: ['africa'],
  'north america': ['north america', 'us\\s*(?:&|and|/)\\s*canada', 'usa?\\s*(?:&|and|/)\\s*canada'],
  latam: ['latam', 'latin america', 'south america'],
  americas: ['americas'],
  asia: ['asia'],
  apac: ['apac', 'asia[- ]pacific'],
  oceania: ['oceania', 'anz'],
};

// Common ways postings write each country (lowercase, matched on word boundaries)
const COUNTRY_ALIASES = {
  'United States': ['united states', 'united states of america', 'usa', 'u\\.s\\.a?\\.?', 'us'],
  'United Kingdom': ['united kingdom', 'uk', 'u\\.k\\.', 'great britain', 'britain', 'england', 'scotland', 'wales', 'gbr'],
  'United Arab Emirates': ['united arab emirates', 'uae', 'dubai', 'abu dhabi'],
  'South Korea': ['south korea', 'korea'],
  'Czechia': ['czechia', 'czech republic'],
  'Netherlands': ['netherlands', 'the netherlands', 'holland'],
  'Germany': ['germany', 'deutschland'],
  'Spain': ['spain', 'esp'],
  'Canada': ['canada', 'can'],
};
const ALL_COUNTRIES = [...new Set(Object.values(REGIONS).flat())];
for (const c of ALL_COUNTRIES) {
  if (!COUNTRY_ALIASES[c]) COUNTRY_ALIASES[c] = [c.toLowerCase()];
}

// Tech-hub cities and US/Canadian states, so "San Francisco, CA" or "Remote - Toronto" resolve to a country
const CITY_COUNTRY = {
  'san francisco': 'United States', 'new york': 'United States', 'nyc': 'United States', 'seattle': 'United States',
  'austin': 'United States', 'boston': 'United States', 'chicago': 'United States', 'los angeles': 'United States',
  'denver': 'United States', 'atlanta': 'United States', 'mountain view': 'United States', 'san mateo': 'United States',
  'palo alto': 'United States', 'menlo park': 'United States', 'sunnyvale': 'United States', 'san jose': 'United States',
  'foster city': 'United States', 'washington,? d\\.?c\\.?': 'United States', 'miami': 'United States',
  'bellevue': 'United States', 'pittsburgh': 'United States', 'portland': 'United States', 'bay area': 'United States',
  'toronto': 'Canada', 'vancouver': 'Canada', 'montreal': 'Canada', 'ottawa': 'Canada', 'waterloo': 'Canada',
  'london': 'United Kingdom', 'manchester': 'United Kingdom', 'edinburgh': 'United Kingdom', 'dublin': 'Ireland',
  'berlin': 'Germany', 'munich': 'Germany', 'hamburg': 'Germany', 'paris': 'France', 'amsterdam': 'Netherlands',
  'madrid': 'Spain', 'barcelona': 'Spain', 'lisbon': 'Portugal', 'stockholm': 'Sweden', 'copenhagen': 'Denmark',
  'zurich': 'Switzerland', 'warsaw': 'Poland', 'prague': 'Czechia', 'vienna': 'Austria', 'milan': 'Italy',
  'tel aviv': 'Israel', 'bengaluru': 'India', 'bangalore': 'India', 'gurugram': 'India', 'gurgaon': 'India',
  'hyderabad': 'India', 'pune': 'India', 'mumbai': 'India', 'tokyo': 'Japan', 'seoul': 'South Korea',
  'sydney': 'Australia', 'melbourne': 'Australia', 'sao paulo': 'Brazil', 'são paulo': 'Brazil', 'mexico city': 'Mexico',
  'limassol': 'Cyprus', 'nicosia': 'Cyprus', 'athens': 'Greece',
};
const US_STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC';
const US_STATE_NAMES = ['alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware', 'florida',
  'georgia \\(us\\)', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana', 'maine', 'maryland',
  'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire',
  'new jersey', 'new mexico', 'north carolina', 'north dakota', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode island',
  'south carolina', 'south dakota', 'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'wisconsin', 'wyoming'];
const CA_PROVINCES = 'ON|BC|QC|AB|MB|NS|SK|NB';

const wordRe = (alts) => new RegExp(`(?:^|[^a-z])(?:${alts.join('|')})(?=$|[^a-z])`, 'i');
const COUNTRY_RES = Object.entries(COUNTRY_ALIASES).map(([country, aliases]) => [country, wordRe(aliases)]);
const CITY_RES = Object.entries(CITY_COUNTRY).map(([city, country]) => [wordRe([city]), country]);
const REGION_RES = Object.entries(REGION_ALIASES).map(([region, aliases]) => [region, wordRe(aliases)]);
const US_STATE_ABBR_RE = new RegExp(`(?:,|-|\\s)\\s*(?:${US_STATES})(?=$|[\\s,;|)])`); // case-sensitive on purpose
const US_STATE_NAME_RE = wordRe(US_STATE_NAMES);
const CA_PROVINCE_RE = new RegExp(`,\\s*(?:${CA_PROVINCES})(?=$|[\\s,;|)])`);

const GLOBAL_LOCATION_RE = /\b(worldwide|world[- ]?wide|anywhere|global(ly)?|international|remote[- ]?first,? anywhere)\b/i;
// Strict phrases only: "worldwide" alone in a description usually describes the company, not the job
const GLOBAL_DESC_RE = /\b(work from anywhere( in the world)?|anywhere in the world|from any country|in any country|any time ?zone|fully remote,? (?:worldwide|globally|anywhere)|remote \(?(?:worldwide|global|anywhere)\)?|open to (?:candidates|applicants) (?:from |in |located )?(?:anywhere|any (?:country|location))|regardless of (?:your )?(?:location|country)|location[- ]independent|we hire (?:globally|anywhere|worldwide))\b/i;

/** Countries and regions named in a piece of location text. */
function findPlaces(text = '') {
  const countries = new Set();
  const regions = new Set();
  const lower = text.toLowerCase();
  for (const [country, re] of COUNTRY_RES) if (re.test(lower)) countries.add(country);
  for (const [re, country] of CITY_RES) if (re.test(lower)) countries.add(country);
  if (US_STATE_ABBR_RE.test(text) || US_STATE_NAME_RE.test(lower)) countries.add('United States');
  if (CA_PROVINCE_RE.test(text)) countries.add('Canada');
  for (const [region, re] of REGION_RES) if (re.test(lower)) regions.add(region);
  // "us" also matches plain English in descriptions ("join us"); only trust it in short location strings
  return { countries: [...countries], regions: [...regions] };
}

/** "Must be based in the US", "US only", "authorized to work in the United States"... */
function restrictionFromDescription(desc = '') {
  const m = desc.match(/\b(?:must|need to|required to|should) (?:be |reside |live |currently )*(?:based|located|living|residing|reside|live) (?:in|within) (?:the )?([A-Z][A-Za-z.]+(?: [A-Z][A-Za-z.]+){0,3})/)
    || desc.match(/\b(?:authori[sz]ed|eligible) to work in (?:the )?([A-Z][A-Za-z.]+(?: [A-Z][A-Za-z.]+){0,3})/)
    || desc.match(/\b(US|USA|UK|EU|Canada|Europe)[- ]only\b/)
    || desc.match(/\bremote (?:with)?in (?:the )?([A-Z][A-Za-z.]+(?: [A-Z][A-Za-z.]+){0,2})/);
  if (!m) return null;
  const places = findPlaces(m[1]);
  return places.countries.length || places.regions.length ? places : null;
}

/**
 * Work out where a job can be done from.
 * hints.workplaceType: structured value from the job board, when it has one ("remote", "hybrid", "onsite").
 */
function classifyLocation(location = '', description = '', hints = {}) {
  const loc = String(location || '');
  const lowerLoc = loc.toLowerCase();
  const hint = String(hints.workplaceType || '').toLowerCase();

  let workplace;
  const saysRemote = /remote|anywhere|worldwide|wfh/.test(lowerLoc);
  if (saysRemote || hint === 'remote') workplace = 'remote';
  else if (/hybrid/.test(lowerLoc) || hint === 'hybrid') workplace = 'hybrid';
  else if (/distributed/.test(lowerLoc)) workplace = 'remote';
  else if (loc.trim() && !/not specified/.test(lowerLoc)) workplace = 'onsite';
  else workplace = 'unknown';

  const places = findPlaces(loc);
  let remoteScope = null; // 'global' | 'region' | 'country' | 'unclear'
  let remoteCountries = [];
  let remoteRegions = [];

  if (workplace === 'remote') {
    if (GLOBAL_LOCATION_RE.test(loc) && !places.countries.length && !places.regions.length) {
      remoteScope = 'global';
    } else if (places.countries.length || places.regions.length) {
      remoteCountries = places.countries;
      remoteRegions = places.regions;
      remoteScope = remoteRegions.length && !remoteCountries.length ? 'region' : 'country';
    } else if (GLOBAL_DESC_RE.test(description)) {
      remoteScope = 'global';
    } else {
      const restricted = restrictionFromDescription(description);
      if (restricted) {
        remoteCountries = restricted.countries;
        remoteRegions = restricted.regions;
        remoteScope = remoteRegions.length && !remoteCountries.length ? 'region' : 'country';
      } else {
        remoteScope = 'unclear';
      }
    }
  }

  return {
    workplace,
    remoteScope,
    remoteCountries,
    remoteRegions,
    countries: places.countries,
    label: locationLabel(workplace, remoteScope, remoteCountries, remoteRegions, loc),
  };
}

const SHORT = { 'United States': 'US', 'United Kingdom': 'UK', 'United Arab Emirates': 'UAE' };
const REGION_LABEL = { eu: 'EU', emea: 'EMEA', apac: 'APAC', latam: 'LATAM', 'middle east': 'Middle East', 'north america': 'North America' };
const titleRegion = (r) => REGION_LABEL[r] || r.replace(/\b\w/g, (c) => c.toUpperCase());

function locationLabel(workplace, scope, countries, regions, loc) {
  if (workplace === 'remote') {
    if (scope === 'global') return 'Remote · Worldwide';
    if (scope === 'unclear') return 'Remote · Countries not stated';
    const names = [...regions.map(titleRegion), ...countries.map((c) => SHORT[c] || c)];
    return `Remote · ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` +${names.length - 3}` : ''} only`;
  }
  if (workplace === 'hybrid') return `Hybrid${loc && !/^hybrid$/i.test(loc.trim()) ? ` · ${loc.replace(/hybrid\s*[-–:]?\s*/i, '')}` : ''}`;
  if (workplace === 'onsite') return `On-site · ${loc}`;
  return 'Location not stated';
}

/** Resolve a user-typed country ("usa", "UK", "Cyprus") to the canonical name. */
function normalizeCountry(input = '') {
  const lower = String(input).trim().toLowerCase();
  if (!lower) return null;
  for (const [country, re] of COUNTRY_RES) if (re.test(lower)) return country;
  return null;
}

function regionsOfCountry(country) {
  return Object.entries(REGIONS).filter(([, list]) => list.includes(country)).map(([r]) => r);
}

/**
 * Can someone living in `homeCountry` do this remote job?
 * Returns true / false, or 'unclear' when the posting doesn't say where remote is allowed.
 */
function remoteEligibility(insight, homeCountry) {
  if (!insight || insight.workplace !== 'remote') return false;
  if (insight.remoteScope === 'global') return true;
  if (insight.remoteScope === 'unclear') return 'unclear';
  if (!homeCountry) return insight.remoteScope === 'global';
  if (insight.remoteCountries.includes(homeCountry)) return true;
  const mine = regionsOfCountry(homeCountry);
  return insight.remoteRegions.some((r) => mine.includes(r));
}

// ─── Visa sponsorship ───────────────────────────────────────────────────────
const VISA_TOPIC = /sponsor|visa|immigration|work (?:authori[sz]ation|permit)|h-?1b/i;
const VISA_NO = [
  /\b(?:not|unable|aren'?t able|are not able|cannot|can'?t|do not|does not|don'?t|doesn'?t|will not|won'?t|no longer|not currently|currently not)\b[^.]{0,60}\bsponsor/i,
  /\bsponsorship(?: support)?\s+(?:is|are)\s+(?:currently\s+)?(?:not|un)\s?(?:available|offered|provided|possible)/i,
  /\bnot\s+(?:be\s+)?eligible\s+for\b[^.]{0,40}\bsponsorship/i,
  /\bwithout\s+(?:the\s+need\s+for\s+)?(?:current\s+or\s+future\s+|employer\s+|visa\s+|any\s+)*sponsorship/i,
  /\bdoes\s+not\s+anticipate\s+providing\s+sponsorship/i,
  /\bwithout\s+visa\s+sponsorship/i,
];
const VISA_YES = [
  /\b(?:we|company|can|will|do|are able to|happy to|able to)\b[^.]{0,30}\bsponsor(?:s)?\s+(?:a\s+|your\s+|work\s+|employment\s+)?visas?/i,
  /\b(?:offer|provide|offers|provides)\s+(?:visa\s+)?sponsorship/i,
  /\bvisa\s+sponsorship\s+(?:is\s+)?(?:available|provided|offered)\b/i,
  /\bvisa\s+sponsorship\s+and\s+relocation/i,
  /\bwe\s+do\s+sponsor/i,
];
// Sentences that mention sponsorship but are caveats, not a yes/no for this role
const VISA_IGNORE = /for every role|outside of (?:engineering|product)|existing visa transfers|bin sponsorship|sponsorship models|mastercard|card network|export licen[cs]e|export control/i;

function detectVisa(description = '') {
  const sentences = String(description).split(/(?<=[.!?])\s+|\n+/).filter((s) => VISA_TOPIC.test(s) && !VISA_IGNORE.test(s));
  let yes = false;
  let no = false;
  for (const s of sentences) {
    if (VISA_NO.some((re) => re.test(s))) no = true;
    else if (VISA_YES.some((re) => re.test(s))) yes = true;
  }
  // An explicit "we sponsor" wins: postings that say yes usually add caveats that look like a no
  const visa = yes ? 'yes' : no ? 'no' : 'unknown';
  const relocation = /\brelocation\s+(?:assistance|support|package|bonus|stipend|help)\b|\b(?:offer|provide|provides|offers)\s+relocation\b|\bhelp\s+(?:you\s+)?relocate\b/i.test(description)
    && !/\bno\s+relocation\b|\brelocation\s+(?:is\s+)?not\s+(?:available|offered|provided)/i.test(description);
  return { visa, relocation };
}

// ─── Salary ─────────────────────────────────────────────────────────────────
// Rough conversion rates to USD, only for comparing jobs in different currencies.
// Edit these if they drift; the job always shows the original currency.
const USD_RATE = {
  USD: 1, EUR: 1.08, GBP: 1.27, CAD: 0.72, AUD: 0.65, NZD: 0.6, CHF: 1.12, SGD: 0.74, INR: 0.012, JPY: 0.0067,
  PLN: 0.25, SEK: 0.095, NOK: 0.093, DKK: 0.145, BRL: 0.18, MXN: 0.055, ILS: 0.27, CZK: 0.043, HKD: 0.13, AED: 0.27,
};
const SYMBOL = { USD: '$', EUR: '€', GBP: '£', CAD: 'CA$', AUD: 'A$', NZD: 'NZ$', SGD: 'S$', INR: '₹', JPY: '¥', CHF: 'CHF ' };

const CUR = '(?:(?:USD|CAD|AUD|NZD|SGD)\\s?\\$|US\\$|CA\\$|C\\$|A\\$|AU\\$|NZ\\$|S\\$|\\$|€|£|₹|¥|USD|EUR|GBP|CAD|AUD|NZD|CHF|SGD|INR|PLN|SEK|NOK|DKK|BRL|MXN|ILS|CZK|HKD|AED)';
const NUM = '(\\d{1,3}(?:[,.\\s]\\d{3})+|\\d+(?:\\.\\d+)?)\\s?([kK])?';
const RANGE_RE = new RegExp(`(${CUR})?\\s?${NUM}\\s?(${CUR})?\\s*(?:-|–|—|to)\\s*(${CUR})?\\s?${NUM}\\s?(${CUR})?`, 'g');
const SINGLE_RE = new RegExp(`(${CUR})\\s?${NUM}`, 'g');
const SALARY_CONTEXT = /salary|pay|comp\b|compensation|base|range|ote|earn|annual|per year|\/\s?y(?:ea)?r|per annum|p\.a\.|stipend|wage|\bhourly\b|per hour/i;

function currencyOf(token = '', nearby = '') {
  const t = token.toUpperCase();
  if (/CA\$|C\$|CAD/.test(t)) return 'CAD';
  if (/^USD\s?\$/.test(t)) return 'USD';
  if (/A\$|AU\$|AUD/.test(t)) return 'AUD';
  if (/NZ\$|NZD/.test(t)) return 'NZD';
  if (/S\$|SGD/.test(t)) return 'SGD';
  if (t.includes('€') || t === 'EUR') return 'EUR';
  if (t.includes('£') || t === 'GBP') return 'GBP';
  if (t.includes('₹') || t === 'INR') return 'INR';
  if (t.includes('¥') || t === 'JPY') return 'JPY';
  if (/^[A-Z]{3}$/.test(t) && USD_RATE[t]) return t;
  if (t.includes('$')) {
    // "$" next to a country hint: "CAN base pay range: $145,000" is Canadian dollars
    if (/\b(?:CAN|CAD|Canada|Canadian)\b/.test(nearby)) return 'CAD';
    if (/\b(?:AUD|Australia)\b/.test(nearby)) return 'AUD';
    if (/\b(?:SGD|Singapore)\b/.test(nearby)) return 'SGD';
    return 'USD';
  }
  return null;
}

function toNumber(raw, k) {
  if (!raw) return NaN;
  let s = raw.replace(/\s/g, '');
  // "86.000" (European thousands) vs "86.5" (decimal)
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  return k ? n * 1000 : n;
}

function periodOf(context) {
  if (/per hour|\/\s?h(?:ou)?r\b|hourly/i.test(context)) return 'hour';
  if (/per month|\/\s?mo(?:nth)?\b|monthly/i.test(context)) return 'month';
  return 'year';
}

const ANNUAL = { year: 1, month: 12, hour: 2080 };
const plausibleAnnual = (n) => n >= 10000 && n <= 2000000;

function buildSalary(min, max, currency, period) {
  const annualMin = min * ANNUAL[period];
  const annualMax = max * ANNUAL[period];
  if (!plausibleAnnual(annualMin) || !plausibleAnnual(annualMax) || annualMax < annualMin) return null;
  const rate = USD_RATE[currency] || null;
  const fmt = (n) => (n >= 1000 ? `${Math.round(n / 1000)}K` : String(n));
  const sym = SYMBOL[currency] || `${currency} `;
  return {
    min: annualMin,
    max: annualMax,
    currency,
    text: annualMin === annualMax ? `${sym}${fmt(annualMin)}/yr` : `${sym}${fmt(annualMin)}–${sym}${fmt(annualMax)}/yr`,
    usdMin: rate ? Math.round(annualMin * rate) : null,
    usdMax: rate ? Math.round(annualMax * rate) : null,
    approxUsd: currency !== 'USD',
  };
}

/**
 * Find a pay range in text. With requireContext, a nearby word like "salary" or "pay range"
 * is needed (descriptions mention money for other reasons, e.g. "$50B GMV").
 */
function parseSalary(text = '', { requireContext = true } = {}) {
  // Dashes often arrive as HTML entities ("$217,000 &mdash; $303,000")
  const str = String(text).replace(/&(?:mdash|ndash|#8211|#8212);/g, ' – ').replace(/&nbsp;/g, ' ');
  for (const m of str.matchAll(RANGE_RE)) {
    const [whole, c1, n1, k1, c2, c3, n2, k2, c4] = m;
    const curToken = c1 || c2 || c3 || c4;
    if (!curToken) continue;
    const before = str.slice(Math.max(0, m.index - 90), m.index);
    const after = str.slice(m.index + whole.length, m.index + whole.length + 40);
    if (requireContext && !SALARY_CONTEXT.test(before + whole + after)) continue;
    const currency = currencyOf(curToken, before);
    if (!currency) continue;
    // "80-120k": a k on the second number applies to both
    const kk = k1 || (k2 && toNumber(n1) < 1000 ? k2 : '');
    const result = buildSalary(toNumber(n1, kk), toNumber(n2, k2), currency, periodOf(after + before.slice(-30)));
    if (result) return result;
  }
  // Single figure: "Starting Salary: $115,000 annually"
  for (const m of str.matchAll(SINGLE_RE)) {
    const before = str.slice(Math.max(0, m.index - 60), m.index);
    if (!/salary|base pay|compensation|stipend|pay(?: is)?:?\s*$/i.test(before)) continue;
    const currency = currencyOf(m[1], before);
    const n = toNumber(m[2], m[3]);
    const after = str.slice(m.index + m[0].length, m.index + m[0].length + 40);
    const result = currency && buildSalary(n, n, currency, periodOf(after));
    if (result) return result;
  }
  return null;
}

// ─── Package / perks ────────────────────────────────────────────────────────
const PERKS = [
  ['equity', 'Equity', /\b(equity|stock options?|rsus?|esop|share options?|ownership stake)\b/i],
  ['bonus', 'Bonus', /\b(bonus|incentive (?:pay|award|plan)s?|profit[- ]sharing|commission)\b/i],
  ['health', 'Health cover', /\b(health(?:care)?(?: insurance| benefits| coverage| plan)|medical(?:,| and| insurance| coverage| plan)|dental|private health)\b/i],
  ['retirement', 'Pension / 401(k)', /\b(401\(?k\)?|pension|retirement (?:plan|savings|match|contribution))\b/i],
  ['pto', 'Generous time off', /\b(unlimited (?:pto|vacation|paid time off|holidays?)|flexible (?:pto|time off|vacation)|\d{2}\+? days? (?:of )?(?:paid )?(?:vacation|holidays?|pto|annual leave))\b/i],
  ['parental', 'Parental leave', /\b(parental|maternity|paternity|family) leave\b/i],
  ['learning', 'Learning budget', /\b(learning (?:and development )?(?:budget|stipend|allowance)|education(?:al)? (?:stipend|budget|reimbursement)|professional development (?:budget|stipend|allowance)|conference budget|tuition)\b/i],
  ['remote_stipend', 'Home office / remote stipend', /\b(home office (?:stipend|budget|setup|allowance)|(?:wfh|remote work|remote|co-?working) (?:stipend|allowance|budget)|equipment (?:stipend|budget|allowance))\b/i],
  ['wellness', 'Wellness', /\b(wellness (?:stipend|budget|allowance|benefit)|mental health|gym (?:membership|stipend))\b/i],
  ['four_day', '4-day week', /\b(4|four)[- ]day (?:work ?)?week\b/i],
];

function detectPerks(description = '') {
  return PERKS.filter(([, , re]) => re.test(description)).map(([key, label]) => ({ key, label }));
}

// ─── All together ───────────────────────────────────────────────────────────
/**
 * @param job  { location, description, salary (provider's salary text) }
 * @param hints { workplaceType }
 */
function analyzeJob(job, hints = {}) {
  const description = job.description || '';
  const location = classifyLocation(job.location, description, hints);
  const { visa, relocation } = detectVisa(description);
  // Prefer the provider's structured salary; fall back to reading the description
  const salary = parseSalary(job.salary || '', { requireContext: false }) || parseSalary(description);
  const contract = /\b(contract(?:or)?|freelance|b2b|1099|self[- ]employed)\b/i.test(`${job.title || ''} ${job.type || ''}`);
  return {
    ...location,
    visa,
    relocation,
    salary,
    perks: detectPerks(description),
    contract,
    // A digital nomad visa needs a job you can do from any country (often as a contractor).
    // Worldwide-remote jobs, or ones that mention digital nomads, are the candidates.
    nomadFriendly: location.remoteScope === 'global' || /digital nomads?/i.test(description),
  };
}

module.exports = {
  analyzeJob,
  COUNTRIES: [...ALL_COUNTRIES].sort(),
  classifyLocation,
  remoteEligibility,
  normalizeCountry,
  regionsOfCountry,
  detectVisa,
  parseSalary,
  detectPerks,
  USD_RATE,
};
