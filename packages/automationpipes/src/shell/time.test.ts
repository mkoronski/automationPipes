import { describe, expect, it } from 'vitest';
import { parsePipeTime } from './chrome';

describe('parsePipeTime', () => {
  it('parses an hour and a minute, padding a single-digit hour', () => {
    expect(parsePipeTime('09:05')).toEqual({ hour: 9, minute: 5 });
    expect(parsePipeTime('9:00')).toEqual({ hour: 9, minute: 0 });
    expect(parsePipeTime('  23:59  ')).toEqual({ hour: 23, minute: 59 });
  });

  it('rejects values the time grid cannot show', () => {
    expect(parsePipeTime('24:00')).toBeNull();
    expect(parsePipeTime('12:60')).toBeNull();
    expect(parsePipeTime('12:5')).toBeNull();
    expect(parsePipeTime('8:00am')).toBeNull();
    expect(parsePipeTime('')).toBeNull();
    expect(parsePipeTime(null)).toBeNull();
    expect(parsePipeTime(undefined)).toBeNull();
  });
});
