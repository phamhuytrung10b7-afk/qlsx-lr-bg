import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import * as XLSX from "xlsx";
import {
  ProductDefinition,
  ProductGroup,
  ProductionLog,
  MonthlyMetric,
  MonthlyScrapReport,
  WeeklyScrapReport,
  WeeklyDclreErrorRate,
  MonthlyDclreErrorRate,
  ScannedImeiRecord,
  DeclaredImeiRecord,
  ImeiComparisonRecord,
  Worker,
  AttendanceRecord,
} from "./types";
import {
  INDUSTRIAL_STANDARDS,
  SUNHOUSE_LINES,
  SUNHOUSE_PRODUCTS,
  HISTORICAL_2025,
  HISTORICAL_2026,
  INITIAL_PRODUCTION_LOGS,
  MONTHLY_SCRAP_REPORT,
  WEEKLY_SCRAP_REPORT,
  WEEKLY_DCLR_ERROR_RATE,
  MONTHLY_DCLR_ERROR_RATE,
  INITIAL_WORKERS,
} from "./data";
import {
  FormModelItem,
  EXCEL_STANDARD_SLOTS,
  getStandardYearWeeks,
  getYearWeeks,
  getWeeksInMonth,
  getProductModelCode,
  getCanonicalProductKey,
  isSameProduct,
  findProductByIdOrCode,
  getPlanQtyForProductDay,
  deduplicateProductDefinitions,
  deduplicateFormModelItems,
  deduplicateAndSortSlots,
  parseSlotRange,
  areSlotsOverlapping,
  getModelSlotActual,
  calculateModelTotalActual,
  canonicalizeHourlyActuals,
  resolveLogEquivalentFactor,
  getSlotEffectiveWorkers,
  extractGroupWorkerMaps,
  computePrevDayNetBalanceFromState,
  computePrevDayLeftoverFromState,
  buildFormItemsFromLogsAndPlan,
  mergePlanIntoFormItems,
} from "./appUtils";
import { isSupabaseConfigured, initRuntimeSupabaseConfig } from "./supabaseClient";
import {
  LS_KEYS,
  SyncSectionKey,
  DirtySyncState,
  EMPTY_DIRTY_STATE,
  TableSyncCursors,
  EMPTY_TABLE_CURSORS,
  SyncWatermarkMap,
  readLS,
  writeLS,
  readDirtyState,
  writeDirtyState,
  readTableCursors,
  writeTableCursors,
  compactNumberMap,
  compactMonthlyPlan,
  mergeByKey,
  getSyncWatermark,
  getWorkers,
  fetchWorkersDelta,
  saveAllWorkers,
  upsertWorkersDelta,
  deleteWorkersBatch,
  fetchAttendanceDelta,
  upsertAttendanceDelta,
  deleteAttendanceLogsBatch,
  fetchProductsDelta,
  saveProducts,
  upsertProductsDelta,
  deleteProductsBatch,
  fetchProductionLogsDelta,
  saveProductionLogs,
  upsertProductionLogsDelta,
  deleteProductionLogsBatch,
  fetchMonthlyPlanDelta,
  saveMonthlyPlan,
  fetchMonthlyTargetsDelta,
  saveMonthlyTargets,
  fetchMonthlyMetricsDelta,
  saveMonthlyMetrics,
  fetchImeiRecordsDelta,
  upsertImeiRecordsDelta,
  deleteImeiRecordsBatch,
  clearImeiRecordsByType,
  fetchQualityReportsDelta,
  saveQualityReports,
  getLocalStorageUsage,
  optimizeLocalStorage,
} from "./storage";
import {
  parseSystemExcelBackup,
  ParsedBackupBundle,
  readSheetSmart,
  pickField,
  toNum,
} from "./backupUtils";

function stableNumberMapEq(
  a?: Record<string, number> | null,
  b?: Record<string, number> | null
): boolean {
  const ca = compactNumberMap(a);
  const cb = compactNumberMap(b);
  const keysA = Object.keys(ca);
  const keysB = Object.keys(cb);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (ca[k] !== cb[k]) return false;
  }
  return true;
}

function isProductionLogSame(a: ProductionLog, b: ProductionLog): boolean {
  return (
    a.date === b.date &&
    a.shift === b.shift &&
    a.lineId === b.lineId &&
    a.productId === b.productId &&
    a.productGroup === b.productGroup &&
    Number(a.actualUnits || 0) === Number(b.actualUnits || 0) &&
    Number(a.workersCount || 0) === Number(b.workersCount || 0) &&
    Number(a.officialWorkers || 0) === Number(b.officialWorkers || 0) &&
    Number(a.seasonalWorkers || 0) === Number(b.seasonalWorkers || 0) &&
    Number(a.equivalentFactor || 1) === Number(b.equivalentFactor || 1) &&
    Number(a.equivalentProducts || 0) === Number(b.equivalentProducts || 0) &&
    Number(a.laborProductivityPercent || 0) === Number(b.laborProductivityPercent || 0) &&
    (a.technicianName || "") === (b.technicianName || "") &&
    Number(a.dailyPlan || 0) === Number(b.dailyPlan || 0) &&
    (a.delayedWeeklyQty ?? null) === (b.delayedWeeklyQty ?? null) &&
    stableNumberMapEq(a.hourlyActuals, b.hourlyActuals) &&
    stableNumberMapEq(a.hourlyWorkers, b.hourlyWorkers) &&
    stableNumberMapEq(a.hourlyOfficialWorkers, b.hourlyOfficialWorkers) &&
    stableNumberMapEq(a.hourlySeasonalWorkers, b.hourlySeasonalWorkers)
  );
}

type MonthlyPlanMap = Record<string, Record<string, Record<number, number>>>;

function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getCurrentHourSlot(slots: string[]): string {
  const now = new Date();
  const curMin = now.getHours() * 60 + now.getMinutes();
  for (const s of slots) {
    const r = parseSlotRange(s);
    if (r && curMin >= r.startMin && curMin < r.endMin) {
      return r.canonical;
    }
  }
  return slots[0] || "8h-9h";
}

function buildInitialMonthlyPlan(todayStr: string): MonthlyPlanMap {
  const [yStr, mStr, dStr] = todayStr.split("-");
  const ym = `${yStr}-${mStr}`;
  const todayDay = Math.max(1, parseInt(dStr, 10) || 1);
  const days: Record<number, number> = {};
  const daysBg: Record<number, number> = {};
  const daysRma: Record<number, number> = {};
  for (let d = 1; d <= 26; d++) {
    days[d] = d === todayDay ? 340 : 320;
    daysBg[d] = d === todayDay ? 400 : 380;
    daysRma[d] = d === todayDay ? 60 : 50;
  }
  return {
    [ym]: {
      "mln-01": days,
      "mln-11": { [todayDay]: 90 },
      "bg-01": daysBg,
      "rma-01": daysRma,
    },
  };
}

function buildInitialTargets(): Record<string, number> {
  const targets: Record<string, number> = {};
  for (let m = 1; m <= 12; m++) {
    targets[`2025-${m}`] = 105;
    targets[`2026-${m}`] = m >= 7 ? 121 : 110;
  }
  return targets;
}

function mergeUniqueStrings(a: string[], b: string[]): string[] {
  return Array.from(new Set([...a, ...b]));
}

function formatSupabaseError(err: any, fallback: string): string {
  const raw = String(err?.message || err || '');
  if (
    raw.includes('Could not find the table') ||
    raw.includes('PGRST205') ||
    raw.includes('schema cache') ||
    raw.includes('does not exist')
  ) {
    return 'Đã kết nối Supabase nhưng chưa tạo bảng! Hãy vào Supabase → SQL Editor, chạy file supabase_schema.sql rồi bấm Đồng bộ Cloud.';
  }
  return raw || fallback;
}

export function useAppLogic() {
  const todayStr = useMemo(() => getTodayDateString(), []);
  const todayDateObj = useMemo(() => new Date(), []);

  // Navigation & Global Filters
  const [activeTab, setActiveTab] = useState<string>("dashboard");
  const [dashboardSubTab, setDashboardSubTab] = useState<"standard" | "scrap-quality" | "charts">("standard");
  const [filterDivision, setFilterDivision] = useState<"ALL" | ProductGroup>("ALL");
  const [selectedYear, setSelectedYear] = useState<2025 | 2026>(
    todayDateObj.getFullYear() === 2025 ? 2025 : 2026
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(todayDateObj.getMonth() + 1);
  const [historyYear, setHistoryYear] = useState<2025 | 2026>(2026);
  const [laborViewMode, setLaborViewMode] = useState<"daily" | "weekly" | "monthly" | "yearly">("monthly");
  const [chartTimeDimension, setChartTimeDimension] = useState<"daily" | "weekly" | "monthly" | "yearly">("monthly");
  const [scrapQualityMonth, setScrapQualityMonth] = useState<number>(todayDateObj.getMonth() + 1);

  // Sticky header: luôn cố định ở đầu trang để thanh tab không bị nhảy khi cuộn
  const [isScrolled, setIsScrolled] = useState(false);
  const showHeader = true;

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 24);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Revenue lock modal state
  const [isRevenueVisible, setIsRevenueVisible] = useState(false);
  const [isPasswordInputVisible, setIsPasswordInputVisible] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [revenuePasswordError, setRevenuePasswordError] = useState("");

  // Cloud sync (Manual Sync Only — Zero Realtime, Delta Tracking)
  const [supabaseConfigured, setSupabaseConfigured] = useState<boolean>(() => isSupabaseConfigured);
  const [dirtyState, setDirtyState] = useState<DirtySyncState>(() => readDirtyState());
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() =>
    readLS<string | null>(LS_KEYS.LAST_SYNC_AT, null)
  );
  const [isInitialLoading, setIsInitialLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"synced" | "syncing" | "error" | "local" | "pending">(
    !isSupabaseConfigured
      ? "local"
      : readDirtyState().sections.length > 0
      ? "pending"
      : "synced"
  );
  const [syncMessage, setSyncMessage] = useState(() => {
    if (!isSupabaseConfigured) {
      return "Đang lưu cục bộ (Local Cache) — cấu hình Supabase để đồng bộ thủ công";
    }
    const dirty = readDirtyState();
    if (dirty.sections.length > 0) {
      return `Có ${dirty.sections.length} mục thay đổi chưa đẩy lên Supabase — Bấm nút Đồng bộ`;
    }
    const last = readLS<string | null>(LS_KEYS.LAST_SYNC_AT, null);
    return last
      ? `Chế độ Đồng bộ Thủ Công (Đã tắt Realtime) • Lần cuối: ${last}`
      : "Đã kết nối Supabase (Chế độ Đồng bộ Thủ Công — Bấm nút để tải)";
  });
  const [toastSuccess, setToastSuccess] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState(() => getLocalStorageUsage());

  // Hydration & Mount Guards để tuyệt đối không bật dirty / bắn query khi khởi tạo hoặc tải Cloud
  const hasMountedRef = useRef(false);
  const isHydratingRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const lastRefreshAttemptMsRef = useRef(0);
  const watermarkRpcSupportedRef = useRef(true);
  const tableCursorsRef = useRef<TableSyncCursors>(readTableCursors());
  const formDateRef = useRef<string>(todayStr);
  const formShiftRef = useRef<string>("Ca HC (08:00 - 17:00)");
  const [isSavingProductionCloud, setIsSavingProductionCloud] = useState(false);
  const [isSavingPlanCloud, setIsSavingPlanCloud] = useState(false);
  const planAutoPushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const planSkipAutoSyncRef = useRef(false);

  const showToastSuccess = useCallback((msg: string) => {
    setToastSuccess(msg);
    setStorageInfo(getLocalStorageUsage());
    setTimeout(() => {
      setToastSuccess((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const showToastError = useCallback((msg: string) => {
    setToastError(msg);
    setTimeout(() => {
      setToastError((prev) => (prev === msg ? null : prev));
    }, 5000);
  }, []);

  const markDirty = useCallback(
    (
      section: SyncSectionKey,
      patch?: Partial<Omit<DirtySyncState, "sections">>
    ) => {
      if (isHydratingRef.current) return;
      setDirtyState((prev) => {
        const next: DirtySyncState = {
          sections: prev.sections.includes(section) ? prev.sections : [...prev.sections, section],
          upsertedLogIds: patch?.upsertedLogIds
            ? mergeUniqueStrings(prev.upsertedLogIds, patch.upsertedLogIds)
            : prev.upsertedLogIds,
          deletedLogIds: patch?.deletedLogIds
            ? mergeUniqueStrings(prev.deletedLogIds, patch.deletedLogIds)
            : prev.deletedLogIds,
          upsertedWorkerIds: patch?.upsertedWorkerIds
            ? mergeUniqueStrings(prev.upsertedWorkerIds, patch.upsertedWorkerIds)
            : prev.upsertedWorkerIds,
          deletedWorkerIds: patch?.deletedWorkerIds
            ? mergeUniqueStrings(prev.deletedWorkerIds, patch.deletedWorkerIds)
            : prev.deletedWorkerIds,
          upsertedAttendanceIds: patch?.upsertedAttendanceIds
            ? mergeUniqueStrings(prev.upsertedAttendanceIds, patch.upsertedAttendanceIds)
            : prev.upsertedAttendanceIds,
          deletedAttendanceIds: patch?.deletedAttendanceIds
            ? mergeUniqueStrings(prev.deletedAttendanceIds, patch.deletedAttendanceIds)
            : prev.deletedAttendanceIds,
          upsertedProductIds: patch?.upsertedProductIds
            ? mergeUniqueStrings(prev.upsertedProductIds, patch.upsertedProductIds)
            : prev.upsertedProductIds,
          deletedProductIds: patch?.deletedProductIds
            ? mergeUniqueStrings(prev.deletedProductIds, patch.deletedProductIds)
            : prev.deletedProductIds,
          upsertedImeiKeys: patch?.upsertedImeiKeys
            ? mergeUniqueStrings(prev.upsertedImeiKeys, patch.upsertedImeiKeys)
            : prev.upsertedImeiKeys,
          deletedImeiKeys: patch?.deletedImeiKeys
            ? mergeUniqueStrings(prev.deletedImeiKeys, patch.deletedImeiKeys)
            : prev.deletedImeiKeys,
          clearedImeiTypes: patch?.clearedImeiTypes
            ? (mergeUniqueStrings(prev.clearedImeiTypes, patch.clearedImeiTypes) as ("declared" | "scanned")[])
            : prev.clearedImeiTypes,
        };
        writeDirtyState(next);
        if (isSupabaseConfigured) {
          setSyncStatus("pending");
          setSyncMessage(`Có ${next.sections.length} mục thay đổi chưa đồng bộ lên Supabase`);
        }
        return next;
      });
    },
    []
  );

  // Core Domain Datasets (Local-First)
  const [workers, setWorkers] = useState<Worker[]>(() =>
    readLS<Worker[]>(LS_KEYS.WORKERS, INITIAL_WORKERS)
  );
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceRecord[]>(() =>
    readLS<AttendanceRecord[]>(LS_KEYS.ATTENDANCE, [])
  );
  const [products, setProducts] = useState<ProductDefinition[]>(() =>
    deduplicateProductDefinitions(readLS<ProductDefinition[]>(LS_KEYS.PRODUCTS, SUNHOUSE_PRODUCTS))
  );
  const [productionLogs, setProductionLogs] = useState<ProductionLog[]>(() =>
    readLS<ProductionLog[]>(LS_KEYS.LOGS, INITIAL_PRODUCTION_LOGS)
  );
  const [monthlyPlan, setMonthlyPlan] = useState<MonthlyPlanMap>(() =>
    readLS<MonthlyPlanMap>(LS_KEYS.MONTHLY_PLAN, buildInitialMonthlyPlan(todayStr))
  );
  const [monthlyTargets, setMonthlyTargets] = useState<Record<string, number>>(() =>
    readLS<Record<string, number>>(LS_KEYS.MONTHLY_TARGETS, buildInitialTargets())
  );
  const [metrics2025, setMetrics2025] = useState<MonthlyMetric[]>(() =>
    readLS<MonthlyMetric[]>(LS_KEYS.METRICS_2025, HISTORICAL_2025)
  );
  const [metrics2026, setMetrics2026] = useState<MonthlyMetric[]>(() =>
    readLS<MonthlyMetric[]>(LS_KEYS.METRICS_2026, HISTORICAL_2026)
  );

  // Quality & Scrap Data
  const [monthlyScrap, setMonthlyScrap] = useState<MonthlyScrapReport[]>(() =>
    readLS<MonthlyScrapReport[]>(LS_KEYS.MONTHLY_SCRAP, MONTHLY_SCRAP_REPORT)
  );
  const [weeklyScrap, setWeeklyScrap] = useState<WeeklyScrapReport[]>(() =>
    readLS<WeeklyScrapReport[]>(LS_KEYS.WEEKLY_SCRAP, WEEKLY_SCRAP_REPORT)
  );
  const [monthlyDclrError, setMonthlyDclrError] = useState<MonthlyDclreErrorRate[]>(() =>
    readLS<MonthlyDclreErrorRate[]>(LS_KEYS.MONTHLY_DCLR_ERR, MONTHLY_DCLR_ERROR_RATE)
  );
  const [weeklyDclrError, setWeeklyDclrError] = useState<WeeklyDclreErrorRate[]>(() =>
    readLS<WeeklyDclreErrorRate[]>(LS_KEYS.WEEKLY_DCLR_ERR, WEEKLY_DCLR_ERROR_RATE)
  );

  // IMEI Data
  const [scannedImeis, setScannedImeis] = useState<ScannedImeiRecord[]>(() =>
    readLS<ScannedImeiRecord[]>(LS_KEYS.SCANNED_IMEIS, [])
  );
  const [declaredImeis, setDeclaredImeis] = useState<DeclaredImeiRecord[]>(() =>
    readLS<DeclaredImeiRecord[]>(LS_KEYS.DECLARED_IMEIS, [])
  );

  // =========================================================================
  // PURE LOCALSTORAGE PERSISTENCE (ZERO AUTO-NETWORK QUERIES)
  // =========================================================================
  const prevWorkersRef = useRef<Worker[]>(workers);
  const prevAttRef = useRef<AttendanceRecord[]>(attendanceLogs);

  useEffect(() => {
    hasMountedRef.current = true;
  }, []);

  useEffect(() => {
    writeLS(LS_KEYS.WORKERS, workers);
    if (hasMountedRef.current && !isHydratingRef.current && prevWorkersRef.current !== workers) {
      const prevMap = new Map<string, Worker>(prevWorkersRef.current.map((w) => [w.id, w]));
      const curIds = new Set(workers.map((w) => w.id));
      const deletedIds = prevWorkersRef.current.filter((w) => !curIds.has(w.id)).map((w) => w.id);
      const upsertedIds = workers
        .filter((w) => {
          const old = prevMap.get(w.id);
          return !old || JSON.stringify(old) !== JSON.stringify(w);
        })
        .map((w) => w.id);
      if (upsertedIds.length > 0 || deletedIds.length > 0) {
        markDirty("workers", { upsertedWorkerIds: upsertedIds, deletedWorkerIds: deletedIds });
      }
    }
    prevWorkersRef.current = workers;
    setStorageInfo(getLocalStorageUsage());
  }, [workers, markDirty]);

  useEffect(() => {
    writeLS(LS_KEYS.ATTENDANCE, attendanceLogs);
    if (hasMountedRef.current && !isHydratingRef.current && prevAttRef.current !== attendanceLogs) {
      const prevMap = new Map<string, AttendanceRecord>(prevAttRef.current.map((a) => [a.id, a]));
      const curIds = new Set(attendanceLogs.map((a) => a.id));
      const deletedIds = prevAttRef.current.filter((a) => !curIds.has(a.id)).map((a) => a.id);
      const upsertedIds = attendanceLogs
        .filter((a) => {
          const old = prevMap.get(a.id);
          return !old || JSON.stringify(old) !== JSON.stringify(a);
        })
        .map((a) => a.id);
      if (upsertedIds.length > 0 || deletedIds.length > 0) {
        markDirty("attendance", { upsertedAttendanceIds: upsertedIds, deletedAttendanceIds: deletedIds });
      }
    }
    prevAttRef.current = attendanceLogs;
    setStorageInfo(getLocalStorageUsage());
  }, [attendanceLogs, markDirty]);

  const productsRef = useRef<ProductDefinition[]>(products);
  useEffect(() => {
    productsRef.current = products;
    writeLS(LS_KEYS.PRODUCTS, products);
    setStorageInfo(getLocalStorageUsage());
  }, [products]);

  const logsRef = useRef<ProductionLog[]>(productionLogs);
  useEffect(() => {
    logsRef.current = productionLogs;
    writeLS(LS_KEYS.LOGS, productionLogs);
    setStorageInfo(getLocalStorageUsage());
  }, [productionLogs]);

  const prevPlanRef = useRef(monthlyPlan);
  useEffect(() => {
    return () => {
      if (planAutoPushTimerRef.current) {
        clearTimeout(planAutoPushTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const compacted = compactMonthlyPlan(monthlyPlan);
    writeLS(LS_KEYS.MONTHLY_PLAN, compacted);
    if (hasMountedRef.current && !isHydratingRef.current && prevPlanRef.current !== monthlyPlan) {
      if (planSkipAutoSyncRef.current) {
        planSkipAutoSyncRef.current = false;
      } else {
        markDirty("plan");
        if (isSupabaseConfigured) {
          if (planAutoPushTimerRef.current) {
            clearTimeout(planAutoPushTimerRef.current);
          }
          planAutoPushTimerRef.current = setTimeout(async () => {
            try {
              setIsSavingPlanCloud(true);
              await saveMonthlyPlan(compacted);
              const nowIso = new Date().toISOString();
              tableCursorsRef.current = { ...tableCursorsRef.current, plan: nowIso };
              writeTableCursors(tableCursorsRef.current);
              setDirtyState((prevDirty) => {
                const remaining = prevDirty.sections.filter((s) => s !== "plan");
                const nextDirty: DirtySyncState = { ...prevDirty, sections: remaining };
                writeDirtyState(nextDirty);
                setSyncStatus(remaining.length === 0 ? "synced" : "pending");
                return nextDirty;
              });
              const nowLabel = new Date().toLocaleTimeString("vi-VN");
              setLastSyncAt(nowLabel);
              writeLS(LS_KEYS.LAST_SYNC_AT, nowLabel);
              setSyncMessage(`Đã tự động lưu KHSX Tháng lên Supabase lúc ${nowLabel}`);
            } catch (err: any) {
              console.warn("Auto-sync monthlyPlan failed:", err);
            } finally {
              setIsSavingPlanCloud(false);
            }
          }, 1500);
        }
      }
    }
    prevPlanRef.current = monthlyPlan;
    setStorageInfo(getLocalStorageUsage());
  }, [monthlyPlan, markDirty]);

  const prevTargetsRef = useRef(monthlyTargets);
  useEffect(() => {
    writeLS(LS_KEYS.MONTHLY_TARGETS, monthlyTargets);
    if (hasMountedRef.current && !isHydratingRef.current && prevTargetsRef.current !== monthlyTargets) {
      markDirty("targets");
    }
    prevTargetsRef.current = monthlyTargets;
  }, [monthlyTargets, markDirty]);

  const prevM25Ref = useRef(metrics2025);
  useEffect(() => {
    writeLS(LS_KEYS.METRICS_2025, metrics2025);
    if (hasMountedRef.current && !isHydratingRef.current && prevM25Ref.current !== metrics2025) {
      markDirty("metrics2025");
    }
    prevM25Ref.current = metrics2025;
  }, [metrics2025, markDirty]);

  const prevM26Ref = useRef(metrics2026);
  useEffect(() => {
    writeLS(LS_KEYS.METRICS_2026, metrics2026);
    if (hasMountedRef.current && !isHydratingRef.current && prevM26Ref.current !== metrics2026) {
      markDirty("metrics2026");
    }
    prevM26Ref.current = metrics2026;
  }, [metrics2026, markDirty]);

  useEffect(() => {
    writeLS(LS_KEYS.MONTHLY_SCRAP, monthlyScrap);
  }, [monthlyScrap]);

  useEffect(() => {
    writeLS(LS_KEYS.WEEKLY_SCRAP, weeklyScrap);
  }, [weeklyScrap]);

  useEffect(() => {
    writeLS(LS_KEYS.MONTHLY_DCLR_ERR, monthlyDclrError);
  }, [monthlyDclrError]);

  useEffect(() => {
    writeLS(LS_KEYS.WEEKLY_DCLR_ERR, weeklyDclrError);
  }, [weeklyDclrError]);

  const scannedImeisRef = useRef<ScannedImeiRecord[]>(scannedImeis);
  useEffect(() => {
    scannedImeisRef.current = scannedImeis;
    writeLS(LS_KEYS.SCANNED_IMEIS, scannedImeis);
  }, [scannedImeis]);

  const declaredImeisRef = useRef<DeclaredImeiRecord[]>(declaredImeis);
  useEffect(() => {
    declaredImeisRef.current = declaredImeis;
    writeLS(LS_KEYS.DECLARED_IMEIS, declaredImeis);
  }, [declaredImeis]);

  // =========================================================================
  // MANUAL SUPABASE SYNC HANDLERS (DELTA PUSH + SELECTIVE PULL)
  // =========================================================================

  const fetchWorkers = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const dbWorkers = await getWorkers();
      if (dbWorkers && dbWorkers.length > 0) {
        isHydratingRef.current = true;
        setWorkers(dbWorkers);
        prevWorkersRef.current = dbWorkers;
        setTimeout(() => {
          isHydratingRef.current = false;
        }, 0);
      }
    } catch (err: any) {
      console.warn("fetchWorkers error:", err);
      showToastError(err?.message || "Lỗi tải danh sách nhân sự từ Supabase");
    }
  }, [showToastError]);

  // Chỉ đẩy các phần đã thay đổi (Delta Sync) để tối ưu tối đa Log Query & Egress
  const pushDirtyToSupabaseInternal = useCallback(
    async (dirty: DirtySyncState): Promise<number> => {
      if (!isSupabaseConfigured) {
        throw new Error("Chưa cấu hình biến môi trường VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.");
      }
      if (dirty.sections.length === 0) return 0;

      const tasks: Promise<void>[] = [];
      let opsCount = 0;

      if (dirty.sections.includes("workers")) {
        if (dirty.deletedWorkerIds.length > 0) {
          await deleteWorkersBatch(dirty.deletedWorkerIds);
          opsCount++;
        }
        const toUpsert =
          dirty.upsertedWorkerIds.length > 0
            ? workers.filter((w) => dirty.upsertedWorkerIds.includes(w.id))
            : workers;
        if (toUpsert.length > 0) {
          await upsertWorkersDelta(toUpsert);
          opsCount++;
        }
      }

      if (dirty.sections.includes("attendance")) {
        if (dirty.deletedAttendanceIds.length > 0) {
          tasks.push(deleteAttendanceLogsBatch(dirty.deletedAttendanceIds));
          opsCount++;
        }
        const toUpsert =
          dirty.upsertedAttendanceIds.length > 0
            ? attendanceLogs.filter((a) => dirty.upsertedAttendanceIds.includes(a.id))
            : attendanceLogs;
        if (toUpsert.length > 0) {
          tasks.push(upsertAttendanceDelta(toUpsert, workers));
          opsCount++;
        }
      }

      if (dirty.sections.includes("products")) {
        if (dirty.deletedProductIds.length > 0) {
          tasks.push(deleteProductsBatch(dirty.deletedProductIds));
          opsCount++;
        }
        const toUpsert =
          dirty.upsertedProductIds.length > 0
            ? products.filter((p) => dirty.upsertedProductIds.includes(p.id))
            : products;
        if (toUpsert.length > 0) {
          tasks.push(upsertProductsDelta(toUpsert));
          opsCount++;
        }
      }

      if (dirty.sections.includes("logs")) {
        if (dirty.deletedLogIds.length > 0) {
          tasks.push(deleteProductionLogsBatch(dirty.deletedLogIds));
          opsCount++;
        }
        const toUpsert =
          dirty.upsertedLogIds.length > 0
            ? productionLogs.filter((l) => dirty.upsertedLogIds.includes(l.id))
            : productionLogs;
        if (toUpsert.length > 0) {
          tasks.push(upsertProductionLogsDelta(toUpsert));
          opsCount++;
        }
      }

      if (dirty.sections.includes("plan")) {
        tasks.push(saveMonthlyPlan(monthlyPlan));
        opsCount++;
      }

      if (dirty.sections.includes("targets")) {
        tasks.push(saveMonthlyTargets(monthlyTargets));
        opsCount++;
      }

      if (dirty.sections.includes("metrics2025")) {
        tasks.push(saveMonthlyMetrics(2025, metrics2025));
        opsCount++;
      }

      if (dirty.sections.includes("metrics2026")) {
        tasks.push(saveMonthlyMetrics(2026, metrics2026));
        opsCount++;
      }

      if (dirty.sections.includes("imeis")) {
        for (const t of dirty.clearedImeiTypes) {
          tasks.push(clearImeiRecordsByType(t));
          opsCount++;
        }
        if (dirty.deletedImeiKeys.length > 0) {
          tasks.push(deleteImeiRecordsBatch(dirty.deletedImeiKeys));
          opsCount++;
        }
        if (dirty.upsertedImeiKeys.length > 0) {
          const declSet = new Set(
            dirty.upsertedImeiKeys.filter((k) => k.startsWith("decl:")).map((k) => k.slice(5))
          );
          const scanSet = new Set(
            dirty.upsertedImeiKeys.filter((k) => k.startsWith("scan:")).map((k) => k.slice(5))
          );
          const declRows = declaredImeis.filter((d) => declSet.has(d.imei));
          const scanRows = scannedImeis.filter((s) => scanSet.has(s.id));
          if (declRows.length > 0 || scanRows.length > 0) {
            tasks.push(upsertImeiRecordsDelta(declRows, scanRows));
            opsCount++;
          }
        } else if (
          dirty.clearedImeiTypes.length === 0 &&
          dirty.deletedImeiKeys.length === 0 &&
          (declaredImeis.length > 0 || scannedImeis.length > 0)
        ) {
          tasks.push(upsertImeiRecordsDelta(declaredImeis, scannedImeis));
          opsCount++;
        }
      }

      if (dirty.sections.includes("quality")) {
        tasks.push(
          saveQualityReports({
            monthlyScrap,
            weeklyScrap,
            monthlyDclrError,
            weeklyDclrError,
          })
        );
        opsCount++;
      }

      await Promise.all(tasks);
      setDirtyState(EMPTY_DIRTY_STATE);
      writeDirtyState(EMPTY_DIRTY_STATE);
      return opsCount;
    },
    [
      workers,
      attendanceLogs,
      products,
      productionLogs,
      monthlyPlan,
      monthlyTargets,
      metrics2025,
      metrics2026,
      declaredImeis,
      scannedImeis,
      monthlyScrap,
      weeklyScrap,
      monthlyDclrError,
      weeklyDclrError,
    ]
  );

  // Tải dữ liệu mới nhất từ Cloud (Tối ưu Free Tier: kiểm tra 1-query Watermark + chỉ tải bảng & dòng thay đổi)
  const refreshFromCloud = useCallback(
    async (silent = false, forceFull = false) => {
      if (!isSupabaseConfigured) {
        setSyncStatus("local");
        setSyncMessage("Đang chạy offline (Local Cache) — chưa cấu hình Supabase");
        if (!silent) {
          showToastSuccess("Đang chạy chế độ Local Cache (chưa cấu hình Supabase).");
        }
        return false;
      }

      if (syncInFlightRef.current) {
        if (!silent) showToastSuccess("Đang đồng bộ với Supabase, vui lòng đợi...");
        return false;
      }

      const nowMs = Date.now();
      if (!forceFull && !silent && nowMs - lastRefreshAttemptMsRef.current < 3000) {
        showToastSuccess("Dữ liệu vừa được kiểm tra — chưa có thay đổi mới.");
        return true;
      }
      lastRefreshAttemptMsRef.current = nowMs;
      syncInFlightRef.current = true;

      setSyncStatus("syncing");
      setIsInitialLoading(true);
      try {
        const cursors: TableSyncCursors = forceFull
          ? { ...EMPTY_TABLE_CURSORS }
          : { ...tableCursorsRef.current };

        type FetchPlanMode = "skip" | "delta" | "full";
        const modes: Record<SyncSectionKey, FetchPlanMode> = {
          workers: "full",
          attendance: "full",
          products: "full",
          logs: "full",
          plan: "full",
          targets: "full",
          metrics2025: "full",
          metrics2026: "full",
          imeis: "full",
          quality: "full",
        };

        let wmData: SyncWatermarkMap | null = null;
        if (!forceFull && watermarkRpcSupportedRef.current) {
          const wmRes = await getSyncWatermark();
          if (wmRes.supported && wmRes.data) {
            wmData = wmRes.data;
            const decideMode = (
              sec: SyncSectionKey,
              localCount: number | null
            ): FetchPlanMode => {
              const cur = cursors[sec];
              const srv = wmData?.[sec];
              if (!cur) return "full";
              if (!srv) return "delta";
              if (localCount !== null && typeof srv.cnt === "number") {
                if (srv.cnt < localCount) return "full"; // Có dòng bị xóa ở máy khác -> kéo lại bảng để đồng nhất
                if (srv.cnt === 0 && localCount === 0) return "skip";
              }
              if (!srv.max_at) return "skip";
              const srvMs = Date.parse(srv.max_at);
              const curMs = Date.parse(cur);
              if (Number.isFinite(srvMs) && Number.isFinite(curMs) && srvMs > curMs) {
                return "delta";
              }
              if (localCount !== null && typeof srv.cnt === "number" && srv.cnt > localCount) {
                return "delta";
              }
              return "skip";
            };

            modes.workers = decideMode("workers", prevWorkersRef.current.length);
            modes.attendance = decideMode("attendance", prevAttRef.current.length);
            modes.products = decideMode("products", productsRef.current.length);
            modes.logs = decideMode("logs", logsRef.current.length);
            modes.imeis = decideMode(
              "imeis",
              declaredImeisRef.current.length + scannedImeisRef.current.length
            );
            modes.plan = decideMode("plan", null);
            modes.targets = decideMode("targets", null);
            modes.metrics2026 = decideMode("metrics2026", null);
            modes.quality = decideMode("quality", null);
            modes.metrics2025 =
              prevM25Ref.current.length > 0 && cursors.metrics2025
                ? decideMode("metrics2025", null)
                : "full";
          } else {
            watermarkRpcSupportedRef.current = false;
          }
        }

        // Fallback khi DB chưa tạo hàm RPC get_sync_watermark: vẫn chạy Delta (.gt updated_at) nếu đã có cursor
        if (!forceFull && !wmData) {
          const toDeltaIfCursor = (sec: SyncSectionKey): FetchPlanMode =>
            cursors[sec] ? "delta" : "full";
          modes.workers = toDeltaIfCursor("workers");
          modes.attendance = toDeltaIfCursor("attendance");
          modes.products = toDeltaIfCursor("products");
          modes.logs = toDeltaIfCursor("logs");
          modes.plan = toDeltaIfCursor("plan");
          modes.targets = toDeltaIfCursor("targets");
          modes.metrics2026 = toDeltaIfCursor("metrics2026");
          modes.imeis = toDeltaIfCursor("imeis");
          modes.quality = toDeltaIfCursor("quality");
          // Lịch sử 2025 cố định -> bỏ qua truy vấn nếu máy đã lưu sẵn
          modes.metrics2025 =
            prevM25Ref.current.length > 0 && cursors.metrics2025 ? "skip" : "full";
        }

        const sectionsToFetch = (Object.keys(modes) as SyncSectionKey[]).filter(
          (k) => modes[k] !== "skip"
        );

        if (sectionsToFetch.length === 0) {
          const nowLabel = new Date().toLocaleTimeString("vi-VN");
          setLastSyncAt(nowLabel);
          writeLS(LS_KEYS.LAST_SYNC_AT, nowLabel);
          if (dirtyState.sections.length === 0) {
            setSyncStatus("synced");
          } else {
            setSyncStatus("pending");
          }
          setSyncMessage(`Đã kiểm tra Cloud lúc ${nowLabel} — dữ liệu mới nhất (0 KB Egress)`);
          if (!silent) {
            showToastSuccess(`Dữ liệu đã ở bản mới nhất (${nowLabel} • tiết kiệm 100% Egress)`);
          }
          return true;
        }

        const getSince = (sec: SyncSectionKey) =>
          modes[sec] === "delta" ? cursors[sec] : null;

        const [
          resWorkers,
          resAtt,
          resProds,
          resLogs,
          resPlan,
          resTargets,
          resM25,
          resM26,
          resImeis,
          resQuality,
        ] = await Promise.all([
          modes.workers === "skip" ? Promise.resolve(null) : fetchWorkersDelta(getSince("workers")),
          modes.attendance === "skip" ? Promise.resolve(null) : fetchAttendanceDelta(getSince("attendance")),
          modes.products === "skip" ? Promise.resolve(null) : fetchProductsDelta(getSince("products")),
          modes.logs === "skip" ? Promise.resolve(null) : fetchProductionLogsDelta(getSince("logs")),
          modes.plan === "skip" ? Promise.resolve(null) : fetchMonthlyPlanDelta(getSince("plan")),
          modes.targets === "skip" ? Promise.resolve(null) : fetchMonthlyTargetsDelta(getSince("targets")),
          modes.metrics2025 === "skip" ? Promise.resolve(null) : fetchMonthlyMetricsDelta(2025, getSince("metrics2025")),
          modes.metrics2026 === "skip" ? Promise.resolve(null) : fetchMonthlyMetricsDelta(2026, getSince("metrics2026")),
          modes.imeis === "skip" ? Promise.resolve(null) : fetchImeiRecordsDelta(getSince("imeis")),
          modes.quality === "skip" ? Promise.resolve(null) : fetchQualityReportsDelta(getSince("quality")),
        ]);

        const nextCursors: TableSyncCursors = { ...cursors };
        const nowIsoFallback = new Date().toISOString();
        const pulledSections = new Set<SyncSectionKey>();
        let updatedRowCount = 0;

        isHydratingRef.current = true;

        // 1. Workers
        if (resWorkers) {
          if (modes.workers === "full") {
            if (resWorkers.items && resWorkers.items.length > 0) {
              prevWorkersRef.current = resWorkers.items;
              setWorkers(resWorkers.items);
              updatedRowCount += resWorkers.items.length;
              pulledSections.add("workers");
            }
          } else if (resWorkers.items && resWorkers.items.length > 0) {
            const merged = mergeByKey(prevWorkersRef.current, resWorkers.items, (w) => w.id);
            prevWorkersRef.current = merged;
            setWorkers(merged);
            updatedRowCount += resWorkers.items.length;
            pulledSections.add("workers");
          }
          nextCursors.workers = resWorkers.maxUpdatedAt || wmData?.workers?.max_at || nextCursors.workers || nowIsoFallback;
        }

        // 2. Attendance
        if (resAtt) {
          if (modes.attendance === "full") {
            if (resAtt.items) {
              prevAttRef.current = resAtt.items;
              setAttendanceLogs(resAtt.items);
              updatedRowCount += resAtt.items.length;
              pulledSections.add("attendance");
            }
          } else if (resAtt.items && resAtt.items.length > 0) {
            const merged = mergeByKey(prevAttRef.current, resAtt.items, (a) => a.id).sort((a, b) =>
              b.date.localeCompare(a.date)
            );
            prevAttRef.current = merged;
            setAttendanceLogs(merged);
            updatedRowCount += resAtt.items.length;
            pulledSections.add("attendance");
          }
          nextCursors.attendance = resAtt.maxUpdatedAt || wmData?.attendance?.max_at || nextCursors.attendance || nowIsoFallback;
        }

        // 3. Products
        let latestProducts = productsRef.current;
        if (resProds) {
          if (modes.products === "full") {
            if (resProds.items && resProds.items.length > 0) {
              latestProducts = deduplicateProductDefinitions(resProds.items);
              setProducts(latestProducts);
              updatedRowCount += resProds.items.length;
              pulledSections.add("products");
            }
          } else if (resProds.items && resProds.items.length > 0) {
            latestProducts = deduplicateProductDefinitions(
              mergeByKey(productsRef.current, resProds.items, (p) => p.id)
            );
            setProducts(latestProducts);
            updatedRowCount += resProds.items.length;
            pulledSections.add("products");
          }
          nextCursors.products = resProds.maxUpdatedAt || wmData?.products?.max_at || nextCursors.products || nowIsoFallback;
        }

        // 4. Monthly Plan (parse before refreshing LoggingTab form)
        let latestPlan = prevPlanRef.current;
        if (resPlan) {
          if (resPlan.data) {
            latestPlan = resPlan.data;
            prevPlanRef.current = resPlan.data;
            setMonthlyPlan(resPlan.data);
            updatedRowCount += 1;
            pulledSections.add("plan");
          }
          nextCursors.plan = resPlan.maxUpdatedAt || wmData?.plan?.max_at || nextCursors.plan || nowIsoFallback;
        }

        // 5. Production Logs + cập nhật in-place bảng nhập ca đang mở (liên kết tự động KHSX Tháng)
        let finalLogs: ProductionLog[] | null = null;
        if (resLogs) {
          if (modes.logs === "full") {
            if (resLogs.items.length > 0 || (wmData?.logs?.cnt === 0 && cursors.logs !== null)) {
              finalLogs = resLogs.items;
              updatedRowCount += resLogs.items.length;
              pulledSections.add("logs");
            }
          } else if (resLogs.items.length > 0) {
            finalLogs = mergeByKey(logsRef.current, resLogs.items, (l) => l.id).sort((a, b) =>
              b.date.localeCompare(a.date)
            );
            updatedRowCount += resLogs.items.length;
            pulledSections.add("logs");
          }

          if (finalLogs) {
            logsRef.current = finalLogs;
            setProductionLogs(finalLogs);
          }
          nextCursors.logs = resLogs.maxUpdatedAt || wmData?.logs?.max_at || nextCursors.logs || nowIsoFallback;
        }

        if (finalLogs || pulledSections.has("plan") || pulledSections.has("products")) {
          const activeLogs = finalLogs || logsRef.current;
          const curDate = formDateRef.current;
          const curShift = formShiftRef.current;
          const dayLogs = activeLogs.filter(
            (l) => l.date === curDate && (!curShift || l.shift === curShift)
          );

          if (finalLogs) {
            setFormModelItems(
              buildFormItemsFromLogsAndPlan({
                dateStr: curDate,
                shift: curShift,
                productionLogs: activeLogs,
                monthlyPlan: latestPlan,
                products: latestProducts,
              })
            );

            if (dayLogs.length > 0) {
              const extraSlots: string[] = [];
              dayLogs.forEach((l) => {
                if (l.hourlyActuals) Object.keys(l.hourlyActuals).forEach((s) => extraSlots.push(s));
                if (l.hourlyWorkers) Object.keys(l.hourlyWorkers).forEach((s) => extraSlots.push(s));
                if (l.hourlyOfficialWorkers) Object.keys(l.hourlyOfficialWorkers).forEach((s) => extraSlots.push(s));
                if (l.hourlySeasonalWorkers) Object.keys(l.hourlySeasonalWorkers).forEach((s) => extraSlots.push(s));
              });
              if (extraSlots.length > 0) {
                setFormSlots(deduplicateAndSortSlots([...EXCEL_STANDARD_SLOTS, ...extraSlots]));
              }
            }

            const roMaps = extractGroupWorkerMaps(activeLogs, curDate, "MLN", curShift);
            const rmaMaps = extractGroupWorkerMaps(activeLogs, curDate, "RMA", curShift);
            const bgMaps = extractGroupWorkerMaps(activeLogs, curDate, "BG", curShift);

            setFormOfficialWorkersRO(roMaps.official);
            setFormSeasonalWorkersRO(roMaps.seasonal);
            setFormHourlyWorkersRO(roMaps.total);
            setFormOfficialWorkersRMA(rmaMaps.official);
            setFormSeasonalWorkersRMA(rmaMaps.seasonal);
            setFormHourlyWorkersRMA(rmaMaps.total);
            setFormOfficialWorkersBG(bgMaps.official);
            setFormSeasonalWorkersBG(bgMaps.seasonal);
            setFormHourlyWorkersBG(bgMaps.total);
          } else {
            setFormModelItems((prev) =>
              mergePlanIntoFormItems({
                prevItems: prev,
                dateStr: curDate,
                monthlyPlan: latestPlan,
                productionLogs: activeLogs,
                products: latestProducts,
                removedProductIds: removedProductIdsRef.current,
              })
            );
          }
        }

        // 6. Monthly Targets
        if (resTargets) {
          if (resTargets.data) {
            prevTargetsRef.current = resTargets.data;
            setMonthlyTargets(resTargets.data);
            updatedRowCount += 1;
            pulledSections.add("targets");
          }
          nextCursors.targets = resTargets.maxUpdatedAt || wmData?.targets?.max_at || nextCursors.targets || nowIsoFallback;
        }

        // 7. Metrics 2025 & 2026
        if (resM25) {
          if (resM25.data && resM25.data.length > 0) {
            prevM25Ref.current = resM25.data;
            setMetrics2025(resM25.data);
            updatedRowCount += 1;
            pulledSections.add("metrics2025");
          }
          nextCursors.metrics2025 = resM25.maxUpdatedAt || wmData?.metrics2025?.max_at || nextCursors.metrics2025 || nowIsoFallback;
        }
        if (resM26) {
          if (resM26.data && resM26.data.length > 0) {
            prevM26Ref.current = resM26.data;
            setMetrics2026(resM26.data);
            updatedRowCount += 1;
            pulledSections.add("metrics2026");
          }
          nextCursors.metrics2026 = resM26.maxUpdatedAt || wmData?.metrics2026?.max_at || nextCursors.metrics2026 || nowIsoFallback;
        }

        // 8. IMEIs
        if (resImeis && !resImeis.skipped) {
          if (modes.imeis === "full") {
            setDeclaredImeis(resImeis.declared);
            setScannedImeis(resImeis.scanned);
            declaredImeisRef.current = resImeis.declared;
            scannedImeisRef.current = resImeis.scanned;
            updatedRowCount += resImeis.declared.length + resImeis.scanned.length;
            pulledSections.add("imeis");
          } else if (resImeis.declared.length > 0 || resImeis.scanned.length > 0) {
            const nextDeclared = mergeByKey(
              declaredImeisRef.current,
              resImeis.declared,
              (d) => d.imei
            );
            const nextScanned = mergeByKey(
              scannedImeisRef.current,
              resImeis.scanned,
              (s) => s.id
            );
            declaredImeisRef.current = nextDeclared;
            scannedImeisRef.current = nextScanned;
            setDeclaredImeis(nextDeclared);
            setScannedImeis(nextScanned);
            updatedRowCount += resImeis.declared.length + resImeis.scanned.length;
            pulledSections.add("imeis");
          }
          nextCursors.imeis = resImeis.maxUpdatedAt || wmData?.imeis?.max_at || nextCursors.imeis || nowIsoFallback;
        }

        // 9. Quality Reports
        if (resQuality) {
          if (resQuality.bundle) {
            if (resQuality.bundle.monthlyScrap.length > 0) setMonthlyScrap(resQuality.bundle.monthlyScrap);
            if (resQuality.bundle.weeklyScrap.length > 0) setWeeklyScrap(resQuality.bundle.weeklyScrap);
            if (resQuality.bundle.monthlyDclrError.length > 0) setMonthlyDclrError(resQuality.bundle.monthlyDclrError);
            if (resQuality.bundle.weeklyDclrError.length > 0) setWeeklyDclrError(resQuality.bundle.weeklyDclrError);
            updatedRowCount += 1;
            pulledSections.add("quality");
          }
          nextCursors.quality = resQuality.maxUpdatedAt || wmData?.quality?.max_at || nextCursors.quality || nowIsoFallback;
        }

        tableCursorsRef.current = nextCursors;
        writeTableCursors(nextCursors);

        if (forceFull) {
          setDirtyState(EMPTY_DIRTY_STATE);
          writeDirtyState(EMPTY_DIRTY_STATE);
          setSyncStatus("synced");
        } else {
          const remaining = dirtyState.sections.filter((s) => !pulledSections.has(s));
          if (remaining.length !== dirtyState.sections.length) {
            const cleanedDirty: DirtySyncState = {
              ...dirtyState,
              sections: remaining,
              ...(pulledSections.has("logs") ? { upsertedLogIds: [], deletedLogIds: [] } : {}),
              ...(pulledSections.has("workers") ? { upsertedWorkerIds: [], deletedWorkerIds: [] } : {}),
              ...(pulledSections.has("attendance") ? { upsertedAttendanceIds: [], deletedAttendanceIds: [] } : {}),
              ...(pulledSections.has("products") ? { upsertedProductIds: [], deletedProductIds: [] } : {}),
              ...(pulledSections.has("imeis") ? { upsertedImeiKeys: [], deletedImeiKeys: [], clearedImeiTypes: [] } : {}),
            };
            setDirtyState(cleanedDirty);
            writeDirtyState(cleanedDirty);
            setSyncStatus(remaining.length === 0 ? "synced" : "pending");
          } else {
            setSyncStatus(dirtyState.sections.length === 0 ? "synced" : "pending");
          }
        }

        const nowLabel = new Date().toLocaleTimeString("vi-VN");
        setLastSyncAt(nowLabel);
        writeLS(LS_KEYS.LAST_SYNC_AT, nowLabel);
        setSyncMessage(
          updatedRowCount > 0
            ? `Đã kéo ${updatedRowCount} dòng mới (${sectionsToFetch.length} bảng) lúc ${nowLabel}`
            : `Đã đồng bộ Cloud lúc ${nowLabel} (Dữ liệu mới nhất)`
        );

        setTimeout(() => {
          isHydratingRef.current = false;
        }, 50);

        if (!silent) {
          showToastSuccess(
            updatedRowCount > 0
              ? `Đã kéo ${updatedRowCount} dòng mới nhất từ Supabase (${nowLabel})`
              : `Dữ liệu trên máy đã khớp mới nhất với Supabase (${nowLabel})`
          );
        }
        return true;
      } catch (e: any) {
        isHydratingRef.current = false;
        const friendly = formatSupabaseError(e, "Lỗi tải dữ liệu từ Supabase");
        setSyncStatus("error");
        setSyncMessage(friendly);
        showToastError(friendly);
        return false;
      } finally {
        syncInFlightRef.current = false;
        setIsInitialLoading(false);
      }
    },
    [dirtyState, showToastError, showToastSuccess]
  );

  // Đồng bộ riêng phần Nhân sự & Điểm danh (không tải lại 8 bảng còn lại)
  const refreshPersonnelFromCloud = useCallback(async () => {
    if (!isSupabaseConfigured) {
      showToastSuccess("Đang chạy chế độ Local Cache (chưa cấu hình Supabase).");
      return;
    }
    try {
      const wCursor = tableCursorsRef.current.workers;
      const aCursor = tableCursorsRef.current.attendance;
      const [resW, resA] = await Promise.all([
        fetchWorkersDelta(wCursor),
        fetchAttendanceDelta(aCursor),
      ]);
      isHydratingRef.current = true;
      if (resW.items && resW.items.length > 0) {
        const mergedW = wCursor
          ? mergeByKey(prevWorkersRef.current, resW.items, (w) => w.id)
          : resW.items;
        prevWorkersRef.current = mergedW;
        setWorkers(mergedW);
      }
      if (resA.items && resA.items.length > 0) {
        const mergedA = aCursor
          ? mergeByKey(prevAttRef.current, resA.items, (a) => a.id).sort((a, b) =>
              b.date.localeCompare(a.date)
            )
          : resA.items;
        prevAttRef.current = mergedA;
        setAttendanceLogs(mergedA);
      }
      const nextCursors: TableSyncCursors = {
        ...tableCursorsRef.current,
        workers: resW.maxUpdatedAt || wCursor || new Date().toISOString(),
        attendance: resA.maxUpdatedAt || aCursor || new Date().toISOString(),
      };
      tableCursorsRef.current = nextCursors;
      writeTableCursors(nextCursors);
      setTimeout(() => {
        isHydratingRef.current = false;
      }, 50);
    } catch (e: any) {
      isHydratingRef.current = false;
      showToastError(formatSupabaseError(e, "Lỗi tải nhân sự & điểm danh từ Supabase"));
    }
  }, [showToastError, showToastSuccess]);

  // Khởi tạo cấu hình runtime từ /api/supabase-config (nếu chưa có trong Vite env) và chỉ tải Cloud 1 lần nếu là máy mới
  useEffect(() => {
    let active = true;
    (async () => {
      const configured = isSupabaseConfigured ? true : await initRuntimeSupabaseConfig();
      if (!active) return;
      setSupabaseConfigured(configured);
      if (configured) {
        const hasSyncedBefore = Boolean(readLS<string | null>(LS_KEYS.LAST_SYNC_AT, null));
        if (!hasSyncedBefore && dirtyState.sections.length === 0) {
          refreshFromCloud(true);
        } else if (dirtyState.sections.length > 0) {
          setSyncStatus("pending");
          setSyncMessage(`Có ${dirtyState.sections.length} mục thay đổi chưa đẩy lên Supabase — Bấm nút Đồng bộ`);
        } else {
          setSyncStatus("synced");
          const last = readLS<string | null>(LS_KEYS.LAST_SYNC_AT, null);
          setSyncMessage(
            last
              ? `Chế độ Đồng bộ Thủ Công (Đã tắt Realtime) • Lần cuối: ${last}`
              : "Đã kết nối Supabase (Chế độ Đồng bộ Thủ Công — Bấm nút để tải)"
          );
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Đẩy chỉ các mục đã sửa (Delta Push) — tiết kiệm tối đa Egress & Query
  const pushDirtyToSupabase = useCallback(async () => {
    if (!isSupabaseConfigured) {
      showToastSuccess("Chưa cấu hình Supabase — toàn bộ dữ liệu đã lưu an toàn trong Local Cache.");
      return;
    }
    if (dirtyState.sections.length === 0) {
      showToastSuccess("Không có thay đổi mới nào cần đẩy lên Supabase.");
      return;
    }
    setSyncStatus("syncing");
    try {
      const pushedSections = dirtyState.sections.length;
      const ops = await pushDirtyToSupabaseInternal(dirtyState);
      const nowLabel = new Date().toLocaleTimeString("vi-VN");
      setLastSyncAt(nowLabel);
      writeLS(LS_KEYS.LAST_SYNC_AT, nowLabel);
      setSyncStatus("synced");
      setSyncMessage(`Đã đẩy ${pushedSections} mục thay đổi (${ops} batch query) lúc ${nowLabel}`);
      showToastSuccess(`Đã đẩy ${pushedSections} mục thay đổi lên Supabase (${ops} query)!`);
    } catch (e: any) {
      const friendly = formatSupabaseError(e, "Lỗi đồng bộ dữ liệu lên Supabase");
      setSyncStatus("error");
      setSyncMessage(friendly);
      showToastError(friendly);
    }
  }, [dirtyState, pushDirtyToSupabaseInternal, showToastError, showToastSuccess]);

  // Nút đồng bộ thông minh 2 chiều: Đẩy phần thay đổi ở local trước -> Kéo bản mới nhất từ Cloud về
  const syncTwoWay = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setSyncStatus("local");
      showToastSuccess("Chưa cấu hình Supabase — dữ liệu vẫn lưu cục bộ trên máy.");
      return;
    }
    setSyncStatus("syncing");
    setIsInitialLoading(true);
    try {
      let pushedCount = 0;
      if (dirtyState.sections.length > 0) {
        pushedCount = dirtyState.sections.length;
        await pushDirtyToSupabaseInternal(dirtyState);
      }
      const ok = await refreshFromCloud(true);
      if (ok) {
        const nowLabel = new Date().toLocaleTimeString("vi-VN");
        showToastSuccess(
          pushedCount > 0
            ? `Đồng bộ 2 chiều thành công (Đã đẩy ${pushedCount} mục & cập nhật mới lúc ${nowLabel})`
            : `Đã tải dữ liệu mới nhất từ Supabase lúc ${nowLabel}`
        );
      }
    } catch (e: any) {
      const friendly = formatSupabaseError(e, "Lỗi đồng bộ 2 chiều với Supabase");
      setSyncStatus("error");
      setSyncMessage(friendly);
      showToastError(friendly);
    } finally {
      setIsInitialLoading(false);
    }
  }, [dirtyState, pushDirtyToSupabaseInternal, refreshFromCloud, showToastError, showToastSuccess]);

  // Đẩy toàn bộ dữ liệu (Force Full Seed lên Supabase)
  const pushAllDataToSupabase = useCallback(async () => {
    if (!isSupabaseConfigured) {
      showToastSuccess("Chưa cấu hình Supabase — toàn bộ dữ liệu đang lưu trong Local Cache.");
      return;
    }
    setSyncStatus("syncing");
    try {
      // Đẩy workers trước để đảm bảo khóa ngoại attendance_records_worker_id_fkey
      await saveAllWorkers(workers);
      await Promise.all([
        upsertAttendanceDelta(attendanceLogs, workers),
        saveProducts(products),
        saveProductionLogs(productionLogs),
        saveMonthlyPlan(monthlyPlan),
        saveMonthlyTargets(monthlyTargets),
        saveMonthlyMetrics(2025, metrics2025),
        saveMonthlyMetrics(2026, metrics2026),
        upsertImeiRecordsDelta(declaredImeis, scannedImeis),
        saveQualityReports({
          monthlyScrap,
          weeklyScrap,
          monthlyDclrError,
          weeklyDclrError,
        }),
      ]);
      setDirtyState(EMPTY_DIRTY_STATE);
      writeDirtyState(EMPTY_DIRTY_STATE);
      const nowLabel = new Date().toLocaleTimeString("vi-VN");
      setLastSyncAt(nowLabel);
      writeLS(LS_KEYS.LAST_SYNC_AT, nowLabel);
      setSyncStatus("synced");
      setSyncMessage(`Đã đẩy toàn bộ dữ liệu lên Supabase lúc ${nowLabel}`);
      showToastSuccess("Đã đẩy toàn bộ dữ liệu lên Supabase Cloud thành công!");
    } catch (e: any) {
      const friendly = formatSupabaseError(e, "Lỗi đẩy dữ liệu lên Supabase");
      setSyncStatus("error");
      setSyncMessage(friendly);
      showToastError(friendly);
    }
  }, [
    workers,
    attendanceLogs,
    products,
    productionLogs,
    monthlyPlan,
    monthlyTargets,
    metrics2025,
    metrics2026,
    declaredImeis,
    scannedImeis,
    monthlyScrap,
    weeklyScrap,
    monthlyDclrError,
    weeklyDclrError,
    showToastError,
    showToastSuccess,
  ]);

  const handleOptimizeStorage = useCallback(() => {
    optimizeLocalStorage();
    setStorageInfo(getLocalStorageUsage());
    showToastSuccess("Đã tối ưu hóa và dọn sạch cache rác thành công!");
  }, [showToastSuccess]);

  // =========================================================================
  // LOGGING TAB FORM & STATE
  // =========================================================================
  const [formDate, setFormDate] = useState<string>(todayStr);
  const [formShift, setFormShift] = useState<string>("Ca HC (08:00 - 17:00)");
  useEffect(() => {
    formDateRef.current = formDate;
    formShiftRef.current = formShift;
  }, [formDate, formShift]);
  const [formLineId, setFormLineId] = useState<string>("dcro");
  const [formTechnician, setFormTechnician] = useState<string>("Nguyễn Minh Hoàng Khiêm ( DCLR )");
  const [formSlots, setFormSlots] = useState<string[]>(() => {
    const dayLogs = productionLogs.filter((l) => l.date === todayStr);
    const extra: string[] = [];
    dayLogs.forEach((l) => {
      if (l.hourlyActuals) Object.keys(l.hourlyActuals).forEach((s) => extra.push(s));
      if (l.hourlyWorkers) Object.keys(l.hourlyWorkers).forEach((s) => extra.push(s));
      if (l.hourlyOfficialWorkers) Object.keys(l.hourlyOfficialWorkers).forEach((s) => extra.push(s));
      if (l.hourlySeasonalWorkers) Object.keys(l.hourlySeasonalWorkers).forEach((s) => extra.push(s));
    });
    return extra.length > 0
      ? deduplicateAndSortSlots([...EXCEL_STANDARD_SLOTS, ...extra])
      : [...EXCEL_STANDARD_SLOTS];
  });
  const [newSlotInput, setNewSlotInput] = useState<string>("");
  const [scanInput, setScanInput] = useState<string>("");
  const [formMessage, setFormMessage] = useState<string>("");
  const [pendingPastDate, setPendingPastDate] = useState<{ date: string; shift?: string } | null>(null);
  const [loggingSubTab, setLoggingSubTab] = useState<"records" | "hourly" | "daily">("records");
  const [recordsFilterDate, setRecordsFilterDate] = useState<string>("ALL");

  // Theo dõi các model bị bấm xóa khỏi form để dọn sạch bản ghi cũ tương ứng khi bấm Lưu Nhật Ký Ca
  const removedProductIdsRef = useRef<Set<string>>(new Set());

  const [formModelItems, setFormModelItems] = useState<FormModelItem[]>(() =>
    buildFormItemsFromLogsAndPlan({
      dateStr: todayStr,
      shift: formShift,
      productionLogs,
      monthlyPlan,
      products,
    })
  );

  // Tự động liên kết mọi thay đổi từ KHSX Tháng / Danh mục SP sang bảng Ghi Nhật Ký Ca đang mở
  useEffect(() => {
    setFormModelItems((prev) =>
      mergePlanIntoFormItems({
        prevItems: prev,
        dateStr: formDateRef.current,
        monthlyPlan,
        productionLogs: logsRef.current,
        products,
        removedProductIds: removedProductIdsRef.current,
      })
    );
  }, [monthlyPlan, products]);

  const [formOfficialWorkersRO, setFormOfficialWorkersRO] = useState<Record<string, number>>(() =>
    extractGroupWorkerMaps(productionLogs, todayStr, "MLN", formShift).official
  );
  const [formSeasonalWorkersRO, setFormSeasonalWorkersRO] = useState<Record<string, number>>(() =>
    extractGroupWorkerMaps(productionLogs, todayStr, "MLN", formShift).seasonal
  );
  const [formHourlyWorkersRO, setFormHourlyWorkersRO] = useState<Record<string, number>>(() =>
    extractGroupWorkerMaps(productionLogs, todayStr, "MLN", formShift).total
  );
  const [formOfficialWorkersRMA, setFormOfficialWorkersRMA] = useState<Record<string, number>>(() =>
    extractGroupWorkerMaps(productionLogs, todayStr, "RMA", formShift).official
  );
  const [formSeasonalWorkersRMA, setFormSeasonalWorkersRMA] = useState<Record<string, number>>(() =>
    extractGroupWorkerMaps(productionLogs, todayStr, "RMA", formShift).seasonal
  );
  const [formHourlyWorkersRMA, setFormHourlyWorkersRMA] = useState<Record<string, number>>(() =>
    extractGroupWorkerMaps(productionLogs, todayStr, "RMA", formShift).total
  );
  const [formOfficialWorkersBG, setFormOfficialWorkersBG] = useState<Record<string, number>>(() =>
    extractGroupWorkerMaps(productionLogs, todayStr, "BG", formShift).official
  );
  const [formSeasonalWorkersBG, setFormSeasonalWorkersBG] = useState<Record<string, number>>(() =>
    extractGroupWorkerMaps(productionLogs, todayStr, "BG", formShift).seasonal
  );
  const [formHourlyWorkersBG, setFormHourlyWorkersBG] = useState<Record<string, number>>(() =>
    extractGroupWorkerMaps(productionLogs, todayStr, "BG", formShift).total
  );

  const handleUpdateOfficialWorkerRO = useCallback((slot: string, val: number) => {
    setFormOfficialWorkersRO((prev) => ({ ...prev, [slot]: val }));
  }, []);
  const handleUpdateSeasonalWorkerRO = useCallback((slot: string, val: number) => {
    setFormSeasonalWorkersRO((prev) => ({ ...prev, [slot]: val }));
  }, []);
  const handleUpdateHourlyWorkerRO = useCallback((slot: string, val: number) => {
    setFormHourlyWorkersRO((prev) => ({ ...prev, [slot]: val }));
  }, []);
  const handleUpdateOfficialWorkerRMA = useCallback((slot: string, val: number) => {
    setFormOfficialWorkersRMA((prev) => ({ ...prev, [slot]: val }));
  }, []);
  const handleUpdateSeasonalWorkerRMA = useCallback((slot: string, val: number) => {
    setFormSeasonalWorkersRMA((prev) => ({ ...prev, [slot]: val }));
  }, []);
  const handleUpdateHourlyWorkerRMA = useCallback((slot: string, val: number) => {
    setFormHourlyWorkersRMA((prev) => ({ ...prev, [slot]: val }));
  }, []);
  const handleUpdateOfficialWorkerBG = useCallback((slot: string, val: number) => {
    setFormOfficialWorkersBG((prev) => ({ ...prev, [slot]: val }));
  }, []);
  const handleUpdateSeasonalWorkerBG = useCallback((slot: string, val: number) => {
    setFormSeasonalWorkersBG((prev) => ({ ...prev, [slot]: val }));
  }, []);
  const handleUpdateHourlyWorkerBG = useCallback((slot: string, val: number) => {
    setFormHourlyWorkersBG((prev) => ({ ...prev, [slot]: val }));
  }, []);

  // Helper: leftover and net balance from day 1 -> day - 1 of current month
  const getPrevDayNetBalance = useCallback(
    (productId: string, dateStr: string): number => {
      return computePrevDayNetBalanceFromState(
        productId,
        dateStr,
        monthlyPlan,
        productionLogs,
        products
      );
    },
    [monthlyPlan, productionLogs, products]
  );

  const getPrevDayLeftover = useCallback(
    (productId: string, dateStr: string): number => {
      return computePrevDayLeftoverFromState(
        productId,
        dateStr,
        monthlyPlan,
        productionLogs,
        products
      );
    },
    [monthlyPlan, productionLogs, products]
  );

  const loadDateIntoForm = useCallback(
    (newDate: string, shift: string = formShift) => {
      removedProductIdsRef.current.clear();
      setFormDate(newDate);
      const dayLogs = productionLogs.filter((l) => l.date === newDate && (!shift || l.shift === shift));

      setFormModelItems(
        buildFormItemsFromLogsAndPlan({
          dateStr: newDate,
          shift,
          productionLogs,
          monthlyPlan,
          products,
        })
      );

      if (dayLogs.length > 0) {
        const extraSlots: string[] = [];
        dayLogs.forEach((l) => {
          if (l.hourlyActuals) Object.keys(l.hourlyActuals).forEach((s) => extraSlots.push(s));
          if (l.hourlyWorkers) Object.keys(l.hourlyWorkers).forEach((s) => extraSlots.push(s));
          if (l.hourlyOfficialWorkers) Object.keys(l.hourlyOfficialWorkers).forEach((s) => extraSlots.push(s));
          if (l.hourlySeasonalWorkers) Object.keys(l.hourlySeasonalWorkers).forEach((s) => extraSlots.push(s));
        });
        if (extraSlots.length > 0) {
          setFormSlots(deduplicateAndSortSlots([...EXCEL_STANDARD_SLOTS, ...extraSlots]));
        }
      }

      const roMaps = extractGroupWorkerMaps(productionLogs, newDate, "MLN", shift);
      const rmaMaps = extractGroupWorkerMaps(productionLogs, newDate, "RMA", shift);
      const bgMaps = extractGroupWorkerMaps(productionLogs, newDate, "BG", shift);

      setFormOfficialWorkersRO(roMaps.official);
      setFormSeasonalWorkersRO(roMaps.seasonal);
      setFormHourlyWorkersRO(roMaps.total);
      setFormOfficialWorkersRMA(rmaMaps.official);
      setFormSeasonalWorkersRMA(rmaMaps.seasonal);
      setFormHourlyWorkersRMA(rmaMaps.total);
      setFormOfficialWorkersBG(bgMaps.official);
      setFormSeasonalWorkersBG(bgMaps.seasonal);
      setFormHourlyWorkersBG(bgMaps.total);
    },
    [formShift, productionLogs, monthlyPlan, products]
  );

  const handleDateChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const nextDate = e.target.value;
      if (!nextDate) return;
      loadDateIntoForm(nextDate, formShift);
    },
    [formShift, loadDateIntoForm]
  );

  const handleShiftChange = useCallback(
    (nextShift: string) => {
      setFormShift(nextShift);
      loadDateIntoForm(formDate, nextShift);
    },
    [formDate, loadDateIntoForm]
  );

  const handleAddSlot = useCallback(() => {
    const raw = newSlotInput.trim();
    if (!raw) return;
    const parsed = parseSlotRange(raw);
    if (!parsed) {
      showToastError(`Khung giờ "${raw}" không hợp lệ (VD đúng: 21h30-22h30)`);
      return;
    }
    const conflict = formSlots.some((s) => areSlotsOverlapping(s, parsed.canonical));
    if (conflict) {
      showToastError(`Khung giờ ${parsed.canonical} bị trùng hoặc giao thoa với khung giờ đang có!`);
      return;
    }
    setFormSlots((prev) => deduplicateAndSortSlots([...prev, parsed.canonical]));
    setNewSlotInput("");
  }, [newSlotInput, formSlots, showToastError]);

  const handleDeleteSlot = useCallback((slotToRemove: string) => {
    setFormSlots((prev) => prev.filter((s) => s !== slotToRemove));
  }, []);

  const handleUpdateItem = useCallback((id: string, patch: Partial<FormModelItem>) => {
    setFormModelItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, ...patch } : it))
    );
  }, []);

  const handleUpdateItemHourly = useCallback((id: string, slot: string, value: number) => {
    setFormModelItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? {
              ...it,
              hourlyActuals: {
                ...it.hourlyActuals,
                [slot]: Math.max(0, Number(value) || 0),
              },
            }
          : it
      )
    );
  }, []);

  const handleRemoveItem = useCallback((idOrProductId: string) => {
    setFormModelItems((prev) => {
      if (prev.length <= 1) return prev;
      const target = prev.find((it) => it.id === idOrProductId || it.productId === idOrProductId);
      if (target) {
        removedProductIdsRef.current.add(target.productId);
      }
      return prev.filter((it) => it.id !== idOrProductId && it.productId !== idOrProductId);
    });
  }, []);

  const handleAddNewItem = useCallback(
    (specificProductId?: string) => {
      const chosenKeys = new Set(
        formModelItems.map((it) => getCanonicalProductKey(it.productId, products))
      );
      let targetProd: ProductDefinition | undefined;
      if (specificProductId) {
        targetProd = findProductByIdOrCode(specificProductId, products);
      } else {
        const filtered = products.filter(
          (p) =>
            (filterDivision === "ALL" || p.group === filterDivision) &&
            !chosenKeys.has(getCanonicalProductKey(p.id, products))
        );
        targetProd = filtered[0] || products[0];
      }
      if (!targetProd) return;

      removedProductIdsRef.current.delete(targetProd.id);

      const [yStr, mStr, dStr] = formDate.split("-");
      const ym = `${yStr}-${mStr}`;
      const dayNum = parseInt(dStr, 10) || 1;
      const planQty = getPlanQtyForProductDay(monthlyPlan, ym, targetProd.id, dayNum, products);

      setFormModelItems((prev) =>
        deduplicateFormModelItems(
          [
            ...prev,
            {
              id: `item-${Date.now()}-${targetProd!.id}`,
              productId: targetProd!.id,
              dailyPlan: planQty,
              hourlyActuals: {},
            },
          ],
          products
        )
      );
    },
    [formModelItems, products, filterDivision, formDate, monthlyPlan]
  );

  const handleSyncModelsFromMonthlyPlan = useCallback(() => {
    if (!formDate) return;
    const parts = formDate.split("-");
    if (parts.length < 3) return;
    const ym = `${parts[0]}-${parts[1]}`;
    const dayNum = parseInt(parts[2], 10);
    if (isNaN(dayNum) || !monthlyPlan[ym]) {
      setFormMessage("⚠️ Chưa có Kế hoạch tháng cho tháng này.");
      return;
    }

    removedProductIdsRef.current.clear();
    const existingKeys = new Set(
      formModelItems.map((it) => getCanonicalProductKey(it.productId, products))
    );
    const uniqueProds = deduplicateProductDefinitions(products);
    const toAdd: FormModelItem[] = [];
    uniqueProds.forEach((p) => {
      if (filterDivision !== "ALL" && p.group !== filterDivision) return;
      const planVal = getPlanQtyForProductDay(monthlyPlan, ym, p.id, dayNum, products);
      const leftover = getPrevDayLeftover(p.id, formDate);
      if (planVal <= 0 && leftover <= 0) return;
      const key = getCanonicalProductKey(p.id, products);
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        toAdd.push({
          id: `sync-${ym}-${dayNum}-${p.id}`,
          productId: p.id,
          dailyPlan: planVal,
          hourlyActuals: {},
        });
      }
    });

    const syncedItems = mergePlanIntoFormItems({
      prevItems: [...formModelItems, ...toAdd],
      dateStr: formDate,
      monthlyPlan,
      productionLogs,
      products,
    });
    setFormModelItems(syncedItems);
    setFormMessage(
      toAdd.length > 0
        ? `✅ Đã bổ sung thêm ${toAdd.length} model và đồng bộ KHSX ngày từ KHSX Tháng!`
        : "✅ Đã đồng bộ đủ tất cả model & KHSX ngày từ KHSX Tháng!"
    );
    setTimeout(() => setFormMessage(""), 3000);
  }, [formDate, monthlyPlan, formModelItems, productionLogs, products, filterDivision, getPrevDayLeftover]);

  // Helper phân loại RMA đồng nhất (gồm cả mã MLN mang tag RMA nếu có)
  const isProductRMA = useCallback((p?: ProductDefinition | null): boolean => {
    if (!p) return false;
    return (
      p.group === "RMA" ||
      (p.group === "MLN" &&
        (p.name.toLowerCase().includes("rma") ||
          p.code.toLowerCase().includes("rma") ||
          p.id.toLowerCase().includes("rma")))
    );
  }, []);

  // Worker aggregations per division (Mandays = sum(hourly headcount) / 8, People = max headcount)
  const formAggregates = useMemo(() => {
    const sumMap = (m: Record<string, number>) =>
      formSlots.reduce((acc, s) => acc + (Number(m[s]) || 0), 0);
    const sumEffective = (
      mOff: Record<string, number>,
      mSea: Record<string, number>,
      mTot: Record<string, number>
    ) => formSlots.reduce((acc, s) => acc + getSlotEffectiveWorkers(mOff, mSea, mTot, s), 0);
    const maxSlot = (
      mOff: Record<string, number>,
      mSea: Record<string, number>,
      mTot: Record<string, number>
    ) => formSlots.reduce((mx, s) => Math.max(mx, getSlotEffectiveWorkers(mOff, mSea, mTot, s)), 0);

    const offHoursRO = sumMap(formOfficialWorkersRO);
    const seaHoursRO = sumMap(formSeasonalWorkersRO);
    const totalHoursRO = sumEffective(formOfficialWorkersRO, formSeasonalWorkersRO, formHourlyWorkersRO);

    const offHoursRMA = sumMap(formOfficialWorkersRMA);
    const seaHoursRMA = sumMap(formSeasonalWorkersRMA);
    const totalHoursRMA = sumEffective(formOfficialWorkersRMA, formSeasonalWorkersRMA, formHourlyWorkersRMA);

    const offHoursBG = sumMap(formOfficialWorkersBG);
    const seaHoursBG = sumMap(formSeasonalWorkersBG);
    const totalHoursBG = sumEffective(formOfficialWorkersBG, formSeasonalWorkersBG, formHourlyWorkersBG);

    const officialMandaysRO = Number((offHoursRO / 8).toFixed(2));
    const seasonalMandaysRO = Number((seaHoursRO / 8).toFixed(2));
    const totalMandaysRO =
      totalHoursRO === offHoursRO + seaHoursRO
        ? Number((officialMandaysRO + seasonalMandaysRO).toFixed(2))
        : Number((totalHoursRO / 8).toFixed(2));

    const officialMandaysRMA = Number((offHoursRMA / 8).toFixed(2));
    const seasonalMandaysRMA = Number((seaHoursRMA / 8).toFixed(2));
    const totalMandaysRMA =
      totalHoursRMA === offHoursRMA + seaHoursRMA
        ? Number((officialMandaysRMA + seasonalMandaysRMA).toFixed(2))
        : Number((totalHoursRMA / 8).toFixed(2));

    const officialMandaysBG = Number((offHoursBG / 8).toFixed(2));
    const seasonalMandaysBG = Number((seaHoursBG / 8).toFixed(2));
    const totalMandaysBG =
      totalHoursBG === offHoursBG + seaHoursBG
        ? Number((officialMandaysBG + seasonalMandaysBG).toFixed(2))
        : Number((totalHoursBG / 8).toFixed(2));

    const formPersonCountRO = maxSlot(formOfficialWorkersRO, formSeasonalWorkersRO, formHourlyWorkersRO);
    const formPersonCountRMA = maxSlot(formOfficialWorkersRMA, formSeasonalWorkersRMA, formHourlyWorkersRMA);
    const formPersonCountBG = maxSlot(formOfficialWorkersBG, formSeasonalWorkersBG, formHourlyWorkersBG);
    const formPersonCount = formPersonCountRO + formPersonCountRMA + formPersonCountBG;

    let totalEqQtyRO = 0;
    let totalEqQtyBG = 0;
    let totalEqQtyRMA = 0;

    deduplicateFormModelItems(formModelItems, products).forEach((item) => {
      const p = findProductByIdOrCode(item.productId, products);
      if (!p) return;
      const qty = formSlots.reduce((s, slot) => s + getModelSlotActual(item.hourlyActuals, slot), 0);
      const factor = resolveLogEquivalentFactor({ productId: p.id, productName: p.name, equivalentFactor: p.factor }, products);
      const eq = Math.round(qty * factor);
      if (isProductRMA(p)) {
        totalEqQtyRMA += eq;
      } else if (p.group === "BG") {
        totalEqQtyBG += eq;
      } else {
        totalEqQtyRO += eq;
      }
    });

    const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
    const avgProductivityRO =
      totalMandaysRO > 0 ? Number(((totalEqQtyRO / (totalMandaysRO * std)) * 100).toFixed(1)) : 0;
    const avgProductivityRMA =
      totalMandaysRMA > 0 ? Number(((totalEqQtyRMA / (totalMandaysRMA * std)) * 100).toFixed(1)) : 0;
    const avgProductivityBG =
      totalMandaysBG > 0 ? Number(((totalEqQtyBG / (totalMandaysBG * std)) * 100).toFixed(1)) : 0;

    const totalAllEq = totalEqQtyRO + totalEqQtyRMA + totalEqQtyBG;
    const totalAllMandays = totalMandaysRO + totalMandaysRMA + totalMandaysBG;
    const avgProductivity =
      totalAllMandays > 0 ? Number(((totalAllEq / (totalAllMandays * std)) * 100).toFixed(1)) : 0;

    return {
      officialMandaysRO,
      seasonalMandaysRO,
      totalMandaysRO,
      officialMandaysRMA,
      seasonalMandaysRMA,
      totalMandaysRMA,
      officialMandaysBG,
      seasonalMandaysBG,
      totalMandaysBG,
      formPersonCountRO,
      formPersonCountRMA,
      formPersonCountBG,
      formPersonCount,
      totalEqQtyRO,
      totalEqQtyRMA,
      totalEqQtyBG,
      avgProductivityRO,
      avgProductivityRMA,
      avgProductivityBG,
      avgProductivity,
    };
  }, [
    formSlots,
    formOfficialWorkersRO,
    formSeasonalWorkersRO,
    formHourlyWorkersRO,
    formOfficialWorkersRMA,
    formSeasonalWorkersRMA,
    formHourlyWorkersRMA,
    formOfficialWorkersBG,
    formSeasonalWorkersBG,
    formHourlyWorkersBG,
    formModelItems,
    products,
    isProductRMA,
  ]);

  const formOfficialCountRO = formAggregates.officialMandaysRO;
  const formSeasonalCountRO = formAggregates.seasonalMandaysRO;
  const formWorkersCountRO = formAggregates.totalMandaysRO;
  const formOfficialCountRMA = formAggregates.officialMandaysRMA;
  const formSeasonalCountRMA = formAggregates.seasonalMandaysRMA;
  const formWorkersCountRMA = formAggregates.totalMandaysRMA;
  const formOfficialCountBG = formAggregates.officialMandaysBG;
  const formSeasonalCountBG = formAggregates.seasonalMandaysBG;
  const formWorkersCountBG = formAggregates.totalMandaysBG;
  const formWorkersCount = Number((formWorkersCountRO + formWorkersCountRMA + formWorkersCountBG).toFixed(2));

  // Display totals for active logging form
  const {
    displayTotalActualQty,
    displayTotalPlanQty,
    displayTotalRemainingQty,
    displayTotalEqQty,
  } = useMemo(() => {
    let actual = 0;
    let plan = 0;
    let rem = 0;
    let eq = 0;
    deduplicateFormModelItems(formModelItems, products).forEach((item) => {
      const p = findProductByIdOrCode(item.productId, products) || products[0];
      if (!p) return;
      if (filterDivision !== "ALL" && p.group !== filterDivision) return;
      const mActual = formSlots.reduce((s, slot) => s + getModelSlotActual(item.hourlyActuals, slot), 0);
      const mPlan = Number(item.dailyPlan) || 0;
      const delayed =
        item.delayedWeeklyQty !== undefined && item.delayedWeeklyQty !== null
          ? Number(item.delayedWeeklyQty) || 0
          : getPrevDayLeftover(item.productId, formDate);
      const effectivePlan = Math.max(0, delayed) + mPlan;
      actual += mActual;
      plan += mPlan;
      if (effectivePlan > 0 || mActual > 0) {
        rem += Math.max(0, effectivePlan - mActual);
      }
      const factor = resolveLogEquivalentFactor({ productId: p.id, productName: p.name, equivalentFactor: p.factor }, products);
      eq += Math.round(mActual * factor);
    });
    return {
      displayTotalActualQty: actual,
      displayTotalPlanQty: plan,
      displayTotalRemainingQty: rem,
      displayTotalEqQty: eq,
    };
  }, [formModelItems, products, filterDivision, formSlots, getPrevDayLeftover, formDate]);

  // Form hourly productivity chart data
  const formHourlyChartData = useMemo(() => {
    const stdPerHour = INDUSTRIAL_STANDARDS.standardQtyPerManday / 8;
    const dedupedItems = deduplicateFormModelItems(formModelItems, products);
    return formSlots.map((slot) => {
      let eqRO = 0;
      let eqRMA = 0;
      let eqBG = 0;
      dedupedItems.forEach((item) => {
        const p = findProductByIdOrCode(item.productId, products);
        if (!p) return;
        const val = getModelSlotActual(item.hourlyActuals, slot);
        const factor = resolveLogEquivalentFactor({ productId: p.id, productName: p.name, equivalentFactor: p.factor }, products);
        const eq = Math.round(val * factor);
        if (isProductRMA(p)) eqRMA += eq;
        else if (p.group === "BG") eqBG += eq;
        else eqRO += eq;
      });
      const wRO = getSlotEffectiveWorkers(formOfficialWorkersRO, formSeasonalWorkersRO, formHourlyWorkersRO, slot);
      const wRMA = getSlotEffectiveWorkers(formOfficialWorkersRMA, formSeasonalWorkersRMA, formHourlyWorkersRMA, slot);
      const wBG = getSlotEffectiveWorkers(formOfficialWorkersBG, formSeasonalWorkersBG, formHourlyWorkersBG, slot);
      const wAll = wRO + wRMA + wBG;

      const calcPct = (eq: number, w: number) =>
        w > 0 && eq > 0 ? Number(((eq / (w * stdPerHour)) * 100).toFixed(1)) : 0;

      return {
        slot,
        DCRO: calcPct(eqRO, wRO),
        DCRMA: calcPct(eqRMA, wRMA),
        DCBG: calcPct(eqBG, wBG),
        DCLR: calcPct(eqRO + eqRMA + eqBG, wAll),
      };
    });
  }, [
    formSlots,
    formModelItems,
    products,
    isProductRMA,
    formOfficialWorkersRO,
    formSeasonalWorkersRO,
    formHourlyWorkersRO,
    formOfficialWorkersRMA,
    formSeasonalWorkersRMA,
    formHourlyWorkersRMA,
    formOfficialWorkersBG,
    formSeasonalWorkersBG,
    formHourlyWorkersBG,
  ]);

  // Commit form model items to local productionLogs & mark DELTA dirty for Supabase (0 network calls on typing!)
  const commitFormToLogs = useCallback(
    (itemsOverride?: FormModelItem[], toastLabel?: string) => {
      const itemsToSave = deduplicateFormModelItems(itemsOverride || formModelItems, products);
      let nextLogs = [...productionLogs];
      const changedLogIds: string[] = [];
      const removedLogIds: string[] = [];

      // Dọn các log đã bị người dùng bấm Xóa khỏi form trong ngày & ca đang sửa
      if (removedProductIdsRef.current.size > 0) {
        const toRemoveKeys = Array.from(removedProductIdsRef.current);
        nextLogs = nextLogs.filter((l) => {
          const isMatch =
            l.date === formDate &&
            l.shift === formShift &&
            toRemoveKeys.some((pid) => isSameProduct(l.productId, pid, products));
          if (isMatch) {
            removedLogIds.push(l.id);
            return false;
          }
          return true;
        });
        removedProductIdsRef.current.clear();
      }

      const groupTotalsEq: Record<ProductGroup, number> = { MLN: 0, BG: 0, RMA: 0 };
      const resolvedRows = itemsToSave.map((item) => {
        const prod = findProductByIdOrCode(item.productId, products) || products[0];
        const cleanHourly = compactNumberMap(canonicalizeHourlyActuals(item.hourlyActuals));
        const actualUnits = calculateModelTotalActual(cleanHourly, formSlots);
        const factor = resolveLogEquivalentFactor(
          { productId: prod.id, productName: prod.name, equivalentFactor: prod.factor },
          products
        );
        const eqUnits = Math.round(actualUnits * factor);
        const effectiveGroup: ProductGroup = isProductRMA(prod) ? "RMA" : prod.group;
        groupTotalsEq[effectiveGroup] = (groupTotalsEq[effectiveGroup] || 0) + eqUnits;
        return { item, prod, effectiveGroup, cleanHourly, actualUnits, factor, eqUnits };
      });

      const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
      resolvedRows.forEach(({ item, prod, effectiveGroup, cleanHourly, actualUnits, factor, eqUnits }) => {
        const divWorkers =
          effectiveGroup === "BG"
            ? formWorkersCountBG
            : effectiveGroup === "RMA"
            ? formWorkersCountRMA
            : formWorkersCountRO;
        const divOfficial =
          effectiveGroup === "BG"
            ? formOfficialCountBG
            : effectiveGroup === "RMA"
            ? formOfficialCountRMA
            : formOfficialCountRO;
        const divSeasonal =
          effectiveGroup === "BG"
            ? formSeasonalCountBG
            : effectiveGroup === "RMA"
            ? formSeasonalCountRMA
            : formSeasonalCountRO;
        const hOfficial = compactNumberMap(
          effectiveGroup === "BG"
            ? formOfficialWorkersBG
            : effectiveGroup === "RMA"
            ? formOfficialWorkersRMA
            : formOfficialWorkersRO
        );
        const hSeasonal = compactNumberMap(
          effectiveGroup === "BG"
            ? formSeasonalWorkersBG
            : effectiveGroup === "RMA"
            ? formSeasonalWorkersRMA
            : formSeasonalWorkersRO
        );
        const hTotalRaw = compactNumberMap(
          effectiveGroup === "BG"
            ? formHourlyWorkersBG
            : effectiveGroup === "RMA"
            ? formHourlyWorkersRMA
            : formHourlyWorkersRO
        );
        const hWorkers: Record<string, number> = {};
        Object.entries(hTotalRaw).forEach(([slotKey, val]) => {
          if (val > 0 && (hOfficial[slotKey] || 0) + (hSeasonal[slotKey] || 0) === 0) {
            hWorkers[slotKey] = val;
          }
        });

        const totalDivEq = groupTotalsEq[effectiveGroup] || 0;
        const divRowCount = Math.max(
          1,
          resolvedRows.filter((r) => r.effectiveGroup === effectiveGroup).length
        );
        const share = totalDivEq > 0 && eqUnits > 0 ? eqUnits / totalDivEq : 1 / divRowCount;
        const allocatedWorkers = Number((divWorkers * share).toFixed(2));
        const allocatedOfficial = Number((divOfficial * share).toFixed(2));
        const allocatedSeasonal = Number((divSeasonal * share).toFixed(2));
        const lpPct =
          allocatedWorkers > 0
            ? Number(((eqUnits / (allocatedWorkers * std)) * 100).toFixed(1))
            : 0;

        const lineObj =
          SUNHOUSE_LINES.find((l) => l.division === effectiveGroup) ||
          SUNHOUSE_LINES.find((l) => l.id === formLineId) ||
          SUNHOUSE_LINES[0];

        const existingIdx = nextLogs.findIndex(
          (l) =>
            l.date === formDate &&
            l.shift === formShift &&
            isSameProduct(l.productId, prod.id, products)
        );

        const recId =
          existingIdx >= 0 ? nextLogs[existingIdx].id : `log-${formDate}-${prod.id}-${Date.now()}`;

        const newRecord: ProductionLog = {
          id: recId,
          date: formDate,
          shift: formShift,
          lineId: lineObj.id,
          lineName: lineObj.name,
          productId: prod.id,
          productName: prod.name,
          productGroup: effectiveGroup,
          actualUnits,
          workersCount: allocatedWorkers,
          officialWorkers: allocatedOfficial,
          seasonalWorkers: allocatedSeasonal,
          equivalentFactor: factor,
          equivalentProducts: eqUnits,
          laborProductivityPercent: lpPct,
          technicianName: formTechnician,
          hourlyActuals: cleanHourly,
          hourlyWorkers: hWorkers,
          hourlyOfficialWorkers: hOfficial,
          hourlySeasonalWorkers: hSeasonal,
          dailyPlan: item.dailyPlan,
          delayedWeeklyQty: item.delayedWeeklyQty,
        };

        if (existingIdx >= 0) {
          if (!isProductionLogSame(nextLogs[existingIdx], newRecord)) {
            nextLogs[existingIdx] = newRecord;
            changedLogIds.push(recId);
          }
        } else if (actualUnits > 0 || (item.dailyPlan || 0) > 0) {
          nextLogs.unshift(newRecord);
          changedLogIds.push(recId);
        }
      });

      const hasLogStateChanges = changedLogIds.length > 0 || removedLogIds.length > 0;
      if (hasLogStateChanges) {
        setProductionLogs(nextLogs);
        markDirty("logs", {
          upsertedLogIds: changedLogIds,
          deletedLogIds: removedLogIds,
        });
      }
      if (toastLabel) {
        showToastSuccess(`${toastLabel} (Đã lưu cục bộ — bấm "Lưu kết quả sản xuất" để đẩy Cloud)`);
      }
      return { nextLogs, changedLogIds, removedLogIds };
    },
    [
      formModelItems,
      products,
      productionLogs,
      formSlots,
      isProductRMA,
      formWorkersCountBG,
      formWorkersCountRMA,
      formWorkersCountRO,
      formOfficialCountBG,
      formOfficialCountRMA,
      formOfficialCountRO,
      formSeasonalCountBG,
      formSeasonalCountRMA,
      formSeasonalCountRO,
      formOfficialWorkersBG,
      formOfficialWorkersRMA,
      formOfficialWorkersRO,
      formSeasonalWorkersBG,
      formSeasonalWorkersRMA,
      formSeasonalWorkersRO,
      formHourlyWorkersBG,
      formHourlyWorkersRMA,
      formHourlyWorkersRO,
      formLineId,
      formDate,
      formShift,
      formTechnician,
      markDirty,
      showToastSuccess,
    ]
  );

  const handleAddLog = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      commitFormToLogs(undefined, `Đã lưu nhật ký ca ngày ${formDate}`);
      setFormMessage(`✅ Đã lưu nhật ký ca ngày ${formDate} vào bộ nhớ! Bấm "Lưu kết quả sản xuất" để đẩy lên Supabase.`);
      setTimeout(() => setFormMessage(""), 3500);
    },
    [commitFormToLogs, formDate]
  );

  const handleSaveAndPushProductionResult = useCallback(async () => {
    const { nextLogs, changedLogIds, removedLogIds } = commitFormToLogs();
    const deletedSet = new Set<string>([...dirtyState.deletedLogIds, ...removedLogIds]);
    const deletedIds = Array.from(deletedSet);

    const changedSet = new Set<string>(changedLogIds);
    const pendingUpsertSet = new Set<string>(dirtyState.upsertedLogIds);
    const logsToPush = nextLogs.filter(
      (l) =>
        !deletedSet.has(l.id) &&
        ((l.date === formDate && l.shift === formShift) ||
          changedSet.has(l.id) ||
          pendingUpsertSet.has(l.id))
    );

    if (!isSupabaseConfigured) {
      setSyncStatus("local");
      const msg = `Đã lưu kết quả sản xuất ngày ${formDate} vào Local Cache (chưa kết nối Supabase).`;
      setFormMessage(`✅ ${msg}`);
      showToastSuccess(msg);
      setTimeout(() => setFormMessage(""), 3500);
      return;
    }

    const hasImeiDirty = dirtyState.sections.includes("imeis");
    if (logsToPush.length === 0 && deletedIds.length === 0 && !hasImeiDirty) {
      showToastSuccess(`Đã kiểm tra ca ngày ${formDate}: chưa có sản lượng hoặc KHSX ngày nào để đẩy lên Supabase.`);
      return;
    }

    setIsSavingProductionCloud(true);
    setSyncStatus("syncing");
    try {
      const tasks: Promise<void>[] = [];
      let ops = 0;

      if (deletedIds.length > 0) {
        tasks.push(deleteProductionLogsBatch(deletedIds));
        ops++;
      }
      if (logsToPush.length > 0) {
        tasks.push(upsertProductionLogsDelta(logsToPush));
        ops++;
      }

      if (hasImeiDirty) {
        for (const t of dirtyState.clearedImeiTypes) {
          tasks.push(clearImeiRecordsByType(t));
          ops++;
        }
        if (dirtyState.deletedImeiKeys.length > 0) {
          tasks.push(deleteImeiRecordsBatch(dirtyState.deletedImeiKeys));
          ops++;
        }
        if (dirtyState.upsertedImeiKeys.length > 0) {
          const declSet = new Set(
            dirtyState.upsertedImeiKeys.filter((k) => k.startsWith("decl:")).map((k) => k.slice(5))
          );
          const scanSet = new Set(
            dirtyState.upsertedImeiKeys.filter((k) => k.startsWith("scan:")).map((k) => k.slice(5))
          );
          const declRows = declaredImeis.filter((d) => declSet.has(d.imei));
          const scanRows = scannedImeis.filter((s) => scanSet.has(s.id));
          if (declRows.length > 0 || scanRows.length > 0) {
            tasks.push(upsertImeiRecordsDelta(declRows, scanRows));
            ops++;
          }
        } else if (
          dirtyState.clearedImeiTypes.length === 0 &&
          dirtyState.deletedImeiKeys.length === 0 &&
          (declaredImeis.length > 0 || scannedImeis.length > 0)
        ) {
          tasks.push(upsertImeiRecordsDelta(declaredImeis, scannedImeis));
          ops++;
        }
      }

      await Promise.all(tasks);

      const remainingSections = dirtyState.sections.filter(
        (s) => s !== "logs" && (!hasImeiDirty || s !== "imeis")
      );
      const nextDirty: DirtySyncState = {
        ...dirtyState,
        sections: remainingSections,
        upsertedLogIds: [],
        deletedLogIds: [],
        ...(hasImeiDirty
          ? { upsertedImeiKeys: [], deletedImeiKeys: [], clearedImeiTypes: [] }
          : {}),
      };
      setDirtyState(nextDirty);
      writeDirtyState(nextDirty);

      const nowLabel = new Date().toLocaleTimeString("vi-VN");
      setLastSyncAt(nowLabel);
      writeLS(LS_KEYS.LAST_SYNC_AT, nowLabel);
      setSyncStatus(remainingSections.length === 0 ? "synced" : "pending");
      setSyncMessage(`Đã lưu & đẩy kết quả sản xuất (${logsToPush.length} dòng) lên Supabase lúc ${nowLabel}`);

      const successText = `Đã lưu & đẩy ${logsToPush.length} dòng kết quả sản xuất ngày ${formDate} lên Supabase!`;
      setFormMessage(`✅ ${successText}`);
      showToastSuccess(`${successText} (${ops} query)`);
      setTimeout(() => setFormMessage(""), 4500);
    } catch (e: any) {
      const friendly = formatSupabaseError(e, "Lỗi đẩy kết quả sản xuất lên Supabase");
      setSyncStatus("error");
      setSyncMessage(friendly);
      setFormMessage(`⚠️ ${friendly}`);
      showToastError(friendly);
    } finally {
      setIsSavingProductionCloud(false);
    }
  }, [
    commitFormToLogs,
    dirtyState,
    formDate,
    formShift,
    declaredImeis,
    scannedImeis,
    showToastSuccess,
    showToastError,
  ]);

  const handleCommitItemHourly = useCallback(
    (id: string, slot: string, value: number) => {
      const updated = formModelItems.map((it) =>
        it.id === id
          ? { ...it, hourlyActuals: { ...it.hourlyActuals, [slot]: Math.max(0, Number(value) || 0) } }
          : it
      );
      setFormModelItems(updated);
      commitFormToLogs(updated, `Khung giờ ${slot}: ${value}`);
    },
    [formModelItems, commitFormToLogs]
  );

  const handleCommitItemDailyPlan = useCallback(
    (id: string, value: number) => {
      const updated = formModelItems.map((it) =>
        it.id === id ? { ...it, dailyPlan: Math.max(0, Number(value) || 0) } : it
      );
      setFormModelItems(updated);
      commitFormToLogs(updated, `KHSX ngày: ${value}`);
    },
    [formModelItems, commitFormToLogs]
  );

  const handleCommitWorkerDraft = useCallback(() => {
    commitFormToLogs(undefined, `Đã cập nhật nhân sự ngày ${formDate}`);
  }, [commitFormToLogs, formDate]);

  const handleEditLog = useCallback(
    (date: string, shift?: string) => {
      loadDateIntoForm(date, shift || formShift);
      setActiveTab("logging");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [formShift, loadDateIntoForm]
  );

  const handleDeleteLog = useCallback(
    (id: string) => {
      setProductionLogs((prev) => prev.filter((l) => l.id !== id));
      markDirty("logs", { deletedLogIds: [id] });
      showToastSuccess("Đã xóa bản ghi nhật ký ca (Bấm Đồng bộ để cập nhật Cloud)");
    },
    [markDirty, showToastSuccess]
  );

  const handleDeduplicateLogs = useCallback(() => {
    const map = new Map<string, ProductionLog>();
    const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
    const droppedIds: string[] = [];
    const keptIds: string[] = [];

    productionLogs.forEach((log) => {
      const key = `${log.date}__${log.shift}__${getCanonicalProductKey(log.productId, products)}`;
      const cleanHourly = canonicalizeHourlyActuals(log.hourlyActuals);
      const actualUnits = calculateModelTotalActual(cleanHourly) || Number(log.actualUnits) || 0;
      const factor = resolveLogEquivalentFactor(log, products);
      const eq = Math.round(actualUnits * factor);
      const workersCount = Number(log.workersCount) || 0;
      const lp = workersCount > 0 ? Number(((eq / (workersCount * std)) * 100).toFixed(1)) : 0;

      const normalized: ProductionLog = {
        ...log,
        hourlyActuals: cleanHourly,
        actualUnits,
        equivalentFactor: factor,
        equivalentProducts: eq,
        laborProductivityPercent: lp,
      };

      const existing = map.get(key);
      if (!existing) {
        map.set(key, normalized);
      } else {
        droppedIds.push(log.id);
        const mergedHourly = { ...existing.hourlyActuals };
        Object.entries(cleanHourly).forEach(([k, v]) => {
          mergedHourly[k] = Math.max(mergedHourly[k] || 0, v);
        });
        const mergedActual = calculateModelTotalActual(mergedHourly) || Math.max(existing.actualUnits, actualUnits);
        const mergedEq = Math.round(mergedActual * factor);
        const mergedWorkers = Math.max(existing.workersCount, workersCount);
        const mergedLp = mergedWorkers > 0 ? Number(((mergedEq / (mergedWorkers * std)) * 100).toFixed(1)) : 0;
        map.set(key, {
          ...existing,
          hourlyActuals: mergedHourly,
          actualUnits: mergedActual,
          equivalentProducts: mergedEq,
          workersCount: mergedWorkers,
          laborProductivityPercent: mergedLp,
        });
      }
    });

    const deduped = Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
    deduped.forEach((d) => keptIds.push(d.id));
    setProductionLogs(deduped);
    markDirty("logs", { upsertedLogIds: keptIds, deletedLogIds: droppedIds });
    showToastSuccess(`Đã chuẩn hóa NSLĐ & gộp trùng còn ${deduped.length} bản ghi`);
  }, [productionLogs, products, markDirty, showToastSuccess]);

  const syncAttendanceToForm = useCallback(() => {
    const dayAtt = attendanceLogs.filter((a) => a.date === formDate);
    if (dayAtt.length === 0) {
      setFormMessage(`⚠️ Chưa có lượt quét điểm danh QR nào trong ngày ${formDate}.`);
      setTimeout(() => setFormMessage(""), 3000);
      return;
    }

    const counts: Record<string, { official: number; seasonal: number }> = {
      RO: { official: 0, seasonal: 0 },
      RMA: { official: 0, seasonal: 0 },
      BG: { official: 0, seasonal: 0 },
    };

    const seenWorkers = new Set<string>();
    dayAtt.forEach((rec) => {
      if (seenWorkers.has(rec.workerId)) return;
      seenWorkers.add(rec.workerId);
      const w = workers.find((wk) => wk.id === rec.workerId);
      const div = rec.scannedDivision || w?.division || "RO";
      const type = w?.type || "OFFICIAL";
      if (!counts[div]) counts[div] = { official: 0, seasonal: 0 };
      if (type === "SEASONAL") counts[div].seasonal += 1;
      else counts[div].official += 1;
    });

    const daytimeSlots = ["8h-9h", "9h-10h", "10h-11h", "11h-12h", "13h-14h", "14h-15h", "15h-16h", "16h-17h"];
    const fill = (n: number) => {
      const m: Record<string, number> = {};
      if (n > 0) daytimeSlots.forEach((s) => (m[s] = n));
      return m;
    };

    setFormOfficialWorkersRO(fill(counts.RO.official));
    setFormSeasonalWorkersRO(fill(counts.RO.seasonal));
    setFormHourlyWorkersRO({});
    setFormOfficialWorkersRMA(fill(counts.RMA.official));
    setFormSeasonalWorkersRMA(fill(counts.RMA.seasonal));
    setFormHourlyWorkersRMA({});
    setFormOfficialWorkersBG(fill(counts.BG.official));
    setFormSeasonalWorkersBG(fill(counts.BG.seasonal));
    setFormHourlyWorkersBG({});
    setFormMessage(`✅ Đã đồng bộ ${seenWorkers.size} nhân sự điểm danh QR vào bảng công ca!`);
    setTimeout(() => setFormMessage(""), 3000);
  }, [attendanceLogs, formDate, workers]);

  // Barcode / IMEI Scan in LoggingTab (Local-first + Delta Mark)
  const handleScanSubmit = useCallback(
    (rawVal: string) => {
      const code = (rawVal || "").trim().toUpperCase();
      if (!code) return;
      setScanInput("");

      const decl = declaredImeis.find((d) => d.imei === code);
      let targetProductId = decl?.productId;
      if (!targetProductId) {
        const prodMatch = products.find(
          (p) =>
            code.includes(p.code.toUpperCase()) ||
            code.includes(getProductModelCode(p.name, p.code).toUpperCase())
        );
        targetProductId = prodMatch?.id || formModelItems[0]?.productId || products[0]?.id;
      }
      if (!targetProductId) return;

      const curSlot = getCurrentHourSlot(formSlots);
      const scanId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newScan: ScannedImeiRecord = {
        id: scanId,
        imei: code,
        productId: targetProductId,
        date: formDate,
        slot: curSlot,
        timestamp: new Date().toISOString(),
      };
      setScannedImeis((prev) => [newScan, ...prev]);
      markDirty("imeis", { upsertedImeiKeys: [`scan:${scanId}`] });

      let found = false;
      const nextItems = formModelItems.map((it) => {
        if (isSameProduct(it.productId, targetProductId!, products)) {
          found = true;
          const prevVal = getModelSlotActual(it.hourlyActuals, curSlot);
          return {
            ...it,
            hourlyActuals: { ...it.hourlyActuals, [curSlot]: prevVal + 1 },
          };
        }
        return it;
      });
      if (!found) {
        nextItems.push({
          id: `scan-row-${Date.now()}`,
          productId: targetProductId,
          dailyPlan: 0,
          hourlyActuals: { [curSlot]: 1 },
        });
      }
      setFormModelItems(nextItems);
      commitFormToLogs(nextItems, `IMEI ${code} → +1 (${curSlot})`);
    },
    [declaredImeis, products, formModelItems, formSlots, formDate, markDirty, commitFormToLogs]
  );

  // MES Lens Filtered Lists & Daily Summaries
  const logsDates = useMemo(() => {
    const set = new Set<string>();
    productionLogs.forEach((l) => {
      if (l.date) set.add(l.date);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [productionLogs]);

  const displayProductionLogs = useMemo(() => {
    return productionLogs.filter((l) => {
      const matchDate = recordsFilterDate === "ALL" || l.date === recordsFilterDate;
      const matchDiv = filterDivision === "ALL" || l.productGroup === filterDivision;
      return matchDate && matchDiv;
    });
  }, [productionLogs, recordsFilterDate, filterDivision]);

  const hourlyChartData = useMemo(() => {
    const stdPerHour = INDUSTRIAL_STANDARDS.standardQtyPerManday / 8;
    const filteredLogs = productionLogs.filter((l) => {
      const matchDate = recordsFilterDate === "ALL" || l.date === recordsFilterDate;
      const matchDiv = filterDivision === "ALL" || l.productGroup === filterDivision;
      return matchDate && matchDiv;
    });

    return formSlots.map((slotName) => {
      let actualSum = 0;
      let eqSum = 0;
      let workerSum = 0;

      filteredLogs.forEach((l) => {
        const qty = getModelSlotActual(l.hourlyActuals, slotName);
        if (qty > 0) {
          actualSum += qty;
          eqSum += Math.round(qty * resolveLogEquivalentFactor(l, products));
        }
      });

      const dateSet = new Set(filteredLogs.map((l) => l.date));
      dateSet.forEach((dt) => {
        const dayLogs = filteredLogs.filter((l) => l.date === dt);
        const groupsSeen = new Set<ProductGroup>();
        dayLogs.forEach((l) => {
          if (groupsSeen.has(l.productGroup)) return;
          groupsSeen.add(l.productGroup);
          const off = l.hourlyOfficialWorkers?.[slotName] || 0;
          const sea = l.hourlySeasonalWorkers?.[slotName] || 0;
          const tot = l.hourlyWorkers?.[slotName] || 0;
          const hasAnyHourly =
            Object.keys(canonicalizeHourlyActuals(l.hourlyOfficialWorkers)).length > 0 ||
            Object.keys(canonicalizeHourlyActuals(l.hourlySeasonalWorkers)).length > 0 ||
            Object.keys(canonicalizeHourlyActuals(l.hourlyWorkers)).length > 0;
          if (off + sea > 0) {
            workerSum += off + sea;
          } else if (tot > 0) {
            workerSum += tot;
          } else if (!hasAnyHourly && l.workersCount > 0) {
            workerSum += l.workersCount;
          }
        });
      });

      const nsld =
        workerSum > 0 && eqSum > 0
          ? Number(((eqSum / (workerSum * stdPerHour)) * 100).toFixed(1))
          : 0;

      return {
        slotName,
        "Sản lượng (Cái)": actualSum,
        "Quy đổi (SP)": eqSum,
        "NSLĐ Đạt (%)": nsld,
      };
    });
  }, [formSlots, productionLogs, recordsFilterDate, filterDivision, products]);

  const dailySummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        shifts: Set<string>;
        recordsCount: number;
        uniqueLines: Set<string>;
        uniqueProducts: Set<string>;
        totalActual: number;
        totalEquivalent: number;
        totalWorkers: number;
      }
    >();

    productionLogs
      .filter((l) => filterDivision === "ALL" || l.productGroup === filterDivision)
      .forEach((l) => {
        const entry = map.get(l.date) || {
          date: l.date,
          shifts: new Set<string>(),
          recordsCount: 0,
          uniqueLines: new Set<string>(),
          uniqueProducts: new Set<string>(),
          totalActual: 0,
          totalEquivalent: 0,
          totalWorkers: 0,
        };
        const actual = calculateModelTotalActual(l.hourlyActuals) || Number(l.actualUnits) || 0;
        const eq =
          actual > 0 && Number(l.actualUnits) !== actual
            ? Math.round(actual * resolveLogEquivalentFactor(l, products))
            : Number(l.equivalentProducts) || 0;
        entry.shifts.add(l.shift);
        entry.recordsCount += 1;
        entry.uniqueLines.add(l.lineName);
        entry.uniqueProducts.add(getProductModelCode(l.productName, l.productId));
        entry.totalActual += actual;
        entry.totalEquivalent += eq;
        entry.totalWorkers += Number(l.workersCount) || 0;
        map.set(l.date, entry);
      });

    const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
    return Array.from(map.values())
      .map((e) => ({
        date: e.date,
        shiftCount: e.shifts.size,
        recordsCount: e.recordsCount,
        uniqueLines: Array.from(e.uniqueLines),
        uniqueProducts: Array.from(e.uniqueProducts),
        totalActual: e.totalActual,
        totalEquivalent: e.totalEquivalent,
        totalWorkers: Number(e.totalWorkers.toFixed(2)),
        avgProductivity:
          e.totalWorkers > 0
            ? Number(((e.totalEquivalent / (e.totalWorkers * std)) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [productionLogs, filterDivision, products]);

  const displayDailySummaries = useMemo(() => {
    if (recordsFilterDate === "ALL") return dailySummaries;
    return dailySummaries.filter((d) => d.date === recordsFilterDate);
  }, [dailySummaries, recordsFilterDate]);

  // =========================================================================
  // MONTHLY PLAN, TARGETS & DASHBOARD KPIs
  // =========================================================================
  const currentYearMonth = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}`;
  const [executionFilterType, setExecutionFilterType] = useState<"DAY" | "WEEK" | "MONTH">("MONTH");
  const [executionFilterDay, setExecutionFilterDay] = useState<number>(todayDateObj.getDate());
  const [executionFilterWeek, setExecutionFilterWeek] = useState<number>(1);
  const [isAddPlanModalOpen, setIsAddPlanModalOpen] = useState(false);
  const [selectedProductToAdd, setSelectedProductToAdd] = useState("");
  const [deletePlanModal, setDeletePlanModal] = useState<{
    isOpen: boolean;
    prodId: string;
    code: string;
  } | null>(null);

  const handleClearMonthlyPlanRow = useCallback(
    (prodId: string) => {
      const p = findProductByIdOrCode(prodId, products);
      setDeletePlanModal({
        isOpen: true,
        prodId,
        code: p?.code || prodId,
      });
    },
    [products]
  );

  const totalMonthlyPlanUnits = useMemo(() => {
    const ymPlan = monthlyPlan[currentYearMonth] || {};
    let totalUnconverted = 0;
    let total = 0;
    Object.entries(ymPlan).forEach(([prodId, dayMap]) => {
      const p = findProductByIdOrCode(prodId, products);
      if (!p) return;
      if (filterDivision !== "ALL" && p.group !== filterDivision) return;
      const sumDays = Object.values(dayMap || {}).reduce((s, v) => s + (Number(v) || 0), 0);
      totalUnconverted += sumDays;
      total += Math.round(sumDays * resolveLogEquivalentFactor({ productId: p.id, productName: p.name, equivalentFactor: p.factor }, products));
    });
    return { total, totalUnconverted };
  }, [monthlyPlan, currentYearMonth, products, filterDivision]);

  const monthlyPlanExecution = useMemo(() => {
    const ymPlan = monthlyPlan[currentYearMonth] || {};
    const yearWeeks = getStandardYearWeeks(selectedYear);
    const selectedWeekObj = yearWeeks.find((w) => w.id === executionFilterWeek);

    const uniqueProds = deduplicateProductDefinitions(products).filter(
      (p) => filterDivision === "ALL" || p.group === filterDivision
    );

    const rows = uniqueProds
      .map((product) => {
        let planQty = 0;
        if (executionFilterType === "MONTH") {
          for (let d = 1; d <= 31; d++) {
            planQty += getPlanQtyForProductDay(monthlyPlan, currentYearMonth, product.id, d, products);
          }
        } else if (executionFilterType === "DAY") {
          planQty = getPlanQtyForProductDay(
            monthlyPlan,
            currentYearMonth,
            product.id,
            executionFilterDay,
            products
          );
        } else if (executionFilterType === "WEEK" && selectedWeekObj) {
          selectedWeekObj.days.forEach((d) => {
            const dYm = d.dateStr.slice(0, 7);
            planQty += getPlanQtyForProductDay(monthlyPlan, dYm, product.id, d.dayNum, products);
          });
        }

        let actualQty = 0;
        productionLogs.forEach((l) => {
          if (!isSameProduct(l.productId, product.id, products)) return;
          const logActual = calculateModelTotalActual(l.hourlyActuals) || Number(l.actualUnits) || 0;
          if (executionFilterType === "MONTH") {
            if (l.date?.startsWith(currentYearMonth)) actualQty += logActual;
          } else if (executionFilterType === "DAY") {
            const targetDate = `${currentYearMonth}-${String(executionFilterDay).padStart(2, "0")}`;
            if (l.date === targetDate) actualQty += logActual;
          } else if (executionFilterType === "WEEK" && selectedWeekObj) {
            if (selectedWeekObj.days.some((d) => d.dateStr === l.date)) {
              actualQty += logActual;
            }
          }
        });

        const factor = resolveLogEquivalentFactor(
          { productId: product.id, productName: product.name, equivalentFactor: product.factor },
          products
        );
        const planEqQty = Math.round(planQty * factor);
        const actualEqQty = Math.round(actualQty * factor);
        const diffQty = actualQty - planQty;
        const progressPercent =
          planQty > 0 ? Number(((actualQty / planQty) * 100).toFixed(1)) : actualQty > 0 ? 100 : 0;

        const hasKeyInPlan =
          ymPlan[product.id] !== undefined ||
          Object.keys(ymPlan).some((k) => isSameProduct(k, product.id, products));

        return {
          product,
          planQty,
          planEqQty,
          actualQty,
          actualEqQty,
          diffQty,
          progressPercent,
          hasKeyInPlan,
        };
      })
      .filter((r) => r.planQty > 0 || r.actualQty > 0 || r.hasKeyInPlan);

    return rows;
  }, [
    monthlyPlan,
    currentYearMonth,
    selectedYear,
    executionFilterWeek,
    executionFilterType,
    executionFilterDay,
    products,
    filterDivision,
    productionLogs,
  ]);

  const handleExportMonthlyPlan = useCallback(() => {
    const rows = deduplicateProductDefinitions(products)
      .filter((p) => monthlyPlan[currentYearMonth]?.[p.id] !== undefined)
      .map((p) => {
        const row: Record<string, any> = {
          "Mã SP": p.code,
          "Tên Sản Phẩm": p.name,
          "Bộ Phận": p.group,
        };
        for (let d = 1; d <= 31; d++) {
          row[`Ngày ${d}`] = monthlyPlan[currentYearMonth]?.[p.id]?.[d] || 0;
        }
        return row;
      });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `KHSX_${currentYearMonth}`);
    XLSX.writeFile(wb, `KHSX_Thang_${currentYearMonth}.xlsx`);
  }, [products, monthlyPlan, currentYearMonth]);

  const handleSaveMonthlyPlanToCloud = useCallback(async () => {
    if (planAutoPushTimerRef.current) {
      clearTimeout(planAutoPushTimerRef.current);
      planAutoPushTimerRef.current = null;
    }
    const compacted = compactMonthlyPlan(prevPlanRef.current);
    writeLS(LS_KEYS.MONTHLY_PLAN, compacted);

    if (!isSupabaseConfigured) {
      setSyncStatus("local");
      showToastSuccess("Đã lưu KHSX Tháng vào bộ nhớ cục bộ (chưa kết nối Supabase).");
      return;
    }

    setIsSavingPlanCloud(true);
    setSyncStatus("syncing");
    try {
      await saveMonthlyPlan(compacted);
      const nowIso = new Date().toISOString();
      tableCursorsRef.current = { ...tableCursorsRef.current, plan: nowIso };
      writeTableCursors(tableCursorsRef.current);

      setDirtyState((prevDirty) => {
        const remaining = prevDirty.sections.filter((s) => s !== "plan");
        const nextDirty: DirtySyncState = { ...prevDirty, sections: remaining };
        writeDirtyState(nextDirty);
        setSyncStatus(remaining.length === 0 ? "synced" : "pending");
        return nextDirty;
      });

      const nowLabel = new Date().toLocaleTimeString("vi-VN");
      setLastSyncAt(nowLabel);
      writeLS(LS_KEYS.LAST_SYNC_AT, nowLabel);
      setSyncMessage(`Đã lưu & đẩy KHSX Tháng lên Supabase lúc ${nowLabel}`);
      showToastSuccess(`Đã đồng bộ Kế hoạch sản xuất Tháng lên Supabase (${nowLabel})!`);
    } catch (e: any) {
      const friendly = formatSupabaseError(e, "Lỗi đồng bộ KHSX Tháng lên Supabase");
      setSyncStatus("error");
      setSyncMessage(friendly);
      showToastError(friendly);
    } finally {
      setIsSavingPlanCloud(false);
    }
  }, [showToastSuccess, showToastError]);

  const handleMonthlyPlanUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const data = new Uint8Array(evt.target?.result as ArrayBuffer);
          const wb = XLSX.read(data, { type: "array" });
          const targetSheetName =
            wb.SheetNames.find((name) => {
              const lower = name.toLowerCase();
              return (
                lower.includes("khsx") ||
                lower.includes("kehoach") ||
                lower.includes("plan") ||
                lower.includes("monthly")
              );
            }) || wb.SheetNames[0];
          const sheet = wb.Sheets[targetSheetName];
          const rows = readSheetSmart(sheet);

          const importedMonths: Record<string, Record<string, Record<number, number>>> = {};
          let matchedRows = 0;

          rows.forEach((row) => {
            const codeVal = String(
              pickField(row, [
                "Mã SP",
                "Mã hàng",
                "MÃ HÀNG",
                "MaSP",
                "MaHang",
                "Mã sản phẩm",
                "Model",
                "Code",
                "productId",
                "product_id",
                "code",
              ]) || ""
            ).trim();
            if (!codeVal) return;

            const matched = findProductByIdOrCode(codeVal, products);
            if (!matched) return;

            const ymRaw = String(
              pickField(row, ["ym", "yearMonth", "Tháng", "Thang", "monthKey", "Kỳ"]) || ""
            ).trim();
            let rowYm = currentYearMonth;
            if (/^\d{4}[\/\-]\d{1,2}/.test(ymRaw)) {
              const m = ymRaw.match(/^(\d{4})[\/\-](\d{1,2})/);
              if (m) rowYm = `${m[1]}-${m[2].padStart(2, "0")}`;
            } else if (/^\d{1,2}[\/\-]\d{4}/.test(ymRaw)) {
              const m = ymRaw.match(/^(\d{1,2})[\/\-](\d{4})/);
              if (m) rowYm = `${m[2]}-${m[1].padStart(2, "0")}`;
            } else if (/^\d{1,2}$/.test(ymRaw)) {
              const mNum = parseInt(ymRaw, 10);
              if (mNum >= 1 && mNum <= 12) {
                rowYm = `${selectedYear}-${String(mNum).padStart(2, "0")}`;
              }
            }

            const dayMap: Record<number, number> = {};
            for (const [k, v] of Object.entries(row)) {
              const m = k.trim().match(/^(?:ngày\s*|ngay\s*|day\s*|n)?0?(\d{1,2})$/i);
              if (!m) continue;
              const dNum = parseInt(m[1], 10);
              if (dNum < 1 || dNum > 31) continue;
              const qNum = Math.max(0, Math.round(toNum(v, 0)));
              if (qNum > 0) {
                dayMap[dNum] = qNum;
              }
            }

            if (!importedMonths[rowYm]) importedMonths[rowYm] = {};
            importedMonths[rowYm][matched.id] = dayMap;
            matchedRows += 1;
          });

          if (matchedRows === 0) {
            showToastError(
              "Không nhận diện được mã hàng hoặc cột ngày (1–31) hợp lệ trong file Excel KHSX."
            );
            return;
          }

          const mergedPlanRaw: MonthlyPlanMap = { ...prevPlanRef.current };
          Object.entries(importedMonths).forEach(([ymKey, prodMap]) => {
            mergedPlanRaw[ymKey] = {
              ...(mergedPlanRaw[ymKey] || {}),
              ...prodMap,
            };
          });
          const nextPlan = compactMonthlyPlan(mergedPlanRaw);

          if (planAutoPushTimerRef.current) {
            clearTimeout(planAutoPushTimerRef.current);
            planAutoPushTimerRef.current = null;
          }
          planSkipAutoSyncRef.current = true;
          removedProductIdsRef.current.clear();

          prevPlanRef.current = nextPlan;
          writeLS(LS_KEYS.MONTHLY_PLAN, nextPlan);
          setMonthlyPlan(nextPlan);

          if (!isSupabaseConfigured) {
            markDirty("plan");
            showToastSuccess(
              `Đã import ${matchedRows} mã hàng KHSX tháng ${currentYearMonth} & tự động liên kết sang Nhật ký ca!`
            );
            return;
          }

          setIsSavingPlanCloud(true);
          setSyncStatus("syncing");
          try {
            await saveMonthlyPlan(nextPlan);
            const nowIso = new Date().toISOString();
            tableCursorsRef.current = { ...tableCursorsRef.current, plan: nowIso };
            writeTableCursors(tableCursorsRef.current);

            setDirtyState((prevDirty) => {
              const remaining = prevDirty.sections.filter((s) => s !== "plan");
              const nextDirty: DirtySyncState = { ...prevDirty, sections: remaining };
              writeDirtyState(nextDirty);
              setSyncStatus(remaining.length === 0 ? "synced" : "pending");
              return nextDirty;
            });

            const nowLabel = new Date().toLocaleTimeString("vi-VN");
            setLastSyncAt(nowLabel);
            writeLS(LS_KEYS.LAST_SYNC_AT, nowLabel);
            setSyncMessage(`Đã import & đồng bộ KHSX (${matchedRows} mã hàng) lên Supabase lúc ${nowLabel}`);
            showToastSuccess(
              `Đã import ${matchedRows} mã hàng KHSX, tự link Nhật ký ca & đẩy lên Supabase!`
            );
          } catch (pushErr: any) {
            markDirty("plan");
            const friendly = formatSupabaseError(
              pushErr,
              "Đã import KHSX vào máy nhưng đẩy Supabase gặp lỗi"
            );
            setSyncStatus("error");
            setSyncMessage(friendly);
            showToastError(friendly);
          } finally {
            setIsSavingPlanCloud(false);
          }
        } catch (err: any) {
          showToastError(err?.message || "Lỗi đọc file Excel KHSX");
        }
      };
      reader.readAsArrayBuffer(file);
      e.target.value = "";
    },
    [currentYearMonth, selectedYear, products, markDirty, showToastSuccess, showToastError]
  );

  // =========================================================================
  // HISTORY DATA & TARGETS
  // =========================================================================
  const [selectedTargetMonth, setSelectedTargetMonth] = useState<number>(selectedMonth);
  const [, setFocusedField] = useState<any>(null);

  const computeMergedYearMetrics = useCallback(
    (year: 2025 | 2026, baseMetrics: MonthlyMetric[]): MonthlyMetric[] => {
      const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
      return baseMetrics.map((m) => {
        const ym = `${year}-${String(m.month).padStart(2, "0")}`;
        const mLogs = productionLogs.filter(
          (l) =>
            l.date?.startsWith(ym) &&
            (filterDivision === "ALL" || l.productGroup === filterDivision)
        );
        if (m.manualOverride || mLogs.length === 0) {
          return m;
        }
        const actualProducts = mLogs.reduce(
          (s, l) => s + (calculateModelTotalActual(l.hourlyActuals) || Number(l.actualUnits) || 0),
          0
        );
        const equivalentProducts = mLogs.reduce(
          (s, l) => s + (Number(l.equivalentProducts) || 0),
          0
        );
        const productionMandays = Number(
          mLogs.reduce((s, l) => s + (Number(l.workersCount) || 0), 0).toFixed(1)
        );
        const laborProductivityPercent =
          productionMandays > 0
            ? Number(((equivalentProducts / (productionMandays * std)) * 100).toFixed(1))
            : null;
        return {
          ...m,
          actualProducts,
          equivalentProducts,
          productionMandays,
          laborProductivityPercent,
        };
      });
    },
    [productionLogs, filterDivision]
  );

  const processedMetrics2025 = useMemo(
    () => computeMergedYearMetrics(2025, metrics2025),
    [computeMergedYearMetrics, metrics2025]
  );
  const processedMetrics2026 = useMemo(
    () => computeMergedYearMetrics(2026, metrics2026),
    [computeMergedYearMetrics, metrics2026]
  );

  const displayMetrics = selectedYear === 2025 ? processedMetrics2025 : processedMetrics2026;

  const updateHistoryMetric = useCallback(
    (year: 2025 | 2026, month: number, field: keyof MonthlyMetric, rawValue: string) => {
      const numVal = rawValue === "" ? null : Number(rawValue);
      const setter = year === 2025 ? setMetrics2025 : setMetrics2026;
      setter((prev) =>
        prev.map((m) =>
          m.month === month
            ? {
                ...m,
                [field]: numVal !== null && Number.isFinite(numVal) ? numVal : null,
                manualOverride: true,
              }
            : m
        )
      );
    },
    []
  );

  const resetManualHistoryMetric = useCallback((year: 2025 | 2026, month: number) => {
    const setter = year === 2025 ? setMetrics2025 : setMetrics2026;
    setter((prev) =>
      prev.map((m) => (m.month === month ? { ...m, manualOverride: false } : m))
    );
  }, []);

  const syncHistoryFromLogs = useCallback(() => {
    const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
    const setter = historyYear === 2025 ? setMetrics2025 : setMetrics2026;
    setter((prev) =>
      prev.map((m) => {
        const ym = `${historyYear}-${String(m.month).padStart(2, "0")}`;
        const mLogs = productionLogs.filter((l) => l.date?.startsWith(ym));
        if (mLogs.length === 0) return m;
        const actual = mLogs.reduce(
          (s, l) => s + (calculateModelTotalActual(l.hourlyActuals) || Number(l.actualUnits) || 0),
          0
        );
        const eq = mLogs.reduce((s, l) => s + (Number(l.equivalentProducts) || 0), 0);
        const mandays = Number(mLogs.reduce((s, l) => s + (Number(l.workersCount) || 0), 0).toFixed(1));
        const lp = mandays > 0 ? Number(((eq / (mandays * std)) * 100).toFixed(1)) : m.laborProductivityPercent;
        return {
          ...m,
          actualProducts: actual,
          equivalentProducts: eq,
          productionMandays: mandays,
          laborProductivityPercent: lp,
          manualOverride: false,
        };
      })
    );
    showToastSuccess(`Đã đồng bộ số liệu năm ${historyYear} từ Nhật ký ca`);
  }, [historyYear, productionLogs, showToastSuccess]);

  const updateMonthlyTarget = useCallback((year: number, month: number, val: number) => {
    const safeVal = Number.isFinite(val) ? val : 110;
    setMonthlyTargets((prev) => ({
      ...prev,
      [`${year}-${month}`]: safeVal,
    }));
  }, []);

  const simulatedHistoryMetrics = useMemo(() => {
    const activeYearMetrics = historyYear === 2025 ? metrics2025 : processedMetrics2026;
    return activeYearMetrics.map((m) => {
      const m25 = metrics2025.find((x) => x.month === m.month);
      return {
        month: `T${m.month}`,
        monthNum: m.month,
        monthFullName: `Tháng ${m.month}`,
        hasActualData: m.laborProductivityPercent !== null,
        actualNSLD: m.laborProductivityPercent,
        nsld2025: m25?.laborProductivityPercent ?? null,
        targetNSLD: monthlyTargets[`${historyYear}-${m.month}`] ?? 110,
      };
    });
  }, [historyYear, metrics2025, processedMetrics2026, monthlyTargets]);

  const yearlyCumulativeCompareData = useMemo(() => {
    const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
    const calcYearCum = (arr: MonthlyMetric[]) => {
      let eq = 0;
      let md = 0;
      arr.forEach((m) => {
        if (m.equivalentProducts && m.productionMandays) {
          eq += m.equivalentProducts;
          md += m.productionMandays;
        }
      });
      return md > 0 ? Number(((eq / (md * std)) * 100).toFixed(1)) : 0;
    };
    return [
      {
        name: "Hiệu suất Lũy kế Năm",
        "Năm 2025": calcYearCum(metrics2025),
        "Năm 2026": calcYearCum(processedMetrics2026),
      },
    ];
  }, [metrics2025, processedMetrics2026]);

  // Dashboard KPIs
  const kpis = useMemo(() => {
    const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
    const monthLogs = productionLogs.filter(
      (l) =>
        l.date?.startsWith(currentYearMonth) &&
        (filterDivision === "ALL" || l.productGroup === filterDivision)
    );

    const logActual = monthLogs.reduce(
      (s, l) => s + (calculateModelTotalActual(l.hourlyActuals) || Number(l.actualUnits) || 0),
      0
    );
    const logEq = monthLogs.reduce((s, l) => s + (Number(l.equivalentProducts) || 0), 0);
    const logMandays = Number(monthLogs.reduce((s, l) => s + (Number(l.workersCount) || 0), 0).toFixed(2));
    const logOfficial = Number(monthLogs.reduce((s, l) => s + (Number(l.officialWorkers) || 0), 0).toFixed(2));
    const logSeasonal = Number(monthLogs.reduce((s, l) => s + (Number(l.seasonalWorkers) || 0), 0).toFixed(2));

    const curMonthMetric = displayMetrics.find((m) => m.month === selectedMonth);
    const currentJulyUnconverted = logActual > 0 ? logActual : curMonthMetric?.actualProducts || 0;
    const currentJulyEq = logEq > 0 ? logEq : curMonthMetric?.equivalentProducts || 0;
    const currentJulyMandays = logMandays > 0 ? logMandays : curMonthMetric?.productionMandays || 0;
    const currentJulyOfficial = logOfficial > 0 ? logOfficial : Math.round(currentJulyMandays * 0.72);
    const currentJulySeasonal =
      logSeasonal > 0 ? logSeasonal : Math.max(0, Number((currentJulyMandays - currentJulyOfficial).toFixed(1)));

    const currentJulyCompletionRate =
      totalMonthlyPlanUnits.total > 0
        ? Number(((currentJulyEq / totalMonthlyPlanUnits.total) * 100).toFixed(1))
        : 0;

    const currentJulyProductivity =
      currentJulyMandays > 0
        ? Number(((currentJulyEq / (currentJulyMandays * std)) * 100).toFixed(1))
        : curMonthMetric?.laborProductivityPercent || 0;

    let yrEq = 0;
    let yrMd = 0;
    displayMetrics.forEach((m) => {
      if (m.equivalentProducts && m.productionMandays) {
        yrEq += m.equivalentProducts;
        yrMd += m.productionMandays;
      }
    });
    const avgLaborProductivity =
      yrMd > 0 ? Number(((yrEq / (yrMd * std)) * 100).toFixed(1)) : 0;

    const bgRmaLogs = productionLogs.filter(
      (l) => l.date?.startsWith(currentYearMonth) && (l.productGroup === "BG" || l.productGroup === "RMA")
    );
    const combinedBgRmaEq = bgRmaLogs.reduce((s, l) => s + (Number(l.equivalentProducts) || 0), 0);
    const combinedBgRmaMandays = Number(bgRmaLogs.reduce((s, l) => s + (Number(l.workersCount) || 0), 0).toFixed(2));
    const combinedBgRmaLp =
      combinedBgRmaMandays > 0
        ? Number(((combinedBgRmaEq / (combinedBgRmaMandays * std)) * 100).toFixed(1))
        : 0;

    let plannedRevenue = 0;
    const ymPlan = monthlyPlan[currentYearMonth] || {};
    Object.entries(ymPlan).forEach(([prodId, dayMap]) => {
      const p = findProductByIdOrCode(prodId, products);
      if (!p) return;
      if (filterDivision !== "ALL" && p.group !== filterDivision) return;
      const qty = Object.values(dayMap || {}).reduce((s, v) => s + (Number(v) || 0), 0);
      plannedRevenue += qty * (Number(p.price) || 0);
    });

    let actualRevenue = 0;
    monthLogs.forEach((l) => {
      const p = findProductByIdOrCode(l.productId, products);
      const act = calculateModelTotalActual(l.hourlyActuals) || Number(l.actualUnits) || 0;
      actualRevenue += act * (Number(p?.price) || 2500000);
    });

    const monthTarget = monthlyTargets[`${selectedYear}-${selectedMonth}`] || 110;
    const yearTarget = INDUSTRIAL_STANDARDS.targetYearProductivity;

    return {
      currentJulyEq,
      currentJulyUnconverted,
      currentJulyCompletionRate,
      combinedBgRmaLp,
      combinedBgRmaEq,
      combinedBgRmaMandays,
      monthTarget,
      yearTarget,
      actualRevenue,
      plannedRevenue,
      avgLaborProductivity,
      currentJulyProductivity,
      currentJulyMandays,
      currentJulyOfficial,
      currentJulySeasonal,
    };
  }, [
    productionLogs,
    currentYearMonth,
    filterDivision,
    displayMetrics,
    selectedMonth,
    totalMonthlyPlanUnits.total,
    monthlyPlan,
    products,
    monthlyTargets,
    selectedYear,
  ]);

  // Dashboard comparison & trend charts
  const nsldComparisonData = useMemo(() => {
    const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
    if (laborViewMode === "monthly") {
      return displayMetrics.map((m) => ({
        name: `T${m.month}`,
        value: m.laborProductivityPercent || 0,
      }));
    }
    if (laborViewMode === "yearly") {
      return yearlyCumulativeCompareData
        .map((r) => [
          { name: "2025", value: r["Năm 2025"] },
          { name: "2026", value: r["Năm 2026"] },
        ])
        .flat();
    }
    if (laborViewMode === "daily") {
      return dailySummaries
        .slice(0, 14)
        .reverse()
        .map((d) => ({ name: d.date.slice(5), value: d.avgProductivity }));
    }
    const weeks = getWeeksInMonth(selectedYear, selectedMonth);
    return weeks.map((w) => {
      const wLogs = productionLogs.filter(
        (l) =>
          w.days.some((d) => d.dateStr === l.date) &&
          (filterDivision === "ALL" || l.productGroup === filterDivision)
      );
      const eq = wLogs.reduce((s, l) => s + (Number(l.equivalentProducts) || 0), 0);
      const md = wLogs.reduce((s, l) => s + (Number(l.workersCount) || 0), 0);
      return {
        name: `W${w.id}`,
        value: md > 0 ? Number(((eq / (md * std)) * 100).toFixed(1)) : 0,
      };
    });
  }, [
    laborViewMode,
    displayMetrics,
    yearlyCumulativeCompareData,
    dailySummaries,
    selectedYear,
    selectedMonth,
    productionLogs,
    filterDivision,
  ]);

  const monthlyComparisonChartData = useMemo(
    () =>
      displayMetrics.map((m) => ({
        month: `Tháng ${m.month}`,
        productivity: m.laborProductivityPercent || 0,
      })),
    [displayMetrics]
  );

  const yearlyChartData = useMemo(
    () =>
      yearlyCumulativeCompareData.flatMap((r) => [
        { year: "2025", productivity: r["Năm 2025"] },
        { year: "2026", productivity: r["Năm 2026"] },
      ]),
    [yearlyCumulativeCompareData]
  );

  const dailyChartData = useMemo(
    () =>
      dailySummaries
        .slice(0, 14)
        .reverse()
        .map((d) => ({
          date: d.date.slice(5),
          output: d.totalEquivalent,
          nsld: d.avgProductivity,
        })),
    [dailySummaries]
  );

  const weeklyChartData = useMemo(() => {
    const std = INDUSTRIAL_STANDARDS.standardQtyPerManday;
    return getWeeksInMonth(selectedYear, selectedMonth).map((w) => {
      const wLogs = productionLogs.filter(
        (l) =>
          w.days.some((d) => d.dateStr === l.date) &&
          (filterDivision === "ALL" || l.productGroup === filterDivision)
      );
      const output = wLogs.reduce((s, l) => s + (Number(l.equivalentProducts) || 0), 0);
      const md = wLogs.reduce((s, l) => s + (Number(l.workersCount) || 0), 0);
      return {
        week: `W${w.id}`,
        output,
        nsld: md > 0 ? Number(((output / (md * std)) * 100).toFixed(1)) : 0,
      };
    });
  }, [selectedYear, selectedMonth, productionLogs, filterDivision]);

  // Scrap & Quality Metrics (Local-first + Delta Dirty)
  const displayWeeklyScrap = useMemo(
    () => weeklyScrap.filter((w) => !w.month || w.month === scrapQualityMonth),
    [weeklyScrap, scrapQualityMonth]
  );
  const displayWeeklyDclrError = useMemo(
    () => weeklyDclrError.filter((w) => !w.month || w.month === scrapQualityMonth),
    [weeklyDclrError, scrapQualityMonth]
  );
  const chartMonthlyScrap = monthlyScrap;
  const chartWeeklyScrap = displayWeeklyScrap;
  const displayMonthlyDclrError = monthlyDclrError;
  const chartWeeklyDclrError = displayWeeklyDclrError;

  const updateScrapMetric = useCallback(
    (scope: "monthly" | "weekly", key: string | number, raw: string) => {
      const val = raw === "" ? null : Number(raw);
      if (scope === "monthly") {
        setMonthlyScrap((prev) =>
          prev.map((r) => (r.month === Number(key) ? { ...r, scrapCost: val } : r))
        );
      } else {
        setWeeklyScrap((prev) =>
          prev.map((r) => (r.week === String(key) ? { ...r, scrapCost: val } : r))
        );
      }
      markDirty("quality");
    },
    [markDirty]
  );

  const updateDclrErrorMetric = useCallback(
    (scope: "monthly" | "weekly", key: string | number, raw: string) => {
      const val = raw === "" ? null : Number(raw);
      if (scope === "monthly") {
        setMonthlyDclrError((prev) =>
          prev.map((r) => (r.month === Number(key) ? { ...r, errorRate: val } : r))
        );
      } else {
        setWeeklyDclrError((prev) =>
          prev.map((r) => (r.week === String(key) ? { ...r, errorRate: val } : r))
        );
      }
      markDirty("quality");
    },
    [markDirty]
  );

  // =========================================================================
  // PRODUCTS CONFIGURATION TAB (LOCAL-FIRST + DELTA TRACKING)
  // =========================================================================
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodFormName, setProdFormName] = useState("");
  const [prodFormCode, setProdFormCode] = useState("");
  const [prodFormGroup, setProdFormGroup] = useState<ProductGroup>("MLN");
  const [prodFormFactor, setProdFormFactor] = useState<number>(1.0);
  const [prodFormPrice, setProdFormPrice] = useState<number>(2000000);
  const [prodFormDescription, setProdFormDescription] = useState("");
  const [prodFormMessage, setProdFormMessage] = useState("");
  const [excelImportError, setExcelImportError] = useState("");
  const [excelImportSuccess, setExcelImportSuccess] = useState("");
  const [parsedExcelProducts, setParsedExcelProducts] = useState<ProductDefinition[]>([]);

  const handleEditProductClick = useCallback((p: ProductDefinition) => {
    setEditingProductId(p.id);
    setProdFormName(p.name);
    setProdFormCode(p.code);
    setProdFormGroup(p.group);
    setProdFormFactor(p.factor);
    setProdFormPrice(p.price || 0);
    setProdFormDescription(p.description || "");
    setProdFormMessage("");
  }, []);

  const handleCancelProductEdit = useCallback(() => {
    setEditingProductId(null);
    setProdFormName("");
    setProdFormCode("");
    setProdFormGroup("MLN");
    setProdFormFactor(1.0);
    setProdFormPrice(2000000);
    setProdFormDescription("");
    setProdFormMessage("");
  }, []);

  const handleSaveProduct = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!prodFormCode.trim() || !prodFormName.trim()) {
        setProdFormMessage("⚠️ Vui lòng nhập đầy đủ Mã SP và Tên sản phẩm.");
        return;
      }
      const nextId =
        editingProductId || `${prodFormGroup.toLowerCase()}-${Date.now().toString(36)}`;
      const nextProd: ProductDefinition = {
        id: nextId,
        code: prodFormCode.trim().toUpperCase(),
        name: prodFormName.trim(),
        group: prodFormGroup,
        factor: Number(prodFormFactor) || 1.0,
        price: Number(prodFormPrice) || 0,
        description: prodFormDescription.trim(),
        unit: "Cái",
      };

      setProducts((prev) => {
        const next = editingProductId
          ? prev.map((p) => (p.id === editingProductId ? nextProd : p))
          : [...prev, nextProd];
        return deduplicateProductDefinitions(next);
      });
      markDirty("products", { upsertedProductIds: [nextId] });
      setProdFormMessage(
        editingProductId
          ? "✅ Đã cập nhật thông số sản phẩm (Bấm Đồng bộ Cloud để lưu lên Supabase)!"
          : "✅ Đã thêm sản phẩm mới (Bấm Đồng bộ Cloud để lưu lên Supabase)!"
      );
      setEditingProductId(null);
      setTimeout(() => setProdFormMessage(""), 3000);
    },
    [
      editingProductId,
      prodFormCode,
      prodFormName,
      prodFormGroup,
      prodFormFactor,
      prodFormPrice,
      prodFormDescription,
      markDirty,
    ]
  );

  const handleDeleteProduct = useCallback(
    (id: string) => {
      setProducts((prev) => prev.filter((p) => p.id !== id));
      markDirty("products", { deletedProductIds: [id] });
      showToastSuccess("Đã xóa sản phẩm khỏi danh mục (Bấm Đồng bộ để cập nhật Cloud)");
    },
    [markDirty, showToastSuccess]
  );

  const handleExportProducts = useCallback(() => {
    const rows = deduplicateProductDefinitions(products).map((p) => ({
      "Mã SP": p.code,
      "Tên Sản Phẩm": p.name,
      "Phân Nhóm": p.group,
      "Hệ Số Quy Đổi": p.factor,
      "Đơn Giá (VND)": p.price || 0,
      "Mô Tả": p.description || "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Danh_Muc_San_Pham");
    XLSX.writeFile(wb, `Danh_Muc_San_Pham_Sunhouse.xlsx`);
  }, [products]);

  const handleExcelUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelImportError("");
    setExcelImportSuccess("");
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<Record<string, any>>(sheet);
        const parsed: ProductDefinition[] = [];
        json.forEach((row, idx) => {
          const code = String(row["Mã SP"] || row["Code"] || row["Mã hàng"] || "")
            .trim()
            .toUpperCase();
          const name = String(row["Tên Sản Phẩm"] || row["Name"] || code).trim();
          if (!code) return;
          const rawGroup = String(row["Phân Nhóm"] || row["Group"] || "MLN").toUpperCase();
          const group: ProductGroup =
            rawGroup.includes("BG") ? "BG" : rawGroup.includes("RMA") ? "RMA" : "MLN";
          const factor = Number(row["Hệ Số Quy Đổi"] || row["Factor"] || 1.0) || 1.0;
          const price = Number(row["Đơn Giá (VND)"] || row["Price"] || 0) || 0;
          parsed.push({
            id: `${group.toLowerCase()}-imp-${idx}-${code.toLowerCase()}`,
            code,
            name,
            group,
            factor,
            price,
            unit: "Cái",
            description: String(row["Mô Tả"] || ""),
          });
        });
        if (parsed.length === 0) {
          setExcelImportError("Không tìm thấy cột 'Mã SP' hợp lệ trong file Excel.");
          return;
        }
        setParsedExcelProducts(parsed);
        setExcelImportSuccess(`Đã phân tích ${parsed.length} sản phẩm. Nhấn xác nhận để nạp vào hệ thống.`);
      } catch (err: any) {
        setExcelImportError(err?.message || "Lỗi đọc file Excel");
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = "";
  }, []);

  const handleCancelExcelImport = useCallback(() => {
    setParsedExcelProducts([]);
    setExcelImportSuccess("");
    setExcelImportError("");
  }, []);

  const handleConfirmExcelImport = useCallback(() => {
    if (parsedExcelProducts.length === 0) return;
    setProducts((prev) => deduplicateProductDefinitions([...prev, ...parsedExcelProducts]));
    markDirty("products", { upsertedProductIds: parsedExcelProducts.map((p) => p.id) });
    setParsedExcelProducts([]);
    setExcelImportSuccess("");
    showToastSuccess("Đã nhập danh mục sản phẩm từ Excel! Bấm Đồng bộ để đẩy lên Cloud.");
  }, [parsedExcelProducts, markDirty, showToastSuccess]);

  // =========================================================================
  // WEEKLY REPORT TAB
  // =========================================================================
  const [selectedReportWeek, setSelectedReportWeek] = useState<number>(() => {
    const weeks = getStandardYearWeeks(selectedYear);
    const match = weeks.find((w) => w.days.some((d) => d.dateStr === todayStr));
    return match?.id || 1;
  });

  const weeklyReportData = useMemo(() => {
    const weeks = getStandardYearWeeks(selectedYear);
    const weekObj = weeks.find((w) => w.id === selectedReportWeek) || weeks[0];
    const days = weekObj?.days || [];

    const filteredProds = deduplicateProductDefinitions(products).filter(
      (p) => filterDivision === "ALL" || p.group === filterDivision
    );

    const rows = filteredProds
      .map((product) => {
        let totalPlan = 0;
        let totalActual = 0;
        const dayData = days.map((day) => {
          const ym = day.dateStr.slice(0, 7);
          const plan = getPlanQtyForProductDay(monthlyPlan, ym, product.id, day.dayNum, products);
          const actual = productionLogs
            .filter((l) => l.date === day.dateStr && isSameProduct(l.productId, product.id, products))
            .reduce(
              (s, l) => s + (calculateModelTotalActual(l.hourlyActuals) || Number(l.actualUnits) || 0),
              0
            );
          totalPlan += plan;
          totalActual += actual;
          return { plan, actual };
        });

        return {
          product,
          dayData,
          totalPlan,
          totalActual,
          diff: totalActual - totalPlan,
        };
      })
      .filter((r) => r.totalPlan > 0 || r.totalActual > 0);

    const dayTotals = days.map((day, idx) => {
      let plan = 0;
      let actual = 0;
      let planEq = 0;
      let actualEq = 0;
      rows.forEach((r) => {
        const d = r.dayData[idx];
        const factor = resolveLogEquivalentFactor(
          { productId: r.product.id, productName: r.product.name, equivalentFactor: r.product.factor },
          products
        );
        plan += d.plan;
        actual += d.actual;
        planEq += d.plan * factor;
        actualEq += d.actual * factor;
      });
      const dayLogs = productionLogs.filter(
        (l) =>
          l.date === day.dateStr &&
          (filterDivision === "ALL" || l.productGroup === filterDivision)
      );
      const workersCount = dayLogs.reduce((s, l) => s + (Number(l.workersCount) || 0), 0);
      return {
        plan,
        actual,
        planEq,
        actualEq,
        workers: Number(workersCount.toFixed(2)),
      };
    });

    const grandTotal = dayTotals.reduce(
      (acc, d) => ({
        plan: acc.plan + d.plan,
        actual: acc.actual + d.actual,
        planEq: acc.planEq + d.planEq,
        actualEq: acc.actualEq + d.actualEq,
        workers: Number((acc.workers + d.workers).toFixed(2)),
      }),
      { plan: 0, actual: 0, planEq: 0, actualEq: 0, workers: 0 }
    );

    return {
      weekObj,
      rows,
      dayTotals,
      grandTotal,
      cumulativePlanEq: grandTotal.planEq,
      cumulativeActualEq: grandTotal.actualEq,
    };
  }, [selectedYear, selectedReportWeek, products, filterDivision, monthlyPlan, productionLogs]);

  const handleExportWeeklyExcel = useCallback(() => {
    const rows = weeklyReportData.rows.map((r, i) => {
      const rec: Record<string, any> = {
        STT: i + 1,
        "Mã SP": r.product.code,
        "Tên Sản Phẩm": r.product.name,
        "Hệ số QĐ": r.product.factor,
      };
      weeklyReportData.weekObj?.days.forEach((d, idx) => {
        rec[`KH ${d.dayNum}/${d.monthNum}`] = r.dayData[idx].plan;
        rec[`TT ${d.dayNum}/${d.monthNum}`] = r.dayData[idx].actual;
      });
      rec["Tổng KH"] = r.totalPlan;
      rec["Tổng TT"] = r.totalActual;
      rec["Chênh Lệch"] = r.diff;
      return rec;
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Bao_Cao_W${selectedReportWeek}`);
    XLSX.writeFile(wb, `Bao_Cao_Tuan_W${selectedReportWeek}_${selectedYear}.xlsx`);
  }, [weeklyReportData, selectedReportWeek, selectedYear]);

  // =========================================================================
  // IMEI TRACKING TAB (LOCAL-FIRST + DELTA CLOUD SYNC)
  // =========================================================================
  const [selectedDeclareDate, setSelectedDeclareDate] = useState<string>(todayStr);
  const [selectedDeclareProductId, setSelectedDeclareProductId] = useState<string>("");
  const [declareImeiInput, setDeclareImeiInput] = useState<string>("");
  const [imeiSubTab, setImeiSubTab] = useState<"scanned" | "declared" | "compare">("scanned");
  const [imeiFilterDate, setImeiFilterDate] = useState<string>("");
  const [imeiSearchTerm, setImeiSearchTerm] = useState<string>("");
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [declareFilterDate, setDeclareFilterDate] = useState<string>("");
  const [declareSearchTerm, setDeclareSearchTerm] = useState<string>("");
  const [deleteDeclareConfirmImei, setDeleteDeclareConfirmImei] = useState<string | null>(null);
  const [compareStatusFilter, setCompareStatusFilter] = useState<
    "all" | "matched" | "missing" | "un-declared"
  >("all");

  const filteredDeclareProducts = useMemo(() => {
    if (!selectedDeclareDate) return [];
    const ym = selectedDeclareDate.slice(0, 7);
    const dayNum = parseInt(selectedDeclareDate.split("-")[2], 10);
    const ymPlan = monthlyPlan[ym] || {};
    const plannedIds = Object.keys(ymPlan).filter((pid) => (ymPlan[pid]?.[dayNum] || 0) > 0);
    if (plannedIds.length > 0) {
      return products.filter((p) => plannedIds.some((id) => isSameProduct(id, p.id, products)));
    }
    return products;
  }, [selectedDeclareDate, monthlyPlan, products]);

  useEffect(() => {
    if (
      filteredDeclareProducts.length > 0 &&
      !filteredDeclareProducts.some((p) => p.id === selectedDeclareProductId)
    ) {
      setSelectedDeclareProductId(filteredDeclareProducts[0].id);
    }
  }, [filteredDeclareProducts, selectedDeclareProductId]);

  const handleDeclareImeiSubmit = useCallback(
    (imeiRaw: string) => {
      const imei = (imeiRaw || "").trim().toUpperCase();
      if (!imei || !selectedDeclareProductId) return;
      if (declaredImeis.some((d) => d.imei === imei)) {
        showToastError(`IMEI ${imei} đã có trong danh sách khai báo.`);
        setDeclareImeiInput("");
        return;
      }
      setDeclaredImeis((prev) => [
        { imei, productId: selectedDeclareProductId, date: selectedDeclareDate },
        ...prev,
      ]);
      markDirty("imeis", { upsertedImeiKeys: [`decl:${imei}`] });
      setDeclareImeiInput("");
      showToastSuccess(`Đã khai báo IMEI ${imei}`);
    },
    [selectedDeclareProductId, declaredImeis, selectedDeclareDate, markDirty, showToastError, showToastSuccess]
  );

  const filteredScannedImeis = useMemo(() => {
    const q = imeiSearchTerm.trim().toUpperCase();
    return scannedImeis.filter((item) => {
      if (imeiFilterDate && item.date !== imeiFilterDate) return false;
      if (!q) return true;
      const prod = findProductByIdOrCode(item.productId, products);
      return (
        item.imei.toUpperCase().includes(q) ||
        (prod?.code || "").toUpperCase().includes(q) ||
        (prod?.name || "").toUpperCase().includes(q)
      );
    });
  }, [scannedImeis, imeiFilterDate, imeiSearchTerm, products]);

  const filteredDeclaredImeis = useMemo(() => {
    const q = declareSearchTerm.trim().toUpperCase();
    return declaredImeis.filter((item) => {
      if (declareFilterDate && item.date !== declareFilterDate) return false;
      if (!q) return true;
      const prod = findProductByIdOrCode(item.productId, products);
      return (
        item.imei.toUpperCase().includes(q) ||
        (prod?.code || "").toUpperCase().includes(q) ||
        (prod?.name || "").toUpperCase().includes(q)
      );
    });
  }, [declaredImeis, declareFilterDate, declareSearchTerm, products]);

  const handleDeleteScannedImei = useCallback(
    (id: string) => {
      setScannedImeis((prev) => prev.filter((x) => x.id !== id));
      markDirty("imeis", { deletedImeiKeys: [`scan:${id}`] });
      setDeleteConfirmId(null);
    },
    [markDirty]
  );

  const handleClearAllScannedImeis = useCallback(() => {
    setScannedImeis([]);
    markDirty("imeis", { clearedImeiTypes: ["scanned"] });
  }, [markDirty]);

  const handleDeleteDeclaredImei = useCallback(
    (imei: string) => {
      setDeclaredImeis((prev) => prev.filter((x) => x.imei !== imei));
      markDirty("imeis", { deletedImeiKeys: [`decl:${imei}`] });
      setDeleteDeclareConfirmImei(null);
    },
    [markDirty]
  );

  const handleClearAllDeclaredImeis = useCallback(() => {
    setDeclaredImeis([]);
    markDirty("imeis", { clearedImeiTypes: ["declared"] });
  }, [markDirty]);

  const comparisonRecords: ImeiComparisonRecord[] = useMemo(() => {
    const scannedMap = new Map<string, ScannedImeiRecord>();
    scannedImeis.forEach((s) => scannedMap.set(s.imei, s));
    const records: ImeiComparisonRecord[] = [];
    const seen = new Set<string>();

    declaredImeis.forEach((d) => {
      seen.add(d.imei);
      const scan = scannedMap.get(d.imei);
      records.push({
        imei: d.imei,
        productId: d.productId,
        declareDate: d.date,
        scanTimestamp: scan?.timestamp,
        scanSlot: scan?.slot,
        status: scan ? "matched" : "missing",
      });
    });

    scannedImeis.forEach((s) => {
      if (!seen.has(s.imei)) {
        records.push({
          imei: s.imei,
          productId: s.productId,
          scanTimestamp: s.timestamp,
          scanSlot: s.slot,
          status: "un-declared",
        });
      }
    });

    return records;
  }, [declaredImeis, scannedImeis]);

  const filteredComparisonRecords = useMemo(() => {
    const q = imeiSearchTerm.trim().toUpperCase();
    return comparisonRecords.filter((r) => {
      if (compareStatusFilter !== "all" && r.status !== compareStatusFilter) return false;
      if (imeiFilterDate) {
        const scanDate = r.scanTimestamp ? r.scanTimestamp.slice(0, 10) : "";
        if (r.declareDate !== imeiFilterDate && scanDate !== imeiFilterDate) return false;
      }
      if (!q) return true;
      return r.imei.toUpperCase().includes(q);
    });
  }, [comparisonRecords, compareStatusFilter, imeiFilterDate, imeiSearchTerm]);

  // =========================================================================
  // AI ANALYTICS (SERVER-SIDE PROXY)
  // =========================================================================
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<string>("");

  const handleTriggerAiAnalysis = useCallback(async () => {
    setIsAiLoading(true);
    setAiError(null);
    try {
      const resp = await fetch("/api/analyze-production", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedYear,
          selectedMonth,
          filterDivision,
          kpis,
          recentLogs: productionLogs.slice(0, 15),
          monthlyMetrics: displayMetrics,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || `HTTP ${resp.status}`);
      }
      setAiAnalysis(json.analysis || "");
    } catch (err: any) {
      setAiError(err?.message || "Không thể kết nối đến máy chủ phân tích AI.");
    } finally {
      setIsAiLoading(false);
    }
  }, [selectedYear, selectedMonth, filterDivision, kpis, productionLogs, displayMetrics]);

  // =========================================================================
  // SYSTEM DATA BACKUP & RESTORE (SUPPORTS JSON & MULTI-FORMAT EXCEL + AUTO-PUSH SUPABASE)
  // =========================================================================
  const [restoreMode, setRestoreMode] = useState<"merge" | "overwrite" | "replace">("overwrite");
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [restoreSummary, setRestoreSummary] = useState<{ ok: boolean; text: string } | null>(null);

  const handleExportFullBackup = useCallback(() => {
    const wb = XLSX.utils.book_new();
    const serialLogs = productionLogs.map((l) => ({
      ...l,
      hourlyActuals: JSON.stringify(compactNumberMap(l.hourlyActuals)),
      hourlyWorkers: JSON.stringify(compactNumberMap(l.hourlyWorkers)),
      hourlyOfficialWorkers: JSON.stringify(compactNumberMap(l.hourlyOfficialWorkers)),
      hourlySeasonalWorkers: JSON.stringify(compactNumberMap(l.hourlySeasonalWorkers)),
    }));
    const compactedPlan = compactMonthlyPlan(monthlyPlan);
    const planRows: { ym: string; productId: string; day: number; qty: number }[] = [];
    Object.entries(compactedPlan).forEach(([ym, prodMap]) => {
      Object.entries(prodMap || {}).forEach(([productId, dayMap]) => {
        Object.entries(dayMap || {}).forEach(([dayStr, qty]) => {
          const day = Number(dayStr);
          if (Number.isFinite(day) && Number(qty) > 0) {
            planRows.push({ ym, productId, day, qty: Number(qty) });
          }
        });
      });
    });

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(serialLogs), "1_NhatKyCa");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(products), "2_SanPham");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(workers), "3_NhanSu");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(attendanceLogs), "4_DiemDanhQR");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(metrics2025), "5_LichSu2025");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(metrics2026), "6_LichSu2026");
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        Object.entries(monthlyTargets).map(([key, target]) => ({ key, target }))
      ),
      "7_MucTieu"
    );
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(monthlyScrap), "8_ScrapThang");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(weeklyScrap), "9_ScrapTuan");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(declaredImeis), "10_IMEI_KhaiBao");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(scannedImeis), "11_IMEI_DaQuet");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(planRows), "12_KHSX_Thang");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(monthlyDclrError), "13_LoiDCLR_Thang");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(weeklyDclrError), "14_LoiDCLR_Tuan");
    XLSX.writeFile(wb, `Sunhouse_MES_FullBackup_${todayStr}.xlsx`);
    showToastSuccess("Đã xuất file Excel sao lưu đầy đủ toàn bộ dữ liệu (14 sheet)!");
  }, [
    productionLogs,
    products,
    workers,
    attendanceLogs,
    metrics2025,
    metrics2026,
    monthlyTargets,
    monthlyScrap,
    weeklyScrap,
    monthlyDclrError,
    weeklyDclrError,
    monthlyPlan,
    declaredImeis,
    scannedImeis,
    todayStr,
    showToastSuccess,
  ]);

  const handleExportJsonBackup = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: "2.0",
      data: {
        workers,
        attendanceLogs,
        products,
        productionLogs,
        monthlyPlan,
        monthlyTargets,
        metrics2025,
        metrics2026,
        monthlyScrap,
        weeklyScrap,
        monthlyDclrError,
        weeklyDclrError,
        declaredImeis,
        scannedImeis,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Sunhouse_MES_Backup_${todayStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToastSuccess("Đã xuất bản sao lưu JSON toàn hệ thống!");
  }, [
    workers,
    attendanceLogs,
    products,
    productionLogs,
    monthlyPlan,
    monthlyTargets,
    metrics2025,
    metrics2026,
    monthlyScrap,
    weeklyScrap,
    monthlyDclrError,
    weeklyDclrError,
    declaredImeis,
    scannedImeis,
    todayStr,
    showToastSuccess,
  ]);

  const applyBackupAndPushToCloud = useCallback(
    async (
      bundle: ParsedBackupBundle,
      fileTypeLabel: "JSON" | "Excel",
      isOverwrite: boolean,
      allSheetNames: string[] = []
    ) => {
      const touchedSet = new Set<SyncSectionKey>();
      if (bundle.workers) touchedSet.add("workers");
      if (bundle.products) touchedSet.add("products");
      if (bundle.productionLogs) touchedSet.add("logs");
      if (bundle.attendanceLogs) touchedSet.add("attendance");
      if (bundle.monthlyPlan) touchedSet.add("plan");
      if (bundle.monthlyTargets) touchedSet.add("targets");
      if (bundle.metrics2025) touchedSet.add("metrics2025");
      if (bundle.metrics2026) touchedSet.add("metrics2026");
      if (
        bundle.monthlyScrap ||
        bundle.weeklyScrap ||
        bundle.monthlyDclrError ||
        bundle.weeklyDclrError
      ) {
        touchedSet.add("quality");
      }
      if (bundle.declaredImeis || bundle.scannedImeis) {
        touchedSet.add("imeis");
      }

      const touched = Array.from(touchedSet);
      if (touched.length === 0) {
        const sheetListText =
          allSheetNames.length > 0
            ? `Các sheet tìm thấy trong file: ${allSheetNames.join(", ")}.`
            : "File không chứa dữ liệu hợp lệ.";
        const msg = `Không nhận diện được bảng dữ liệu nào trong file ${fileTypeLabel}. ${sheetListText}`;
        setRestoreSummary({ ok: false, text: msg });
        showToastError(msg);
        return;
      }

      // 1. Tính toán các mảng dữ liệu cuối cùng ngay lập tức (tránh React stale closure khi đẩy Supabase)
      const finalWorkers = bundle.workers
        ? isOverwrite
          ? bundle.workers
          : mergeByKey(prevWorkersRef.current, bundle.workers, (w) => w.id)
        : null;

      const finalProducts = bundle.products
        ? deduplicateProductDefinitions(
            isOverwrite ? bundle.products : [...productsRef.current, ...bundle.products]
          )
        : null;

      const finalLogs = bundle.productionLogs
        ? (isOverwrite
            ? bundle.productionLogs
            : mergeByKey(logsRef.current, bundle.productionLogs, (l) => l.id)
          ).sort((a, b) => b.date.localeCompare(a.date))
        : null;

      const finalAttendance = bundle.attendanceLogs
        ? (isOverwrite
            ? bundle.attendanceLogs
            : mergeByKey(prevAttRef.current, bundle.attendanceLogs, (a) => a.id)
          ).sort((a, b) => b.date.localeCompare(a.date))
        : null;

      const finalPlan = bundle.monthlyPlan
        ? compactMonthlyPlan(
            isOverwrite ? bundle.monthlyPlan : { ...prevPlanRef.current, ...bundle.monthlyPlan }
          )
        : null;

      const finalTargets = bundle.monthlyTargets
        ? isOverwrite
          ? bundle.monthlyTargets
          : { ...prevTargetsRef.current, ...bundle.monthlyTargets }
        : null;

      const finalM25 = bundle.metrics2025 || null;
      const finalM26 = bundle.metrics2026 || null;

      const finalMonthlyScrap = bundle.monthlyScrap || monthlyScrap;
      const finalWeeklyScrap = bundle.weeklyScrap || weeklyScrap;
      const finalMonthlyDclr = bundle.monthlyDclrError || monthlyDclrError;
      const finalWeeklyDclr = bundle.weeklyDclrError || weeklyDclrError;

      const finalDeclaredImeis = bundle.declaredImeis
        ? isOverwrite
          ? bundle.declaredImeis
          : mergeByKey(declaredImeisRef.current, bundle.declaredImeis, (d) => d.imei)
        : null;

      const finalScannedImeis = bundle.scannedImeis
        ? isOverwrite
          ? bundle.scannedImeis
          : mergeByKey(scannedImeisRef.current, bundle.scannedImeis, (s) => s.id)
        : null;

      // 2. Cập nhật React State + LocalStorage + Refs dưới cờ isHydratingRef
      isHydratingRef.current = true;
      try {
        if (finalWorkers) {
          prevWorkersRef.current = finalWorkers;
          setWorkers(finalWorkers);
          writeLS(LS_KEYS.WORKERS, finalWorkers);
        }
        if (finalProducts) {
          productsRef.current = finalProducts;
          setProducts(finalProducts);
          writeLS(LS_KEYS.PRODUCTS, finalProducts);
        }
        if (finalAttendance) {
          prevAttRef.current = finalAttendance;
          setAttendanceLogs(finalAttendance);
          writeLS(LS_KEYS.ATTENDANCE, finalAttendance);
        }
        if (finalPlan) {
          prevPlanRef.current = finalPlan;
          setMonthlyPlan(finalPlan);
          writeLS(LS_KEYS.MONTHLY_PLAN, finalPlan);
        }
        if (finalTargets) {
          prevTargetsRef.current = finalTargets;
          setMonthlyTargets(finalTargets);
          writeLS(LS_KEYS.MONTHLY_TARGETS, finalTargets);
        }
        if (finalM25) {
          prevM25Ref.current = finalM25;
          setMetrics2025(finalM25);
          writeLS(LS_KEYS.METRICS_2025, finalM25);
        }
        if (finalM26) {
          prevM26Ref.current = finalM26;
          setMetrics2026(finalM26);
          writeLS(LS_KEYS.METRICS_2026, finalM26);
        }
        if (bundle.monthlyScrap) {
          setMonthlyScrap(bundle.monthlyScrap);
          writeLS(LS_KEYS.MONTHLY_SCRAP, bundle.monthlyScrap);
        }
        if (bundle.weeklyScrap) {
          setWeeklyScrap(bundle.weeklyScrap);
          writeLS(LS_KEYS.WEEKLY_SCRAP, bundle.weeklyScrap);
        }
        if (bundle.monthlyDclrError) {
          setMonthlyDclrError(bundle.monthlyDclrError);
          writeLS(LS_KEYS.MONTHLY_DCLR_ERR, bundle.monthlyDclrError);
        }
        if (bundle.weeklyDclrError) {
          setWeeklyDclrError(bundle.weeklyDclrError);
          writeLS(LS_KEYS.WEEKLY_DCLR_ERR, bundle.weeklyDclrError);
        }
        if (finalDeclaredImeis) {
          declaredImeisRef.current = finalDeclaredImeis;
          setDeclaredImeis(finalDeclaredImeis);
          writeLS(LS_KEYS.DECLARED_IMEIS, finalDeclaredImeis);
        }
        if (finalScannedImeis) {
          scannedImeisRef.current = finalScannedImeis;
          setScannedImeis(finalScannedImeis);
          writeLS(LS_KEYS.SCANNED_IMEIS, finalScannedImeis);
        }

        if (finalLogs) {
          logsRef.current = finalLogs;
          setProductionLogs(finalLogs);
          writeLS(LS_KEYS.LOGS, finalLogs);
        }

        if (finalLogs || finalPlan || finalProducts) {
          const activeProds = finalProducts || productsRef.current;
          const activePlan = finalPlan || prevPlanRef.current;
          const activeLogs = finalLogs || logsRef.current;
          const curDate = formDateRef.current;
          const curShift = formShiftRef.current;
          const dayLogs = activeLogs.filter(
            (l) => l.date === curDate && (!curShift || l.shift === curShift)
          );

          setFormModelItems(
            buildFormItemsFromLogsAndPlan({
              dateStr: curDate,
              shift: curShift,
              productionLogs: activeLogs,
              monthlyPlan: activePlan,
              products: activeProds,
            })
          );

          if (finalLogs && dayLogs.length > 0) {
            const extraSlots: string[] = [];
            dayLogs.forEach((l) => {
              if (l.hourlyActuals) Object.keys(l.hourlyActuals).forEach((s) => extraSlots.push(s));
              if (l.hourlyWorkers) Object.keys(l.hourlyWorkers).forEach((s) => extraSlots.push(s));
              if (l.hourlyOfficialWorkers) Object.keys(l.hourlyOfficialWorkers).forEach((s) => extraSlots.push(s));
              if (l.hourlySeasonalWorkers) Object.keys(l.hourlySeasonalWorkers).forEach((s) => extraSlots.push(s));
            });
            if (extraSlots.length > 0) {
              setFormSlots(deduplicateAndSortSlots([...EXCEL_STANDARD_SLOTS, ...extraSlots]));
            }
          }

          if (finalLogs) {
            const roMaps = extractGroupWorkerMaps(activeLogs, curDate, "MLN", curShift);
            const rmaMaps = extractGroupWorkerMaps(activeLogs, curDate, "RMA", curShift);
            const bgMaps = extractGroupWorkerMaps(activeLogs, curDate, "BG", curShift);

            setFormOfficialWorkersRO(roMaps.official);
            setFormSeasonalWorkersRO(roMaps.seasonal);
            setFormHourlyWorkersRO(roMaps.total);
            setFormOfficialWorkersRMA(rmaMaps.official);
            setFormSeasonalWorkersRMA(rmaMaps.seasonal);
            setFormHourlyWorkersRMA(rmaMaps.total);
            setFormOfficialWorkersBG(bgMaps.official);
            setFormSeasonalWorkersBG(bgMaps.seasonal);
            setFormHourlyWorkersBG(bgMaps.total);
          }
        }
      } finally {
        setTimeout(() => {
          isHydratingRef.current = false;
        }, 80);
      }

      const detailParts: string[] = [];
      if (finalLogs) detailParts.push(`${finalLogs.length} nhật ký ca`);
      if (finalProducts) detailParts.push(`${finalProducts.length} SP`);
      if (finalWorkers) detailParts.push(`${finalWorkers.length} nhân sự`);
      if (finalAttendance) detailParts.push(`${finalAttendance.length} điểm danh`);
      if (finalPlan) detailParts.push(`KHSX ${Object.keys(finalPlan).length} tháng`);
      if (finalDeclaredImeis || finalScannedImeis) {
        detailParts.push(
          `IMEI ${finalDeclaredImeis?.length ?? 0}/${finalScannedImeis?.length ?? 0}`
        );
      }
      if (finalM25) detailParts.push(`LS 2025`);
      if (finalM26) detailParts.push(`LS 2026`);
      if (finalTargets) detailParts.push(`Mục tiêu`);
      if (touchedSet.has("quality")) detailParts.push(`Chất lượng/Scrap`);
      const statsText = detailParts.join(", ");

      // 3. Tự động đẩy trực tiếp lên Supabase Cloud nếu đã cấu hình
      if (!isSupabaseConfigured) {
        const nextDirty: DirtySyncState = {
          ...EMPTY_DIRTY_STATE,
          sections: touched,
        };
        setDirtyState(nextDirty);
        writeDirtyState(nextDirty);
        const msg = `Đã khôi phục ${touched.length} nhóm dữ liệu (${statsText}) vào máy cục bộ. Cấu hình Supabase để đẩy lên Cloud.`;
        setRestoreSummary({ ok: true, text: msg });
        showToastSuccess(msg);
        return;
      }

      setIsRestoringBackup(true);
      setSyncStatus("syncing");
      setSyncMessage("Đang đẩy dữ liệu vừa khôi phục lên Supabase Cloud...");
      try {
        // Phải đẩy bảng workers trước tiên để đảm bảo ràng buộc khóa ngoại attendance_records_worker_id_fkey
        if (finalWorkers) {
          await saveAllWorkers(finalWorkers);
        }
        const knownWorkers = finalWorkers || prevWorkersRef.current;

        const pushTasks: Promise<void>[] = [];
        if (finalAttendance && finalAttendance.length > 0) {
          pushTasks.push(upsertAttendanceDelta(finalAttendance, knownWorkers));
        }
        if (finalProducts) pushTasks.push(saveProducts(finalProducts));
        if (finalLogs) pushTasks.push(saveProductionLogs(finalLogs));
        if (finalPlan) pushTasks.push(saveMonthlyPlan(finalPlan));
        if (finalTargets) pushTasks.push(saveMonthlyTargets(finalTargets));
        if (finalM25) pushTasks.push(saveMonthlyMetrics(2025, finalM25));
        if (finalM26) pushTasks.push(saveMonthlyMetrics(2026, finalM26));
        if (touchedSet.has("quality")) {
          pushTasks.push(
            saveQualityReports({
              monthlyScrap: finalMonthlyScrap,
              weeklyScrap: finalWeeklyScrap,
              monthlyDclrError: finalMonthlyDclr,
              weeklyDclrError: finalWeeklyDclr,
            })
          );
        }
        if (finalDeclaredImeis || finalScannedImeis) {
          pushTasks.push(
            (async () => {
              if (isOverwrite && bundle.declaredImeis) {
                await clearImeiRecordsByType("declared");
              }
              if (isOverwrite && bundle.scannedImeis) {
                await clearImeiRecordsByType("scanned");
              }
              await upsertImeiRecordsDelta(finalDeclaredImeis || [], finalScannedImeis || []);
            })()
          );
        }

        await Promise.all(pushTasks);

        const nowIso = new Date().toISOString();
        const nextCursors: TableSyncCursors = { ...tableCursorsRef.current };
        touched.forEach((sec) => {
          nextCursors[sec] = nowIso;
        });
        tableCursorsRef.current = nextCursors;
        writeTableCursors(nextCursors);

        setDirtyState(EMPTY_DIRTY_STATE);
        writeDirtyState(EMPTY_DIRTY_STATE);

        const nowLabel = new Date().toLocaleTimeString("vi-VN");
        setLastSyncAt(nowLabel);
        writeLS(LS_KEYS.LAST_SYNC_AT, nowLabel);
        setSyncStatus("synced");
        setSyncMessage(`Đã khôi phục & đẩy ${touched.length} nhóm dữ liệu lên Supabase lúc ${nowLabel}`);

        const okMsg = `Khôi phục file ${fileTypeLabel} (${isOverwrite ? "Ghi đè" : "Hợp nhất"}) & đẩy thành công lên Supabase: ${statsText}.`;
        setRestoreSummary({ ok: true, text: okMsg });
        showToastSuccess(okMsg);
      } catch (e: any) {
        const friendly = formatSupabaseError(e, "Lỗi đẩy dữ liệu khôi phục lên Supabase");
        const nextDirty: DirtySyncState = {
          ...EMPTY_DIRTY_STATE,
          sections: touched,
        };
        setDirtyState(nextDirty);
        writeDirtyState(nextDirty);
        setSyncStatus("error");
        setSyncMessage(friendly);
        const warnMsg = `Đã nạp dữ liệu vào máy (${statsText}), nhưng đẩy lên Supabase gặp lỗi: ${friendly}`;
        setRestoreSummary({ ok: false, text: warnMsg });
        showToastError(warnMsg);
      } finally {
        setIsRestoringBackup(false);
        setStorageInfo(getLocalStorageUsage());
      }
    },
    [
      monthlyScrap,
      weeklyScrap,
      monthlyDclrError,
      weeklyDclrError,
      showToastSuccess,
      showToastError,
    ]
  );

  const handleImportFullBackup = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const isOverwrite = restoreMode === "overwrite" || restoreMode === "replace";
      const reader = new FileReader();
      setRestoreSummary(null);

      if (file.name.toLowerCase().endsWith(".json")) {
        reader.onload = async (evt) => {
          try {
            const parsed = JSON.parse(String(evt.target?.result || "{}"));
            const d = parsed.data || parsed;
            const bundle: ParsedBackupBundle = {
              workers: Array.isArray(d.workers) ? d.workers : undefined,
              attendanceLogs: Array.isArray(d.attendanceLogs) ? d.attendanceLogs : undefined,
              products: Array.isArray(d.products) ? d.products : undefined,
              productionLogs: Array.isArray(d.productionLogs) ? d.productionLogs : undefined,
              monthlyPlan:
                d.monthlyPlan && typeof d.monthlyPlan === "object"
                  ? compactMonthlyPlan(d.monthlyPlan)
                  : undefined,
              monthlyTargets:
                d.monthlyTargets && typeof d.monthlyTargets === "object"
                  ? d.monthlyTargets
                  : undefined,
              metrics2025: Array.isArray(d.metrics2025) ? d.metrics2025 : undefined,
              metrics2026: Array.isArray(d.metrics2026) ? d.metrics2026 : undefined,
              monthlyScrap: Array.isArray(d.monthlyScrap) ? d.monthlyScrap : undefined,
              weeklyScrap: Array.isArray(d.weeklyScrap) ? d.weeklyScrap : undefined,
              monthlyDclrError: Array.isArray(d.monthlyDclrError) ? d.monthlyDclrError : undefined,
              weeklyDclrError: Array.isArray(d.weeklyDclrError) ? d.weeklyDclrError : undefined,
              declaredImeis: Array.isArray(d.declaredImeis) ? d.declaredImeis : undefined,
              scannedImeis: Array.isArray(d.scannedImeis) ? d.scannedImeis : undefined,
              matchedSheets: ["JSON"],
              unmatchedSheets: [],
            };
            await applyBackupAndPushToCloud(bundle, "JSON", isOverwrite);
          } catch (err: any) {
            const msg = err?.message || "Lỗi đọc file sao lưu JSON";
            setRestoreSummary({ ok: false, text: msg });
            showToastError(msg);
          }
        };
        reader.readAsText(file);
      } else {
        reader.onload = async (evt) => {
          try {
            const data = new Uint8Array(evt.target?.result as ArrayBuffer);
            const wb = XLSX.read(data, { type: "array" });
            const bundle = parseSystemExcelBackup(wb, productsRef.current);
            await applyBackupAndPushToCloud(bundle, "Excel", isOverwrite, wb.SheetNames);
          } catch (err: any) {
            const msg = err?.message || "Lỗi đọc file sao lưu Excel";
            setRestoreSummary({ ok: false, text: msg });
            showToastError(msg);
          }
        };
        reader.readAsArrayBuffer(file);
      }

      e.target.value = "";
    },
    [restoreMode, applyBackupAndPushToCloud, showToastError]
  );

  return {
    // Personnel
    syncAttendanceToForm,
    workers,
    setWorkers,
    fetchWorkers,
    attendanceLogs,
    setAttendanceLogs,
    // Header & Nav
    showHeader,
    isScrolled,
    setActiveTab,
    activeTab,
    setFilterDivision,
    filterDivision,
    setSelectedYear,
    selectedYear,
    selectedMonth,
    setSelectedMonth,
    historyYear,
    setHistoryYear,
    setDashboardSubTab,
    dashboardSubTab,
    // Dashboard KPIs & Charts
    formDate,
    totalMonthlyPlanUnits,
    kpis,
    isRevenueVisible,
    setIsRevenueVisible,
    isPasswordInputVisible,
    setIsPasswordInputVisible,
    passwordInput,
    setPasswordInput,
    revenuePasswordError,
    setRevenuePasswordError,
    displayMetrics,
    setLaborViewMode,
    laborViewMode,
    nsldComparisonData,
    productionLogs,
    handleEditLog,
    handleDeleteLog,
    handleDeepSync: syncTwoWay,
    chartMonthlyScrap,
    chartWeeklyScrap,
    displayMonthlyDclrError,
    chartWeeklyDclrError,
    scrapQualityMonth,
    setScrapQualityMonth,
    displayWeeklyScrap,
    updateScrapMetric,
    displayWeeklyDclrError,
    updateDclrErrorMetric,
    setChartTimeDimension,
    chartTimeDimension,
    monthlyComparisonChartData,
    yearlyChartData,
    dailyChartData,
    weeklyChartData,
    // IMEI Tracking
    selectedDeclareDate,
    setSelectedDeclareDate,
    filteredDeclareProducts,
    selectedDeclareProductId,
    setSelectedDeclareProductId,
    declareImeiInput,
    setDeclareImeiInput,
    handleDeclareImeiSubmit,
    setImeiSubTab,
    imeiSubTab,
    scannedImeis,
    setScannedImeis,
    declaredImeis,
    setDeclaredImeis,
    filteredScannedImeis,
    imeiFilterDate,
    setImeiFilterDate,
    imeiSearchTerm,
    setImeiSearchTerm,
    products,
    deleteConfirmId,
    setDeleteConfirmId,
    handleDeleteScannedImei,
    handleClearAllScannedImeis,
    filteredDeclaredImeis,
    declareFilterDate,
    setDeclareFilterDate,
    declareSearchTerm,
    setDeclareSearchTerm,
    deleteDeclareConfirmImei,
    setDeleteDeclareConfirmImei,
    handleDeleteDeclaredImei,
    handleClearAllDeclaredImeis,
    comparisonRecords,
    setCompareStatusFilter,
    compareStatusFilter,
    filteredComparisonRecords,
    // Logging Form
    formMessage,
    setFormMessage,
    handleAddLog,
    handleDateChange,
    formShift,
    handleShiftChange,
    formLineId,
    setFormLineId,
    formTechnician,
    setFormTechnician,
    newSlotInput,
    setNewSlotInput,
    handleAddSlot,
    scanInput,
    setScanInput,
    handleScanSubmit,
    formSlots,
    setFormSlots,
    handleDeleteSlot,
    formModelItems,
    setFormModelItems,
    handleUpdateItem,
    handleUpdateItemHourly,
    getPrevDayLeftover,
    getPrevDayNetBalance,
    handleRemoveItem,
    handleAddNewItem,
    handleSyncModelsFromMonthlyPlan,
    displayTotalActualQty,
    displayTotalPlanQty,
    displayTotalRemainingQty,
    displayTotalEqQty,
    formOfficialWorkersRO,
    formSeasonalWorkersRO,
    formHourlyWorkersRO,
    formAggregates,
    formOfficialWorkersRMA,
    formSeasonalWorkersRMA,
    formHourlyWorkersRMA,
    formOfficialWorkersBG,
    formSeasonalWorkersBG,
    formHourlyWorkersBG,
    handleUpdateOfficialWorkerRO,
    formOfficialCountRO,
    handleUpdateSeasonalWorkerRO,
    formSeasonalCountRO,
    handleUpdateHourlyWorkerRO,
    formWorkersCountRO,
    handleUpdateOfficialWorkerRMA,
    formOfficialCountRMA,
    handleUpdateSeasonalWorkerRMA,
    formSeasonalCountRMA,
    handleUpdateHourlyWorkerRMA,
    formWorkersCountRMA,
    handleUpdateOfficialWorkerBG,
    formOfficialCountBG,
    handleUpdateSeasonalWorkerBG,
    formSeasonalCountBG,
    handleUpdateHourlyWorkerBG,
    formWorkersCountBG,
    formWorkersCount,
    formHourlyChartData,
    dailySummaries,
    setLoggingSubTab,
    loggingSubTab,
    recordsFilterDate,
    setRecordsFilterDate,
    logsDates,
    displayProductionLogs,
    hourlyChartData,
    displayDailySummaries,
    setFormDate,
    handleCommitItemHourly,
    handleCommitItemDailyPlan,
    handleCommitWorkerDraft,
    handleDeduplicateLogs,
    // Monthly Plan
    setSelectedProductToAdd,
    setIsAddPlanModalOpen,
    handleExportMonthlyPlan,
    handleMonthlyPlanUpload,
    handleSaveMonthlyPlanToCloud,
    isSavingPlanCloud,
    monthlyPlan,
    currentYearMonth,
    handleClearMonthlyPlanRow,
    setMonthlyPlan,
    setExecutionFilterType,
    executionFilterType,
    executionFilterDay,
    setExecutionFilterDay,
    executionFilterWeek,
    setExecutionFilterWeek,
    monthlyPlanExecution,
    // Products Config
    editingProductId,
    setEditingProductId,
    prodFormName,
    setProdFormName,
    prodFormCode,
    setProdFormCode,
    prodFormGroup,
    setProdFormGroup,
    prodFormFactor,
    setProdFormFactor,
    prodFormPrice,
    setProdFormPrice,
    prodFormDescription,
    setProdFormDescription,
    prodFormMessage,
    setProdFormMessage,
    handleExportProducts,
    handleExcelUpload,
    excelImportError,
    excelImportSuccess,
    parsedExcelProducts,
    handleCancelExcelImport,
    handleConfirmExcelImport,
    handleEditProductClick,
    handleDeleteProduct,
    handleSaveProduct,
    handleCancelProductEdit,
    // Weekly Report
    selectedReportWeek,
    setSelectedReportWeek,
    handleExportWeeklyExcel,
    weeklyReportData,
    // History Data & Targets
    metrics2025,
    processedMetrics2026,
    updateHistoryMetric,
    resetManualHistoryMetric,
    setFocusedField,
    simulatedHistoryMetrics,
    yearlyCumulativeCompareData,
    selectedTargetMonth,
    setSelectedTargetMonth,
    monthlyTargets,
    updateMonthlyTarget,
    setMonthlyTargets,
    syncHistoryFromLogs,
    // AI Analytics
    handleTriggerAiAnalysis,
    isAiLoading,
    aiError,
    aiAnalysis,
    // System Data & Modals & Manual Sync Controls
    handleExportFullBackup,
    handleExportJsonBackup,
    handleImportFullBackup,
    restoreMode,
    setRestoreMode,
    isRestoringBackup,
    restoreSummary,
    deletePlanModal,
    setDeletePlanModal,
    isAddPlanModalOpen,
    selectedProductToAdd,
    pendingPastDate,
    setPendingPastDate,
    isInitialLoading,
    syncStatus,
    syncMessage,
    dirtySections: dirtyState.sections,
    dirtyCount: dirtyState.sections.length,
    lastSyncAt,
    refreshFromCloud,
    refreshPersonnelFromCloud,
    syncTwoWay,
    pushDirtyToSupabase,
    handleSaveAndPushProductionResult,
    isSavingProductionCloud,
    isSupabaseConfigured: supabaseConfigured,
    syncEntireSystem: syncTwoWay,
    pushAllDataToSupabase,
    storageInfo,
    handleOptimizeStorage,
    toastError,
    setToastError,
    toastSuccess,
    setToastSuccess,
  };
}
