/**
 * Fixed branch colours (see --branch-1 … --branch-8 in tokens.css).
 * Class names are written out in full so Tailwind keeps them in the build.
 */
export const BRANCH_COLOR_COUNT = 8;

export const BRANCH_BG_CLASSES = [
  'bg-branch-1',
  'bg-branch-2',
  'bg-branch-3',
  'bg-branch-4',
  'bg-branch-5',
  'bg-branch-6',
  'bg-branch-7',
  'bg-branch-8',
];

function idOf(branch) {
  if (!branch) return '';
  if (typeof branch === 'string') return branch;
  return String(branch._id ?? branch.id ?? '');
}

function hashIndex(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % BRANCH_COLOR_COUNT;
}

/**
 * Colour slot (0-7) for a branch. When the full branch list is known, branches
 * get colours in the order they were created, so the first 8 never clash.
 * Without the list we fall back to a stable hash of the id.
 */
export function branchColorIndex(branch, allBranches = []) {
  const id = idOf(branch);
  if (!id) return BRANCH_COLOR_COUNT - 1;
  const ordered = [...allBranches].sort((a, b) => {
    const byDate = String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''));
    return byDate || idOf(a).localeCompare(idOf(b));
  });
  const pos = ordered.findIndex((b) => idOf(b) === id);
  return pos >= 0 ? pos % BRANCH_COLOR_COUNT : hashIndex(id);
}

export function branchColorClass(branch, allBranches = []) {
  return BRANCH_BG_CLASSES[branchColorIndex(branch, allBranches)];
}
