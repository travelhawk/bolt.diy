/*
 * Shared Code-Raum types (client and server). No runtime imports here, so the
 * client bundle never pulls in server code.
 */

export type RoomStatus = 'active' | 'closed';

export interface RoomModel {
  id: string;
  label: string;
  description: string;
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
  models: RoomModel[];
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
