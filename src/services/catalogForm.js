/**
 * Which saved Counter catalogs hold other branches' customers in the short form
 * (name and last 3 digits only). A saved catalog is known by its serverTime, the
 * value it sends back as `since`; so a note here can never belong to another
 * copy, also when the copy was not saved, was cleared, or another tab saved its own.
 * A lost note only costs one extra full load.
 */
const KEY = 'dp.posCatalogForm';
const KEEP = 5; // per branch: more than one tab can have its own copy

let memory = {}; // the notes of this visit, also when localStorage is blocked or full

function saved() {
  try {
    const notes = JSON.parse(localStorage.getItem(KEY) || 'null');
    return notes && typeof notes === 'object' ? notes : {};
  } catch {
    return {};
  }
}

const timesOf = (notes, branchId) => (Array.isArray(notes[branchId]) ? notes[branchId] : []);

export const isShortCopy = (branchId, serverTime) =>
  [memory, saved()].some((notes) => timesOf(notes, branchId).includes(String(serverTime)));

export function noteShortCopy(branchId, serverTime) {
  if (!serverTime) return;
  const add = (notes) => ({ ...notes, [branchId]: [...new Set([...timesOf(notes, branchId), String(serverTime)])].slice(-KEEP) });
  memory = add(memory);
  try {
    localStorage.setItem(KEY, JSON.stringify(add(saved())));
  } catch {
    // storage blocked or full: known for this visit only
  }
}
