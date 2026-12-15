// Pure helpers for the Guest List grid's view state (feature 023).
//
// No React or DOM imports: `storage` is injected (a Storage-like object with getItem / setItem) so the
// logic is unit tested with `npm run test:guestlist`.

/**
 * Which columns are visible.
 *  - a saved choice wins, minus names that are no longer columns; if nothing is left it is ignored
 *  - otherwise the defaults, minus names that are not columns
 *  - otherwise every column (so the grid is never left with no columns)
 *
 * @param {{ allFields: string[], defaults?: string[], saved?: string[] | null }} args
 * @returns {Set<string>}
 */
export function resolveVisibleFields({ allFields, defaults, saved }) {
  const existing = new Set(allFields);
  const keep = (list) => (Array.isArray(list) ? list.filter((f) => existing.has(f)) : []);

  const fromSaved = keep(saved);
  if (fromSaved.length > 0) return new Set(fromSaved);

  const fromDefaults = keep(defaults);
  if (fromDefaults.length > 0) return new Set(fromDefaults);

  return new Set(allFields);
}

/**
 * Reads the saved list of visible fields. Never throws.
 * @returns {string[] | null} null when missing, corrupt, not an array, or storage is unavailable
 */
export function loadVisibleFields(storage, key) {
  if (!storage || !key) return null;
  try {
    const raw = storage.getItem(key);
    if (raw == null) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((f) => typeof f === 'string');
  } catch {
    return null;
  }
}

/**
 * Saves the visible fields as a JSON array. Never throws (private mode, quota).
 * @param {Iterable<string>} fields
 */
export function saveVisibleFields(storage, key, fields) {
  if (!storage || !key) return;
  try {
    storage.setItem(key, JSON.stringify([...fields]));
  } catch {
    // Not being able to remember the choice must never break the grid.
  }
}

/**
 * The page to show: `page` limited to [0, lastPage]. 0 when there are no rows or the input is invalid.
 */
export function clampPage(page, pageSize, total) {
  if (!Number.isFinite(page) || !Number.isFinite(pageSize) || !Number.isFinite(total)) return 0;
  if (pageSize <= 0 || total <= 0) return 0;
  const lastPage = Math.ceil(total / pageSize) - 1;
  return Math.min(Math.max(0, Math.trunc(page)), lastPage);
}
