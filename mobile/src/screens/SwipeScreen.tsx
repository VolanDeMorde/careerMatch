import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Modal, ScrollView, Linking, ActivityIndicator } from 'react-native';
import { MapPin, X, Check, RotateCcw, Info, ExternalLink, Search, SlidersHorizontal } from 'lucide-react-native';
import { Job, LocalSession, UserProfile, JobCategory, SwipeDirection, SwipeRecord } from '../types/job';
import { fetchJobs, recordSwipe } from '../api/careermatchApi';
import { appendStoredSwipe, upsertStoredSavedJob, getStoredSwipeHistory, getStoredSavedJobs } from '../storage/storage';

type SwipeScreenProps = {
  session: LocalSession;
  profile: UserProfile;
};

export const SwipeScreen = ({ session, profile }: SwipeScreenProps) => {
  const [cards, setCards] = useState<Job[]>([]);
  const [swipeHistory, setSwipeHistory] = useState<SwipeRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [category, setCategory] = useState<JobCategory>('all');
  const [customKeyword, setCustomKeyword] = useState('');
  const [locationFilter, setLocationFilter] = useState(profile.preferredLocations?.[0] || 'Remote');
  const [minMatchThreshold, setMinMatchThreshold] = useState<number>(0);
  const [lastSwipedCard, setLastSwipedCard] = useState<{ job: Job; direction: SwipeDirection } | null>(null);
  const [selectedDetailJob, setSelectedDetailJob] = useState<Job | null>(null);

  const filteredCards = useMemo(() => {
    if (minMatchThreshold === 0) return cards;
    return cards.filter((j) => (j.matchScore ?? 0) >= minMatchThreshold);
  }, [cards, minMatchThreshold]);

  const topCard = filteredCards[0] ?? null;

  const loadJobs = async () => {
    setIsLoading(true);
    try {
      const history = await getStoredSwipeHistory(session.userId);
      setSwipeHistory(history);

      const targetLocation = locationFilter.trim() || 'Remote';
      const customTerm = category === 'custom' ? customKeyword.trim() || undefined : undefined;
      const fetched = await fetchJobs(session.userId, category, 1, 30, customTerm, targetLocation);

      // Simple match score calculation
      const scored = fetched.map((job) => {
        const userSkills = profile.skills.map((s) => s.toLowerCase());
        const jobSkills = (job.skills || []).map((s) => s.toLowerCase());
        const matchCount = jobSkills.filter((s) => userSkills.includes(s)).length;
        const score = Math.min(98, Math.max(55, 60 + matchCount * 10));
        return { ...job, matchScore: score };
      });

      setCards(scored);
    } catch (err) {
      console.error('Failed to fetch jobs in mobile SwipeScreen:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadJobs();
  }, [session.userId, category, locationFilter, customKeyword]);

  const handleSwipe = async (direction: SwipeDirection, job: Job) => {
    setLastSwipedCard({ job, direction });

    const record: SwipeRecord = {
      jobId: String(job.id),
      direction,
      at: new Date().toISOString(),
      company: job.company,
      skills: job.skills,
    };

    const updatedHistory = await appendStoredSwipe(session.userId, record);
    setSwipeHistory(updatedHistory);

    if (direction === 'right') {
      await upsertStoredSavedJob(session.userId, job, 'saved');
    }

    setCards((prev) => prev.filter((item) => String(item.id) !== String(job.id)));

    try {
      await recordSwipe(session.userId, String(job.id), direction);
    } catch (e) {}
  };

  const handleRewind = () => {
    if (!lastSwipedCard) return;
    const { job } = lastSwipedCard;
    setCards((prev) => [job, ...prev]);
    setLastSwipedCard(null);
  };

  return (
    <View style={styles.container}>
      {/* Top Filter Controls */}
      <View style={styles.filterSection}>
        <View style={styles.row}>
          <View style={styles.selectBox}>
            <TextInput
              style={styles.filterInput}
              value={category === 'all' ? 'All Roles' : category}
              onChangeText={(text) => {
                if (text.trim()) setCategory('custom');
                setCustomKeyword(text);
              }}
              placeholder="Filter Category or Search..."
              placeholderTextColor="#64748B"
            />
          </View>
          <View style={styles.locationBox}>
            <MapPin size={14} color="#06B6D4" style={styles.locIcon} />
            <TextInput
              style={styles.locInput}
              value={locationFilter}
              onChangeText={setLocationFilter}
              placeholder="Location"
              placeholderTextColor="#64748B"
            />
          </View>
        </View>

        {/* Match score threshold filter pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thresholdRow}>
          <SlidersHorizontal size={12} color="#06B6D4" style={{ marginRight: 6, marginTop: 4 }} />
          {[
            { label: 'All Jobs', val: 0 },
            { label: '50%+', val: 50 },
            { label: '70%+', val: 70 },
            { label: '85%+', val: 85 },
          ].map((item) => (
            <TouchableOpacity
              key={item.val}
              onPress={() => setMinMatchThreshold(item.val)}
              style={[styles.thresholdPill, minMatchThreshold === item.val && styles.activeThresholdPill]}
            >
              <Text style={[styles.thresholdPillText, minMatchThreshold === item.val && styles.activeThresholdPillText]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Main Deck Container */}
      <View style={styles.deckContainer}>
        {isLoading ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator size="large" color="#06B6D4" />
            <Text style={styles.emptyText}>Loading Jooble jobs...</Text>
          </View>
        ) : topCard ? (
          <View style={styles.card}>
            <View style={styles.badgeRow}>
              {typeof topCard.matchScore === 'number' && (
                <View style={styles.matchBadge}>
                  <Text style={styles.matchBadgeText}>Match {topCard.matchScore}%</Text>
                </View>
              )}
              {!!topCard.salary && (
                <View style={styles.salaryBadge}>
                  <Text style={styles.salaryBadgeText}>{topCard.salary}</Text>
                </View>
              )}
              <TouchableOpacity style={styles.infoBtn} onPress={() => setSelectedDetailJob(topCard)}>
                <Info size={16} color="#06B6D4" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity activeOpacity={0.9} onPress={() => setSelectedDetailJob(topCard)}>
              <Text style={styles.jobTitle}>{topCard.title}</Text>
              <View style={styles.companyRow}>
                <Text style={styles.companyText}>{topCard.company}</Text>
                <Text style={styles.dot}>•</Text>
                <MapPin size={12} color="#06B6D4" />
                <Text style={styles.locationText}>{topCard.location}</Text>
              </View>

              <Text style={styles.bioText} numberOfLines={4}>
                "{topCard.bio}"
              </Text>

              {topCard.skills && topCard.skills.length > 0 && (
                <View style={styles.skillsRow}>
                  {topCard.skills.map((skill) => (
                    <View key={skill} style={styles.skillPill}>
                      <Text style={styles.skillText}>{skill}</Text>
                    </View>
                  ))}
                </View>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>All Caught Up!</Text>
            <Text style={styles.emptySubtitle}>No more unswiped jobs matching your filter criteria.</Text>
            <TouchableOpacity style={styles.refreshBtn} onPress={loadJobs}>
              <Text style={styles.refreshBtnText}>Refresh Deck</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Swipe Actions Row: Pass | Rewind | Like */}
      <View style={styles.actionRow}>
        <TouchableOpacity
          style={[styles.actionBtn, styles.nopeBtn]}
          disabled={!topCard || isLoading}
          onPress={() => topCard && handleSwipe('left', topCard)}
        >
          <X size={26} color="#F43F5E" />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, styles.rewindBtn]}
          disabled={!lastSwipedCard || isLoading}
          onPress={handleRewind}
        >
          <RotateCcw size={22} color={lastSwipedCard ? '#F59E0B' : '#475569'} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, styles.likeBtn]}
          disabled={!topCard || isLoading}
          onPress={() => topCard && handleSwipe('right', topCard)}
        >
          <Check size={26} color="#06B6D4" />
        </TouchableOpacity>
      </View>

      {/* Detail Modal */}
      {selectedDetailJob && (
        <Modal visible transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <TouchableOpacity style={styles.closeBtn} onPress={() => setSelectedDetailJob(null)}>
                <X size={20} color="#94A3B8" />
              </TouchableOpacity>

              <Text style={styles.modalTitle}>{selectedDetailJob.title}</Text>
              <Text style={styles.modalCompany}>{selectedDetailJob.company} • {selectedDetailJob.location}</Text>

              <ScrollView style={{ maxHeight: 300, marginVertical: 12 }}>
                <Text style={styles.modalBio}>{selectedDetailJob.bio}</Text>
                {selectedDetailJob.skills && selectedDetailJob.skills.length > 0 && (
                  <View style={{ marginTop: 12 }}>
                    <Text style={styles.modalSectionLabel}>Required Skills:</Text>
                    <View style={styles.skillsRow}>
                      {selectedDetailJob.skills.map((s) => (
                        <View key={s} style={styles.skillPill}><Text style={styles.skillText}>{s}</Text></View>
                      ))}
                    </View>
                  </View>
                )}
              </ScrollView>

              <TouchableOpacity
                style={styles.applyBtn}
                onPress={() => {
                  if (selectedDetailJob.link) Linking.openURL(selectedDetailJob.link);
                  setSelectedDetailJob(null);
                }}
              >
                <Text style={styles.applyBtnText}>Apply Now</Text>
                <ExternalLink size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A', padding: 16 },
  filterSection: { marginBottom: 12 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  selectBox: { flex: 1, backgroundColor: '#1E293B', borderRadius: 12, borderWidth: 1, borderColor: '#334155' },
  filterInput: { color: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 8, fontSize: 12 },
  locationBox: { flex: 1, backgroundColor: '#1E293B', borderRadius: 12, borderWidth: 1, borderColor: '#334155', flexDirection: 'row', alignItems: 'center' },
  locIcon: { marginLeft: 10 },
  locInput: { flex: 1, color: '#FFFFFF', paddingHorizontal: 8, paddingVertical: 8, fontSize: 12 },
  thresholdRow: { flexDirection: 'row', marginTop: 4 },
  thresholdPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#1E293B', marginRight: 6, borderWidth: 1, borderColor: '#334155' },
  activeThresholdPill: { backgroundColor: '#06B6D4' },
  thresholdPillText: { fontSize: 11, fontWeight: '700', color: '#94A3B8' },
  activeThresholdPillText: { color: '#FFFFFF' },
  deckContainer: { flex: 1, justifyContent: 'center' },
  card: { backgroundColor: '#1E293B', borderRadius: 24, padding: 20, borderWidth: 1, borderColor: '#334155', flex: 1, justifyContent: 'space-between' },
  badgeRow: { flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 12 },
  matchBadge: { backgroundColor: '#06B6D4', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  matchBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  salaryBadge: { backgroundColor: '#059669', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  salaryBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  infoBtn: { marginLeft: 'auto', padding: 6, backgroundColor: '#0F172A', borderRadius: 12 },
  jobTitle: { fontSize: 22, fontWeight: '900', color: '#FFFFFF', marginBottom: 6 },
  companyRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 14 },
  companyText: { color: '#CBD5E1', fontSize: 13, fontWeight: '700' },
  dot: { color: '#64748B' },
  locationText: { color: '#CBD5E1', fontSize: 13 },
  bioText: { color: '#94A3B8', fontSize: 13, lineHeight: 20, fontStyle: 'italic', marginBottom: 14 },
  skillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  skillPill: { backgroundColor: '#0F172A', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#334155' },
  skillText: { color: '#E2E8F0', fontSize: 11, fontWeight: '600' },
  emptyBox: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1E293B', borderRadius: 24, padding: 24 },
  emptyText: { color: '#94A3B8', fontSize: 14, marginTop: 12 },
  emptyTitle: { fontSize: 20, fontWeight: '900', color: '#FFFFFF', marginBottom: 6 },
  emptySubtitle: { fontSize: 12, color: '#94A3B8', textAlign: 'center', marginBottom: 16 },
  refreshBtn: { backgroundColor: '#06B6D4', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 },
  refreshBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  actionRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20, marginVertical: 16 },
  actionBtn: { width: 56, height: 56, borderRadius: 28, justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, elevation: 4 },
  nopeBtn: { backgroundColor: '#FFFFFF' },
  rewindBtn: { backgroundColor: '#1E293B', borderWidth: 1, borderColor: '#334155' },
  likeBtn: { backgroundColor: '#1E293B', borderWidth: 1, borderColor: '#06B6D4' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#1E293B', borderRadius: 24, padding: 20, borderWidth: 1, borderColor: '#334155' },
  closeBtn: { alignSelf: 'flex-end', padding: 6 },
  modalTitle: { fontSize: 20, fontWeight: '900', color: '#FFFFFF', marginBottom: 4 },
  modalCompany: { fontSize: 13, color: '#94A3B8', marginBottom: 8 },
  modalBio: { color: '#CBD5E1', fontSize: 13, lineHeight: 20 },
  modalSectionLabel: { color: '#94A3B8', fontSize: 11, fontWeight: '700', marginBottom: 6 },
  applyBtn: { backgroundColor: '#10B981', borderRadius: 14, paddingVertical: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 10 },
  applyBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
});
