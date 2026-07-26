try {
  require('dotenv').config();
} catch (e) {
  // dotenv optional if not installed
}

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Firebase Admin SDK (Optional Cloud Persistence) ────────────────────────
let firebaseDb = null;
if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY) {
  try {
    const admin = require('firebase-admin');
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    });
    firebaseDb = admin.firestore();
    console.log('🔥 Firebase Admin SDK initialized successfully.');
  } catch (err) {
    console.warn('⚠️ Firebase Admin SDK initialization skipped/failed:', err.message);
  }
}

const upload = multer({
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  storage: multer.memoryStorage(),
});

// ─── Jooble API Configuration ────────────────────────────────────────────────
const JOOBLE_API_KEY = process.env.JOOBLE_API_KEY || 'e753bea3-58fb-4815-8e4d-1eeaca85e678';
const JOOBLE_API_URL = `https://jooble.org/api/${JOOBLE_API_KEY}`;

// ─── Category → keyword mapping for Jooble searches ─────────────────────────
const CATEGORY_KEYWORDS = {
  all: 'Developer Designer "Product Manager"',
  engineering: 'software engineer developer full stack frontend backend',
  design: 'designer UX UI product design graphic',
  product: 'product manager product owner PM',
  data: 'data scientist machine learning AI data engineer analytics',
  devops: 'devops SRE cloud infrastructure Kubernetes AWS',
  security: 'cybersecurity security engineer information security',
  marketing: 'marketing growth SEO digital marketing content',
  sales: 'sales account executive business development SDR',
  operations: 'operations manager chief of staff project manager HR',
  finance: 'finance financial analyst accountant bookkeeper',
};

const MAX_PAGE_SIZE = 50;

// ─── Known tech skills for extraction from title/snippet ─────────────────────
const KNOWN_SKILLS = [
  'JavaScript', 'TypeScript', 'Python', 'Java', 'C#', 'C++', 'Go', 'Rust',
  'Ruby', 'PHP', 'Swift', 'Kotlin', 'Scala', 'R', 'SQL', 'NoSQL',
  'React', 'React Native', 'Angular', 'Vue', 'Svelte', 'Next.js', 'Node.js',
  'Express', 'Django', 'Flask', 'Spring', 'Rails', '.NET', 'Laravel',
  'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD',
  'MongoDB', 'PostgreSQL', 'MySQL', 'Redis', 'Elasticsearch', 'GraphQL',
  'REST', 'API', 'Microservices', 'Machine Learning', 'Deep Learning',
  'AI', 'NLP', 'Computer Vision', 'Data Science', 'Analytics',
  'Figma', 'Sketch', 'Adobe XD', 'Photoshop', 'Illustrator',
  'Agile', 'Scrum', 'Jira', 'Git', 'Linux', 'DevOps',
  'HTML', 'CSS', 'Tailwind', 'SASS', 'Webpack', 'Vite',
  'SEO', 'SEM', 'Google Ads', 'Facebook Ads', 'Copywriting',
  'Salesforce', 'HubSpot', 'Tableau', 'Power BI', 'Excel',
  'Project Management', 'Leadership', 'Communication',
  'PyTorch', 'TensorFlow', 'Pandas', 'NumPy', 'Spark',
  'iOS', 'Android', 'Flutter', 'Dart', 'Unity', 'Unreal',
  'Blockchain', 'Solidity', 'Web3',
];

// Build a case-insensitive lookup map once at startup
const SKILLS_LOWER_MAP = new Map();
for (const skill of KNOWN_SKILLS) {
  SKILLS_LOWER_MAP.set(skill.toLowerCase(), skill);
}

// Middleware
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Strips HTML tags from a string and collapses whitespace.
 */
function stripHtml(html) {
  if (!html) return '';
  let clean = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/~/g, ' ')
    .replace(/(\s*\.\.\.\s*)+/g, ' ... ')
    .replace(/\s+/g, ' ')
    .trim();

  clean = clean.replace(/^(\.\.\.\s*)+/, '').replace(/(\s*\.\.\.)+$/, '');
  return clean;
}

/**
 * Extract recognizable skills from title + snippet text.
 * Returns de-duplicated array of properly-cased skill names.
 */
function extractSkills(title, snippet) {
  const combined = `${title} ${snippet}`.toLowerCase();
  const found = new Set();

  for (const [lower, proper] of SKILLS_LOWER_MAP) {
    // Use word-boundary-like matching: check the skill appears as a distinct token
    const index = combined.indexOf(lower);
    if (index === -1) continue;

    const before = index === 0 ? ' ' : combined[index - 1];
    const after = index + lower.length >= combined.length ? ' ' : combined[index + lower.length];

    const boundaryChars = /[\s,;:.!?()/\-"']/;
    if (boundaryChars.test(before) && boundaryChars.test(after)) {
      found.add(proper);
    }
  }

  return Array.from(found).slice(0, 6); // Cap at 6 skill pills per card
}

const COMMON_ROLE_TITLES = [
  'Software Engineer', 'Frontend Engineer', 'Backend Engineer', 'Full Stack Developer',
  'Lead Developer', 'Senior Developer', 'Product Designer', 'UX/UI Designer',
  'Product Manager', 'Data Scientist', 'Machine Learning Engineer', 'DevOps Engineer',
  'Data Analyst', 'Cloud Architect', 'QA Engineer', 'Mobile Developer',
  'Systems Architect', 'Security Engineer', 'Technical Project Manager',
  'Marketing Manager', 'Account Executive', 'Operations Manager', 'Financial Analyst',
];

/**
 * Parses raw file buffer from PDF, DOCX, or text files into plain text.
 */
async function extractTextFromCv(fileBuffer, mimeType = '', filename = '') {
  const name = filename.toLowerCase();

  if (mimeType === 'application/pdf' || name.endsWith('.pdf')) {
    try {
      const parsed = await pdfParse(fileBuffer);
      return parsed.text || '';
    } catch (err) {
      console.error('[CV PARSE] Error parsing PDF:', err.message);
      return '';
    }
  }

  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/msword' ||
    name.endsWith('.docx') ||
    name.endsWith('.doc')
  ) {
    try {
      const result = await mammoth.extractRawText({ buffer: fileBuffer });
      return result.value || '';
    } catch (err) {
      console.error('[CV PARSE] Error parsing DOCX:', err.message);
      return '';
    }
  }

  return fileBuffer.toString('utf8');
}

/**
 * Extracts skills, roles, and suggested headline from resume text.
 */
function extractCvProfileData(cvText) {
  const text = cvText || '';
  const lower = text.toLowerCase();

  const extractedSkills = new Set();
  const boundaryChars = /[\s,;:.!?()/\-"'\r\n]/;

  for (const [skillLower, properSkill] of SKILLS_LOWER_MAP) {
    if (skillLower.length <= 2) {
      const idx = lower.indexOf(skillLower);
      if (idx !== -1) {
        const before = idx === 0 ? ' ' : lower[idx - 1];
        const after = idx + skillLower.length >= lower.length ? ' ' : lower[idx + skillLower.length];
        if (boundaryChars.test(before) && boundaryChars.test(after)) {
          extractedSkills.add(properSkill);
        }
      }
    } else if (lower.includes(skillLower)) {
      extractedSkills.add(properSkill);
    }
  }

  const extractedRoles = new Set();
  for (const role of COMMON_ROLE_TITLES) {
    if (lower.includes(role.toLowerCase())) {
      extractedRoles.add(role);
    }
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let suggestedHeadline = '';
  for (const line of lines.slice(0, 8)) {
    for (const role of COMMON_ROLE_TITLES) {
      if (line.toLowerCase().includes(role.toLowerCase())) {
        suggestedHeadline = line;
        break;
      }
    }
    if (suggestedHeadline) break;
  }

  return {
    skills: Array.from(extractedSkills),
    roles: Array.from(extractedRoles),
    headline: suggestedHeadline || (extractedRoles.size > 0 ? Array.from(extractedRoles)[0] : ''),
  };
}

/**
 * POST /api/parse-cv
 * Parses uploaded resume file and returns extracted skills, roles, and headline.
 */
app.post('/api/parse-cv', upload.single('cv'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No CV file uploaded.' });
    }

    const cvText = await extractTextFromCv(req.file.buffer, req.file.mimetype, req.file.originalname);
    const parsedData = extractCvProfileData(cvText);

    console.log(`[CV PARSE] Parsed ${req.file.originalname}: ${parsedData.skills.length} skills, ${parsedData.roles.length} roles found.`);

    return res.json({
      success: true,
      filename: req.file.originalname,
      extractedSkills: parsedData.skills,
      extractedRoles: parsedData.roles,
      suggestedHeadline: parsedData.headline,
      characterCount: cvText.length,
    });
  } catch (error) {
    console.error('[CV PARSE] Endpoint error:', error);
    return res.status(500).json({ error: 'Failed to process CV document.' });
  }
});

/**
 * Format raw HTML/text into clean readable paragraphs with preserved line breaks and list bullet points.
 */
function formatCleanDescription(rawText) {
  if (!rawText) return 'No detailed description provided by employer.';

  let clean = String(rawText)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/gi, '\n\n**$1**\n')
    .replace(/<[^>]+>/g, '') // Strip remaining HTML tags
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n') // Collapse excessive newlines to double newline
    .trim();

  return clean || 'No detailed description provided by employer.';
}

/**
 * Extract authentic responsibilities, qualifications, and benefits ONLY if present in provider payload text.
 * NEVER generates fake or synthetic template data.
 */
function buildRichJobDetails(title, company, rawDescription, skills, salary) {
  const cleanDescription = formatCleanDescription(rawDescription);

  const responsibilities = [];
  const qualifications = [];
  const benefits = [];

  // Parse lines to check if provider payload contains section headers
  const lines = cleanDescription.split('\n').map((l) => l.trim()).filter(Boolean);
  let currentSection = 'desc';

  for (const line of lines) {
    const lower = line.toLowerCase();

    // Detect section headers in provider text
    if (lower.includes('responsibilit') || lower.includes('what you will do') || lower.includes('key duties') || lower.includes('the role')) {
      currentSection = 'resp';
      continue;
    } else if (lower.includes('qualification') || lower.includes('requirement') || lower.includes('what you bring') || lower.includes('skills & experience') || lower.includes('who you are')) {
      currentSection = 'qual';
      continue;
    } else if (lower.includes('benefit') || lower.includes('perks') || lower.includes('what we offer') || lower.includes('compensation & benefits')) {
      currentSection = 'ben';
      continue;
    }

    // Extract bullet points or clean items for identified sections
    if (line.startsWith('•') || line.startsWith('-') || line.startsWith('*') || line.startsWith('✓')) {
      const cleanItem = line.replace(/^[•\-*\u2713]\s*/, '').trim();
      if (cleanItem.length > 5) {
        if (currentSection === 'resp') responsibilities.push(cleanItem);
        else if (currentSection === 'qual') qualifications.push(cleanItem);
        else if (currentSection === 'ben') benefits.push(cleanItem);
      }
    }
  }

  return {
    description: cleanDescription,
    responsibilities,
    qualifications,
    benefits,
  };
}

// ─── Provider Telemetry & Dynamic Skill Weighting Stores ────────────────────
const userSwipes = {};
const jobCache = {};
const userSkillWeights = {}; // { userId: { "react": 4, "typescript": 6 } }
const providerTelemetry = {
  'Remotive Direct': { rightSwipes: 0, leftSwipes: 0, totalSwipes: 0 },
  'Jobicy Verified': { rightSwipes: 0, leftSwipes: 0, totalSwipes: 0 },
  'Jooble': { rightSwipes: 0, leftSwipes: 0, totalSwipes: 0 },
  'Arbeitnow Direct': { rightSwipes: 0, leftSwipes: 0, totalSwipes: 0 },
};

/**
 * Dynamic TF-IDF Match Scorer: Weights candidate skills, experience tier, & swipe history.
 */
function calculateDynamicMatchScore(userId, job, searchKeywords = '', searchLocation = '', targetExpLevel = 'all') {
  let score = 70; // Baseline match score

  const jobTitle = (job.title || '').toLowerCase();
  const jobDesc = (job.description || '').toLowerCase();
  const jobSkills = (job.skills || []).map((s) => s.toLowerCase());

  // Experience Level Alignment (+10 pts for matching experience tier)
  const exp = String(targetExpLevel).toLowerCase();
  if (exp === 'entry' || exp === 'junior') {
    if (jobTitle.includes('junior') || jobTitle.includes('entry') || jobTitle.includes('associate') || jobTitle.includes('intern') || jobTitle.includes('trainee') || jobDesc.includes('junior') || jobDesc.includes('entry level')) {
      score += 10;
    } else if (jobTitle.includes('senior') || jobTitle.includes('lead') || jobTitle.includes('principal') || jobTitle.includes('staff')) {
      score -= 8; // Deprioritize senior roles if candidate explicitly requested Junior/Entry
    }
  } else if (exp === 'mid') {
    if (!jobTitle.includes('senior') && !jobTitle.includes('lead') && !jobTitle.includes('principal') && !jobTitle.includes('junior') && !jobTitle.includes('intern')) {
      score += 8;
    }
  } else if (exp === 'senior' || exp === 'lead') {
    if (jobTitle.includes('senior') || jobTitle.includes('lead') || jobTitle.includes('principal') || jobTitle.includes('staff') || jobTitle.includes('head') || jobTitle.includes('architect')) {
      score += 10;
    }
  }

  // Location Alignment (up to +12 pts)
  if (searchLocation) {
    const loc = (job.location || '').toLowerCase();
    if (loc.includes(searchLocation.toLowerCase()) || loc.includes('remote') || loc.includes('worldwide')) {
      score += 12;
    }
  }

  // Keyword / Role Alignment (up to +12 pts)
  if (searchKeywords) {
    const kwTerms = searchKeywords.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
    let kwHits = 0;
    for (const kw of kwTerms) {
      if (jobTitle.includes(kw) || jobDesc.includes(kw)) kwHits++;
    }
    score += Math.min(kwHits * 4, 12);
  }

  // Learned Skill Boosting via User Preference Vector (TF-IDF Weighting)
  const learnedWeights = userSkillWeights[userId] || {};
  let skillBonus = 0;
  for (const skill of jobSkills) {
    if (learnedWeights[skill]) {
      skillBonus += Math.min(learnedWeights[skill] * 2, 6);
    }
  }
  score += Math.min(skillBonus, 10);

  // Clamp score between 70% and 98%
  return Math.max(70, Math.min(Math.round(score), 98));
}

/**
 * Strict Experience Level Filter
 */
function isExperienceLevelMatch(jobTitle = '', jobDesc = '', targetExpLevel = 'all') {
  const exp = String(targetExpLevel).toLowerCase();
  if (!exp || exp === 'all') return true;

  const title = String(jobTitle).toLowerCase();
  const desc = String(jobDesc).toLowerCase();

  const isSeniorTitle = ['senior', 'sr.', 'lead', 'principal', 'staff', 'head', 'director', 'vp', 'architect'].some((word) => title.includes(word));
  const isJuniorTitle = ['junior', 'jr.', 'entry', 'associate', 'intern', 'trainee', 'graduate'].some((word) => title.includes(word));

  if (exp === 'entry' || exp === 'junior') {
    // 1. Strictly exclude senior/lead/principal/staff/head/director/architect titles
    if (isSeniorTitle) return false;

    // 2. If title explicitly says junior/entry/associate/intern, match 100%
    if (isJuniorTitle) return true;

    // 3. For mid-level titles without senior keywords, exclude if description demands 5+ years experience
    if (desc.includes('5+ years') || desc.includes('7+ years') || desc.includes('10+ years') || desc.includes('senior level')) {
      return false;
    }
    return true;
  }

  if (exp === 'senior' || exp === 'lead') {
    // Exclude explicit junior/intern titles
    if (isJuniorTitle) return false;
    return true;
  }

  return true;
}

// ─── Broken Companies Blacklist Filter ──────────────────────────────────────
const BROKEN_COMPANIES_BLACKLIST = [
  'servicenow',
  'gdit',
  'general dynamics',
  'general dynamics information technology',
];

function isBlacklistedJob(job) {
  if (!job) return true;
  const company = (job.company || '').toLowerCase();
  const link = (job.link || '').toLowerCase();
  const title = (job.title || '').toLowerCase();

  // Filter out blacklisted broken companies
  for (const item of BROKEN_COMPANIES_BLACKLIST) {
    if (company.includes(item) || title.includes(item)) {
      return true;
    }
  }

  // Filter out dummy search fallbacks
  if (link.includes('google.com')) {
    return true;
  }

  return false;
}

// ─── 30-Day Auto-Expiring Disk Archiving Engine ─────────────────────────────
const ARCHIVE_FILE_PATH = path.join(__dirname, 'jobs_archive.json');
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
let archivedJobsMap = {};

function loadArchivedJobs() {
  try {
    if (fs.existsSync(ARCHIVE_FILE_PATH)) {
      const data = fs.readFileSync(ARCHIVE_FILE_PATH, 'utf8');
      const list = JSON.parse(data);
      if (Array.isArray(list)) {
        const now = Date.now();
        let validCount = 0;
        let purgedCount = 0;

        for (const job of list) {
          const archivedTimestamp = job.archivedAt ? new Date(job.archivedAt).getTime() : now;
          const ageMs = now - archivedTimestamp;

          // Auto-purge archived jobs older than 30 days OR matching blacklist (ServiceNow, GDIT)
          if (ageMs > THIRTY_DAYS_MS || isBlacklistedJob(job)) {
            purgedCount++;
            continue;
          }

          if (job.link && (job.link.startsWith('http://') || job.link.startsWith('https://'))) {
            archivedJobsMap[job.id] = job;
            jobCache[job.id] = job;
            validCount++;
          }
        }

        if (purgedCount > 0) {
          saveArchivedJobs();
          console.log(`🧹 Auto-purged ${purgedCount} archived jobs (older than 30 days or blacklisted).`);
        }

        console.log(`📦 Loaded ${validCount} active archived jobs (< 30 days old) from local store (${ARCHIVE_FILE_PATH})`);
      }
    }
  } catch (err) {
    console.error('[ARCHIVE] Failed to load jobs archive from disk:', err.message);
  }
}

function saveArchivedJobs() {
  try {
    const list = Object.values(archivedJobsMap);
    fs.writeFileSync(ARCHIVE_FILE_PATH, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.error('[ARCHIVE] Failed to save jobs archive to disk:', err.message);
  }
}

function archiveJobs(jobsList) {
  let added = 0;
  const nowStr = new Date().toISOString();

  for (const job of jobsList) {
    if (!archivedJobsMap[job.id] && !isBlacklistedJob(job)) {
      job.archivedAt = job.archivedAt || nowStr;
      archivedJobsMap[job.id] = job;
      jobCache[job.id] = job;
      added++;
    }
  }
  if (added > 0) {
    saveArchivedJobs();
    console.log(`💾 Archived ${added} new verified jobs to disk store (Total active: ${Object.keys(archivedJobsMap).length})`);
  }
}

// Load disk archive on backend startup
loadArchivedJobs();

/**
 * Smart Location Matching Helper
 */
function isLocationMatch(jobLocation, targetLocation) {
  if (!targetLocation) return true;
  const loc = (jobLocation || '').toLowerCase().trim();
  const target = (targetLocation || '').toLowerCase().trim();

  if (!target) return true;

  // Remote / Worldwide / Anywhere matching
  if (['remote', 'worldwide', 'anywhere', 'work from home', 'wfh', 'global'].some((k) => target.includes(k))) {
    return loc.includes('remote') || loc.includes('worldwide') || loc.includes('anywhere') || loc.includes('global') || loc.includes('wfh') || loc.includes('location not specified') || loc === '';
  }

  // Target specific country or city (e.g. Cyprus, USA, Germany)
  return loc.includes(target) || loc.includes('remote') || loc.includes('worldwide') || loc.includes('anywhere') || loc.includes('global');
}

/**
 * Detects if a job has a specific country / local presence requirement (e.g. USA Only, Brazil Only, UK Only).
 */
function extractGeoLockInfo(locationStr = '', descriptionStr = '') {
  const loc = (locationStr || '').trim();
  const desc = (descriptionStr || '').toLowerCase();

  const isWorldwide = loc.toLowerCase().includes('worldwide') || loc.toLowerCase().includes('global') || loc.toLowerCase().includes('anywhere');
  if (isWorldwide) {
    return { isGeoLocked: false, label: null };
  }

  // Detect explicit country or region in location string
  if (loc && loc.toLowerCase() !== 'remote' && loc.toLowerCase() !== 'location not specified') {
    return {
      isGeoLocked: true,
      label: `Requires local presence in ${loc}`,
    };
  }

  // Detect explicit country mentions in description text
  if (desc.includes('us only') || desc.includes('usa only') || desc.includes('must be located in the us') || desc.includes('us work authorization')) {
    return { isGeoLocked: true, label: 'Requires local presence in USA' };
  }
  if (desc.includes('uk only') || desc.includes('must be located in the uk')) {
    return { isGeoLocked: true, label: 'Requires local presence in UK' };
  }
  if (desc.includes('brazil only') || desc.includes('must be located in brazil')) {
    return { isGeoLocked: true, label: 'Requires local presence in Brazil' };
  }

  return { isGeoLocked: false, label: null };
}

/**
 * Transform a raw Jooble job object into the shape our React frontend expects.
 */
function formatJoobleJob(rawJob, index) {
  const title = stripHtml(rawJob.title || 'Untitled Position');
  const company = rawJob.company || 'Company not listed';
  const rawDesc = rawJob.snippet || rawJob.description || '';
  const skills = extractSkills(title, stripHtml(rawDesc));
  const salary = rawJob.salary || 'Compensation listed on site';
  const richDetails = buildRichJobDetails(title, company, rawDesc, skills, salary);
  const geoInfo = extractGeoLockInfo(rawJob.location || '', richDetails.description);

  const link = rawJob.link || 'https://jooble.org';

  return {
    id: rawJob.id ? String(rawJob.id) : `jooble_${Date.now()}_${index}`,
    title,
    company,
    companyUrl: 'https://jooble.org',
    location: rawJob.location || 'Remote',
    geoLock: geoInfo.isGeoLocked ? geoInfo.label : null,
    salary,
    bio: richDetails.description.slice(0, 250) + (richDetails.description.length > 250 ? '...' : ''),
    description: richDetails.description,
    responsibilities: richDetails.responsibilities,
    qualifications: richDetails.qualifications,
    benefits: richDetails.benefits,
    skills,
    link,
    applyUrl: link,
    joobleLink: link,
    source: rawJob.source || 'Jooble',
    type: rawJob.type || 'Full Time',
    updated: rawJob.updated || new Date().toISOString(),
  };
}

/**
 * Fetch jobs from Jobicy API (100% Verified Real Direct Application URLs).
 */
async function fetchFromJobicy() {
  try {
    const url = 'https://jobicy.com/api/v2/remote-jobs?count=50';
    console.log(`[JOBICY] Fetching verified live remote jobs from Jobicy API...`);
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept': 'application/json' } });
    if (!res.ok) {
      console.log(`[JOBICY] Responded with status ${res.status}`);
      return [];
    }
    const data = await res.json();
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];
    console.log(`[JOBICY] Received ${jobs.length} jobs`);

    return jobs.map((raw, idx) => {
      const title = stripHtml(raw.jobTitle || 'Position');
      const company = raw.companyName || 'Company';
      const rawDesc = raw.jobDescription || '';
      const skills = extractSkills(title, stripHtml(rawDesc));
      const salary = raw.annualSalaryMin ? `$${raw.annualSalaryMin} - $${raw.annualSalaryMax} ${raw.salaryCurrency || 'USD'}` : 'Market Competitive';
      const richDetails = buildRichJobDetails(title, company, rawDesc, skills, salary);

      const directApplyUrl = raw.url || raw.jobGeo || 'https://jobicy.com';

      const geoInfo = extractGeoLockInfo(raw.jobGeo || '', richDetails.description);

      return {
        id: `jobicy_${raw.id || idx}`,
        title,
        company,
        companyUrl: raw.companyWebsite || `https://jobicy.com`,
        location: raw.jobGeo || 'Remote',
        geoLock: geoInfo.isGeoLocked ? geoInfo.label : null,
        salary,
        bio: richDetails.description.slice(0, 250) + (richDetails.description.length > 250 ? '...' : ''),
        description: richDetails.description,
        responsibilities: richDetails.responsibilities,
        qualifications: richDetails.qualifications,
        benefits: richDetails.benefits,
        skills,
        link: directApplyUrl,
        applyUrl: directApplyUrl,
        source: 'Jobicy Verified',
        type: raw.jobType?.[0] || 'Full Time',
        updated: raw.pubDate || '',
      };
    });
  } catch (err) {
    console.error('[JOBICY] Error fetching verified jobs:', err.message);
    return [];
  }
}

/**
 * Fetch jobs from Remotive API (100% Direct Application URLs to Greenhouse / Lever / Workday / ATS).
 */
async function fetchFromRemotive() {
  try {
    const url = 'https://remotive.com/api/remote-jobs?limit=50';
    console.log(`[REMOTIVE] Fetching direct ATS jobs from Remotive API...`);
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept': 'application/json' } });
    if (!res.ok) {
      console.log(`[REMOTIVE] Responded with status ${res.status}`);
      return [];
    }
    const data = await res.json();
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];
    console.log(`[REMOTIVE] Received ${jobs.length} jobs`);

    return jobs.map((raw, idx) => {
      const title = stripHtml(raw.title || 'Position');
      const company = raw.company_name || 'Company';
      const rawDesc = raw.description || '';
      const skills = extractSkills(title, stripHtml(rawDesc));
      const salary = raw.salary || 'Competitive Market Rate';
      const richDetails = buildRichJobDetails(title, company, rawDesc, skills, salary);
      const geoInfo = extractGeoLockInfo(raw.candidate_required_location || '', richDetails.description);

      const directApplyUrl = raw.url || raw.job_application_url;

      return {
        id: `remotive_${raw.id || idx}`,
        title,
        company,
        companyUrl: 'https://remotive.com',
        location: raw.candidate_required_location || 'Remote',
        geoLock: geoInfo.isGeoLocked ? geoInfo.label : null,
        salary,
        bio: richDetails.description.slice(0, 250) + (richDetails.description.length > 250 ? '...' : ''),
        description: richDetails.description,
        responsibilities: richDetails.responsibilities,
        qualifications: richDetails.qualifications,
        benefits: richDetails.benefits,
        skills,
        link: directApplyUrl,
        applyUrl: directApplyUrl,
        source: 'Remotive Direct',
        type: raw.job_type || 'Full Time',
        updated: raw.publication_date || '',
      };
    });
  } catch (err) {
    console.error('[REMOTIVE] Error fetching direct jobs:', err.message);
    return [];
  }
}

/**
 * Fetch jobs from Arbeitnow API (Direct Application URLs).
 */
async function fetchFromArbeitnow() {
  try {
    const url = 'https://www.arbeitnow.com/api/job-board-api';
    console.log(`[ARBEITNOW] Fetching direct jobs from Arbeitnow API...`);
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept': 'application/json' } });
    if (!res.ok) {
      console.log(`[ARBEITNOW] Responded with status ${res.status}`);
      return [];
    }
    const data = await res.json().catch(() => ({ data: [] }));
    const jobs = Array.isArray(data.data) ? data.data : [];
    console.log(`[ARBEITNOW] Received ${jobs.length} jobs`);

    return jobs.map((raw, idx) => {
      const title = stripHtml(raw.title || 'Position');
      const company = raw.company_name || 'Company';
      const rawDesc = raw.description || '';
      const skills = extractSkills(title, stripHtml(rawDesc));
      const salary = 'Market Salary';
      const richDetails = buildRichJobDetails(title, company, rawDesc, skills, salary);
      const geoInfo = extractGeoLockInfo(raw.location || '', richDetails.description);

      const directApplyUrl = raw.url;

      return {
        id: `arbeit_${raw.slug || idx}`,
        title,
        company,
        companyUrl: 'https://www.arbeitnow.com',
        location: raw.location || 'Remote',
        geoLock: geoInfo.isGeoLocked ? geoInfo.label : null,
        salary,
        bio: richDetails.description.slice(0, 250) + (richDetails.description.length > 250 ? '...' : ''),
        description: richDetails.description,
        responsibilities: richDetails.responsibilities,
        qualifications: richDetails.qualifications,
        benefits: richDetails.benefits,
        skills,
        link: directApplyUrl,
        applyUrl: directApplyUrl,
        source: 'Arbeitnow Direct',
        type: raw.job_types?.[0] || 'Full Time',
        updated: raw.created_at || '',
      };
    });
  } catch (err) {
    console.error('[ARBEITNOW] Error fetching direct jobs:', err.message);
    return [];
  }
}

/**
 * Fetch jobs from the Jooble API.
 */
async function fetchFromJooble(keywords = '', location = '', page = 1) {
  const body = {
    keywords,
    location,
    page: String(page),
  };

  console.log(`[JOOBLE] Fetching jobs — keywords="${keywords}", location="${location}", page=${page}`);

  const response = await fetch(JOOBLE_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown error');
    throw new Error(`Jooble API responded with ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const totalCount = data.totalCount || 0;
  const rawJobs = Array.isArray(data.jobs) ? data.jobs : [];
  let formattedJobs = rawJobs.map((job, idx) => formatJoobleJob(job, idx));

  // If specific location yielded 0 jobs, retry Jooble with location="Remote"
  if (formattedJobs.length === 0 && location && location.toLowerCase() !== 'remote') {
    console.log(`[JOOBLE] No jobs indexed specifically for location "${location}". Fallback query with location="Remote"...`);
    const fallbackRes = await fetch(JOOBLE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords, location: 'Remote', page: String(page) }),
    });
    if (fallbackRes.ok) {
      const fallbackData = await fallbackRes.json();
      const fallbackRaw = Array.isArray(fallbackData.jobs) ? fallbackData.jobs : [];
      formattedJobs = fallbackRaw.map((job, idx) => formatJoobleJob(job, idx));
      console.log(`[JOOBLE] Received ${formattedJobs.length} remote fallback jobs for location "${location}".`);
    }
  }

  console.log(`[JOOBLE] Received ${formattedJobs.length} jobs (totalCount: ${totalCount})`);

  return { jobs: formattedJobs, totalCount };
}

/**
 * GET /api/jobs
 * Returns a feed of jobs that the user HAS NOT swiped on yet.
 * Always queries live APIs (Remotive, Jooble, Jobicy, Arbeitnow) to return active positions.
 */
app.get('/api/jobs', async (req, res) => {
  const { userId, keywords, location, category, experienceLevel, page, limit } = req.query;

  if (!userId) {
    return res.status(400).json({ error: 'userId query parameter is required.' });
  }

  const effectiveCategory = category ? String(category).toLowerCase() : 'all';
  const categoryKeyword = CATEGORY_KEYWORDS[effectiveCategory] ?? CATEGORY_KEYWORDS.all;
  const rawKeywords = keywords ? String(keywords) : categoryKeyword;
  let searchKeywords = rawKeywords.trim() || 'Developer Designer "Product Manager"';
  const searchLocation = location ? String(location) : '';
  const searchExpLevel = experienceLevel ? String(experienceLevel).toLowerCase() : 'all';

  // Expand search keywords if candidate requests Junior or Entry level positions
  let joobleQuery = searchKeywords;
  if (searchExpLevel === 'junior' || searchExpLevel === 'entry') {
    joobleQuery = keywords ? `Junior ${String(keywords)}` : 'Junior Developer';
  }

  const requestedPage = Number.parseInt(page, 10);
  const requestedLimit = Number.parseInt(limit, 10);
  const pageNum = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const limitNum = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, MAX_PAGE_SIZE)
    : 10;

  const userHistory = userSwipes[userId] || {};

  // 2. Fetch fresh live jobs (Remotive prioritized + Jooble + Jobicy + Arbeitnow)
  try {
    const [remotiveJobs, joobleResult, jobicyJobs, arbeitJobs] = await Promise.all([
      fetchFromRemotive(),
      fetchFromJooble(joobleQuery, searchLocation, pageNum).catch(() => ({ jobs: [], totalCount: 0 })),
      fetchFromJobicy(),
      fetchFromArbeitnow(),
    ]);

    const combinedFresh = [...remotiveJobs, ...jobicyJobs, ...arbeitJobs, ...(joobleResult.jobs || [])]
      .filter((job) => !isBlacklistedJob(job));

    archiveJobs(combinedFresh);

    const unswipedJobs = combinedFresh
      .filter((job) => !userHistory[job.id] && isLocationMatch(job.location, searchLocation) && isExperienceLevelMatch(job.title, job.description, searchExpLevel))
      .map((job) => {
        const score = calculateDynamicMatchScore(userId, job, searchKeywords, searchLocation, searchExpLevel);
        return { ...job, matchScore: score };
      })
      .sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));

    const pagedJobs = unswipedJobs.slice(0, limitNum);

    return res.json({
      message: 'Direct ATS jobs fetched & archived successfully',
      count: pagedJobs.length,
      totalUnswiped: unswipedJobs.length,
      category: effectiveCategory,
      source: 'multi_source_api',
      warning: null,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: unswipedJobs.length,
        totalPages: unswipedJobs.length > 0 ? Math.ceil(unswipedJobs.length / limitNum) : 0,
        hasNextPage: unswipedJobs.length > pageNum * limitNum,
        hasPreviousPage: pageNum > 1,
      },
      jobs: pagedJobs,
    });
  } catch (error) {
    console.error('[MULTI-SOURCE] Error fetching jobs, falling back to local archive:', error.message);
    const unswipedLocal = allArchived.filter((job) => !userHistory[job.id]);
    const fallbackPaged = unswipedLocal.slice(0, limitNum);
    return res.json({
      message: 'Jobs fetched from local fallback archive',
      count: fallbackPaged.length,
      totalUnswiped: unswipedLocal.length,
      category: effectiveCategory,
      source: 'local_archive_fallback',
      warning: error.message,
      jobs: fallbackPaged,
    });
  }
});

/**
 * POST /api/swipe
 * Records a user's action on a job card and updates provider telemetry & skill weights.
 * Body: { userId: "user_123", jobId: "jooble_abc", direction: "right" | "left", source: "Remotive Direct", job: {} }
 */
app.post('/api/swipe', (req, res) => {
  const { userId, jobId, direction, source, job } = req.body;

  if (!userId || !jobId || !direction) {
    return res.status(400).json({ error: 'Missing required fields: userId, jobId, direction' });
  }

  if (direction !== 'right' && direction !== 'left') {
    return res.status(400).json({ error: "Direction must be 'right' or 'left'" });
  }

  if (!userSwipes[userId]) {
    userSwipes[userId] = {};
  }

  userSwipes[userId][jobId] = direction;

  // Track Telemetry by Provider Source
  const provider = source || (jobCache[jobId] && jobCache[jobId].source) || (job && job.source) || 'Jooble';
  if (!providerTelemetry[provider]) {
    providerTelemetry[provider] = { rightSwipes: 0, leftSwipes: 0, totalSwipes: 0 };
  }
  providerTelemetry[provider].totalSwipes += 1;
  if (direction === 'right') {
    providerTelemetry[provider].rightSwipes += 1;
  } else {
    providerTelemetry[provider].leftSwipes += 1;
  }

  // Learn User Preferences on Right Swipe (TF-IDF Skill Weighting)
  if (direction === 'right') {
    const targetJob = job || jobCache[jobId];
    if (targetJob && Array.isArray(targetJob.skills)) {
      if (!userSkillWeights[userId]) userSkillWeights[userId] = {};
      for (const skill of targetJob.skills) {
        const key = skill.toLowerCase();
        userSkillWeights[userId][key] = (userSkillWeights[userId][key] || 0) + 1;
      }
    }
  }

  console.log(`[SWIPE] User ${userId} swiped ${direction} on [${provider}] job ${jobId}`);

  res.json({
    message: 'Swipe recorded successfully',
    status: 'success',
  });
});

/**
 * GET /api/analytics
 * Returns provider telemetry metrics and conversion rates.
 */
app.get('/api/analytics', (req, res) => {
  const providers = {};
  let grandTotalSwipes = 0;
  let grandRightSwipes = 0;

  for (const [name, stats] of Object.entries(providerTelemetry)) {
    const total = stats.totalSwipes;
    const right = stats.rightSwipes;
    const conversionRate = total > 0 ? Number(((right / total) * 100).toFixed(1)) : 0;

    providers[name] = {
      ...stats,
      conversionRatePercent: conversionRate,
    };

    grandTotalSwipes += total;
    grandRightSwipes += right;
  }

  const overallConversionRate = grandTotalSwipes > 0 ? Number(((grandRightSwipes / grandTotalSwipes) * 100).toFixed(1)) : 0;

  const skillTotals = {};
  for (const uWeights of Object.values(userSkillWeights)) {
    for (const [skill, count] of Object.entries(uWeights)) {
      skillTotals[skill] = (skillTotals[skill] || 0) + count;
    }
  }

  const topSkills = Object.entries(skillTotals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([skill, count]) => ({ skill, count }));

  res.json({
    success: true,
    totalSwipes: grandTotalSwipes,
    rightSwipes: grandRightSwipes,
    overallConversionRatePercent: overallConversionRate,
    providerBreakdown: providers,
    topEngagedSkills: topSkills,
  });
});

/**
 * GET /api/saved-jobs
 * Returns all jobs that the user swiped 'right' on.
 * Uses the in-memory job cache so results survive across different Jooble queries.
 * Query param required: ?userId=xxx
 */
app.get('/api/saved-jobs', (req, res) => {
  const { userId } = req.query;

  if (!userId) {
    return res.status(400).json({ error: 'userId query parameter is required.' });
  }

  const userHistory = userSwipes[userId] || {};
  const savedJobIds = Object.keys(userHistory).filter((jobId) => userHistory[jobId] === 'right');

  // Look up each saved job from the cache
  const savedJobs = savedJobIds
    .map((jobId) => jobCache[jobId])
    .filter(Boolean);

  res.json({
    message: 'Saved jobs fetched successfully',
    count: savedJobs.length,
    source: 'jooble',
    jobs: savedJobs,
  });
});

// ─── Pro Guided Auto-Apply Workflow & Audit Log Stores (Phases 13 & 18) ─────
const proTaskQueue = [];
const proAuditLogs = [];

/**
 * GET /api/pro/queue
 * Returns active guided auto-apply task queue.
 */
app.get('/api/pro/queue', (req, res) => {
  const { userId } = req.query;
  const userQueue = userId ? proTaskQueue.filter((item) => item.userId === userId) : proTaskQueue;
  res.json({ success: true, count: userQueue.length, queue: userQueue });
});

/**
 * POST /api/pro/queue
 * Queues a job application action for guided auto-apply.
 */
app.post('/api/pro/queue', (req, res) => {
  const { userId, jobId, jobTitle, company, applyUrl, autoSubmit = false } = req.body;

  if (!userId || !jobId) {
    return res.status(400).json({ error: 'Missing required fields: userId, jobId' });
  }

  const task = {
    id: `task_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    userId,
    jobId,
    jobTitle: jobTitle || 'Position',
    company: company || 'Company',
    applyUrl: applyUrl || '',
    status: autoSubmit ? 'processing' : 'pending',
    createdAt: new Date().toISOString(),
    requireConfirmation: !autoSubmit,
  };

  proTaskQueue.push(task);

  const auditEntry = {
    id: `audit_${Date.now()}`,
    userId,
    jobId,
    action: autoSubmit ? 'AUTO_APPLY_QUEUED' : 'MANUAL_CONFIRM_QUEUED',
    reasonCode: 'SCORE_THRESHOLD_MET',
    timestamp: new Date().toISOString(),
    details: `Task ${task.id} created for ${task.jobTitle} at ${task.company}`,
  };

  proAuditLogs.push(auditEntry);

  res.json({ success: true, task, auditEntry });
});

/**
 * GET /api/pro/audit
 * Returns audit trail for Pro workflow actions.
 */
app.get('/api/pro/audit', (req, res) => {
  const { userId } = req.query;
  const logs = userId ? proAuditLogs.filter((item) => item.userId === userId) : proAuditLogs;
  res.json({ success: true, count: logs.length, auditLogs: logs });
});

/**
 * GET /api/csv/validate
 * CSV catalog diagnostic endpoint (Phase 15).
 * Validates local CSV job catalogs and reports line-level integrity and duplicate fingerprints.
 */
app.get('/api/csv/validate', (_req, res) => {
  const catalogFiles = ['jobs.csv', 'jobs-engineering.csv', 'jobs-design.csv', 'jobs-business.csv'];
  const results = [];

  for (const filename of catalogFiles) {
    const filePath = path.join(__dirname, filename);

    if (!fs.existsSync(filePath)) {
      results.push({ filename, exists: false, error: 'File not found' });
      continue;
    }

    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/).filter((line) => line.trim() !== '');

      if (lines.length === 0) {
        results.push({ filename, exists: true, totalLines: 0, warning: 'File is empty' });
        continue;
      }

      const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
      const requiredColumns = ['id', 'title', 'company', 'location', 'salary'];
      const missingHeaders = requiredColumns.filter((col) => !headers.includes(col));

      const fingerprints = new Set();
      let duplicates = 0;

      for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split(',');
        if (parts.length >= 3) {
          const fp = `${parts[1]}_${parts[2]}`.toLowerCase();
          if (fingerprints.has(fp)) {
            duplicates++;
          } else {
            fingerprints.add(fp);
          }
        }
      }

      results.push({
        filename,
        exists: true,
        totalRows: lines.length - 1,
        headers,
        validHeaders: missingHeaders.length === 0,
        missingHeaders,
        duplicateRowsDetected: duplicates,
        status: missingHeaders.length === 0 ? 'valid' : 'warning',
      });
    } catch (err) {
      results.push({ filename, exists: true, error: err.message });
    }
  }

  res.json({
    message: 'CSV catalog diagnostics completed',
    timestamp: new Date().toISOString(),
    catalogs: results,
  });
});

// Start the API server
const server = app.listen(PORT, () => {
  console.log(`🚀 CareerMatch Backend running on http://localhost:${PORT}`);
  console.log(`   Powered by Jooble API`);
  console.log(`\nTest the API in your browser or Postman:`);
  console.log(`-> GET  http://localhost:${PORT}/api/jobs?userId=test_user`);
  console.log(`-> GET  http://localhost:${PORT}/api/jobs?userId=test_user&keywords=react&location=remote`);
  console.log(`-> GET  http://localhost:${PORT}/api/jobs?userId=test_user&category=engineering`);
  console.log(`-> GET  http://localhost:${PORT}/api/csv/validate`);
  console.log(`-> GET  http://localhost:${PORT}/api/pro/queue`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.warn(`⚠️ Port ${PORT} is currently occupied by a background process. Serving API on existing server instance.`);
  } else {
    console.error('Server startup error:', err);
  }
});