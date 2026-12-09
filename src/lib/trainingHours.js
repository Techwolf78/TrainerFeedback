import { getResponses } from "@/services/superadmin/responseService";

/**
 * Training-hours rule shared by every dashboard:
 *   - If a session's stored duration is a real value (> 3h), use it.
 *   - If it is unset or a low placeholder (1-3h), estimate it as
 *     6h x number of distinct days on which responses were collected.
 *   - If no response days are known, fall back to the stored value (or the legacy 1h default).
 */
export const HOURS_PER_TRAINING_DAY = 6;
export const LOW_DURATION_THRESHOLD_MIN = 3 * 60;

export const isDurationUnsetOrLow = (minutes) =>
  !Number(minutes) || Number(minutes) <= LOW_DURATION_THRESHOLD_MIN;

export const getSessionTrainingHours = (session, responseDaysMap = {}) => {
  const minutes = Number(session?.sessionDuration) || 0;
  if (!isDurationUnsetOrLow(minutes)) return minutes / 60;
  const days = responseDaysMap?.[session?.id] || 0;
  if (days > 0) return days * HOURS_PER_TRAINING_DAY;
  return (minutes || 60) / 60;
};

export const sumTrainingHours = (sessions = [], responseDaysMap = {}) =>
  sessions.reduce((sum, s) => sum + getSessionTrainingHours(s, responseDaysMap), 0);

const toLocalDayKey = (value) => {
  let d = null;
  if (value?.toDate) d = value.toDate();
  else if (typeof value === "string" || typeof value === "number") d = new Date(value);
  else if (value instanceof Date) d = value;
  if (!d || isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

export const countResponseDays = (responses = []) => {
  const days = new Set();
  responses.forEach((r) => {
    const key = toLocalDayKey(r.submittedAt);
    if (key) days.add(key);
  });
  return days.size;
};

/**
 * Builds { [sessionId]: distinctResponseDays } from already-loaded responses
 * (each response must carry sessionId). Used to scope day counts to the current
 * view, e.g. a selected date range.
 */
export const buildResponseDaysMap = (responses = []) => {
  const bySession = {};
  responses.forEach((r) => {
    if (!r?.sessionId) return;
    const key = toLocalDayKey(r.submittedAt);
    if (!key) return;
    (bySession[r.sessionId] ||= new Set()).add(key);
  });
  const result = {};
  Object.entries(bySession).forEach(([id, days]) => {
    result[id] = days.size;
  });
  return result;
};

// Module-level cache shared across dashboards: sessionId -> Promise<number of response days>
const responseDaysCache = new Map();

const loadResponseDays = (sessionId) => {
  if (!responseDaysCache.has(sessionId)) {
    const p = getResponses(sessionId)
      .then(countResponseDays)
      .catch((err) => {
        responseDaysCache.delete(sessionId); // allow retry later
        console.error("Failed to load response days for session", sessionId, err);
        return 0;
      });
    responseDaysCache.set(sessionId, p);
  }
  return responseDaysCache.get(sessionId);
};

/**
 * Returns { [sessionId]: distinctResponseDays } for the sessions that need it
 * (stored duration unset or <= 3h). Other sessions are skipped to avoid extra reads.
 */
export const getResponseDaysForSessions = async (sessions = [], concurrency = 10) => {
  const ids = [
    ...new Set(
      sessions
        .filter((s) => s?.id && isDurationUnsetOrLow(s.sessionDuration))
        .map((s) => s.id)
    ),
  ];
  const result = {};
  for (let i = 0; i < ids.length; i += concurrency) {
    const chunk = ids.slice(i, i + concurrency);
    const counts = await Promise.all(chunk.map(loadResponseDays));
    chunk.forEach((id, idx) => {
      result[id] = counts[idx];
    });
  }
  return result;
};
