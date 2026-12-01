export type SwipeDirection = 'right' | 'left';

export type SalaryInfo = {
  min: number;
  max: number;
  currency: string;
  text: string;
  usdMin: number | null;
  usdMax: number | null;
  approxUsd: boolean;
};

/** Where / visa / pay details the backend reads from each posting (see sources/jobInsights.js). */
export type JobInsights = {
  workplace: 'remote' | 'hybrid' | 'onsite' | 'unknown';
  remoteScope: 'global' | 'region' | 'country' | 'unclear' | null;
  remoteCountries: string[];
  remoteRegions: string[];
  countries: string[];
  label: string;
  visa: 'yes' | 'no' | 'unknown';
  relocation: boolean;
  salary: SalaryInfo | null;
  perks: { key: string; label: string }[];
  contract: boolean;
  nomadFriendly: boolean;
};

export type WorkFilters = {
  workModes: ('remote' | 'hybrid' | 'onsite')[];
  remoteReach: 'eligible' | 'global' | 'any';
  includeUnclear: boolean;
  visa: 'any' | 'not_no' | 'yes';
  nomadOnly: boolean;
  useMinSalary: boolean;
  hideNoSalary: boolean;
};

export const DEFAULT_WORK_FILTERS: WorkFilters = {
  workModes: ['remote', 'hybrid', 'onsite'],
  remoteReach: 'eligible',
  includeUnclear: true,
  visa: 'any',
  nomadOnly: false,
  useMinSalary: false,
  hideNoSalary: false,
};

export type Job = {
  id: number | string;
  title: string;
  company: string;
  location: string;
  salary: string;
  bio: string;
  skills: string[];
  link?: string;
  imageUrl?: string;
  source?: string;
  type?: string;
  updated?: string;
  geoLock?: string | null;
  insights?: JobInsights;
};

type JobsResponse = {
  jobs?: Job[];
};

export type JobCategory =
  | 'all'
  | 'engineering'
  | 'design'
  | 'product'
  | 'data'
  | 'devops'
  | 'security'
  | 'marketing'
  | 'sales'
  | 'operations'
  | 'finance'
  | 'custom';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export const fetchJobs = async (
  userId: string,
  category: JobCategory = 'all',
  page = 1,
  limit = 20,
  keywords?: string,
  location?: string,
  experienceLevel?: string,
  profile?: { skills?: string[]; roles?: string[]; searchByProfile?: boolean },
  where?: { filters: WorkFilters; country?: string; onsiteLocation?: string; minSalaryUsd?: number },
): Promise<Job[]> => {
  const params = new URLSearchParams({
    userId,
    category,
    page: String(page),
    limit: String(limit),
  });

  if (keywords) params.set('keywords', keywords);
  if (location) params.set('location', location);
  if (experienceLevel) params.set('experienceLevel', experienceLevel);
  // Your profile/resume roles and skills drive the search and the match score
  if (profile?.skills?.length) params.set('skills', profile.skills.join(','));
  if (profile?.roles?.length) params.set('roles', profile.roles.join(','));
  if (profile?.searchByProfile) params.set('profileSearch', '1');

  // Where you can work from, visa and pay filters
  if (where) {
    const f = where.filters;
    if (where.country) params.set('country', where.country);
    params.set('workModes', f.workModes.join(','));
    params.set('remoteReach', f.remoteReach);
    params.set('includeUnclear', f.includeUnclear ? '1' : '0');
    if (where.onsiteLocation) params.set('onsiteLocation', where.onsiteLocation);
    if (f.visa !== 'any') params.set('visa', f.visa);
    if (f.nomadOnly) params.set('nomad', '1');
    if (f.useMinSalary && where.minSalaryUsd) params.set('minSalaryUsd', String(where.minSalaryUsd));
    if (f.hideNoSalary) params.set('hideNoSalary', '1');
  }

  const response = await fetch(`${API_BASE_URL}/api/jobs?${params.toString()}`);

  if (!response.ok) {
    throw new Error(`Failed to fetch jobs. Status: ${response.status}`);
  }

  const data = (await response.json()) as JobsResponse;
  return data.jobs ?? [];
};

export const recordSwipe = async (
  userId: string,
  jobId: string,
  direction: SwipeDirection,
  source?: string,
  job?: Job,
): Promise<void> => {
  const response = await fetch(`${API_BASE_URL}/api/swipe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      userId,
      jobId,
      direction,
      source,
      job,
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to record swipe. Status: ${response.status}`);
  }
};

export type AnalyticsData = {
  success: boolean;
  totalSwipes: number;
  rightSwipes: number;
  overallConversionRatePercent: number;
  providerBreakdown: Record<string, {
    rightSwipes: number;
    leftSwipes: number;
    totalSwipes: number;
    conversionRatePercent: number;
  }>;
  topEngagedSkills: Array<{ skill: string; count: number }>;
};

export const fetchAnalytics = async (): Promise<AnalyticsData> => {
  const response = await fetch(`${API_BASE_URL}/api/analytics`);
  if (!response.ok) {
    throw new Error(`Failed to fetch telemetry analytics. Status: ${response.status}`);
  }
  return (await response.json()) as AnalyticsData;
};

export type CvParseResponse = {
  success: boolean;
  filename: string;
  extractedSkills: string[];
  extractedRoles: string[];
  suggestedHeadline?: string;
};

export const parseCvFile = async (file: File): Promise<CvParseResponse> => {
  const formData = new FormData();
  formData.append('cv', file);

  const response = await fetch(`${API_BASE_URL}/api/parse-cv`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    // The backend explains what went wrong (e.g. scanned PDF, unsupported file type)
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || `Failed to parse CV file. Status: ${response.status}`);
  }

  return (await response.json()) as CvParseResponse;
};

export const fetchCountries = async (): Promise<string[]> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/meta/countries`);
    if (!response.ok) return [];
    const data = (await response.json()) as { countries?: string[] };
    return data.countries ?? [];
  } catch {
    return [];
  }
};
