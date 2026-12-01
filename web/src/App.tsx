import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion';
import { MapPin, X, Check, Zap, RefreshCw, LogOut, UserRound, Moon, Sun, Search, RotateCcw, Info, ExternalLink, SlidersHorizontal, Bookmark, Edit3, Target, Briefcase, DollarSign, Wrench } from 'lucide-react';
import { fetchJobs, recordSwipe, parseCvFile, fetchCountries, DEFAULT_WORK_FILTERS, type JobCategory, type JobInsights, type WorkFilters } from './careermatchApi';
import LandingPage from './LandingPage';
import { useDeviceInfo } from './useDeviceInfo';
import { useTheme } from './useTheme';

type SwipeDirection = 'right' | 'left';

type Job = {
  id: number | string;
  title: string;
  company: string;
  location: string;
  salary: string;
  bio: string;
  description?: string;
  responsibilities?: string[];
  qualifications?: string[];
  benefits?: string[];
  skills: string[];
  matchScore?: number;
  matchReasons?: string[];
  link?: string;
  imageUrl?: string;
  applyUrl?: string;
  source?: string;
  type?: string;
  geoLock?: string | null;
  insights?: JobInsights;
};

type SavedJobStatus = 'saved' | 'reviewed' | 'applied' | 'archived';

type SavedJobEntry = {
  job: Job;
  status: SavedJobStatus;
  savedAt: string;
  updatedAt: string;
};

type SwipeRecord = {
  jobId: string;
  direction: SwipeDirection;
  at: string;
  company: string;
  skills: string[];
};

type LocalAccount = {
  id: string;
  name: string;
  email: string;
  password: string;
};

type LocalSession = {
  userId: string;
  name: string;
  email: string;
};

type ExperienceLevel = 'entry' | 'mid' | 'senior' | 'lead';
type RemotePreference = 'remote' | 'hybrid' | 'onsite' | 'flexible';

type UserProfile = {
  fullName: string;
  headline: string;
  preferredRoles: string[];
  skills: string[];
  preferredLocations: string[];
  /** Where you live: decides which remote jobs you can actually do */
  homeCountry?: string;
  salaryMin: number;
  salaryMax: number;
  experienceLevel: ExperienceLevel;
  remotePreference: RemotePreference;
  cvUrl?: string;
  cvFileName?: string;
  cvUploadedAt?: string;
};



const ACCOUNTS_KEY = 'careermatch_local_accounts';
const SESSION_KEY = 'careermatch_local_session';
const PROFILES_KEY = 'careermatch_local_profiles';
const SWIPE_HISTORY_KEY = 'careermatch_swipe_history';
const SAVED_JOBS_KEY = 'careermatch_saved_jobs';

const readAccounts = (): LocalAccount[] => {
  const raw = localStorage.getItem(ACCOUNTS_KEY);
  if (!raw) {
    return [];
  }

  try {
    return JSON.parse(raw) as LocalAccount[];
  } catch {
    return [];
  }
};

const writeAccounts = (accounts: LocalAccount[]) => {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
};

const readSession = (): LocalSession | null => {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as LocalSession;
  } catch {
    return null;
  }
};

const writeSession = (session: LocalSession) => {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
};

const clearSession = () => {
  localStorage.removeItem(SESSION_KEY);
};

const readProfiles = (): Record<string, UserProfile> => {
  const raw = localStorage.getItem(PROFILES_KEY);
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw) as Record<string, UserProfile>;
  } catch {
    return {};
  }
};

const writeProfiles = (profiles: Record<string, UserProfile>) => {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
};

const getProfile = (userId: string): UserProfile | null => {
  const profiles = readProfiles();
  return profiles[userId] ?? null;
};

const saveProfile = (userId: string, profile: UserProfile) => {
  const profiles = readProfiles();
  profiles[userId] = profile;
  writeProfiles(profiles);
};

const parseCommaList = (value: string): string[] =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const inferCategoryFromProfile = (profile: UserProfile): JobCategory => {
  const tokens = [...profile.preferredRoles, ...profile.skills]
    .join(' ')
    .toLowerCase();

  if (['product manager', 'product owner', 'pm'].some((s) => tokens.includes(s))) return 'product';
  if (['data', 'machine learning', 'ai', 'ml', 'analytics'].some((s) => tokens.includes(s))) return 'data';
  if (['devops', 'sre', 'cloud', 'aws', 'kubernetes'].some((s) => tokens.includes(s))) return 'devops';
  if (['security', 'cybersecurity'].some((s) => tokens.includes(s))) return 'security';
  if (['designer', 'ux', 'ui', 'figma', 'design'].some((s) => tokens.includes(s))) return 'design';
  if (['engineer', 'developer', 'frontend', 'backend', 'full stack'].some((s) => tokens.includes(s))) return 'engineering';
  if (['marketing', 'growth', 'seo'].some((s) => tokens.includes(s))) return 'marketing';
  if (['sales', 'account executive', 'sdr'].some((s) => tokens.includes(s))) return 'sales';
  if (['finance', 'accounting'].some((s) => tokens.includes(s))) return 'finance';
  if (['operations', 'project manager', 'hr'].some((s) => tokens.includes(s))) return 'operations';

  return 'all';
};

const toJobId = (job: Job): string => String(job.id);



const buildApplyUrl = (job: Job): string => {
  if (job.link) {
    return job.link;
  }
  if (job.applyUrl) {
    return job.applyUrl;
  }
  return 'https://jooble.org';
};

const withApplyUrl = (job: Job): Job => ({
  ...job,
  applyUrl: buildApplyUrl(job),
});

const readSwipeHistoryStore = (): Record<string, SwipeRecord[]> => {
  const raw = localStorage.getItem(SWIPE_HISTORY_KEY);
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw) as Record<string, SwipeRecord[]>;
  } catch {
    return {};
  }
};

const writeSwipeHistoryStore = (store: Record<string, SwipeRecord[]>) => {
  localStorage.setItem(SWIPE_HISTORY_KEY, JSON.stringify(store));
};

const getUserSwipeHistory = (userId: string): SwipeRecord[] => {
  const store = readSwipeHistoryStore();
  return store[userId] ?? [];
};

const appendUserSwipeHistory = (userId: string, record: SwipeRecord): SwipeRecord[] => {
  const store = readSwipeHistoryStore();
  const updated = [...(store[userId] ?? []), record];
  store[userId] = updated;
  writeSwipeHistoryStore(store);
  return updated;
};

const readSavedJobsStore = (): Record<string, SavedJobEntry[]> => {
  const raw = localStorage.getItem(SAVED_JOBS_KEY);
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw) as Record<string, SavedJobEntry[]>;
  } catch {
    return {};
  }
};

const writeSavedJobsStore = (store: Record<string, SavedJobEntry[]>) => {
  localStorage.setItem(SAVED_JOBS_KEY, JSON.stringify(store));
};

const getUserSavedJobs = (userId: string): SavedJobEntry[] => {
  const store = readSavedJobsStore();
  return store[userId] ?? [];
};

const upsertUserSavedJob = (userId: string, job: Job): SavedJobEntry[] => {
  const now = new Date().toISOString();
  const store = readSavedJobsStore();
  const existing = store[userId] ?? [];
  const existingIndex = existing.findIndex((entry) => toJobId(entry.job) === toJobId(job));

  const normalizedJob = withApplyUrl(job);

  if (existingIndex >= 0) {
    const merged = [...existing];
    merged[existingIndex] = {
      ...merged[existingIndex],
      job: normalizedJob,
      status: merged[existingIndex].status === 'archived' ? 'saved' : merged[existingIndex].status,
      updatedAt: now,
    };
    store[userId] = merged;
    writeSavedJobsStore(store);
    return merged;
  }

  const next: SavedJobEntry[] = [
    {
      job: normalizedJob,
      status: 'saved',
      savedAt: now,
      updatedAt: now,
    },
    ...existing,
  ];

  store[userId] = next;
  writeSavedJobsStore(store);
  return next;
};

const updateSavedJobStatus = (userId: string, jobId: string, status: SavedJobStatus): SavedJobEntry[] => {
  const store = readSavedJobsStore();
  const existing = store[userId] ?? [];
  const now = new Date().toISOString();

  const next = existing.map((entry) => {
    if (toJobId(entry.job) !== jobId) {
      return entry;
    }

    return {
      ...entry,
      status,
      updatedAt: now,
    };
  });

  store[userId] = next;
  writeSavedJobsStore(store);
  return next;
};

const adaptiveSkillWeight = (skill: string, history: SwipeRecord[]): number => {
  const normalizedSkill = skill.toLowerCase();
  let liked = 0;
  let skipped = 0;

  history.forEach((record) => {
    const hasSkill = record.skills.some((item) => item.toLowerCase() === normalizedSkill);
    if (!hasSkill) {
      return;
    }

    if (record.direction === 'right') {
      liked += 1;
    } else {
      skipped += 1;
    }
  });

  return liked - skipped;
};

const adaptiveCompanyWeight = (company: string, history: SwipeRecord[]): number => {
  const normalizedCompany = company.toLowerCase();
  let liked = 0;
  let skipped = 0;

  history.forEach((record) => {
    if (record.company.toLowerCase() !== normalizedCompany) {
      return;
    }

    if (record.direction === 'right') {
      liked += 1;
    } else {
      skipped += 1;
    }
  });

  return liked - skipped;
};

const tokenize = (value: string): string[] =>
  value
    .toLowerCase()
    .split(/[^a-z0-9+#]+/)
    .map((token) => token.trim())
    .filter(Boolean);

const parseSalaryRange = (salaryText: string): { min: number; max: number } | null => {
  const values = salaryText.match(/\d+/g);
  if (!values || values.length === 0) {
    return null;
  }

  const normalized = values.map((value) => Number.parseInt(value, 10));
  const minRaw = normalized[0];
  const maxRaw = normalized.length > 1 ? normalized[1] : normalized[0];

  // Heuristic for salary notation like "$150k" or "$140"
  const min = minRaw < 1000 ? minRaw * 1000 : minRaw;
  const max = maxRaw < 1000 ? maxRaw * 1000 : maxRaw;

  return { min, max };
};

const inferExperienceWeight = (title: string): ExperienceLevel => {
  const normalized = title.toLowerCase();
  if (normalized.includes('lead') || normalized.includes('principal')) {
    return 'lead';
  }
  if (normalized.includes('senior') || normalized.includes('staff')) {
    return 'senior';
  }
  if (normalized.includes('junior') || normalized.includes('associate') || normalized.includes('intern')) {
    return 'entry';
  }
  return 'mid';
};

const experienceRank: Record<ExperienceLevel, number> = {
  entry: 1,
  mid: 2,
  senior: 3,
  lead: 4,
};

const rankJobsForProfile = (jobs: Job[], profile: UserProfile, swipeHistory: SwipeRecord[]): Job[] => {
  const profileSkills = profile.skills.map((skill) => skill.toLowerCase());
  const profileRoleTokens = tokenize(profile.preferredRoles.join(' '));
  const profileLocationTokens = profile.preferredLocations.map((location) => location.toLowerCase());

  return jobs
    .map((job) => {
      let score = 0;
      const reasons: string[] = [];

      const skillMatches = job.skills.filter((skill) => profileSkills.includes(skill.toLowerCase()));
      const skillRatio = job.skills.length > 0 ? skillMatches.length / job.skills.length : 0;
      const skillScore = Math.round(skillRatio * 40);
      score += skillScore;
      if (skillMatches.length > 0) {
        reasons.push(`Skill match: ${skillMatches.slice(0, 2).join(', ')}`);
      }

      const titleTokens = tokenize(job.title);
      const roleOverlap = titleTokens.filter((token) => profileRoleTokens.includes(token));
      const roleScore = roleOverlap.length > 0 ? Math.min(20, roleOverlap.length * 8) : 0;
      score += roleScore;
      if (roleScore > 0) {
        reasons.push('Role alignment');
      }

      const jobLocation = job.location.toLowerCase();
      let locationScore = 0;
      if (jobLocation.includes('remote')) {
        locationScore = profile.remotePreference === 'onsite' ? 5 : 15;
      } else {
        const exactLocationMatch = profileLocationTokens.some((location) => jobLocation.includes(location));
        if (exactLocationMatch) {
          locationScore = 15;
        } else if (profile.remotePreference === 'remote') {
          locationScore = 2;
        } else if (profile.remotePreference === 'hybrid' || profile.remotePreference === 'flexible') {
          locationScore = 8;
        }
      }
      score += locationScore;
      if (locationScore >= 12) {
        reasons.push('Location fit');
      }

      const usd = job.insights?.salary;
      const salaryRange = usd && usd.usdMin && usd.usdMax ? { min: usd.usdMin, max: usd.usdMax } : parseSalaryRange(job.salary);
      if (salaryRange) {
        if (salaryRange.max >= profile.salaryMin && salaryRange.min <= profile.salaryMax) {
          score += 15;
          reasons.push('Salary range fit');
        } else if (salaryRange.max >= profile.salaryMin * 0.9) {
          score += 7;
        }
      }

      const jobExperience = inferExperienceWeight(job.title);
      const distance = Math.abs(experienceRank[jobExperience] - experienceRank[profile.experienceLevel]);
      const experienceScore = Math.max(0, 10 - distance * 4);
      score += experienceScore;
      if (experienceScore >= 8) {
        reasons.push('Experience fit');
      }

      let adaptiveScore = 0;
      job.skills.forEach((skill) => {
        adaptiveScore += adaptiveSkillWeight(skill, swipeHistory) * 2;
      });

      const companyWeight = adaptiveCompanyWeight(job.company, swipeHistory) * 4;
      adaptiveScore += companyWeight;
      adaptiveScore = Math.max(-20, Math.min(20, adaptiveScore));
      score += adaptiveScore;

      if (adaptiveScore >= 8) {
        reasons.push('Similar to jobs you liked');
      }

      if (adaptiveScore <= -8) {
        reasons.push('Lowered by swipe history');
      }

      return {
        ...withApplyUrl(job),
        matchScore: Math.min(100, score),
        matchReasons: reasons.slice(0, 3),
      };
    })
    .sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0));
};

type JobCardProps = {
  job: Job;
  index: number;
  onSwipe: (direction: SwipeDirection, job: Job) => void;
  onOpenDetail: (job: Job) => void;
  cardHeight: number;
  isMobile: boolean;
};

const getCompanyInitials = (company?: string): string => {
  if (!company) return 'CM';
  const words = company.trim().split(/\s+/);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return company.substring(0, 2).toUpperCase();
};

const getCategoryGradientClasses = (title = '', skills: string[] = []): string => {
  const text = (title + ' ' + skills.join(' ')).toLowerCase();
  if (text.includes('design') || text.includes('ux') || text.includes('ui') || text.includes('figma')) {
    return 'from-purple-950 via-fuchsia-950 to-pink-950';
  }
  if (text.includes('product') || text.includes('manager') || text.includes('growth') || text.includes('marketing')) {
    return 'from-emerald-950 via-teal-950 to-cyan-950';
  }
  if (text.includes('data') || text.includes('ai') || text.includes('machine') || text.includes('analytics')) {
    return 'from-indigo-950 via-violet-950 to-purple-950';
  }
  return 'from-slate-950 via-cyan-950 to-blue-950';
};

const JobCard = ({ job, index, onSwipe, onOpenDetail, cardHeight, isMobile }: JobCardProps) => {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-30, 30]);
  const likeOpacity = useTransform(x, [0, 80, 160], [0, 0.5, 1]);
  const nopeOpacity = useTransform(x, [-160, -80, 0], [1, 0.5, 0]);

  const isFront = index === 0;

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: { offset: { x: number } }) => {
    if (!isFront) {
      return;
    }

    if (info.offset.x > 100) {
      onSwipe('right', job);
    } else if (info.offset.x < -100) {
      onSwipe('left', job);
    }
  };

  const companyInitials = getCompanyInitials(job.company);
  const categoryGradient = getCategoryGradientClasses(job.title, job.skills);
  const hasImage = Boolean(job.imageUrl && job.imageUrl.trim() !== '');

  return (
    <motion.div
      drag={isFront ? 'x' : false}
      dragElastic={0.2}
      initial={{ opacity: 0, scale: 0.96, y: 24 }}
      animate={{ opacity: 1, scale: isFront ? 1 : 1 - index * 0.05, y: isFront ? 0 : index * 15 }}
      exit={{ opacity: 0, scale: 0.9, x: isFront ? 360 : 0, rotate: isFront ? 18 : 0 }}
      transition={{ type: 'spring', stiffness: 220, damping: 22 }}
      style={{
        x: isFront ? x : 0,
        rotate: isFront ? rotate : 0,
        zIndex: 50 - index,
        height: cardHeight,
      }}
      onDragEnd={handleDragEnd}
      className={`absolute w-full bg-gradient-to-br ${categoryGradient} rounded-3xl shadow-2xl flex flex-col justify-end overflow-hidden border border-slate-700/80 ${isFront ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      {hasImage ? (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-40"
          style={{ backgroundImage: `url('${job.imageUrl}')` }}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center pt-8 pointer-events-none opacity-85">
          <div className="w-28 h-28 rounded-full bg-white/10 backdrop-blur-md border border-white/25 shadow-2xl flex items-center justify-center transform -translate-y-12">
            <span className="text-4xl font-black text-white tracking-wider">{companyInitials}</span>
          </div>
        </div>
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-transparent z-10" />

      {isFront && (
        <>
          <motion.div
            style={{ opacity: likeOpacity }}
            className="absolute top-6 right-6 z-30 border-2 border-emerald-400 text-emerald-300 font-black px-4 py-1.5 rounded-xl bg-emerald-950/70 shadow-lg tracking-wider"
          >
            LIKE
          </motion.div>
          <motion.div
            style={{ opacity: nopeOpacity }}
            className="absolute top-6 left-6 z-30 border-2 border-rose-400 text-rose-300 font-black px-4 py-1.5 rounded-xl bg-rose-950/70 shadow-lg tracking-wider"
          >
            NOPE
          </motion.div>
        </>
      )}

      <div className={`relative z-20 text-white ${isMobile ? 'p-4 space-y-2.5' : 'p-6 space-y-3'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <div className="flex flex-wrap items-center gap-2">
            {typeof job.matchScore === 'number' && (
              <span className="bg-gradient-to-r from-cyan-500 to-blue-600 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider text-white shadow-md">
                Match {job.matchScore}%
              </span>
            )}
            <span className="bg-slate-800/80 border border-slate-700/80 backdrop-blur px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider text-slate-300">
              Hiring
            </span>
            {job.salary && (
              <span className="bg-emerald-600/90 backdrop-blur px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider text-white shadow-sm">
                {job.salary}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDetail(job);
            }}
            className="w-8 h-8 rounded-full bg-slate-800/80 hover:bg-slate-700/90 border border-slate-700 text-cyan-300 flex items-center justify-center transition-all shadow-md"
            title="View Details"
          >
            <Info size={16} />
          </button>
        </div>

        <h2
          onClick={() => onOpenDetail(job)}
          className={`${isMobile ? 'text-2xl' : 'text-3xl'} font-black leading-tight text-white drop-shadow-md line-clamp-2 cursor-pointer hover:text-cyan-300 transition-colors`}
        >
          {job.title}
        </h2>

        <div className="flex items-center text-sm font-semibold text-slate-300 gap-2 flex-wrap">
          <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 flex items-center justify-center text-xs font-bold flex-shrink-0">
            {companyInitials}
          </span>
          <span className="truncate">{job.company}</span>
          <span className="text-slate-500">•</span>
          <MapPin size={15} className="text-cyan-400 flex-shrink-0" />
          <span className="truncate text-slate-300">{job.location}</span>
        </div>

        <InsightBadges job={job} />

        {job.bio && (
          <p
            onClick={() => onOpenDetail(job)}
            className="text-xs md:text-sm text-slate-300/90 leading-relaxed italic border-t border-slate-800/80 pt-3 line-clamp-3 cursor-pointer hover:text-white transition-colors"
          >
            "{job.bio}"
          </p>
        )}

        {job.skills && job.skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {job.skills.map((skill) => (
              <span key={skill} className="px-2.5 py-1 bg-slate-800/80 border border-slate-700/70 rounded-lg text-xs font-medium text-slate-200 shadow-sm">
                {skill}
              </span>
            ))}
          </div>
        )}

        {job.matchReasons && job.matchReasons.length > 0 && (
          <div className="pt-1">
            <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold mb-1">Why this job</p>
            <div className="flex flex-wrap gap-1.5">
              {job.matchReasons.map((reason) => (
                <span key={reason} className="px-2 py-0.5 bg-cyan-950/70 border border-cyan-500/30 rounded-md text-[11px] font-semibold text-cyan-200">
                  {reason}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
};

// ─── Where / visa / pay display ───────────────────────────────────────────
const reachStyle = (ins?: JobInsights) => {
  if (!ins) return 'bg-slate-800/80 border-slate-600/60 text-slate-200';
  if (ins.workplace === 'remote' && ins.remoteScope === 'global') return 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200';
  if (ins.workplace === 'remote' && ins.remoteScope === 'unclear') return 'bg-slate-800/80 border-slate-500/60 text-slate-200';
  if (ins.workplace === 'remote') return 'bg-amber-950/80 border-amber-500/60 text-amber-200';
  return 'bg-sky-950/80 border-sky-500/50 text-sky-200';
};

const usdNote = (salary: NonNullable<JobInsights['salary']>) =>
  salary.approxUsd && salary.usdMin ? ` (≈ $${Math.round(salary.usdMin / 1000)}K–$${Math.round((salary.usdMax ?? salary.usdMin) / 1000)}K)` : '';

/** Compact badges on the swipe card: reach, salary, visa, nomad, top perks. */
const InsightBadges = ({ job }: { job: Job }) => {
  const ins = job.insights;
  if (!ins) {
    return job.geoLock ? (
      <div className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 bg-amber-950/90 border border-amber-500/60 rounded-xl text-xs font-bold text-amber-300">
        <MapPin size={14} className="text-amber-400 flex-shrink-0" /> {job.geoLock}
      </div>
    ) : null;
  }
  const chip = 'px-2 py-0.5 rounded-lg border text-[11px] font-bold';
  return (
    <div className="flex flex-wrap gap-1.5 pt-1" data-testid="insight-badges">
      <span className={`${chip} ${reachStyle(ins)}`}>{ins.workplace === 'remote' && ins.remoteScope === 'global' ? '🌍 ' : '📍 '}{ins.label}</span>
      {ins.salary && <span className={`${chip} bg-emerald-950/70 border-emerald-500/40 text-emerald-200`}>💰 {ins.salary.text}</span>}
      {ins.visa === 'yes' && <span className={`${chip} bg-violet-950/80 border-violet-500/50 text-violet-200`}>✈️ Sponsors visa</span>}
      {ins.visa === 'no' && <span className={`${chip} bg-rose-950/70 border-rose-500/40 text-rose-200`}>No visa sponsorship</span>}
      {ins.nomadFriendly && <span className={`${chip} bg-teal-950/80 border-teal-500/50 text-teal-200`}>🧳 Nomad-friendly</span>}
      {ins.perks.slice(0, 3).map((p) => (
        <span key={p.key} className={`${chip} bg-slate-800/80 border-slate-600/60 text-slate-200`}>{p.label}</span>
      ))}
    </div>
  );
};

/** Full "where, visa & pay" panel for job details and the saved-jobs dashboard. */
const JobFactsPanel = ({ job }: { job: Job }) => {
  const ins = job.insights;
  if (!ins) return null;
  const visaText = ins.visa === 'yes' ? 'Yes, the posting says they sponsor visas'
    : ins.visa === 'no' ? 'No, the posting says no visa sponsorship'
      : 'Not mentioned in the posting';
  const reachText = ins.workplace !== 'remote' ? ins.label
    : ins.remoteScope === 'global' ? 'Remote from any country'
      : ins.remoteScope === 'unclear' ? 'Remote, but the posting does not say which countries are accepted. Check before applying.'
        : `Remote, but only from: ${[...ins.remoteRegions.map((r) => r.toUpperCase()), ...ins.remoteCountries].join(', ')}`;
  const row = 'flex gap-2 text-xs cm-text';
  return (
    <div className="mb-4 p-3.5 rounded-2xl border cm-border cm-card space-y-2" data-testid="job-facts">
      <h3 className="text-xs uppercase tracking-wider font-bold text-cyan-400">Where, visa & pay</h3>
      <div className={row}><span className="w-24 cm-muted flex-shrink-0">Where</span><span>{reachText}</span></div>
      <div className={row}><span className="w-24 cm-muted flex-shrink-0">Visa</span><span>{visaText}{ins.relocation ? ' · Relocation support mentioned' : ''}</span></div>
      <div className={row}><span className="w-24 cm-muted flex-shrink-0">Salary</span><span>{ins.salary ? `${ins.salary.text}${usdNote(ins.salary)}` : 'Not listed'}</span></div>
      {ins.contract && <div className={row}><span className="w-24 cm-muted flex-shrink-0">Contract</span><span>Contractor / freelance role</span></div>}
      {ins.nomadFriendly && <div className={row}><span className="w-24 cm-muted flex-shrink-0">Nomad</span><span>Can be done from any country, a fit for digital nomad visas. Check the visa's income rules.</span></div>}
      <div className={row}><span className="w-24 cm-muted flex-shrink-0">Package</span><span>{ins.perks.length ? ins.perks.map((p) => p.label).join(' · ') : 'Not detailed'}</span></div>
    </div>
  );
};

const getRichJobDetails = (job: Job) => {
  const description = job.description || job.bio || 'No detailed description provided by employer.';
  const responsibilities = Array.isArray(job.responsibilities) ? job.responsibilities : [];
  const qualifications = Array.isArray(job.qualifications) ? job.qualifications : [];
  const benefits = Array.isArray(job.benefits) ? job.benefits : [];

  return { description, responsibilities, qualifications, benefits };
};

const JobDetailModal = ({ job, onClose, onApply }: { job: Job; onClose: () => void; onApply: (job: Job) => void }) => {
  const companyInitials = getCompanyInitials(job.company);
  const details = getRichJobDetails(job);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fadeIn">
      <div className="w-full max-w-xl cm-card rounded-3xl border cm-border shadow-2xl p-6 relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors shadow-md z-10"
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-3.5 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white font-black text-lg flex items-center justify-center shadow-lg flex-shrink-0">
            {companyInitials}
          </div>
          <div>
            <h2 className="text-xl font-black leading-tight">{job.title}</h2>
            <p className="text-sm cm-muted font-medium">{job.company} • {job.location}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          {typeof job.matchScore === 'number' && (
            <span className="bg-gradient-to-r from-cyan-500 to-blue-600 px-3 py-1 rounded-full text-xs font-black uppercase text-white shadow-sm">
              Match {job.matchScore}%
            </span>
          )}
          <span className="bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 px-3 py-1 rounded-full text-xs font-bold uppercase">
            {job.salary || 'Compensation listed on site'}
          </span>
          {job.type && (
            <span className="bg-slate-800 text-slate-300 px-3 py-1 rounded-full text-xs font-semibold">
              {job.type}
            </span>
          )}
        </div>

        {job.insights ? <JobFactsPanel job={job} /> : job.geoLock && (
          <div className="mb-4 p-3.5 bg-amber-950/90 border border-amber-500/60 rounded-2xl flex items-start gap-2.5 text-amber-200 text-xs font-semibold shadow-lg">
            <MapPin size={16} className="text-amber-400 flex-shrink-0 mt-0.5" />
            <p className="font-bold text-amber-300">📍 {job.geoLock}</p>
          </div>
        )}

        <div className="border-t cm-border pt-4 space-y-5">
          <div>
            <h3 className="text-xs uppercase tracking-wider font-bold text-cyan-400 mb-2">Role Overview</h3>
            <div className="text-sm leading-relaxed whitespace-pre-line cm-text">
              {details.description}
            </div>
          </div>

          {details.responsibilities.length > 0 && (
            <div>
              <h3 className="text-xs uppercase tracking-wider font-bold text-cyan-400 mb-2">Key Responsibilities</h3>
              <ul className="space-y-1.5">
                {details.responsibilities.map((resp, i) => (
                  <li key={i} className="text-xs cm-text flex items-start gap-2">
                    <span className="text-emerald-400 font-bold flex-shrink-0">✓</span>
                    <span>{resp}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(details.qualifications.length > 0 || (job.skills && job.skills.length > 0)) && (
            <div>
              <h3 className="text-xs uppercase tracking-wider font-bold text-cyan-400 mb-2">Qualifications & Skills</h3>
              {details.qualifications.length > 0 && (
                <ul className="space-y-1.5 mb-3">
                  {details.qualifications.map((qual, i) => (
                    <li key={i} className="text-xs cm-text flex items-start gap-2">
                      <span className="text-cyan-400 flex-shrink-0">•</span>
                      <span>{qual}</span>
                    </li>
                  ))}
                </ul>
              )}
              {job.skills && job.skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {job.skills.map((skill) => (
                    <span key={skill} className="px-2.5 py-1 bg-slate-800/80 border border-slate-700/80 rounded-lg text-xs font-medium text-slate-200">
                      {skill}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {details.benefits.length > 0 && (
            <div>
              <h3 className="text-xs uppercase tracking-wider font-bold text-cyan-400 mb-2">Perks & Benefits</h3>
              <ul className="space-y-1.5">
                {details.benefits.map((ben, i) => (
                  <li key={i} className="text-xs cm-text flex items-start gap-2">
                    <span className="text-amber-400 flex-shrink-0">✦</span>
                    <span>{ben}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {job.matchReasons && job.matchReasons.length > 0 && (
            <div>
              <h3 className="text-xs uppercase tracking-wider font-bold text-cyan-400 mb-2">Match Insights</h3>
              <div className="flex flex-wrap gap-1.5">
                {job.matchReasons.map((reason) => (
                  <span key={reason} className="px-2.5 py-1 bg-cyan-950/80 border border-cyan-500/40 rounded-lg text-xs font-semibold text-cyan-200">
                    {reason}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex gap-3">
          <button
            onClick={() => onApply(job)}
            className="flex-1 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg hover:opacity-95 transition-opacity"
          >
            Apply Now <ExternalLink size={16} />
          </button>
          <button
            onClick={onClose}
            className="px-5 py-3 rounded-xl border cm-border cm-card font-semibold text-sm hover:opacity-80 transition-opacity"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

type AuthViewProps = {
  onAuthenticated: (session: LocalSession) => void;
  onBackToLanding: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
};

const AuthView = ({ onAuthenticated, onBackToLanding, isDark, onToggleTheme }: AuthViewProps) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password.trim()) {
      setMessage('Email and password are required.');
      return;
    }

    const accounts = readAccounts();

    if (mode === 'signup') {
      if (!name.trim()) {
        setMessage('Name is required for signup.');
        return;
      }

      const existing = accounts.find((account) => account.email === normalizedEmail);
      if (existing) {
        setMessage('An account with that email already exists.');
        return;
      }

      const account: LocalAccount = {
        id: `user_${Date.now()}`,
        name: name.trim(),
        email: normalizedEmail,
        password: password.trim(),
      };

      const updatedAccounts = [...accounts, account];
      writeAccounts(updatedAccounts);

      const session: LocalSession = {
        userId: account.id,
        name: account.name,
        email: account.email,
      };

      writeSession(session);
      onAuthenticated(session);
      return;
    }

    const account = accounts.find((entry) => entry.email === normalizedEmail && entry.password === password.trim());
    if (!account) {
      setMessage('Invalid email or password.');
      return;
    }

    const session: LocalSession = {
      userId: account.id,
      name: account.name,
      email: account.email,
    };

    writeSession(session);
    onAuthenticated(session);
  };

  return (
    <div className="min-h-screen cm-bg flex items-center justify-center p-4">
      <div className="w-full max-w-md cm-card rounded-2xl shadow-xl border cm-border p-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-black">CareerMatch</h1>
          <button onClick={onToggleTheme} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border cm-border cm-card">
            {isDark ? <Sun size={14} /> : <Moon size={14} />} {isDark ? 'Light' : 'Dark'}
          </button>
        </div>
        <p className="text-sm cm-muted mt-1">Local Phase 8 auth prototype</p>
        <button onClick={onBackToLanding} className="mt-2 text-xs font-semibold text-slate-500 hover:text-slate-700 underline">
          Back to landing page
        </button>

        <div className="mt-5 flex gap-2 rounded-xl p-1" style={{ backgroundColor: 'color-mix(in srgb, var(--cm-muted) 18%, transparent)' }}>
          <button
            onClick={() => setMode('login')}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold ${mode === 'login' ? 'cm-card shadow' : 'cm-muted'}`}
          >
            Login
          </button>
          <button
            onClick={() => setMode('signup')}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold ${mode === 'signup' ? 'cm-card shadow' : 'cm-muted'}`}
          >
            Sign up
          </button>
        </div>

        <form className="mt-4 space-y-3" onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Full name"
              className="w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400 cm-input"
            />
          )}
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email"
            type="email"
            className="w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400 cm-input"
          />
          <input
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            type="password"
            className="w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400 cm-input"
          />

          {message && <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{message}</p>}

          <button type="submit" className="w-full rounded-xl cm-primary-bg py-2.5 font-semibold hover:opacity-90 transition-colors">
            {mode === 'signup' ? 'Create account' : 'Continue'}
          </button>
        </form>
      </div>
    </div>
  );
};

type ProfileOnboardingProps = {
  session: LocalSession;
  initialProfile?: UserProfile | null;
  onCompleted: (profile: UserProfile) => void;
  onCancelEdit?: () => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
};

const ProfileOnboarding = ({ session, initialProfile, onCompleted, onCancelEdit, isDark, onToggleTheme }: ProfileOnboardingProps) => {
  const [fullName, setFullName] = useState(initialProfile?.fullName ?? session.name);
  const [headline, setHeadline] = useState(initialProfile?.headline ?? '');
  const [preferredRolesInput, setPreferredRolesInput] = useState(initialProfile?.preferredRoles.join(', ') ?? '');
  const [skillsInput, setSkillsInput] = useState(initialProfile?.skills.join(', ') ?? '');
  const [locationsInput, setLocationsInput] = useState(initialProfile?.preferredLocations.join(', ') ?? '');
  const [homeCountry, setHomeCountry] = useState(initialProfile?.homeCountry ?? '');
  const [countries, setCountries] = useState<string[]>([]);
  useEffect(() => { fetchCountries().then(setCountries); }, []);
  const [salaryMin, setSalaryMin] = useState(String(initialProfile?.salaryMin ?? 90000));
  const [salaryMax, setSalaryMax] = useState(String(initialProfile?.salaryMax ?? 170000));
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(initialProfile?.experienceLevel ?? 'mid');
  const [remotePreference, setRemotePreference] = useState<RemotePreference>(initialProfile?.remotePreference ?? 'flexible');
  const [cvFileName, setCvFileName] = useState(initialProfile?.cvFileName ?? '');
  const [cvUploadedAt, setCvUploadedAt] = useState(initialProfile?.cvUploadedAt ?? '');
  const [isParsingCv, setIsParsingCv] = useState(false);
  const [cvNotice, setCvNotice] = useState('');
  const [message, setMessage] = useState('');

  const handleCvSelection = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const supported = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];

    if (!supported.includes(file.type) && !file.name.endsWith('.pdf') && !file.name.endsWith('.docx') && !file.name.endsWith('.doc')) {
      setMessage('Please upload a PDF or Word document for CV.');
      return;
    }

    setMessage('');
    setCvFileName(file.name);
    setCvUploadedAt(new Date().toISOString());
    setIsParsingCv(true);
    setCvNotice('Analyzing resume text...');

    try {
      const parsed = await parseCvFile(file);
      if (parsed.success) {
        if (parsed.extractedSkills.length > 0) {
          const existing = parseCommaList(skillsInput);
          const combined = Array.from(new Set([...existing, ...parsed.extractedSkills]));
          setSkillsInput(combined.join(', '));
        }

        if (parsed.extractedRoles.length > 0) {
          const existing = parseCommaList(preferredRolesInput);
          const combined = Array.from(new Set([...existing, ...parsed.extractedRoles]));
          setPreferredRolesInput(combined.join(', '));
        }

        if (parsed.suggestedHeadline && (!headline || headline === session.name)) {
          setHeadline(parsed.suggestedHeadline);
        }

        setCvNotice(`✨ Resume Analyzed! Auto-filled ${parsed.extractedSkills.length} skills & ${parsed.extractedRoles.length} roles.`);
      }
    } catch (err) {
      console.error('Failed to parse CV:', err);
      // Show the real reason so you know to fill skills in by hand or try another file
      setCvNotice(`⚠️ Resume attached, but it couldn't be analyzed: ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setIsParsingCv(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage('');

    const roles = parseCommaList(preferredRolesInput);
    const skills = parseCommaList(skillsInput);
    const locations = parseCommaList(locationsInput);
    const parsedMin = Number.parseInt(salaryMin, 10);
    const parsedMax = Number.parseInt(salaryMax, 10);

    const salaryMinNum = Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : 80000;
    const salaryMaxNum = Number.isFinite(parsedMax) && parsedMax >= salaryMinNum ? parsedMax : 160000;

    const profile: UserProfile = {
      fullName: fullName.trim() || session.name || 'Candidate',
      headline: headline.trim() || (roles[0] ?? 'Software Professional'),
      preferredRoles: roles.length > 0 ? roles : ['Developer', 'Software Engineer'],
      skills: skills.length > 0 ? skills : ['Software', 'TypeScript', 'React'],
      preferredLocations: locations.length > 0 ? locations : ['Remote'],
      homeCountry: homeCountry.trim() || undefined,
      salaryMin: salaryMinNum,
      salaryMax: salaryMaxNum,
      experienceLevel,
      remotePreference,
      cvUrl: cvFileName ? `local://cv/${session.userId}/${encodeURIComponent(cvFileName)}` : undefined,
      cvFileName: cvFileName || undefined,
      cvUploadedAt: cvFileName ? (cvUploadedAt || new Date().toISOString()) : undefined,
    };

    saveProfile(session.userId, profile);
    onCompleted(profile);
  };

  return (
    <div className="min-h-screen cm-bg flex items-center justify-center p-4">
      <div className="w-full max-w-2xl cm-card rounded-2xl shadow-xl border cm-border p-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-black">Complete Your Profile</h1>
          {onToggleTheme && (
            <button onClick={onToggleTheme} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border cm-border cm-card">
              {isDark ? <Sun size={14} /> : <Moon size={14} />} {isDark ? 'Light' : 'Dark'}
            </button>
          )}
        </div>
        <p className="text-sm cm-muted mt-1">Setup your job matching preferences and CV metadata</p>

        <form className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4" onSubmit={handleSubmit}>
          <div>
            <label className="block text-sm font-semibold cm-muted mb-1">Full Name</label>
            <input
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="e.g. Jane Doe"
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold cm-muted mb-1">Headline</label>
            <input
              value={headline}
              onChange={(event) => setHeadline(event.target.value)}
              placeholder="e.g. Senior Frontend Engineer"
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-semibold cm-muted mb-1">Preferred Roles</label>
            <input
              value={preferredRolesInput}
              onChange={(event) => setPreferredRolesInput(event.target.value)}
              placeholder="e.g. Frontend Engineer, Full Stack Developer, React Developer"
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            />
            <p className="text-xs cm-muted mt-1">Separate multiple roles with commas</p>
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-semibold cm-muted mb-1">Skills</label>
            <input
              value={skillsInput}
              onChange={(event) => setSkillsInput(event.target.value)}
              placeholder="e.g. React, TypeScript, Node.js, Figma"
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            />
            <p className="text-xs cm-muted mt-1">Separate multiple skills with commas</p>
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-semibold cm-muted mb-1">Country you live in</label>
            <input
              value={homeCountry}
              onChange={(event) => setHomeCountry(event.target.value)}
              placeholder="e.g. Cyprus"
              list="cm-country-list"
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            />
            <datalist id="cm-country-list">
              {countries.map((c) => <option key={c} value={c} />)}
            </datalist>
            <p className="text-xs cm-muted mt-1">Used to show only remote jobs you can do from where you live.</p>
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-semibold cm-muted mb-1">Preferred Locations</label>
            <input
              value={locationsInput}
              onChange={(event) => setLocationsInput(event.target.value)}
              placeholder="e.g. San Francisco, New York, Remote"
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            />
            <p className="text-xs cm-muted mt-1">Separate multiple locations with commas</p>
          </div>

          <div>
            <label className="block text-sm font-semibold cm-muted mb-1">Minimum Salary (USD / year)</label>
            <input
              value={salaryMin}
              onChange={(event) => setSalaryMin(event.target.value)}
              placeholder="e.g. 90000"
              type="number"
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold cm-muted mb-1">Maximum Salary ($)</label>
            <input
              value={salaryMax}
              onChange={(event) => setSalaryMax(event.target.value)}
              placeholder="e.g. 170000"
              type="number"
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold cm-muted mb-1">Experience Level</label>
            <select
              value={experienceLevel}
              onChange={(event) => setExperienceLevel(event.target.value as ExperienceLevel)}
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            >
              <option value="entry" className="cm-card">Entry Level</option>
              <option value="mid" className="cm-card">Mid Level</option>
              <option value="senior" className="cm-card">Senior Level</option>
              <option value="lead" className="cm-card">Lead / Principal</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold cm-muted mb-1">Remote Preference</label>
            <select
              value={remotePreference}
              onChange={(event) => setRemotePreference(event.target.value as RemotePreference)}
              className="cm-input w-full rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
            >
              <option value="remote" className="cm-card">Remote Only</option>
              <option value="hybrid" className="cm-card">Hybrid</option>
              <option value="onsite" className="cm-card">On-site</option>
              <option value="flexible" className="cm-card">Flexible / No Preference</option>
            </select>
          </div>

          <div className="md:col-span-2 border cm-border rounded-xl p-3.5 cm-card">
            <label className="block text-sm font-semibold cm-muted mb-1">Upload CV (PDF or DOC)</label>
            <p className="text-xs cm-muted mb-2.5">Upload your resume to automatically extract your skills, preferred roles, and headline.</p>
            <input type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleCvSelection} className="cm-muted text-xs cursor-pointer" />
            {isParsingCv && <p className="mt-2 text-xs text-cyan-400 font-medium animate-pulse">⏳ Analyzing resume text & extracting skills...</p>}
            {cvNotice && !isParsingCv && <p className="mt-2 text-xs text-emerald-400 font-semibold">{cvNotice}</p>}
            {cvFileName && (
              <p className="mt-1 text-[11px] cm-muted">
                CV: {cvFileName} {cvUploadedAt ? `(uploaded ${new Date(cvUploadedAt).toLocaleString()})` : ''}
              </p>
            )}
          </div>

          {message && <p className="md:col-span-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{message}</p>}

          <div className="md:col-span-2 flex gap-2">
            <button type="submit" className="flex-1 rounded-xl cm-primary-bg py-2.5 font-semibold hover:opacity-90 transition-colors">
              Save Profile
            </button>
            {onCancelEdit && (
              <button type="button" onClick={onCancelEdit} className="rounded-xl border cm-border cm-card px-4 py-2.5 font-semibold hover:opacity-80">
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

type SwipeAppProps = {
  session: LocalSession;
  profile: UserProfile;
  onEditProfile: () => void;
  onLogout: () => void;
  isMobile: boolean;
  viewportHeight: number;
  isDark: boolean;
  onToggleTheme: () => void;
};

const SwipeApp = ({ session, profile, onEditProfile, onLogout, isMobile, viewportHeight, isDark, onToggleTheme }: SwipeAppProps) => {
  const [cards, setCards] = useState<Job[]>([]);
  const [savedJobs, setSavedJobs] = useState<SavedJobEntry[]>(() => getUserSavedJobs(session.userId));
  const [swipeHistory, setSwipeHistory] = useState<SwipeRecord[]>(() => getUserSwipeHistory(session.userId));
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [category, setCategory] = useState<JobCategory>(inferCategoryFromProfile(profile));
  const [customKeyword, setCustomKeyword] = useState<string>('');
  const [locationFilter, setLocationFilter] = useState<string>(
    () => profile.preferredLocations?.[0] || (profile.remotePreference === 'remote' ? 'Remote' : '')
  );
  const [minMatchThreshold, setMinMatchThreshold] = useState<number>(0);
  // Where / visa / pay filters, remembered per user in this browser
  const workFiltersKey = `careermatch_work_filters_${session.userId}`;
  const [workFilters, setWorkFilters] = useState<WorkFilters>(() => {
    try {
      const stored = localStorage.getItem(workFiltersKey);
      return stored ? { ...DEFAULT_WORK_FILTERS, ...JSON.parse(stored) } : DEFAULT_WORK_FILTERS;
    } catch {
      return DEFAULT_WORK_FILTERS;
    }
  });
  const updateWorkFilters = (patch: Partial<WorkFilters>) => {
    setWorkFilters((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem(workFiltersKey, JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  };
  const toggleWorkMode = (mode: WorkFilters['workModes'][number]) => {
    const has = workFilters.workModes.includes(mode);
    const next = has ? workFilters.workModes.filter((m) => m !== mode) : [...workFilters.workModes, mode];
    if (next.length > 0) updateWorkFilters({ workModes: next });
  };
  const [lastSwipedCard, setLastSwipedCard] = useState<{ job: Job; direction: SwipeDirection } | null>(null);
  const [selectedDetailJob, setSelectedDetailJob] = useState<Job | null>(null);
  const [activeView, setActiveView] = useState<'swipe' | 'dashboard'>('swipe');
  const [statusFilter, setStatusFilter] = useState<'all' | SavedJobStatus>('all');
  const [selectedSavedJobId, setSelectedSavedJobId] = useState<string | null>(null);
  const [mobilePreview, setMobilePreview] = useState(false);

  const isPreviewingMobile = !isMobile && mobilePreview;
  const effectiveMobile = isMobile || isPreviewingMobile;

  const filteredCards = useMemo(() => {
    if (minMatchThreshold === 0) {
      return cards;
    }
    return cards.filter((job) => (job.matchScore ?? 0) >= minMatchThreshold);
  }, [cards, minMatchThreshold]);

  const topTwoCards = useMemo(() => filteredCards.slice(0, 2), [filteredCards]);
  const cardHeight = useMemo(() => {
    const reservedHeight = effectiveMobile ? 360 : 310;
    const minHeight = effectiveMobile ? 420 : 520;
    const maxHeight = effectiveMobile ? 560 : 640;
    return Math.max(minHeight, Math.min(maxHeight, viewportHeight - reservedHeight));
  }, [effectiveMobile, viewportHeight]);

  const skippedCount = useMemo(
    () => swipeHistory.filter((record) => record.direction === 'left').length,
    [swipeHistory],
  );

  const filteredSavedJobs = useMemo(() => {
    if (statusFilter === 'all') {
      return savedJobs;
    }

    return savedJobs.filter((entry) => entry.status === statusFilter);
  }, [savedJobs, statusFilter]);

  const selectedSavedJob = useMemo(() => {
    if (!selectedSavedJobId) {
      return filteredSavedJobs[0] ?? null;
    }

    return filteredSavedJobs.find((entry) => toJobId(entry.job) === selectedSavedJobId) ?? filteredSavedJobs[0] ?? null;
  }, [filteredSavedJobs, selectedSavedJobId]);

  const statusCounts = useMemo(() => {
    return {
      saved: savedJobs.filter((entry) => entry.status === 'saved').length,
      reviewed: savedJobs.filter((entry) => entry.status === 'reviewed').length,
      applied: savedJobs.filter((entry) => entry.status === 'applied').length,
      archived: savedJobs.filter((entry) => entry.status === 'archived').length,
    };
  }, [savedJobs]);

  useEffect(() => {
    setCategory(inferCategoryFromProfile(profile));
    if (profile.preferredLocations?.[0]) {
      setLocationFilter(profile.preferredLocations[0]);
    }
  }, [profile]);

  useEffect(() => {
    setSavedJobs(getUserSavedJobs(session.userId));
    setSwipeHistory(getUserSwipeHistory(session.userId));
  }, [session.userId]);

  const loadJobs = async () => {
    setIsLoading(true);
    setErrorMessage('');

    try {
      const targetLocation = locationFilter.trim() || profile.preferredLocations?.[0] || (profile.remotePreference === 'remote' ? 'Remote' : '');
      const customSearchTerm = category === 'custom' ? (customKeyword.trim() || undefined) : undefined;
      const jobs = await fetchJobs(session.userId, category, 1, 30, customSearchTerm, targetLocation, profile.experienceLevel, {
        skills: profile.skills,
        roles: profile.preferredRoles,
        // Category still matches the one inferred from the profile -> search by profile roles/skills
        searchByProfile: category === inferCategoryFromProfile(profile),
      }, {
        filters: workFilters,
        country: profile.homeCountry,
        // The location box is for hybrid / on-site jobs; "Remote" there means no on-site place
        onsiteLocation: /^(remote|anywhere|worldwide)$/i.test(locationFilter.trim()) ? undefined : locationFilter.trim() || undefined,
        minSalaryUsd: profile.salaryMin,
      });
      const ranked = rankJobsForProfile(jobs, profile, getUserSwipeHistory(session.userId));
      setCards(ranked);
    } catch (error) {
      console.error('Failed to load jobs from backend.', error);
      setErrorMessage('Unable to connect to live job server. Please check your connection.');
      setCards([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadJobs();
  }, [session.userId, category, locationFilter, customKeyword, profile.experienceLevel, profile.skills, profile.preferredRoles, profile.homeCountry, profile.salaryMin, workFilters]);

  const handleSwipe = async (direction: SwipeDirection, job: Job) => {
    setLastSwipedCard({ job, direction });

    const record: SwipeRecord = {
      jobId: toJobId(job),
      direction,
      at: new Date().toISOString(),
      company: job.company,
      skills: job.skills,
    };

    const updatedHistory = appendUserSwipeHistory(session.userId, record);
    setSwipeHistory(updatedHistory);

    if (direction === 'right') {
      const updatedSaved = upsertUserSavedJob(session.userId, job);
      setSavedJobs(updatedSaved);
    }

    setCards((prev) => {
      const remaining = prev.filter((entry) => toJobId(entry) !== toJobId(job));
      return rankJobsForProfile(remaining, profile, updatedHistory);
    });

    try {
      await recordSwipe(session.userId, String(job.id), direction, job.source, job);
    } catch (error) {
      console.error('Failed to record swipe on backend.', error);
    }
  };

  const handleRewind = () => {
    if (!lastSwipedCard) {
      return;
    }

    const { job } = lastSwipedCard;
    const targetId = toJobId(job);

    // Put card back at the top of cards deck
    setCards((prev) => [job, ...prev]);

    // Remove from swipe history
    const history = getUserSwipeHistory(session.userId);
    const updatedHistory = history.filter((rec) => rec.jobId !== targetId);
    localStorage.setItem(`careermatch_swipes_${session.userId}`, JSON.stringify(updatedHistory));
    setSwipeHistory(updatedHistory);

    // Remove from saved jobs if swiped right
    const saved = getUserSavedJobs(session.userId);
    const updatedSaved = saved.filter((entry) => toJobId(entry.job) !== targetId);
    localStorage.setItem(`careermatch_saved_${session.userId}`, JSON.stringify(updatedSaved));
    setSavedJobs(updatedSaved);

    setLastSwipedCard(null);
  };

  const handleSavedStatusChange = (jobId: string, status: SavedJobStatus) => {
    const updated = updateSavedJobStatus(session.userId, jobId, status);
    setSavedJobs(updated);
  };

  const handleApply = (entry: SavedJobEntry) => {
    const applyUrl = buildApplyUrl(entry.job);
    window.open(applyUrl, '_blank', 'noopener,noreferrer');
    handleSavedStatusChange(toJobId(entry.job), 'applied');
  };

  const dashboardPanel = (
    <div className={`cm-card border cm-border rounded-2xl shadow-lg ${effectiveMobile ? 'p-3' : 'p-5'} min-h-[600px]`}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 border-b cm-border pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setStatusFilter('all')} className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${statusFilter === 'all' ? 'cm-primary-bg shadow-sm' : 'cm-card border cm-border cm-muted hover:opacity-80'}`}>
            All Saved ({savedJobs.length})
          </button>
          <button onClick={() => setStatusFilter('saved')} className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${statusFilter === 'saved' ? 'bg-cyan-500 text-white shadow-sm' : 'cm-card border cm-border cm-muted hover:opacity-80'}`}>
            Saved ({statusCounts.saved})
          </button>
          <button onClick={() => setStatusFilter('reviewed')} className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${statusFilter === 'reviewed' ? 'bg-purple-500 text-white shadow-sm' : 'cm-card border cm-border cm-muted hover:opacity-80'}`}>
            Reviewed ({statusCounts.reviewed})
          </button>
          <button onClick={() => setStatusFilter('applied')} className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${statusFilter === 'applied' ? 'bg-emerald-500 text-white shadow-sm' : 'cm-card border cm-border cm-muted hover:opacity-80'}`}>
            Applied ({statusCounts.applied})
          </button>
          <button onClick={() => setStatusFilter('archived')} className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${statusFilter === 'archived' ? 'bg-slate-700 text-white shadow-sm' : 'cm-card border cm-border cm-muted hover:opacity-80'}`}>
            Archived ({statusCounts.archived})
          </button>
        </div>

        <p className="text-xs cm-muted font-medium">Showing {filteredSavedJobs.length} {statusFilter} positions</p>
      </div>

      {filteredSavedJobs.length === 0 && (
        <div className="text-center py-16 cm-muted space-y-2">
          <Bookmark size={44} className="mx-auto opacity-40" />
          <p className="text-base font-bold">No jobs in this status yet.</p>
          <p className="text-xs max-w-sm mx-auto">Swipe right on job cards in the feed to save them to your personal dashboard.</p>
        </div>
      )}

      {filteredSavedJobs.length > 0 && (
        <div className={`grid grid-cols-1 ${effectiveMobile ? 'gap-3' : 'lg:grid-cols-12 gap-5'}`}>
          {/* Left Column: Saved Jobs List */}
          <div className="lg:col-span-5 overflow-y-auto space-y-2.5 pr-1.5" style={{ maxHeight: effectiveMobile ? 320 : 640 }}>
            {filteredSavedJobs.map((entry) => {
              const isSelected = selectedSavedJob && toJobId(selectedSavedJob.job) === toJobId(entry.job);
              const companyInitials = getCompanyInitials(entry.job.company);

              return (
                <button
                  key={toJobId(entry.job)}
                  onClick={() => setSelectedSavedJobId(toJobId(entry.job))}
                  className={`w-full text-left rounded-xl border p-3.5 transition-all flex items-start gap-3 ${isSelected ? 'border-cyan-500 cm-card shadow-md border-l-4 border-l-cyan-500' : 'cm-border cm-card hover:border-slate-400 opacity-90 hover:opacity-100'}`}
                >
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white font-bold text-sm flex items-center justify-center flex-shrink-0 shadow-sm">
                    {companyInitials}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-sm font-bold truncate">{entry.job.title}</p>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider flex-shrink-0" style={{ backgroundColor: entry.status === 'applied' ? 'rgba(16,185,129,0.15)' : 'rgba(6,182,212,0.15)', color: entry.status === 'applied' ? '#10B981' : '#06B6D4' }}>
                        {entry.status}
                      </span>
                    </div>
                    <p className="text-xs cm-muted truncate mt-0.5">{entry.job.company} • {entry.job.location}</p>
                    <p className="text-[11px] text-emerald-400 font-semibold mt-1">{entry.job.salary || 'Compensation listed on site'}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Column: Detailed Job View Panel */}
          <div className={`lg:col-span-7 border cm-border rounded-xl cm-card ${effectiveMobile ? 'p-3.5' : 'p-5'} overflow-y-auto`} style={{ maxHeight: effectiveMobile ? 480 : 640 }}>
            {selectedSavedJob && (() => {
              const details = getRichJobDetails(selectedSavedJob.job);
              const companyInitials = getCompanyInitials(selectedSavedJob.job.company);

              return (
                <div className="space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white font-black text-lg flex items-center justify-center shadow-md flex-shrink-0">
                          {companyInitials}
                        </div>
                        <div>
                          <h3 className="text-xl font-black leading-tight">{selectedSavedJob.job.title}</h3>
                          <p className="text-xs cm-muted font-medium mt-0.5">{selectedSavedJob.job.company} • {selectedSavedJob.job.location}</p>
                        </div>
                      </div>

                      <span className="px-3 py-1 rounded-full bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 text-xs font-black uppercase tracking-wider">
                        {selectedSavedJob.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2 mt-3">
                      <span className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-3 py-1 rounded-full text-xs font-bold">
                        {selectedSavedJob.job.salary || 'Compensation listed on site'}
                      </span>
                      {selectedSavedJob.job.type && (
                        <span className="bg-slate-800 text-slate-300 px-3 py-1 rounded-full text-xs font-semibold">
                          {selectedSavedJob.job.type}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="border-t cm-border pt-3.5">
                    <h4 className="text-xs uppercase tracking-wider font-bold text-cyan-400 mb-1.5">Role Overview</h4>
                    <p className="text-xs leading-relaxed cm-text whitespace-pre-line">{details.description}</p>
                  </div>

                  <div className="border-t cm-border pt-3.5">
                    <h4 className="text-xs uppercase tracking-wider font-bold text-cyan-400 mb-2">Key Responsibilities</h4>
                    <ul className="space-y-1.5">
                      {details.responsibilities.map((resp, i) => (
                        <li key={i} className="text-xs cm-text flex items-start gap-2">
                          <span className="text-emerald-400 font-bold flex-shrink-0">✓</span>
                          <span>{resp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border-t cm-border pt-3.5">
                    <h4 className="text-xs uppercase tracking-wider font-bold text-cyan-400 mb-2">Qualifications & Skills</h4>
                    <ul className="space-y-1.5 mb-3">
                      {details.qualifications.map((qual, i) => (
                        <li key={i} className="text-xs cm-text flex items-start gap-2">
                          <span className="text-cyan-400 flex-shrink-0">•</span>
                          <span>{qual}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedSavedJob.job.skills.map((skill) => (
                        <span key={skill} className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/80 text-xs font-medium text-slate-200">{skill}</span>
                      ))}
                    </div>
                  </div>

                  <JobFactsPanel job={selectedSavedJob.job} />

                  <div className="border-t cm-border pt-3.5">
                    <h4 className="text-xs uppercase tracking-wider font-bold text-cyan-400 mb-2">Perks & Benefits</h4>
                    <ul className="space-y-1.5">
                      {details.benefits.map((ben, i) => (
                        <li key={i} className="text-xs cm-text flex items-start gap-2">
                          <span className="text-amber-400 flex-shrink-0">✦</span>
                          <span>{ben}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border-t cm-border pt-4 space-y-3">
                    <div className="flex items-center justify-between text-xs cm-muted">
                      <span>Source Listing</span>
                      <a href={buildApplyUrl(selectedSavedJob.job)} target="_blank" rel="noreferrer" className="text-cyan-400 underline font-medium truncate max-w-xs">
                        {buildApplyUrl(selectedSavedJob.job)}
                      </a>
                    </div>

                    <div className={`flex flex-wrap gap-2.5 pt-1 ${effectiveMobile ? 'flex-col' : ''}`}>
                      <button
                        onClick={() => handleApply(selectedSavedJob)}
                        className={`flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-black text-xs flex items-center justify-center gap-2 shadow-md hover:opacity-95 ${effectiveMobile ? 'w-full' : ''}`}
                      >
                        Apply Now <ExternalLink size={14} />
                      </button>
                      <button onClick={() => handleSavedStatusChange(toJobId(selectedSavedJob.job), 'reviewed')} className={`rounded-xl border cm-border cm-card px-3.5 py-2.5 text-xs font-semibold hover:opacity-80 ${effectiveMobile ? 'w-full' : ''}`}>
                        Mark Reviewed
                      </button>
                      {selectedSavedJob.status !== 'archived' ? (
                        <button onClick={() => handleSavedStatusChange(toJobId(selectedSavedJob.job), 'archived')} className={`rounded-xl border border-rose-500/40 bg-rose-950/30 text-rose-300 px-3.5 py-2.5 text-xs font-semibold hover:bg-rose-900/40 ${effectiveMobile ? 'w-full' : ''}`}>
                          Archive
                        </button>
                      ) : (
                        <button onClick={() => handleSavedStatusChange(toJobId(selectedSavedJob.job), 'saved')} className={`rounded-xl border cm-border cm-card px-3.5 py-2.5 text-xs font-semibold hover:opacity-80 ${effectiveMobile ? 'w-full' : ''}`}>
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen cm-bg flex flex-col font-sans text-slate-100">
      {/* Top Application Header Bar - Full Bleed */}
      <header className="w-full border-b cm-border cm-card backdrop-blur-md sticky top-0 z-40 px-4 md:px-8 py-3 shadow-md">
        <div className="w-full max-w-[1920px] mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-white font-black shadow-md text-base">
              CM
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight leading-tight">CareerMatch</h1>
              <p className="text-[11px] cm-muted font-medium">
                Signed in as <span className="text-cyan-400 font-bold">{session.name}</span> • {profile.experienceLevel}
              </p>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 ml-4 pl-4 border-l cm-border text-xs font-semibold">
              <span className="px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-400 border border-purple-500/30">
                Saved: {savedJobs.length}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30">
                Skipped: {skippedCount}
              </span>
            </div>
          </div>

          {/* View Mode Segmented Controls */}
          <div className="flex items-center gap-2 bg-slate-950/40 p-1 rounded-xl border cm-border self-center md:self-auto">
            <button
              onClick={() => setActiveView('swipe')}
              className={`px-5 py-1.5 rounded-lg text-xs font-bold transition-all ${activeView === 'swipe' ? 'cm-primary-bg text-white shadow-sm' : 'cm-muted hover:text-white'}`}
            >
              🔥 Swipe Deck
            </button>
            <button
              onClick={() => setActiveView('dashboard')}
              className={`px-5 py-1.5 rounded-lg text-xs font-bold transition-all ${activeView === 'dashboard' ? 'cm-primary-bg text-white shadow-sm' : 'cm-muted hover:text-white'}`}
            >
              📊 Saved Dashboard ({savedJobs.length})
            </button>
          </div>

          {/* User Settings & Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {!isMobile && (
              <button
                onClick={() => setMobilePreview((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border cm-border cm-card px-3 py-1.5 text-xs font-semibold hover:opacity-80 transition-opacity"
              >
                {isPreviewingMobile ? '🖥️ Desktop Layout' : '📱 Mobile Frame'}
              </button>
            )}
            <button
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 rounded-lg border cm-border cm-card px-3 py-1.5 text-xs font-semibold hover:opacity-80 transition-opacity"
            >
              {isDark ? <Sun size={14} /> : <Moon size={14} />} {isDark ? 'Light' : 'Dark'}
            </button>
            <button
              onClick={onEditProfile}
              className="inline-flex items-center gap-1.5 rounded-lg border cm-border cm-card px-3 py-1.5 text-xs font-semibold cm-muted hover:text-white transition-colors"
            >
              <UserRound size={14} /> Profile
            </button>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border cm-border cm-card px-3 py-1.5 text-xs font-semibold text-rose-400 hover:bg-rose-950/30 transition-colors"
            >
              <LogOut size={14} /> Logout
            </button>
          </div>
        </div>
      </header>

      {/* Main Fluid Body Area */}
      <main className="flex-1 w-full flex flex-col">
        {activeView === 'dashboard' ? (
          <div className="w-full max-w-[1920px] mx-auto p-3 sm:p-6 flex-1 flex flex-col">
            {dashboardPanel}
          </div>
        ) : (
          <div className="w-full max-w-[1920px] mx-auto p-3 sm:p-6 flex-1 flex flex-col items-center justify-center relative">
            {/* Far-Left Column: Algorithm Search Criteria & Profile Filter Sidebar */}
            <div className="w-full lg:w-[300px] xl:w-[340px] flex-shrink-0 cm-card border cm-border rounded-2xl p-5 backdrop-blur-xl shadow-xl space-y-4 lg:absolute lg:left-6 lg:top-6 z-20 mb-6 lg:mb-0">
              <div className="flex items-center justify-between pb-3 border-b cm-border">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400">
                    <Target size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold tracking-tight">Algorithm Criteria</h3>
                    <p className="text-[11px] cm-muted">Pulled from candidate profile</p>
                  </div>
                </div>
                <button
                  onClick={onEditProfile}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 px-2.5 py-1 rounded-lg transition-all"
                  title="Adjust matching criteria in your profile"
                >
                  <Edit3 size={13} /> Edit
                </button>
              </div>

              {/* Roles */}
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider cm-muted flex items-center gap-1 mb-1.5">
                  <Briefcase size={12} className="text-cyan-400" /> Target Roles
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {profile.preferredRoles && profile.preferredRoles.length > 0 ? (
                    profile.preferredRoles.map((role, idx) => (
                      <span key={idx} className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                        {role}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs cm-muted italic">All role titles</span>
                  )}
                </div>
              </div>

              {/* Skills */}
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider cm-muted flex items-center gap-1 mb-1.5">
                  <Wrench size={12} className="text-cyan-400" /> Core Skills
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {profile.skills && profile.skills.length > 0 ? (
                    profile.skills.slice(0, 8).map((skill, idx) => (
                      <span key={idx} className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700">
                        {skill}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs cm-muted italic">No skills listed</span>
                  )}
                  {profile.skills && profile.skills.length > 8 && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] cm-muted bg-slate-800/50">
                      +{profile.skills.length - 8} more
                    </span>
                  )}
                </div>
              </div>

              {/* Location & Remote */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="p-2.5 rounded-xl bg-slate-900/40 border cm-border">
                  <span className="text-[10px] font-bold uppercase tracking-wider cm-muted flex items-center gap-1 mb-1">
                    <MapPin size={11} className="text-cyan-400" /> Location
                  </span>
                  <p className="text-xs font-semibold truncate">
                    {locationFilter.trim() || profile.preferredLocations?.[0] || 'Any Location'}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-900/40 border cm-border">
                  <span className="text-[10px] font-bold uppercase tracking-wider cm-muted flex items-center gap-1 mb-1">
                    <Zap size={11} className="text-cyan-400" /> Preference
                  </span>
                  <p className="text-xs font-semibold capitalize truncate">
                    {profile.remotePreference || 'Remote / Any'}
                  </p>
                </div>
              </div>

              {/* Salary & Level */}
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-900/40 border cm-border">
                  <span className="text-[10px] font-bold uppercase tracking-wider cm-muted flex items-center gap-1 mb-1">
                    <DollarSign size={11} className="text-cyan-400" /> Target Pay
                  </span>
                  <p className="text-xs font-semibold truncate">
                    ${profile.salaryMin ? `${Math.round(profile.salaryMin / 1000)}k` : '80k'} - ${profile.salaryMax ? `${Math.round(profile.salaryMax / 1000)}k` : '200k+'}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-900/40 border cm-border">
                  <span className="text-[10px] font-bold uppercase tracking-wider cm-muted flex items-center gap-1 mb-1">
                    <UserRound size={11} className="text-cyan-400" /> Level
                  </span>
                  <p className="text-xs font-semibold capitalize truncate">
                    {profile.experienceLevel || 'Mid / Senior'}
                  </p>
                </div>
              </div>

              {/* Match Sensitivity Threshold Pill Filter */}
              <div className="pt-2 border-t cm-border">
                <span className="text-[11px] font-bold uppercase tracking-wider cm-muted flex items-center gap-1 mb-2">
                  <SlidersHorizontal size={12} className="text-cyan-400" /> Match Score Filter
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { label: 'All Positions', val: 0 },
                    { label: '50%+ Match', val: 50 },
                    { label: '70%+ Match', val: 70 },
                    { label: '85%+ Match', val: 85 },
                  ].map((item) => (
                    <button
                      key={item.val}
                      type="button"
                      onClick={() => setMinMatchThreshold(item.val)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all text-center ${minMatchThreshold === item.val ? 'bg-cyan-500 text-white shadow-md' : 'cm-card border cm-border cm-muted hover:opacity-80'}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Where / visa / pay filters */}
              <div className="pt-2 border-t cm-border space-y-2" data-testid="work-filters">
                <span className="text-[11px] font-bold uppercase tracking-wider cm-muted flex items-center gap-1">
                  <MapPin size={12} className="text-cyan-400" /> Where, visa & pay
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {([['remote', 'Remote'], ['hybrid', 'Hybrid'], ['onsite', 'On-site']] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => toggleWorkMode(mode)}
                      className={`px-2 py-1.5 rounded-xl text-xs font-semibold transition-all ${workFilters.workModes.includes(mode) ? 'bg-cyan-500 text-white shadow-md' : 'cm-card border cm-border cm-muted hover:opacity-80'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {workFilters.workModes.includes('remote') && (
                  <select
                    aria-label="Remote reach"
                    value={workFilters.remoteReach}
                    onChange={(e) => updateWorkFilters({ remoteReach: e.target.value as WorkFilters['remoteReach'] })}
                    className="w-full rounded-xl px-2.5 py-1.5 text-xs font-medium cm-input"
                  >
                    <option value="eligible">Remote I can do from {profile.homeCountry || 'my country'}</option>
                    <option value="global">Remote from anywhere (worldwide only)</option>
                    <option value="any">Any remote job</option>
                  </select>
                )}
                {workFilters.workModes.includes('remote') && workFilters.remoteReach === 'eligible' && !profile.homeCountry && (
                  <p className="text-[11px] text-amber-400">Set your country in your profile to filter remote jobs by where you live.</p>
                )}
                <select
                  aria-label="Visa sponsorship"
                  value={workFilters.visa}
                  onChange={(e) => updateWorkFilters({ visa: e.target.value as WorkFilters['visa'] })}
                  className="w-full rounded-xl px-2.5 py-1.5 text-xs font-medium cm-input"
                >
                  <option value="any">Visa: any</option>
                  <option value="not_no">Hide "no visa sponsorship" jobs</option>
                  <option value="yes">Only jobs that sponsor visas</option>
                </select>
                {[
                  { key: 'includeUnclear' as const, label: 'Include remote jobs that don\'t say which countries' },
                  { key: 'nomadOnly' as const, label: 'Nomad-friendly only (work from any country)' },
                  { key: 'useMinSalary' as const, label: `Salary at least $${Math.round((profile.salaryMin || 0) / 1000)}K/yr (my minimum)` },
                  { key: 'hideNoSalary' as const, label: 'Hide jobs without a listed salary' },
                ].map((opt) => (
                  <label key={opt.key} className="flex items-start gap-2 text-xs cm-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={workFilters[opt.key]}
                      onChange={(e) => updateWorkFilters({ [opt.key]: e.target.checked } as Partial<WorkFilters>)}
                      className="mt-0.5 accent-cyan-500"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              {/* Edit Criteria Action Button */}
              <button
                onClick={onEditProfile}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 py-2.5 text-xs font-bold text-cyan-300 transition-all shadow-sm"
              >
                <Edit3 size={14} /> Adjust Search Profile & Criteria
              </button>
            </div>

            {/* Right Column: Swipe Deck & Controls */}
            <div className="flex-1 w-full max-w-xl flex flex-col justify-center items-center">
              {/* Swipe Controls & Search Filters */}
              <div className="w-full mb-4 space-y-2.5">
                <div className="flex gap-2">
                  <select
                    value={category}
                    onChange={(event) => setCategory(event.target.value as JobCategory)}
                    className="flex-1 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium cm-input shadow-sm"
                  >
                    <option value="all">All Roles</option>
                    <option value="engineering">Software Engineering</option>
                    <option value="design">Product & UX Design</option>
                    <option value="product">Product Management</option>
                    <option value="data">Data Science & AI / ML</option>
                    <option value="devops">DevOps & Cloud</option>
                    <option value="security">Cybersecurity</option>
                    <option value="marketing">Marketing & Growth</option>
                    <option value="sales">Sales & BizDev</option>
                    <option value="operations">Operations & Project Mgmt</option>
                    <option value="finance">Finance & Accounting</option>
                    <option value="custom">✨ Custom Title Search...</option>
                  </select>

                  <div className="flex-1 relative">
                    <input
                      value={locationFilter}
                      onChange={(event) => setLocationFilter(event.target.value)}
                      placeholder="City/country for on-site jobs"
                      className="w-full rounded-xl pl-8 pr-3 py-2 text-xs sm:text-sm font-medium cm-input outline-none focus:ring-2 focus:ring-cyan-400 shadow-sm"
                    />
                    <MapPin size={14} className="absolute left-2.5 top-3 text-cyan-400" />
                  </div>
                </div>

                {category === 'custom' && (
                  <div className="relative">
                    <input
                      value={customKeyword}
                      onChange={(event) => setCustomKeyword(event.target.value)}
                      placeholder="Type role title (e.g. iOS Developer, Game Designer)..."
                      className="w-full rounded-xl pl-9 pr-3 py-2 text-sm font-medium cm-input outline-none focus:ring-2 focus:ring-cyan-400 shadow-sm"
                      autoFocus
                    />
                    <Search size={15} className="absolute left-3 top-3 text-cyan-400" />
                  </div>
                )}
              </div>

              {errorMessage && (
                <p className="w-full mb-3 text-xs text-amber-700 bg-amber-100 border border-amber-200 rounded-lg px-3 py-2">
                  {errorMessage}
                </p>
              )}

              {/* Swipe Deck Container */}
              <div className="relative w-full flex items-center justify-center my-auto" style={{ height: cardHeight }}>
                <AnimatePresence>
                  {isLoading && (
                    <div className="text-center text-slate-500 absolute inset-0 flex flex-col items-center justify-center z-0">
                      <p className="text-lg font-bold">Loading jobs...</p>
                    </div>
                  )}

                  {!isLoading && topTwoCards.map((job, index) => (
                    <JobCard
                      key={job.id}
                      job={job}
                      index={index}
                      onSwipe={handleSwipe}
                      onOpenDetail={setSelectedDetailJob}
                      cardHeight={cardHeight}
                      isMobile={effectiveMobile}
                    />
                  ))}

                  {!isLoading && filteredCards.length === 0 && (
                    <div className="text-center text-slate-400 absolute inset-0 flex flex-col items-center justify-center z-0 p-4">
                      <Zap size={56} className="mx-auto mb-3 opacity-50" />
                      <p className="text-lg font-bold">All caught up!</p>
                      <p className="text-xs text-slate-500 mt-1 max-w-xs">
                        {minMatchThreshold > 0 ? `No jobs matching ${minMatchThreshold}%+ match threshold.` : 'No unswiped jobs in this criteria.'}
                      </p>
                      <div className="flex gap-2 mt-4">
                        {minMatchThreshold > 0 && (
                          <button
                            onClick={() => setMinMatchThreshold(0)}
                            className="px-3.5 py-1.5 rounded-full border cm-border cm-card text-xs font-semibold"
                          >
                            Clear Filter
                          </button>
                        )}
                        <button
                          onClick={loadJobs}
                          className="inline-flex items-center gap-2 rounded-full cm-accent-bg px-4 py-1.5 text-xs font-semibold hover:opacity-90"
                        >
                          <RefreshCw size={14} /> Refresh Feed
                        </button>
                      </div>
                    </div>
                  )}
                </AnimatePresence>
              </div>

              {/* Action Buttons Row: Pass | Rewind/Undo | Like */}
              <div className={`flex justify-center items-center mt-6 relative z-50 ${effectiveMobile ? 'gap-5' : 'gap-6'}`}>
                <button
                  onClick={() => filteredCards[0] && handleSwipe('left', filteredCards[0])}
                  disabled={filteredCards.length === 0 || isLoading}
                  className={`${effectiveMobile ? 'w-14 h-14' : 'w-16 h-16'} rounded-full bg-white shadow-xl flex items-center justify-center text-rose-500 hover:bg-rose-50 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed`}
                  title="Pass (Swipe Left)"
                >
                  <X size={effectiveMobile ? 26 : 30} />
                </button>

                <button
                  onClick={handleRewind}
                  disabled={!lastSwipedCard || isLoading}
                  className={`${effectiveMobile ? 'w-12 h-12' : 'w-14 h-14'} rounded-full cm-card border cm-border shadow-md flex items-center justify-center text-amber-400 hover:bg-amber-400/10 transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed`}
                  title={lastSwipedCard ? `Undo ${lastSwipedCard.direction === 'right' ? 'Like' : 'Pass'} on ${lastSwipedCard.job.title}` : 'Rewind (Undo Swipe)'}
              >
                <RotateCcw size={effectiveMobile ? 20 : 24} />
              </button>

              <button
                onClick={() => filteredCards[0] && handleSwipe('right', filteredCards[0])}
                disabled={filteredCards.length === 0 || isLoading}
                className={`${effectiveMobile ? 'w-14 h-14' : 'w-16 h-16'} rounded-full cm-card shadow-xl flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed`}
                style={{ color: '#06B6D4' }}
                title="Save & Like (Swipe Right)"
              >
                <Check size={effectiveMobile ? 26 : 30} />
              </button>
            </div>
          </div>
        </div>
      )}
    </main>

      {selectedDetailJob && (
        <JobDetailModal
          job={selectedDetailJob}
          onClose={() => setSelectedDetailJob(null)}
          onApply={(job) => {
            setSelectedDetailJob(null);
            const now = new Date().toISOString();
            handleApply({ job, status: 'saved', savedAt: now, updatedAt: now });
          }}
        />
      )}
    </div>
  );
};

function App() {
  const { isMobile, viewportHeight, deviceType } = useDeviceInfo();
  const { theme, isDark, toggleTheme } = useTheme();
  const [session, setSession] = useState<LocalSession | null>(() => readSession());
  const [showLanding, setShowLanding] = useState<boolean>(true);
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    const currentSession = readSession();
    return currentSession ? getProfile(currentSession.userId) : null;
  });
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-device', deviceType);

    if (!session) {
      setProfile(null);
      setIsEditingProfile(false);
      return;
    }

    setProfile(getProfile(session.userId));
  }, [session, deviceType]);

  const handleLogout = () => {
    clearSession();
    setSession(null);
    setShowLanding(true);
  };

  if (showLanding) {
    return <LandingPage onGetStarted={() => setShowLanding(false)} theme={theme} onToggleTheme={toggleTheme} />;
  }

  if (!session) {
    return (
      <AuthView
        onAuthenticated={setSession}
        onBackToLanding={() => setShowLanding(true)}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (!profile || isEditingProfile) {
    return (
      <ProfileOnboarding
        session={session}
        initialProfile={profile}
        onCompleted={(nextProfile) => {
          setProfile(nextProfile);
          setIsEditingProfile(false);
        }}
        onCancelEdit={profile ? () => setIsEditingProfile(false) : undefined}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <SwipeApp
      session={session}
      profile={profile}
      onEditProfile={() => setIsEditingProfile(true)}
      onLogout={handleLogout}
      isMobile={isMobile}
      viewportHeight={viewportHeight}
      isDark={isDark}
      onToggleTheme={toggleTheme}
    />
  );
}

export default App;
