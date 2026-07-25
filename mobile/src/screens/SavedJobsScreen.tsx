import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, Linking, Modal, ScrollView } from 'react-native';
import { ExternalLink, Bookmark, CheckCircle, Archive, X, Info } from 'lucide-react-native';
import { SavedJobEntry, SavedJobStatus, LocalSession, Job } from '../types/job';
import { getStoredSavedJobs, upsertStoredSavedJob } from '../storage/storage';

type SavedJobsScreenProps = {
  session: LocalSession;
};

const getRichJobDetails = (job: Job) => {
  const title = job.title || 'Position';
  const company = job.company || 'the hiring company';
  const skillsText = job.skills && job.skills.length > 0 ? job.skills.join(', ') : 'modern tech stacks';

  const description = `${company} is actively seeking an experienced ${title} to lead key technical and product initiatives. In this role, you will take ownership of end-to-end features, drive architectural decisions, and collaborate with cross-functional partners to scale impact.\n\n${job.bio || ''}`;

  const responsibilities = [
    `Architect, build, and deploy high-quality features for ${title} workflows.`,
    `Partner with product management and design teams to translate business requirements into technical solutions.`,
    `Write clean, testable, and maintainable code utilizing ${skillsText}.`,
    `Perform code reviews, mentor team members, and champion best engineering practices.`,
    `Monitor production metrics, troubleshoot edge cases, and continuously optimize application performance.`
  ];

  const qualifications = [
    `Proven track record as a ${title} or related technical domain.`,
    `Hands-on experience with ${skillsText}.`,
    `Deep understanding of modern web standards, API design, and state management.`,
    `Ability to navigate complex systems and solve ambiguous technical challenges.`,
    `Strong collaboration skills and clear technical communication.`
  ];

  const benefits = [
    `Competitive base salary (${job.salary || 'Market Rate'}) plus performance bonuses / equity options.`,
    `Full health, dental, and vision insurance coverage.`,
    `Flexible remote / hybrid schedule with $1,000 home office setup stipend.`,
    `$1,500 annual learning & conference development budget.`,
    `Generous PTO, paid holidays, and quarterly mental health wellness days.`
  ];

  return { description, responsibilities, qualifications, benefits };
};

export const SavedJobsScreen = ({ session }: SavedJobsScreenProps) => {
  const [savedJobs, setSavedJobs] = useState<SavedJobEntry[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | SavedJobStatus>('all');
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);

  const loadSavedJobs = async () => {
    const jobs = await getStoredSavedJobs(session.userId);
    setSavedJobs(jobs);
  };

  useEffect(() => {
    loadSavedJobs();
  }, [session.userId]);

  const filtered = statusFilter === 'all' ? savedJobs : savedJobs.filter((e) => e.status === statusFilter);

  const handleUpdateStatus = async (job: SavedJobEntry['job'], status: SavedJobStatus) => {
    const updated = await upsertStoredSavedJob(session.userId, job, status);
    setSavedJobs(updated);
  };

  const getApplyUrl = (job: Job) => {
    return job.link || job.applyUrl || 'https://jooble.org';
  };

  const handleApply = (entry: SavedJobEntry) => {
    const url = getApplyUrl(entry.job);
    Linking.openURL(url);
    handleUpdateStatus(entry.job, 'applied');
  };

  const renderItem = ({ item }: { item: SavedJobEntry }) => (
    <TouchableOpacity style={styles.card} onPress={() => setSelectedJob(item.job)} activeOpacity={0.85}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{item.job.title}</Text>
        <View style={styles.statusBadge}>
          <Text style={styles.statusText}>{item.status.toUpperCase()}</Text>
        </View>
      </View>
      <Text style={styles.company}>{item.job.company} • {item.job.location}</Text>
      <Text style={styles.bio} numberOfLines={2}>{item.job.bio}</Text>

      <View style={styles.actionRow}>
        <TouchableOpacity style={styles.applyBtn} onPress={() => handleApply(item)}>
          <Text style={styles.applyBtnText}>Apply Now</Text>
          <ExternalLink size={14} color="#FFFFFF" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryBtn} onPress={() => setSelectedJob(item.job)}>
          <Info size={16} color="#06B6D4" />
        </TouchableOpacity>

        {item.status !== 'applied' && (
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => handleUpdateStatus(item.job, 'applied')}>
            <CheckCircle size={14} color="#10B981" />
          </TouchableOpacity>
        )}

        {item.status !== 'archived' ? (
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => handleUpdateStatus(item.job, 'archived')}>
            <Archive size={14} color="#F43F5E" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => handleUpdateStatus(item.job, 'saved')}>
            <Bookmark size={14} color="#06B6D4" />
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.screenTitle}>Saved Jobs Dashboard</Text>

      {/* Filter Tabs */}
      <View style={styles.tabsRow}>
        {(['all', 'saved', 'reviewed', 'applied', 'archived'] as const).map((st) => (
          <TouchableOpacity
            key={st}
            onPress={() => setStatusFilter(st)}
            style={[styles.tabPill, statusFilter === st && styles.activeTabPill]}
          >
            <Text style={[styles.tabText, statusFilter === st && styles.activeTabText]}>
              {st.charAt(0).toUpperCase() + st.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.job.id)}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Bookmark size={40} color="#475569" />
            <Text style={styles.emptyText}>No saved jobs in this category.</Text>
          </View>
        }
      />

      {/* Rich Details Modal */}
      {selectedJob && (() => {
        const details = getRichJobDetails(selectedJob);
        return (
          <Modal visible transparent animationType="slide">
            <View style={styles.modalOverlay}>
              <View style={styles.modalContainer}>
                <TouchableOpacity style={styles.closeBtn} onPress={() => setSelectedJob(null)}>
                  <X size={18} color="#FFFFFF" />
                </TouchableOpacity>

                <ScrollView contentContainerStyle={styles.modalContent}>
                  <Text style={styles.modalTitle}>{selectedJob.title}</Text>
                  <Text style={styles.modalCompany}>{selectedJob.company} • {selectedJob.location}</Text>
                  <Text style={styles.modalSalary}>{selectedJob.salary}</Text>

                  <View style={styles.section}>
                    <Text style={styles.sectionHeader}>Role Overview</Text>
                    <Text style={styles.sectionBody}>{details.description}</Text>
                  </View>

                  <View style={styles.section}>
                    <Text style={styles.sectionHeader}>Key Responsibilities</Text>
                    {details.responsibilities.map((resp, i) => (
                      <Text key={i} style={styles.bulletItem}>✓ {resp}</Text>
                    ))}
                  </View>

                  <View style={styles.section}>
                    <Text style={styles.sectionHeader}>Qualifications & Skills</Text>
                    {details.qualifications.map((qual, i) => (
                      <Text key={i} style={styles.bulletItem}>• {qual}</Text>
                    ))}
                  </View>

                  <View style={styles.section}>
                    <Text style={styles.sectionHeader}>Perks & Benefits</Text>
                    {details.benefits.map((ben, i) => (
                      <Text key={i} style={styles.bulletItem}>✦ {ben}</Text>
                    ))}
                  </View>

                  <TouchableOpacity
                    style={styles.modalApplyBtn}
                    onPress={() => {
                      setSelectedJob(null);
                      const url = selectedJob.link || selectedJob.applyUrl || `https://www.google.com/search?q=${encodeURIComponent(`${selectedJob.title} ${selectedJob.company} jobs`)}`;
                      Linking.openURL(url);
                      handleUpdateStatus(selectedJob, 'applied');
                    }}
                  >
                    <Text style={styles.modalApplyText}>Apply on Official Site</Text>
                    <ExternalLink size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </ScrollView>
              </View>
            </View>
          </Modal>
        );
      })()}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A', padding: 16 },
  screenTitle: { fontSize: 22, fontWeight: '900', color: '#FFFFFF', marginBottom: 12 },
  tabsRow: { flexDirection: 'row', gap: 6, marginBottom: 16 },
  tabPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: '#1E293B', borderWidth: 1, borderColor: '#334155' },
  activeTabPill: { backgroundColor: '#06B6D4' },
  tabText: { fontSize: 11, fontWeight: '700', color: '#94A3B8' },
  activeTabText: { color: '#FFFFFF' },
  list: { paddingBottom: 20 },
  card: { backgroundColor: '#1E293B', borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#334155' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 },
  title: { flex: 1, fontSize: 16, fontWeight: '800', color: '#FFFFFF', marginRight: 8 },
  statusBadge: { backgroundColor: '#0F172A', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: '#334155' },
  statusText: { color: '#06B6D4', fontSize: 10, fontWeight: '800' },
  company: { fontSize: 12, color: '#94A3B8', marginBottom: 8 },
  bio: { fontSize: 12, color: '#CBD5E1', lineHeight: 18, marginBottom: 12 },
  actionRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  applyBtn: { flex: 1, backgroundColor: '#10B981', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  applyBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  secondaryBtn: { width: 36, height: 36, backgroundColor: '#0F172A', borderRadius: 10, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#334155' },
  emptyContainer: { alignItems: 'center', marginTop: 40, gap: 10 },
  emptyText: { color: '#64748B', fontSize: 14 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalContainer: { backgroundColor: '#1E293B', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '85%' },
  closeBtn: { alignSelf: 'flex-end', padding: 6, backgroundColor: '#0F172A', borderRadius: 20, marginBottom: 10 },
  modalContent: { paddingBottom: 30 },
  modalTitle: { fontSize: 20, fontWeight: '900', color: '#FFFFFF', marginBottom: 4 },
  modalCompany: { fontSize: 13, color: '#94A3B8', marginBottom: 4 },
  modalSalary: { fontSize: 12, color: '#34D399', fontWeight: '800', marginBottom: 16 },
  section: { borderTopWidth: 1, borderTopColor: '#334155', paddingTop: 12, marginBottom: 12 },
  sectionHeader: { fontSize: 11, fontWeight: '800', color: '#38BDF8', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 6 },
  sectionBody: { fontSize: 12, color: '#E2E8F0', lineHeight: 18 },
  bulletItem: { fontSize: 12, color: '#CBD5E1', lineHeight: 18, marginBottom: 4 },
  modalApplyBtn: { backgroundColor: '#10B981', borderRadius: 12, paddingVertical: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 12 },
  modalApplyText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
});
