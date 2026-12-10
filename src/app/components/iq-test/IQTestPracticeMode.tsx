"use client";

import React, { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  CheckCircle,
  XCircle,
  Lightbulb,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Trophy,
  Target,
  ListChecks
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Progress } from '../ui/progress';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';
import { Label } from '../ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import { toast } from 'sonner@2.0.3';
import { useAuth } from '../../contexts/AuthContext';
import {
  iqPracticeQuestionService,
  type IQPracticeQuestion,
} from '../../services/iqPracticeQuestionService';
import {
  iqPracticeResultService,
  type IQPracticeResult,
  type IQPracticeResultInput,
} from '../../services/iqPracticeResultService';
import { normalizeIQKpiCategory } from '../../utils/iqKpis';
import { formatIQTestType, type IQTestType } from '../../utils/iqTestTypes';
import { buildPracticeSets, formatPracticeSetLabel } from '../../utils/iqPracticeSets';

interface IQTestPracticeModeProps {
  onNavigate: (page: string, data?: any) => void;
  allowedTestTypes?: IQTestType[];
  bookedTestLabel?: string;
}

type PracticeTestType = IQTestType;
type PracticeQuestion = IQPracticeQuestion;
type ExitAction = 'restart' | 'change-set' | 'home';

const practiceTestOptions: Array<{
  value: PracticeTestType;
  title: string;
  description: string;
  highlights: string[];
}> = [
  {
    value: 'culture_fair_intelligence_test',
    title: 'Culture Fair Intelligence Test',
    description:
      'Practice with non-verbal, pattern-based, and spatial reasoning questions designed to reduce language bias.',
    highlights: [
      'Pattern and matrix-style reasoning',
      'Quantitative and spatial questions',
      'Lower emphasis on vocabulary and verbal analogies',
    ],
  },
  {
    value: 'weschler_intelligence_test',
    title: 'Wechsler Intelligence Test',
    description:
      'Practice with a broader mix of verbal, logical, numerical, and reasoning tasks inspired by Wechsler-style domains.',
    highlights: [
      'Verbal and logical reasoning prompts',
      'Working-memory-style numeric tasks',
      'Broader mix of question categories',
    ],
  },
  {
    value: 'wechsler_intelligence_scale_for_children',
    title: 'Wechsler Intelligence Scale for Children (WISC)',
    description:
      'Child-focused practice with age-appropriate verbal, reasoning, and working-memory-style questions inspired by the WISC.',
    highlights: [
      'Designed for children and younger learners',
      'Balanced verbal, pattern, and number tasks',
      'Friendly practice across core cognitive skills',
    ],
  },
  {
    value: 'stanford_binet',
    title: 'Stanford-Binet',
    description:
      'Practice with a broad mix of fluid reasoning, quantitative, verbal, and visual-spatial questions inspired by Stanford-Binet testing domains.',
    highlights: [
      'Fluid reasoning and knowledge-style prompts',
      'Quantitative and visual-spatial practice',
      'Wide-ranging cognitive skill coverage',
    ],
  },
  {
    value: 'ravens_progressive_matrices',
    title: "Raven's Progressive Matrices",
    description:
      'Practice with non-verbal matrix, pattern, and visual reasoning questions inspired by Raven-style assessments.',
    highlights: [
      'Strong focus on matrices and abstract patterns',
      'Minimal language demands',
      'Visual reasoning and spatial analysis',
    ],
  },
];

export function IQTestPracticeMode({ onNavigate, allowedTestTypes = [], bookedTestLabel }: IQTestPracticeModeProps) {
  const { user } = useAuth();
  const hasPracticeAccess = allowedTestTypes.length > 0;
  const [selectedTestType, setSelectedTestType] =
    useState<PracticeTestType | null>(null);
  // 1-based practice set within the selected test; null while choosing a set.
  const [selectedSetNumber, setSelectedSetNumber] = useState<number | null>(null);
  const [pastResults, setPastResults] = useState<IQPracticeResult[]>([]);
  const [resultsVersion, setResultsVersion] = useState(0);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [score, setScore] = useState(0);
  // Per question: null until answered, then whether the first attempt was correct.
  const [questionOutcomes, setQuestionOutcomes] = useState<Array<boolean | null>>([]);
  // Per question: the option index submitted on the first attempt, so it can be shown on revisit.
  const [submittedAnswers, setSubmittedAnswers] = useState<Array<number | null>>([]);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [practiceQuestions, setPracticeQuestions] = useState<PracticeQuestion[]>([]);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(true);
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  // Set when the user tries to leave or restart a session that has answered questions.
  const [pendingExit, setPendingExit] = useState<ExitAction | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadQuestions = async () => {
      setIsLoadingQuestions(true);
      try {
        const questions = await iqPracticeQuestionService.listPublic();
        if (!isMounted) return;
        setPracticeQuestions(questions);
        setQuestionsError(null);
      } catch (error) {
        if (!isMounted) return;
        setQuestionsError(
          error instanceof Error
            ? error.message
            : 'Unable to load practice questions right now.',
        );
      } finally {
        if (isMounted) {
          setIsLoadingQuestions(false);
        }
      }
    };

    loadQuestions();
    return () => {
      isMounted = false;
    };
  }, [loadAttempt]);

  // Past attempts, used to show the last and best score for each practice set.
  useEffect(() => {
    if (!user?.id) return;
    let isMounted = true;
    iqPracticeResultService
      .list(user.id)
      .then((results) => {
        if (isMounted) setPastResults(results);
      })
      .catch(() => undefined);
    return () => {
      isMounted = false;
    };
  }, [user?.id, resultsVersion]);

  const availablePracticeTestOptions = hasPracticeAccess
    ? practiceTestOptions.filter((option) => allowedTestTypes.includes(option.value))
    : [];

  const practiceSetsByTest = useMemo(
    () =>
      new Map(
        practiceTestOptions.map((option) => [
          option.value,
          buildPracticeSets(practiceQuestions, option.value),
        ]),
      ),
    [practiceQuestions],
  );

  const testSets = selectedTestType ? practiceSetsByTest.get(selectedTestType) ?? [] : [];
  const activeSet = testSets.find((set) => set.number === selectedSetNumber) ?? null;
  const activeQuestions = activeSet?.questions ?? [];
  const selectedTest = practiceTestOptions.find(
    (option) => option.value === selectedTestType,
  );
  const question = activeQuestions[currentQuestion];
  const totalQuestions = activeQuestions.length;
  const progress = totalQuestions
    ? ((currentQuestion + 1) / totalQuestions) * 100
    : 0;
  const isLastQuestion = totalQuestions > 0 && currentQuestion === totalQuestions - 1;
  const isCorrect = question ? selectedAnswer === question.correctAnswer : false;
  const answeredCount = questionOutcomes.filter((outcome) => outcome !== null).length;

  // Picking a test opens its set list; a test with a single set starts straight away.
  const selectTestType = (testType: PracticeTestType) => {
    const sets = practiceSetsByTest.get(testType) ?? [];

    if (!sets.length) {
      toast.error('No practice questions are configured for this test yet.');
      return;
    }

    if (sets.length === 1) {
      startPractice(testType, 1);
      return;
    }

    setSelectedTestType(testType);
    setSelectedSetNumber(null);
  };

  const startPractice = (testType: PracticeTestType, setNumber: number) => {
    const set = practiceSetsByTest.get(testType)?.find((item) => item.number === setNumber);
    const questionCount = set?.questions.length ?? 0;

    if (!questionCount) {
      toast.error('No practice questions are configured for this test yet.');
      return;
    }

    setSelectedTestType(testType);
    setSelectedSetNumber(setNumber);
    setCurrentQuestion(0);
    setSelectedAnswer(null);
    setShowFeedback(false);
    setScore(0);
    setQuestionOutcomes(new Array(questionCount).fill(null));
    setSubmittedAnswers(new Array(questionCount).fill(null));
    setStartedAt(Date.now());
  };

  const handleAnswerSelect = (answerIndex: number) => {
    if (!showFeedback) {
      setSelectedAnswer(answerIndex);
    }
  };

  const handleSubmitAnswer = () => {
    if (!question) return;

    if (selectedAnswer === null) {
      toast.error('Please select an answer');
      return;
    }

    setShowFeedback(true);

    const isFirstAttempt = questionOutcomes[currentQuestion] == null;

    // Update score if correct and not already answered
    if (isCorrect && isFirstAttempt) {
      setScore(score + 1);
      toast.success('Correct! 🎉');
    } else if (!isCorrect) {
      toast.error('Not quite. Check the explanation below.');
    }

    // Record the first-attempt outcome only, so revisiting a question can't change it
    if (isFirstAttempt) {
      const newOutcomes = [...questionOutcomes];
      newOutcomes[currentQuestion] = isCorrect;
      setQuestionOutcomes(newOutcomes);

      const newSubmitted = [...submittedAnswers];
      newSubmitted[currentQuestion] = selectedAnswer;
      setSubmittedAnswers(newSubmitted);
    }
  };

  // Navigate to a question, restoring the answer submitted for it (if any) with its feedback.
  const goToQuestion = (index: number) => {
    const previousAnswer = submittedAnswers[index] ?? null;
    setCurrentQuestion(index);
    setSelectedAnswer(previousAnswer);
    setShowFeedback(previousAnswer !== null);
  };

  const savePracticeResult = async () => {
    if (!user?.id || !selectedTestType || answeredCount === 0) return;

    const categoryBreakdown: IQPracticeResultInput['categoryBreakdown'] = {};
    activeQuestions.forEach((practiceQuestion, index) => {
      const outcome = questionOutcomes[index];
      if (outcome == null) return;

      const category = normalizeIQKpiCategory(practiceQuestion.category);
      const entry = categoryBreakdown[category] ?? { correct: 0, total: 0 };
      entry.total += 1;
      if (outcome) entry.correct += 1;
      categoryBreakdown[category] = entry;
    });

    try {
      await iqPracticeResultService.save(user.id, {
        testType: selectedTestType,
        practiceSet: selectedSetNumber ?? undefined,
        completedAt: new Date().toISOString(),
        correctAnswers: questionOutcomes.filter((outcome) => outcome === true).length,
        totalQuestions: answeredCount,
        timeTakenSeconds: Math.round((Date.now() - startedAt) / 1000),
        categoryBreakdown,
      });
      setResultsVersion((version) => version + 1);
    } catch {
      toast.error('Your practice score could not be saved to your progress history.');
    }
  };

  const handleNextQuestion = () => {
    if (isLastQuestion) {
      void savePracticeResult();
      toast.success(`Practice complete! Score: ${score}/${totalQuestions}. Saved to your Practice Progress.`);
      handleChangeSet();
      return;
    }

    goToQuestion(currentQuestion + 1);
  };

  const handlePreviousQuestion = () => {
    if (currentQuestion > 0) {
      goToQuestion(currentQuestion - 1);
    }
  };

  const handleRestart = () => {
    setCurrentQuestion(0);
    setSelectedAnswer(null);
    setShowFeedback(false);
    setScore(0);
    setQuestionOutcomes(new Array(totalQuestions).fill(null));
    setSubmittedAnswers(new Array(totalQuestions).fill(null));
    setStartedAt(Date.now());
  };

  const resetSession = () => {
    setCurrentQuestion(0);
    setSelectedAnswer(null);
    setShowFeedback(false);
    setScore(0);
    setQuestionOutcomes([]);
    setSubmittedAnswers([]);
  };

  // Back to the set list, or to the test list when the test has only one set.
  const handleChangeSet = () => {
    resetSession();
    setSelectedSetNumber(null);
    if (testSets.length <= 1) {
      setSelectedTestType(null);
    }
  };

  const handleChangeTest = () => {
    resetSession();
    setSelectedSetNumber(null);
    setSelectedTestType(null);
  };

  const hasUnfinishedProgress = selectedTestType !== null && answeredCount > 0;

  // Warn before closing or reloading the tab mid-session (the browser shows its own message).
  useEffect(() => {
    if (!hasUnfinishedProgress) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnfinishedProgress]);

  const performExit = (action: ExitAction) => {
    switch (action) {
      case 'restart':
        handleRestart();
        toast.success('Practice mode restarted!');
        break;
      case 'change-set':
        handleChangeSet();
        break;
      case 'home':
        onNavigate('/dashboard');
        break;
    }
  };

  // Leaving or restarting with answered questions asks first; with none, it just goes.
  const requestExit = (action: ExitAction) => {
    if (hasUnfinishedProgress) {
      setPendingExit(action);
    } else {
      performExit(action);
    }
  };

  const confirmExit = () => {
    if (!pendingExit) return;
    void savePracticeResult();
    toast.success(
      `Your ${answeredCount} answered question${answeredCount === 1 ? ' was' : 's were'} saved to your Practice Progress.`,
    );
    performExit(pendingExit);
    setPendingExit(null);
  };

  const getDifficultyColor = (difficulty: string) => {
    switch (difficulty) {
      case 'easy': return 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400';
      case 'medium': return 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400';
      case 'hard': return 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  if (!hasPracticeAccess) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-background via-accent/20 to-background py-10">
        <div className="mx-auto max-w-3xl px-6">
          <Card>
            <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
              <Brain className="h-10 w-10 text-primary" />
              <div>
                <h2 className="text-2xl font-bold">Book an IQ test to unlock practice</h2>
                <p className="text-muted-foreground">
                  Practice test becomes available after you book an IQ test. Once booked, you will see the practice test that matches your booking.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button onClick={() => onNavigate('book-psychologist', { backPage: 'dashboard' })}>
                  Book IQ Test
                </Button>
                <Button variant="outline" onClick={() => onNavigate('/dashboard')}>
                  Back to Dashboard
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (!selectedTestType) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-background via-accent/20 to-background py-10">
        <div className="mx-auto max-w-5xl px-6">
          <div className="mb-12 text-center">
            <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary">
              <Brain className="h-8 w-8 text-white" />
            </div>
            <h1 className="mb-3 text-4xl font-bold text-foreground">
              Select Your Practice Test
            </h1>
            <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
              {availablePracticeTestOptions.length === 1
                ? `Your practice track is ${bookedTestLabel ?? formatIQTestType(availablePracticeTestOptions[0]?.value)}.`
                : 'Choose the practice track that matches your booked IQ test.'}
            </p>
          </div>

          {questionsError && !isLoadingQuestions ? (
            <div className="mb-6 flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
              <p>{questionsError}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              >
                <RotateCcw className="mr-1 h-4 w-4" />
                Retry
              </Button>
            </div>
          ) : null}

          <div className={`grid gap-8 ${availablePracticeTestOptions.length === 1 ? 'justify-items-center' : 'md:grid-cols-2 xl:grid-cols-3'}`}>
            {availablePracticeTestOptions.map((option) => {
              const optionSets = practiceSetsByTest.get(option.value) ?? [];
              const questionCount = optionSets.reduce((sum, set) => sum + set.questions.length, 0);
              // Only startable once questions have loaded and this track actually has some.
              const isStartable = !isLoadingQuestions && !questionsError && questionCount > 0;
              const questionCountLabel = isLoadingQuestions
                ? 'Loading questions…'
                : questionsError
                  ? 'Questions unavailable'
                  : questionCount === 0
                    ? 'No questions available yet'
                    : optionSets.length > 1
                      ? `${optionSets.length} practice tests · ${questionCount} questions`
                      : `${questionCount} question${questionCount === 1 ? '' : 's'} available`;

              return (
                <div
                  key={option.value}
                  onClick={isStartable ? () => selectTestType(option.value) : undefined}
                  aria-disabled={!isStartable}
                  className={`group rounded-2xl border-2 border-border bg-gradient-to-br from-card to-muted/30 p-8 transition-all dark:from-slate-900 dark:to-slate-950 ${isStartable ? 'cursor-pointer hover:scale-[1.02] hover:border-primary hover:shadow-xl' : 'cursor-not-allowed opacity-60'} ${availablePracticeTestOptions.length === 1 ? 'w-full max-w-2xl text-center' : ''}`}
                >
                  <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-primary text-white">
                    {option.value === 'culture_fair_intelligence_test' ||
                    option.value === 'ravens_progressive_matrices' ? (
                      <Target className="h-10 w-10" />
                    ) : (
                      <Brain className="h-10 w-10" />
                    )}
                  </div>

                  <h2 className="mb-3 text-2xl font-bold text-foreground">
                    {option.title}
                  </h2>
                  <p className="mb-6 text-muted-foreground">
                    {option.description}
                  </p>

                  <p className="mb-4 text-sm font-medium text-primary/80">
                    {questionCountLabel}
                  </p>

                  <ul className={`space-y-2 text-sm text-foreground/80 ${availablePracticeTestOptions.length === 1 ? 'mx-auto max-w-xl text-center' : 'text-left'}`}>
                    {option.highlights.map((highlight) => (
                      <li key={highlight} className={`flex gap-2 ${availablePracticeTestOptions.length === 1 ? 'justify-center text-center' : 'items-start'}`}>
                        <CheckCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />
                        <span>{highlight}</span>
                      </li>
                    ))}
                  </ul>

                  {isStartable ? (
                    <div className={`mt-8 inline-flex items-center gap-2 font-semibold text-primary transition-all group-hover:gap-3 ${availablePracticeTestOptions.length === 1 ? 'justify-center' : ''}`}>
                      {optionSets.length > 1 ? 'Choose a Practice Test' : 'Start Practice'}
                      <ArrowRight className="h-5 w-5" />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="mt-10 text-center">
            <Button variant="ghost" onClick={() => onNavigate('/dashboard')}>
              ← Back to IQ Test Home
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (selectedSetNumber === null) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-background via-accent/20 to-background py-10">
        <div className="mx-auto max-w-5xl px-6">
          <div className="mb-10 text-center">
            <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary">
              <ListChecks className="h-8 w-8 text-white" />
            </div>
            <h1 className="mb-3 text-4xl font-bold text-foreground">
              {selectedTest?.title}
            </h1>
            <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
              Each practice test has its own questions, so you can retake the track without
              seeing the same ones. Later tests tend to be harder.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {testSets.map((set) => {
              const setResults = pastResults.filter(
                (result) =>
                  result.testType === selectedTestType && result.practiceSet === set.number,
              );
              const lastResult = setResults[setResults.length - 1];
              const bestAccuracy = setResults.length
                ? Math.max(...setResults.map((result) => result.accuracy))
                : null;
              const difficultyMix = (['easy', 'medium', 'hard'] as const)
                .filter((level) => set.difficultyCounts[level] > 0)
                .map((level) => `${set.difficultyCounts[level]} ${level}`)
                .join(' · ');

              return (
                <button
                  key={set.number}
                  type="button"
                  onClick={() => selectedTestType && startPractice(selectedTestType, set.number)}
                  className="group flex flex-col rounded-2xl border-2 border-border bg-gradient-to-br from-card to-muted/30 p-6 text-left transition-all hover:scale-[1.02] hover:border-primary hover:shadow-xl dark:from-slate-900 dark:to-slate-950"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="text-xl font-bold text-foreground">
                      {formatPracticeSetLabel(set.number)}
                    </h2>
                    {lastResult ? (
                      <Badge variant="secondary">Attempted</Badge>
                    ) : (
                      <Badge variant="outline">New</Badge>
                    )}
                  </div>

                  <p className="text-sm font-medium text-primary/80">
                    {set.questions.length} question{set.questions.length === 1 ? '' : 's'}
                  </p>
                  <p className="mb-4 text-sm text-muted-foreground">{difficultyMix}</p>

                  <div className="mt-auto space-y-1 text-sm text-foreground/80">
                    {lastResult ? (
                      <>
                        <p>
                          Last attempt: {lastResult.correctAnswers}/{lastResult.totalQuestions} correct
                          {lastResult.totalQuestions < set.questions.length
                            ? ` (${lastResult.totalQuestions} of ${set.questions.length} answered)`
                            : ''}
                        </p>
                        <p>Best accuracy: {bestAccuracy}%</p>
                      </>
                    ) : (
                      <p className="text-muted-foreground">Not attempted yet</p>
                    )}
                  </div>

                  <div className="mt-6 inline-flex items-center gap-2 font-semibold text-primary transition-all group-hover:gap-3">
                    {lastResult ? 'Retake' : 'Start'}
                    <ArrowRight className="h-5 w-5" />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-10 text-center">
            <Button variant="ghost" onClick={handleChangeTest}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Test Choice
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!question) {
    return (
      <div className="min-h-screen bg-background py-8">
        <div className="container mx-auto max-w-3xl px-6">
          <Card>
            <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
              <Brain className="h-10 w-10 text-primary" />
              <div>
                <h2 className="text-2xl font-bold">No questions available</h2>
                <p className="text-muted-foreground">
                  This test track does not have any practice questions configured right now.
                </p>
              </div>
              <Button variant="outline" onClick={handleChangeTest}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Test Choice
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background py-8">
      <div className="container mx-auto px-6 max-w-4xl">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-primary to-secondary rounded-full mb-4">
            <Brain className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-4xl font-bold mb-2">{selectedTest?.title}</h1>
          {testSets.length > 1 ? (
            <p className="mb-1 font-semibold text-primary">
              {formatPracticeSetLabel(selectedSetNumber)} of {testSets.length}
            </p>
          ) : null}
          <p className="text-muted-foreground">
            Practice with instant feedback and explanations when available
          </p>
          <div className="mt-4">
            <Button variant="outline" size="sm" onClick={() => requestExit('change-set')}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              {testSets.length > 1 ? 'Back to Practice Tests' : 'Back to Test Choice'}
            </Button>
          </div>
        </div>

        {/* Progress Bar */}
        <Card className="mb-6">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">
                Question {currentQuestion + 1} of {totalQuestions}
              </span>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">
                  Score: {score}/{totalQuestions}
                </span>
                <Button size="sm" variant="ghost" onClick={() => requestExit('restart')}>
                  <RotateCcw className="h-4 w-4 mr-1" />
                  Restart
                </Button>
              </div>
            </div>
            <Progress value={progress} className="h-2" />
          </CardContent>
        </Card>

        {/* Question Card */}
        <Card className="mb-6">
          <CardHeader>
            <div className="flex items-center justify-between mb-2">
              <Badge className={getDifficultyColor(question.difficulty)}>
                {question.difficulty.charAt(0).toUpperCase() + question.difficulty.slice(1)}
              </Badge>
              <Badge variant="outline">{normalizeIQKpiCategory(question.category)}</Badge>
            </div>
            <CardTitle className="text-2xl">{question.question}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Answer Options */}
            <RadioGroup
              value={selectedAnswer?.toString()}
              onValueChange={(value) => handleAnswerSelect(parseInt(value))}
              disabled={showFeedback}
            >
              <div className="space-y-3">
                {question.options.map((option, index) => {
                  const isSelected = selectedAnswer === index;
                  const isCorrectOption = index === question.correctAnswer;
                  const showCorrect = showFeedback && isCorrectOption;
                  const showIncorrect = showFeedback && isSelected && !isCorrect;

                  return (
                    <div
                      key={index}
                      className={`flex items-center space-x-3 p-4 rounded-lg border-2 transition-all cursor-pointer ${
                        showCorrect
                          ? 'border-green-500 bg-green-50 text-green-900 dark:border-green-400 dark:bg-green-950/45 dark:text-green-50'
                          : showIncorrect
                          ? 'border-red-500 bg-red-50 text-red-900 dark:border-red-400 dark:bg-red-950/45 dark:text-red-50'
                          : isSelected
                          ? 'border-primary bg-primary/5 text-foreground'
                          : 'border-border text-foreground hover:border-primary/50'
                      }`}
                      onClick={() => handleAnswerSelect(index)}
                    >
                      <RadioGroupItem value={index.toString()} id={`option-${index}`} />
                      <Label
                        htmlFor={`option-${index}`}
                        className="flex flex-1 cursor-pointer items-center justify-between"
                      >
                        <span>{option}</span>
                        {showCorrect && (
                          <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-300" />
                        )}
                        {showIncorrect && (
                          <XCircle className="h-5 w-5 text-red-600 dark:text-red-300" />
                        )}
                      </Label>
                    </div>
                  );
                })}
              </div>
            </RadioGroup>

            {/* Feedback Section */}
            {showFeedback && (
              <div className={`p-4 rounded-lg border-2 ${
                isCorrect 
                  ? 'border-green-500 bg-green-50 text-green-900 dark:border-green-400 dark:bg-green-950/45 dark:text-green-50' 
                  : 'border-red-500 bg-red-50 text-red-900 dark:border-red-400 dark:bg-red-950/45 dark:text-red-50'
              }`}>
                <div className="flex items-start gap-3 mb-3">
                  {isCorrect ? (
                    <CheckCircle className="h-6 w-6 text-green-600 mt-0.5 dark:text-green-300" />
                  ) : (
                    <XCircle className="h-6 w-6 text-red-600 mt-0.5 dark:text-red-300" />
                  )}
                  <div>
                    <h4 className="font-semibold mb-1">
                      {isCorrect ? 'Excellent! That\'s correct!' : 'Not quite right'}
                    </h4>
                    {!isCorrect && (
                      <p className="mb-2 text-sm opacity-90">
                        The correct answer is: <strong>{question.options[question.correctAnswer]}</strong>
                      </p>
                    )}
                  </div>
                </div>
                
                {question.explanation ? (
                  <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900 dark:border-blue-800 dark:bg-slate-900/80 dark:text-slate-100">
                    <Lightbulb className="mt-0.5 h-5 w-5 text-blue-600 dark:text-blue-300" />
                    <div>
                      <p className="mb-1 text-sm font-semibold text-blue-900 dark:text-blue-200">Explanation:</p>
                      <p className="text-sm text-blue-800 dark:text-slate-200">{question.explanation}</p>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-between pt-4">
              <Button
                variant="outline"
                onClick={handlePreviousQuestion}
                disabled={currentQuestion === 0}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Previous
              </Button>

              {!showFeedback ? (
                <Button onClick={handleSubmitAnswer} disabled={selectedAnswer === null}>
                  Submit Answer
                </Button>
              ) : (
                <Button onClick={handleNextQuestion}>
                  {isLastQuestion ? (
                    <>
                      <Trophy className="h-4 w-4 mr-2" />
                      Finish Practice
                    </>
                  ) : (
                    <>
                      Next Question
                      <ArrowRight className="h-4 w-4 ml-2" />
                    </>
                  )}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Stats Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Target className="h-5 w-5" />
              Your Progress
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-3xl font-bold text-primary mb-1">{score}</div>
                <p className="text-xs text-muted-foreground">Correct</p>
              </div>
              <div>
                <div className="text-3xl font-bold text-muted-foreground mb-1">
                  {answeredCount - score}
                </div>
                <p className="text-xs text-muted-foreground">Incorrect</p>
              </div>
              <div>
                <div className="text-3xl font-bold text-secondary mb-1">
                  {answeredCount > 0
                    ? Math.round((score / answeredCount) * 100)
                    : 0}%
                </div>
                <p className="text-xs text-muted-foreground">Accuracy</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Navigation */}
        <div className="mt-6 text-center">
          <Button variant="ghost" onClick={() => requestExit('home')}>
            ← Back to IQ Test Home
          </Button>
        </div>
      </div>

      <AlertDialog
        open={pendingExit !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setPendingExit(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingExit === 'restart' ? 'Restart this practice test?' : 'Leave this practice test?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              You've answered {answeredCount} of {totalQuestions} questions. Your score so far
              ({score}/{answeredCount}) will be saved to your Practice Progress
              {pendingExit === 'restart'
                ? ', and the test will start again from question 1.'
                : ', but this session will end.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Practicing</AlertDialogCancel>
            <AlertDialogAction onClick={confirmExit}>
              {pendingExit === 'restart' ? 'Save & Restart' : 'Save & Leave'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
