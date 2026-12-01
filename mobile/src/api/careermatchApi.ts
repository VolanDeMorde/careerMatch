import { API_BASE_URL } from '../config';
import { Job, JobCategory, SwipeDirection } from '../types/job';

export const fetchJobs = async (
  userId: string,
  category: JobCategory = 'all',
  page = 1,
  limit = 20,
  keywords?: string,
  location?: string,
  profile?: { skills?: string[]; roles?: string[]; experienceLevel?: string },
): Promise<Job[]> => {
  const params = new URLSearchParams({
    userId,
    category,
    page: String(page),
    limit: String(limit),
  });

  if (keywords && keywords.trim()) {
    params.set('keywords', keywords.trim());
  }

  if (location && location.trim()) {
    params.set('location', location.trim());
  }

  if (profile?.skills?.length) params.set('skills', profile.skills.join(','));
  if (profile?.roles?.length) params.set('roles', profile.roles.join(','));
  if (profile?.experienceLevel) params.set('experienceLevel', profile.experienceLevel);

  const response = await fetch(`${API_BASE_URL}/api/jobs?${params.toString()}`);

  if (!response.ok) {
    throw new Error(`Failed to fetch jobs. Status: ${response.status}`);
  }

  const data = await response.json();
  return (data.jobs || []) as Job[];
};

export const recordSwipe = async (userId: string, jobId: string, direction: SwipeDirection): Promise<void> => {
  const response = await fetch(`${API_BASE_URL}/api/swipe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      userId,
      jobId,
      direction,
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to record swipe. Status: ${response.status}`);
  }
};

export type CvParseResponse = {
  success: boolean;
  filename: string;
  extractedSkills: string[];
  extractedRoles: string[];
  suggestedHeadline?: string;
};

export const parseCvFile = async (fileUri: string, fileName: string, fileType: string): Promise<CvParseResponse> => {
  const formData = new FormData();
  formData.append('cv', {
    uri: fileUri,
    name: fileName,
    type: fileType || 'application/pdf',
  } as any);

  const response = await fetch(`${API_BASE_URL}/api/parse-cv`, {
    method: 'POST',
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`Failed to parse CV file. Status: ${response.status}`);
  }

  return (await response.json()) as CvParseResponse;
};
