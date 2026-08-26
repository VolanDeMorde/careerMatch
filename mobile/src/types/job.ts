export type SwipeDirection = 'right' | 'left';

export interface Job {
  id: string | number;
  title: string;
  company: string;
  location: string;
  salary: string;
  bio: string;
  skills: string[];
  matchScore?: number;
  matchReasons?: string[];
  link?: string;
  imageUrl?: string;
  applyUrl?: string;
  type?: string;
  description?: string;
  responsibilities?: string[];
  qualifications?: string[];
  benefits?: string[];
  geoLock?: string | null;
  source?: string;
  updated?: string;
}

export type ExperienceLevel = 'entry' | 'mid' | 'senior' | 'lead';
export type RemotePreference = 'remote' | 'hybrid' | 'onsite' | 'flexible';

export type UserProfile = {
  fullName: string;
  headline: string;
  preferredRoles: string[];
  skills: string[];
  preferredLocations: string[];
  salaryMin: number;
  salaryMax: number;
  experienceLevel: ExperienceLevel;
  remotePreference: RemotePreference;
  cvFileName?: string;
  cvUploadedAt?: string;
};

export type LocalSession = {
  userId: string;
  email: string;
  name: string;
};

export type SavedJobStatus = 'saved' | 'reviewed' | 'applied' | 'archived';

export type SavedJobEntry = {
  job: Job;
  status: SavedJobStatus;
  savedAt: string;
  updatedAt?: string;
};

export type SwipeRecord = {
  jobId: string;
  direction: SwipeDirection;
  at: string;
  company?: string;
  skills?: string[];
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
