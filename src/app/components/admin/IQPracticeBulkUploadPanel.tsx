import React, { useMemo, useRef, useState } from 'react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, Download, FileText, FileUp, Loader2, Upload, X } from 'lucide-react';
import {
  iqPracticeSetService,
  type IQPracticeSetSummary,
} from '../../services/iqPracticeQuestionService';
import {
  BULK_CSV_TEMPLATE,
  BULK_UPLOAD_MAX_QUESTIONS,
  parseBulkQuestions,
} from '../../utils/iqPracticeBulkImport';
import { IQ_KPI_OPTIONS } from '../../utils/iqKpis';

interface IQPracticeBulkUploadPanelProps {
  practiceSets: IQPracticeSetSummary[];
  defaultSetId?: string;
  onClose: () => void;
  /** Called after a successful upload with the set the questions went into. */
  onUploaded: (setId: string, count: number) => void | Promise<void>;
}

const PREVIEW_ROWS_PER_PAGE = 25;

const downloadTemplate = () => {
  const blob = new Blob([BULK_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'iq-practice-questions-template.csv';
  link.click();
  URL.revokeObjectURL(url);
};

export function IQPracticeBulkUploadPanel({
  practiceSets,
  defaultSetId,
  onClose,
  onUploaded,
}: IQPracticeBulkUploadPanelProps) {
  const [setId, setSetId] = useState(defaultSetId || practiceSets[0]?.id || '');
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showOnlyErrors, setShowOnlyErrors] = useState(false);
  const [previewPage, setPreviewPage] = useState(1);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const result = useMemo(() => parseBulkQuestions(text), [text]);
  const invalidRows = result.rows.filter((row) => !row.input);
  const validCount = result.rows.length - invalidRows.length;
  const canUpload =
    Boolean(setId) &&
    result.rows.length > 0 &&
    invalidRows.length === 0 &&
    result.fileErrors.length === 0 &&
    !uploading;

  const visibleRows = showOnlyErrors ? invalidRows : result.rows;
  const previewPages = Math.max(1, Math.ceil(visibleRows.length / PREVIEW_ROWS_PER_PAGE));
  const page = Math.min(previewPage, previewPages);
  const pageRows = visibleRows.slice((page - 1) * PREVIEW_ROWS_PER_PAGE, page * PREVIEW_ROWS_PER_PAGE);
  const targetSet = practiceSets.find((set) => set.id === setId);

  const loadText = (value: string, name: string | null) => {
    setText(value);
    setFileName(name);
    setPreviewPage(1);
    setShowOnlyErrors(false);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      loadText(await file.text(), file.name);
    } catch {
      toast.error('Could not read that file.');
    } finally {
      // Allow choosing the same file again after editing it.
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUpload = async () => {
    if (!canUpload) return;
    const inputs = result.rows.flatMap((row) => (row.input ? [row.input] : []));

    setUploading(true);
    try {
      const created = await iqPracticeSetService.bulkCreateQuestions(setId, inputs);
      toast.success(`Added ${created.length} question${created.length === 1 ? '' : 's'} to "${targetSet?.name ?? 'the set'}".`);
      loadText('', null);
      await onUploaded(setId, created.length);
    } catch (error) {
      // The backend saves all or nothing, so nothing was added.
      toast.error(
        `Nothing was uploaded: ${error instanceof Error ? error.message : 'the upload failed.'}`,
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card className="min-w-0 overflow-hidden">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle>Bulk upload questions</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Add up to {BULK_UPLOAD_MAX_QUESTIONS} questions to one practice set from a CSV or JSON file. Either every question is saved or none are.
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onClose} title="Close">
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <div className="space-y-2">
            <Label>Add to practice set</Label>
            <Select value={setId || undefined} onValueChange={setSetId} disabled={!practiceSets.length}>
              <SelectTrigger>
                <SelectValue placeholder={practiceSets.length ? 'Choose a set' : 'Create a practice set first'} />
              </SelectTrigger>
              <SelectContent>
                {practiceSets.map((set) => (
                  <SelectItem key={set.id} value={set.id}>
                    {set.name} ({set.questionCount} question{set.questionCount === 1 ? '' : 's'}){set.isActive ? '' : ' (hidden)'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={downloadTemplate}>
              <Download className="mr-2 h-4 w-4" />
              CSV template
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </div>
        </div>

        <div className="space-y-2">
          {fileName ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate font-medium">{fileName}</span>
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={() => loadText('', null)}>
                Remove
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            >
              <FileUp className="h-6 w-6" />
              <span>Drop a CSV or JSON file here, or click to choose one</span>
            </button>
          )}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none">Format guide</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                <strong>Required columns:</strong> <code>question</code>, <code>option_1</code>, <code>option_2</code> (add <code>option_3</code>, <code>option_4</code>… as needed), <code>correct_option</code>, <code>difficulty</code>, <code>category</code>.
              </li>
              <li>
                <strong>Optional:</strong> <code>type</code> (default: pattern), <code>explanation</code>, <code>sort_order</code> (blank = after the existing questions).
              </li>
              <li>
                <code>correct_option</code>: a position (<code>2</code>), a letter (<code>B</code>) or the option's exact text. A number is always read as a position when that option exists.
              </li>
              <li><code>difficulty</code>: easy, medium or hard.</li>
              <li><code>category</code>: {IQ_KPI_OPTIONS.join(', ')}.</li>
              <li>
                JSON: an array of objects with the same fields; <code>options</code> may be an array instead of <code>option_1</code>, <code>option_2</code>….
              </li>
            </ul>
          </details>
        </div>

        {result.fileErrors.length ? (
          <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">{result.fileErrors.map((error) => <p key={error}>{error}</p>)}</div>
          </div>
        ) : null}

        {result.rows.length ? (
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant="outline">{result.rows.length} found</Badge>
                <Badge className="border-0 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">{validCount} ready</Badge>
                {invalidRows.length ? (
                  <Badge className="border-0 bg-destructive/10 text-destructive">{invalidRows.length} with errors</Badge>
                ) : null}
              </div>
              {invalidRows.length ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowOnlyErrors((value) => !value);
                    setPreviewPage(1);
                  }}
                >
                  {showOnlyErrors ? 'Show all rows' : 'Show only rows with errors'}
                </Button>
              ) : null}
            </div>

            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Row</TableHead>
                    <TableHead>Question</TableHead>
                    <TableHead className="hidden md:table-cell">Answer</TableHead>
                    <TableHead className="hidden lg:table-cell">Difficulty</TableHead>
                    <TableHead className="hidden lg:table-cell">Category</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((row) => (
                    <TableRow key={row.rowNumber} className={row.input ? undefined : 'bg-destructive/5'}>
                      <TableCell className="align-top text-muted-foreground">{row.rowNumber}</TableCell>
                      <TableCell className="max-w-[320px] align-top">
                        <p className="line-clamp-2 whitespace-normal">{row.questionText || <span className="text-muted-foreground">(empty)</span>}</p>
                        {row.input ? (
                          <p className="mt-1 text-xs text-muted-foreground">{row.input.options.length} options</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden max-w-[180px] align-top md:table-cell">
                        {row.input ? (
                          <span className="line-clamp-2 whitespace-normal">
                            {String.fromCharCode(65 + row.input.correctAnswer)}. {row.input.options[row.input.correctAnswer]}
                          </span>
                        ) : '–'}
                      </TableCell>
                      <TableCell className="hidden align-top lg:table-cell">{row.input?.difficulty ?? '–'}</TableCell>
                      <TableCell className="hidden align-top lg:table-cell">{row.input?.category ?? '–'}</TableCell>
                      <TableCell className="align-top">
                        {row.input ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" /> Ready
                          </span>
                        ) : (
                          <ul className="space-y-1 whitespace-normal text-xs text-destructive">
                            {row.errors.map((error) => <li key={error}>{error}</li>)}
                          </ul>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {previewPages > 1 ? (
              <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <span>Page {page} of {previewPages}</span>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={page === 1} onClick={() => setPreviewPage(page - 1)}>Previous</Button>
                  <Button type="button" variant="outline" size="sm" disabled={page === previewPages} onClick={() => setPreviewPage(page + 1)}>Next</Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {invalidRows.length
              ? 'Fix the rows with errors in your file, then load it again.'
              : result.rows.length && targetSet
                ? `${validCount} question${validCount === 1 ? '' : 's'} will be added to "${targetSet.name}".`
                : 'Choose a file to see a preview.'}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="button" onClick={handleUpload} disabled={!canUpload}>
              {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              {validCount ? `Upload ${validCount} question${validCount === 1 ? '' : 's'}` : 'Upload'}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
