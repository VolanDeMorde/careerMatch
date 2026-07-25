import React, { useState, useEffect } from 'react';
import { SafeAreaView, StyleSheet, StatusBar, ActivityIndicator, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { LocalSession, UserProfile } from './src/types/job';
import { getStoredSession, setStoredSession, getStoredProfile } from './src/storage/storage';
import { AuthScreen } from './src/screens/AuthScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { TabNavigator } from './src/navigation/TabNavigator';

export default function App() {
  const [session, setSession] = useState<LocalSession | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const storedSess = await getStoredSession();
        if (storedSess) {
          setSession(storedSess);
          const storedProf = await getStoredProfile(storedSess.userId);
          setProfile(storedProf);
        }
      } catch (err) {
        console.error('Failed to load session/profile on mobile startup:', err);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const handleAuthenticated = async (newSession: LocalSession) => {
    setSession(newSession);
    const existingProf = await getStoredProfile(newSession.userId);
    setProfile(existingProf);
  };

  const handleLogout = async () => {
    await setStoredSession(null);
    setSession(null);
    setProfile(null);
    setIsEditingProfile(false);
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#06B6D4" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />

      {!session ? (
        <AuthScreen onAuthenticated={handleAuthenticated} />
      ) : !profile || isEditingProfile ? (
        <OnboardingScreen
          session={session}
          initialProfile={profile}
          onCompleted={(updatedProfile) => {
            setProfile(updatedProfile);
            setIsEditingProfile(false);
          }}
          onCancel={profile ? () => setIsEditingProfile(false) : undefined}
        />
      ) : (
        <NavigationContainer>
          <TabNavigator
            session={session}
            profile={profile}
            onEditProfile={() => setIsEditingProfile(true)}
            onLogout={handleLogout}
          />
        </NavigationContainer>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0F172A',
  },
});
