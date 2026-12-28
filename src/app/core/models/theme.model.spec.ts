import { sanitizeCardFields } from './theme.model';

describe('sanitizeCardFields', () => {
  it('keeps a valid block', () => {
    expect(sanitizeCardFields({ DoctorID: [' fullName ', 'collegeName'] })).toEqual({ DoctorID: ['fullName', 'collegeName'] });
  });

  it.each([undefined, null, 'x', 3, ['DoctorID'], {}])('ignores %p', raw => {
    expect(sanitizeCardFields(raw)).toBeNull();
  });

  it('drops the entries that are not a list of claim names and keeps the others', () => {
    expect(sanitizeCardFields({ A: 'x', B: [], C: [1], D: ['', 'x'], E: ['ok'] })).toEqual({ E: ['ok'] });
  });
});
