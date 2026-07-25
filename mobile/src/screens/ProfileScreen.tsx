import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { UserRound, Edit3, LogOut, FileText, CheckCircle2, Bookmark } from 'lucide-react-native';
import { LocalSession, UserProfile } from '../types/job';
import { getStoredSavedJobs, getStoredSwipeHistory } from '../storage/storage';

type ProfileScreenProps = {
  session: LocalSession;
  profile: UserProfile;
  onEditProfile: () => void;
  onLogout: () => void;
};

export const ProfileScreen = ({ session, profile, onEditProfile, onLogout }: ProfileScreenProps) => {
  const [savedCount, setSavedCount] = useState(0);
  const [swipeCount, setSwipeCount] = useState(0);

  useEffect(() => {
    (async () => {
      const saved = await getStoredSavedJobs(session.userId);
      const swipes = await getStoredSwipeHistory(session.userId);
      setSavedCount(saved.length);
      setSwipeCount(swipes.length);
    })();
  }, [session.userId]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.headerCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(profile.fullName || session.name || 'U').charAt(0).toUpperCase()}</Text>
        </View>
        <Text style={styles.name}>{profile.fullName || session.name}</Text>
        <Text style={styles.headline}>{profile.headline || 'Job Candidate'}</Text>
        <Text style={styles.email}>{session.email}</Text>
      </View>

      {/* Stats Row */}
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Bookmark size={18} color="#06B6D4" />
          <Text style={styles.statNum}>{savedCount}</Text>
          <Text style={styles.statLabel}>Saved Jobs</Text>
        </View>
        <View style={styles.statBox}>
          <CheckCircle2 size={18} color="#10B981" />
          <Text style={styles.statNum}>{swipeCount}</Text>
          <Text style={styles.statLabel}>Swipes</Text>
        </View>
      </View>

      {/* Profile Details */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Target Roles</Text>
        <View style={styles.tagRow}>
          {profile.preferredRoles.map((role) => (
            <View key={role} style={styles.tagPill}><Text style={styles.tagText}>{role}</Text></View>
          ))}
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 14 }]}>Skills & Technologies</Text>
        <View style={styles.tagRow}>
          {profile.skills.map((skill) => (
            <View key={skill} style={styles.skillPill}><Text style={styles.skillText}>{skill}</Text></View>
          ))}
        </View>

        {!!profile.cvFileName && (
          <View style={styles.cvRow}>
            <FileText size={16} color="#06B6D4" />
            <Text style={styles.cvText}>CV Attached: {profile.cvFileName}</Text>
          </View>
        )}
      </View>

      {/* Actions */}
      <TouchableOpacity style={styles.editBtn} onPress={onEditProfile}>
        <Edit3 size={16} color="#06B6D4" />
        <Text style={styles.editBtnText}>Edit Career Profile</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
        <LogOut size={16} color="#F43F5E" />
        <Text style={styles.logoutBtnText}>Log Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A', padding: 16 },
  scroll: { paddingBottom: 40 },
  headerCard: { backgroundColor: '#1E293B', borderRadius: 20, padding: 20, alignItems: 'center', borderWidth: 1, borderColor: '#334155', marginBottom: 16 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#06B6D4', justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  avatarText: { fontSize: 28, fontWeight: '900', color: '#FFFFFF' },
  name: { fontSize: 20, fontWeight: '900', color: '#FFFFFF' },
  headline: { fontSize: 13, color: '#06B6D4', fontWeight: '700', marginTop: 2 },
  email: { fontSize: 12, color: '#94A3B8', marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  statBox: { flex: 1, backgroundColor: '#1E293B', borderRadius: 16, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: '#334155' },
  statNum: { fontSize: 20, fontWeight: '900', color: '#FFFFFF', marginVertical: 4 },
  statLabel: { fontSize: 11, color: '#94A3B8', fontWeight: '700' },
  card: { backgroundColor: '#1E293B', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#334155', marginBottom: 16 },
  sectionTitle: { fontSize: 12, fontWeight: '800', color: '#94A3B8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagPill: { backgroundColor: '#0F172A', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#334155' },
  tagText: { color: '#CBD5E1', fontSize: 12, fontWeight: '600' },
  skillPill: { backgroundColor: '#06B6D4_20', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#06B6D4' },
  skillText: { color: '#06B6D4', fontSize: 12, fontWeight: '700' },
  cvRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#334155' },
  cvText: { color: '#CBD5E1', fontSize: 12 },
  editBtn: { backgroundColor: '#1E293B', borderRadius: 14, paddingVertical: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#334155', marginBottom: 10 },
  editBtnText: { color: '#06B6D4', fontWeight: '800', fontSize: 14 },
  logoutBtn: { backgroundColor: '#1E293B', borderRadius: 14, paddingVertical: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#F43F5E_40' },
  logoutBtnText: { color: '#F43F5E', fontWeight: '800', fontSize: 14 },
});
