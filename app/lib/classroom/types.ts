/*
 * Shared Code-Raum types (client and server). No runtime imports here, so the
 * client bundle never pulls in server code.
 */

export type RoomStatus = 'active' | 'closed';

export interface RoomModel {
  id: string;
  label: string;
  description: string;

  /**
   * Model reads images (FR-17). Stored from the backend model list when the
   * room is saved; missing = unknown. Never taken from client input.
   */
  supportsImages?: boolean;
}

/**
 * Room model as participants get it: image support from the room, else the
 * server's model list. Missing = unknown; the client then attaches images,
 * the same rule as the server, which only blocks a model known to be text-only.
 */
export interface ParticipantRoomModel extends RoomModel {
  supportsImages?: boolean;
}

export interface BudgetLine {
  spent: number;
  limit: number;
  remaining: number;
}

export type BudgetBlocker = 'person' | 'room' | 'global';

export interface BudgetStatus {
  person: BudgetLine;
  room: BudgetLine;
  global: BudgetLine;
  effectiveRemaining: number;
  blockedBy: BudgetBlocker | null;
}

export interface ClassroomRoomInfo {
  id: string;
  slug: string;
  name: string;
  models: ParticipantRoomModel[];
  defaultModel: string;
  endsAt: number;
  status: RoomStatus;
}

export interface ClassroomParticipantInfo {
  id: string;
  name: string;
}

export type ClassroomMe =
  | {
      mode: 'participant';
      room: ClassroomRoomInfo;
      participant: ClassroomParticipantInfo;
      budget: BudgetStatus;
      isAdmin: boolean;
    }
  | { mode: 'admin' }
  | { mode: 'anonymous' };

/** Error body returned by every classroom API on failure. */
export interface ClassroomErrorBody {
  error: true;
  code: string;
  message: string;
  statusCode: number;
  field?: string;
}

/** A backend model as listed for admins (prices in USD per million tokens). */
export interface BackendModel {
  id: string;
  name: string;
  inputPerMTok: number;
  outputPerMTok: number;

  /** Reads images, from the backend's model metadata; undefined when the backend does not say. */
  supportsImages?: boolean;
}

/** Shared project file map: relative path -> file. Binary content is base64. */
export type SharedFiles = Record<string, { content: string; isBinary: boolean }>;

export interface SharedProject {
  id: string;
  title: string;
  createdAt: number;
  authorName: string;
  roomSlug: string;
  files: SharedFiles;
}

export interface ShareSummary {
  id: string;
  title: string;
  createdAt: number;
  authorName: string;
  participantId: string | null;
  sizeBytes: number;
  url: string;

  /** Task the project was shared for (FR-17); null = "Ohne Aufgabe". */
  taskId: string | null;
  taskTitle: string | null;
}

/** Room as returned by admin APIs. `password` is only present on the detail endpoint. */
export interface AdminRoom {
  id: string;
  slug: string;
  name: string;
  leader: string;
  budgetTotalUsd: number;
  budgetPersonUsd: number;
  models: RoomModel[];
  defaultModel: string;
  endsAt: number;
  closedAt: number | null;
  createdAt: number;
  status: RoomStatus;

  /** Time when the room and its data are deleted automatically (null while active). */
  deleteAt: number | null;
  joinUrl: string;
  spentUsd: number;
  requestCount: number;
  participantCount: number;
  shareCount: number;
  password?: string;
}

export interface UsageSummary {
  requests: number;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}

export interface RoomUsage {
  room: UsageSummary;
  participants: Array<UsageSummary & { id: string; name: string; lastSeenAt: number; createdAt: number }>;
}

export interface AdminOverview {
  month: string;
  global: BudgetLine & { blocked: boolean };
  rooms: AdminRoom[];
}

/* ---------- room tasks (FR-17) ---------- */

export type TaskStatus = 'draft' | 'released';

export interface TaskImage {
  id: string;

  /** Relative URL; only the leader and members of the room (released tasks) may load it. */
  url: string;
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
  sizeBytes: number;
}

/** A task as the leader sees it (drafts included). */
export interface AdminTask {
  id: string;
  roomId: string;

  /** Creation order within the room (increasing, not renumbered after deletes). */
  position: number;
  title: string;
  body: string;
  status: TaskStatus;
  startReleased: boolean;

  /** Time of the last release; null for a task that was never released. */
  releasedAt: number | null;
  createdAt: number;
  updatedAt: number;
  images: TaskImage[];

  /** Shared projects assigned to this task. */
  shareCount: number;
}

/** A released task as participants see it. */
export interface RoomTask {
  id: string;
  title: string;
  body: string;
  releasedAt: number;
  updatedAt: number;
  images: TaskImage[];
}

/** GET /api/classroom/admin/rooms/:id/tasks */
export interface AdminTaskList {
  tasks: AdminTask[];

  /** The latest released task that is still released (FR-17), shown on the beamer. */
  currentTask: AdminTask | null;
  marker: string;
}

/** GET /api/classroom/tasks[?since=marker] */
export type RoomTaskList =
  | { changed: true; marker: string; tasks: RoomTask[]; currentTaskId: string | null }
  | { changed: false; marker: string };
