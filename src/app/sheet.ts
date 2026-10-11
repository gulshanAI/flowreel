/** The phone layout's bottom sheet: which panel it shows and how tall it is. */
export type SheetTab = 'add' | 'edit' | 'timeline' | 'code';
export type SheetSize = 'closed' | 'half' | 'full';

export interface SheetState {
  tab: SheetTab;
  size: SheetSize;
}

export type SheetAction = { type: 'tap'; tab: SheetTab } | { type: 'handle'; dy: number } | { type: 'close' };

export const CLOSED_SHEET: SheetState = { tab: 'add', size: 'closed' };
/** Pixels the handle must travel to change the sheet's size. */
export const SNAP_DRAG = 60;
/** Handle movement, in pixels, still counted as a tap. */
export const TAP_SLOP = 6;

export function sheetReducer(state: SheetState, action: SheetAction): SheetState {
  switch (action.type) {
    case 'tap':
      if (state.size === 'closed') return { tab: action.tab, size: 'half' };
      return state.tab === action.tab ? { ...state, size: 'closed' } : { ...state, tab: action.tab };
    case 'close':
      return { ...state, size: 'closed' };
    case 'handle': {
      const { dy } = action;
      if (state.size === 'closed') return state;
      if (Math.abs(dy) < TAP_SLOP) return { ...state, size: state.size === 'half' ? 'full' : 'half' };
      if (dy <= -SNAP_DRAG) return state.size === 'full' ? state : { ...state, size: 'full' };
      if (dy >= SNAP_DRAG) return { ...state, size: state.size === 'full' ? 'half' : 'closed' };
      return state;
    }
  }
}
