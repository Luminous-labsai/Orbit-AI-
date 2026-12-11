import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorkspaceBackup,
  validateWorkspaceBackup,
} from './workspaceBackup';

describe('workspaceBackup', () => {
  it('creates a compliant workspace backup structure', () => {
    const backup = createWorkspaceBackup({
      tasks: [
        {
          id: 'task-1',
          title: 'Quarterly Risk Review',
          prompt: 'Analyze enterprise risks',
          updatedAt: '2 hours ago',
          status: 'Completed',
        },
      ],
      libraryFiles: [
        {
          id: 'file-1',
          name: 'Risk matrix.xlsx',
          typeLabel: 'Excel Spreadsheet',
          extension: 'XLSX',
          addedDate: 'Today',
          location: 'Library',
          sizeLabel: '12 KB',
        },
      ],
    });

    assert.equal(backup.version, 1);
    assert.equal(backup.app, 'orbit-workspace');
    assert.equal(backup.tasks.length, 1);
    assert.equal(backup.tasks[0].id, 'task-1');
    assert.equal(backup.libraryFiles.length, 1);
    assert.ok(backup.exportedAt);
  });

  it('validates a valid backup payload', () => {
    const payload = {
      version: 1,
      app: 'orbit-workspace',
      exportedAt: '2026-04-10T12:00:00.000Z',
      tasks: [
        {
          id: 'task-1',
          title: 'Review Deliverables',
          subtitle: 'Completed',
          timestamp: 'Yesterday',
        },
      ],
      libraryFiles: [
        {
          id: 'file-1',
          name: 'Summary.pdf',
          size: '24 KB',
          updatedAt: 'Yesterday',
          category: 'Documents',
        },
      ],
    };

    const res = validateWorkspaceBackup(payload);
    assert.equal(res.valid, true);
    assert.equal(res.data?.tasks.length, 1);
    assert.equal(res.data?.libraryFiles.length, 1);
  });

  it('rejects invalid or non-object payloads', () => {
    assert.equal(validateWorkspaceBackup(null).valid, false);
    assert.equal(validateWorkspaceBackup('not a json').valid, false);
    assert.equal(validateWorkspaceBackup([]).valid, false);
    assert.equal(
      validateWorkspaceBackup({ someRandomKey: 123 }).valid,
      false
    );
  });

  it('filters out corrupted items inside arrays', () => {
    const corruptedPayload = {
      app: 'orbit-workspace',
      tasks: [
        { id: 't1', title: 'Valid Task' },
        { id: null, title: 'Corrupted' },
        null,
        123,
      ],
      libraryFiles: [{ id: 'f1', name: 'Valid.pdf' }, {}],
    };

    const res = validateWorkspaceBackup(corruptedPayload);
    assert.equal(res.valid, true);
    assert.equal(res.data?.tasks.length, 1);
    assert.equal(res.data?.tasks[0].id, 't1');
    assert.equal(res.data?.libraryFiles.length, 1);
    assert.equal(res.data?.libraryFiles[0].id, 'f1');
  });
});
