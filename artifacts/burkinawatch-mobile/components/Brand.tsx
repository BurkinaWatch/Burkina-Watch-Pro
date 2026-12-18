import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useColors } from '@/hooks/useColors';

const logo = require('../assets/images/icon.png');

export function BrandHeader({
  title,
  subtitle,
  showBack = false,
}: {
  title?: string;
  subtitle?: string;
  showBack?: boolean;
}) {
  const colors = useColors();
  const router = useRouter();

  return (
    <View style={[styles.header, { borderBottomColor: colors.border }]}>
      <View style={styles.brandRow}>
        {showBack ? (
          <Pressable
            accessibilityLabel="Retour"
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => router.back()}
            style={styles.iconButton}
            testID="button-back"
          >
            <Feather name="arrow-left" size={22} color={colors.foreground} />
          </Pressable>
        ) : null}
        <Image source={logo} resizeMode="contain" style={styles.logo} accessibilityLabel="Logo BurkinaWatch" />
        <View style={styles.heading}>
          <Text style={[styles.brandName, { color: colors.foreground }]} numberOfLines={1}>
            BurkinaWatch
          </Text>
          {title ? (
            <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>
              {title}
            </Text>
          ) : null}
          {subtitle ? (
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  action,
  onAction,
}: {
  eyebrow?: string;
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.sectionHeading}>
      <View style={styles.sectionCopy}>
        {eyebrow ? (
          <Text style={[styles.eyebrow, { color: colors.primary }]}>
            {eyebrow}
          </Text>
        ) : null}
        <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
          {title}
        </Text>
      </View>
      {action && onAction ? (
        <Pressable
          accessibilityLabel={action}
          accessibilityRole="button"
          onPress={onAction}
          style={({ pressed }) => [styles.actionHit, pressed && styles.pressed]}
          testID="button-section-action"
        >
          <Text style={[styles.action, { color: colors.primary }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 17,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  brandRow: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 48 },
  logo: { height: 42, width: 60 },
  heading: { flex: 1 },
  brandName: { fontFamily: 'Inter_700Bold', fontSize: 18, letterSpacing: -0.45 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 17, marginTop: 3 },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, marginTop: 4 },
  iconButton: { alignItems: 'center', height: 48, justifyContent: 'center', width: 44 },
  sectionHeading: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  sectionCopy: { flex: 1 },
  eyebrow: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.4, textTransform: 'uppercase' },
  sectionTitle: { fontFamily: 'Inter_700Bold', fontSize: 22, letterSpacing: -0.6, lineHeight: 28, marginTop: 5 },
  action: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  actionHit: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 8 },
  pressed: { opacity: 0.68, transform: [{ scale: 0.98 }] },
});