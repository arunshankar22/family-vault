import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Tabs } from 'expo-router';
import { useTheme } from '../../theme/theme';
import { fonts } from '../../theme/tokens';

/** Bottom tab bar: Home, Family, Add (centre, prominent), Settings. */
export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.inkSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.hairline, minHeight: 64 },
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 12 },
        sceneStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Tabs.Screen name="home" options={{ title: 'Home', tabBarIcon: ({ color }) => <MaterialIcons name="home" size={24} color={color as string} /> }} />
      <Tabs.Screen name="family" options={{ title: 'Family', tabBarIcon: ({ color }) => <MaterialIcons name="group" size={24} color={color as string} /> }} />
      <Tabs.Screen
        name="add"
        options={{
          title: 'Add',
          tabBarIcon: ({ color, focused }) => (
            <MaterialIcons name="add-circle" size={34} color={focused ? (color as string) : colors.brandPrimary} />
          ),
        }}
      />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color }) => <MaterialIcons name="settings" size={24} color={color as string} /> }} />
    </Tabs>
  );
}
