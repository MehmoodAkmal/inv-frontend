/**
 * What is known about the saved Counter catalogs, so an older copy is loaded in
 * full once and not on every refresh:
 *  - short: other branches' customers are in the short form (name and last 3 digits only)
 *  - open:  products with an open price are in it, also those without a usual price
 * A saved catalog is known by its serverTime, the value it sends back as `since`;
 * so a note here can never belong to another copy, also when the copy was not
 * saved, was cleared, or another tab saved its own.
 * A lost note only costs one extra full load.
 */
const KEEP = 5; // per branch: more than one tab can have its own copy

const timesOf = (notes, branchId) => (Array.isArray(notes[branchId]) ? notes[branchId] : []);

function copyNotes(key) {
  let memory = {}; // the notes of this visit, also when localStorage is blocked or full

  function saved() {
    try {
      const notes = JSON.parse(localStorage.getItem(key) || 'null');
      return notes && typeof notes === 'object' ? notes : {};
    } catch {
      return {};
    }
  }

  return {
    has: (branchId, serverTime) =>
      [memory, saved()].some((notes) => timesOf(notes, branchId).includes(String(serverTime))),
    add(branchId, serverTime) {
      if (!serverTime) return;
      const add = (notes) => ({ ...notes, [branchId]: [...new Set([...timesOf(notes, branchId), String(serverTime)])].slice(-KEEP) });
      memory = add(memory);
      try {
        localStorage.setItem(key, JSON.stringify(add(saved())));
      } catch {
        // storage blocked or full: known for this visit only
      }
    },
  };
}

const short = copyNotes('dp.posCatalogForm');
const open = copyNotes('dp.posPricesForm');

export const isShortCopy = short.has;
export const noteShortCopy = short.add;
export const isOpenCopy = open.has;
export const noteOpenCopy = open.add;
