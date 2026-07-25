import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { X, Heart, RotateCcw } from 'lucide-react-native';

interface ActionButtonsProps {
  onPass: () => void;
  onLike: () => void;
  onReset?: () => void;
  disabled?: boolean;
}

export const ActionButtons: React.FC<ActionButtonsProps> = ({
  onPass,
  onLike,
  onReset,
  disabled = false,
}) => {
  return (
    <View style={styles.container}>
      {onReset && (
        <TouchableOpacity
          style={[styles.smallButton, disabled && styles.disabledButton]}
          onPress={onReset}
          disabled={disabled}
          activeOpacity={0.7}
        >
          <RotateCcw size={20} color="#64748B" />
        </TouchableOpacity>
      )}

      <TouchableOpacity
        style={[styles.largeButton, styles.passButton, disabled && styles.disabledButton]}
        onPress={onPass}
        disabled={disabled}
        activeOpacity={0.7}
      >
        <X size={30} color="#EF4444" strokeWidth={3} />
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.largeButton, styles.likeButton, disabled && styles.disabledButton]}
        onPress={onLike}
        disabled={disabled}
        activeOpacity={0.7}
      >
        <Heart size={30} color="#10B981" fill="#10B981" />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingVertical: 16,
  },
  largeButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 5,
    borderWidth: 1,
  },
  smallButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  passButton: {
    borderColor: '#F87171',
  },
  likeButton: {
    borderColor: '#34D399',
  },
  disabledButton: {
    opacity: 0.4,
  },
});
