import React, { useState } from "react";
import { getAuditLogs } from "@/services/auditService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search, ShieldAlert, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

const ACTION_OPTIONS = [
  "ALL",
  "TRAINER_CREATE",
  "TRAINER_UPDATE",
  "TRAINER_RESTORE",
  "TRAINER_DELETE",
  "SESSION_CREATE",
  "SESSION_UPDATE",
  "SESSION_RESTORE",
  "SESSION_DELETE",
  "COLLEGE_CREATE",
  "COLLEGE_UPDATE",
  "USER_CREATE",
  "USER_UPDATE",
  "USER_DELETE",
];

const formatTimestamp = (ts) => {
  if (!ts) return "-";
  const date = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
  return date.toLocaleString();
};

const AuditLogsTab = () => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [lastDoc, setLastDoc] = useState(null);
  const [hasMore, setHasMore] = useState(false);

  const [action, setAction] = useState("ALL");
  const [targetId, setTargetId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const fetchLogs = async (append = false) => {
    setLoading(true);
    try {
      const res = await getAuditLogs({
        action,
        targetId,
        startDate: startDate || null,
        endDate: endDate || null,
        pageSize: 50,
        lastDoc: append ? lastDoc : null,
      });
      setLogs((prev) => (append ? [...prev, ...res.logs] : res.logs));
      setLastDoc(res.lastDoc);
      setHasMore(res.hasMore);
      setHasLoaded(true);
    } catch (err) {
      console.error("Failed to load audit logs:", err);
      toast.error("Failed to load audit logs. Check console for details.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-indigo-600" />
            Platform Audit Logs
          </h2>
          <p className="text-xs text-slate-500">
            On-demand only — logs are never loaded automatically to avoid read overhead.
          </p>
        </div>
        <Button onClick={() => fetchLogs(false)} disabled={loading} size="sm">
          {loading ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4 mr-2" />
          )}
          {hasLoaded ? "Refresh Logs" : "Load Logs"}
        </Button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 bg-white border border-slate-200 rounded-lg">
        <div className="space-y-1">
          <Label className="text-xs text-slate-600">Action</Label>
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACTION_OPTIONS.map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-slate-600">Target ID</Label>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <Input
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              placeholder="e.g. 0rBVWwddd6..."
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-slate-600">Start Date</Label>
          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-8 text-xs"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-slate-600">End Date</Label>
          <Input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {!hasLoaded ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Click <strong>Load Logs</strong> above to query audit history on demand.
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No audit logs match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Target</th>
                  <th className="px-3 py-2">Changes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-800">{log.actor?.name || "-"}</div>
                      <div className="text-[11px] text-slate-500">{log.actor?.email || log.actor?.uid}</div>
                    </td>
                    <td className="px-3 py-2">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono text-[11px]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-800">{log.target?.label || "-"}</div>
                      <div className="font-mono text-[11px] text-slate-500">{log.target?.id}</div>
                    </td>
                    <td className="px-3 py-2 max-w-md">
                      {log.changes?.after ? (
                        <div className="space-y-1">
                          {Object.keys(log.changes.after).map((field) => {
                            const oldVal = log.changes.before?.[field];
                            const newVal = log.changes.after[field];
                            const formatVal = (v) =>
                              v === null || v === undefined
                                ? "—"
                                : typeof v === "object"
                                ? JSON.stringify(v)
                                : String(v);
                            return (
                              <div key={field} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="font-medium text-slate-700">{field}:</span>
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 line-through">
                                  {formatVal(oldVal)}
                                </span>
                                <span className="text-slate-400">→</span>
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                                  {formatVal(newVal)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {hasMore && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchLogs(true)}
            disabled={loading}
          >
            {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            Load More
          </Button>
        </div>
      )}
    </div>
  );
};

export default AuditLogsTab;

