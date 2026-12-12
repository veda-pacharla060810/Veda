/**
 * Grade calculations. Nothing here assumes one school's rules: every scale,
 * weight and bonus comes from the user's own configuration.
 */
export interface ScaleBand { label: string; minPercent: number; points: number }
export interface GradeScale { id: string; name: string; max: number; bands: ScaleBand[] }

export const PRESET_SCALES: Omit<GradeScale, 'id'>[] = [
  {
    name: '4.0 scale (letter + plus/minus)', max: 4,
    bands: [
      { label: 'A+', minPercent: 97, points: 4 }, { label: 'A', minPercent: 93, points: 4 }, { label: 'A-', minPercent: 90, points: 3.7 },
      { label: 'B+', minPercent: 87, points: 3.3 }, { label: 'B', minPercent: 83, points: 3 }, { label: 'B-', minPercent: 80, points: 2.7 },
      { label: 'C+', minPercent: 77, points: 2.3 }, { label: 'C', minPercent: 73, points: 2 }, { label: 'C-', minPercent: 70, points: 1.7 },
      { label: 'D+', minPercent: 67, points: 1.3 }, { label: 'D', minPercent: 63, points: 1 }, { label: 'D-', minPercent: 60, points: 0.7 },
      { label: 'F', minPercent: 0, points: 0 },
    ],
  },
  {
    name: '4.0 scale (simple letters)', max: 4,
    bands: [
      { label: 'A', minPercent: 90, points: 4 }, { label: 'B', minPercent: 80, points: 3 }, { label: 'C', minPercent: 70, points: 2 },
      { label: 'D', minPercent: 60, points: 1 }, { label: 'F', minPercent: 0, points: 0 },
    ],
  },
  {
    name: '5.0 scale', max: 5,
    bands: [
      { label: 'A', minPercent: 90, points: 5 }, { label: 'B', minPercent: 80, points: 4 }, { label: 'C', minPercent: 70, points: 3 },
      { label: 'D', minPercent: 60, points: 2 }, { label: 'F', minPercent: 0, points: 0 },
    ],
  },
  { name: 'Percentage only', max: 100, bands: [] },
];

/** Find the band for a percentage (bands sorted by minPercent desc). */
export function bandFor(scale: GradeScale, percent: number): ScaleBand | null {
  const sorted = [...scale.bands].sort((a, b) => b.minPercent - a.minPercent);
  return sorted.find((b) => percent >= b.minPercent) || null;
}

export function pointsFor(scale: GradeScale, grade: { percent?: number | null; letter?: string | null }): number | null {
  if (grade.letter) {
    const b = scale.bands.find((x) => x.label.toLowerCase() === String(grade.letter).toLowerCase());
    if (b) return b.points;
  }
  if (grade.percent != null && !isNaN(grade.percent)) {
    const b = bandFor(scale, grade.percent);
    return b ? b.points : null;
  }
  return null;
}

export interface CourseGrade { name: string; credits: number; points: number | null; bonus: number }
export interface GpaResult { weighted: number | null; unweighted: number | null; credits: number; steps: string[] }

/** Credit-weighted GPA; `bonus` (e.g. +0.5 honors, +1 AP) only counts toward weighted GPA. */
export function computeGpa(courses: CourseGrade[]): GpaResult {
  const counted = courses.filter((c) => c.points != null && c.credits > 0);
  const credits = counted.reduce((s, c) => s + c.credits, 0);
  const steps: string[] = [];
  if (!credits) return { weighted: null, unweighted: null, credits: 0, steps: ['No graded courses with credits yet.'] };
  let uw = 0, w = 0;
  for (const c of counted) {
    uw += c.points! * c.credits;
    w += (c.points! + c.bonus) * c.credits;
    steps.push(`${c.name}: ${c.points}${c.bonus ? ` (+${c.bonus} = ${round(c.points! + c.bonus)})` : ''} × ${c.credits} credit${c.credits === 1 ? '' : 's'} = ${round((c.points! + c.bonus) * c.credits)}`);
  }
  steps.push(`Unweighted: ${round(uw)} ÷ ${round(credits)} credits = ${round(uw / credits)}`);
  steps.push(`Weighted: ${round(w)} ÷ ${round(credits)} credits = ${round(w / credits)}`);
  return { weighted: w / credits, unweighted: uw / credits, credits, steps };
}

export interface WeightCategory { name: string; weight: number }
export interface GradeItem { category: string; score: number; max: number }

/**
 * Class percentage from weighted categories. Categories without any graded
 * items are left out and the remaining weights are re-normalised.
 */
export function classPercent(categories: WeightCategory[], items: GradeItem[]): { percent: number | null; steps: string[] } {
  const steps: string[] = [];
  if (!categories.length) {
    const s = items.reduce((a, i) => a + i.score, 0), m = items.reduce((a, i) => a + i.max, 0);
    if (!m) return { percent: null, steps: ['No graded items yet.'] };
    steps.push(`Total points: ${round(s)} ÷ ${round(m)} = ${round((s / m) * 100)}%`);
    return { percent: (s / m) * 100, steps };
  }
  let wsum = 0, acc = 0;
  for (const c of categories) {
    const its = items.filter((i) => i.category === c.name);
    const m = its.reduce((a, i) => a + i.max, 0);
    if (!m) { steps.push(`${c.name} (${c.weight}%): no graded items, not counted`); continue; }
    const p = (its.reduce((a, i) => a + i.score, 0) / m) * 100;
    acc += p * c.weight; wsum += c.weight;
    steps.push(`${c.name}: ${round(p)}% × ${c.weight}% weight`);
  }
  if (!wsum) return { percent: null, steps: steps.length ? steps : ['No graded items yet.'] };
  steps.push(`Weighted average = ${round(acc / wsum)}%${wsum !== 100 ? ` (weights re-scaled from ${round(wsum)}% to 100%)` : ''}`);
  return { percent: acc / wsum, steps };
}

export const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
