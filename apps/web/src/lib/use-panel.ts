import { useCallback, useState } from 'react';

/**
 * State of a side panel with a create/edit form. `formKey` changes on every opening, so the
 * form remounts with the values of what is being edited (or empty for a new one) instead of
 * keeping what was typed the previous time.
 */
export function usePanel<T>() {
  const [state, setState] = useState({ open: false, editing: null as T | null, opening: 0 });
  const show = useCallback(
    (item: T | null) => setState((s) => ({ open: true, editing: item, opening: s.opening + 1 })),
    [],
  );
  const setOpen = useCallback((open: boolean) => setState((s) => ({ ...s, open })), []);
  return { open: state.open, editing: state.editing, formKey: state.opening, show, setOpen };
}
