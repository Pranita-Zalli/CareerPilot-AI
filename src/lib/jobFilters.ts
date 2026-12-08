import type { JobListing } from '../types/career';

export const WORK_MODE_OPTIONS = ['Remote', 'Hybrid', 'Onsite'] as const;
export const EMPLOYMENT_TYPE_OPTIONS = ['Full-Time', 'Internship', 'Part-Time', 'Contract'] as const;
export const EXPERIENCE_LEVEL_OPTIONS = [
  'Entry / Intern',
  'Mid-Level',
  'Senior',
  'Lead / Staff',
] as const;

export const POSTED_DATE_OPTIONS = [
  { value: '3', label: 'Last 3 days' },
  { value: '7', label: 'Last 7 days' },
  { value: '14', label: 'Last 14 days' },
  { value: '30', label: 'Last 30 days' },
] as const;

export type FilterMatchMode = 'all' | 'any';

export interface JobFilterState {
  workModes: string[];
  employmentTypes: string[];
  experienceLevels: string[];
  minSalary: string;
  skills: string[];
  postedWithinDays: string;
  matchMode: FilterMatchMode;
}

export const INITIAL_JOB_FILTERS: JobFilterState = {
  workModes: [],
  employmentTypes: [],
  experienceLevels: [],
  minSalary: '',
  skills: [],
  postedWithinDays: '',
  matchMode: 'all',
};

export interface ActiveFilterChip {
  id: string;
  category: 'workMode' | 'employmentType' | 'experienceLevel' | 'minSalary' | 'skill' | 'postedWithinDays';
  categoryLabel: string;
  value: string;
  displayLabel: string;
  fromPendingInput?: boolean;
}

export function parseSkillTerms(raw: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const part of raw.split(',')) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      terms.push(cleaned);
    }
  }
  return terms;
}

export function mergeUniqueSkills(existing: string[], additions: string[]): string[] {
  const seen = new Set(existing.map((s) => s.toLowerCase()));
  const next = [...existing];
  for (const item of additions) {
    const cleaned = item.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      next.push(cleaned);
    }
  }
  return next;
}

export function getEffectiveSkills(filters: JobFilterState, pendingSkillInput = ''): string[] {
  const pendingTerms = parseSkillTerms(pendingSkillInput);
  return mergeUniqueSkills(filters.skills, pendingTerms);
}

export function getActiveFilterChips(
  filters: JobFilterState,
  pendingSkillInput = ''
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];

  for (const mode of filters.workModes) {
    chips.push({
      id: `workMode:${mode}`,
      category: 'workMode',
      categoryLabel: 'Work Mode',
      value: mode,
      displayLabel: mode,
    });
  }

  for (const type of filters.employmentTypes) {
    chips.push({
      id: `employmentType:${type}`,
      category: 'employmentType',
      categoryLabel: 'Type',
      value: type,
      displayLabel: type,
    });
  }

  for (const level of filters.experienceLevels) {
    chips.push({
      id: `experienceLevel:${level}`,
      category: 'experienceLevel',
      categoryLabel: 'Experience',
      value: level,
      displayLabel: level,
    });
  }

  const parsedSalary = Number(filters.minSalary);
  if (filters.minSalary.trim() && Number.isFinite(parsedSalary) && parsedSalary > 0) {
    chips.push({
      id: 'minSalary',
      category: 'minSalary',
      categoryLabel: 'Min Salary',
      value: filters.minSalary.trim(),
      displayLabel: `$${Math.round(parsedSalary).toLocaleString()}+`,
    });
  }

  const savedSkillKeys = new Set(filters.skills.map((s) => s.toLowerCase()));
  for (const skill of filters.skills) {
    chips.push({
      id: `skill:${skill.toLowerCase()}`,
      category: 'skill',
      categoryLabel: 'Skill',
      value: skill,
      displayLabel: skill,
      fromPendingInput: false,
    });
  }

  for (const pending of parseSkillTerms(pendingSkillInput)) {
    if (!savedSkillKeys.has(pending.toLowerCase())) {
      chips.push({
        id: `skill-pending:${pending.toLowerCase()}`,
        category: 'skill',
        categoryLabel: 'Skill',
        value: pending,
        displayLabel: pending,
        fromPendingInput: true,
      });
    }
  }

  if (filters.postedWithinDays) {
    const opt = POSTED_DATE_OPTIONS.find((o) => o.value === filters.postedWithinDays);
    chips.push({
      id: 'postedWithinDays',
      category: 'postedWithinDays',
      categoryLabel: 'Posted',
      value: filters.postedWithinDays,
      displayLabel: opt ? opt.label : `Last ${filters.postedWithinDays} days`,
    });
  }

  return chips;
}

export function countActiveFilterCategories(
  filters: JobFilterState,
  pendingSkillInput = ''
): number {
  let count = 0;
  if (filters.workModes.length > 0) count++;
  if (filters.employmentTypes.length > 0) count++;
  if (filters.experienceLevels.length > 0) count++;
  const parsedSalary = Number(filters.minSalary);
  if (filters.minSalary.trim() && Number.isFinite(parsedSalary) && parsedSalary > 0) count++;
  if (getEffectiveSkills(filters, pendingSkillInput).length > 0) count++;
  if (filters.postedWithinDays && Number(filters.postedWithinDays) > 0) count++;
  return count;
}

export function filterJobListings(
  jobs: JobListing[],
  filters: JobFilterState,
  pendingSkillInput = '',
  nowMs: number = Date.now()
): JobListing[] {
  const categoryChecks: Array<(job: JobListing) => boolean> = [];

  // Multiple selections within the same category match with OR logic
  if (filters.workModes.length > 0) {
    const allowed = filters.workModes.map((m) => m.toLowerCase());
    categoryChecks.push((job) => allowed.includes((job.work_mode || '').toLowerCase()));
  }

  if (filters.employmentTypes.length > 0) {
    const allowed = filters.employmentTypes.map((t) => t.toLowerCase());
    categoryChecks.push((job) => allowed.includes((job.employment_type || '').toLowerCase()));
  }

  if (filters.experienceLevels.length > 0) {
    const allowed = filters.experienceLevels.map((l) => l.toLowerCase());
    categoryChecks.push((job) => allowed.includes((job.experience_level || '').toLowerCase()));
  }

  const parsedSalary = Number(filters.minSalary);
  if (filters.minSalary.trim() && Number.isFinite(parsedSalary) && parsedSalary > 0) {
    categoryChecks.push((job) => {
      const salaryVal = job.salary_max ?? job.salary_min;
      return Boolean(salaryVal && salaryVal >= parsedSalary);
    });
  }

  const effectiveSkills = getEffectiveSkills(filters, pendingSkillInput);
  if (effectiveSkills.length > 0) {
    const needles = effectiveSkills.map((s) => s.toLowerCase());
    categoryChecks.push((job) => {
      const hay = `${job.skills.join(' ')} ${job.title} ${job.description}`.toLowerCase();
      return needles.some((needle) => hay.includes(needle));
    });
  }

  const postedDays = Number(filters.postedWithinDays);
  if (filters.postedWithinDays && Number.isFinite(postedDays) && postedDays > 0) {
    categoryChecks.push((job) => {
      if (!job.posted_date) return true;
      const postedMs = Date.parse(job.posted_date);
      if (Number.isNaN(postedMs)) return true;
      const diffDays = (nowMs - postedMs) / (1000 * 60 * 60 * 24);
      return diffDays <= postedDays;
    });
  }

  if (categoryChecks.length === 0) {
    return jobs;
  }

  // Different categories combine via AND in default 'all' mode, or OR in optional 'any' mode
  if (filters.matchMode === 'any') {
    return jobs.filter((job) => categoryChecks.some((check) => check(job)));
  }

  return jobs.filter((job) => categoryChecks.every((check) => check(job)));
}
