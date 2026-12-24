/**
 * The width of the paper in this device's receipt printer: 80 or 58 (mm).
 * It belongs to the device, not to the person, so it stays after sign out.
 */
export const PAPER_KEY = 'dp.receiptPaper';
export const PAPERS = [80, 58];

/** 80 unless this device was set to 58. */
export function readReceiptPaper() {
  try {
    return Number(window.localStorage.getItem(PAPER_KEY)) === 58 ? 58 : 80;
  } catch {
    return 80;
  }
}

export function saveReceiptPaper(paper) {
  try {
    window.localStorage.setItem(PAPER_KEY, String(paper));
  } catch {
    // storage blocked: 80 mm is used next time
  }
}
