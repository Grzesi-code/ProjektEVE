/**
 * Ustawienia → Wtyczki: the plugin manager.
 *
 * Lists every catalogued plugin with its state (available / installed /
 * enabled), a permission preview, and the install / enable / disable /
 * uninstall actions. Installing shows a consent sheet listing exactly what the
 * plugin may do; uninstalling confirms and lets the plugin wipe its data.
 */
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { AlertTriangle, Blocks, Check, Power, ShieldAlert, Trash2 } from 'lucide-react-native';
import {
  AppText,
  BackButton,
  Card,
  Divider,
  Header,
  Pill,
  Screen,
  SectionLabel,
  Sheet,
  Toggle,
  colors,
  haptic,
  radius,
  space,
} from '@eve/ui';
import { isCoreVersionCompatible, type PluginManifest, type PluginPermission } from '@eve/plugin-sdk';
import { EVE_FIT_PERMISSION_LABELS } from '@eve/plugin-eve-fit/manifest';
import { useConfirm } from '@/components/ConfirmProvider';
import { PLUGIN_CATALOG } from '@/plugins/catalog';
import { usePlugins } from '@/plugins/PluginProvider';

const CORE_VERSION = Constants.expoConfig?.version ?? '0.0.0';

/** Generic Polish labels per permission id; plugins may override with specifics. */
const GENERIC_PERMISSION_LABELS: Record<PluginPermission, string> = {
  storage: 'Zapis danych w prywatnym katalogu aplikacji EVE.',
  notifications: 'Lokalne powiadomienia i przypomnienia (bez serwera, bez kont).',
  camera: 'Dostęp do aparatu i galerii w celu dodania zdjęć.',
  network: 'Zapytania HTTPS do wybranych, jawnych usług (bez profilowania).',
  ai: 'Wywołania modeli językowych przez lokalny silnik EVE.',
  widget: 'Wiersze w widżecie EVE oraz rozbudowany widżet dziennika z akcjami na ekranie głównym.',
  chat: 'Tworzenie i prowadzenie rozmów w aplikacji.',
};

function permissionLabels(manifest: PluginManifest): Array<{ id: PluginPermission; label: string }> {
  const specific = manifest.id === 'dev.eve.plugin.fit' ? EVE_FIT_PERMISSION_LABELS : {};
  return manifest.permissions.map((id) => ({
    id,
    label: specific[id] ?? GENERIC_PERMISSION_LABELS[id] ?? id,
  }));
}

export default function PluginsScreen() {
  const router = useRouter();
  const confirm = useConfirm();
  const { registry, install, uninstall, setEnabled } = usePlugins();
  const [consentFor, setConsentFor] = useState<PluginManifest | null>(null);
  const [busy, setBusy] = useState(false);

  const doInstall = useCallback(
    async (manifest: PluginManifest) => {
      setBusy(true);
      const result = await install(manifest.id, manifest.permissions);
      setBusy(false);
      setConsentFor(null);
      if (!result.ok) confirm({ title: 'Instalacja nie powiodła się', message: result.error, cancelLabel: null });
    },
    [confirm, install],
  );

  const doUninstall = useCallback(
    (manifest: PluginManifest) => {
      confirm({
        title: `Usunąć „${manifest.name}”?`,
        message: 'Wtyczka zostanie wyłączona, a wszystkie jej dane (dziennik, plany, historia, zdjęcia) trwale usunięte z telefonu.',
        confirmLabel: 'Usuń',
        destructive: true,
        onConfirm: () => {
          void uninstall(manifest.id);
        },
      });
    },
    [confirm, uninstall],
  );

  return (
    <Screen
      bottomInset
      tabBarInset
      onSwipeBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/settings');
      }}
    >
      <Header title="Wtyczki" subtitle="opcjonalne moduły EVE" left={<BackButton onPress={() => router.back()} />} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <AppText variant="callout" color={colors.textMuted} style={styles.intro}>
          Wtyczki są opcjonalne i instalowane za Twoją zgodą. Każda pokazuje swoje uprawnienia przed
          instalacją, a jej dane pozostają w prywatnym katalogu EVE. Wyłączona wtyczka nie działa w tle.
        </AppText>

        {PLUGIN_CATALOG.map((entry) => {
          const manifest = entry.manifest;
          const record = registry[manifest.id];
          const installed = Boolean(record);
          const enabled = Boolean(record?.enabled);
          const compatible = isCoreVersionCompatible(CORE_VERSION, manifest);
          return (
            <Card key={manifest.id} style={styles.pluginCard}>
              <View style={styles.pluginHead}>
                <View style={styles.pluginIcon}>
                  <Blocks size={20} color={colors.text} strokeWidth={1.9} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="heading">{manifest.name}</AppText>
                  <AppText variant="mono" color={colors.textMuted} style={{ marginTop: 2, fontSize: 11, lineHeight: 15 }}>
                    v{manifest.version} · min. EVE {manifest.minCoreVersion}
                  </AppText>
                </View>
                {installed ? (
                  <Toggle
                    value={enabled}
                    onValueChange={(next) => {
                      if (!compatible) return;
                      haptic('select');
                      void setEnabled(manifest.id, next);
                    }}
                    accessibilityLabel={`Włącz wtyczkę ${manifest.name}`}
                    disabled={!compatible || busy}
                  />
                ) : null}
              </View>

              <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.md }}>
                {manifest.description}
              </AppText>

              {!compatible ? (
                <View style={styles.warningRow}>
                  <AlertTriangle size={15} color={colors.warn} strokeWidth={2} />
                  <AppText variant="caption" color={colors.warn} style={{ flex: 1 }}>
                    Ta wtyczka wymaga nowszej wersji EVE (min. {manifest.minCoreVersion}).
                  </AppText>
                </View>
              ) : null}

              <SectionLabel style={styles.permLabel}>UPRAWNIENIA</SectionLabel>
              {permissionLabels(manifest).map((permission) => (
                <View key={permission.id} style={styles.permissionRow}>
                  <ShieldAlert size={14} color={colors.textFaint} strokeWidth={2} />
                  <AppText variant="caption" color={colors.textMuted} style={{ flex: 1 }}>
                    {permission.label}
                  </AppText>
                </View>
              ))}

              <Divider />
              <View style={styles.actions}>
                {!installed ? (
                  <Pill
                    label="Zainstaluj"
                    icon={Check}
                    tone="accent"
                    selected
                    onPress={() => {
                      haptic('select');
                      setConsentFor(manifest);
                    }}
                    disabled={!compatible || busy}
                  />
                ) : (
                  <Pill label="Odinstaluj…" icon={Trash2} tone="outline" onPress={() => doUninstall(manifest)} disabled={busy} />
                )}
                {installed && manifest.capabilities.includes('tab') ? (
                  <Pill
                    label="Otwórz zakładkę"
                    icon={Power}
                    onPress={() => router.push('/fit')}
                    disabled={!enabled}
                  />
                ) : null}
              </View>
            </Card>
          );
        })}
      </ScrollView>

      <Sheet
        visible={consentFor !== null}
        onClose={() => setConsentFor(null)}
        title={consentFor ? `Zainstalować „${consentFor.name}”?` : ''}
        subtitle="zgodę możesz wycofać w każdej chwili"
        scroll
      >
        {consentFor ? (
          <>
            <AppText variant="callout" color={colors.textMuted}>
              Wtyczka otrzyma następujące uprawnienia:
            </AppText>
            <View style={styles.consentList}>
              {permissionLabels(consentFor).map((permission) => (
                <View key={permission.id} style={styles.permissionRow}>
                  <Check size={14} color={colors.ok} strokeWidth={2.4} />
                  <AppText variant="callout" color={colors.text} style={{ flex: 1 }}>
                    {permission.label}
                  </AppText>
                </View>
              ))}
            </View>
            <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.md }}>
              Dane wtyczki zapisują się wyłącznie w prywatnym katalogu EVE. Usunięcie wtyczki kasuje je
              trwale.
            </AppText>
            <View style={styles.consentActions}>
              <Pill label="Anuluj" onPress={() => setConsentFor(null)} style={styles.consentBtn} />
              <Pill label="Instaluj" tone="accent" selected onPress={() => void doInstall(consentFor)} disabled={busy} style={styles.consentBtn} />
            </View>
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: space.xxxl },
  intro: { marginBottom: space.lg },
  pluginCard: { marginBottom: space.lg },
  pluginHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pluginIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.cardSmall,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  permLabel: { marginTop: space.lg, marginBottom: space.sm },
  permissionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingVertical: 5 },
  actions: { flexDirection: 'row', gap: space.sm, paddingTop: space.md, flexWrap: 'wrap' },
  consentList: { marginTop: space.md },
  consentActions: { flexDirection: 'row', gap: space.sm, marginTop: space.xl },
  consentBtn: { flex: 1 },
});