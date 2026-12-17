/**
 * state.js — explicit interaction state machine (blueprint §7).
 * Pure JS: no DOM, no three. One selected animal at a time; stale async
 * completions are rejected via a session token that increments whenever
 * the selection changes.
 *
 * Events (string, or { type, id?, token?, direction? }):
 *   ASSETS_READY · ERROR (alias WEBGL_FAIL/FAIL) · RETRY
 *   SELECT {id} · FOCUS_COMPLETE · QUEUE_UNFOLD
 *   UNFOLD · PAUSE · RESUME {direction:'flat'|'folded'} · REVERSE
 *   FOLD_COMPLETE (aliases UNFOLD_COMPLETE / REFOLD_COMPLETE)
 *   REFOLD · BACK (aliases CLOSE/ESCAPE) · RETURN_COMPLETE
 *
 * dispatch(event) -> boolean accepted. onTransition(info) fires on every
 * accepted transition (including same-state flag changes like BACK during
 * Refolding) with { from, to, event, selectedId, token, pendingExit,
 * queuedUnfold, pendingSelection }.
 */

export const STATES = [
  'Boot', 'RoomIdle', 'Focusing', 'Inspecting', 'Unfolding',
  'FoldPaused', 'Reading', 'Refolding', 'Returning', 'Fallback',
];

const ALIASES = {
  WEBGL_FAIL: 'ERROR', FAIL: 'ERROR', CONTEXT_LOST: 'ERROR',
  CLOSE: 'BACK', ESCAPE: 'BACK', ESC: 'BACK',
  UNFOLD_COMPLETE: 'FOLD_COMPLETE', REFOLD_COMPLETE: 'FOLD_COMPLETE',
  SELECT_ANIMAL: 'SELECT', READY: 'ASSETS_READY',
};

export function createMachine(onTransition = () => {}) {
  let state = 'Boot';
  let selectedId = null;
  let token = 0;               // session token; ++ on selection change
  let queuedUnfold = false;    // double-click during Focusing
  let pendingExit = false;     // BACK pressed while paper not yet folded
  let pendingSelection = null; // SELECT queued during Returning
  let pausedFrom = null;       // 'Unfolding' | 'Refolding'

  const snapshot = (from, event) => ({
    from, to: state, event, selectedId, token,
    pendingExit, queuedUnfold, pendingSelection,
  });

  function go(next, event) {
    const from = state;
    state = next;
    onTransition(snapshot(from, event));
    return true;
  }
  /** Accepted, flags changed, state unchanged (still notify). */
  function stay(event) { onTransition(snapshot(state, event)); return true; }

  function select(id, event) {
    if (id !== selectedId) token += 1;
    selectedId = id;
    queuedUnfold = false;
    pendingExit = false;
    return go('Focusing', event);
  }

  function dispatch(raw) {
    const ev = typeof raw === 'string' ? { type: raw } : { ...raw };
    ev.type = ALIASES[ev.type] || ev.type;
    // Guard: stale async completion for an old selection/session.
    if (ev.token !== undefined && ev.token !== null && ev.token !== token) return false;
    if (ev.id !== undefined && selectedId !== null && ev.id !== selectedId
        && ev.type !== 'SELECT') return false;

    switch (state) {
      case 'Boot':
        if (ev.type === 'ASSETS_READY') return go('RoomIdle', ev);
        if (ev.type === 'ERROR') return go('Fallback', ev);
        return false;

      case 'Fallback':
        if (ev.type === 'RETRY') { selectedId = null; token += 1; return go('Boot', ev); }
        return false;

      case 'RoomIdle':
        if (ev.type === 'SELECT' && ev.id) return select(ev.id, ev);
        if (ev.type === 'ERROR') return go('Fallback', ev);
        return false;

      case 'Focusing':
        if (ev.type === 'FOCUS_COMPLETE')
          return go(queuedUnfold ? 'Unfolding' : 'Inspecting', ev);
        if (ev.type === 'QUEUE_UNFOLD' || ev.type === 'UNFOLD') {
          queuedUnfold = true; return stay(ev);
        }
        if (ev.type === 'SELECT' && ev.id && ev.id !== selectedId)
          return select(ev.id, ev);            // retarget, token++
        if (ev.type === 'SELECT' && ev.id === selectedId) {
          queuedUnfold = true; return stay(ev); // double-click same animal
        }
        if (ev.type === 'BACK') { queuedUnfold = false; return go('Returning', ev); }
        if (ev.type === 'ERROR') return go('Fallback', ev);
        return false;

      case 'Inspecting':
        if (ev.type === 'UNFOLD') return go('Unfolding', ev);
        if (ev.type === 'BACK') return go('Returning', ev);
        if (ev.type === 'ERROR') return go('Fallback', ev);
        return false; // SELECT another animal: reject, one at a time

      case 'Unfolding':
        if (ev.type === 'FOLD_COMPLETE') return go('Reading', ev);
        if (ev.type === 'PAUSE') { pausedFrom = 'Unfolding'; return go('FoldPaused', ev); }
        if (ev.type === 'REVERSE' || ev.type === 'REFOLD') return go('Refolding', ev);
        if (ev.type === 'BACK') { pendingExit = true; return go('Refolding', ev); }
        if (ev.type === 'ERROR') return go('Fallback', ev);
        return false;

      case 'FoldPaused':
        if (ev.type === 'RESUME') {
          const dir = ev.direction || (pausedFrom === 'Refolding' ? 'folded' : 'flat');
          return go(dir === 'folded' ? 'Refolding' : 'Unfolding', ev);
        }
        if (ev.type === 'REVERSE')
          return go(pausedFrom === 'Unfolding' ? 'Refolding' : 'Unfolding', ev);
        if (ev.type === 'UNFOLD') return go('Unfolding', ev);
        if (ev.type === 'REFOLD') return go('Refolding', ev);
        if (ev.type === 'BACK') { pendingExit = true; return go('Refolding', ev); }
        if (ev.type === 'ERROR') return go('Fallback', ev);
        return false;

      case 'Reading':
        if (ev.type === 'REFOLD' || ev.type === 'REVERSE') return go('Refolding', ev);
        if (ev.type === 'BACK') { pendingExit = true; return go('Refolding', ev); }
        if (ev.type === 'ERROR') return go('Fallback', ev);
        return false;

      case 'Refolding':
        if (ev.type === 'FOLD_COMPLETE')
          return go(pendingExit ? 'Returning' : 'Inspecting', ev);
        if (ev.type === 'PAUSE' && !pendingExit) {
          pausedFrom = 'Refolding'; return go('FoldPaused', ev);
        }
        if ((ev.type === 'REVERSE' || ev.type === 'UNFOLD') && !pendingExit)
          return go('Unfolding', ev);
        if (ev.type === 'BACK') { pendingExit = true; return stay(ev); }
        if (ev.type === 'ERROR') return go('Fallback', ev);
        return false;

      case 'Returning':
        if (ev.type === 'SELECT' && ev.id) { pendingSelection = ev.id; return stay(ev); }
        if (ev.type === 'RETURN_COMPLETE') {
          pendingExit = false; queuedUnfold = false;
          if (pendingSelection) {
            const id = pendingSelection; pendingSelection = null;
            return select(id, ev);
          }
          selectedId = null; token += 1;
          return go('RoomIdle', ev);
        }
        if (ev.type === 'ERROR') return go('Fallback', ev);
        return false;

      default:
        return false;
    }
  }

  return {
    dispatch,
    get state() { return state; },
    get selectedId() { return selectedId; },
    get token() { return token; },
    get pendingExit() { return pendingExit; },
    get queuedUnfold() { return queuedUnfold; },
    get pendingSelection() { return pendingSelection; },
    /** Dry-run guard check without mutating (approximate: type-level). */
    can(type) {
      const t = ALIASES[type] || type;
      const table = {
        Boot: ['ASSETS_READY', 'ERROR'],
        Fallback: ['RETRY'],
        RoomIdle: ['SELECT', 'ERROR'],
        Focusing: ['FOCUS_COMPLETE', 'QUEUE_UNFOLD', 'UNFOLD', 'SELECT', 'BACK', 'ERROR'],
        Inspecting: ['UNFOLD', 'BACK', 'ERROR'],
        Unfolding: ['FOLD_COMPLETE', 'PAUSE', 'REVERSE', 'REFOLD', 'BACK', 'ERROR'],
        FoldPaused: ['RESUME', 'REVERSE', 'UNFOLD', 'REFOLD', 'BACK', 'ERROR'],
        Reading: ['REFOLD', 'REVERSE', 'BACK', 'ERROR'],
        Refolding: ['FOLD_COMPLETE', 'PAUSE', 'REVERSE', 'UNFOLD', 'BACK', 'ERROR'],
        Returning: ['SELECT', 'RETURN_COMPLETE', 'ERROR'],
      };
      return (table[state] || []).includes(t);
    },
  };
}
