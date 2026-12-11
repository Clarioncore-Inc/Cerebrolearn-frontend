import type { IQPracticeQuestion } from '../services/iqPracticeQuestionService';
import type { IQTestType } from './iqTestTypes';

/** No set has more than this many questions; sizes are balanced within that limit. */
export const PRACTICE_SET_MAX_SIZE = 10;

export interface IQPracticeSet {
  /** 1-based set number, shown to users as "Practice Test N". */
  number: number;
  questions: IQPracticeQuestion[];
  difficultyCounts: Record<IQPracticeQuestion['difficulty'], number>;
}

/**
 * Splits a test's practice questions into fixed, non-overlapping sets.
 *
 * Questions are ordered by their admin-defined sort order, so ordering questions
 * from easy to hard in the admin panel gives progressively harder sets. Set
 * membership is positional: adding or reordering questions can move questions
 * between sets.
 */
export const buildPracticeSets = (
  questions: IQPracticeQuestion[],
  testType: IQTestType,
): IQPracticeSet[] => {
  const ordered = questions
    .filter((question) => question.tests.includes(testType))
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );

  if (!ordered.length) return [];

  const setCount = Math.ceil(ordered.length / PRACTICE_SET_MAX_SIZE);
  const baseSize = Math.floor(ordered.length / setCount);
  const remainder = ordered.length % setCount;

  const sets: IQPracticeSet[] = [];
  let start = 0;
  for (let index = 0; index < setCount; index += 1) {
    const size = baseSize + (index < remainder ? 1 : 0);
    const setQuestions = ordered.slice(start, start + size);
    start += size;

    const difficultyCounts = { easy: 0, medium: 0, hard: 0 };
    setQuestions.forEach((question) => {
      difficultyCounts[question.difficulty] += 1;
    });

    sets.push({ number: index + 1, questions: setQuestions, difficultyCounts });
  }

  return sets;
};

export const formatPracticeSetLabel = (setNumber: number) => `Practice Test ${setNumber}`;
