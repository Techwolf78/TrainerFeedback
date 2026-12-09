import React, { useState, useEffect } from "react";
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Loader2,
  Plus,
  Search,
  Check,
  ChevronsUpDown,
  CalendarDays,
} from "lucide-react";
import { getAcademicConfig } from "@/services/superadmin/academicService";
import { getAllTemplates as getTemplates } from "@/services/superadmin/templateService";
import {
  createSession,
  updateSession,
} from "@/services/superadmin/sessionService";
import { getResponseTrendData } from "@/services/superadmin/responseService";
import { toast } from "sonner";

// Default training hours per day of training
const HOURS_PER_TRAINING_DAY = 6;
// Durations at or below this (in minutes) are treated as placeholder values
const LOW_DURATION_THRESHOLD_MIN = 3 * 60;

const isDurationUnsetOrLow = (minutes) =>
  !Number(minutes) || Number(minutes) <= LOW_DURATION_THRESHOLD_MIN;

// Config
const DOMAIN_OPTIONS = [
  "Technical",
  "Soft Skills",
  "Tools",
  "Aptitude",
  "Other",
];

const SessionWizard = ({
  session = null,
  colleges = [],
  trainers = [], // Pass filtered valid trainers for this context
  projectCodes = [], // [NEW] Accept project codes
  defaultCollegeId = null,
  defaultDomain = null,
  defaultTrainerId = null,
  currentUserId,
  currentUserName,
  onSuccess,
  onCancel,
}) => {
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [academicConfig, setAcademicConfig] = useState({});
  const [academicOptions, setAcademicOptions] = useState(null); // To store current college's config
  const [templates, setTemplates] = useState([]);
  const [filteredTrainers, setFilteredTrainers] = useState([]);

  // [NEW] Project Code Selection
  const [selectedProjectCode, setSelectedProjectCode] = useState(
    session?.projectCode || "",
  );

  // [NEW] Trainer Search State
  const [trainerSearch, setTrainerSearch] = useState("");
  const [trainerPopoverOpen, setTrainerPopoverOpen] = useState(false);

  // [NEW] Project Code Dropdown State
  const [projectCodeSearch, setProjectCodeSearch] = useState("");
  const [projectCodeDropdownOpen, setProjectCodeDropdownOpen] = useState(false);
  const projectCodeDropdownRef = React.useRef(null);

  const [formData, setFormData] = useState({
    collegeId: session?.collegeId || defaultCollegeId || "",
    collegeName: session?.collegeName || "",
    academicYear: session?.academicYear || "2025-26",
    course: session?.course || "",
    branch: session?.branch || "",
    year: session?.year || "",
    batch: session?.batch || "",
    branches: session?.branches || (session?.branch ? [session.branch] : []),
    batches: session?.batches || (session?.batch ? [session.batch] : []),
    topic: session?.topic || "",
    domain: session?.domain || defaultDomain || "",
    assignedTrainers:
      session?.assignedTrainers ||
      (session?.assignedTrainer ? [session.assignedTrainer] : null) ||
      (defaultTrainerId && trainers.length > 0
        ? [{ id: trainers[0].id, name: trainers[0].name }]
        : []),
    trainerIds:
      session?.trainerIds ||
      (session?.assignedTrainer ? [session.assignedTrainer.id] : null) ||
      (defaultTrainerId && trainers.length > 0 ? [trainers[0].id] : []),
    sessionDate: session?.sessionDate || "",
    sessionTime: session?.sessionTime || "AM",
    // Unset or placeholder (1-3h) durations default to one 6h training day;
    // for existing sessions this is refined below from the response days.
    sessionDuration: isDurationUnsetOrLow(session?.sessionDuration)
      ? HOURS_PER_TRAINING_DAY * 60
      : Number(session.sessionDuration),
    questions: session?.questions || [],
    templateId: session?.templateId || "",
    ttl: session?.ttl || "720",
    projectCode: session?.projectCode || "",
  });

  // Number of distinct days on which responses were collected (existing sessions only)
  const [responseDays, setResponseDays] = useState(null);

  useEffect(() => {
    if (!session?.id) return;
    let cancelled = false;
    getResponseTrendData([session.id])
      .then((trendMap) => {
        if (cancelled) return;
        const days = Object.keys(trendMap || {}).length;
        setResponseDays(days);
        // Only replace a duration that was unset or a low placeholder
        if (days > 0 && isDurationUnsetOrLow(session.sessionDuration)) {
          setFormData((prev) => ({
            ...prev,
            sessionDuration: days * HOURS_PER_TRAINING_DAY * 60,
          }));
        }
      })
      .catch((err) => console.error("Failed to load response days", err));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id]);

  // Load Templates on Mount
  useEffect(() => {
    const loadTemplates = async () => {
      try {
        const t = await getTemplates();
        setTemplates(t || []);
      } catch (error) {
        console.error("Failed to load templates", error);
      }
    };
    loadTemplates();
  }, []);

  // Load Config when College Changes
  useEffect(() => {
    const loadConfig = async () => {
      if (formData.collegeId) {
        try {
          const config = await getAcademicConfig(formData.collegeId);
          setAcademicOptions(config || {});

          // If college list is provided, find name
          if (colleges && colleges.length > 0) {
            const c = colleges.find((c) => c.id === formData.collegeId);
            if (c) setFormData((prev) => ({ ...prev, collegeName: c.name }));
          }
        } catch (err) {
          console.error(err);
        }
      }
    };
    loadConfig();
  }, [formData.collegeId, colleges]);

  // Sync defaultCollegeId (for Trainer Mode context loading)
  useEffect(() => {
    if (defaultCollegeId && formData.collegeId !== defaultCollegeId) {
      setFormData((prev) => ({ ...prev, collegeId: defaultCollegeId }));
    }
  }, [defaultCollegeId, formData.collegeId]);

  // Sync collegeName when colleges prop updates (important for async load in Trainer mode)
  useEffect(() => {
    if (colleges && colleges.length > 0 && formData.collegeId) {
      const matchingCollege = colleges.find((c) => c.id === formData.collegeId);
      if (matchingCollege && formData.collegeName !== matchingCollege.name) {
        setFormData((prev) => ({ ...prev, collegeName: matchingCollege.name }));
      }
    }
  }, [colleges, formData.collegeId, formData.collegeName]);

  // Outside click for Project Code dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        projectCodeDropdownRef.current &&
        !projectCodeDropdownRef.current.contains(e.target)
      ) {
        setProjectCodeDropdownOpen(false);
      }
    };
    if (projectCodeDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [projectCodeDropdownOpen]);

  // Filter Trainers based on Domain (Step 2) and Search
  // Enforce domain filter if a domain is selected. Search within the filtered domain.
  useEffect(() => {
    if (step === 2) {
      // ALWAYS exclude soft-deleted trainers for NEW sessions
      let filtered = trainers.filter((t) => !t.isDeleted);

      if (formData.domain) {
        filtered = filtered.filter(
          (t) =>
            t.domain?.toLowerCase().includes(formData.domain.toLowerCase()) ||
            t.specialisation
              ?.toLowerCase()
              .includes(formData.domain.toLowerCase()),
        );
      }

      if (trainerSearch.trim()) {
        const searchLower = trainerSearch.toLowerCase();
        filtered = filtered.filter(
          (t) =>
            t.name.toLowerCase().includes(searchLower) ||
            t.specialisation?.toLowerCase().includes(searchLower),
        );
      }
      setFilteredTrainers(filtered);
    }
  }, [formData.domain, step, trainers, trainerSearch]);

  // Handlers
  const handleCollegeSelect = (collegeId) => {
    // If project code was selected but user changes college manually, clear project code
    if (selectedProjectCode && collegeId !== formData.collegeId) {
      setSelectedProjectCode("");
      setFormData((prev) => ({ ...prev, projectCode: "" }));
    }

    setFormData((prev) => ({
      ...prev,
      collegeId,
      course: "",
      branch: "",
      year: "",
      batch: "", // Reset dependents
    }));
  };

  const handleProjectCodeSelect = (codeString) => {
    const code = projectCodes.find((c) => c.code === codeString);
    if (!code) return;

    setSelectedProjectCode(codeString);

    // Auto-fill fields from project code
    // If collegeId is present in code (matched), use it. Else keep current or clear.

    setFormData((prev) => ({
      ...prev,
      projectCode: codeString,
      collegeId: code.collegeId || prev.collegeId,
      collegeName: code.collegeName || prev.collegeName,
      course: code.course || prev.course,
      year: code.year || prev.year,
      academicYear: code.academicYear || prev.academicYear,
      // Reset dependent fields that are NOT in project code
      branch: "",
      batch: "",
      branches: [],
      batches: [],
    }));
  };

  const isStepValid = () => {
    switch (step) {
      case 1:
        return (
          formData.projectCode &&
          formData.collegeId &&
          formData.academicYear &&
          formData.course &&
          formData.branches?.length > 0 &&
          formData.year &&
          formData.batches?.length > 0
        );
      case 2:
        return (
          formData.topic &&
          formData.assignedTrainers?.length > 0 &&
          formData.sessionDate &&
          formData.sessionTime &&
          formData.templateId
        );
      default:
        return false;
    }
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
      let sessionQuestions = [];

      // If we are updating an existing session and the template hasn't changed,
      // we preserve the existing questions to prevent duplication.
      if (session?.id && formData.templateId === session.templateId) {
        sessionQuestions = [...(formData.questions || [])];
      } else {
        // Otherwise (new session, or changed template), load questions from the template
        if (formData.templateId) {
          const selectedTemplate = templates.find(
            (t) => t.id === formData.templateId,
          );
          if (selectedTemplate && selectedTemplate.sections) {
            sessionQuestions = selectedTemplate.sections.flatMap((section) =>
              (section.questions || []).map((q) => ({
                ...q,
                id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 9)}_${q.id || "new"}`,
              })),
            );
          }
        }
      }

      const payload = {
        ...formData,
        // Multi-trainer: write all three fields for compat
        assignedTrainers: formData.assignedTrainers,
        trainerIds: formData.assignedTrainers.map((t) => t.id),
        assignedTrainer: formData.assignedTrainers[0] || null, // legacy compat
        // Multi-branch/batch: write arrays + legacy single fields for backward compat
        branches: formData.branches || [],
        batches: formData.batches || [],
        branch: formData.branches?.[0] || formData.branch || "", // legacy compat
        batch: formData.batches?.[0] || formData.batch || "", // legacy compat
        questions: sessionQuestions,
        updatedAt: new Date().toISOString(),
      };

      if (session?.id) {
        await updateSession(session.id, payload);
        toast.success("Session updated successfully");
      } else {
        await createSession(payload);
        toast.success("Session created successfully");
      }
      // Reset submitting state BEFORE calling onSuccess to ensure clean state
      // This prevents race conditions when the parent closes the dialog
      setIsSubmitting(false);
      onSuccess?.();
    } catch (error) {
      console.error("Session save failed:", error);
      toast.error("Failed to save session");
      setIsSubmitting(false);
    }
  };

  // Helper: normalize any academic year string to a canonical set of variants
  // so "26-27", "2026-2027", and "2026/2027" are all treated as equal
  const normalizeAcadYear = (raw) => {
    if (!raw) return new Set();
    const s = raw.toLowerCase().trim();
    const variants = new Set([s]);
    // long (20XX-20XX) -> short (XX-XX)
    const short = s.replace(/^20(\d\d)-20(\d\d)$/, "$1-$2");
    // short (XX-XX) -> long (20XX-20XX)
    const long = s.replace(/^(\d\d)-(\d\d)$/, "20$1-20$2");
    // dash -> slash
    const slash = s.replace(/-/g, "/");
    variants.add(short);
    variants.add(long);
    variants.add(slash);
    // also slash variants of long/short
    variants.add(short.replace(/-/g, "/"));
    variants.add(long.replace(/-/g, "/"));
    return variants;
  };

  // Helper: count total departments across ALL years in a course entry
  // Used as a tiebreaker — the key with more config wins
  const countDepts = (courseData) => {
    if (!courseData?.years) return 0;
    return Object.values(courseData.years).reduce(
      (sum, y) => sum + Object.keys(y?.departments || {}).length,
      0
    );
  };

  // Render Step 1
  const renderStep1 = () => {
    // New Structure: Course -> Year -> Department -> Batch
    const courses = academicOptions?.courses
      ? Object.keys(academicOptions.courses)
      : [];

    // Score-based course key resolution — deterministic regardless of format variants
    const courseKey = (() => {
      if (!academicOptions?.courses) return null;
      const courseLower = (formData.course || "").toLowerCase().trim();
      if (!courseLower) return null;

      const acadYearVariants = normalizeAcadYear(formData.academicYear);

      // Score each candidate key:
      //   3 = exact base name + matching academic year suffix (e.g. "ENGG (2026-2027)")
      //   2 = any suffix with base matching (e.g. "ENGG (other year)") — prefer if more depts
      //   1 = exact base name, no suffix (e.g. "ENGG")
      //   0 = cleaned base name match (e.g. "Engineering" stripped to "engg")
      //  -1 = no match
      const scored = Object.keys(academicOptions.courses).map((k) => {
        const kLower = k.toLowerCase().trim();
        const cleanK = kLower.replace(/\s*\([^)]*\)/g, "").trim();
        const suffixMatch = kLower.match(/\(([^)]+)\)$/);
        const suffix = suffixMatch ? suffixMatch[1].trim() : null;

        if (cleanK !== courseLower) return { k, score: -1, depts: 0 };

        let score;
        if (suffix && acadYearVariants.has(suffix)) {
          score = 3; // exact base + matching year suffix
        } else if (suffix) {
          score = 2; // exact base + some other year suffix
        } else {
          score = 1; // exact base, no suffix
        }

        return { k, score, depts: countDepts(academicOptions.courses[k]) };
      });

      // Filter valid candidates, then sort: highest score first, then most depts
      const valid = scored
        .filter((c) => c.score >= 0)
        .sort((a, b) => b.score - a.score || b.depts - a.depts);

      return valid[0]?.k || null;
    })();

    const currentCourseData = courseKey
      ? academicOptions?.courses[courseKey]
      : null;

    // Years are now under Course
    const years = currentCourseData?.years
      ? Object.keys(currentCourseData.years)
      : [];

    const currentYearKey =
      formData.year && currentCourseData?.years
        ? Object.keys(currentCourseData.years).find((yKey) => {
            const yLower = yKey.toLowerCase().trim();
            const formYearLower = String(formData.year).toLowerCase().trim();

            if (yLower === formYearLower) return true;
            if (yLower === `year ${formYearLower}`) return true;
            if (`year ${yLower}` === formYearLower) return true;

            const yNum = yLower.replace(/[^0-9]/g, "");
            const formNum = formYearLower.replace(/[^0-9]/g, "");
            if (yNum && formNum && yNum === formNum) return true;
            return false;
          })
        : null;

    const currentYearData = currentYearKey
      ? currentCourseData.years[currentYearKey]
      : null;

    // Departments are now under Year
    const rawDepartments = currentYearData?.departments
      ? Object.keys(currentYearData.departments)
      : [];

    // Ensure currently selected branches from formData are always present in the departments list
    const departments = Array.from(
      new Set([...rawDepartments, ...(formData.branches || [])])
    );

    // Batches aggregated from ALL selected branches
    const selectedBranches = formData.branches || [];
    const rawBatches = [];
    if (currentYearData?.departments) {
      selectedBranches.forEach((br) => {
        const deptKey =
          Object.keys(currentYearData.departments).find(
            (k) => k.toLowerCase().trim() === br.toLowerCase().trim()
          ) || br;
        const deptData = currentYearData.departments[deptKey];
        if (deptData?.batches) {
          deptData.batches.forEach((b) => {
            if (!rawBatches.includes(b)) rawBatches.push(b);
          });
        }
      });
    }
    // Ensure currently selected batches from formData are always present in allAvailableBatches
    const allAvailableBatches = Array.from(
      new Set([...rawBatches, ...(formData.batches || [])])
    ).sort();

    // Toggle helpers for multi-select
    const toggleBranch = (dept) => {
      const current = formData.branches || [];
      let updated;
      if (current.includes(dept)) {
        updated = current.filter((d) => d !== dept);
      } else {
        updated = [...current, dept];
      }
      // Prune batches that no longer belong to any selected branch
      const validBatches = new Set();
      if (currentYearData?.departments) {
        updated.forEach((br) => {
          const deptKey =
            Object.keys(currentYearData.departments).find(
              (k) => k.toLowerCase().trim() === br.toLowerCase().trim()
            ) || br;
          const deptData = currentYearData.departments[deptKey];
          if (deptData?.batches)
            deptData.batches.forEach((b) => validBatches.add(b));
        });
      }
      const prunedBatches = (formData.batches || []).filter((b) =>
        validBatches.has(b),
      );
      setFormData({
        ...formData,
        branches: updated,
        branch: updated[0] || "", // legacy compat
        batches: prunedBatches,
        batch: prunedBatches[0] || "", // legacy compat
      });
    };

    const toggleBatch = (batch) => {
      const current = formData.batches || [];
      let updated;
      if (current.includes(batch)) {
        updated = current.filter((b) => b !== batch);
      } else {
        updated = [...current, batch];
      }
      setFormData({
        ...formData,
        batches: updated,
        batch: updated[0] || "", // legacy compat
      });
    };

    const selectAllBranches = () => {
      if ((formData.branches || []).length === departments.length) {
        setFormData({
          ...formData,
          branches: [],
          branch: "",
          batches: [],
          batch: "",
        });
      } else {
        // Gather all batches from all departments
        const allBatches = new Set();
        if (currentYearData?.departments) {
          departments.forEach((br) => {
            const deptKey =
              Object.keys(currentYearData.departments).find(
                (k) => k.toLowerCase().trim() === br.toLowerCase().trim()
              ) || br;
            const deptData = currentYearData.departments[deptKey];
            if (deptData?.batches)
              deptData.batches.forEach((b) => allBatches.add(b));
          });
        }
        setFormData({
          ...formData,
          branches: [...departments],
          branch: departments[0] || "",
          batches: (formData.batches || []).filter((b) => allBatches.has(b)),
          batch: formData.batches?.[0] || "",
        });
      }
    };

    const selectAllBatches = () => {
      if ((formData.batches || []).length === allAvailableBatches.length) {
        setFormData({ ...formData, batches: [], batch: "" });
      } else {
        setFormData({
          ...formData,
          batches: [...allAvailableBatches],
          batch: allAvailableBatches[0] || "",
        });
      }
    };

    return (
      <div className="space-y-4 py-2">
        {/* Project Code Selection (Required) */}
        <div className="space-y-2">
          <Label>Project Code *</Label>
          <div className="relative" ref={projectCodeDropdownRef}>
            <button
              type="button"
              onClick={() => {
                setProjectCodeDropdownOpen((prev) => !prev);
                setProjectCodeSearch("");
              }}
              disabled={!projectCodes.length}
              className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span
                className={
                  selectedProjectCode
                    ? "text-foreground font-mono"
                    : "text-muted-foreground"
                }
              >
                {selectedProjectCode || "Select Project Code"}
              </span>
              <ChevronDown className="h-4 w-4 opacity-50" />
            </button>

            {projectCodeDropdownOpen && (
              <div className="absolute z-50 mt-1 w-full rounded-md border bg-white shadow-lg animate-in fade-in-0 zoom-in-95 slide-in-from-top-2">
                <div className="p-2 border-b border-slate-100">
                  <div className="flex items-center px-2 py-1.5 bg-slate-100 rounded-md">
                    <Search className="h-3.5 w-3.5 text-slate-400 mr-2 flex-shrink-0" />
                    <input
                      type="text"
                      placeholder="Search project codes..."
                      className="bg-transparent border-none outline-none text-xs w-full text-slate-700 font-mono"
                      value={projectCodeSearch}
                      onChange={(e) => setProjectCodeSearch(e.target.value)}
                      autoFocus
                    />
                  </div>
                </div>
                <div className="max-h-[250px] overflow-y-auto py-1">
                  {projectCodes
                    .filter((pc) => pc.collegeId && pc.archived !== true)
                    .filter(
                      (pc) =>
                        !projectCodeSearch ||
                        pc.code
                          .toLowerCase()
                          .includes(projectCodeSearch.toLowerCase()),
                    ).length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      No project codes found
                    </div>
                  ) : (
                    projectCodes
                      .filter((pc) => pc.collegeId && pc.archived !== true)
                      .filter(
                        (pc) =>
                          !projectCodeSearch ||
                          pc.code
                            .toLowerCase()
                            .includes(projectCodeSearch.toLowerCase()),
                      )
                      .map((pc) => (
                        <button
                          key={pc.id}
                          type="button"
                          onClick={() => {
                            handleProjectCodeSelect(pc.code);
                            setProjectCodeDropdownOpen(false);
                            setProjectCodeSearch("");
                          }}
                          className={`w-full text-left px-3 py-2 text-sm hover:bg-slate-100 transition-colors font-mono ${
                            selectedProjectCode === pc.code
                              ? "bg-primary/5 text-primary font-bold"
                              : "text-foreground"
                          }`}
                        >
                          {pc.code}
                        </button>
                      ))
                  )}
                </div>
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Project code is required. It will auto-fill College, Course, Year
            and Academic Year.
          </p>
        </div>

        <div className="space-y-2 border-t pt-4">
          <Label>College *</Label>
          <Input
            value={
              formData.collegeName ||
              colleges.find((c) => c.id === formData.collegeId)?.name ||
              (selectedProjectCode
                ? "Loading College..."
                : "Select a project code first")
            }
            disabled
            className="bg-muted text-muted-foreground opacity-100"
          />
        </div>

        <div className="space-y-4 border-t pt-4">
          <div className="space-y-2">
            <Label>Academic Year</Label>
            <Input
              value={formData.academicYear}
              onChange={(e) =>
                setFormData({ ...formData, academicYear: e.target.value })
              }
              placeholder="2025-26"
              disabled={true}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Course *</Label>
              <Select
                value={formData.course}
                onValueChange={(v) =>
                  setFormData({
                    ...formData,
                    course: v,
                    year: "",
                    branch: "",
                    batch: "",
                    branches: [],
                    batches: [],
                  })
                }
                disabled={true}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select Course" />
                </SelectTrigger>
                <SelectContent>
                  {courses.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Year *</Label>
              <Select
                value={formData.year}
                onValueChange={(v) =>
                  setFormData({
                    ...formData,
                    year: v,
                    branch: "",
                    batch: "",
                    branches: [],
                    batches: [],
                  })
                }
                disabled={true}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select Year" />
                </SelectTrigger>
                <SelectContent>
                  {years.map((y) => (
                    <SelectItem key={y} value={y}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Multi-Select Branches/Departments */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>
                Branch/Dept *{" "}
                <span className="text-xs text-muted-foreground font-normal">
                  ({selectedBranches.length} selected)
                </span>
              </Label>
              {departments.length > 0 && (
                <button
                  type="button"
                  onClick={selectAllBranches}
                  className="text-xs text-primary hover:underline"
                >
                  {selectedBranches.length === departments.length
                    ? "Deselect All"
                    : "Select All"}
                </button>
              )}
            </div>
            {!formData.year ? (
              <p className="text-xs text-muted-foreground py-2">
                Select a year first
              </p>
            ) : departments.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                No departments configured
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-1.5 max-h-[140px] overflow-y-auto border rounded-md p-2">
                {departments.map((dept) => {
                  const isSelected = selectedBranches.includes(dept);
                  return (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => toggleBranch(dept)}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs transition-all text-left ${
                        isSelected
                          ? "bg-primary/10 text-primary border border-primary/30 font-medium"
                          : "bg-muted/50 text-muted-foreground border border-transparent hover:border-primary/20 hover:bg-muted"
                      }`}
                    >
                      <div
                        className={`h-3.5 w-3.5 rounded-sm border flex items-center justify-center flex-shrink-0 ${
                          isSelected
                            ? "border-primary bg-primary text-white"
                            : "border-muted-foreground/40"
                        }`}
                      >
                        {isSelected && <Check className="h-2.5 w-2.5" />}
                      </div>
                      <span className="truncate">{dept}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Multi-Select Batches */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>
                Batch *{" "}
                <span className="text-xs text-muted-foreground font-normal">
                  ({(formData.batches || []).length} selected)
                </span>
              </Label>
              {allAvailableBatches.length > 0 && (
                <button
                  type="button"
                  onClick={selectAllBatches}
                  className="text-xs text-primary hover:underline"
                >
                  {(formData.batches || []).length ===
                  allAvailableBatches.length
                    ? "Deselect All"
                    : "Select All"}
                </button>
              )}
            </div>
            {selectedBranches.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                Select branch(es) first
              </p>
            ) : allAvailableBatches.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                No batches configured for selected branches
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 max-h-[140px] overflow-y-auto border rounded-md p-2">
                {allAvailableBatches.map((batch) => {
                  const isSelected = (formData.batches || []).includes(batch);
                  return (
                    <button
                      key={batch}
                      type="button"
                      onClick={() => toggleBatch(batch)}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs transition-all text-left ${
                        isSelected
                          ? "bg-primary/10 text-primary border border-primary/30 font-medium"
                          : "bg-muted/50 text-muted-foreground border border-transparent hover:border-primary/20 hover:bg-muted"
                      }`}
                    >
                      <div
                        className={`h-3.5 w-3.5 rounded-sm border flex items-center justify-center flex-shrink-0 ${
                          isSelected
                            ? "border-primary bg-primary text-white"
                            : "border-muted-foreground/40"
                        }`}
                      >
                        {isSelected && <Check className="h-2.5 w-2.5" />}
                      </div>
                      <span className="truncate">{batch}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Render Step 2
  const renderStep2 = () => {
    return (
      <div className="space-y-6 py-2">
        <div className="space-y-3">
          <Label className="text-base font-semibold">Trainer Selection</Label>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Domain (Filter)</Label>
              <Select
                value={formData.domain}
                onValueChange={(v) =>
                  setFormData((prev) => ({
                    ...prev,
                    domain: v,
                    assignedTrainers: [],
                    trainerIds: [],
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select Domain" />
                </SelectTrigger>
                <SelectContent>
                  {DOMAIN_OPTIONS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Topic *</Label>
              <Input
                value={formData.topic}
                onChange={(e) =>
                  setFormData({ ...formData, topic: e.target.value })
                }
                placeholder="Topic Name"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Select Trainer(s) *</Label>
            {/* Selected trainer chips */}
            {formData.assignedTrainers?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {formData.assignedTrainers.map((t) => (
                  <span
                    key={t.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20"
                  >
                    {t.name}
                    <button
                      type="button"
                      onClick={() => {
                        setFormData({
                          ...formData,
                          assignedTrainers: formData.assignedTrainers.filter(
                            (tr) => tr.id !== t.id,
                          ),
                          trainerIds: formData.trainerIds.filter(
                            (id) => id !== t.id,
                          ),
                        });
                      }}
                      className="ml-0.5 hover:text-destructive transition-colors"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <Popover
              open={trainerPopoverOpen}
              onOpenChange={setTrainerPopoverOpen}
            >
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={trainerPopoverOpen}
                  className="w-full justify-between"
                >
                  {formData.assignedTrainers?.length > 0
                    ? `${formData.assignedTrainers.length} trainer(s) selected`
                    : "Select trainers..."}
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[400px] p-0" align="start">
                <div className="p-2 border-b">
                  <div className="flex items-center px-2 py-1 border rounded-md bg-transparent">
                    <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
                    <input
                      className="flex h-6 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
                      placeholder="Search trainer..."
                      value={trainerSearch}
                      onChange={(e) => setTrainerSearch(e.target.value)}
                    />
                  </div>
                </div>
                <div className="max-h-[300px] overflow-y-auto p-1">
                  {filteredTrainers.length === 0 ? (
                    <p className="p-4 text-sm text-center text-muted-foreground">
                      No trainer found.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {filteredTrainers.map((t) => {
                        const isSelected = formData.assignedTrainers?.some(
                          (tr) => tr.id === t.id,
                        );
                        return (
                          <div
                            key={t.id}
                            className={`flex items-center justify-between p-2 rounded-sm cursor-pointer hover:bg-accent hover:text-accent-foreground ${isSelected ? "bg-accent" : ""}`}
                            onClick={() => {
                              if (isSelected) {
                                setFormData({
                                  ...formData,
                                  assignedTrainers:
                                    formData.assignedTrainers.filter(
                                      (tr) => tr.id !== t.id,
                                    ),
                                  trainerIds: formData.trainerIds.filter(
                                    (id) => id !== t.id,
                                  ),
                                });
                              } else {
                                setFormData({
                                  ...formData,
                                  assignedTrainers: [
                                    ...(formData.assignedTrainers || []),
                                    { id: t.id, name: t.name },
                                  ],
                                  trainerIds: [
                                    ...(formData.trainerIds || []),
                                    t.id,
                                  ],
                                });
                              }
                            }}
                          >
                            <div className="flex flex-col">
                              <span className="font-medium">{t.name}</span>
                              <span className="text-xs text-muted-foreground">
                                {t.specialisation}
                              </span>
                            </div>
                            {isSelected && <Check className="h-4 w-4" />}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>
        <div className="border-t my-2" />
        <div className="space-y-3">
          <Label className="text-base font-semibold">Session Logistics</Label>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Date *</Label>
              <Input
                type="date"
                value={formData.sessionDate}
                onChange={(e) =>
                  setFormData({ ...formData, sessionDate: e.target.value })
                }
                onClick={(e) => e.target.showPicker && e.target.showPicker()}
                className="cursor-pointer block"
              />
            </div>
            <div className="space-y-2">
              <Label>Session Time *</Label>
              <Select
                value={formData.sessionTime}
                onValueChange={(v) =>
                  setFormData({ ...formData, sessionTime: v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select Time" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="AM">AM</SelectItem>
                  <SelectItem value="PM">PM</SelectItem>
                  <SelectItem value="AM & PM">AM & PM</SelectItem>
                  {/* Preserve legacy value if present in old data */}
                  {formData.sessionTime &&
                    !["AM", "PM", "AM & PM"].includes(formData.sessionTime) && (
                      <SelectItem value={formData.sessionTime}>
                        {formData.sessionTime}
                      </SelectItem>
                    )}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Duration (Hours)</Label>
              <Input
                type="number"
                min="1"
                value={formData.sessionDuration / 60 || ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormData({
                    ...formData,
                    sessionDuration: val ? Number(val) * 60 : 0,
                  });
                }}
                placeholder="e.g., 6 or 24"
              />
              {responseDays > 0 && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <CalendarDays className="h-3 w-3" />
                    Responses collected over {responseDays}{" "}
                    {responseDays === 1 ? "day" : "days"} ({responseDays} ×{" "}
                    {HOURS_PER_TRAINING_DAY}h = {responseDays * HOURS_PER_TRAINING_DAY}h)
                  </span>
                  {formData.sessionDuration !==
                    responseDays * HOURS_PER_TRAINING_DAY * 60 && (
                    <button
                      type="button"
                      className="font-semibold text-primary hover:underline shrink-0"
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          sessionDuration:
                            responseDays * HOURS_PER_TRAINING_DAY * 60,
                        }))
                      }
                    >
                      Use
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label>Auto-Close (Hours)</Label>
              <Input
                type="number"
                value={formData.ttl}
                onChange={(e) =>
                  setFormData({ ...formData, ttl: e.target.value })
                }
                placeholder="720"
                disabled
              />
            </div>
          </div>
        </div>

        <div className="border-t my-2" />

        <div className="space-y-3">
          <Label className="text-base font-semibold">Feedback Template *</Label>
          <div className="space-y-2">
            <Label>Select Template *</Label>
            <Select
              value={formData.templateId}
              onValueChange={(v) => setFormData({ ...formData, templateId: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select a feedback template" />
              </SelectTrigger>
              <SelectContent>
                {templates.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Selecting a template will automatically populate the feedback
              questions for this session.
            </p>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {step === 1 ? renderStep1() : renderStep2()}

      <div className="flex justify-end gap-2 mt-6 pt-4 border-t">
        {step > 1 && (
          <Button variant="outline" onClick={() => setStep(step - 1)}>
            <ChevronLeft className="h-4 w-4 mr-2" /> Back
          </Button>
        )}

        {step < 2 ? (
          <Button
            onClick={() => setStep(step + 1)}
            disabled={!isStepValid()}
            className="gradient-hero text-primary-foreground"
          >
            Next <ChevronRight className="h-4 w-4 ml-2" />
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onCancel} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={!isStepValid() || isSubmitting}
              className="gradient-hero text-primary-foreground"
            >
              {isSubmitting && (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              )}
              {session ? "Save Changes" : "Create Session"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

export default SessionWizard;
