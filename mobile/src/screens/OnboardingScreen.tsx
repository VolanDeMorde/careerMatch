import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, Alert } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { LocalSession, UserProfile, ExperienceLevel, RemotePreference } from '../types/job';
import { parseCvFile } from '../api/careermatchApi';
import { setStoredProfile } from '../storage/storage';

type OnboardingScreenProps = {
  session: LocalSession;
  initialProfile?: UserProfile | null;
  onCompleted: (profile: UserProfile) => void;
  onCancel?: () => void;
};

export const OnboardingScreen = ({ session, initialProfile, onCompleted, onCancel }: OnboardingScreenProps) => {
  const [fullName, setFullName] = useState(initialProfile?.fullName ?? session.name);
  const [headline, setHeadline] = useState(initialProfile?.headline ?? '');
  const [rolesInput, setRolesInput] = useState(initialProfile?.preferredRoles.join(', ') ?? 'Software Engineer, Full Stack Developer');
  const [skillsInput, setSkillsInput] = useState(initialProfile?.skills.join(', ') ?? 'TypeScript, React, Node.js, Python');
  const [locationsInput, setLocationsInput] = useState(initialProfile?.preferredLocations.join(', ') ?? 'Remote, San Francisco');
  const [salaryMin, setSalaryMin] = useState(String(initialProfile?.salaryMin ?? 90000));
  const [salaryMax, setSalaryMax] = useState(String(initialProfile?.salaryMax ?? 160000));
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(initialProfile?.experienceLevel ?? 'mid');
  const [remotePreference, setRemotePreference] = useState<RemotePreference>(initialProfile?.remotePreference ?? 'flexible');
  const [cvFileName, setCvFileName] = useState(initialProfile?.cvFileName ?? '');
  const [isParsingCv, setIsParsingCv] = useState(false);
  const [cvNotice, setCvNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handlePickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        setCvFileName(asset.name);
        setIsParsingCv(true);
        setCvNotice('Analyzing resume text...');

        try {
          const parsed = await parseCvFile(asset.uri, asset.name, asset.mimeType || 'application/pdf');
          if (parsed.success) {
            if (parsed.extractedSkills.length > 0) {
              const existing = skillsInput.split(',').map(s => s.trim()).filter(Boolean);
              const combined = Array.from(new Set([...existing, ...parsed.extractedSkills]));
              setSkillsInput(combined.join(', '));
            }
            if (parsed.extractedRoles.length > 0) {
              const existing = rolesInput.split(',').map(r => r.trim()).filter(Boolean);
              const combined = Array.from(new Set([...existing, ...parsed.extractedRoles]));
              setRolesInput(combined.join(', '));
            }
            if (parsed.suggestedHeadline && !headline) {
              setHeadline(parsed.suggestedHeadline);
            }
            setCvNotice(`✨ Resume Analyzed! Auto-filled ${parsed.extractedSkills.length} skills.`);
          }
        } catch (err) {
          setCvNotice('CV attached successfully.');
        } finally {
          setIsParsingCv(false);
        }
      }
    } catch (err) {
      Alert.alert('Error', 'Failed to pick CV document.');
    }
  };

  const handleSubmit = async () => {
    setErrorMsg('');

    const roles = rolesInput.split(',').map(r => r.trim()).filter(Boolean);
    const skills = skillsInput.split(',').map(s => s.trim()).filter(Boolean);
    const locations = locationsInput.split(',').map(l => l.trim()).filter(Boolean);

    if (!fullName.trim()) {
      setErrorMsg('Full name is required.');
      return;
    }
    if (roles.length === 0 || skills.length === 0 || locations.length === 0) {
      setErrorMsg('Please enter preferred roles, skills, and locations.');
      return;
    }

    const profile: UserProfile = {
      fullName: fullName.trim(),
      headline: headline.trim() || roles[0],
      preferredRoles: roles,
      skills,
      preferredLocations: locations,
      salaryMin: Number(salaryMin) || 80000,
      salaryMax: Number(salaryMax) || 150000,
      experienceLevel,
      remotePreference,
      cvFileName: cvFileName || undefined,
      cvUploadedAt: cvFileName ? new Date().toISOString() : undefined,
    };

    await setStoredProfile(session.userId, profile);
    onCompleted(profile);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <Text style={styles.title}>Career Profile Setup</Text>
      <Text style={styles.subtitle}>Set your target roles, skills, and CV to power recommendations.</Text>

      <View style={styles.card}>
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Full Name</Text>
          <TextInput style={styles.input} value={fullName} onChangeText={setFullName} placeholder="Alex Morgan" placeholderTextColor="#64748B" />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Headline / Title</Text>
          <TextInput style={styles.input} value={headline} onChangeText={setHeadline} placeholder="Senior Full Stack Engineer" placeholderTextColor="#64748B" />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Target Roles (comma-separated)</Text>
          <TextInput style={styles.input} value={rolesInput} onChangeText={setRolesInput} placeholder="Software Engineer, Full Stack" placeholderTextColor="#64748B" />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Skills & Tech (comma-separated)</Text>
          <TextInput style={styles.input} value={skillsInput} onChangeText={setSkillsInput} placeholder="React, TypeScript, Node.js, Python" placeholderTextColor="#64748B" />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Preferred Locations</Text>
          <TextInput style={styles.input} value={locationsInput} onChangeText={setLocationsInput} placeholder="Remote, San Francisco, New York" placeholderTextColor="#64748B" />
        </View>

        <View style={styles.row}>
          <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
            <Text style={styles.label}>Min Salary ($)</Text>
            <TextInput style={styles.input} keyboardType="numeric" value={salaryMin} onChangeText={setSalaryMin} placeholder="90000" placeholderTextColor="#64748B" />
          </View>
          <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
            <Text style={styles.label}>Max Salary ($)</Text>
            <TextInput style={styles.input} keyboardType="numeric" value={salaryMax} onChangeText={setSalaryMax} placeholder="170000" placeholderTextColor="#64748B" />
          </View>
        </View>

        <View style={styles.cvBox}>
          <Text style={styles.label}>Upload CV / Resume (PDF or DOC)</Text>
          <TouchableOpacity style={styles.uploadBtn} onPress={handlePickDocument} disabled={isParsingCv}>
            <Text style={styles.uploadBtnText}>{cvFileName ? `Replace: ${cvFileName}` : 'Choose PDF / DOC file'}</Text>
          </TouchableOpacity>
          {isParsingCv && (
            <View style={styles.parsingRow}>
              <ActivityIndicator size="small" color="#06B6D4" />
              <Text style={styles.parsingText}>Analyzing resume text...</Text>
            </View>
          )}
          {!!cvNotice && !isParsingCv && <Text style={styles.noticeText}>{cvNotice}</Text>}
        </View>

        {!!errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

        <View style={styles.btnRow}>
          <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit}>
            <Text style={styles.submitBtnText}>Save Profile & Continue</Text>
          </TouchableOpacity>
          {onCancel && (
            <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A' },
  scroll: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 24, fontWeight: '900', color: '#FFFFFF', textAlign: 'center', marginTop: 10 },
  subtitle: { fontSize: 13, color: '#94A3B8', textAlign: 'center', marginTop: 4, marginBottom: 20 },
  card: { backgroundColor: '#1E293B', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: '#334155' },
  inputGroup: { marginBottom: 14 },
  row: { flexDirection: 'row' },
  label: { fontSize: 12, fontWeight: '700', color: '#CBD5E1', marginBottom: 6 },
  input: { backgroundColor: '#0F172A', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, color: '#FFFFFF', fontSize: 14, borderWidth: 1, borderColor: '#334155' },
  cvBox: { backgroundColor: '#0F172A', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#334155', marginBottom: 16 },
  uploadBtn: { backgroundColor: '#334155', borderRadius: 10, paddingVertical: 10, alignItems: 'center', marginTop: 4 },
  uploadBtnText: { color: '#06B6D4', fontWeight: '700', fontSize: 13 },
  parsingRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 },
  parsingText: { color: '#06B6D4', fontSize: 12 },
  noticeText: { color: '#34D399', fontSize: 12, fontWeight: '700', marginTop: 6 },
  errorText: { color: '#F43F5E', fontSize: 12, marginBottom: 12, textAlign: 'center' },
  btnRow: { gap: 10, marginTop: 10 },
  submitBtn: { backgroundColor: '#06B6D4', borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  cancelBtn: { backgroundColor: '#334155', borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  cancelBtnText: { color: '#CBD5E1', fontSize: 14, fontWeight: '700' },
});
