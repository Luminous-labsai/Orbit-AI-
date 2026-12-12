import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ArtifactItem } from '../types/orbit';
import {
  computeColumnSummaries,
  extractEditableTableFromArtifact,
  filterTableRowsWithIndices,
  formatSummaryMetric,
  parseNumericCellValue,
  serializeTableDataToMarkdown,
  sortTableRows,
} from '../utils/canvasStudio';
import { renderInlineMarkdown } from './MarkdownRenderer';

interface SpreadsheetStudioViewProps {
  artifact: ArtifactItem;
  onUpdateArtifact: (updated: ArtifactItem) => void;
  onExportCsv: () => void;
  onExportXlsx: () => void;
  onNotify?: (title: string, description?: string) => void;
}

export function SpreadsheetStudioView({
  artifact,
  onUpdateArtifact,
  onExportCsv,
  onExportXlsx,
  onNotify,
}: SpreadsheetStudioViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [editingCell, setEditingCell] = useState<{
    rowIdx: number;
    colIdx: number;
    value: string;
  } | null>(null);
  const [addingColOpen, setAddingColOpen] = useState(false);
  const [newColName, setNewColName] = useState('');

  const extracted = useMemo(
    () => extractEditableTableFromArtifact(artifact),
    [artifact]
  );

  if (!extracted) {
    return (
      <div className="rounded-xl border border-dashed border-orbit-border bg-orbit-surface-soft p-6 text-center text-[13px] text-orbit-muted">
        No structured table rows detected yet. Click Edit to add Markdown table syntax or ask Orbit to generate columns.
      </div>
    );
  }

  const { headers, rows, preamble } = extracted;

  const commitTableUpdate = (
    nextHeaders: string[],
    nextRows: string[][],
    label: string
  ) => {
    const nextMd = serializeTableDataToMarkdown(preamble, nextHeaders, nextRows);
    onUpdateArtifact({
      ...artifact,
      content: nextMd,
      tableData: { headers: nextHeaders, rows: nextRows },
      updatedAt: label,
    });
  };

  const handleSortColumn = (colIdx: number) => {
    setEditingCell(null);
    if (sortCol === colIdx) {
      if (sortDir === 'asc') {
        setSortDir('desc');
      } else {
        setSortCol(null);
      }
    } else {
      setSortCol(colIdx);
      setSortDir('asc');
    }
  };

  const indexedRows = useMemo(() => {
    const base =
      sortCol !== null
        ? sortTableRows(rows, sortCol, sortDir)
        : rows.map((row, originalIndex) => ({ row, originalIndex }));
    return filterTableRowsWithIndices(base, searchQuery);
  }, [rows, sortCol, sortDir, searchQuery]);

  const summaries = useMemo(
    () => computeColumnSummaries(headers, rows),
    [headers, rows]
  );

  const hasAnyNumericColumn = summaries.some((s) => s.isNumeric);

  const handleCommitCell = () => {
    if (!editingCell) return;
    const { rowIdx, colIdx, value } = editingCell;
    if ((rows[rowIdx]?.[colIdx] ?? '') !== value) {
      const nextRows = rows.map((r, rIdx) =>
        rIdx === rowIdx ? r.map((c, cIdx) => (cIdx === colIdx ? value : c)) : r
      );
      commitTableUpdate(headers, nextRows, 'Edited spreadsheet cell');
    }
    setEditingCell(null);
  };

  const handleAddRow = () => {
    const emptyRow = headers.map((_, idx) => (idx === 0 ? `Row ${rows.length + 1}` : '0'));
    const nextRows = [...rows, emptyRow];
    commitTableUpdate(headers, nextRows, 'Added spreadsheet row');
    setSearchQuery('');
    setEditingCell({
      rowIdx: nextRows.length - 1,
      colIdx: 0,
      value: emptyRow[0],
    });
  };

  const handleDeleteRow = (originalRowIdx: number) => {
    if (rows.length <= 1) {
      onNotify?.('Spreadsheet notice', 'Keep at least one row in the table.');
      return;
    }
    const nextRows = rows.filter((_, idx) => idx !== originalRowIdx);
    commitTableUpdate(headers, nextRows, 'Removed spreadsheet row');
    setEditingCell(null);
  };

  const handleAddColumnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newColName.trim();
    if (!clean) return;
    const nextHeaders = [...headers, clean];
    const nextRows = rows.map((r) => [...r, '—']);
    commitTableUpdate(nextHeaders, nextRows, `Added column "${clean}"`);
    setNewColName('');
    setAddingColOpen(false);
  };

  return (
    <div className="space-y-3" data-testid="spreadsheet-studio">
      {/* Workbench Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orbit-border-soft bg-orbit-surface-soft/70 px-3 py-2">
        <div className="relative min-w-[180px] flex-1 sm:max-w-[260px]">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-orbit-muted-2" />
          <input
            type="text"
            aria-label="Filter spreadsheet rows"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter rows..."
            className="w-full rounded-lg border border-orbit-border bg-orbit-surface py-1 pr-7 pl-8 text-[12px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear table filter"
              onClick={() => setSearchQuery('')}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-orbit-muted-2 hover:text-orbit-ink"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[11px] font-medium text-orbit-muted-2 tabular-nums">
            {indexedRows.length}/{rows.length} rows · {headers.length} cols
          </span>

          <button
            type="button"
            onClick={handleAddRow}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[11.5px] font-medium text-orbit-ink transition-colors hover:bg-orbit-subtle"
          >
            <Plus className="h-3 w-3 text-orbit-teal" />
            <span>Add row</span>
          </button>

          <button
            type="button"
            onClick={() => setAddingColOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[11.5px] font-medium text-orbit-ink transition-colors hover:bg-orbit-subtle"
          >
            <Plus className="h-3 w-3 text-orbit-purple" />
            <span>Column</span>
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            aria-label="Quick export CSV"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2 py-1 text-[11.5px] font-medium text-orbit-ink-secondary transition-colors hover:bg-orbit-subtle hover:text-orbit-ink"
          >
            <Download className="h-3 w-3 text-orbit-teal" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={onExportXlsx}
            aria-label="Quick export XLSX"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-orbit-cta px-2.5 py-1 text-[11.5px] font-medium text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover"
          >
            <Download className="h-3 w-3" />
            <span>XLSX</span>
          </button>
        </div>
      </div>

      {addingColOpen && (
        <form
          onSubmit={handleAddColumnSubmit}
          className="flex items-center gap-2 rounded-xl border border-orbit-teal/40 bg-orbit-surface-soft px-3 py-2"
        >
          <input
            autoFocus
            type="text"
            aria-label="New column name"
            value={newColName}
            onChange={(e) => setNewColName(e.target.value)}
            placeholder="New column header (e.g. Margin %)..."
            className="min-w-0 flex-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[12px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newColName.trim()}
            className="cursor-pointer rounded-lg bg-orbit-cta px-3 py-1 text-[11.5px] font-medium text-orbit-cta-text disabled:opacity-50"
          >
            Add
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingColOpen(false);
              setNewColName('');
            }}
            className="cursor-pointer rounded-lg px-2 py-1 text-[11.5px] text-orbit-muted hover:text-orbit-ink"
          >
            Cancel
          </button>
        </form>
      )}

      {/* High-Density Interactive Data Grid */}
      <div className="overflow-x-auto rounded-xl border border-orbit-border bg-orbit-surface">
        <table className="w-full border-collapse text-left text-[12.5px]">
          <thead className="bg-orbit-surface-soft text-orbit-ink-secondary">
            <tr>
              <th className="w-9 border-b border-r border-orbit-border-soft px-2 py-2 text-center font-mono text-[10.5px] font-medium text-orbit-muted-2 tabular-nums">
                #
              </th>
              {headers.map((header, colIdx) => {
                const isSorted = sortCol === colIdx;
                const isNumeric = summaries[colIdx]?.isNumeric;
                return (
                  <th
                    key={`${header}-${colIdx}`}
                    className={`border-b border-orbit-border-soft px-3 py-2 font-semibold ${
                      isNumeric ? 'text-right' : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSortColumn(colIdx)}
                      aria-label={`Sort by ${header}`}
                      className={`inline-flex cursor-pointer items-center gap-1 hover:text-orbit-teal ${
                        isNumeric ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span>{header}</span>
                      {isSorted ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="h-3 w-3 text-orbit-teal" />
                        ) : (
                          <ArrowDown className="h-3 w-3 text-orbit-teal" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 opacity-40" />
                      )}
                    </button>
                  </th>
                );
              })}
              <th className="w-9 border-b border-orbit-border-soft px-2 py-2" aria-label="Actions" />
            </tr>
          </thead>

          <tbody className="divide-y divide-orbit-border-subtle">
            {indexedRows.length === 0 ? (
              <tr>
                <td colSpan={headers.length + 2} className="px-4 py-8 text-center">
                  <div className="text-[13px] font-medium text-orbit-ink">No rows match "{searchQuery}"</div>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-2 cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface-soft px-3 py-1 text-[12px] font-medium text-orbit-teal hover:bg-orbit-subtle"
                  >
                    Clear filter
                  </button>
                </td>
              </tr>
            ) : (
              indexedRows.map(({ row, originalIndex }, displayIdx) => (
                <tr key={originalIndex} className="group transition-colors hover:bg-orbit-surface-soft/75">
                  <td className="border-r border-orbit-border-subtle px-2 py-2 text-center font-mono text-[11px] text-orbit-muted-2 tabular-nums">
                    {displayIdx + 1}
                  </td>
                  {headers.map((_, colIdx) => {
                    const cellVal = row[colIdx] ?? '';
                    const isEditing =
                      editingCell?.rowIdx === originalIndex && editingCell?.colIdx === colIdx;
                    const isCellNumeric =
                      summaries[colIdx]?.isNumeric || parseNumericCellValue(cellVal).numeric !== null;

                    return (
                      <td
                        key={colIdx}
                        onClick={() => {
                          if (!isEditing) {
                            setEditingCell({
                              rowIdx: originalIndex,
                              colIdx,
                              value: cellVal,
                            });
                          }
                        }}
                        title="Click to edit cell"
                        className={`cursor-text px-3 py-2 text-orbit-ink-body ${
                          isCellNumeric ? 'text-right font-mono tabular-nums' : 'text-left'
                        }`}
                      >
                        {isEditing ? (
                          <input
                            autoFocus
                            type="text"
                            aria-label={`Edit row ${displayIdx + 1} column ${headers[colIdx]}`}
                            value={editingCell.value}
                            onChange={(e) =>
                              setEditingCell((prev) =>
                                prev ? { ...prev, value: e.target.value } : null
                              )
                            }
                            onBlur={handleCommitCell}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleCommitCell();
                              } else if (e.key === 'Escape') {
                                setEditingCell(null);
                              }
                            }}
                            className={`w-full rounded border border-orbit-teal bg-orbit-surface px-1.5 py-0.5 text-[12px] text-orbit-ink focus:outline-none ${
                              isCellNumeric ? 'text-right font-mono' : 'text-left'
                            }`}
                          />
                        ) : (
                          <span className="block min-h-[18px]">
                            {renderInlineMarkdown(cellVal || '—')}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-1.5 py-2 text-right">
                    <button
                      type="button"
                      aria-label={`Delete row ${displayIdx + 1}`}
                      onClick={() => handleDeleteRow(originalIndex)}
                      className="cursor-pointer rounded p-1 text-orbit-muted-2 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-orbit-danger-soft hover:text-orbit-danger focus:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>

          {/* Live Column Analytics Summary Footer */}
          {hasAnyNumericColumn && indexedRows.length > 0 && (
            <tfoot className="border-t-2 border-orbit-border bg-orbit-surface-soft/90 text-[11.5px]">
              <tr>
                <td className="border-r border-orbit-border-soft px-2 py-2 text-center font-mono text-[10px] font-semibold text-orbit-teal">
                  Σ
                </td>
                {summaries.map((sumInfo, colIdx) => (
                  <td
                    key={colIdx}
                    className={`px-3 py-2 font-mono tabular-nums ${
                      sumInfo.isNumeric
                        ? 'text-right font-semibold text-orbit-ink'
                        : 'text-left text-orbit-muted-2'
                    }`}
                  >
                    {colIdx === 0 && !sumInfo.isNumeric ? (
                      <span>Summary ({rows.length} rows)</span>
                    ) : sumInfo.isNumeric ? (
                      <div className="space-y-0.5">
                        <div className="text-orbit-teal">
                          Sum {formatSummaryMetric(sumInfo.sum, sumInfo)}
                        </div>
                        <div className="text-[10.5px] font-normal text-orbit-muted-2">
                          Avg {formatSummaryMetric(sumInfo.avg, sumInfo)}
                        </div>
                      </div>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <p className="text-[11px] text-orbit-muted-2">
        Click any cell to edit inline, or click a column header to sort numerically or alphabetically.
      </p>
    </div>
  );
}
