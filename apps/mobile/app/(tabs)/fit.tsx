/**
 * Fit tab route — renders the EVE Fit plugin's tab screen when the plugin is
 * installed and enabled. The plugin module itself is loaded lazily by the
 * PluginProvider; while it is not active the route redirects to the chats.
 */
import { Redirect } from 'expo-router';
import { usePlugins } from '@/plugins/PluginProvider';

const FIT_PLUGIN_ID = 'dev.eve.plugin.fit';

export default function FitRoute() {
  const { getScreenForTabRoute, isTabVisible } = usePlugins();
  const visible = isTabVisible(FIT_PLUGIN_ID);
  const Screen = getScreenForTabRoute('fit');
  if (!visible || !Screen) return <Redirect href="/(tabs)" />;
  return <Screen />;
}