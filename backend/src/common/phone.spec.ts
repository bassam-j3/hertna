import { normalizePhone } from './phone';

describe('normalizePhone', () => {
  it.each([
    '0944123456',
    '944123456',
    '963944123456',
    '+963944123456',
    '00963944123456',
    '+9630944123456',
    '09 44-123 456',
    '٠٩٤٤١٢٣٤٥٦',
    '۰۹۴۴۱۲۳۴۵۶',
  ])('reads %s as one Syrian mobile', (typed) => {
    expect(normalizePhone(typed)).toBe('+963944123456');
  });

  it('keeps other international numbers', () => {
    expect(normalizePhone('+15551234567')).toBe('+15551234567');
  });

  it.each(['', '0911', 'abc', '+0944123456', null, 5])(
    'refuses %p',
    (typed) => {
      expect(normalizePhone(typed)).toBeNull();
    },
  );
});
