import { describe, it, expect } from 'vitest';
import { isValidPkMobile, normalizePkMobile } from '../utils/phone';
import { pkPhone, validateWith } from '../forms';
import { customerCreateSchema, customerEditSchema } from '../pages/customers/customerFormRules';
import { employeeSchema } from '../pages/salary/salaryFormRules';
import { profileSchemaFor } from '../pages/account/accountFormRules';

describe('Pakistani mobile rule (same as the server)', () => {
  it('turns every common way of typing it into 03XXXXXXXXX', () => {
    for (const raw of ['0300 1234567', '0300-1234567', '+92 300 1234567', '+923001234567', '00923001234567', '923001234567', '(0300) 123.4567']) {
      expect(normalizePkMobile(raw), raw).toBe('03001234567');
    }
  });

  it('refuses short numbers, landlines and letters', () => {
    for (const raw of ['123', '042 3512 3456', '0300123456', '030012345678', 'abc', '+92 42 35123456']) {
      expect(normalizePkMobile(raw), raw).toBeNull();
    }
  });

  it('empty is fine (the phone is optional)', () => {
    expect(isValidPkMobile('')).toBe(true);
    expect(isValidPkMobile('   ')).toBe(true);
    expect(isValidPkMobile(undefined)).toBe(true);
    expect(isValidPkMobile('12')).toBe(false);
  });

  it('the form rule gives validation.phoneFormat and lets empty pass', () => {
    expect(pkPhone()('')).toBeUndefined();
    expect(pkPhone()('0300 1234567')).toBeUndefined();
    expect(pkPhone()('12345')).toBe('validation.phoneFormat');
  });

  it('on edit, a saved number that was not changed is not checked', () => {
    expect(pkPhone('12345')('12345')).toBeUndefined();
    expect(pkPhone('12345')('123456')).toBe('validation.phoneFormat');
  });

  it('is on the customer, employee and profile forms', () => {
    expect(validateWith(customerCreateSchema(false))({ name: 'Ali', phone: '123' }).phone).toBe('validation.phoneFormat');
    expect(validateWith(customerCreateSchema(false))({ name: 'Ali', phone: '' }).phone).toBeUndefined();
    expect(validateWith(customerEditSchema('999'))({ name: 'Ali', phone: '999' }).phone).toBeUndefined();
    expect(validateWith(customerEditSchema('999'))({ name: 'Ali', phone: '998' }).phone).toBe('validation.phoneFormat');
    const emp = { name: 'Bilal', monthlySalary: '1000', designation: '' };
    expect(validateWith(employeeSchema('edit', '777'))({ ...emp, phone: '777' }).phone).toBeUndefined();
    expect(validateWith(employeeSchema('create'))({ ...emp, branchId: 'b', phone: '777' }).phone).toBe('validation.phoneFormat');
    const prof = { firstName: 'Al', lastName: 'Khan', email: 'a@b.pk' };
    expect(validateWith(profileSchemaFor('555'))({ ...prof, phone: '555' }).phone).toBeUndefined();
    expect(validateWith(profileSchemaFor())({ ...prof, phone: '03001234567' }).phone).toBeUndefined();
  });
});
