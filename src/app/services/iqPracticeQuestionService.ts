import {
  iqPracticeQuestionsApi,
  iqPracticeSetsApi,
  type IQPracticeQuestionApiResponse,
  type IQPracticeQuestionCreatePayload,
  type IQPracticeQuestionDifficulty,
  type IQPracticeQuestionUpdatePayload,
  type IQPracticeSetApiResponse,
} from '../../../utils/api-client';

export interface IQPracticeQuestion {
  id: string;
  practiceSetId: string;
  type: string;
  difficulty: IQPracticeQuestionDifficulty;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string | null;
  category: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface IQPracticeQuestionInput {
  practiceSetId: string;
  type: string;
  difficulty: IQPracticeQuestionDifficulty;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation?: string | null;
  category: string;
  sortOrder?: number;
}

/** An admin-defined group of practice questions, as listed (without its questions). */
export interface IQPracticeSetSummary {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  questionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface IQPracticeSetWithQuestions extends IQPracticeSetSummary {
  questions: IQPracticeQuestion[];
}

export interface IQPracticeSetInput {
  name: string;
  sortOrder?: number;
  isActive?: boolean;
}

const toQuestion = (item: IQPracticeQuestionApiResponse): IQPracticeQuestion => ({
  id: item.id,
  practiceSetId: item.practice_set_id,
  type: item.type,
  difficulty: item.difficulty,
  question: item.question,
  options: item.options,
  correctAnswer: item.correct_answer,
  explanation: item.explanation,
  category: item.category,
  sortOrder: item.sort_order,
  createdAt: item.created_at,
  updatedAt: item.updated_at,
});

const toSetSummary = (item: IQPracticeSetApiResponse): IQPracticeSetSummary => ({
  id: item.id,
  name: item.name,
  sortOrder: item.sort_order,
  isActive: item.is_active,
  questionCount: item.question_count,
  createdAt: item.created_at,
  updatedAt: item.updated_at,
});

const toCreatePayload = (
  input: IQPracticeQuestionInput,
): IQPracticeQuestionCreatePayload => ({
  practice_set_id: input.practiceSetId,
  type: input.type,
  difficulty: input.difficulty,
  question: input.question,
  options: input.options,
  correct_answer: input.correctAnswer,
  explanation: input.explanation,
  category: input.category,
  sort_order: input.sortOrder,
});

const toUpdatePayload = (
  input: Partial<IQPracticeQuestionInput>,
): IQPracticeQuestionUpdatePayload => ({
  practice_set_id: input.practiceSetId,
  type: input.type,
  difficulty: input.difficulty,
  question: input.question,
  options: input.options,
  correct_answer: input.correctAnswer,
  explanation: input.explanation,
  category: input.category,
  sort_order: input.sortOrder,
});

const sortQuestions = (questions: IQPracticeQuestion[]) =>
  [...questions].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );

export const iqPracticeQuestionService = {
  async listPublic(): Promise<IQPracticeQuestion[]> {
    return (await iqPracticeQuestionsApi.listPublic()).map(toQuestion);
  },

  async listAdmin(): Promise<IQPracticeQuestion[]> {
    return (await iqPracticeQuestionsApi.listAdmin()).map(toQuestion);
  },

  async create(input: IQPracticeQuestionInput): Promise<IQPracticeQuestion> {
    return toQuestion(await iqPracticeQuestionsApi.create(toCreatePayload(input)));
  },

  async update(
    id: string,
    input: Partial<IQPracticeQuestionInput>,
  ): Promise<IQPracticeQuestion> {
    return toQuestion(await iqPracticeQuestionsApi.update(id, toUpdatePayload(input)));
  },

  async delete(id: string): Promise<void> {
    await iqPracticeQuestionsApi.delete(id);
  },
};

export const iqPracticeSetService = {
  /**
   * Active practice sets in display order, each with its questions in order.
   * Two requests (sets + all questions) instead of one per set.
   */
  async listPublicWithQuestions(): Promise<IQPracticeSetWithQuestions[]> {
    const [sets, questions] = await Promise.all([
      iqPracticeSetsApi.listPublic(),
      iqPracticeQuestionsApi.listPublic(),
    ]);

    const questionsBySet = new Map<string, IQPracticeQuestion[]>();
    questions.map(toQuestion).forEach((question) => {
      const list = questionsBySet.get(question.practiceSetId) ?? [];
      list.push(question);
      questionsBySet.set(question.practiceSetId, list);
    });

    return sets.map((set) => ({
      ...toSetSummary(set),
      questions: sortQuestions(questionsBySet.get(set.id) ?? []),
    }));
  },

  async listAdmin(): Promise<IQPracticeSetSummary[]> {
    return (await iqPracticeSetsApi.listAdmin()).map(toSetSummary);
  },

  async create(input: IQPracticeSetInput): Promise<IQPracticeSetSummary> {
    return toSetSummary(
      await iqPracticeSetsApi.create({
        name: input.name,
        sort_order: input.sortOrder,
        is_active: input.isActive,
      }),
    );
  },

  async update(id: string, input: Partial<IQPracticeSetInput>): Promise<IQPracticeSetSummary> {
    return toSetSummary(
      await iqPracticeSetsApi.update(id, {
        name: input.name,
        sort_order: input.sortOrder,
        is_active: input.isActive,
      }),
    );
  },

  async delete(id: string): Promise<void> {
    await iqPracticeSetsApi.delete(id);
  },

  /** Adds questions to a set in one request; the backend saves all of them or none. */
  async bulkCreateQuestions(
    setId: string,
    inputs: Array<Omit<IQPracticeQuestionInput, 'practiceSetId'>>,
  ): Promise<IQPracticeQuestion[]> {
    const questions = inputs.map((input) => {
      const { practice_set_id: _unused, ...rest } = toCreatePayload({ ...input, practiceSetId: setId });
      return rest;
    });
    return (await iqPracticeSetsApi.bulkCreateQuestions(setId, { questions })).map(toQuestion);
  },
};
