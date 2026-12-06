/*
 * Code-Raum AI path (DESIGN §4). Importing this module installs the CodeRaum
 * provider lock (see ./provider.ts).
 */
export { bindAiContext, getAiContext, runWithAiContext, type AiContext } from './context';
export { aiUnavailableError, toClassroomErrorResponse, toClassroomStreamErrorMessage } from './errors';
export { requireRoomAiAccess } from './gate';
export { getClassroomLanguageInstruction } from './language';
export { getCodeRaumProvider, installCodeRaumProvider } from './provider';
export { getClassroomRateLimitSubject } from './ratelimit-key';
export { classroomKeyRouteResponse, classroomModelsResponse, withClassroomAi } from './routes';
