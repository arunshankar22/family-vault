import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/theme';
import { fonts, radius, space, touch, type } from '../theme/tokens';

export type IconName = ComponentProps<typeof MaterialIcons>['name'];

export function Icon({ name, size = 22, color }: { name: string; size?: number; color?: string }) {
  const { colors } = useTheme();
  return <MaterialIcons name={name as IconName} size={size} color={color ?? colors.brandPrimary} accessible={false} />;
}

export function T({
  variant = 'body',
  muted,
  color,
  style,
  children,
  ...rest
}: {
  variant?: keyof typeof type;
  muted?: boolean;
  color?: string;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  accessibilityRole?: 'header' | 'text' | 'link';
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Text
      {...rest}
      maxFontSizeMultiplier={2}
      style={[type[variant], { color: color ?? (muted ? colors.inkSecondary : colors.inkPrimary) }, style]}
    >
      {children}
    </Text>
  );
}

/** Scrollable page with the 20 px side margin; optional bottom padding for the tab bar. */
export function Screen({
  children,
  padTop = true,
  refreshControl,
}: {
  children: ReactNode;
  padTop?: boolean;
  refreshControl?: ComponentProps<typeof ScrollView>['refreshControl'];
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{
        paddingHorizontal: space.page,
        paddingTop: padTop ? insets.top + space.xl : space.lg,
        paddingBottom: insets.bottom + space.xxxl,
        gap: space.xl,
      }}
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView>
  );
}

/** Inner-screen header: back arrow top-left, title always visible. */
export function Header({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.headerRow}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={8}
        style={[styles.iconButton, { backgroundColor: colors.surface, borderColor: colors.hairline }]}
      >
        <Icon name="arrow-back" color={colors.inkPrimary} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <T variant="title" accessibilityRole="header">
          {title}
        </T>
        {subtitle ? (
          <T variant="caption" muted>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style, muted }: { children: ReactNode; style?: StyleProp<ViewStyle>; muted?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        muted
          ? { backgroundColor: colors.surfaceMuted, borderColor: 'transparent' }
          : { backgroundColor: colors.surface, borderColor: colors.hairline },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: string;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const bg = variant === 'primary' ? colors.brandPrimary : variant === 'danger' ? colors.dangerSoft : colors.secondaryBg;
  const fg = variant === 'primary' ? colors.onBrandPrimary : variant === 'danger' ? colors.danger : colors.inkPrimary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed && variant === 'primary' ? colors.brandHover : bg, opacity: disabled ? 0.5 : 1 },
        variant === 'secondary' && colors.secondaryBorder !== 'transparent' ? { borderWidth: 1, borderColor: colors.secondaryBorder } : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon && variant !== 'primary' ? <Icon name={icon} size={18} color={variant === 'danger' ? fg : colors.brandPrimary} /> : null}
          <Text maxFontSizeMultiplier={1.6} style={[type.label, { fontFamily: fonts.bodySemiBold, color: fg, flexShrink: 1, textAlign: 'center' }]}>
            {label}
          </Text>
          {icon && variant === 'primary' ? <Icon name={icon} size={18} color={fg} /> : null}
        </>
      )}
    </Pressable>
  );
}

export function Pill({ label, tone = 'brand', icon }: { label: string; tone?: 'brand' | 'solid' | 'gold' | 'muted' | 'success' | 'warning'; icon?: string }) {
  const { colors } = useTheme();
  const map = {
    brand: [colors.surfaceMuted, colors.brandPrimary],
    solid: [colors.brandPrimary, colors.onBrandPrimary],
    gold: [colors.brandGold, colors.onGoldStrong],
    muted: [colors.surfaceMuted, colors.inkSecondary],
    success: [colors.successSoft, colors.success],
    warning: [colors.warningSoft, colors.warning],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={14} color={fg} /> : null}
      <Text maxFontSizeMultiplier={1.6} style={[type.caption, { fontFamily: fonts.bodyMedium, color: fg, flexShrink: 1 }]}>
        {label}
      </Text>
    </View>
  );
}

/** Row inside a grouped list card. */
export function ListRow({
  icon,
  title,
  subtitle,
  onPress,
  right,
  iconColor,
}: {
  icon?: string;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  iconColor?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }]}
    >
      {icon ? <Icon name={icon} color={iconColor} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="rowTitle" numberOfLines={2}>
          {title}
        </T>
        {subtitle ? (
          <T variant="caption" muted numberOfLines={2}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-right" size={20} color={colors.inkSecondary} /> : null)}
    </Pressable>
  );
}

export function ListGroup({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const items = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <View style={[styles.card, styles.group, { backgroundColor: colors.surface, borderColor: colors.hairline }]}>
      {items.map((child, i) => (
        <View key={i} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.hairline } : null}>
          {child}
        </View>
      ))}
    </View>
  );
}

export function SectionTitle({ title, trailing }: { title: string; trailing?: string }) {
  return (
    <View style={styles.sectionTitle}>
      <T variant="section" accessibilityRole="header" style={{ flexShrink: 1 }}>
        {title}
      </T>
      {trailing ? (
        <T variant="caption" muted>
          {trailing}
        </T>
      ) : null}
    </View>
  );
}

/** The Keeper's plain-language note, in the soft gold card. */
export function NoteToFamily({ from, text }: { from: string; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.brandGoldSoft, borderColor: 'transparent', gap: space.sm }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="format-quote" color={colors.onBrandGold} />
        <T variant="label" color={colors.onBrandGold} style={{ flex: 1 }}>
          {from}&apos;s note to family
        </T>
      </View>
      <T variant="bodyLarge" color={colors.onBrandGold}>
        {text}
      </T>
    </View>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const { colors } = useTheme();
  // Plain text fields wrap and grow instead of running past the box edge (a long
  // value or placeholder on iOS spilled out of single-line inputs). Return still
  // finishes the field unless the screen asked for a real multi-line box.
  // Passwords and number/phone keyboards stay single-line, as iOS needs.
  const paragraph = props.multiline === true;
  const wraps = paragraph || (props.multiline !== false && !props.secureTextEntry && !props.keyboardType);
  return (
    <View style={{ gap: space.sm }}>
      <T variant="label">{label}</T>
      <TextInput
        placeholderTextColor={colors.inkSecondary}
        maxFontSizeMultiplier={2}
        submitBehavior={paragraph ? 'newline' : 'blurAndSubmit'}
        returnKeyType={paragraph ? undefined : 'done'}
        {...props}
        multiline={wraps}
        scrollEnabled={wraps ? false : props.scrollEnabled}
        style={[
          // lineHeight is left off on purpose: iOS misplaces text in inputs that set it.
          { fontFamily: type.body.fontFamily, fontSize: type.body.fontSize },
          styles.input,
          wraps ? styles.inputWraps : styles.inputSingle,
          { color: colors.inkPrimary, backgroundColor: colors.surface, borderColor: colors.inputBorder },
          paragraph && { minHeight: 96 },
          props.style,
        ]}
      />
      {hint ? (
        <T variant="caption" muted>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

/** Pick one of a few words. Opens in place, so it works the same on iPhone and Android. */
export function SelectField({ label, hint, value, options, onChange }: { label: string; hint?: string; value: string; options: string[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const { colors } = useTheme();
  // A value saved earlier or read from a scan stays choosable even if it is not on the list.
  const all = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <View style={{ gap: space.sm }}>
      <T variant="label">{label}</T>
      <View style={{ borderWidth: 1, borderRadius: 12, borderColor: colors.inputBorder, backgroundColor: colors.surface, overflow: 'hidden' }}>
        <Pressable
          onPress={() => setOpen(!open)}
          accessibilityRole="button"
          accessibilityLabel={`${label}. ${value || 'Not chosen'}`}
          accessibilityState={{ expanded: open }}
          style={{ minHeight: touch.min, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm }}
        >
          <T variant="body" color={value ? colors.inkPrimary : colors.inkSecondary} style={{ flex: 1 }}>
            {value || 'Choose one'}
          </T>
          <Icon name={open ? 'expand-less' : 'expand-more'} color={colors.inkSecondary} />
        </Pressable>
        {open
          ? all.map((o) => (
              <Pressable
                key={o}
                onPress={() => {
                  onChange(o === value ? '' : o);
                  setOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: o === value }}
                style={{ minHeight: touch.min, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderTopWidth: 1, borderTopColor: colors.hairline }}
              >
                <T variant="body" style={{ flex: 1 }}>
                  {o}
                </T>
                {o === value ? <Icon name="check" size={20} /> : null}
              </Pressable>
            ))
          : null}
      </View>
      {hint ? (
        <T variant="caption" muted>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

/** A password or PIN: covered until tapped, with a clear Show / Hide action. Nothing of it shows while covered. */
export function SecretValue({ value, masked = '••••••••' }: { value: string; masked?: string }) {
  const [shown, setShown] = useState(false);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => setShown((s) => !s)}
      accessibilityRole="button"
      accessibilityLabel={shown ? `${value}. Hide` : 'Hidden. Show'}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.min }}
    >
      <T variant="rowTitle" style={{ fontVariant: ['tabular-nums'], flexShrink: 1 }}>
        {shown ? value : masked}
      </T>
      <Icon name={shown ? 'visibility-off' : 'visibility'} size={18} />
      <T variant="label" color={colors.brandPrimary}>
        {shown ? 'Hide' : 'Show'}
      </T>
    </Pressable>
  );
}

export function Banner({ text, tone = 'muted', icon = 'info-outline' }: { text: string; tone?: 'muted' | 'gold' | 'danger'; icon?: string }) {
  const { colors } = useTheme();
  const [bg, fg] =
    tone === 'gold' ? [colors.brandGoldSoft, colors.onBrandGold] : tone === 'danger' ? [colors.dangerSoft, colors.danger] : [colors.surfaceMuted, colors.inkSecondary];
  return (
    <View style={[styles.banner, { backgroundColor: bg }]} accessibilityRole="text">
      <Icon name={icon} size={18} color={fg} />
      <T variant="caption" color={fg} style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  );
}

/** A small lock line under a sensitive field: what happens to it, in plain words. */
export function LockNote({ text = 'Encrypted on this phone before it is saved. Only you and your nominated contacts can open it.' }: { text?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'center' }} accessibilityRole="text">
      <Icon name="lock" size={14} color={colors.brandPrimary} />
      <T variant="caption" color={colors.inkSecondary} style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  const { colors } = useTheme();
  if (!error) return null;
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }} accessibilityLiveRegion="polite">
      <Icon name="error-outline" size={18} color={colors.danger} />
      <T variant="caption" color={colors.danger} style={{ flex: 1 }}>
        {error}
      </T>
    </View>
  );
}

export const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  iconButton: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.button,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { borderRadius: radius.card, borderWidth: 1, padding: space.page },
  group: { padding: 0, overflow: 'hidden' },
  button: {
    minHeight: touch.button,
    borderRadius: radius.button,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: space.xs,
    borderRadius: radius.button,
  },
  row: {
    minHeight: 64,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  sectionTitle: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md },
  input: { minHeight: touch.min, borderWidth: 1, borderRadius: 12, paddingHorizontal: space.lg },
  inputSingle: { paddingVertical: 0 },
  inputWraps: { paddingTop: 14, paddingBottom: 14, textAlignVertical: 'top' },
  banner: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.card, alignItems: 'flex-start' },
});

/** Radio or checkbox row in a card, from the share and emergency designs. */
export function Choice({
  title,
  subtitle,
  icon,
  selected,
  onPress,
  kind = 'radio',
  tag,
}: {
  title: string;
  subtitle?: string;
  /** A short label under the title, such as "Suggested". */
  tag?: string;
  icon?: string;
  selected: boolean;
  onPress: () => void;
  kind?: 'radio' | 'checkbox';
}) {
  const { colors } = useTheme();
  const mark =
    kind === 'radio'
      ? selected
        ? 'radio-button-checked'
        : 'radio-button-unchecked'
      : selected
        ? 'check-box'
        : 'check-box-outline-blank';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={kind}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={[title, tag, subtitle].filter(Boolean).join('. ')}
      style={{
        flexDirection: 'row',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.card,
        borderWidth: selected ? 2 : 1,
        margin: selected ? 0 : 1, // the thicker border does not move the rows
        borderColor: selected ? colors.brandPrimary : colors.hairline,
        backgroundColor: colors.surface,
        alignItems: 'center',
      }}
    >
      {icon ? <Icon name={icon} color={colors.brandPrimary} /> : null}
      <View style={{ flex: 1 }}>
        <T variant="rowTitle">{title}</T>
        {tag ? (
          <View style={{ marginVertical: space.xs }}>
            <Pill label={tag} tone="solid" />
          </View>
        ) : null}
        {subtitle ? (
          <T variant="caption" muted>
            {subtitle}
          </T>
        ) : null}
      </View>
      <Icon name={mark} color={selected ? colors.brandPrimary : colors.inkSecondary} />
    </Pressable>
  );
}

/** Two or three options side by side, like "Outside family | Within family". */
export function Segmented<V extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: V; label: string }>;
  value: V;
  onChange: (v: V) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.button + 2, padding: 4, gap: 4 }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{
              flex: 1,
              minHeight: 44,
              paddingHorizontal: space.xs,
              borderRadius: radius.button,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? colors.surface : 'transparent',
            }}
          >
            <T variant="label" color={on ? colors.brandPrimary : colors.inkSecondary} style={{ textAlign: 'center' }}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Search box. Searching happens on this phone over unlocked records; nothing typed here leaves the phone. */
export function SearchBar({
  value,
  onChangeText,
  placeholder = 'Search',
  autoFocus,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        minHeight: 48,
        paddingHorizontal: space.md,
        borderRadius: radius.button,
        borderWidth: 1,
        borderColor: colors.hairline,
        backgroundColor: colors.surface,
      }}
    >
      <Icon name="search" size={20} color={colors.inkSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkSecondary}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="never"
        accessibilityLabel={placeholder}
        maxFontSizeMultiplier={2}
        style={[type.body, { flex: 1, color: colors.inkPrimary, paddingVertical: space.sm }]}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8}>
          <Icon name="close" size={20} color={colors.inkSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}
