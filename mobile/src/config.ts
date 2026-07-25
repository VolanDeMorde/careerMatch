import { Platform } from 'react-native';

const envUrl = process.env.EXPO_PUBLIC_API_URL;

// If EXPO_PUBLIC_API_URL is explicitly set, use it.
// Otherwise: Android emulator uses 10.0.2.2; iOS/web defaults to localhost.
export const API_BASE_URL =
  envUrl || (Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000');
