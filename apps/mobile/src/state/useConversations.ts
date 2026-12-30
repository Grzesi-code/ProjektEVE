import { useCallback, useEffect, useMemo, useState } from 'react';
import { mergeConversations, type ConversationSummary } from '@eve/core';
import { describeError } from '@eve/opencode-adapter';
import { useApp } from './AppProvider';

export function useConversations() {
  const { adapter, settings, setLocalMeta, sessionsVersion, bumpSessions, showNotice } = useApp();
  const [remote, setRemote] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (quiet = false) => {
      if (!adapter) {
        setLoading(false);
        return;
      }
      if (!quiet) setError(null);
      try {
        const list = await adapter.listSessions();
        setRemote(list);
      } catch (err) {
        if (!quiet) setError(describeError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [adapter],
  );

  useEffect(() => {
    void load(true);
  }, [load, sessionsVersion]);

  const conversations = useMemo(() => mergeConversations(remote, settings.localMeta), [remote, settings.localMeta]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
  }, [load]);

  const remove = useCallback(
    async (sessionID: string) => {
      if (!adapter) return false;
      try {
        await adapter.deleteSession(sessionID);
        setRemote((prev) => prev.filter((c) => c.id !== sessionID));
        if (settings.localMeta[sessionID]) setLocalMeta(sessionID, { favorite: false, customTitle: '' });
        bumpSessions();
        return true;
      } catch (err) {
        showNotice(describeError(err));
        return false;
      }
    },
    [adapter, bumpSessions, setLocalMeta, settings.localMeta, showNotice],
  );

  const rename = useCallback(
    async (sessionID: string, title: string) => {
      if (!adapter) return false;
      const clean = title.trim();
      if (!clean) return false;
      try {
        await adapter.renameSession(sessionID, clean);
        setRemote((prev) => prev.map((c) => (c.id === sessionID ? { ...c, title: clean } : c)));
        setLocalMeta(sessionID, { customTitle: '' });
        bumpSessions();
        return true;
      } catch (err) {
        showNotice(describeError(err));
        return false;
      }
    },
    [adapter, bumpSessions, setLocalMeta, showNotice],
  );

  const toggleFavorite = useCallback(
    (sessionID: string, current: boolean) => {
      setRemote((prev) => prev.map((c) => (c.id === sessionID ? { ...c, favorite: !current } : c)));
      setLocalMeta(sessionID, { favorite: !current });
    },
    [setLocalMeta],
  );

  return { conversations, loading, error, refreshing, refresh, remove, rename, toggleFavorite, reload: load };
}
