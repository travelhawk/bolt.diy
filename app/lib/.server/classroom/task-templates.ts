import { gunzipSync, gzipSync } from 'node:zlib';
import { getDb, transaction } from './db';
import { ClassroomError, errors } from './errors';
import { logEvent } from './log';
import { getShare, validateShareFiles } from './shares';
import { getAdminTask, requireTask } from './tasks';
import type { AdminTask, SharedFiles, TaskTemplateFiles } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';

/*
 * Start template per task (FR-19). Assigning copies the files of a shared
 * project (any room) into task_templates, so the template survives when the
 * share is deleted or expires. Participants only get the template of a
 * released task in their own room; everything else is a 404.
 */

export const templateErrors = {
  templateNotFound: () => new ClassroomError(404, 'template_not_found', t('Template not found.')),
};

function bumpVersion(roomId: string) {
  getDb().prepare('UPDATE rooms SET tasks_version = tasks_version + 1 WHERE id = ?').run(roomId);
}

function storeTemplate(taskId: string, title: string, files: SharedFiles, sizeBytes: number, now: number) {
  const task = requireTask(taskId);
  const db = getDb();
  const gz = gzipSync(Buffer.from(JSON.stringify(files), 'utf8'));

  transaction(db, () => {
    db.prepare(
      `INSERT INTO task_templates (task_id, room_id, title, files_gz, size_bytes, file_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (task_id) DO UPDATE SET title = excluded.title, files_gz = excluded.files_gz,
         size_bytes = excluded.size_bytes, file_count = excluded.file_count, created_at = excluded.created_at`,
    ).run(taskId, task.room_id, title, gz, sizeBytes, Object.keys(files).length, now);
    db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(now, taskId);
    bumpVersion(task.room_id);
  });

  logEvent('task_template_set', { room: task.room_id, task: taskId, bytes: sizeBytes });
}

/** Set or replace the template from a shared project of any room. Same size limit as a share (FR-11). */
export function setTaskTemplateFromShare(taskId: string, shareId: unknown, maxBytes: number, now = Date.now()) {
  requireTask(taskId);

  const share = typeof shareId === 'string' ? getShare(shareId) : null;

  if (!share) {
    throw errors.shareNotFound();
  }

  const { files, sizeBytes } = validateShareFiles(share.files, maxBytes);
  storeTemplate(taskId, share.title, files, sizeBytes, now);

  return getAdminTask(taskId);
}

/** Copy the template of another task (client-side room duplicate). */
export function copyTaskTemplate(taskId: string, fromTaskId: unknown, now = Date.now()): AdminTask {
  requireTask(taskId);

  const source = typeof fromTaskId === 'string' ? readTemplate(fromTaskId) : null;

  if (!source) {
    throw templateErrors.templateNotFound();
  }

  storeTemplate(taskId, source.title, source.files, source.sizeBytes, now);

  return getAdminTask(taskId);
}

/** Remove the template. Removing a missing template is fine. */
export function removeTaskTemplate(taskId: string, now = Date.now()): AdminTask {
  const task = requireTask(taskId);
  const db = getDb();

  transaction(db, () => {
    const result = db.prepare('DELETE FROM task_templates WHERE task_id = ?').run(taskId);

    if (Number(result.changes) > 0) {
      db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(now, taskId);
      bumpVersion(task.room_id);
    }
  });

  logEvent('task_template_removed', { room: task.room_id, task: taskId });

  return getAdminTask(taskId);
}

function readTemplate(taskId: string): (TaskTemplateFiles & { sizeBytes: number }) | null {
  const row = getDb()
    .prepare('SELECT title, files_gz, size_bytes FROM task_templates WHERE task_id = ?')
    .get(taskId) as { title: string; files_gz: Uint8Array; size_bytes: number } | undefined;

  if (!row) {
    return null;
  }

  return {
    title: row.title,
    files: JSON.parse(gunzipSync(row.files_gz).toString('utf8')) as SharedFiles,
    sizeBytes: Number(row.size_bytes),
  };
}

/** Template files for a participant: only for a released task of their own room, else null. */
export function getTaskTemplateForParticipant(taskId: string, roomId: string): TaskTemplateFiles | null {
  if (typeof taskId !== 'string' || !/^[\w-]{10,64}$/.test(taskId)) {
    return null;
  }

  const visible = getDb()
    .prepare("SELECT 1 FROM tasks WHERE id = ? AND room_id = ? AND status = 'released'")
    .get(taskId, roomId);

  if (!visible) {
    return null;
  }

  const template = readTemplate(taskId);

  return template ? { title: template.title, files: template.files } : null;
}
