import type {
  IQPracticeQuestion,
  IQPracticeSetWithQuestions,
} from '../services/iqPracticeQuestionService';

export interface IQPracticeSet {
  id: string;
  name: string;
  /** 1-based position among the sets shown, shown to users as "Practice Test N". */
  number: number;
  questions: IQPracticeQuestion[];
  difficultyCounts: Record<IQPracticeQuestion['difficulty'], number>;
}

/**
 * Turns the admin-defined practice sets into numbered sets for practice mode.
 *
 * Sets arrive in their admin sort order; empty sets are skipped. A set's number
 * is its position in that list, and practice results are stored against it, so
 * reordering or emptying sets in the admin panel changes which set a past
 * result is shown under.
 */
export const buildPracticeSets = (sets: IQPracticeSetWithQuestions[]): IQPracticeSet[] =>
  sets
    .filter((set) => set.questions.length > 0)
    .map((set, index) => {
      const difficultyCounts = { easy: 0, medium: 0, hard: 0 };
      set.questions.forEach((question) => {
        difficultyCounts[question.difficulty] += 1;
      });

      return {
        id: set.id,
        name: set.name,
        number: index + 1,
        questions: set.questions,
        difficultyCounts,
      };
    });

export const formatPracticeSetLabel = (setNumber: number) => `Practice Test ${setNumber}`;
