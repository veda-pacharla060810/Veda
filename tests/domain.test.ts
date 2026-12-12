import { describe, it, expect } from 'vitest';
import { addDays, addMonths, diffDays, isLeapYear, isValidKey, daysInMonth, monthGrid, startOfWeek, spanMinutes } from '../src/domain/dates';
import { occurrences, nextOccurrence } from '../src/domain/recurrence';
import { computeGpa, classPercent, pointsFor, PRESET_SCALES } from '../src/domain/gpa';
import { currentStreak, longestStreak, periodEstimate } from '../src/domain/stats';
import { dayKeyFor, DEFAULT_TT } from '../src/modules/academic/timetableLogic';

describe('dates', () => {
  it('handles leap years', () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(daysInMonth(2028, 1)).toBe(29);
    expect(daysInMonth(2027, 1)).toBe(28);
    expect(isValidKey('2027-02-29')).toBe(false);
    expect(isValidKey('2028-02-29')).toBe(true);
  });
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(diffDays('2026-12-25', '2027-01-05')).toBe(11);
    expect(diffDays('2027-03-14', '2027-03-15')).toBe(1); // across a DST change
  });
  it('clamps month arithmetic', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2027-01-15', -1)).toBe('2026-12-15');
  });
  it('builds month grids for any year', () => {
    const g = monthGrid(2027, 0, 1);
    expect(g).toHaveLength(42);
    expect(g[0]).toBe('2026-12-28'); // Monday before Jan 1 2027 (a Friday)
    expect(monthGrid(3000, 5, 0)).toHaveLength(42);
    expect(startOfWeek('2027-01-03', 1)).toBe('2026-12-28');
  });
  it('spans past midnight', () => {
    expect(spanMinutes('23:30', '07:00')).toBe(450);
    expect(spanMinutes('09:00', '10:30')).toBe(90);
  });
});

describe('recurrence', () => {
  it('daily with interval and count', () => {
    expect(occurrences({ date: '2027-01-30', repeat: { freq: 'daily', interval: 2, count: 3 } }, '2027-01-01', '2027-12-31')).toEqual(['2027-01-30', '2027-02-01', '2027-02-03']);
  });
  it('weekly on chosen days across a year change', () => {
    const r = occurrences({ date: '2026-12-28', repeat: { freq: 'weekly', byWeekday: [1, 3] } }, '2026-12-28', '2027-01-08');
    expect(r).toEqual(['2026-12-28', '2026-12-30', '2027-01-04', '2027-01-06']);
  });
  it('monthly on the 31st skips short months', () => {
    expect(occurrences({ date: '2027-01-31', repeat: { freq: 'monthly' } }, '2027-01-01', '2027-06-30')).toEqual(['2027-01-31', '2027-03-31', '2027-05-31']);
  });
  it('monthly on the same weekday', () => {
    // 2nd Tuesday: Jan 12 2027, Feb 9 2027, Mar 9 2027
    expect(occurrences({ date: '2027-01-12', repeat: { freq: 'monthly', monthlyMode: 'weekday' } }, '2027-01-01', '2027-03-31')).toEqual(['2027-01-12', '2027-02-09', '2027-03-09']);
  });
  it('yearly Feb 29 only in leap years', () => {
    expect(occurrences({ date: '2028-02-29', repeat: { freq: 'yearly' } }, '2028-01-01', '2036-12-31')).toEqual(['2028-02-29', '2032-02-29', '2036-02-29']);
  });
  it('respects until and exdates', () => {
    expect(occurrences({ date: '2027-01-01', repeat: { freq: 'daily', until: '2027-01-04' }, exdates: ['2027-01-02'] }, '2027-01-01', '2027-01-31')).toEqual(['2027-01-01', '2027-01-03', '2027-01-04']);
  });
  it('computes the next occurrence for repeating tasks', () => {
    expect(nextOccurrence({ date: '2027-01-29', repeat: { freq: 'weekly', byWeekday: [5] } }, '2027-01-29')).toBe('2027-02-05');
    expect(nextOccurrence({ date: '2027-01-01', repeat: { freq: 'daily', count: 1 } }, '2027-01-01')).toBe(null);
  });
  it('is fast far in the future', () => {
    const t = Date.now();
    const r = occurrences({ date: '2026-12-01', repeat: { freq: 'daily' } }, '2090-01-01', '2090-01-31');
    expect(r).toHaveLength(31);
    expect(Date.now() - t).toBeLessThan(200);
  });
});

describe('grades', () => {
  const scale = { id: 's', ...PRESET_SCALES[0] };
  it('maps percentages and letters to points', () => {
    expect(pointsFor(scale, { percent: 91 })).toBe(3.7);
    expect(pointsFor(scale, { letter: 'B+' })).toBe(3.3);
    expect(pointsFor(scale, { percent: 12 })).toBe(0);
  });
  it('computes weighted and unweighted GPA', () => {
    const r = computeGpa([{ name: 'A', credits: 1, points: 4, bonus: 1 }, { name: 'B', credits: 1, points: 3, bonus: 0 }]);
    expect(r.unweighted).toBe(3.5);
    expect(r.weighted).toBe(4);
    expect(r.steps.length).toBeGreaterThan(2);
    expect(computeGpa([]).unweighted).toBe(null);
  });
  it('re-normalises class weights when a category has no grades', () => {
    const r = classPercent([{ name: 'Tests', weight: 60 }, { name: 'HW', weight: 40 }], [{ category: 'Tests', score: 45, max: 50 }]);
    expect(r.percent).toBe(90);
  });
});

describe('habits and estimates', () => {
  it('counts daily streaks without breaking on an unfinished today', () => {
    const done = new Set(['2027-01-01', '2027-01-02', '2027-01-03']);
    expect(currentStreak({ freq: 'daily' }, done, '2027-01-04')).toBe(3);
    expect(currentStreak({ freq: 'daily' }, done, '2027-01-05')).toBe(0);
    expect(longestStreak({ freq: 'daily' }, [...done, '2027-01-10'])).toBe(3);
  });
  it('skips unscheduled days', () => {
    // Mon/Wed habit: Mon 4 + Wed 6 Jan 2027 done, today Thu 7
    expect(currentStreak({ freq: 'days', days: [1, 3] }, new Set(['2027-01-04', '2027-01-06']), '2027-01-07')).toBe(2);
  });
  it('estimates periods only with enough data', () => {
    expect(periodEstimate(['2027-01-01'])).toBe(null);
    expect(periodEstimate(['2027-01-01', '2027-01-29', '2027-02-26'])).toEqual({ avgCycle: 28, next: '2027-03-26', basedOn: 2 });
  });
});

describe('timetable rotation', () => {
  const cfg = { ...DEFAULT_TT, mode: 'rotation' as const, anchorDate: '2027-01-04', skipDates: ['2027-01-06'] };
  it('advances on school days only', () => {
    expect(dayKeyFor(cfg, '2027-01-04')).toBe('A'); // Mon
    expect(dayKeyFor(cfg, '2027-01-05')).toBe('B'); // Tue
    expect(dayKeyFor(cfg, '2027-01-06')).toBe(null); // holiday
    expect(dayKeyFor(cfg, '2027-01-07')).toBe('A'); // Thu
    expect(dayKeyFor(cfg, '2027-01-09')).toBe(null); // Sat
    expect(dayKeyFor(cfg, '2027-01-11')).toBe('A'); // Mon (Fri was B)
    expect(dayKeyFor(cfg, '2027-01-01')).toBe('B'); // Fri before anchor
  });
});
