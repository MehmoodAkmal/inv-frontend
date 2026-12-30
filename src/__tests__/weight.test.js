import { describe, it, expect } from 'vitest';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import { gramsAsText, gramsToQty, isWeighed, qtyToGrams, readWeight, typedUnits, weightChips, weightText } from '../utils/weight';

const say = (dict) => (key, { n }) => key.split('.').reduce((o, k) => o[k], dict).replace('{{n}}', n);

describe('weights', () => {
  it('are for kg and litre only', () => {
    expect(['kg', 'litre', 'KG', 'piece', 'bag', 'box', '', undefined].map(isWeighed)).toEqual([true, true, true, false, false, false, false, false]);
    expect(typedUnits('kg')).toEqual(['g', 'kg']);
    expect(typedUnits('litre')).toEqual(['ml', 'litre']);
    expect(typedUnits('bag')).toEqual([]);
    expect(weightChips('kg').map((c) => c.grams)).toEqual([125, 250, 500, 1000]);
    expect(weightChips('litre').map((c) => c.grams)).toEqual([250, 500, 1000]);
    expect(weightChips('bag')).toEqual([]);
  });

  it('go from grams to kg and back without noise', () => {
    for (const g of [1, 125, 250, 290, 312, 999, 1001, 1500, 57115]) expect(qtyToGrams(gramsToQty(g))).toBe(g);
    expect(gramsToQty(290)).toBe(0.29);
    expect(gramsAsText(1500, 'kg')).toBe('1.5');
    expect(gramsAsText(1500, 'g')).toBe('1500');
  });

  it('are read as typed; part of a gram is refused, never rounded', () => {
    expect(readWeight('250', 'g')).toEqual({ grams: 250, problem: null });
    expect(readWeight('0.29', 'kg')).toEqual({ grams: 290, problem: null });
    expect(readWeight('1.001', 'litre')).toEqual({ grams: 1001, problem: null });
    expect(readWeight('1.5', 'g')).toEqual({ grams: 0, problem: 'whole' });
    for (const empty of ['', '0', '.', '0.000']) expect(readWeight(empty, 'kg')).toEqual({ grams: 0, problem: 'aboveZero' });
  });

  it('are shown in the unit people say, in English and Urdu', () => {
    expect([1, 250, 999, 1000, 1500, 50000].map((g) => weightText(g, 'kg', say(en)))).toEqual(['1 g', '250 g', '999 g', '1 kg', '1.5 kg', '50 kg']);
    expect(weightText(500, 'litre', say(en))).toBe('500 ml');
    expect(weightText(1250, 'litre', say(en))).toBe('1.25 L');
    expect(weightText(250, 'kg', say(ur))).toBe('250 گرام');
    expect(weightText(1500, 'kg', say(ur))).toBe('1.5 کلو');
  });

  it('have the same {{placeholders}} in both languages', () => {
    const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [[p + k, v]]));
    const urdu = Object.fromEntries(flat(ur.counter.weight));
    for (const [key, text] of flat(en.counter.weight)) {
      expect(urdu[key], key).toMatch(/[؀-ۿ]/);
      expect(urdu[key].match(/{{\w+}}/g), key).toEqual(text.match(/{{\w+}}/g));
    }
  });
});
