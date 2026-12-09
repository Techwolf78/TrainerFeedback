import { useEffect, useMemo, useState } from "react";
import {
  buildResponseDaysMap,
  getResponseDaysForSessions,
  isDurationUnsetOrLow,
} from "@/lib/trainingHours";

/**
 * Loads distinct response-day counts for sessions whose duration is unset or <= 3h,
 * for use with getSessionTrainingHours / sumTrainingHours.
 *
 * scopedResponses (optional): responses already loaded for the current view
 * (date range / trainer / batch filters applied, each with sessionId). When given,
 * day counts for those sessions come only from these responses, so a single-day
 * filter counts one day rather than every day the session ever collected responses.
 */
const useSessionResponseDays = (sessions, scopedResponses = null) => {
  const [responseDays, setResponseDays] = useState({});

  // Stable key so the effect only re-runs when the relevant set of sessions changes
  const key = useMemo(
    () =>
      (sessions || [])
        .filter((s) => s?.id && isDurationUnsetOrLow(s.sessionDuration))
        .map((s) => s.id)
        .sort()
        .join(","),
    [sessions]
  );

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    getResponseDaysForSessions(sessions || []).then((map) => {
      if (!cancelled) setResponseDays((prev) => ({ ...prev, ...map }));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const scopedDays = useMemo(
    () => (scopedResponses?.length ? buildResponseDaysMap(scopedResponses) : null),
    [scopedResponses]
  );

  return useMemo(
    () => (scopedDays ? { ...responseDays, ...scopedDays } : responseDays),
    [responseDays, scopedDays]
  );
};

export default useSessionResponseDays;
