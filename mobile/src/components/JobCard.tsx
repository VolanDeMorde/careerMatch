import React from 'react';
import { View, Text, Image, StyleSheet, Dimensions } from 'react-native';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  interpolate,
  runOnJS,
  SharedValue,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { MapPin } from 'lucide-react-native';
import { Job, SwipeDirection } from '../types/job';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.3;

const getCompanyInitials = (company?: string): string => {
  if (!company) return 'CM';
  const words = company.trim().split(/\s+/);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return company.substring(0, 2).toUpperCase();
};

const getCategoryPalette = (title = '', skills: string[] = []): readonly [string, string, string] => {
  const text = (title + ' ' + skills.join(' ')).toLowerCase();
  if (text.includes('design') || text.includes('ux') || text.includes('ui') || text.includes('figma')) {
    return ['#2E1065', '#9333EA', '#DB2777'] as const; // Purple Magenta Velvet
  }
  if (text.includes('product') || text.includes('manager') || text.includes('growth') || text.includes('marketing')) {
    return ['#064E3B', '#10B981', '#06B6D4'] as const; // Emerald Cyber Teal
  }
  if (text.includes('data') || text.includes('ai') || text.includes('machine') || text.includes('analytics')) {
    return ['#1E1B4B', '#6366F1', '#8B5CF6'] as const; // Cosmic Indigo Nebula
  }
  return ['#0F172A', '#0EA5E9', '#2563EB'] as const; // Deep Cyber Blue
};

interface JobCardProps {
  job: Job;
  index: number;
  isFrontCard: boolean;
  onSwipe: (direction: SwipeDirection, job: Job) => void;
  externalTranslateX?: SharedValue<number>;
}

export const JobCard: React.FC<JobCardProps> = ({
  job,
  index,
  isFrontCard,
  onSwipe,
  externalTranslateX,
}) => {
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const categoryPalette = getCategoryPalette(job.title, job.skills);
  const companyInitials = getCompanyInitials(job.company);
  const hasImage = Boolean(job.imageUrl && job.imageUrl.trim() !== '');

  const handleSwipeComplete = (direction: SwipeDirection) => {
    onSwipe(direction, job);
  };

  const gesture = Gesture.Pan()
    .enabled(isFrontCard)
    .onUpdate((event) => {
      translateX.value = event.translationX;
      translateY.value = event.translationY * 0.4;
      if (externalTranslateX) {
        externalTranslateX.value = event.translationX;
      }
    })
    .onEnd((event) => {
      if (Math.abs(event.translationX) > SWIPE_THRESHOLD) {
        const direction: SwipeDirection = event.translationX > 0 ? 'right' : 'left';
        const targetX = event.translationX > 0 ? SCREEN_WIDTH * 1.5 : -SCREEN_WIDTH * 1.5;

        translateX.value = withTiming(
          targetX,
          { duration: 250 },
          () => {
            runOnJS(handleSwipeComplete)(direction);
          }
        );
      } else {
        translateX.value = withSpring(0, { damping: 18, stiffness: 200 });
        translateY.value = withSpring(0, { damping: 18, stiffness: 200 });
        if (externalTranslateX) {
          externalTranslateX.value = withSpring(0);
        }
      }
    });

  const animatedStyle = useAnimatedStyle(() => {
    if (!isFrontCard) {
      return {
        transform: [
          { scale: 0.95 },
          { translateY: 12 },
        ],
        opacity: 0.9,
      };
    }

    const rotate = interpolate(
      translateX.value,
      [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
      [-15, 0, 15]
    );

    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotate: `${rotate}deg` },
      ],
    };
  });

  const likeOpacityStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      translateX.value,
      [10, SWIPE_THRESHOLD],
      [0, 1],
      'clamp'
    );
    return { opacity };
  });

  const nopeOpacityStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      translateX.value,
      [-SWIPE_THRESHOLD, -10],
      [1, 0],
      'clamp'
    );
    return { opacity };
  });

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[
          styles.cardContainer,
          { zIndex: 10 - index },
          animatedStyle,
        ]}
      >
        {hasImage ? (
          <Image
            source={{ uri: job.imageUrl }}
            style={styles.cardImage}
            resizeMode="cover"
          />
        ) : (
          <LinearGradient
            colors={categoryPalette}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cardImage}
          >
            <View style={styles.monogramContainer}>
              <View style={styles.monogramBadge}>
                <Text style={styles.monogramText}>{companyInitials}</Text>
              </View>
            </View>
          </LinearGradient>
        )}

        <LinearGradient
          colors={['rgba(15, 23, 42, 0.1)', 'rgba(15, 23, 42, 0.65)', 'rgba(15, 23, 42, 0.98)']}
          style={styles.gradientOverlay}
        />

        {isFrontCard && (
          <>
            <Animated.View style={[styles.stampContainer, styles.likeStamp, likeOpacityStyle]}>
              <Text style={styles.likeText}>LIKE</Text>
            </Animated.View>

            <Animated.View style={[styles.stampContainer, styles.nopeStamp, nopeOpacityStyle]}>
              <Text style={styles.nopeText}>NOPE</Text>
            </Animated.View>
          </>
        )}

        <View style={styles.contentContainer}>
          <View style={styles.badgeRow}>
            <View style={styles.hiringBadge}>
              <Text style={styles.hiringText}>HIRING</Text>
            </View>
            <View style={styles.salaryBadge}>
              <Text style={styles.salaryText}>{job.salary}</Text>
            </View>
          </View>

          <Text style={styles.titleText} numberOfLines={2}>
            {job.title}
          </Text>

          <View style={styles.locationRow}>
            <Text style={styles.companyText}>{job.company}</Text>
            <Text style={styles.dotSeparator}>•</Text>
            <MapPin size={14} color="#CBD5E1" style={styles.pinIcon} />
            <Text style={styles.locationText}>{job.location}</Text>
          </View>

          {job.insights && (
            <View style={styles.insightRow}>
              <Text style={[styles.insightChip, job.insights.remoteScope === 'global' && job.insights.workplace === 'remote' ? styles.chipGood : styles.chipPlain]}>
                {job.insights.label}
              </Text>
              {job.insights.salary && <Text style={[styles.insightChip, styles.chipGood]}>💰 {job.insights.salary.text}</Text>}
              {job.insights.visa === 'yes' && <Text style={[styles.insightChip, styles.chipVisa]}>✈️ Sponsors visa</Text>}
              {job.insights.visa === 'no' && <Text style={[styles.insightChip, styles.chipPlain]}>No visa sponsorship</Text>}
              {job.insights.nomadFriendly && <Text style={[styles.insightChip, styles.chipGood]}>🧳 Nomad-friendly</Text>}
            </View>
          )}

          <Text style={styles.bioText} numberOfLines={3}>
            "{job.bio}"
          </Text>

          <View style={styles.skillsRow}>
            {job.skills.map((skill) => (
              <View key={skill} style={styles.skillPill}>
                <Text style={styles.skillText}>{skill}</Text>
              </View>
            ))}
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    position: 'absolute',
    width: SCREEN_WIDTH - 32,
    height: SCREEN_HEIGHT * 0.68,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 8,
  },
  cardImage: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  gradientOverlay: {
    ...StyleSheet.absoluteFill,
  },
  stampContainer: {
    position: 'absolute',
    top: 40,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderWidth: 3,
    borderRadius: 12,
    zIndex: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
  },
  likeStamp: {
    right: 24,
    borderColor: '#34D399',
    transform: [{ rotate: '15deg' }],
  },
  nopeStamp: {
    left: 24,
    borderColor: '#F87171',
    transform: [{ rotate: '-15deg' }],
  },
  likeText: {
    color: '#34D399',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 2,
  },
  nopeText: {
    color: '#F87171',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 2,
  },
  contentContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 24,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  hiringBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
  },
  hiringText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  salaryBadge: {
    backgroundColor: '#10B981',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
  },
  salaryText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  titleText: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 34,
    marginBottom: 6,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  companyText: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
  },
  dotSeparator: {
    color: '#94A3B8',
    marginHorizontal: 8,
    fontSize: 14,
  },
  pinIcon: {
    marginRight: 4,
  },
  locationText: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '500',
  },
  insightRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  insightChip: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
  },
  chipGood: { backgroundColor: '#064E3B', color: '#A7F3D0' },
  chipPlain: { backgroundColor: '#1E293B', color: '#E2E8F0' },
  chipVisa: { backgroundColor: '#3B0764', color: '#DDD6FE' },
  bioText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontStyle: 'italic',
    lineHeight: 18,
    marginBottom: 16,
    opacity: 0.9,
  },
  skillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  skillPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  skillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  monogramContainer: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  monogramBadge: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  monogramText: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: 2,
  },
});
