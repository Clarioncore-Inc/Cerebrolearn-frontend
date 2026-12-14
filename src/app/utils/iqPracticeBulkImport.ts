import type { IQPracticeQuestionDifficulty } from '../../../utils/api-client';
import type { IQPracticeQuestionInput } from '../services/iqPracticeQuestionService';
import { IQ_KPI_OPTIONS, type IQKpiLabel } from './iqKpis';

/** The backend accepts at most this many questions per bulk request. */
export const BULK_UPLOAD_MAX_QUESTIONS = 200;

export type BulkQuestionInput = Omit<IQPracticeQuestionInput, 'practiceSetId'>;

export interface BulkImportRow {
  /** 1-based line (CSV, counting the header as line 1) or item number (JSON). */
  rowNumber: number;
  /** Raw question text, for display even when the row is invalid. */
  questionText: string;
  input: BulkQuestionInput | null;
  errors: string[];
}

export interface BulkImportResult {
  rows: BulkImportRow[];
  /** Problems with the file as a whole (unreadable, missing columns, too many rows). */
  fileErrors: string[];
}

const DIFFICULTIES: IQPracticeQuestionDifficulty[] = ['easy', 'medium', 'hard'];
const DEFAULT_TYPE = 'pattern';

const LEGACY_CATEGORIES: Record<string, IQKpiLabel> = {
  'logical reasoning': 'Working Memory',
  mathematical: 'Working Memory',
  'spatial awareness': 'Spatial Reasoning',
  'verbal reasoning': 'Verbal Intelligence',
};

const CSV_TEMPLATE_HEADERS = [
  'question',
  'option_1',
  'option_2',
  'option_3',
  'option_4',
  'correct_option',
  'difficulty',
  'category',
  'type',
  'explanation',
  'sort_order',
];

export const BULK_CSV_TEMPLATE = [
  CSV_TEMPLATE_HEADERS.join(','),
  '"What comes next: 2, 4, 8, 16, ?",24,32,30,64,B,easy,Pattern Recognition,pattern,"Each number doubles.",',
  '"Which shape completes the matrix?",A,B,C,D,3,medium,Spatial Reasoning,spatial,,',
].join('\n');

/**
 * Parses CSV text (RFC 4180: quoted fields, "" escapes, newlines inside quotes).
 * Returns rows of raw cell strings; blank lines are dropped.
 */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const source = text.replace(/^﻿/, '');

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];

    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  row.push(field);
  rows.push(row);

  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
};

/** "Correct Option", "correct-option" and "correctOption" all become "correct_option". */
const normalizeKey = (key: string) =>
  key
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

const asText = (value: unknown): string =>
  value === null || value === undefined ? '' : String(value).trim();

const matchCategory = (raw: string): IQKpiLabel | null => {
  const lower = raw.toLowerCase();
  return (
    IQ_KPI_OPTIONS.find((option) => option.toLowerCase() === lower) ??
    LEGACY_CATEGORIES[lower] ??
    null
  );
};

/**
 * The correct option as a 0-based index. Accepts a 1-based position ("2"),
 * a letter ("B"), or the option's exact text. A number or letter is read as a
 * position first, and as option text only if that position doesn't exist.
 */
const resolveCorrectIndex = (raw: string, options: string[]): number | null => {
  if (/^\d+$/.test(raw)) {
    const index = Number(raw) - 1;
    if (index >= 0 && index < options.length) return index;
  } else if (/^[a-z]$/i.test(raw)) {
    const index = raw.toUpperCase().charCodeAt(0) - 65;
    if (index < options.length) return index;
  }
  const byText = options.findIndex((option) => option.toLowerCase() === raw.toLowerCase());
  return byText >= 0 ? byText : null;
};

/** Collects options from an `options` array, or from option_1, option_2… keys in order. */
const collectOptions = (record: Record<string, unknown>): string[] => {
  if (Array.isArray(record.options)) {
    return record.options.map(asText).filter(Boolean);
  }
  return Object.keys(record)
    .map((key) => ({ key, match: /^option_?(\d+)$/.exec(key) }))
    .filter((entry): entry is { key: string; match: RegExpExecArray } => entry.match !== null)
    .sort((a, b) => Number(a.match[1]) - Number(b.match[1]))
    .map((entry) => asText(record[entry.key]))
    .filter(Boolean);
};

/** Validates one question record (keys already normalized), mirroring the backend's rules. */
const toRow = (record: Record<string, unknown>, rowNumber: number): BulkImportRow => {
  const errors: string[] = [];
  const question = asText(record.question);
  const options = collectOptions(record);
  const difficultyRaw = asText(record.difficulty).toLowerCase();
  const categoryRaw = asText(record.category);
  const type = asText(record.type) || DEFAULT_TYPE;
  const explanation = asText(record.explanation);
  const sortOrderRaw = asText(record.sort_order);

  if (!question) errors.push('Question is empty.');
  if (options.length < 2) errors.push('Needs at least two options.');

  let correctAnswer: number | null = null;
  if (record.correct_answer !== undefined && asText(record.correct_answer) !== '') {
    // JSON in the API's own shape: 0-based index.
    const value = Number(record.correct_answer);
    correctAnswer = Number.isInteger(value) && value >= 0 && value < options.length ? value : null;
    if (correctAnswer === null) errors.push('correct_answer must be a 0-based index of an option.');
  } else {
    const raw = asText(record.correct_option);
    if (!raw) errors.push('Correct option is missing.');
    else {
      correctAnswer = resolveCorrectIndex(raw, options);
      if (correctAnswer === null) errors.push(`Correct option "${raw}" doesn't match an option.`);
    }
  }

  const difficulty = DIFFICULTIES.find((level) => level === difficultyRaw) ?? null;
  if (!difficulty) {
    errors.push(difficultyRaw ? `Difficulty "${difficultyRaw}" must be easy, medium or hard.` : 'Difficulty is missing.');
  }

  const category = categoryRaw ? matchCategory(categoryRaw) : null;
  if (!category) {
    errors.push(
      categoryRaw
        ? `Category "${categoryRaw}" must be one of: ${IQ_KPI_OPTIONS.join(', ')}.`
        : 'Category is missing.',
    );
  }

  let sortOrder: number | undefined;
  if (sortOrderRaw) {
    const value = Number(sortOrderRaw);
    if (!Number.isInteger(value) || value < 0) errors.push('Sort order must be a whole number, 0 or more.');
    else sortOrder = value;
  }

  const input =
    errors.length === 0 && difficulty && category && correctAnswer !== null
      ? {
          type,
          difficulty,
          question,
          options,
          correctAnswer,
          explanation: explanation || null,
          category,
          sortOrder,
        }
      : null;

  return { rowNumber, questionText: question, input, errors };
};

const normalizeRecord = (record: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(record).map(([key, value]) => [normalizeKey(key), value]));

const parseCsvQuestions = (text: string): BulkImportResult => {
  const [header, ...dataRows] = parseCsv(text);
  if (!header) return { rows: [], fileErrors: ['The file is empty.'] };

  const keys = header.map(normalizeKey);
  const missing = ['question', 'correct_option', 'difficulty', 'category'].filter(
    (key) => !keys.includes(key),
  );
  if (!keys.some((key) => /^option_?\d+$/.test(key))) missing.push('option_1, option_2 (and so on)');
  if (missing.length) {
    return { rows: [], fileErrors: [`Missing column(s): ${missing.join(', ')}. Download the template to see the expected columns.`] };
  }

  const rows = dataRows.map((cells, index) => {
    const record: Record<string, unknown> = {};
    keys.forEach((key, column) => {
      record[key] = cells[column] ?? '';
    });
    // +2: line 1 is the header, and rows are 1-based.
    return toRow(record, index + 2);
  });
  return { rows, fileErrors: [] };
};

const parseJsonQuestions = (text: string): BulkImportResult => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return { rows: [], fileErrors: [`Invalid JSON: ${error instanceof Error ? error.message : 'could not parse.'}`] };
  }

  const items = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { questions?: unknown }).questions)
      ? (data as { questions: unknown[] }).questions
      : null;
  if (!items) {
    return { rows: [], fileErrors: ['JSON must be an array of questions, or an object with a "questions" array.'] };
  }

  const rows = items.map((item, index) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? toRow(normalizeRecord(item as Record<string, unknown>), index + 1)
      : { rowNumber: index + 1, questionText: '', input: null, errors: ['Each item must be an object.'] },
  );
  return { rows, fileErrors: [] };
};

/** Parses pasted or uploaded text; JSON if it starts with [ or {, CSV otherwise. */
export const parseBulkQuestions = (text: string): BulkImportResult => {
  const trimmed = text.trim();
  if (!trimmed) return { rows: [], fileErrors: [] };

  const result = /^[[{]/.test(trimmed) ? parseJsonQuestions(trimmed) : parseCsvQuestions(text);

  if (!result.fileErrors.length && result.rows.length === 0) {
    result.fileErrors.push('No questions found.');
  }
  if (result.rows.length > BULK_UPLOAD_MAX_QUESTIONS) {
    result.fileErrors.push(
      `Found ${result.rows.length} questions; upload at most ${BULK_UPLOAD_MAX_QUESTIONS} at a time. Split the file and upload it in parts.`,
    );
  }
  return result;
};
