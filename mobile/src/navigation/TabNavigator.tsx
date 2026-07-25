import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Layers, Bookmark, UserRound } from 'lucide-react-native';
import { LocalSession, UserProfile } from '../types/job';
import { SwipeScreen } from '../screens/SwipeScreen';
import { SavedJobsScreen } from '../screens/SavedJobsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';

type TabNavigatorProps = {
  session: LocalSession;
  profile: UserProfile;
  onEditProfile: () => void;
  onLogout: () => void;
};

const Tab = createBottomTabNavigator();

export const TabNavigator = ({ session, profile, onEditProfile, onLogout }: TabNavigatorProps) => {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#0F172A',
          borderTopColor: '#1E293B',
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: '#06B6D4',
        tabBarInactiveTintColor: '#64748B',
      }}
    >
      <Tab.Screen
        name="Swipe"
        options={{
          tabBarLabel: 'Swipe',
          tabBarIcon: ({ color, size }) => <Layers size={size} color={color} />,
        }}
      >
        {() => <SwipeScreen session={session} profile={profile} />}
      </Tab.Screen>

      <Tab.Screen
        name="Saved"
        options={{
          tabBarLabel: 'Saved Jobs',
          tabBarIcon: ({ color, size }) => <Bookmark size={size} color={color} />,
        }}
      >
        {() => <SavedJobsScreen session={session} />}
      </Tab.Screen>

      <Tab.Screen
        name="Profile"
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, size }) => <UserRound size={size} color={color} />,
        }}
      >
        {() => (
          <ProfileScreen
            session={session}
            profile={profile}
            onEditProfile={onEditProfile}
            onLogout={onLogout}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
};
