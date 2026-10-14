import { create } from 'zustand';

interface NoticeState {
  message: string | null;
  /** Shows a short message for five seconds. */
  show(message: string): void;
  clear(): void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** One app-wide notice line, for things that happen away from a panel (dropping or pasting files). */
export const useNotice = create<NoticeState>()((set) => ({
  message: null,
  show: (message) => {
    clearTimeout(timer);
    set({ message });
    timer = setTimeout(() => set({ message: null }), 5000);
  },
  clear: () => {
    clearTimeout(timer);
    set({ message: null });
  },
}));
