import { AgentCardValues } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

const Snapshot = Schema.Struct({ revision: Schema.Int, values: AgentCardValues });
type Snapshot = typeof Snapshot.Type;
type Action = "save" | "submit" | "cancel" | "continue";
type Editor = {
  draft: Snapshot | null;
  past: readonly Snapshot[];
  future: readonly Snapshot[];
  dismissing?: boolean;
  busy: Action | null;
  error: Action | null;
};
const clean: Editor = { draft: null, past: [], future: [], busy: null, error: null };
const decode = Schema.decodeUnknownSync(Snapshot);
function restore(key: string): Editor {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? { ...clean, draft: decode(JSON.parse(raw)) } : clean;
  } catch {
    return clean;
  }
}

function createEditor(key: string) {
  let state = restore(key);
  let dismissal: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  function persist() {
    try {
      if (state.draft) sessionStorage.setItem(key, JSON.stringify(state.draft));
      else sessionStorage.removeItem(key);
    } catch {
      // A blocked storage area must not prevent answering the card.
    }
  }
  function set(next: Editor) {
    state = next;
    if (!state.draft || !listeners.size) persist();
    for (const listener of listeners) listener();
  }
  const get = () => state;
  return {
    get,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) window.addEventListener("pagehide", persist);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          persist();
          window.removeEventListener("pagehide", persist);
          queueMicrotask(() => {
            if (
              !listeners.size &&
              !state.busy &&
              !state.dismissing &&
              editors.get(key)?.get === get
            )
              editors.delete(key);
          });
        }
      };
    },
    dismiss(commit: () => void) {
      if (state.busy || state.dismissing) return;
      set({ ...state, dismissing: true });
      dismissal = setTimeout(() => {
        set({ ...state, dismissing: false });
        commit();
      }, 5000);
    },
    undoDismiss() {
      clearTimeout(dismissal);
      set({ ...state, dismissing: false });
    },
    begin(draft: Snapshot) {
      if (!state.busy && !state.draft) set({ ...clean, draft });
    },
    change(before: Snapshot, after: Snapshot) {
      if (state.busy) return;
      set({ ...clean, draft: after, past: [...state.past.slice(-39), before] });
    },
    undo() {
      const draft = state.past.at(-1);
      if (!draft || !state.draft || state.busy) return;
      set({
        ...clean,
        draft,
        past: state.past.slice(0, -1),
        future: [...state.future, state.draft],
      });
    },
    redo() {
      const draft = state.future.at(-1);
      if (!draft || !state.draft || state.busy) return;
      set({
        ...clean,
        draft,
        past: [...state.past, state.draft],
        future: state.future.slice(0, -1),
      });
    },
    reset() {
      if (!state.busy) set(clean);
    },
    async send(action: Action, run: () => Promise<boolean>) {
      if (state.busy) return;
      set({ ...state, busy: action, error: null });
      let success = false;
      try {
        success = await run();
      } finally {
        set(success ? clean : { ...state, busy: null, error: action });
        if (!listeners.size) editors.delete(key);
      }
    },
  };
}
const editors = new Map<string, ReturnType<typeof createEditor>>();
export function useCardEditor(key: string) {
  let editor = editors.get(key);
  if (!editor) {
    editor = createEditor(key);
    editors.set(key, editor);
  }
  const state = useSyncExternalStore(editor.subscribe, editor.get);
  return { state, editor };
}
