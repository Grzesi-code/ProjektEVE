import { Redirect } from 'expo-router';
import { useApp } from '@/state/AppProvider';

/** Entry: onboarding on first launch, conversations afterwards. */
export default function Index() {
  const { settings } = useApp();
  return <Redirect href={settings.onboarded ? '/(tabs)' : '/onboarding'} />;
}
