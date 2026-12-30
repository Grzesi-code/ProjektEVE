import { Pressable, StyleSheet, View } from 'react-native';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { MessageCircle, Settings2, type LucideIcon } from 'lucide-react-native';
import { AppText, colors, haptic, radius, space } from '@eve/ui';

type TabDef = { name: string; label: string; icon: LucideIcon };

const TABS: TabDef[] = [
  { name: 'index', label: 'Rozmowy', icon: MessageCircle },
  { name: 'settings', label: 'Ustawienia', icon: Settings2 },
];

/** Nothing-style bottom navigation: a floating pill bar with a white active pill. */
function EveTabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const activeRoute = state.routes[state.index];
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={styles.bar}>
        {TABS.map((tab) => {
          const route = state.routes.find((r) => r.name === tab.name);
          const focused = route !== undefined && route.key === activeRoute?.key;
          const Icon = tab.icon;
          return (
            <Pressable
              key={tab.name}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={tab.label}
              onPress={() => {
                if (!route) return;
                haptic('select');
                navigateToTab(route.key);
              }}
              style={[styles.tab, focused ? styles.tabActive : null]}
            >
              <Icon size={19} color={focused ? colors.black : colors.textMuted} strokeWidth={2} />
              <AppText variant="callout" weight="semibold" color={focused ? colors.black : colors.textMuted} style={{ fontSize: 14, lineHeight: 19 }}>
                {tab.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <EveTabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Rozmowy' }} />
      <Tabs.Screen name="settings" options={{ title: 'Ustawienia' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: space.screen },
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.stroke,
    padding: 5,
    gap: 4,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 22,
    borderRadius: radius.pill,
  },
  tabActive: { backgroundColor: colors.white },
});
