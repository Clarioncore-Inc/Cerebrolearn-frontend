import React, { useEffect, useMemo, useState } from 'react';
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
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Switch } from '../ui/switch';
import { Textarea } from '../ui/textarea';
import { toast } from 'sonner';
import { Check, Layers, Loader2, Pencil, Plus, Save, Trash2, Upload, X } from 'lucide-react';
import { IQPracticeBulkUploadPanel } from './IQPracticeBulkUploadPanel';
import {
  iqPracticeQuestionService,
  iqPracticeSetService,
  type IQPracticeQuestion,
  type IQPracticeQuestionInput,
  type IQPracticeSetSummary,
} from '../../services/iqPracticeQuestionService';
import { IQ_KPI_OPTIONS, normalizeIQKpiCategory } from '../../utils/iqKpis';

type EditableQuestionForm = Omit<IQPracticeQuestionInput, 'sortOrder'> & {
  sortOrder: number | '';
};

const DEFAULT_FORM: EditableQuestionForm = {
  practiceSetId: '',
  type: 'pattern',
  difficulty: 'easy',
  question: '',
  options: ['', ''],
  correctAnswer: 0,
  explanation: '',
  category: normalizeIQKpiCategory(),
  sortOrder: '',
};

const QUESTION_TYPES = ['pattern', 'logical', 'mathematical', 'spatial', 'verbal'];
const DIFFICULTIES: Array<EditableQuestionForm['difficulty']> = ['easy', 'medium', 'hard'];
const QUESTIONS_PER_PAGE = 5;
const ALL_SETS = 'all';

const toForm = (
  question?: IQPracticeQuestion | null,
  defaultSetId = '',
): EditableQuestionForm =>
  question
    ? {
        practiceSetId: question.practiceSetId,
        type: question.type,
        difficulty: question.difficulty,
        question: question.question,
        options: [...question.options],
        correctAnswer: question.correctAnswer,
        explanation: question.explanation ?? '',
        category: normalizeIQKpiCategory(question.category),
        sortOrder: question.sortOrder,
      }
    : { ...DEFAULT_FORM, practiceSetId: defaultSetId, options: [...DEFAULT_FORM.options] };

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export function IQPracticeQuestionManagementPage() {
  const [questions, setQuestions] = useState<IQPracticeQuestion[]>([]);
  const [practiceSets, setPracticeSets] = useState<IQPracticeSetSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<EditableQuestionForm>(toForm());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<IQPracticeQuestion | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [setFilter, setSetFilter] = useState<string>(ALL_SETS);

  const [newSetName, setNewSetName] = useState('');
  const [creatingSet, setCreatingSet] = useState(false);
  const [renamingSetId, setRenamingSetId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingSet, setDeletingSet] = useState<IQPracticeSetSummary | null>(null);
  const [showBulkUpload, setShowBulkUpload] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [items, sets] = await Promise.all([
        iqPracticeQuestionService.listAdmin(),
        iqPracticeSetService.listAdmin(),
      ]);
      setQuestions(items);
      setPracticeSets(sets);

      const firstSetId = sets[0]?.id ?? '';
      if (selectedId) {
        const selected = items.find((item) => item.id === selectedId);
        if (selected) setForm(toForm(selected));
        else {
          setSelectedId(null);
          setForm(toForm(null, firstSetId));
        }
      } else {
        // Keep the chosen set while creating, unless it no longer exists.
        setForm((current) =>
          sets.some((set) => set.id === current.practiceSetId)
            ? current
            : { ...current, practiceSetId: firstSetId },
        );
      }

      if (setFilter !== ALL_SETS && !sets.some((set) => set.id === setFilter)) {
        setSetFilter(ALL_SETS);
      }
      return items;
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to load practice questions.'));
      return [] as IQPracticeQuestion[];
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const setNameById = useMemo(
    () => new Map(practiceSets.map((set) => [set.id, set.name])),
    [practiceSets],
  );

  const selectedQuestion = useMemo(
    () => questions.find((item) => item.id === selectedId) ?? null,
    [questions, selectedId],
  );

  const stats = useMemo(() => ({
    total: questions.length,
    categories: new Set(questions.map((question) => normalizeIQKpiCategory(question.category))).size,
    sets: practiceSets.length,
    activeSets: practiceSets.filter((set) => set.isActive).length,
  }), [questions, practiceSets]);

  const sortedQuestions = useMemo(
    () =>
      questions
        .filter((question) => setFilter === ALL_SETS || question.practiceSetId === setFilter)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [questions, setFilter],
  );

  const totalPages = Math.max(1, Math.ceil(sortedQuestions.length / QUESTIONS_PER_PAGE));

  const paginatedQuestions = useMemo(() => {
    const start = (currentPage - 1) * QUESTIONS_PER_PAGE;
    return sortedQuestions.slice(start, start + QUESTIONS_PER_PAGE);
  }, [sortedQuestions, currentPage]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const resetForm = () => {
    setSelectedId(null);
    setForm((current) => toForm(null, current.practiceSetId || practiceSets[0]?.id || ''));
  };

  const handleEdit = (question: IQPracticeQuestion) => {
    setSelectedId(question.id);
    setForm(toForm(question));
  };

  const handleOptionChange = (index: number, value: string) => {
    setForm((current) => {
      const options = [...current.options];
      options[index] = value;
      return { ...current, options };
    });
  };

  const addOption = () => setForm((current) => ({ ...current, options: [...current.options, ''] }));

  const removeOption = (index: number) => {
    setForm((current) => {
      if (current.options.length <= 2) return current;
      const options = current.options.filter((_, optionIndex) => optionIndex !== index);
      const correctAnswer = Math.min(current.correctAnswer, options.length - 1);
      return { ...current, options, correctAnswer };
    });
  };

  const buildPayload = (): IQPracticeQuestionInput | null => {
    const options = form.options.map((option) => option.trim()).filter(Boolean);
    if (!form.practiceSetId) return toast.error('Choose a practice set. Create one first if none exist.'), null;
    if (!form.question.trim()) return toast.error('Question text is required.'), null;
    if (!form.category.trim()) return toast.error('Category is required.'), null;
    if (options.length < 2) return toast.error('At least two answer options are required.'), null;
    if (form.correctAnswer >= options.length) return toast.error('Correct answer must match one of the current options.'), null;

    return {
      practiceSetId: form.practiceSetId,
      type: form.type.trim(),
      difficulty: form.difficulty,
      question: form.question.trim(),
      options,
      correctAnswer: form.correctAnswer,
      explanation: form.explanation?.trim() || null,
      category: form.category.trim(),
      sortOrder: form.sortOrder === '' ? undefined : Number(form.sortOrder),
    };
  };

  const handleSave = async () => {
    const payload = buildPayload();
    if (!payload) return;

    setSaving(true);
    try {
      const isEditing = Boolean(selectedId);
      const saved = selectedId
        ? await iqPracticeQuestionService.update(selectedId, payload)
        : await iqPracticeQuestionService.create(payload);
      toast.success(isEditing ? 'Practice question updated.' : 'Practice question created.');
      await loadData();

      if (isEditing) {
        handleEdit(saved);
      } else {
        resetForm();
        setCurrentPage(1);
      }
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to save practice question.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await iqPracticeQuestionService.delete(deleting.id);
      toast.success('Practice question deleted.');
      if (selectedId === deleting.id) resetForm();
      setDeleting(null);
      await loadData();
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to delete practice question.'));
    }
  };

  // ── Practice sets ─────────────────────────────────────────────────────────

  const handleCreateSet = async () => {
    const name = newSetName.trim();
    if (!name) return toast.error('Practice set name is required.');

    setCreatingSet(true);
    try {
      const created = await iqPracticeSetService.create({ name });
      toast.success(`Practice set "${created.name}" created.`);
      setNewSetName('');
      await loadData();
      if (!selectedId) setForm((current) => ({ ...current, practiceSetId: created.id }));
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to create practice set.'));
    } finally {
      setCreatingSet(false);
    }
  };

  const startRename = (set: IQPracticeSetSummary) => {
    setRenamingSetId(set.id);
    setRenameValue(set.name);
  };

  const handleRename = async () => {
    if (!renamingSetId) return;
    const name = renameValue.trim();
    if (!name) return toast.error('Practice set name is required.');

    try {
      await iqPracticeSetService.update(renamingSetId, { name });
      toast.success('Practice set renamed.');
      setRenamingSetId(null);
      await loadData();
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to rename practice set.'));
    }
  };

  const handleToggleActive = async (set: IQPracticeSetSummary, isActive: boolean) => {
    // Optimistic, so the switch responds immediately.
    setPracticeSets((current) =>
      current.map((item) => (item.id === set.id ? { ...item, isActive } : item)),
    );
    try {
      await iqPracticeSetService.update(set.id, { isActive });
      toast.success(isActive ? `"${set.name}" is visible in practice mode.` : `"${set.name}" is hidden from practice mode.`);
    } catch (error) {
      setPracticeSets((current) =>
        current.map((item) => (item.id === set.id ? { ...item, isActive: set.isActive } : item)),
      );
      toast.error(errorMessage(error, 'Failed to update practice set.'));
    }
  };

  const handleDeleteSet = async () => {
    if (!deletingSet) return;
    try {
      await iqPracticeSetService.delete(deletingSet.id);
      toast.success('Practice set deleted.');
      setDeletingSet(null);
      await loadData();
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to delete practice set.'));
    }
  };

  return (
    <div className="container py-6 space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="mb-2">IQ Practice Questions</h1>
          <p className="text-muted-foreground">Manage the practice sets and questions used by IQ practice mode.</p>
        </div>
        <Button
          type="button"
          variant={showBulkUpload ? 'secondary' : 'default'}
          onClick={() => setShowBulkUpload((value) => !value)}
          disabled={!practiceSets.length}
          title={practiceSets.length ? undefined : 'Create a practice set first'}
        >
          <Upload className="mr-2 h-4 w-4" />
          Bulk upload
        </Button>
      </div>

      {showBulkUpload ? (
        <IQPracticeBulkUploadPanel
          practiceSets={practiceSets}
          defaultSetId={setFilter !== ALL_SETS ? setFilter : form.practiceSetId}
          onClose={() => setShowBulkUpload(false)}
          onUploaded={async (setId) => {
            await loadData();
            setSetFilter(setId);
            setCurrentPage(1);
            setShowBulkUpload(false);
          }}
        />
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        <Card><CardContent className="pt-6"><p className="text-2xl font-bold">{stats.total}</p><p className="text-sm text-muted-foreground">Questions</p></CardContent></Card>
        <Card><CardContent className="pt-6"><p className="text-2xl font-bold">{stats.categories}</p><p className="text-sm text-muted-foreground">Categories</p></CardContent></Card>
        <Card><CardContent className="pt-6"><div className="flex items-center gap-3"><Layers className="h-7 w-7 text-primary" /><div><p className="text-2xl font-bold">{stats.sets}</p><p className="text-sm text-muted-foreground">Practice sets ({stats.activeSets} active)</p></div></div></CardContent></Card>
      </div>

      <Card className="min-w-0 overflow-hidden">
        <CardHeader><CardTitle>Practice sets</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Practice mode shows active sets that have questions, in this order, as Practice Test 1, 2, 3 and so on. Past scores are matched to sets by that position, so reordering or hiding sets changes which set a past score appears under.
          </p>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={newSetName}
              onChange={(e) => setNewSetName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateSet()}
              placeholder="New set name, e.g. Practice Set 2"
            />
            <Button type="button" className="shrink-0" onClick={handleCreateSet} disabled={creatingSet}>
              {creatingSet ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Add Set
            </Button>
          </div>

          {loading && !practiceSets.length ? (
            <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading sets…</div>
          ) : practiceSets.length === 0 ? (
            <p className="text-sm text-muted-foreground">No practice sets yet. Create one before adding questions.</p>
          ) : (
            <div className="divide-y rounded-xl border">
              {practiceSets.map((set) => (
                <div key={set.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    {renamingSetId === set.id ? (
                      <div className="flex gap-2">
                        <Input
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRename();
                            if (e.key === 'Escape') setRenamingSetId(null);
                          }}
                          autoFocus
                        />
                        <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={handleRename}><Check className="h-4 w-4" /></Button>
                        <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => setRenamingSetId(null)}><X className="h-4 w-4" /></Button>
                      </div>
                    ) : (
                      <>
                        <p className="font-medium">{set.name}</p>
                        <div className="mt-1 flex flex-wrap gap-2">
                          <Badge variant="outline">{set.questionCount} question{set.questionCount === 1 ? '' : 's'}</Badge>
                          <Badge variant="secondary">Order {set.sortOrder}</Badge>
                          {!set.isActive ? <Badge variant="outline">Hidden</Badge> : null}
                        </div>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Switch checked={set.isActive} onCheckedChange={(checked) => handleToggleActive(set, checked)} />
                      Active
                    </label>
                    <Button type="button" variant="outline" size="icon" onClick={() => startRename(set)} title="Rename"><Pencil className="h-4 w-4" /></Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setDeletingSet(set)}
                      disabled={set.questionCount > 0}
                      title={set.questionCount > 0 ? 'Move or delete this set\'s questions first' : 'Delete'}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid items-start gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="min-w-0 overflow-hidden">
          <CardHeader><CardTitle>{selectedQuestion ? 'Edit question' : 'Create question'}</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>Practice set</Label>
              <Select
                value={form.practiceSetId || undefined}
                onValueChange={(value) => setForm((current) => ({ ...current, practiceSetId: value }))}
                disabled={!practiceSets.length}
              >
                <SelectTrigger><SelectValue placeholder={practiceSets.length ? 'Choose a set' : 'Create a practice set first'} /></SelectTrigger>
                <SelectContent>
                  {practiceSets.map((set) => (
                    <SelectItem key={set.id} value={set.id}>{set.name}{set.isActive ? '' : ' (hidden)'}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Question</Label>
              <Textarea value={form.question} onChange={(e) => setForm((current) => ({ ...current, question: e.target.value }))} />
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-2"><Label>Type</Label><Select value={form.type} onValueChange={(value) => setForm((current) => ({ ...current, type: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{QUESTION_TYPES.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-2"><Label>Difficulty</Label><Select value={form.difficulty} onValueChange={(value) => setForm((current) => ({ ...current, difficulty: value as EditableQuestionForm['difficulty'] }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{DIFFICULTIES.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-2"><Label>Category</Label><Select value={form.category} onValueChange={(value) => setForm((current) => ({ ...current, category: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{IQ_KPI_OPTIONS.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-2"><Label>Sort Order</Label><Input type="number" min={0} value={form.sortOrder} onChange={(e) => setForm((current) => ({ ...current, sortOrder: e.target.value === '' ? '' : Number(e.target.value) }))} placeholder="Auto" /></div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><Label>Answer options</Label><Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={addOption}><Plus className="mr-2 h-4 w-4" />Add Option</Button></div>
              {form.options.map((option, index) => (
                <div key={index} className="flex min-w-0 gap-2">
                  <Input value={option} onChange={(e) => handleOptionChange(index, e.target.value)} placeholder={`Option ${index + 1}`} />
                  <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => removeOption(index)} disabled={form.options.length <= 2}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <Label>Correct answer</Label>
              <Select value={String(form.correctAnswer)} onValueChange={(value) => setForm((current) => ({ ...current, correctAnswer: Number(value) }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{form.options.map((option, index) => <SelectItem key={index} value={String(index)}>{`Option ${index + 1}${option.trim() ? `: ${option.trim()}` : ''}`}</SelectItem>)}</SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Explanation (optional)</Label>
              <Textarea
                value={form.explanation ?? ''}
                onChange={(e) => setForm((current) => ({ ...current, explanation: e.target.value }))}
                placeholder="Add an explanation if you want one shown after answering"
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={resetForm}>Reset</Button>
              <Button type="button" onClick={handleSave} disabled={saving || !practiceSets.length}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{selectedQuestion ? 'Update Question' : 'Create Question'}</Button>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 overflow-hidden">
          <CardHeader className="space-y-3">
            <CardTitle>Existing questions</CardTitle>
            <Select
              value={setFilter}
              onValueChange={(value) => {
                setSetFilter(value);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_SETS}>All sets</SelectItem>
                {practiceSets.map((set) => (
                  <SelectItem key={set.id} value={set.id}>{set.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading questions…</div>
            ) : sortedQuestions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {questions.length === 0 ? 'No practice questions configured yet.' : 'No questions in this set yet.'}
              </p>
            ) : paginatedQuestions.map((question) => (
              <div key={question.id} className="rounded-xl border p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium leading-snug">{question.question}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Badge variant="outline">{question.type}</Badge>
                      <Badge variant="outline">{question.difficulty}</Badge>
                      <Badge variant="secondary">Order {question.sortOrder}</Badge>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" size="icon" onClick={() => handleEdit(question)}><Pencil className="h-4 w-4" /></Button>
                    <Button type="button" variant="outline" size="icon" onClick={() => setDeleting(question)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">{normalizeIQKpiCategory(question.category)}</p>
                <Badge className="border-0 bg-primary/10 text-primary">{setNameById.get(question.practiceSetId) ?? 'Unknown set'}</Badge>
              </div>
            ))}

            {!loading && sortedQuestions.length > 0 ? (
              <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">
                  Page {currentPage} of {totalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={currentPage === 1}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Next
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete practice question?</AlertDialogTitle>
            <AlertDialogDescription>This removes the question from both the admin panel and practice mode.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(deletingSet)} onOpenChange={(open) => !open && setDeletingSet(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete practice set?</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingSet ? `"${deletingSet.name}" will be removed. It has no questions.` : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteSet}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
