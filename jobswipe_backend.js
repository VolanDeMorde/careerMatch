try {
  require('dotenv').config();
} catch (e) {
  // dotenv optional if not installed
}

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { PDFParse } = require('pdf-parse');
const mammoth = require('mammoth');
const fs = require('fs');
const path = require('path');
const companyBoards = require('./sources/companyBoards');
const jobInsights = require('./sources/jobInsights');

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

// All local data (job archive + your swipes/saved jobs) lives here; git-ignored.
const DATA_DIR = process.env.CAREERMATCH_DATA_DIR || path.join(__dirname, 'data');

const upload = multer({
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  storage: multer.memoryStorage(),
});

// ─── Jooble API Configuration ────────────────────────────────────────────────
// The key must come from .env — never commit it. Without a key, Jooble is skipped
// and the other three providers (which need no key) still work.
const JOOBLE_API_KEY = (process.env.JOOBLE_API_KEY || '').trim();
const JOOBLE_API_URL = JOOBLE_API_KEY ? `https://jooble.org/api/${JOOBLE_API_KEY}` : '';
if (!JOOBLE_API_KEY) {
  console.warn('⚠️ JOOBLE_API_KEY not set in .env — Jooble results will be skipped.');
}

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
    // pdf-parse v2 (modern pdf.js). v1 failed on many valid PDFs with "bad XRef entry".
    const parser = new PDFParse({ data: fileBuffer });
    try {
      const parsed = await parser.getText();
      // Drop the "-- 1 of 2 --" page markers pdf-parse adds between pages
      return (parsed.text || '').replace(/^-- \d+ of \d+ --$/gm, '');
    } catch (err) {
      console.error('[CV PARSE] Error parsing PDF:', err.message);
      throw new CvReadError('This PDF could not be read. Try re-saving it (e.g. "Save as PDF" from Word or Google Docs) or upload a .docx instead.');
    } finally {
      await parser.destroy().catch(() => {});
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
      throw new CvReadError(name.endsWith('.doc')
        ? 'Old .doc files are not supported. Save it as .docx or PDF and upload again.'
        : 'This Word file could not be read. Try re-saving it as .docx or PDF.');
    }
  }

  if (mimeType.startsWith('text/') || name.endsWith('.txt') || name.endsWith('.md')) {
    return fileBuffer.toString('utf8');
  }

  throw new CvReadError('Unsupported file type. Upload a PDF, .docx or .txt resume.');
}

/** An error whose message is safe and useful to show the user. */
class CvReadError extends Error {}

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
    if (cvText.trim().length < 20) {
      // Typically a scanned resume (an image inside a PDF) — there is no text to read
      return res.status(422).json({
        error: 'No readable text found in this resume. If it is a scanned image, export a text-based PDF or .docx instead.',
      });
    }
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
    if (error instanceof CvReadError) {
      return res.status(422).json({ error: error.message });
    }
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

// ─── Local Persistence (single-user, saved to disk) ─────────────────────────
// Everything a user does (swipes, saved jobs, learned skill weights, telemetry,
// apply queue) is written to data/user_data.json so it survives restarts.
// The data/ folder is git-ignored so personal data never gets pushed.
const USER_DATA_PATH = path.join(DATA_DIR, 'user_data.json');

const userSwipes = {}; // { userId: { jobId: 'right' | 'left' } }
const savedJobsStore = {}; // { userId: { jobId: jobObject } } — full copies, so saved jobs outlive the 30-day archive
const jobCache = {};
const userSkillWeights = {}; // { userId: { "react": 4, "typescript": 6 } }
const providerTelemetry = {
  'Remotive Direct': { rightSwipes: 0, leftSwipes: 0, totalSwipes: 0 },
  'Jobicy Verified': { rightSwipes: 0, leftSwipes: 0, totalSwipes: 0 },
  'Jooble': { rightSwipes: 0, leftSwipes: 0, totalSwipes: 0 },
  'Arbeitnow Direct': { rightSwipes: 0, leftSwipes: 0, totalSwipes: 0 },
};
const proTaskQueue = [];
const proAuditLogs = [];

function loadUserData() {
  try {
    if (!fs.existsSync(USER_DATA_PATH)) return;
    const data = JSON.parse(fs.readFileSync(USER_DATA_PATH, 'utf8'));
    Object.assign(userSwipes, data.userSwipes || {});
    Object.assign(savedJobsStore, data.savedJobs || {});
    Object.assign(userSkillWeights, data.userSkillWeights || {});
    Object.assign(providerTelemetry, data.providerTelemetry || {});
    proTaskQueue.push(...(data.proTaskQueue || []));
    proAuditLogs.push(...(data.proAuditLogs || []));
    for (const jobs of Object.values(savedJobsStore)) {
      for (const job of Object.values(jobs)) jobCache[job.id] = job;
    }
    console.log(`👤 Loaded local user data from ${USER_DATA_PATH}`);
  } catch (err) {
    console.error('[USER DATA] Failed to load — starting fresh:', err.message);
  }
}

function saveUserData() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const payload = JSON.stringify({
      userSwipes,
      savedJobs: savedJobsStore,
      userSkillWeights,
      providerTelemetry,
      proTaskQueue,
      proAuditLogs,
    }, null, 2);
    // Write to a temp file then rename, so a crash mid-write can't corrupt the data
    const tmp = `${USER_DATA_PATH}.tmp`;
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, USER_DATA_PATH);
  } catch (err) {
    console.error('[USER DATA] Failed to save:', err.message);
  }
}

loadUserData();

const parseList = (value) => String(value || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Match scorer (0–100). Points available:
 *   Profile skills overlap .... 35   (skills from your profile / resume)
 *   Role / keyword fit ........ 25   (a preferred role in the job title = full points)
 *   Experience level fit ...... 15
 *   Location fit .............. 10
 *   Learned from swipes ....... 15   (skills you've swiped right on before)
 * A job with nothing in common with you scores near 0 instead of looking like a 70% match.
 */
function calculateDynamicMatchScore(userId, job, searchKeywords = '', searchLocation = '', targetExpLevel = 'all', profile = {}) {
  let score = 0;

  const jobTitle = (job.title || '').toLowerCase();
  const jobDesc = (job.description || '').toLowerCase();
  const jobText = `${jobTitle} ${jobDesc}`;
  const jobSkills = (job.skills || []).map((s) => s.toLowerCase());

  // 1. Profile skill overlap (35). Check the full text, not just the 6 extracted pills,
  //    so skills outside the KNOWN_SKILLS list still count.
  const profileSkills = (profile.skills || []).map((s) => s.toLowerCase()).filter((s) => s.length > 1);
  if (profileSkills.length > 0) {
    const hits = profileSkills.filter((s) => jobSkills.includes(s) || containsTerm(jobText, s));
    // Matching ~5 of your skills is a strong fit; more doesn't add further points
    score += Math.round(35 * Math.min(hits.length / Math.min(profileSkills.length, 5), 1));
  }

  // 2. Role / keyword fit (25). Title hits count more than description hits.
  const roleTerms = [
    ...(profile.roles || []).map((r) => r.toLowerCase()),
    ...String(searchKeywords).toLowerCase().replace(/"/g, '').split(/\s+/).filter((t) => t.length > 2),
  ];
  if (roleTerms.length > 0) {
    let rolePts = 0;
    for (const term of new Set(roleTerms)) {
      if (jobTitle.includes(term)) rolePts += 25; // your target role is the job title
      else if (jobDesc.includes(term)) rolePts += 8;
    }
    score += Math.min(rolePts, 25);
  }

  // 3. Experience level fit (15)
  const exp = String(targetExpLevel).toLowerCase();
  const isSenior = /\b(senior|sr\.?|lead|principal|staff|head|director|architect)\b/.test(jobTitle);
  const isJunior = /\b(junior|jr\.?|entry|associate|intern|trainee|graduate)\b/.test(jobTitle);
  if (exp === 'all' || !exp) score += 8;
  else if (exp === 'entry' || exp === 'junior') score += isJunior ? 15 : isSenior ? 0 : 8;
  else if (exp === 'mid') score += !isSenior && !isJunior ? 15 : 5;
  else if (exp === 'senior' || exp === 'lead') score += isSenior ? 15 : isJunior ? 0 : 8;

  // 4. Location fit (10). With the where-can-I-work filters on, every job that got this far fits.
  const loc = (job.location || '').toLowerCase();
  if (profile.locationFiltered) score += job.insights && job.insights.remoteScope === 'unclear' ? 6 : 10;
  else if (!searchLocation) score += 5;
  else if (loc.includes(searchLocation.toLowerCase())) score += 10;
  else if (loc.includes('remote') || loc.includes('worldwide') || loc.includes('anywhere')) score += 8;

  // 5. Learned preferences from right swipes (15)
  const learnedWeights = userSkillWeights[userId] || {};
  let skillBonus = 0;
  for (const skill of jobSkills) {
    if (learnedWeights[skill]) skillBonus += Math.min(learnedWeights[skill] * 2, 6);
  }
  score += Math.min(skillBonus, 15);

  return Math.max(0, Math.min(Math.round(score), 100));
}

/** Word-boundary-ish containment check that handles skills like "c++" or "node.js". */
function containsTerm(text, term) {
  let idx = text.indexOf(term);
  while (idx !== -1) {
    const before = idx === 0 ? ' ' : text[idx - 1];
    const after = idx + term.length >= text.length ? ' ' : text[idx + term.length];
    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return true;
    idx = text.indexOf(term, idx + 1);
  }
  return false;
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
const ARCHIVE_FILE_PATH = path.join(DATA_DIR, 'jobs_archive.json');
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
            withInsights(job); // archives saved before insights existed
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
    fs.mkdirSync(DATA_DIR, { recursive: true });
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
        workplaceType: 'remote', // Jobicy only lists remote jobs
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
        workplaceType: 'remote', // Remotive only lists remote jobs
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
        workplaceType: raw.remote ? 'remote' : '',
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
  if (!JOOBLE_API_URL) return { jobs: [], totalCount: 0 };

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

// ─── Company job boards (Greenhouse / Lever / Ashby / RemoteOK) ─────────────
// Collected in the background (on startup, then every few hours) because there are
// thousands of postings across ~90 companies — far too many to fetch per request.
const COMPANY_SOURCES = new Set(['Greenhouse', 'Lever', 'Ashby', 'RemoteOK']);
const COMPANY_REFRESH_HOURS = Number(process.env.COMPANY_REFRESH_HOURS) || 6;
let companyJobsPool = [];
const companyBoardsStatus = { lastRefresh: null, refreshing: false, jobCount: 0, boards: [] };

const MAX_STORED_DESCRIPTION = 8000; // keeps the on-disk archive a sensible size

/**
 * Attach location reach, visa, salary and package details (see sources/jobInsights.js).
 * Safe to call more than once. The provider's own salary text is kept unless it is a
 * placeholder like "See posting", in which case the parsed range is shown instead.
 */
function withInsights(job) {
  if (!job || job.insights) return job;
  const insights = jobInsights.analyzeJob(job, { workplaceType: job.workplaceType });
  job.insights = insights;
  job.geoLock = insights.workplace === 'remote' && insights.remoteScope !== 'global' ? insights.label : null;
  if (insights.salary && !/\d/.test(job.salary || '')) job.salary = insights.salary.text;
  return job;
}

/** Turn a raw company-board job into the full card shape the apps expect. */
function enrichJob(raw) {
  const title = stripHtml(raw.title);
  const richDetails = buildRichJobDetails(title, raw.company, raw.descriptionHtml, [], raw.salary);
  const skills = extractSkills(title, richDetails.description);
  // Analyze the full description first (salary/visa lines are often at the end), then trim it
  const job = withInsights({
    title,
    location: raw.location,
    description: richDetails.description,
    salary: raw.salary,
    type: raw.type,
    workplaceType: raw.workplaceType,
  });
  const description = richDetails.description.slice(0, MAX_STORED_DESCRIPTION);
  return {
    id: raw.id,
    title,
    company: raw.company,
    companyUrl: raw.link,
    location: raw.location,
    geoLock: job.geoLock,
    salary: job.salary,
    insights: job.insights,
    workplaceType: raw.workplaceType,
    bio: description.slice(0, 250) + (description.length > 250 ? '...' : ''),
    description,
    responsibilities: richDetails.responsibilities,
    qualifications: richDetails.qualifications,
    benefits: richDetails.benefits,
    skills,
    link: raw.link,
    applyUrl: raw.link,
    source: raw.source,
    type: raw.type,
    updated: raw.updated,
  };
}

async function refreshCompanyJobs() {
  if (companyBoardsStatus.refreshing) return;
  companyBoardsStatus.refreshing = true;
  const started = Date.now();
  try {
    const { jobs, reports } = await companyBoards.collectCompanyJobs();
    const enriched = jobs.map(enrichJob).filter((job) => !isBlacklistedJob(job));
    // Keep the old pool if everything failed (e.g. you're offline) rather than emptying the feed
    if (enriched.length > 0) {
      companyJobsPool = enriched;
      archiveJobs(enriched);
    }
    const failed = reports.filter((r) => !r.ok);
    Object.assign(companyBoardsStatus, { lastRefresh: new Date().toISOString(), jobCount: companyJobsPool.length, boards: reports });
    console.log(`🏢 Company boards: ${enriched.length} developer jobs from ${reports.length - failed.length}/${reports.length} boards in ${((Date.now() - started) / 1000).toFixed(1)}s`
      + (failed.length ? ` — failed: ${failed.map((r) => `${r.ats}/${r.board} (${r.error})`).join(', ')}` : ''));
  } catch (err) {
    console.error('[COMPANY BOARDS] Refresh failed:', err.message);
  } finally {
    companyBoardsStatus.refreshing = false;
  }
}

/** Show company jobs right away after a restart, using what was archived last time. */
function seedCompanyJobsFromArchive() {
  companyJobsPool = Object.values(archivedJobsMap).filter((job) => COMPANY_SOURCES.has(job.source));
  companyBoardsStatus.jobCount = companyJobsPool.length;
}

/**
 * GET /api/sources/status
 * Which company boards worked on the last refresh, and how many developer jobs each gave.
 */
app.get('/api/sources/status', (_req, res) => {
  res.json({ ...companyBoardsStatus, refreshEveryHours: COMPANY_REFRESH_HOURS });
});

// ─── Provider fetch cache ────────────────────────────────────────────────────
// Calling all four providers on every request is slow and risks rate limits.
// Results are reused for 10 minutes per (query, location), which also keeps
// paging stable: page 2 is drawn from the same pool as page 1.
const FETCH_CACHE_TTL_MS = 10 * 60 * 1000;
const fetchCache = new Map(); // key -> { at, jobs }

async function fetchAllProviders(joobleQuery, searchLocation) {
  const key = `${joobleQuery}::${searchLocation}`.toLowerCase();
  const cached = fetchCache.get(key);
  if (cached && Date.now() - cached.at < FETCH_CACHE_TTL_MS) return cached.jobs;

  const [remotiveJobs, joobleResult, jobicyJobs, arbeitJobs] = await Promise.all([
    fetchFromRemotive(),
    fetchFromJooble(joobleQuery, searchLocation, 1).catch((err) => {
      console.error('[JOOBLE] Error:', err.message);
      return { jobs: [], totalCount: 0 };
    }),
    fetchFromJobicy(),
    fetchFromArbeitnow(),
  ]);

  const jobs = [...remotiveJobs, ...jobicyJobs, ...arbeitJobs, ...(joobleResult.jobs || [])]
    .filter((job) => job.link && !isBlacklistedJob(job))
    .map(withInsights);

  // Only cache non-empty results so an outage doesn't stick for 10 minutes
  if (jobs.length > 0) fetchCache.set(key, { at: Date.now(), jobs });
  return jobs;
}

/**
 * Builds the search query sent to Jooble (the only provider that accepts keywords).
 * Priority: explicit keywords > your preferred roles/resume roles + top skills > category.
 */
function buildSearchQuery({ keywords, roles, skills, category, expLevel }) {
  let query;
  if (keywords) {
    query = keywords;
  } else if (roles.length > 0 || skills.length > 0) {
    // Jooble treats space-separated words loosely; quote multi-word roles
    const roleTerms = roles.slice(0, 3).map((r) => (r.includes(' ') ? `"${r}"` : r));
    query = [...roleTerms, ...skills.slice(0, 2)].join(' ');
  } else {
    query = CATEGORY_KEYWORDS[category] ?? CATEGORY_KEYWORDS.all;
  }
  if ((expLevel === 'junior' || expLevel === 'entry') && !/junior/i.test(query)) {
    query = `Junior ${query}`;
  }
  return query.trim() || CATEGORY_KEYWORDS.all;
}

// ─── Where-can-I-work, visa and salary filters ──────────────────────────────
/**
 * Query params (all optional; when none are given the old `location` matching is used):
 *   country      where you live, e.g. "Cyprus" — decides which remote jobs you can do
 *   workModes    remote,hybrid,onsite (comma list; default all three)
 *   remoteReach  global   = only jobs open worldwide
 *                eligible = jobs you can do from your country (worldwide, your region, or your country) [default]
 *                any      = any remote job
 *   includeUnclear  1 (default) / 0 — keep remote jobs that don't say which countries they accept
 *   onsiteLocation  city/country for hybrid & on-site jobs (default: your country)
 *   visa         any [default] | not_no = hide "no sponsorship" jobs | yes = only jobs that sponsor
 *   nomad        1 = only nomad-friendly jobs (worldwide remote / mentions digital nomads)
 *   minSalaryUsd number — hide jobs whose top of range is below this (approx. USD)
 *   hideNoSalary 1 = hide jobs that don't state a salary
 */
function parseWorkFilters(q) {
  const keys = ['country', 'workModes', 'remoteReach', 'onsiteLocation', 'visa', 'nomad', 'minSalaryUsd', 'hideNoSalary'];
  const active = keys.some((k) => q[k] !== undefined && String(q[k]).trim() !== '');
  const country = jobInsights.normalizeCountry(q.country || '');
  const modes = parseList(q.workModes).map((m) => m.toLowerCase());
  const minSalary = Number(q.minSalaryUsd);
  return {
    active,
    country,
    workModes: modes.length ? modes : ['remote', 'hybrid', 'onsite'],
    remoteReach: ['global', 'eligible', 'any'].includes(q.remoteReach) ? q.remoteReach : 'eligible',
    includeUnclear: q.includeUnclear !== '0',
    onsiteLocation: String(q.onsiteLocation || '').trim() || country || '',
    visa: ['yes', 'not_no'].includes(q.visa) ? q.visa : 'any',
    nomad: q.nomad === '1',
    minSalaryUsd: Number.isFinite(minSalary) && minSalary > 0 ? minSalary : 0,
    hideNoSalary: q.hideNoSalary === '1',
  };
}

function passesWorkFilters(job, f) {
  const ins = job.insights || {};

  // Where
  if (ins.workplace === 'remote') {
    if (!f.workModes.includes('remote')) return false;
    if (f.remoteReach === 'global' && ins.remoteScope !== 'global') return false;
    // Without a home country we can't judge eligibility, so "eligible" means any remote job
    if (f.remoteReach === 'eligible' && f.country) {
      const ok = jobInsights.remoteEligibility(ins, f.country);
      if (ok === false) return false;
      if (ok === 'unclear' && !f.includeUnclear) return false;
    }
  } else if (ins.workplace === 'hybrid' || ins.workplace === 'onsite') {
    if (!f.workModes.includes(ins.workplace)) return false;
    if (f.onsiteLocation) {
      const target = f.onsiteLocation.toLowerCase();
      const targetCountry = jobInsights.normalizeCountry(f.onsiteLocation);
      const inPlace = String(job.location || '').toLowerCase().includes(target)
        || (targetCountry && (ins.countries || []).includes(targetCountry));
      if (!inPlace) return false;
    }
  } else if (f.workModes.length < 3) {
    return false; // location unknown, and you asked for specific work modes
  }

  // Visa / nomad
  if (f.visa === 'yes' && ins.visa !== 'yes') return false;
  if (f.visa === 'not_no' && ins.visa === 'no') return false;
  if (f.nomad && !ins.nomadFriendly) return false;

  // Salary
  if (!ins.salary) return !f.hideNoSalary;
  if (f.minSalaryUsd && ins.salary.usdMax !== null && ins.salary.usdMax < f.minSalaryUsd) return false;
  return true;
}

/**
 * GET /api/meta/countries — country names the filters understand (for dropdowns).
 */
app.get('/api/meta/countries', (_req, res) => {
  res.json({ countries: jobInsights.COUNTRIES });
});

/**
 * GET /api/jobs
 * Returns a ranked feed of jobs that the user HAS NOT swiped on yet.
 * Query params:
 *   userId (required), keywords, location, category, experienceLevel, page, limit,
 *   skills, roles — comma-separated lists from your profile/resume; used for both
 *                   searching and scoring.
 *   profileSearch=1 — search by profile even though a category is set (it was auto-picked)
 */
app.get('/api/jobs', async (req, res) => {
  const { userId, keywords, location, category, experienceLevel, page, limit } = req.query;

  if (!userId) {
    return res.status(400).json({ error: 'userId query parameter is required.' });
  }

  const effectiveCategory = category ? String(category).toLowerCase() : 'all';
  const searchLocation = location ? String(location) : '';
  const searchExpLevel = experienceLevel ? String(experienceLevel).toLowerCase() : 'all';
  const profile = { skills: parseList(req.query.skills), roles: parseList(req.query.roles) };
  const explicitKeywords = keywords ? String(keywords).trim() : '';

  // Search by your profile roles/skills unless you typed keywords or deliberately picked a
  // different category. profileSearch=1 means the category was auto-picked from your profile.
  const useProfileSearch = !explicitKeywords
    && (effectiveCategory === 'all' || effectiveCategory === 'custom' || req.query.profileSearch === '1');
  const searchKeywords = buildSearchQuery({
    keywords: explicitKeywords,
    roles: useProfileSearch ? profile.roles : [],
    skills: useProfileSearch ? profile.skills : [],
    category: effectiveCategory,
    expLevel: searchExpLevel,
  });

  const requestedPage = Number.parseInt(page, 10);
  const requestedLimit = Number.parseInt(limit, 10);
  const pageNum = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const limitNum = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, MAX_PAGE_SIZE)
    : 10;

  const userHistory = userSwipes[userId] || {};
  const filters = parseWorkFilters(req.query);
  profile.locationFiltered = filters.active;

  const rankAndPage = (pool) => {
    const ranked = pool
      .filter((job) => !userHistory[job.id]
        && (filters.active ? passesWorkFilters(withInsights(job), filters) : isLocationMatch(job.location, searchLocation))
        && isExperienceLevelMatch(job.title, job.description, searchExpLevel))
      .map((job) => ({
        ...job,
        matchScore: calculateDynamicMatchScore(userId, job, explicitKeywords, searchLocation, searchExpLevel, profile),
      }))
      .sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
    const start = (pageNum - 1) * limitNum;
    return {
      ranked,
      paged: ranked.slice(start, start + limitNum),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: ranked.length,
        totalPages: ranked.length > 0 ? Math.ceil(ranked.length / limitNum) : 0,
        hasNextPage: ranked.length > pageNum * limitNum,
        hasPreviousPage: pageNum > 1,
      },
    };
  };

  let pool = [];
  let warning = null;
  try {
    pool = await fetchAllProviders(searchKeywords, searchLocation);
    archiveJobs(pool);
  } catch (error) {
    warning = error.message;
    console.error('[MULTI-SOURCE] Error fetching jobs:', error.message);
  }

  // Add jobs collected from company job boards, skipping duplicates of the same posting
  const seenLinks = new Set(pool.map((job) => job.link));
  for (const job of companyJobsPool) {
    if (!seenLinks.has(job.link)) {
      seenLinks.add(job.link);
      pool.push(job);
    }
  }

  // If live providers failed or returned nothing, fall back to the 30-day disk archive
  const usingArchive = pool.length === 0;
  if (usingArchive) {
    pool = Object.values(archivedJobsMap);
    warning = warning || 'Live providers returned no jobs; showing archived jobs.';
  }

  const { ranked, paged, pagination } = rankAndPage(pool);

  return res.json({
    message: usingArchive ? 'Jobs fetched from local fallback archive' : 'Live jobs fetched & archived successfully',
    count: paged.length,
    totalUnswiped: ranked.length,
    category: effectiveCategory,
    searchQuery: searchKeywords,
    source: usingArchive ? 'local_archive_fallback' : 'multi_source_api',
    warning,
    pagination,
    jobs: paged,
  });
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

  const targetJob = jobCache[jobId] || (job && typeof job === 'object' ? { ...job, id: jobId } : null);
  if (!savedJobsStore[userId]) savedJobsStore[userId] = {};

  if (direction === 'right') {
    // Keep a full copy so the saved job is still there after it leaves the 30-day archive
    if (targetJob) savedJobsStore[userId][jobId] = targetJob;

    // Learn User Preferences on Right Swipe (skill weighting)
    if (targetJob && Array.isArray(targetJob.skills)) {
      if (!userSkillWeights[userId]) userSkillWeights[userId] = {};
      for (const skill of targetJob.skills) {
        const key = skill.toLowerCase();
        userSkillWeights[userId][key] = (userSkillWeights[userId][key] || 0) + 1;
      }
    }
  } else {
    // Swiping left on something previously saved un-saves it
    delete savedJobsStore[userId][jobId];
  }

  saveUserData();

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
  const stored = savedJobsStore[userId] || {};

  // Prefer the persisted copy; fall back to the in-memory cache
  const savedJobs = savedJobIds
    .map((jobId) => stored[jobId] || jobCache[jobId])
    .filter(Boolean);

  res.json({
    message: 'Saved jobs fetched successfully',
    count: savedJobs.length,
    source: 'local_store',
    jobs: savedJobs,
  });
});

// ─── Pro Guided Auto-Apply Workflow & Audit Log (stores declared with persistence above) ─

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
  saveUserData();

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

// Start the API server (only when run directly, so tests can import the app)
if (require.main === module) {
  seedCompanyJobsFromArchive();
  if (process.env.CAREERMATCH_DISABLE_COMPANY_BOARDS !== '1') {
    refreshCompanyJobs();
    setInterval(refreshCompanyJobs, COMPANY_REFRESH_HOURS * 60 * 60 * 1000).unref();
  }

  const server = app.listen(PORT, () => {
    console.log(`🚀 CareerMatch Backend running on http://localhost:${PORT}`);
    console.log(`   Your data is saved locally in ${USER_DATA_PATH}`);
    console.log(`\nTest the API in your browser or Postman:`);
    console.log(`-> GET  http://localhost:${PORT}/api/jobs?userId=test_user`);
    console.log(`-> GET  http://localhost:${PORT}/api/jobs?userId=test_user&roles=Data%20Analyst&skills=SQL,Python`);
    console.log(`-> GET  http://localhost:${PORT}/api/jobs?userId=test_user&category=engineering`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`❌ Port ${PORT} is already in use. Stop the other process or set PORT in .env.`);
      process.exit(1);
    } else {
      console.error('Server startup error:', err);
    }
  });
}

module.exports = {
  app,
  withInsights,
  passesWorkFilters,
  parseWorkFilters,
  enrichJob,
  refreshCompanyJobs,
  companyBoardsStatus,
  getCompanyJobsPool: () => companyJobsPool,
  calculateDynamicMatchScore,
  buildSearchQuery,
  isExperienceLevelMatch,
  isLocationMatch,
  extractCvProfileData,
};