import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { ConfirmDialog, type ConfirmDialogIcon } from '@eve/ui';

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  /** pass `null` for a single-button info dialog */
  cancelLabel?: string | null;
  destructive?: boolean;
  icon?: ConfirmDialogIcon;
  onConfirm?: () => void;
};

type ConfirmFn = (options: ConfirmOptions) => void;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * App-wide replacement for `Alert.alert`: renders EVE's own Nothing-style ConfirmDialog.
 * Usage: `const confirm = useConfirm(); confirm({ title, message, destructive: true, onConfirm });`
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [options, setOptions] = useState<ConfirmOptions | null>(null);

  const confirm = useCallback<ConfirmFn>((next) => {
    setOptions(next);
    setVisible(true);
  }, []);

  const close = useCallback(() => setVisible(false), []);

  const accept = useCallback(() => {
    const action = options?.onConfirm;
    setVisible(false);
    // Guard against a second tap while the modal fades out.
    setOptions((prev) => (prev ? { ...prev, onConfirm: undefined } : prev));
    action?.();
  }, [options]);

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <ConfirmDialog
        visible={visible && options !== null}
        title={options?.title ?? ''}
        message={options?.message}
        confirmLabel={options?.confirmLabel}
        cancelLabel={options?.cancelLabel}
        destructive={options?.destructive}
        icon={options?.icon}
        onCancel={close}
        onConfirm={accept}
        testID="eve-confirm-dialog"
      />
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside <ConfirmProvider>');
  return ctx;
}
