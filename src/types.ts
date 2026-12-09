export type ProductGroup = "MLN" | "BG" | "RMA";

export type WorkerDivision = "RO" | "BG" | "RMA";

export type WorkerType = "OFFICIAL" | "SEASONAL" | "PROBATION";

export interface Worker {
  id: string;
  name: string;
  division: WorkerDivision;
  type: WorkerType;
  qrCode: string;
  imageUrl?: string;
}

export interface AttendanceRecord {
  id: string;
  workerId: string;
  date: string; // YYYY-MM-DD
  slot?: string;
  checkInTime: string;
  checkOutTime?: string;
  scannedDivision?: WorkerDivision;
}

export interface ProductDefinition {
  id: string;
  name: string;
  group: ProductGroup;
  code: string;
  factor: number;
  description?: string;
  price?: number;
  unit?: string;
}

export interface ProductionLine {
  id: string;
  name: string;
  division: ProductGroup;
}

export interface ProductionLog {
  id: string;
  date: string; // YYYY-MM-DD
  shift: string;
  lineId: string;
  lineName: string;
  productId: string;
  productName: string;
  productGroup: ProductGroup;
  actualUnits: number;
  workersCount: number;
  officialWorkers?: number;
  seasonalWorkers?: number;
  equivalentFactor: number;
  equivalentProducts: number;
  laborProductivityPercent: number;
  technicianName: string;
  hourlyActuals?: Record<string, number>;
  hourlyWorkers?: Record<string, number>;
  hourlyOfficialWorkers?: Record<string, number>;
  hourlySeasonalWorkers?: Record<string, number>;
  dailyPlan?: number;
  delayedWeeklyQty?: number;
}

export interface MonthlyMetric {
  month: number;
  laborProductivityPercent: number | null;
  actualProducts: number | null;
  equivalentProducts: number | null;
  productionMandays: number | null;
  manualOverride?: boolean;
}

export interface WeeklyAttendance {
  week: string;
  officialWorkers: number;
  seasonalWorkers: number;
  totalWorkers: number;
  attendanceRate: number;
}

export interface MonthlyScrapReport {
  month: number;
  scrapCost: number | null;
}

export interface WeeklyScrapReport {
  week: string;
  scrapCost: number | null;
  month?: number;
}

export interface WeeklyDclreErrorRate {
  week: string;
  errorRate: number | null;
  month?: number;
}

export interface MonthlyDclreErrorRate {
  month: number;
  errorRate: number | null;
}

export interface DailyReportRowGas {
  date: string;
  model: string;
  planQty: number;
  actualQty: number;
  workers: number;
  note?: string;
}

export interface DailyReportRowAssembly {
  date: string;
  model: string;
  planQty: number;
  actualQty: number;
  workers: number;
  note?: string;
}

export interface CombinedDailyReportRow {
  date: string;
  roActual: number;
  bgActual: number;
  rmaActual: number;
  totalWorkers: number;
  productivityPercent: number;
}

export interface ScannedImeiRecord {
  id: string;
  imei: string;
  productId: string;
  date: string;
  slot: string;
  timestamp: string;
}

export interface DeclaredImeiRecord {
  imei: string;
  productId: string;
  date: string;
}

export interface ImeiComparisonRecord {
  imei: string;
  productId: string;
  declareDate?: string;
  scanTimestamp?: string;
  scanSlot?: string;
  status: "matched" | "missing" | "un-declared";
}
