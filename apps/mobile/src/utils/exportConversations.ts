import * as FileSystem from 'expo-file-system/legacy';
import { buildConversationExport, conversationExportFilename, type LocalConversationMeta } from '@eve/core';
import type { OpenCodeAdapter } from '@eve/opencode-adapter';

export type ExportConversationsResult = {
  count: number;
  filename: string;
};

/**
 * Exports every conversation (with all mapped messages) to a user-picked folder as JSON
 * via Android's Storage Access Framework. Returns `null` when the user cancels the folder picker.
 */
export async function exportConversationsToJson(options: {
  adapter: OpenCodeAdapter;
  version: string;
  localMeta: Record<string, LocalConversationMeta>;
}): Promise<ExportConversationsResult | null> {
  const sessions = await options.adapter.listSessions();
  const items = [];
  for (const session of sessions) {
    const messages = await options.adapter.getMessages(session.id);
    items.push({ session, messages });
  }
  const payload = buildConversationExport({
    version: options.version,
    localMeta: options.localMeta,
    items,
  });
  const json = JSON.stringify(payload, null, 2);
  const filename = conversationExportFilename();
  const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!perm.granted) return null;
  const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(perm.directoryUri, filename, 'application/json');
  await FileSystem.writeAsStringAsync(fileUri, json, { encoding: FileSystem.EncodingType.UTF8 });
  return { count: payload.conversations.length, filename };
}
