import { adminRequest } from './api';
import type { AdminTask, AdminTaskList, TaskImage } from '~/lib/classroom/types';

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
