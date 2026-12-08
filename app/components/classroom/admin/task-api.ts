import { adminRequest } from './api';
import type { AdminShareSummary, AdminTask, AdminTaskList, TaskImage } from '~/lib/classroom/types';

/*
 * Client calls for room tasks (FR-17), admin side. Errors are AdminApiError
 * with the German server message.
 */

export interface TaskInputBody {
  title: string;
  body: string;
  startReleased: boolean;
}

const roomTasksPath = (roomId: string) => `/api/classroom/admin/rooms/${encodeURIComponent(roomId)}/tasks`;
const taskPath = (taskId: string) => `/api/classroom/admin/tasks/${encodeURIComponent(taskId)}`;

export function listTasks(roomId: string, signal?: AbortSignal): Promise<AdminTaskList> {
  return adminRequest<AdminTaskList>(roomTasksPath(roomId), { signal });
}

export async function createTask(roomId: string, input: TaskInputBody): Promise<AdminTask> {
  return (await adminRequest<{ task: AdminTask }>(roomTasksPath(roomId), { method: 'POST', body: input })).task;
}

export async function updateTask(taskId: string, patch: Partial<TaskInputBody>): Promise<AdminTask> {
  return (await adminRequest<{ task: AdminTask }>(taskPath(taskId), { method: 'PATCH', body: patch })).task;
}

export async function deleteTask(taskId: string): Promise<void> {
  await adminRequest(taskPath(taskId), { method: 'DELETE' });
}

export async function releaseTask(taskId: string): Promise<AdminTask> {
  return (await adminRequest<{ task: AdminTask }>(`${taskPath(taskId)}/release`, { method: 'POST' })).task;
}

export async function withdrawTask(taskId: string): Promise<AdminTask> {
  return (await adminRequest<{ task: AdminTask }>(`${taskPath(taskId)}/withdraw`, { method: 'POST' })).task;
}

/** One request per image; the body is the raw file. */
export async function uploadTaskImage(taskId: string, file: Blob): Promise<TaskImage> {
  return (await adminRequest<{ image: TaskImage }>(`${taskPath(taskId)}/images`, { method: 'POST', rawBody: file }))
    .image;
}

export async function deleteTaskImage(imageId: string): Promise<void> {
  await adminRequest(`/api/classroom/admin/task-images/${encodeURIComponent(imageId)}`, { method: 'DELETE' });
}

/**
 * Copy the images of `source` tasks to the tasks of a new room (duplicate
 * flow). Tasks are matched by creation order. Returns the number of images
 * that could not be copied.
 */
export async function copyTaskImages(source: AdminTask[], targetRoomId: string): Promise<number> {
  if (!source.some((task) => task.images.length > 0)) {
    return 0;
  }

  let failed = 0;
  let targets: AdminTask[];

  try {
    targets = (await listTasks(targetRoomId)).tasks;
  } catch {
    return source.reduce((sum, task) => sum + task.images.length, 0);
  }

  for (const [index, task] of source.entries()) {
    const target = targets[index];

    for (const image of task.images) {
      try {
        if (!target) {
          throw new Error('missing task');
        }

        const response = await fetch(image.url, { credentials: 'same-origin' });

        if (!response.ok) {
          throw new Error(`image ${response.status}`);
        }

        await uploadTaskImage(target.id, await response.blob());
      } catch {
        failed++;
      }
    }
  }

  return failed;
}

/* ---------- start templates (FR-19) ---------- */

/** Shared projects of all rooms, newest first: the choices for a template. */
export async function listAllShares(): Promise<AdminShareSummary[]> {
  return (await adminRequest<{ shares: AdminShareSummary[] }>('/api/classroom/admin/shares')).shares;
}

/** Copy the files of a shared project into the task (sets or replaces the template). */
export async function setTaskTemplate(taskId: string, shareId: string): Promise<AdminTask> {
  return (
    await adminRequest<{ task: AdminTask }>(`${taskPath(taskId)}/template`, { method: 'POST', body: { shareId } })
  ).task;
}

export async function removeTaskTemplate(taskId: string): Promise<AdminTask> {
  return (await adminRequest<{ task: AdminTask }>(`${taskPath(taskId)}/template`, { method: 'DELETE' })).task;
}

/**
 * Copy the templates of `source` tasks to the tasks of a new room (duplicate
 * flow), matched by creation order. Returns the number that failed.
 */
export async function copyTaskTemplates(source: AdminTask[], targetRoomId: string): Promise<number> {
  const withTemplate = source.filter((task) => task.template);

  if (withTemplate.length === 0) {
    return 0;
  }

  let targets: AdminTask[];

  try {
    targets = (await listTasks(targetRoomId)).tasks;
  } catch {
    return withTemplate.length;
  }

  let failed = 0;

  for (const [index, task] of source.entries()) {
    if (!task.template) {
      continue;
    }

    try {
      const target = targets[index];

      if (!target) {
        throw new Error('missing task');
      }

      await adminRequest(`${taskPath(target.id)}/template`, { method: 'POST', body: { fromTaskId: task.id } });
    } catch {
      failed++;
    }
  }

  return failed;
}
