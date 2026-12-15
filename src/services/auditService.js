import { db } from "./firebase";
import { getAuth } from "firebase/auth";
import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";

const COLLECTION_NAME = "audit_logs";

/**
 * Compute shallow diff between before and after objects for changed fields only.
 */
export const computeAuditDiff = (before = {}, after = {}) => {
  const beforeDiff = {};
  const afterDiff = {};
  const keys = Object.keys(after || {});

  for (const key of keys) {
    if (key === "updatedAt" || key === "createdAt") continue;
    const prevVal = before?.[key];
    const nextVal = after?.[key];
    if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
      beforeDiff[key] = prevVal === undefined ? null : prevVal;
      afterDiff[key] = nextVal === undefined ? null : nextVal;
    }
  }

  if (Object.keys(afterDiff).length === 0) return null;
  return { before: beforeDiff, after: afterDiff };
};

/**
 * Fire-and-forget audit log writer. Never throws so it cannot block user actions.
 */
export const logAuditEvent = async ({
  action,
  target = null,
  changes = null,
  metadata = null,
}) => {
  try {
    const auth = getAuth();
    const user = auth.currentUser;

    const entry = {
      timestamp: serverTimestamp(),
      actor: user
        ? {
            uid: user.uid,
            email: user.email || null,
            name: user.displayName || user.email || "Unknown",
          }
        : {
            uid: "anonymous",
            email: null,
            name: "System / Anonymous",
          },
      action,
      target: target || null,
      changes: changes || null,
      metadata: {
        ...(metadata || {}),
        page: typeof window !== "undefined" ? window.location.pathname : null,
      },
    };

    await addDoc(collection(db, COLLECTION_NAME), entry);
  } catch (err) {
    console.warn("[auditService] Failed to write audit log:", err?.message || err);
  }
};

/**
 * On-demand paginated reader for Super Admin Audit Logs view.
 * Never called automatically on mount.
 */
export const getAuditLogs = async ({
  startDate = null,
  endDate = null,
  action = "",
  targetId = "",
  pageSize = 50,
  lastDoc = null,
} = {}) => {
  const constraints = [];

  if (action && action !== "ALL") {
    constraints.push(where("action", "==", action));
  }
  if (targetId && targetId.trim()) {
    constraints.push(where("target.id", "==", targetId.trim()));
  }
  if (startDate) {
    constraints.push(where("timestamp", ">=", Timestamp.fromDate(new Date(startDate))));
  }
  if (endDate) {
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    constraints.push(where("timestamp", "<=", Timestamp.fromDate(end)));
  }

  constraints.push(orderBy("timestamp", "desc"));
  if (lastDoc) {
    constraints.push(startAfter(lastDoc));
  }
  constraints.push(limit(pageSize));

  const q = query(collection(db, COLLECTION_NAME), ...constraints);
  const snapshot = await getDocs(q);

  return {
    logs: snapshot.docs.map((d) => ({ id: d.id, ...d.data() })),
    lastDoc: snapshot.docs[snapshot.docs.length - 1] || null,
    hasMore: snapshot.docs.length === pageSize,
  };
};

