import React, { useState, useEffect, useMemo } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  Building2,
  Users,
  Star,
  TrendingUp,
  ClipboardList,
  Calendar,
  Filter,
  RotateCcw,
  MessageSquare,
  RefreshCw,
  BookOpen,
  Clock,
  Sparkles,
  Search,
  AlertCircle,
  ThumbsUp,
  Lightbulb,
  Rocket,
  HeartHandshake,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Calendar as CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { getAllSessions } from "@/services/superadmin/sessionService";
import { getAllTrainers } from "@/services/superadmin/trainerService";
import { getAcademicConfig } from "@/services/superadmin/academicService";
import { getResponseTrendData, getResponses, compileSessionStatsFromResponses, getSessionStats, processQualitativeComments, isValidTopicOrInterest } from "@/services/superadmin/responseService";
import { getSessionTrainingHours, sumTrainingHours } from "@/lib/trainingHours";
import useSessionResponseDays from "@/hooks/useSessionResponseDays";

// Helper function to get a color from red (0) to yellow (2.5) to green (5)
const getDynamicColor = (rating) => {
  const safeRating = Number(rating) || 0;
  // Hue 0 = red, 60 = yellow, 120 = green
  const hue = Math.max(0, Math.min(120, (safeRating / 5) * 120));
  // Professional, muted tones (lower saturation)
  return `hsl(${hue}, 65%, 45%)`;
};

// Professional palette for categorical data (e.g., domains)
const DOMAIN_COLORS = [
  "hsl(215, 85%, 55%)", // Blue
  "hsl(275, 75%, 60%)", // Purple
  "hsl(330, 80%, 65%)", // Pink
  "hsl(175, 75%, 45%)", // Teal
  "hsl(30, 90%, 60%)",  // Orange
  "hsl(245, 75%, 65%)", // Indigo
  "hsl(350, 80%, 65%)", // Coral
  "hsl(190, 85%, 50%)", // Cyan
];

// Normalise Firestore Timestamp / ISO string / Date into a Date (or null)
const toDateObj = (value) => {
  let d = null;
  if (value?.toDate) d = value.toDate();
  else if (typeof value === "string" || typeof value === "number") d = new Date(value);
  else if (value instanceof Date) d = value;
  return d && !isNaN(d.getTime()) ? d : null;
};

const formatHour = (h) => {
  const suffix = h < 12 ? "AM" : "PM";
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr} ${suffix}`;
};

const blankSegmentStats = {
  totalResponses: 0,
  avgRating: 0,
  ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  categoryAverages: {},
  topComments: [],
  leastRatedComments: [],
  avgComments: [],
  topicsLearned: [],
  futureTopics: [],
};

const CollegeAnalytics = ({ collegeId, collegeName, collegeLogo, onBack }) => {
  const [loading, setLoading] = useState(true);

  // Data State
  const [sessions, setSessions] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [academicOptions, setAcademicOptions] = useState(null);
  const [filteredResponses, setFilteredResponses] = useState([]);

  // Filter State
  const [filters, setFilters] = useState({
    projectCode: "all",
    trainerId: "all",
    course: "all",
    department: "all",
    year: "all",
    batch: "all",
    dateRange: "all",
    customStartDate: null,
    customEndDate: null,
  });

  const [searchQueries, setSearchQueries] = useState({
    trainerId: "",
    course: "",
    department: "",
    year: "",
    batch: "",
  });

  const handleSearchChange = (field, value) => {
    setSearchQueries((prev) => ({ ...prev, [field]: value }));
  };

  // Student Sentiment: expand/collapse + display preferences (shared with superadmin dashboard)
  const [expandedSections, setExpandedSections] = useState({});
  const [showSessionId, setShowSessionId] = useState(
    () => localStorage.getItem("superadmin_settings_show_session_id") === "true"
  );
  const [showTrainerName, setShowTrainerName] = useState(
    () => localStorage.getItem("superadmin_settings_show_trainer_name") === "true"
  );

  useEffect(() => {
    const handleStorageChange = () => {
      setShowSessionId(localStorage.getItem("superadmin_settings_show_session_id") === "true");
      setShowTrainerName(localStorage.getItem("superadmin_settings_show_trainer_name") === "true");
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  // Load Data
  useEffect(() => {
    const loadData = async () => {
      if (!collegeId) return;

      setLoading(true);
      try {
        const results = await Promise.all([
          getAllSessions(collegeId),
          getAllTrainers(1000),
          getAcademicConfig(collegeId),
        ]);

        const rawSessions = results[0] || [];

        // Resolve full stats from subcollections for sessions with lightweight compiledStats
        const resolvedSessions = await Promise.all(
          rawSessions.map(async (session) => {
            // Skip active sessions (they compile stats on-the-fly) and sessions with no stats
            if (session.status === "active") return session;
            if (!session.compiledStats || !session.compiledStats.ratingDistribution) {
              try {
                const fullStats = await getSessionStats(session.id, session);
                if (fullStats) {
                  return { ...session, compiledStats: fullStats };
                }
              } catch (e) {
                console.error("Failed to resolve stats for session:", session.id, e);
              }
            }
            return session;
          })
        );

        setSessions(resolvedSessions);
        setTrainers(results[1]?.trainers || []);
        setAcademicOptions(results[2]);
      } catch (error) {
        console.error("Failed to load college analytics:", error);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [collegeId]);

  // Helper Functions
  const resetFilters = () => {
    setFilters({
      projectCode: "all",
      trainerId: "all",
      course: "all",
      department: "all",
      year: "all",
      batch: "all",
      dateRange: "all",
      customStartDate: null,
      customEndDate: null,
    });
    setSearchQueries({
      trainerId: "",
      course: "",
      department: "",
      year: "",
      batch: "",
    });
  };

  const getDateRange = (range, customStart, customEnd) => {
    if (range === "custom" && customStart) {
      const startDate = new Date(customStart);
      startDate.setHours(0, 0, 0, 0);
      // A single picked day (no end yet) is treated as that whole day
      const endDate = new Date(customEnd || customStart);
      endDate.setHours(23, 59, 59, 999);
      return { startDate, endDate };
    }

    const today = new Date();
    today.setHours(23, 59, 59, 999);
    let startDate = null;

    switch (range) {
      case "7days":
        startDate = new Date(today);
        startDate.setDate(startDate.getDate() - 7);
        break;
      case "30days":
        startDate = new Date(today);
        startDate.setDate(startDate.getDate() - 30);
        break;
      case "90days":
        startDate = new Date(today);
        startDate.setDate(startDate.getDate() - 90);
        break;
      default:
        return { startDate: null, endDate: null };
    }

    startDate.setHours(0, 0, 0, 0);
    return { startDate, endDate: today };
  };

  // Extract available lists for filters
  const availableCourses = useMemo(() => {
    if (!academicOptions?.courses) return [];
    return Object.keys(academicOptions.courses);
  }, [academicOptions]);

  const availableYears = useMemo(() => {
    if (!academicOptions?.courses || filters.course === "all") return [];
    const course = academicOptions.courses[filters.course];
    if (course?.years) {
      return Object.keys(course.years).sort();
    }
    return [];
  }, [academicOptions, filters.course]);

  const availableDepartments = useMemo(() => {
    if (!academicOptions?.courses || filters.course === "all") return [];
    const allDepts = new Set();
    const course = academicOptions.courses[filters.course];

    if (course?.years) {
      if (filters.year !== "all") {
        const yearData = course.years[filters.year];
        if (yearData?.departments) {
          Object.keys(yearData.departments).forEach((d) => allDepts.add(d));
        }
      } else {
        Object.values(course.years).forEach((yearData) => {
          if (yearData?.departments) {
            Object.keys(yearData.departments).forEach((d) => allDepts.add(d));
          }
        });
      }
    }
    return [...allDepts].sort();
  }, [academicOptions, filters.course, filters.year]);

  const availableBatches = useMemo(() => {
    if (!academicOptions?.courses || filters.course === "all") return [];
    const allBatches = new Set();
    const course = academicOptions.courses[filters.course];

    if (course?.years) {
      const yearsToScan =
        filters.year !== "all" ? [filters.year] : Object.keys(course.years);

      yearsToScan.forEach((yearKey) => {
        const yearData = course.years[yearKey];
        if (!yearData?.departments) return;

        const deptsToScan =
          filters.department !== "all"
            ? [filters.department]
            : Object.keys(yearData.departments);

        deptsToScan.forEach((deptKey) => {
          const deptData = yearData.departments[deptKey];
          if (deptData?.batches) {
            deptData.batches.forEach((b) => allBatches.add(b));
          }
        });
      });
    }

    return [...allBatches].sort();
  }, [academicOptions, filters.course, filters.department, filters.year]);

  const selectedTrainer = useMemo(() => {
    if (filters.trainerId === "all" || !trainers.length) return null;
    return trainers.find(t => t.id === filters.trainerId);
  }, [filters.trainerId, trainers]);

  const filteredSessions = useMemo(() => {
    if (sessions.length === 0) return [];

    return sessions.filter((session) => {
      if (!session.compiledStats) return false;

      if (filters.trainerId !== "all") {
        const sessionTrainers = session.assignedTrainers || (session.assignedTrainer ? [session.assignedTrainer] : []);
        const isMatched = sessionTrainers.some(t => {
          if (t.id === filters.trainerId) return true;
          if (selectedTrainer) {
            if (t.name && selectedTrainer.name && t.name.trim().toLowerCase() === selectedTrainer.name.trim().toLowerCase()) return true;
            if (t.trainer_id && selectedTrainer.trainer_id && t.trainer_id === selectedTrainer.trainer_id) return true;
            if (t.email && selectedTrainer.email && t.email.trim().toLowerCase() === selectedTrainer.email.trim().toLowerCase()) return true;
          }
          return false;
        });
        if (!isMatched) return false;
      }
      if (filters.course !== "all" && session.course !== filters.course)
        return false;
      if (filters.department !== "all" && 
        session.branch !== filters.department && 
        !(session.branches && session.branches.includes(filters.department))
      )
        return false;
      if (filters.year !== "all" && session.year !== filters.year) return false;
      if (filters.batch !== "all" && 
        session.batch !== filters.batch && 
        !(session.batches && session.batches.includes(filters.batch))
      )
        return false;

      return true;
    });
  }, [sessions, filters]);

  // Distinct response days per session (training hours fallback for unset/low durations)
  const responseDays = useSessionResponseDays(filteredSessions, filteredResponses);

  // Aggregate stats from filtered sessions
  const aggregatedStats = useMemo(() => {
    if (filteredSessions.length === 0) {
      return {
        totalSessions: 0,
        totalResponses: 0,
        totalRatingsCount: 0,
        totalHours: 0,
        avgRating: "0.00",
        ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        categoryAverages: {},
        qualitative: { high: [], low: [], future: [] },
        topicsLearned: [],
      };
    }

    // Recalculate from individual responses if available
    const shouldRecalculateFromResponses = filteredResponses.length > 0;
    if (shouldRecalculateFromResponses) {
      const compiledStats = compileSessionStatsFromResponses(filteredResponses);
      
      // Build question-to-category map from sessions
      const questionCategoryMap = {};
      filteredSessions.forEach((session) => {
        if (session.questions && Array.isArray(session.questions)) {
          session.questions.forEach((q) => {
            if (q.id && q.category) {
              questionCategoryMap[q.id] = q.category;
            }
          });
        }
      });

      // Calculate category averages from individual responses
      const categoryStats = {};
      filteredResponses.forEach((response) => {
        const answers = response.answers || [];
        answers.forEach((ans) => {
          const category = questionCategoryMap[ans.questionId];
          const isRating = (ans.type || "").toLowerCase() === "rating" || (ans.type || "").toLowerCase() === "overall";
          const rating = Number(ans.value);
          
          if (category && isRating && rating > 0) {
            if (!categoryStats[category]) {
              categoryStats[category] = { sum: 0, count: 0 };
            }
            categoryStats[category].sum += rating;
            categoryStats[category].count += 1;
          }
        });
      });

      const categoryAverages = {};
      Object.entries(categoryStats).forEach(([cat, data]) => {
        categoryAverages[cat] = data.count > 0 ? (data.sum / data.count).toFixed(2) : 0;
      });
      
      return {
        totalSessions: filteredSessions.length,
        totalResponses: compiledStats.totalResponses || 0,
        totalRatingsCount: Object.values(compiledStats.ratingDistribution || {}).reduce((a, b) => a + b, 0),
        totalHours: sumTrainingHours(filteredSessions, responseDays),
        avgRating: (compiledStats.avgRating || 0).toFixed(2),
        ratingDistribution: compiledStats.ratingDistribution || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        categoryAverages,
        qualitative: {
          high: processQualitativeComments(compiledStats.topComments, 'high'),
          low: processQualitativeComments(compiledStats.leastRatedComments, 'low'),
          future: (compiledStats.futureTopics || []).filter(isValidTopicOrInterest)
        },
        topicsLearned: (compiledStats.topicsLearned || []).filter(isValidTopicOrInterest),
      };
    }

    const hasActiveFilters = 
      filters.trainerId !== "all" ||
      filters.course !== "all" ||
      filters.department !== "all" ||
      filters.year !== "all" ||
      filters.batch !== "all" ||
      filters.dateRange !== "all";

    if (hasActiveFilters) {
      return {
        totalSessions: filteredSessions.length,
        totalResponses: 0,
        totalRatingsCount: 0,
        totalHours: sumTrainingHours(filteredSessions, responseDays),
        avgRating: "0.00",
        ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        categoryAverages: {},
        qualitative: { high: [], low: [], future: [] },
        topicsLearned: [],
      };
    }

    // Default: Use pre-compiled session stats
    const stats = {
      totalResponses: 0,
      totalRatingsCount: 0,
      ratingSum: 0,
      totalHours: 0,
      ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      categoryTotals: {},
      categoryCounts: {},
      allTopics: {},
    };

    filteredSessions.forEach((session) => {
      const cs = session.compiledStats;
      if (!cs) return;

      const isTrainerFilterApplied = filters.trainerId !== "all";
      
      // Priority: trainer filter -> batch filter -> department filter -> overall
      let statsToUse = cs;
      if (isTrainerFilterApplied) {
        statsToUse = cs.byTrainer?.[filters.trainerId];
        if (!statsToUse && cs.byTrainer && selectedTrainer) {
          // Find by matching trainer details in the keys of byTrainer
          const matchingKey = Object.keys(cs.byTrainer).find(key => {
            const trainerNameInStats = cs.byTrainer[key]?.trainerName || cs.byTrainer[key]?.name || "";
            if (trainerNameInStats && selectedTrainer.name && trainerNameInStats.trim().toLowerCase() === selectedTrainer.name.trim().toLowerCase()) return true;
            return false;
          });
          if (matchingKey) {
            statsToUse = cs.byTrainer[matchingKey];
          }
        }
        if (!statsToUse) {
          statsToUse = blankSegmentStats;
        }
      } else if (filters.batch !== "all") {
        statsToUse = cs.byBatch?.[filters.batch] || blankSegmentStats;
      } else if (filters.department !== "all") {
        statsToUse = cs.byBranch?.[filters.department] || blankSegmentStats;
      }

      const sessionCount = statsToUse.totalResponses || 0;
      stats.totalResponses += sessionCount;
      stats.totalHours += getSessionTrainingHours(session, responseDays);

      // Use rating distribution if present
      if (statsToUse.ratingDistribution) {
        Object.entries(statsToUse.ratingDistribution).forEach(([rating, count]) => {
          stats.ratingDistribution[rating] =
            (stats.ratingDistribution[rating] || 0) + count;
          stats.ratingSum += Number(rating) * count;
          stats.totalRatingsCount += count;
        });
      } else if (statsToUse.avgRating) {
        // Fallback for live stats that might not have full distribution yet
        stats.ratingSum += (statsToUse.avgRating || 0) * sessionCount;
        stats.totalRatingsCount += sessionCount;
      }

      // Aggregate Category Averages
      if (statsToUse.categoryAverages) {
        Object.entries(statsToUse.categoryAverages).forEach(([cat, avg]) => {
          stats.categoryTotals[cat] =
            (stats.categoryTotals[cat] || 0) + avg * sessionCount;
          stats.categoryCounts[cat] =
            (stats.categoryCounts[cat] || 0) + sessionCount;
        });
      }

      // Aggregate topics
      if (statsToUse.topicsLearned) {
        statsToUse.topicsLearned.forEach((topic) => {
          if (!isValidTopicOrInterest(topic)) return;
          const name = topic.name.toLowerCase();
          stats.allTopics[name] = (stats.allTopics[name] || 0) + topic.count;
        });
      }
    });

    const avgRating =
      stats.totalRatingsCount > 0
        ? (stats.ratingSum / stats.totalRatingsCount).toFixed(2)
        : "0.00";

    const categoryAverages = {};
    Object.keys(stats.categoryTotals).forEach((cat) => {
      categoryAverages[cat] =
        stats.categoryCounts[cat] > 0
          ? (stats.categoryTotals[cat] / stats.categoryCounts[cat]).toFixed(2)
          : 0;
    });

    const topicsLearned = Object.entries(stats.allTopics)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }))
      .slice(0, 10);

    return {
      totalSessions: filteredSessions.length,
      totalResponses: stats.totalResponses,
      totalRatingsCount: stats.totalRatingsCount,
      totalHours: stats.totalHours,
      avgRating,
      ratingDistribution: stats.ratingDistribution,
      categoryAverages,
      qualitative: { high: [], low: [], future: [] },
      topicsLearned,
    };
  }, [filteredSessions, filteredResponses, filters.dateRange, responseDays]);

  // Load and filter responses by submission date
  useEffect(() => {
    const loadFilteredResponses = async () => {
      if (filteredSessions.length === 0) {
        setFilteredResponses([]);
        return;
      }

      try {
        // Load all responses for filtered sessions with sessionId attached
        const allResponsesToLoad = await Promise.all(
          filteredSessions.map((session) =>
            getResponses(session.id)
              .then((responses) =>
                responses.map((r) => ({ ...r, sessionId: session.id }))
              )
              .catch(() => [])
          )
        );
        
        let allResponses = allResponsesToLoad.flat();

        // Create a session lookup map to check fallback values from the session
        const sessionMap = {};
        filteredSessions.forEach((s) => {
          sessionMap[s.id] = s;
        });

        // Filter by response submission date if date range is not "all"
        if (filters.dateRange !== "all") {
          const { startDate, endDate } = getDateRange(
            filters.dateRange,
            filters.customStartDate,
            filters.customEndDate
          );
          
          if (startDate && endDate) {
            allResponses = allResponses.filter((response) => {
              let responseDate;
              if (response.submittedAt?.toDate) {
                responseDate = response.submittedAt.toDate();
              } else if (typeof response.submittedAt === "string") {
                responseDate = new Date(response.submittedAt);
              } else if (response.submittedAt instanceof Date) {
                responseDate = response.submittedAt;
              }
              
              return responseDate >= startDate && responseDate <= endDate;
            });
          }
        }

        // Filter by trainerId if trainer filter is active
        if (filters.trainerId !== "all") {
          const trainerIdFilter = filters.trainerId;
          allResponses = allResponses.filter((response) => {
            if (response.selectedTrainerId) {
              return response.selectedTrainerId === trainerIdFilter;
            }
            // Fallback to session trainers if not specified in response
            const session = sessionMap[response.sessionId];
            if (!session) return false;
            const sessionTrainers = session.assignedTrainers || (session.assignedTrainer ? [session.assignedTrainer] : []);
            return sessionTrainers.some(t => t.id === trainerIdFilter);
          });
        }

        // Filter by batch if batch filter is active (case-insensitive with fallback)
        if (filters.batch !== "all") {
          const batchFilter = filters.batch.toLowerCase();
          allResponses = allResponses.filter((response) => {
            const rBatch = (response.selectedBatch || response.batch || "").toLowerCase();
            if (rBatch) {
              return rBatch === batchFilter;
            }
            // Fallback to session batch if not specified in response
            const session = sessionMap[response.sessionId];
            if (!session) return false;
            const sBatch = (session.batch || "").toLowerCase();
            const sBatches = (session.batches || []).map(b => b.toLowerCase());
            return sBatch === batchFilter || sBatches.includes(batchFilter);
          });
        }

        // Filter by department if active (case-insensitive with fallback)
        if (filters.department !== "all") {
          const deptFilter = filters.department.toLowerCase();
          allResponses = allResponses.filter((response) => {
            const rDept = (response.selectedBranch || response.branch || response.department || "").toLowerCase();
            if (rDept) {
              return rDept === deptFilter;
            }
            // Fallback to session branch/branches if not specified in response
            const session = sessionMap[response.sessionId];
            if (!session) return false;
            const sBranch = (session.branch || "").toLowerCase();
            const sBranches = (session.branches || []).map(b => b.toLowerCase());
            return sBranch === deptFilter || sBranches.includes(deptFilter);
          });
        }

        setFilteredResponses(allResponses);
      } catch (error) {
        console.error("Error loading filtered responses:", error);
        setFilteredResponses([]);
      }
    };

    loadFilteredResponses();
  }, [filteredSessions, filters.dateRange, filters.customStartDate, filters.customEndDate, filters.trainerId, filters.batch, filters.department]);

  // Response trend - group by actual response submission dates
  const [responseTrendData, setResponseTrendData] = React.useState([]);

  React.useEffect(() => {
    const calculateResponseTrend = async () => {
      if (filteredSessions.length === 0) {
        setResponseTrendData([]);
        return;
      }

      try {
        let responsesToProcess = filteredResponses;

        // If no date range filter and no trainer filter, fetch all responses from all sessions
        if (filters.dateRange === "all" && filters.trainerId === "all" && responsesToProcess.length === 0) {
          const sessionIds = filteredSessions.map((s) => s.id).filter(Boolean);
          if (sessionIds.length === 0) {
            setResponseTrendData([]);
            return;
          }
          
          const responseTrendMap = await getResponseTrendData(sessionIds);
          const chartData = Object.entries(responseTrendMap)
            .map(([date, responses]) => ({
              fullDate: date,
              day: parseInt(date.split("-")[2]),
              responses,
            }))
            .sort((a, b) => a.fullDate.localeCompare(b.fullDate));

          setResponseTrendData(chartData);
          return;
        }

        // Build trend map from filtered responses
        const trendMap = {};
        responsesToProcess.forEach((response) => {
          let date;
          let dateObj = null;

          if (response.submittedAt?.toDate) {
            dateObj = response.submittedAt.toDate();
          } else if (typeof response.submittedAt === "string") {
            dateObj = new Date(response.submittedAt);
          } else if (response.submittedAt instanceof Date) {
            dateObj = response.submittedAt;
          }

          if (dateObj && !isNaN(dateObj.getTime())) {
            const year = dateObj.getFullYear();
            const month = String(dateObj.getMonth() + 1).padStart(2, "0");
            const day = String(dateObj.getDate()).padStart(2, "0");
            date = `${year}-${month}-${day}`;
          }

          if (date) {
            trendMap[date] = (trendMap[date] || 0) + 1;
          }
        });

        const chartData = Object.entries(trendMap)
          .map(([date, responses]) => ({
            fullDate: date,
            day: parseInt(date.split("-")[2]),
            responses,
          }))
          .sort((a, b) => a.fullDate.localeCompare(b.fullDate));

        setResponseTrendData(chartData);
      } catch (error) {
        console.error("Error calculating response trend:", error);
        setResponseTrendData([]);
      }
    };

    calculateResponseTrend();
  }, [filteredSessions, filteredResponses, filters.dateRange, filters.trainerId]);

  const responseTrend = responseTrendData;

  // Category radar data
  const categoryRadarData = useMemo(() => {
    const categoryLabels = {
      knowledge: "Knowledge",
      communication: "Communication",
      engagement: "Engagement",
      content: "Content Quality",
      delivery: "Delivery",
      overall: "Overall",
    };

    return Object.entries(aggregatedStats.categoryAverages || {}).map(
      ([key, value]) => ({
        category: categoryLabels[key] || key,
        score: parseFloat(value) || 0,
        fullMark: 5,
      }),
    );
  }, [aggregatedStats]);

  // Domain Analytics
  const domainAnalyticsData = useMemo(() => {
    const domainMap = {};

    // Use filtered responses if available
    if (filteredResponses.length > 0) {
      const sessionMap = {};
      filteredSessions.forEach((session) => {
        sessionMap[session.id] = session;
      });

      filteredResponses.forEach((response) => {
        const session = sessionMap[response.sessionId];
        if (!session) return;

        const domain = session.domain || "Other";
        if (!domainMap[domain]) {
          domainMap[domain] = { responses: 0, ratingSum: 0, ratingsCount: 0 };
        }

        domainMap[domain].responses += 1;

        // Extract ratings from response answers
        const answers = response.answers || [];
        const ratingAnswers = answers.filter(
          (a) => (a.type || "").toLowerCase() === "rating" || (a.type || "").toLowerCase() === "overall"
        );
        ratingAnswers.forEach((a) => {
          const rating = Number(a.value) || 0;
          if (rating > 0) {
            domainMap[domain].ratingSum += rating;
            domainMap[domain].ratingsCount += 1;
          }
        });
      });
    } else {
      // Default: Use session compiled stats
      filteredSessions.forEach((session) => {
        const domain = session.domain || "Other";
        if (!domainMap[domain]) {
          domainMap[domain] = { responses: 0, ratingSum: 0, ratingsCount: 0 };
        }

        const cs = session.compiledStats;
        if (cs) {
          const isTrainerFilterApplied = filters.trainerId !== "all";
          const trainerStats = isTrainerFilterApplied ? cs.byTrainer?.[filters.trainerId] : null;
          const statsToUse = trainerStats || cs;

          domainMap[domain].responses += statsToUse.totalResponses || 0;
          Object.entries(statsToUse.ratingDistribution || {}).forEach(
            ([rating, count]) => {
              domainMap[domain].ratingSum += Number(rating) * count;
              domainMap[domain].ratingsCount += count;
            },
          );
        }
      });
    }

    let totalResponses = 0;
    const chartData = Object.entries(domainMap)
      .map(([name, data]) => {
        totalResponses += data.responses;
        return {
          name,
          responses: data.responses,
          avgRating:
            data.ratingsCount > 0
              ? parseFloat((data.ratingSum / data.ratingsCount).toFixed(2))
              : 0,
          totalRatings: data.ratingsCount,
        };
      })
      .sort((a, b) => b.responses - a.responses);

    return { chartData, totalResponses };
  }, [filteredSessions, filteredResponses]);

  // Single-day view: either a single date is picked in the custom range,
  // or every filtered response falls on the same calendar day.
  const singleDayDate = useMemo(() => {
    if (filters.dateRange === "custom" && filters.customStartDate) {
      const start = new Date(filters.customStartDate);
      const end = filters.customEndDate ? new Date(filters.customEndDate) : start;
      if (start.toDateString() === end.toDateString()) return start;
    }
    if (responseTrend.length === 1 && filteredResponses.length > 0) {
      const [y, m, d] = responseTrend[0].fullDate.split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    return null;
  }, [filters.dateRange, filters.customStartDate, filters.customEndDate, responseTrend, filteredResponses]);

  // Hour-by-hour breakdown for single-day view
  const hourlyTrend = useMemo(() => {
    if (!singleDayDate) return [];
    const dayKey = singleDayDate.toDateString();
    const buckets = {};

    filteredResponses.forEach((response) => {
      const dateObj = toDateObj(response.submittedAt);
      if (!dateObj || dateObj.toDateString() !== dayKey) return;
      const hour = dateObj.getHours();
      if (!buckets[hour]) buckets[hour] = { responses: 0, ratingSum: 0, ratingsCount: 0 };
      buckets[hour].responses += 1;
      (response.answers || []).forEach((a) => {
        const type = (a.type || "").toLowerCase();
        const rating = Number(a.value) || 0;
        if ((type === "rating" || type === "overall") && rating > 0) {
          buckets[hour].ratingSum += rating;
          buckets[hour].ratingsCount += 1;
        }
      });
    });

    const hours = Object.keys(buckets).map(Number);
    if (hours.length === 0) return [];
    // Pad one hour on each side so a single active hour still renders as an area
    const minHour = Math.max(0, Math.min(...hours) - 1);
    const maxHour = Math.min(23, Math.max(...hours) + 1);

    const result = [];
    for (let h = minHour; h <= maxHour; h++) {
      const b = buckets[h] || { responses: 0, ratingSum: 0, ratingsCount: 0 };
      result.push({
        hour: h,
        label: formatHour(h),
        rangeLabel: `${formatHour(h)} – ${formatHour((h + 1) % 24)}`,
        responses: b.responses,
        avgRating: b.ratingsCount > 0 ? (b.ratingSum / b.ratingsCount).toFixed(2) : null,
      });
    }
    return result;
  }, [singleDayDate, filteredResponses]);

  const showHourlyTrend = hourlyTrend.length > 0;

  const getTrainerNameForItem = (item) => {
    if (item.trainerName) return item.trainerName;
    if (item.selectedTrainerName) return item.selectedTrainerName;
    if (!item.sessionId) return "";
    const names = new Set();
    String(item.sessionId)
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .forEach((sid) => {
        const session = sessions.find((s) => s.id === sid);
        if (!session) return;
        let tName =
          session.trainerName ||
          session.assignedTrainer?.name ||
          (session.assignedTrainers || []).map((t) => t.name).filter(Boolean).join(", ");
        if (!tName && session.trainerIds?.length && trainers.length) {
          tName = trainers
            .filter((t) => session.trainerIds.includes(t.id) || session.trainerIds.includes(t.trainer_id))
            .map((t) => t.name)
            .join(", ");
        }
        if (tName) names.add(tName);
      });
    return Array.from(names).join(", ");
  };

  const sentimentSections = [
    {
      title: "Highlights",
      description: "Exceptional feedback",
      icon: <ThumbsUp className="h-3.5 w-3.5 text-emerald-600" />,
      items: aggregatedStats.qualitative?.high || [],
      empty: "No highlights yet.",
    },
    {
      title: "Attention",
      description: "Pain points",
      icon: <AlertCircle className="h-3.5 w-3.5 text-red-600" />,
      items: aggregatedStats.qualitative?.low || [],
      empty: "No concerns reported.",
    },
    {
      title: "Key Learning",
      description: "Topics mastered",
      icon: <Lightbulb className="h-3.5 w-3.5 text-blue-600" />,
      items: (aggregatedStats.topicsLearned || []).map((topic) => ({
        text: topic.name || topic,
        count: topic.count || 1,
        sessionId: topic.sessionId,
      })),
      empty: "Analysis in progress.",
    },
    {
      title: "Future Demand",
      description: "Upcoming interests",
      icon: <Rocket className="h-3.5 w-3.5 text-violet-600" />,
      items: (aggregatedStats.qualitative?.future || []).map((item) => ({
        ...item,
        avgRating: null,
      })),
      empty: "No requests yet.",
    },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4 p-2 bg-background">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={onBack}
            className="hover:bg-primary/5 print:hidden h-8 w-8"
          >
            <ArrowLeft className="h-4 w-4 text-primary" />
          </Button>
          <div className="flex flex-col">
            <h1 className="text-xl font-bold text-foreground">
              {collegeName || "College Analytics"}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Deep dive into institutional performance and feedback
            </p>
          </div>
        </div>

        {collegeLogo && (
          <img
            src={collegeLogo}
            alt={collegeName}
            className="h-16 md:h-20 max-h-24 max-w-[220px] w-auto object-contain drop-shadow-sm"
            onError={(e) => {
              e.target.style.display = "none";
            }}
          />
        )}
      </div>

      <Card className="py-0">
        <CardHeader className="pb-0.5 pt-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <Filter className="h-3.5 w-3.5 text-primary" />
              <CardTitle className="text-sm">Filters</CardTitle>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="default"
                size="sm"
                onClick={resetFilters}
                className="gap-1 h-6 px-1.5 bg-primary hover:bg-primary/90 text-white text-[13px] font-medium"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0 pb-1.5">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-1.5">
            <div className="space-y-0.5">
              <Label className="text-[11px] font-semibold">Course</Label>
              <Select
                value={filters.course}
                onValueChange={(v) =>
                  setFilters({
                    ...filters,
                    course: v,
                    department: "all",
                    year: "all",
                    batch: "all",
                  })
                }
              >
                <SelectTrigger className="h-7 text-[13px] font-medium px-2">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <div className="p-2 sticky top-0 bg-white z-10 border-b border-slate-100">
                    <div className="flex items-center px-2 py-1.5 bg-slate-100 rounded-md">
                      <Search className="h-3.5 w-3.5 text-slate-400 mr-2 flex-shrink-0" />
                      <input 
                        type="text" 
                        placeholder="Search courses..." 
                        className="bg-transparent border-none outline-none text-xs w-full text-slate-700" 
                        value={searchQueries.course}
                        onChange={(e) => handleSearchChange("course", e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()} 
                      />
                    </div>
                  </div>
                  <SelectItem value="all" className="text-[13px] font-medium">
                    All Courses
                  </SelectItem>
                  {availableCourses
                    .filter((c) => !searchQueries.course || c.toLowerCase().includes(searchQueries.course.toLowerCase()))
                    .map((c) => (
                    <SelectItem key={c} value={c} className="text-[13px] font-medium">
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-0.5 col-span-1">
              <Label className="text-[11px] font-semibold">Year</Label>
              <Select
                value={filters.year}
                onValueChange={(v) =>
                  setFilters({ ...filters, year: v, department: "all", batch: "all" })
                }
                disabled={filters.course === "all"}
              >
                <SelectTrigger
                  className={`h-7 text-[13px] font-medium px-2 ${filters.course === "all" ? "opacity-50" : ""}`}
                >
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <div className="p-2 sticky top-0 bg-white z-10 border-b border-slate-100">
                    <div className="flex items-center px-2 py-1.5 bg-slate-100 rounded-md">
                      <Search className="h-3.5 w-3.5 text-slate-400 mr-2 flex-shrink-0" />
                      <input 
                        type="text" 
                        placeholder="Search years..." 
                        className="bg-transparent border-none outline-none text-xs w-full text-slate-700" 
                        value={searchQueries.year}
                        onChange={(e) => handleSearchChange("year", e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()} 
                      />
                    </div>
                  </div>
                  <SelectItem value="all" className="text-[13px] font-medium">
                    All Years
                  </SelectItem>
                  {availableYears
                    .filter((y) => !searchQueries.year || y.toLowerCase().includes(searchQueries.year.toLowerCase()))
                    .map((y) => (
                    <SelectItem key={y} value={y} className="text-[13px] font-medium">
                      Year {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-0.5">
              <Label className="text-[11px] font-semibold">Department</Label>
              <Select
                value={filters.department}
                onValueChange={(v) =>
                  setFilters({
                    ...filters,
                    department: v,
                    batch: "all",
                  })
                }
                disabled={filters.course === "all"}
              >
                <SelectTrigger
                  className={`h-7 text-[13px] font-medium px-2 ${filters.course === "all" ? "opacity-50" : ""}`}
                >
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <div className="p-2 sticky top-0 bg-white z-10 border-b border-slate-100">
                    <div className="flex items-center px-2 py-1.5 bg-slate-100 rounded-md">
                      <Search className="h-3.5 w-3.5 text-slate-400 mr-2 flex-shrink-0" />
                      <input 
                        type="text" 
                        placeholder="Search departments..." 
                        className="bg-transparent border-none outline-none text-xs w-full text-slate-700" 
                        value={searchQueries.department}
                        onChange={(e) => handleSearchChange("department", e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()} 
                      />
                    </div>
                  </div>
                  <SelectItem value="all" className="text-[13px] font-medium">
                    All Departments
                  </SelectItem>
                  {availableDepartments
                    .filter((d) => !searchQueries.department || d.toLowerCase().includes(searchQueries.department.toLowerCase()))
                    .map((d) => (
                    <SelectItem key={d} value={d} className="text-[13px] font-medium">
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-0.5 col-span-1">
              <Label className="text-[11px] font-semibold">Batch</Label>
              <Select
                value={filters.batch}
                onValueChange={(v) => setFilters({ ...filters, batch: v })}
                disabled={filters.course === "all"}
              >
                <SelectTrigger
                  className={`h-7 text-[13px] font-medium px-2 ${filters.course === "all" ? "opacity-50" : ""}`}
                >
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <div className="p-2 sticky top-0 bg-white z-10 border-b border-slate-100">
                    <div className="flex items-center px-2 py-1.5 bg-slate-100 rounded-md">
                      <Search className="h-3.5 w-3.5 text-slate-400 mr-2 flex-shrink-0" />
                      <input 
                        type="text" 
                        placeholder="Search batches..." 
                        className="bg-transparent border-none outline-none text-xs w-full text-slate-700" 
                        value={searchQueries.batch}
                        onChange={(e) => handleSearchChange("batch", e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()} 
                      />
                    </div>
                  </div>
                  <SelectItem value="all" className="text-[13px] font-medium">
                    All Batches
                  </SelectItem>
                  {availableBatches
                    .filter((b) => !searchQueries.batch || b.toLowerCase().includes(searchQueries.batch.toLowerCase()))
                    .map((b) => (
                    <SelectItem key={b} value={b} className="text-[13px] font-medium">
                      {b}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-0.5 col-span-2">
              <Label className="text-[11px] font-semibold">Time Range</Label>
              <div className="flex gap-1">
                <Select
                  value={filters.dateRange}
                  onValueChange={(v) => {
                    if (v !== "custom") {
                      setFilters({
                        ...filters,
                        dateRange: v,
                        customStartDate: null,
                        customEndDate: null,
                      });
                    } else {
                      setFilters({ ...filters, dateRange: v });
                    }
                  }}
                >
                  <SelectTrigger className="h-7 text-[13px] font-medium px-2 flex-1">
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-[13px] font-medium">
                      All Time
                    </SelectItem>
                    <SelectItem value="7days" className="text-[13px] font-medium">
                      Last 7 Days
                    </SelectItem>
                    <SelectItem value="30days" className="text-[13px] font-medium">
                      Last 30 Days
                    </SelectItem>
                    <SelectItem value="90days" className="text-[13px] font-medium">
                      Last 90 Days
                    </SelectItem>
                    <SelectItem value="custom" className="text-[13px] font-medium">
                      Custom
                    </SelectItem>
                  </SelectContent>
                </Select>

                {filters.dateRange === "custom" && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className="h-7 text-[13px] font-medium px-2 justify-start text-left flex-1"
                      >
                        <CalendarIcon className="mr-1 h-3 w-3 shrink-0" />
                        <span className="truncate">
                          {filters.customStartDate && filters.customEndDate &&
                          filters.customStartDate.toDateString() !== filters.customEndDate.toDateString()
                            ? `${format(filters.customStartDate, "dd MMM")} - ${format(filters.customEndDate, "dd MMM")}`
                            : filters.customStartDate
                              ? format(filters.customStartDate, "dd MMM yyyy")
                              : filters.customEndDate
                                ? `? - ${format(filters.customEndDate, "dd MMM")}`
                                : "Select dates"}
                        </span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarComponent
                        mode="range"
                        selected={{
                          from: filters.customStartDate,
                          to: filters.customEndDate,
                        }}
                        onSelect={(range) => {
                          setFilters({
                            ...filters,
                            customStartDate: range?.from || null,
                            customEndDate: range?.to || null,
                          });
                        }}
                        initialFocus
                        numberOfMonths={2}
                      />
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            </div>

            <div className="space-y-0.5">
              <Label className="text-[11px] font-semibold">Trainer</Label>
              <Select
                value={filters.trainerId}
                onValueChange={(v) => setFilters({ ...filters, trainerId: v })}
              >
                <SelectTrigger className="h-7 text-[13px] font-medium px-2">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <div className="p-2 sticky top-0 bg-white z-10 border-b border-slate-100">
                    <div className="flex items-center px-2 py-1.5 bg-slate-100 rounded-md">
                      <Search className="h-3.5 w-3.5 text-slate-400 mr-2 flex-shrink-0" />
                      <input 
                        type="text" 
                        placeholder="Search trainers..." 
                        className="bg-transparent border-none outline-none text-xs w-full text-slate-700" 
                        value={searchQueries.trainerId}
                        onChange={(e) => handleSearchChange("trainerId", e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()} 
                      />
                    </div>
                  </div>
                  <SelectItem value="all" className="text-[13px] font-medium">
                    All Trainers
                  </SelectItem>
                  {trainers
                    .filter((t) => !searchQueries.trainerId || t.name.toLowerCase().includes(searchQueries.trainerId.toLowerCase()))
                    .map((t) => (
                    <SelectItem key={t.id} value={t.id} className="text-[13px] font-medium">
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bg-primary/5 border-primary/20">
          <CardContent className="pt-3 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[13px] font-semibold text-muted-foreground">
                  Overall Rating
                </p>
                <h3 className="text-xl font-bold text-primary mt-0.5">
                  {aggregatedStats.avgRating}
                </h3>
              </div>
              <div className="p-1.5 rounded-full" style={{ backgroundColor: getDynamicColor(aggregatedStats.avgRating).replace('hsl', 'hsla').replace(')', ', 0.1)') }}>
                <Star className="h-4 w-4" style={{ fill: getDynamicColor(aggregatedStats.avgRating), color: getDynamicColor(aggregatedStats.avgRating) }} />
              </div>
            </div>
            <div className="mt-2 h-1 w-full rounded-full overflow-hidden" style={{ backgroundColor: getDynamicColor(aggregatedStats.avgRating).replace('hsl', 'hsla').replace(')', ', 0.1)') }}>
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${(parseFloat(aggregatedStats.avgRating) / 5) * 100}%`,
                  backgroundColor: getDynamicColor(aggregatedStats.avgRating)
                }}
              />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-blue-500/5 border-blue-500/20">
          <CardContent className="pt-3 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[13px] font-semibold text-muted-foreground">
                  Total Responses
                </p>
                <h3 className="text-xl font-bold text-blue-600 mt-0.5">
                  {aggregatedStats.totalResponses}
                </h3>
              </div>
              <div className="bg-blue-500/10 p-1.5 rounded-full">
                <MessageSquare className="h-4 w-4 text-blue-600" />
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground mt-2">
              Across {aggregatedStats.totalSessions} sessions
            </p>
          </CardContent>
        </Card>

        <Card className="bg-green-500/5 border-green-500/20">
          <CardContent className="pt-3 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[13px] font-semibold text-muted-foreground">
                  Training Hours
                </p>
                <h3 className="text-xl font-bold text-green-600 mt-0.5">
                  {Math.round(aggregatedStats.totalHours)}h
                </h3>
              </div>
              <div className="bg-green-500/10 p-1.5 rounded-full">
                <Clock className="h-4 w-4 text-green-600" />
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground mt-2">
              Total engagement time
            </p>
          </CardContent>
        </Card>

        <Card className="bg-slate-500/5 border-slate-300">
          <CardContent className="pt-3 pb-3">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-semibold text-muted-foreground">
                Active Domains
              </p>
              <div className="bg-slate-500/10 p-1.5 rounded-full">
                <Sparkles className="h-4 w-4 text-slate-600" />
              </div>
            </div>
            {domainAnalyticsData.chartData.length > 0 ? (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {domainAnalyticsData.chartData.slice(0, 4).map((d) => (
                  <span
                    key={d.name}
                    title={`${d.name} · ${d.responses} responses`}
                    className="max-w-full px-1.5 py-0.5 rounded-md border border-slate-300 text-slate-700 text-[11px] font-semibold truncate"
                  >
                    {d.name}
                  </span>
                ))}
                {domainAnalyticsData.chartData.length > 4 && (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="px-1.5 py-0.5 text-slate-500 text-[11px] font-semibold cursor-default">
                          +{domainAnalyticsData.chartData.length - 4} more
                        </span>
                      </TooltipTrigger>
                      <TooltipContent className="text-xs">
                        {domainAnalyticsData.chartData.slice(4).map((d) => d.name).join(", ")}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground mt-2">No domains yet</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-10 gap-4">
        <Card className="lg:col-span-4">
          <CardHeader className="pb-1 pt-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-[13px] font-medium">Performance Trend</CardTitle>
              {showHourlyTrend && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded-full">
                  <Clock className="h-2.5 w-2.5" />
                  Hourly · {format(singleDayDate, "dd MMM yyyy")}
                </span>
              )}
            </div>
            <CardDescription className="text-[10px]">
              {showHourlyTrend ? "Responses by hour of day" : "Response volume"}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 pb-2">
            <div className="h-[160px] w-full">
              {showHourlyTrend ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={hourlyTrend}>
                    <defs>
                      <linearGradient id="colorResHourly" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="hsl(var(--muted-foreground)/0.1)"
                    />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      interval="preserveStartEnd"
                      tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }}
                    />
                    <RechartsTooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const p = payload[0].payload;
                          return (
                            <div className="bg-background border border-border p-1.5 rounded-lg shadow-xl">
                              <p className="text-[10px] text-muted-foreground font-medium mb-0.5">
                                {p.rangeLabel}
                              </p>
                              <div className="flex items-center gap-1.5">
                                <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                                <p className="text-[13px] font-bold">{p.responses} Responses</p>
                              </div>
                              {p.avgRating && (
                                <p className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-1">
                                  <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                                  Avg {p.avgRating}
                                </p>
                              )}
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="responses"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#colorResHourly)"
                      dot={{ r: 2.5, fill: "hsl(var(--primary))", strokeWidth: 0 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : responseTrend.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={responseTrend}>
                    <defs>
                      <linearGradient id="colorRes" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="5%"
                          stopColor="hsl(var(--primary))"
                          stopOpacity={0.3}
                        />
                        <stop
                          offset="95%"
                          stopColor="hsl(var(--primary))"
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="hsl(var(--muted-foreground)/0.1)"
                    />
                    <XAxis
                      dataKey="day"
                      axisLine={false}
                      tickLine={false}
                      tick={{
                        fill: "hsl(var(--muted-foreground))",
                        fontSize: 11,
                      }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{
                        fill: "hsl(var(--muted-foreground))",
                        fontSize: 11,
                      }}
                    />
                    <RechartsTooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          return (
                            <div className="bg-background border border-border p-1.5 rounded-lg shadow-xl">
                              <p className="text-[10px] text-muted-foreground font-medium mb-0.5">
                                {payload[0].payload.fullDate}
                              </p>
                              <div className="flex items-center gap-1.5">
                                <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                                <p className="text-[13px] font-bold">
                                  {payload[0].value} Responses
                                </p>
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="responses"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#colorRes)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-muted-foreground text-[13px] font-medium">
                  No trend data available
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader className="pb-1 pt-2">
            <CardTitle className="text-[13px] font-medium">Category Scores</CardTitle>
            <CardDescription className="text-[10px]">
              Metrics breakdown
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 pb-2">
            <div className="h-[160px] w-full">
              {categoryRadarData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart
                    cx="50%"
                    cy="50%"
                    outerRadius="70%"
                    data={categoryRadarData}
                  >
                    <PolarGrid stroke="hsl(var(--muted-foreground)/0.2)" />
                    <PolarAngleAxis
                      dataKey="category"
                      tick={(props) => {
                        const { payload, x, y, textAnchor, index } = props;
                        const categoryData = categoryRadarData[index];
                        if (categoryData) {
                          const isBottom = y > 80;
                          return (
                            <g>
                              <text
                                x={x}
                                y={isBottom ? y + 10 : y - 10}
                                textAnchor={textAnchor}
                                fill="hsl(var(--foreground))"
                                fontSize={9}
                              >
                                {payload.value}
                              </text>
                              <text
                                x={x}
                                y={isBottom ? y + 20 : y - 1}
                                textAnchor={textAnchor}
                                fill="hsl(215, 85%, 65%)"
                                fontSize={10}
                                fontWeight="bold"
                              >
                                {categoryData.score.toFixed(1)}
                              </text>
                            </g>
                          );
                        }
                        return (
                          <text x={x} y={y} textAnchor={textAnchor} fill="hsl(var(--muted-foreground))" fontSize={9}>
                            {payload.value}
                          </text>
                        );
                      }}
                    />
                    <PolarRadiusAxis
                      angle={30}
                      domain={[0, 5]}
                      tick={false}
                      axisLine={false}
                    />
                    <Radar
                      name="Score"
                      dataKey="score"
                      stroke="hsl(215, 85%, 65%)"
                      fill="hsl(215, 85%, 65%)"
                      fillOpacity={0.25}
                    />
                    <RechartsTooltip />
                  </RadarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-muted-foreground text-[13px] font-medium">
                  No category data
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-3 relative">
          <CardHeader className="pb-1 pt-2">
            <CardTitle className="text-[13px] font-medium">Domain Breakdown</CardTitle>
            <CardDescription className="text-[10px]">
              Responses by domain
            </CardDescription>
          </CardHeader>
          {domainAnalyticsData.chartData.length > 0 && (
            <div className="absolute top-2 right-3 z-10 flex flex-col items-end gap-0.5 max-w-[45%]">
              {domainAnalyticsData.chartData.slice(0, 4).map((d, index) => {
                const pct =
                  domainAnalyticsData.totalResponses > 0
                    ? Math.round((d.responses / domainAnalyticsData.totalResponses) * 100)
                    : 0;
                return (
                  <div key={d.name} className="flex items-center gap-1 max-w-full" title={`${d.name} · ${d.responses} responses`}>
                    <span
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: DOMAIN_COLORS[index % DOMAIN_COLORS.length] }}
                    />
                    <span className="text-[9px] font-medium text-muted-foreground truncate">{d.name}</span>
                    <span className="text-[9px] font-semibold shrink-0">{pct}%</span>
                  </div>
                );
              })}
              {domainAnalyticsData.chartData.length > 4 && (
                <span
                  className="text-[9px] text-muted-foreground"
                  title={domainAnalyticsData.chartData.slice(4).map((d) => d.name).join(", ")}
                >
                  +{domainAnalyticsData.chartData.length - 4} more
                </span>
              )}
            </div>
          )}
          <CardContent className="pt-0 pb-2">
            <div className="h-[160px] w-full">
              {domainAnalyticsData.chartData.length > 0 ? (
                <div className="h-full w-full relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={domainAnalyticsData.chartData}
                        cx="50%"
                        cy="50%"
                        innerRadius={42}
                        outerRadius={64}
                        paddingAngle={domainAnalyticsData.chartData.length > 1 ? 3 : 0}
                        dataKey="responses"
                        nameKey="name"
                      >
                        {domainAnalyticsData.chartData.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={DOMAIN_COLORS[index % DOMAIN_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const p = payload[0].payload;
                            return (
                              <div className="bg-background border border-border p-1.5 rounded-lg shadow-xl">
                                <p className="text-[11px] font-bold">{p.name}</p>
                                <p className="text-[10px] text-muted-foreground">
                                  {p.responses} responses · Avg {p.avgRating || "—"}
                                </p>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-sm font-bold leading-none">
                      {domainAnalyticsData.totalResponses}
                    </span>
                    <span className="text-[9px] text-muted-foreground">responses</span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center h-full text-muted-foreground text-[13px] font-medium">
                  No domain data available
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Student Sentiment */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded bg-slate-900 flex items-center justify-center">
            <HeartHandshake className="h-3 w-3 text-white" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Student Sentiment</h2>
            <p className="text-[9px] text-muted-foreground uppercase tracking-wider font-semibold">Qualitative insights</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {sentimentSections.map((section) => {
            const expanded = expandedSections[section.title];
            const maxItems = 8;
            const itemsToShow = expanded ? section.items : section.items.slice(0, maxItems);
            const moreCount = Math.max(0, section.items.length - itemsToShow.length);

            return (
              <Card key={section.title} className="flex flex-col h-[350px] border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow">
                <CardHeader className="p-3 bg-slate-50/50 border-b border-slate-100">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    {section.icon}
                    <CardTitle className="text-xs font-bold text-slate-900">
                      {section.title}
                    </CardTitle>
                  </div>
                  <CardDescription className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                    {section.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex-1 overflow-hidden p-0">
                  <div className="h-full overflow-y-auto p-3 space-y-2 primary-scrollbar">
                    {section.items.length > 0 ? (
                      <>
                        {itemsToShow.map((item, index) => {
                          const tName = showTrainerName ? getTrainerNameForItem(item) : "";
                          const sId = showSessionId ? item.sessionId : "";
                          const metaLabel = [sId, tName].filter(Boolean).join(" | ");
                          return (
                            <div
                              key={`${section.title}-${index}`}
                              className="group rounded-lg border border-slate-100 p-2.5 bg-white hover:border-slate-200 transition-all"
                            >
                              <p className="text-[11px] leading-tight text-slate-700 font-medium italic">
                                "{item.text || item.value || item.name || "—"}"
                              </p>
                              <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-50 gap-2">
                                <div className="flex items-start gap-2 max-w-full overflow-hidden">
                                  {item.avgRating != null && (
                                    <div className="flex items-center gap-1 text-[9px] font-black text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-full border border-amber-100/50 flex-shrink-0">
                                      <Star className="h-2.5 w-2.5 fill-amber-600" />
                                      {item.avgRating}
                                    </div>
                                  )}
                                  {metaLabel && (
                                    <div
                                      className="text-[9px] font-mono text-slate-500 break-words select-all"
                                      title={metaLabel}
                                    >
                                      {metaLabel}
                                    </div>
                                  )}
                                </div>
                                {item.count != null && (
                                  <p className="text-[8px] font-bold text-slate-400 uppercase flex-shrink-0">
                                    {item.count} {item.count === 1 ? "Cit." : "Cits."}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {section.items.length > maxItems && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSections((prev) => ({
                                ...prev,
                                [section.title]: !prev[section.title],
                              }))
                            }
                            className="w-full rounded-lg border border-dashed border-slate-200 bg-white/70 px-2 py-1 text-[10px] font-semibold text-slate-500 hover:bg-slate-50"
                          >
                            {expanded ? "Show less" : `+${moreCount} more...`}
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center p-4 opacity-50">
                        <MessageSquare className="h-4 w-4 text-slate-300 mb-2" />
                        <p className="text-[10px] font-semibold text-slate-400 italic uppercase tracking-widest">{section.empty}</p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default CollegeAnalytics;
