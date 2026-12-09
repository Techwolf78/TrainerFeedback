import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  Copy,
  PlayCircle,
  MoreHorizontal,
  Pencil,
  Trash2,
  Power,
  Shield,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Share2,
  Download,
  BarChart3,
  AlertTriangle,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  Filter,
  RotateCcw,
  Search,
} from "lucide-react";
import { FiCheckSquare } from "react-icons/fi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalDescription,
  ModalClose,
} from "@/components/ui/modal";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  createSession,
  updateSession,
  closeSessionWithStats,
  deleteSession,
  restoreSession,
} from "@/services/superadmin/sessionService";
import {
  compileSessionStats,
  getResponses,
  compileSessionStatsFromResponses,
  compileAllSegmentsFromResponses,
  saveDecoupledStats,
  migrateSessionStats,
} from "@/services/superadmin/responseService";
import { serverTimestamp, doc, updateDoc } from "firebase/firestore";
import { db } from "@/services/firebase";
import { getAcademicConfig } from "@/services/superadmin/academicService";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import SessionAnalytics from "./SessionAnalytics";
import SessionWizard from "@/components/shared/SessionWizard";
import { ShareSessionModal } from "@/components/shared/ShareSessionModal";
import { useSuperAdminData } from "@/contexts/SuperAdminDataContext";

// Helper to render session ID in two lines to save width
const renderSessionId = (id) => {
  if (!id) return "-";
  if (id.includes("-")) {
    const parts = id.split("-");
    if (parts.length >= 4) {
      const firstPart = parts.slice(0, 2).join("-");
      const secondPart = parts.slice(2).join("-");
      return (
        <div className="leading-tight font-mono text-[10px] text-muted-foreground">
          <div>{firstPart}</div>
          <div>{secondPart}</div>
        </div>
      );
    } else {
      const mid = Math.ceil(parts.length / 2);
      const firstPart = parts.slice(0, mid).join("-");
      const secondPart = parts.slice(mid).join("-");
      return (
        <div className="leading-tight font-mono text-[10px] text-muted-foreground">
          <div>{firstPart}</div>
          <div>{secondPart}</div>
        </div>
      );
    }
  }
  if (id.length > 10) {
    return (
      <div className="leading-tight font-mono text-[10px] text-muted-foreground">
        <div>{id.substring(0, 10)}</div>
        <div>{id.substring(10)}</div>
      </div>
    );
  }
  return (
    <span className="font-mono text-[10px] text-muted-foreground">{id}</span>
  );
};

const SessionsTab = ({
  colleges,
  academicConfig: globalConfig,
  onRefresh,
  isDialogOpen,
  setDialogOpen,
}) => {
  const {
    sessions,
    trainers,
    templates,
    projectCodes,
    loadSessions,
    loadMoreSessions,
    hasMoreSessions,
    loadingMoreSessions,
  } = useSuperAdminData();
  const [loading, setLoading] = useState(false);
  // [RETIRED 2026-06-29] isRepairing was used by the one-time "Repair Stats" button.
  // const [isRepairing, setIsRepairing] = useState(false);
  const [isBatchCompiling, setIsBatchCompiling] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchSessions, setBatchSessions] = useState([]);
  const [currentBatchIndex, setCurrentBatchIndex] = useState(-1);

  // Session Tab State (All, Active, Past)
  const [sessionTab, setSessionTab] = useState("all");

  // Filters State
  const [filters, setFilters] = useState({
    collegeId: "all",
    course: "all",
    domain: "all",
    topic: "",
    trainerId: "all",
    projectCode: "all",
  });

  const resetFilters = () => {
    setFilters({
      collegeId: "all",
      course: "all",
      domain: "all",
      topic: "",
      trainerId: "all",
      projectCode: "all",
    });
  };

  // Session stats for cards
  const sessionStats = useMemo(() => {
    const total = sessions.filter((s) => s.archived !== true).length;
    const active = sessions.filter(
      (s) => s.status === "active" && s.archived !== true,
    ).length;
    const inactive = sessions.filter(
      (s) => s.status === "inactive" && s.archived !== true,
    ).length;
    const archived = sessions.filter((s) => s.archived === true).length;
    return { total, active, inactive, archived };
  }, [sessions]);

  // Dialog & Wizard State - Use props if provided, otherwise local state
  const [localSessionDialogOpen, setLocalSessionDialogOpen] = useState(false);
  const sessionDialogOpen =
    isDialogOpen !== undefined ? isDialogOpen : localSessionDialogOpen;
  const setSessionDialogOpen = setDialogOpen || setLocalSessionDialogOpen;

  const [editingSessionId, setEditingSessionId] = useState(null); // null = create mode, id = edit mode
  const [duplicatingSession, setDuplicatingSession] = useState(null); // Holds session configuration being duplicated

  // Export Confirmation Dialog
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [sessionToExport, setSessionToExport] = useState(null);

  // Share Session Modal
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [sessionToShare, setSessionToShare] = useState(null);

  // Inline Analytics View
  const [selectedSessionForAnalytics, setSelectedSessionForAnalytics] =
    useState(null);

  // Clean up dialog states when modal is closed
  useEffect(() => {
    if (!sessionDialogOpen) {
      setEditingSessionId(null);
      setDuplicatingSession(null);
    }
  }, [sessionDialogOpen]);

  // Form Data

  // Dynamic Options based on selection

  // Removed useEffect - data comes from context with real-time subscription
  // useEffect for domain-based trainer filtering still needed

  // loadInitialData removed - data comes from context

  // General search across project code, college, trainer, topic, domain, etc.
  const searchTokens = useMemo(
    () =>
      (filters.topic || "")
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    [filters.topic]
  );

  const collegeNameById = useMemo(() => {
    const map = {};
    (colleges || []).forEach((c) => {
      map[c.id] = [c.name, c.code].filter(Boolean).join(" ");
    });
    return map;
  }, [colleges]);

  const buildSessionSearchText = (session) => {
    const trainersList =
      session.assignedTrainers ||
      (session.assignedTrainer ? [session.assignedTrainer] : []);
    return [
      session.id,
      session.topic,
      session.projectCode,
      session.collegeName,
      collegeNameById[session.collegeId],
      session.domain,
      session.course,
      session.year,
      session.branch,
      ...(session.branches || []),
      session.batch,
      ...(session.batches || []),
      session.academicYear,
      session.sessionDate,
      session.sessionTime,
      session.status,
      session.trainerName,
      ...trainersList.flatMap((t) => [t?.name, t?.trainer_id, t?.email]),
    ]
      .filter((v) => v != null && v !== "")
      .join(" ")
      .toLowerCase();
  };

  // Filter Logic (including tab filter)
  const filteredSessions = useMemo(() => {
    return sessions
      .filter((session) => {
        // Tab filter
        if (sessionTab === "archived") {
          if (session.archived !== true) return false;
        } else {
          if (session.archived === true) return false;
          if (sessionTab === "active" && session.status !== "active")
            return false;
          if (sessionTab === "inactive" && session.status !== "inactive")
            return false;
        }

        // Existing filters
        if (
          filters.collegeId !== "all" &&
          session.collegeId !== filters.collegeId
        )
          return false;
        if (filters.course !== "all" && session.course !== filters.course)
          return false;
        if (filters.domain !== "all" && session.domain !== filters.domain)
          return false;
        if (
          filters.trainerId !== "all" &&
          !(
            session.assignedTrainers ||
            (session.assignedTrainer ? [session.assignedTrainer] : [])
          ).some((t) => t.id === filters.trainerId)
        )
          return false;
        if (
          filters.projectCode !== "all" &&
          session.projectCode !== filters.projectCode
        )
          return false; // [NEW]
        // General search: every word must match at least one session field
        if (searchTokens.length > 0) {
          const haystack = buildSessionSearchText(session);
          if (!searchTokens.every((token) => haystack.includes(token)))
            return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Sort by sessionDate descending
        const dateA = new Date(a.sessionDate || 0);
        const dateB = new Date(b.sessionDate || 0);
        return dateB - dateA;
      });
  }, [sessions, sessionTab, filters, searchTokens, collegeNameById]);

  // Session Creation Logic

  const handleToggleStatus = async (session) => {
    // Only allow closing active sessions - no reopening allowed
    if (session.status !== "active") {
      toast.error(
        "This phase is permanently closed and cannot be reopened. Create a new session instead.",
      );
      return;
    }

    const confirmed = confirm(
      "⚠️  PERMANENT ACTION\n\nClosing this session phase will:\n• Compile all current feedback statistics\n• Lock this phase permanently (cannot be reopened)\n• Allow you to create a new session for the next phase\n\nThis action cannot be undone.\n\nProceed?",
    );

    if (!confirmed) return;

    try {
      toast.loading("Compiling feedback statistics...");
      await closeSessionWithStats(session.id);
      toast.dismiss();
      toast.success(
        "Session phase permanently closed with compiled statistics",
      );
    } catch (error) {
      toast.dismiss();
      toast.error("Failed to close session");
      console.error(error);
    }
  };

  /*
  const handleRecalculateStats = async (session) => {
    if (!confirm("Are you sure you want to recalculate stats from raw responses? This will overwrite the existing compiled stats.")) return;
    const toastId = toast.loading("Recalculating stats...");
    try {
      const allResponses = await getResponses(session.id);
      const newStats = compileSessionStatsFromResponses(allResponses, session.questions || []);
      await updateDoc(doc(db, "sessions", session.id), {
        compiledStats: newStats
      });
      toast.success("Stats recalculated successfully!", { id: toastId });
    } catch (error) {
      toast.error("Failed to recalculate stats", { id: toastId });
      console.error(error);
    }
  };
*/

  const handleCompileStats = async (session) => {
    // Only allow manual compilation for active sessions
    if (session.status !== "active") {
      toast.error(
        "Cannot compile stats for a closed phase. Stats are permanently archived.",
      );
      return;
    }

    try {
      toast.loading("Compiling live feedback statistics...");
      const stats = await compileSessionStats(
        session.id,
        session.reactivationCount || 0,
      );

      // Update session document with latest compiled stats without closing it
      await updateSession(session.id, {
        compiledStats: stats,
        lastCompiledAt: serverTimestamp(),
      });

      toast.dismiss();
      toast.success("Statistics updated for all dashboards");
    } catch (error) {
      toast.dismiss();
      toast.error("Failed to compile statistics");
      console.error(error);
    }
  };

  const handleBatchCompile = async () => {
    const activeSessions = sessions.filter(
      (s) => s.status === "active" && s.archived !== true,
    );
    if (activeSessions.length === 0) {
      toast.info("No active sessions found to compile.");
      return;
    }
    const initialBatch = activeSessions.map((s) => ({
      id: s.id,
      topic: s.topic,
      collegeName: s.collegeName,
      status: "pending",
      responsesCount: 0,
      avgRating: 0,
      reactivationCount: s.reactivationCount || 0,
    }));

    setBatchSessions(initialBatch);
    setCurrentBatchIndex(0);
    setBatchModalOpen(true);
    setIsBatchCompiling(true);

    let compiledCount = 0;
    let failedCount = 0;

    for (let i = 0; i < initialBatch.length; i++) {
      setCurrentBatchIndex(i);
      setBatchSessions((prev) =>
        prev.map((s, idx) => (idx === i ? { ...s, status: "compiling" } : s)),
      );

      try {
        const session = initialBatch[i];
        const stats = await compileSessionStats(
          session.id,
          session.reactivationCount,
        );

        await updateSession(session.id, {
          compiledStats: stats,
          lastCompiledAt: serverTimestamp(),
        });

        setBatchSessions((prev) =>
          prev.map((s, idx) =>
            idx === i
              ? {
                  ...s,
                  status: "success",
                  responsesCount: stats.totalResponses || 0,
                  avgRating: stats.avgRating || 0,
                }
              : s,
          ),
        );
        compiledCount++;
      } catch (error) {
        console.error(
          `Error compiling batch session ${initialBatch[i].id}:`,
          error,
        );
        setBatchSessions((prev) =>
          prev.map((s, idx) =>
            idx === i
              ? {
                  ...s,
                  status: "failed",
                  error: error?.message || "Failed to compile stats",
                }
              : s,
          ),
        );
        failedCount++;
      }

      if (i < initialBatch.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }

    setIsBatchCompiling(false);
    toast.success(
      `Batch compilation completed: ${compiledCount} success, ${failedCount} failed.`,
    );
    onRefresh && onRefresh();
  };

  const handleArchiveSession = async (id) => {
    if (confirm("Are you sure you want to archive this session?")) {
      try {
        toast.loading("Archiving session...");
        await deleteSession(id);
        toast.dismiss();
        toast.success("Session archived successfully");
        onRefresh && onRefresh();
      } catch (error) {
        toast.dismiss();
        toast.error("Failed to archive session");
        console.error(error);
      }
    }
  };

  const handleRestoreSession = async (id) => {
    try {
      toast.loading("Restoring session...");
      await restoreSession(id);
      toast.dismiss();
      toast.success("Session restored successfully");
      onRefresh && onRefresh();
    } catch (error) {
      toast.dismiss();
      toast.error("Failed to restore session");
      console.error(error);
    }
  };

  const handleMigrateLegacyStats = async () => {
    const legacySessions = sessions.filter(
      (s) =>
        s.compiledStats &&
        s.compiledStats.ratingDistribution &&
        s.status === "inactive",
    );
    if (legacySessions.length === 0) {
      toast.info("No legacy sessions found to migrate");
      return;
    }
    if (
      !confirm(
        `This will migrate ${legacySessions.length} session(s) from legacy stats to subcollections. Continue?`,
      )
    )
      return;

    setIsMigrating(true);
    const toastId = toast.loading(
      `Migrating ${legacySessions.length} sessions...`,
    );
    let success = 0;
    let failed = 0;

    for (const session of legacySessions) {
      try {
        const result = await migrateSessionStats(session.id, session);
        if (result) success++;
        else failed++;
      } catch {
        failed++;
      }
    }

    toast.success(`Migration complete: ${success} migrated, ${failed} failed`, {
      id: toastId,
    });
    setIsMigrating(false);
  };

  /**
   * Re-compiles and saves stats for any session whose branch or batch names
   * contain a forward slash — which previously caused the Firebase
   * "invalid document reference" error. Safe to run multiple times.
   */
  const handleRepairSlashStats = async () => {
    const hasSlash = (arr) =>
      (arr || []).some((v) => typeof v === "string" && v.includes("/"));

    const affectedSessions = sessions.filter((s) => {
      const branches = s.branches || (s.branch ? [s.branch] : []);
      const batches = s.batches || (s.batch ? [s.batch] : []);
      return hasSlash(branches) || hasSlash(batches);
    });

    if (affectedSessions.length === 0) {
      toast.success("No affected sessions found — all stats are clean! ✅");
      return;
    }

    if (
      !confirm(
        `Found ${affectedSessions.length} session(s) with "/" in branch or batch names.\n\nThis will re-compile and repair their stats subcollections. Continue?`,
      )
    )
      return;

    setIsRepairing(true);
    const toastId = toast.loading(
      `Repairing stats for ${affectedSessions.length} session(s)...`,
    );
    let success = 0;
    let failed = 0;

    for (const session of affectedSessions) {
      try {
        const stats = await compileSessionStats(
          session.id,
          session.reactivationCount || 0,
        );
        await updateSession(session.id, {
          compiledStats: stats,
          lastCompiledAt: serverTimestamp(),
        });
        success++;
      } catch (err) {
        console.error(`[RepairStats] Failed for session ${session.id}:`, err);
        failed++;
      }
    }

    toast.success(
      `Stats repair complete: ${success} fixed, ${failed} failed.`,
      { id: toastId },
    );
    setIsRepairing(false);
    onRefresh && onRefresh();
  };

  const handleExportResponses = (session) => {
    // Show confirmation dialog
    setSessionToExport(session);
    setExportDialogOpen(true);
  };

  const confirmExport = async () => {
    const session = sessionToExport;
    if (!session) return;

    try {
      toast.loading("Fetching responses and generating Excel report...");

      // Fetch detailed responses
      const { getResponses } =
        await import("@/services/superadmin/responseService");
      const responses = await getResponses(session.id);

      // Compile stats on the fly for active/open sessions or if missing to guarantee freshness
      let stats = session.compiledStats;
      if (!stats || session.status === "active") {
        stats = compileSessionStatsFromResponses(
          responses,
          session.questions || [],
        );
      }

      if (!stats || stats.totalResponses === 0) {
        toast.dismiss();
        toast.error("No responses available to export");
        return;
      }

      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Gryphon Academy";
      workbook.created = new Date();

      // --- SHEET 1: RESPONSES ---
      const responsesSheet = workbook.addWorksheet("Responses");

      // Dynamic columns based on questions
      const questions = session.questions || [];
      const columns = [
        { header: "Response ID", key: "id", width: 20 },
        { header: "Submitted At", key: "submittedAt", width: 20 },
        { header: "Device ID", key: "deviceId", width: 20 },
        { header: "Trainer Name", key: "selectedTrainerName", width: 25 },
        ...questions.map((q, i) => ({
          header: `Q${i + 1}: ${q.text || q.question}`,
          key: `q_${q.id}`,
          width: 30,
        })),
      ];
      responsesSheet.columns = columns;

      // Add rows
      const rows = responses.map((resp) => {
        const row = {
          id: resp.id,
          submittedAt: resp.submittedAt?.toDate
            ? resp.submittedAt.toDate().toLocaleString()
            : new Date(resp.submittedAt).toLocaleString(),
          deviceId: resp.deviceId,
          selectedTrainerName: resp.selectedTrainerName || "N/A",
        };
        // Map answers to columns
        if (resp.answers) {
          resp.answers.forEach((ans) => {
            row[`q_${ans.questionId}`] = ans.value;
          });
        }
        return row;
      });
      responsesSheet.addRows(rows);

      // Style Header
      responsesSheet.getRow(1).font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
      };
      responsesSheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF4F46E5" },
      };

      // --- SHEET 2: SUMMARY ---
      const summarySheet = workbook.addWorksheet("Summary Stats");
      summarySheet.columns = [
        { header: "Field", key: "field", width: 25 },
        { header: "Value", key: "value", width: 40 },
      ];
      summarySheet.addRows([
        { field: "Session Topic", value: session.topic },
        { field: "College", value: session.collegeName },
        {
          field: "Trainer",
          value:
            (
              session.assignedTrainers ||
              (session.assignedTrainer ? [session.assignedTrainer] : [])
            )
              .map((t) => t.name)
              .join(", ") || "N/A",
        },
        { field: "Domain", value: session.domain },
        { field: "Course", value: session.course },
        {
          field: "Batch",
          value:
            (session.batches || (session.batch ? [session.batch] : [])).join(
              ", ",
            ) || "N/A",
        },
        {
          field: "Department",
          value:
            (session.branches || (session.branch ? [session.branch] : [])).join(
              ", ",
            ) || "N/A",
        },
        { field: "Session Date", value: session.sessionDate },
        { field: "Session Time", value: session.sessionTime },
        { field: "", value: "" },
        { field: "Total Responses", value: stats.totalResponses },
        { field: "Average Rating", value: stats.avgRating },
        { field: "Top Rating", value: stats.topRating },
        { field: "Least Rating", value: stats.leastRating },
      ]);
      // Style header
      summarySheet.getRow(1).font = { bold: true };
      summarySheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF6366F1" },
      };
      summarySheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };

      // Append classic stats (Rating Dist, Comments) to Summary Sheet or separate sheets?
      // User asked for "second sheet will contain the summary stats with the comments and stuff entire stats"
      // So I'll put everything else in subsequent sheets or append to Summary.
      // Let's create separate sheets for clarity as per previous design, but keep Summary as Sheet 2.

      // ... (Existing Rating Distribution Logic) ...
      const ratingSheet = workbook.addWorksheet("Rating Distribution");
      ratingSheet.columns = [
        { header: "Rating", key: "rating", width: 15 },
        { header: "Count", key: "count", width: 15 },
        { header: "Percentage", key: "percentage", width: 15 },
      ];
      const totalRatings = Object.values(stats.ratingDistribution || {}).reduce(
        (a, b) => a + b,
        0,
      );
      Object.entries(stats.ratingDistribution || {}).forEach(
        ([rating, count]) => {
          ratingSheet.addRow({
            rating: `${rating} Star`,
            count: count,
            percentage:
              totalRatings > 0
                ? `${((count / totalRatings) * 100).toFixed(1)}%`
                : "0%",
          });
        },
      );
      ratingSheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      ratingSheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF6366F1" },
      };

      // ... (Existing Comments Logic) ...
      const commentsSheet = workbook.addWorksheet("Comments");
      commentsSheet.columns = [
        { header: "Category", key: "category", width: 20 },
        { header: "Comment", key: "comment", width: 60 },
        { header: "Avg Rating", key: "avgRating", width: 15 },
      ];
      (stats.topComments || []).forEach((c) => {
        commentsSheet.addRow({
          category: "Top Rated",
          comment: c.text,
          avgRating: c.avgRating,
        });
      });
      (stats.avgComments || []).forEach((c) => {
        commentsSheet.addRow({
          category: "Average",
          comment: c.text,
          avgRating: c.avgRating,
        });
      });
      (stats.leastRatedComments || []).forEach((c) => {
        commentsSheet.addRow({
          category: "Least Rated",
          comment: c.text,
          avgRating: c.avgRating,
        });
      });
      commentsSheet.getRow(1).font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
      };
      commentsSheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF6366F1" },
      };

      // Generate and download
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      saveAs(
        blob,
        `feedback_${session.topic.replace(/[^a-z0-9]/gi, "_")}_${session.sessionDate}.xlsx`,
      );

      toast.dismiss();
      toast.success("Excel report exported successfully");
    } catch (error) {
      console.error("Export error:", error);
      toast.dismiss();
      toast.error("Failed to export report");
    } finally {
      setExportDialogOpen(false);
      setSessionToExport(null);
    }
  };

  const handleDuplicateSession = (session) => {
    setEditingSessionId(null);
    setDuplicatingSession(session);
    setSessionDialogOpen(true);
  };

  const uniqueCourses = [...new Set(sessions.map((s) => s.course))].filter(
    Boolean,
  );
  const uniqueDomains = [...new Set(sessions.map((s) => s.domain))].filter(
    Boolean,
  );

  // Show analytics inline when a session is selected
  if (selectedSessionForAnalytics) {
    return (
      <SessionAnalytics
        session={selectedSessionForAnalytics}
        onBack={() => setSelectedSessionForAnalytics(null)}
      />
    );
  }

  return (
    <>
      <div className="space-y-3.5">
        {/* Stats Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="flex items-center gap-3 p-3 bg-white border border-slate-200/80 rounded-xl shadow-xs">
            <div className="h-10 w-10 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0">
              <Calendar className="h-5 w-5 text-blue-600" />
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-bold text-slate-800 leading-tight">
                {sessionStats.total}
              </p>
              <p className="text-xs text-slate-500 font-medium">Total Sessions</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 bg-white border border-slate-200/80 rounded-xl shadow-xs">
            <div className="h-10 w-10 rounded-lg bg-emerald-50 flex items-center justify-center flex-shrink-0">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-bold text-slate-800 leading-tight">
                {sessionStats.active}
              </p>
              <p className="text-xs text-slate-500 font-medium">Active Sessions</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 bg-white border border-slate-200/80 rounded-xl shadow-xs">
            <div className="h-10 w-10 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
              <FiCheckSquare className="h-5 w-5 text-slate-600" />
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-bold text-slate-800 leading-tight">
                {sessionStats.inactive}
              </p>
              <p className="text-xs text-slate-500 font-medium">Completed Sessions</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 bg-white border border-slate-200/80 rounded-xl shadow-xs">
            <div className="h-10 w-10 rounded-lg bg-amber-50 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-bold text-slate-800 leading-tight">
                {sessionStats.archived}
              </p>
              <p className="text-xs text-slate-500 font-medium">Archived Sessions</p>
            </div>
          </div>
        </div>

        {/* Session Tabs */}
        <div className="flex p-1 bg-slate-100/90 rounded-lg border border-slate-200/80 w-full">
          <button
            onClick={() => setSessionTab("all")}
            className={`flex-1 px-3 py-1.5 text-xs font-semibold transition-all duration-150 rounded-md ${
              sessionTab === "all"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
            }`}
          >
            All Sessions
          </button>
          <button
            onClick={() => setSessionTab("active")}
            className={`flex-1 px-3 py-1.5 text-xs font-semibold transition-all duration-150 rounded-md ${
              sessionTab === "active"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
            }`}
          >
            Active Sessions
          </button>
          <button
            onClick={() => setSessionTab("inactive")}
            className={`flex-1 px-3 py-1.5 text-xs font-semibold transition-all duration-150 rounded-md ${
              sessionTab === "inactive"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
            }`}
          >
            Inactive Sessions
          </button>
          <button
            onClick={() => setSessionTab("archived")}
            className={`flex-1 px-3 py-1.5 text-xs font-semibold transition-all duration-150 rounded-md ${
              sessionTab === "archived"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
            }`}
          >
            Archived Sessions
          </button>
        </div>

        {/* Filter Bar */}
        <Card className="border-slate-200/80 shadow-xs">
          <CardHeader className="px-4 py-2.5 pb-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-bold text-slate-800">Filters</CardTitle>
              </div>
              <Button
                variant="default"
                size="sm"
                onClick={resetFilters}
                className="h-7 text-xs px-2.5 gap-1.5 bg-slate-800 hover:bg-slate-900 text-white font-medium"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            </div>
          </CardHeader>
          <CardContent className="px-4 pt-1 pb-3">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">College</Label>
                <Select
                  value={filters.collegeId}
                  onValueChange={(v) => setFilters({ ...filters, collegeId: v })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="All Colleges" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Colleges</SelectItem>
                    {colleges.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Course</Label>
                <Select
                  value={filters.course}
                  onValueChange={(v) => setFilters({ ...filters, course: v })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="All Courses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Courses</SelectItem>
                    {uniqueCourses.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Domain</Label>
                <Select
                  value={filters.domain}
                  onValueChange={(v) => setFilters({ ...filters, domain: v })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="All Domains" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Domains</SelectItem>
                    {uniqueDomains.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Trainer</Label>
                <Select
                  value={filters.trainerId}
                  onValueChange={(v) => setFilters({ ...filters, trainerId: v })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="All Trainers" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Trainers</SelectItem>
                    {trainers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Project Code</Label>
                <Select
                  value={filters.projectCode}
                  onValueChange={(v) =>
                    setFilters({ ...filters, projectCode: v })
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="All Projects" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Project Codes</SelectItem>
                    {projectCodes
                      .filter((pc) => pc.collegeId)
                      .map((pc) => (
                        <SelectItem key={pc.id} value={pc.code}>
                          {pc.code}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

            </div>
          </CardContent>
        </Card>

        {/* Sessions Table Toolbar */}
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <Input
              placeholder="Search project code, college, trainer, topic..."
              title="Searches project code, college, trainer, topic, domain, course, department, batch, date and session ID"
              value={filters.topic}
              onChange={(e) => setFilters({ ...filters, topic: e.target.value })}
              className="h-8 pl-8 pr-7 text-xs"
            />
            {filters.topic && (
              <button
                type="button"
                onClick={() => setFilters({ ...filters, topic: "" })}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <XCircle className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleBatchCompile}
              disabled={isBatchCompiling}
              className="gap-1.5 text-xs h-7.5 px-3 border-blue-200 hover:bg-blue-50 hover:text-blue-700 text-blue-700 font-semibold transition-all shadow-xs"
            >
              <RotateCcw
                className={cn(
                  "h-3.5 w-3.5 text-blue-600",
                  isBatchCompiling && "animate-spin",
                )}
              />
              Compile All
            </Button>
          </div>
        </div>

        {/* Sessions Table */}
        <div className="border border-slate-200/80 rounded-lg overflow-hidden bg-card shadow-xs">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/90 hover:bg-slate-50/90">
                <TableHead className="w-[100px] text-xs font-semibold py-2 px-3">SN ID</TableHead>
                <TableHead className="text-xs font-semibold py-2 px-3">Project Code</TableHead>
                <TableHead className="text-xs font-semibold py-2 px-3">Topic / Domain</TableHead>
                <TableHead className="text-xs font-semibold py-2 px-3">College / Batch</TableHead>
                <TableHead className="text-xs font-semibold py-2 px-3">Trainer</TableHead>
                <TableHead className="text-xs font-semibold py-2 px-3">Schedule</TableHead>
                <TableHead className="text-xs font-semibold py-2 px-3">Status</TableHead>
                <TableHead className="text-right text-xs font-semibold py-2 px-3">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-20 text-center">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : filteredSessions.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="h-20 text-center text-muted-foreground text-xs"
                  >
                    No sessions found matching filters.
                  </TableCell>
                </TableRow>
              ) : (
                filteredSessions.map((session) => (
                  <TableRow key={session.id} className="hover:bg-slate-50/60 transition-colors">
                    <TableCell className="py-2.5 px-3">{renderSessionId(session.id)}</TableCell>
                    <TableCell className="text-xs font-medium py-2.5 px-3">
                      {session.projectCode || "-"}
                    </TableCell>
                    <TableCell className="py-2.5 px-3">
                      <div className="font-medium text-xs text-slate-800">{session.topic}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {session.domain}
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5 px-3">
                      <div className="text-xs text-slate-800">{session.collegeName}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {(
                          session.batches ||
                          (session.batch ? [session.batch] : [])
                        ).join(", ")}{" "}
                        (
                        {(
                          session.branches ||
                          (session.branch ? [session.branch] : [])
                        ).join(", ")}
                        )
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5 px-3">
                      {(() => {
                        const trainers =
                          session.assignedTrainers ||
                          (session.assignedTrainer
                            ? [session.assignedTrainer]
                            : []);
                        if (trainers.length > 1) {
                          return (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-primary/10 text-primary cursor-default"
                              title={trainers.map((t) => t.name).join(", ")}
                            >
                              {trainers.length} Trainers
                            </span>
                          );
                        }
                        return (
                          <div className="flex items-center gap-2">
                            <div className="h-5 w-5 rounded-full bg-secondary flex items-center justify-center text-[10px] font-bold">
                              {trainers[0]?.name?.[0] || "?"}
                            </div>
                            <span className="text-xs">{trainers[0]?.name || "Unassigned"}</span>
                          </div>
                        );
                      })()}
                    </TableCell>
                    <TableCell className="py-2.5 px-3">
                      <div className="text-xs text-slate-800">{session.sessionDate}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {session.sessionTime} ({session.sessionDuration}m)
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5 px-3">
                      <Badge
                        variant={
                          session.status === "active" ? "default" : "secondary"
                        }
                        className={cn(
                          "capitalize font-medium block w-fit text-[11px] px-2 py-0.5",
                          session.status === "active"
                            ? "bg-green-100 text-green-700 border-green-200 hover:bg-green-100 hover:text-green-700 hover:border-green-200"
                            : "bg-gray-100 text-gray-700 border-gray-200",
                        )}
                      >
                        {session.status === "active"
                          ? "Current Phase Open"
                          : "Phase Closed"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right py-2.5 px-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" className="h-7 w-7 p-0 hover:bg-slate-100">
                            <span className="sr-only">Open menu</span>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Actions</DropdownMenuLabel>
                          {session.archived === true ? (
                            <>
                              {session.compiledStats && (
                                <>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      setSelectedSessionForAnalytics(session)
                                    }
                                  >
                                    <BarChart3 className="mr-2 h-4 w-4" /> View
                                    Analytics
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => handleExportResponses(session)}
                                  >
                                    <Download className="mr-2 h-4 w-4" /> Export
                                    to Excel
                                  </DropdownMenuItem>
                                </>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => handleRestoreSession(session.id)}
                              >
                                <RotateCcw className="mr-2 h-4 w-4 text-emerald-600 animate-spin-hover" />{" "}
                                Restore Session
                              </DropdownMenuItem>
                            </>
                          ) : (
                            <>
                              {session.status === "active" && (
                                <DropdownMenuItem
                                  onClick={() => handleCompileStats(session)}
                                >
                                  <RotateCcw className="mr-2 h-4 w-4" /> Compile
                                  Stats
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                onClick={() => {
                                  setSessionToShare(session);
                                  setShareDialogOpen(true);
                                }}
                              >
                                <Share2 className="mr-2 h-4 w-4" /> Share Link
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => {
                                  setEditingSessionId(session.id);
                                  setSessionDialogOpen(true);
                                }}
                              >
                                <Pencil className="mr-2 h-4 w-4" /> Update
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleDuplicateSession(session)}
                              >
                                <Copy className="mr-2 h-4 w-4" /> Duplicate
                              </DropdownMenuItem>
                              {session.status === "active" && (
                                <DropdownMenuItem
                                  onClick={() => handleToggleStatus(session)}
                                >
                                  <Power className="mr-2 h-4 w-4" /> Close Phase
                                </DropdownMenuItem>
                              )}
                              {/* Live Analytics & Excel Export for Active Sessions */}
                              {session.status === "active" && (
                                <>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      setSelectedSessionForAnalytics(session)
                                    }
                                  >
                                    <BarChart3 className="mr-2 h-4 w-4" /> Live
                                    Analytics
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => handleExportResponses(session)}
                                  >
                                    <Download className="mr-2 h-4 w-4" /> Export
                                    to Excel
                                  </DropdownMenuItem>
                                </>
                              )}
                              {session.status === "inactive" &&
                                session.compiledStats && (
                                  <>
                                    <DropdownMenuItem
                                      onClick={() =>
                                        setSelectedSessionForAnalytics(session)
                                      }
                                    >
                                      <BarChart3 className="mr-2 h-4 w-4" /> View
                                      Analytics
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleExportResponses(session)
                                      }
                                    >
                                      <Download className="mr-2 h-4 w-4" /> Export
                                      to Excel
                                    </DropdownMenuItem>
                                  </>
                                )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => handleArchiveSession(session.id)}
                              >
                                <Trash2 className="mr-2 h-4 w-4" /> Archive
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col items-center gap-1.5 py-2">
          <span className="text-xs text-muted-foreground">
            Showing {filteredSessions.length} of{" "}
            {
              sessions.filter((s) =>
                sessionTab === "archived"
                  ? s.archived === true
                  : s.archived !== true,
              ).length
            }{" "}
            loaded sessions
          </span>
          {hasMoreSessions && (
            <Button
              variant="outline"
              size="sm"
              className="gap-2 h-8 text-xs"
              onClick={loadMoreSessions}
              disabled={loadingMoreSessions}
            >
              {loadingMoreSessions ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              {loadingMoreSessions ? "Loading..." : "Load More Sessions"}
            </Button>
          )}
        </div>
      </div>

      {/* Session Create / Edit / Duplicate Modal */}
      <Modal
        open={sessionDialogOpen}
        onOpenChange={setSessionDialogOpen}
        className="max-w-2xl p-0 overflow-hidden"
      >
        <ModalClose
          onClose={() => {
            setSessionDialogOpen(false);
            setEditingSessionId(null);
            setDuplicatingSession(null);
          }}
        />
        <div className="p-6 max-h-[90vh] overflow-y-auto">
          <ModalHeader className="mb-4">
            <ModalTitle>
              {editingSessionId ? "Edit" : duplicatingSession ? "Duplicate" : "Create"} Feedback Session
            </ModalTitle>
            <ModalDescription>
              Complete the batch selection and session details.
            </ModalDescription>
          </ModalHeader>
          <SessionWizard
            key={editingSessionId || (duplicatingSession ? `dup-${duplicatingSession.id}` : "new")}
            session={
              editingSessionId
                ? sessions.find((s) => s.id === editingSessionId)
                : duplicatingSession
                ? {
                    ...duplicatingSession,
                    id: undefined,
                    status: undefined,
                    sessionDate: "", // Clear date so they pick a new one
                    compiledStats: undefined,
                    questions: undefined, // Let the wizard pull clean questions from template
                    createdAt: undefined,
                    updatedAt: undefined,
                    phaseId: undefined,
                    reactivationCount: 0,
                  }
                : null
            }
            colleges={colleges}
            trainers={trainers}
            projectCodes={projectCodes}
            onSuccess={() => {
              setSessionDialogOpen(false);
              setEditingSessionId(null);
              setDuplicatingSession(null);
              onRefresh && onRefresh();
            }}
            onCancel={() => {
              setSessionDialogOpen(false);
              setEditingSessionId(null);
              setDuplicatingSession(null);
            }}
          />
        </div>
      </Modal>

      {/* Share Session Modal */}
      <ShareSessionModal
        open={shareDialogOpen}
        onOpenChange={setShareDialogOpen}
        session={sessionToShare}
      />

      {/* Export Confirmation Dialog */}
      <Modal open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
        <div className="p-6">
          <ModalHeader>
            <ModalTitle className="flex items-center gap-2">
              <Download className="h-5 w-5" />
              Export Feedback Report
            </ModalTitle>
            <ModalDescription className="space-y-2 mt-2">
              <p>You are about to export feedback data for:</p>
              <div className="bg-muted p-3 rounded-lg text-sm">
                <p className="font-medium text-foreground">
                  {sessionToExport?.topic}
                </p>
                <p>
                  {sessionToExport?.collegeName} •{" "}
                  {sessionToExport?.sessionDate}
                </p>
              </div>
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 p-3 rounded-lg mt-2">
                <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                <p className="text-sm">
                  {sessionToExport?.status === "active" ? (
                    <span>
                      This is an active session. The export will pull and
                      compile all live responses in real-time.
                    </span>
                  ) : (
                    <span>
                      This report contains{" "}
                      <strong>
                        {sessionToExport?.compiledStats?.totalResponses || 0}
                      </strong>{" "}
                      responses.
                    </span>
                  )}
                </p>
              </div>
            </ModalDescription>
          </ModalHeader>
          <div className="flex justify-end gap-3 mt-6">
            <Button
              variant="outline"
              onClick={() => setExportDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={confirmExport}
              className="gradient-hero text-primary-foreground"
            >
              <Download className="h-4 w-4 mr-2" />
              Export to Excel
            </Button>
          </div>
        </div>
      </Modal>

      {/* Batch Compilation Progress Modal */}
      <Modal
        open={batchModalOpen}
        onOpenChange={(open) => {
          if (!isBatchCompiling) {
            setBatchModalOpen(open);
          }
        }}
      >
        <div className="p-6 max-w-lg mx-auto">
          <ModalHeader>
            <ModalTitle className="flex items-center gap-2 text-slate-900">
              <RotateCcw
                className={cn(
                  "h-5 w-5 text-blue-600",
                  isBatchCompiling && "animate-spin",
                )}
              />
              Batch Compiling Active Sessions
            </ModalTitle>
            <ModalDescription className="text-sm text-slate-500 mt-1">
              {isBatchCompiling
                ? "Compiling live statistics sequentially. Please keep this modal open."
                : "Batch compilation completed successfully!"}
            </ModalDescription>
          </ModalHeader>

          {/* Progress Bar & Summary */}
          <div className="mt-4">
            {(() => {
              const completedCount = batchSessions.filter(
                (s) => s.status === "success" || s.status === "failed",
              ).length;
              const progressPercent =
                batchSessions.length > 0
                  ? Math.round((completedCount / batchSessions.length) * 100)
                  : 0;

              return (
                <>
                  <div className="flex justify-between items-center text-xs font-semibold text-slate-700 mb-1.5">
                    <span>
                      Progress: {completedCount} / {batchSessions.length}{" "}
                      sessions
                    </span>
                    <span>{progressPercent}%</span>
                  </div>
                  <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border border-slate-200 shadow-inner mb-4">
                    <div
                      className="bg-blue-600 h-full rounded-full transition-all duration-300 ease-out"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </>
              );
            })()}
          </div>

          {/* Sessions Queue List */}
          <div className="border border-slate-100 rounded-lg max-h-[280px] overflow-y-auto divide-y divide-slate-100 bg-slate-50/50 p-1 custom-scrollbar">
            {batchSessions.map((s, idx) => {
              const isCurrent = idx === currentBatchIndex;
              return (
                <div
                  key={s.id}
                  className={cn(
                    "flex items-center justify-between p-2.5 text-xs transition-colors rounded-md",
                    isCurrent && "bg-blue-50/70 border-l-2 border-blue-500",
                  )}
                >
                  <div className="flex-1 min-w-0 pr-2">
                    <p className="font-bold text-slate-800 truncate">
                      {s.topic}
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      {s.collegeName}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {s.status === "pending" && (
                      <span className="flex items-center gap-1 text-slate-400 font-medium">
                        <Clock className="h-3.5 w-3.5" />
                        Pending
                      </span>
                    )}
                    {s.status === "compiling" && (
                      <span className="flex items-center gap-1 text-blue-600 font-semibold">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Compiling
                      </span>
                    )}
                    {s.status === "success" && (
                      <span
                        className="flex items-center gap-1 text-emerald-600 font-semibold"
                        title={`${s.responsesCount} responses, ${s.avgRating.toFixed(2)} Rating`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {s.responsesCount} resp • {s.avgRating.toFixed(2)} ★
                      </span>
                    )}
                    {s.status === "failed" && (
                      <span
                        className="flex items-center gap-1 text-red-500 font-semibold"
                        title={s.error}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Failed
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Action Footer */}
          <div className="flex justify-end gap-3 mt-6">
            <Button
              variant="outline"
              disabled={isBatchCompiling}
              onClick={() => setBatchModalOpen(false)}
              className="px-4 font-semibold text-slate-700 border-slate-200 hover:bg-slate-50 transition-all"
            >
              {isBatchCompiling ? "Compiling..." : "Close"}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
};

export default SessionsTab;
