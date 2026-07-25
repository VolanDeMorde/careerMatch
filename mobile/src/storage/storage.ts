import AsyncStorage from '@react-native-async-storage/async-storage';
import { LocalSession, UserProfile, SavedJobEntry, SwipeRecord, Job } from '../types/job';

const SESSION_KEY = 'careermatch_mobile_session';
const PROFILE_PREFIX = 'careermatch_mobile_profile_';
const SAVED_PREFIX = 'careermatch_mobile_saved_';
const SWIPES_PREFIX = 'careermatch_mobile_swipes_';

export async function getStoredSession(): Promise<LocalSession | null> {
  try {
    const json = await AsyncStorage.getItem(SESSION_KEY);
    return json ? JSON.parse(json) : null;
  } catch (e) {
    return null;
  }
}

export async function setStoredSession(session: LocalSession | null): Promise<void> {
  if (!session) {
    await AsyncStorage.removeItem(SESSION_KEY);
  } else {
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }
}

export async function getStoredProfile(userId: string): Promise<UserProfile | null> {
  try {
    const json = await AsyncStorage.getItem(`${PROFILE_PREFIX}${userId}`);
    return json ? JSON.parse(json) : null;
  } catch (e) {
    return null;
  }
}

export async function setStoredProfile(userId: string, profile: UserProfile): Promise<void> {
  await AsyncStorage.setItem(`${PROFILE_PREFIX}${userId}`, JSON.stringify(profile));
}

export async function getStoredSavedJobs(userId: string): Promise<SavedJobEntry[]> {
  try {
    const json = await AsyncStorage.getItem(`${SAVED_PREFIX}${userId}`);
    return json ? JSON.parse(json) : [];
  } catch (e) {
    return [];
  }
}

export async function upsertStoredSavedJob(userId: string, job: Job, status: SavedJobEntry['status'] = 'saved'): Promise<SavedJobEntry[]> {
  const current = await getStoredSavedJobs(userId);
  const targetId = String(job.id);
  const now = new Date().toISOString();
  const existingIndex = current.findIndex((entry) => String(entry.job.id) === targetId);

  let updated: SavedJobEntry[];
  if (existingIndex >= 0) {
    updated = current.map((entry, idx) =>
      idx === existingIndex ? { ...entry, status, updatedAt: now } : entry
    );
  } else {
    updated = [{ job, status, savedAt: now, updatedAt: now }, ...current];
  }

  await AsyncStorage.setItem(`${SAVED_PREFIX}${userId}`, JSON.stringify(updated));
  return updated;
}

export async function getStoredSwipeHistory(userId: string): Promise<SwipeRecord[]> {
  try {
    const json = await AsyncStorage.getItem(`${SWIPES_PREFIX}${userId}`);
    return json ? JSON.parse(json) : [];
  } catch (e) {
    return [];
  }
}

export async function appendStoredSwipe(userId: string, record: SwipeRecord): Promise<SwipeRecord[]> {
  const current = await getStoredSwipeHistory(userId);
  const updated = [record, ...current.filter((r) => r.jobId !== record.jobId)];
  await AsyncStorage.setItem(`${SWIPES_PREFIX}${userId}`, JSON.stringify(updated));
  return updated;
}
