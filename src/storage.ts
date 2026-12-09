import { supabase, isSupabaseConfigured } from './supabaseClient';
import {
  Worker,
  AttendanceRecord,
  ProductDefinition,
  ProductionLog,
  MonthlyMetric,
  ScannedImeiRecord,
  DeclaredImeiRecord,
  MonthlyScrapReport,
  WeeklyScrapReport,
  MonthlyDclreErrorRate,
  WeeklyDclreErrorRate,
} from './types';

export const LS_KEYS = {
  WORKERS: 'sunhouse_workers_v1',
  ATTENDANCE: 'sunhouse_attendance_v1',
  PRODUCTS: 'sunhouse_products_v1',
  LOGS: 'sunhouse_production_logs_v1',
  MONTHLY_PLAN: 'sunhouse_monthly_plan_v1',
  MONTHLY_TARGETS: 'sunhouse_monthly_targets_v1',
  METRICS_2025: 'sunhouse_metrics_2025_v1',
  METRICS_2026: 'sunhouse_metrics_2026_v1',
  SCANNED_IMEIS: 'sunhouse_scanned_imeis_v1',
  DECLARED_IMEIS: 'sunhouse_declared_imeis_v1',
  MONTHLY_SCRAP: 'sunhouse_monthly_scrap_v1',
  WEEKLY_SCRAP: 'sunhouse_weekly_scrap_v1',
  MONTHLY_DCLR_ERR: 'sunhouse_monthly_dclr_err_v1',
  WEEKLY_DCLR_ERR: 'sunhouse_weekly_dclr_err_v1',
  DIRTY_STATE: 'sunhouse_dirty_sync_v1',
  LAST_SYNC_AT: 'sunhouse_last_sync_at_v1',
};

export type SyncSectionKey =
  | 'workers'
  | 'attendance'
  | 'products'
  | 'logs'
  | 'plan'
  | 'targets'
  | 'metrics2025'
  | 'metrics2026'
  | 'imeis'
  | 'quality';

export interface DirtySyncState {
  sections: SyncSectionKey[];
  upsertedLogIds: string[];
  deletedLogIds: string[];
  upsertedWorkerIds: string[];
  deletedWorkerIds: string[];
  upsertedAttendanceIds: string[];
  deletedAttendanceIds: string[];
  upsertedProductIds: string[];
  deletedProductIds: string[];
  upsertedImeiKeys: string[]; // 'decl:<imei>' or 'scan:<id>'
  deletedImeiKeys: string[];
  clearedImeiTypes: ('declared' | 'scanned')[];
}

export const EMPTY_DIRTY_STATE: DirtySyncState = {
  sections: [],
  upsertedLogIds: [],
  deletedLogIds: [],
  upsertedWorkerIds: [],
  deletedWorkerIds: [],
  upsertedAttendanceIds: [],
  deletedAttendanceIds: [],
  upsertedProductIds: [],
  deletedProductIds: [],
  upsertedImeiKeys: [],
  deletedImeiKeys: [],
  clearedImeiTypes: [],
};

export function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeLS<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('LocalStorage write skipped:', e);
  }
}

export function readDirtyState(): DirtySyncState {
  const raw = readLS<Partial<DirtySyncState>>(LS_KEYS.DIRTY_STATE, EMPTY_DIRTY_STATE);
  return {
    sections: Array.isArray(raw.sections) ? raw.sections : [],
    upsertedLogIds: Array.isArray(raw.upsertedLogIds) ? raw.upsertedLogIds : [],
    deletedLogIds: Array.isArray(raw.deletedLogIds) ? raw.deletedLogIds : [],
    upsertedWorkerIds: Array.isArray(raw.upsertedWorkerIds) ? raw.upsertedWorkerIds : [],
    deletedWorkerIds: Array.isArray(raw.deletedWorkerIds) ? raw.deletedWorkerIds : [],
    upsertedAttendanceIds: Array.isArray(raw.upsertedAttendanceIds) ? raw.upsertedAttendanceIds : [],
    deletedAttendanceIds: Array.isArray(raw.deletedAttendanceIds) ? raw.deletedAttendanceIds : [],
    upsertedProductIds: Array.isArray(raw.upsertedProductIds) ? raw.upsertedProductIds : [],
    deletedProductIds: Array.isArray(raw.deletedProductIds) ? raw.deletedProductIds : [],
    upsertedImeiKeys: Array.isArray(raw.upsertedImeiKeys) ? raw.upsertedImeiKeys : [],
    deletedImeiKeys: Array.isArray(raw.deletedImeiKeys) ? raw.deletedImeiKeys : [],
    clearedImeiTypes: Array.isArray(raw.clearedImeiTypes) ? raw.clearedImeiTypes : [],
  };
}

export function writeDirtyState(state: DirtySyncState): void {
  writeLS(LS_KEYS.DIRTY_STATE, state);
}

// Helper: Upsert theo từng lô (200 dòng/request) để không vượt giới hạn payload của Supabase Free Tier
async function upsertInChunks(table: string, rows: any[], chunkSize = 200): Promise<void> {
  if (!supabase || !isSupabaseConfigured || rows.length === 0) return;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).upsert(chunk);
    if (error) throw new Error(`[${table}] ${error.message}`);
  }
}

// Helper: Delete hàng loạt bằng .in() để gộp nhiều dòng thành 1 query duy nhất
async function deleteInChunks(table: string, ids: string[], chunkSize = 200): Promise<void> {
  if (!supabase || !isSupabaseConfigured || ids.length === 0) return;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).delete().in('id', chunk);
    if (error) throw new Error(`[${table} delete] ${error.message}`);
  }
}

// =========================================================================
// MAPPERS
// =========================================================================

function mapWorkerFromDb(row: any): Worker {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    division: (row.division || 'RO') as Worker['division'],
    type: (row.type || 'OFFICIAL') as Worker['type'],
    qrCode: String(row.qr_code || row.id),
    imageUrl: row.image_url || undefined,
  };
}

function mapWorkerToDb(w: Worker) {
  return {
    id: w.id,
    name: w.name,
    division: w.division,
    type: w.type,
    qr_code: w.qrCode || w.id,
    image_url: w.imageUrl || null,
    updated_at: new Date().toISOString(),
  };
}

function mapAttendanceFromDb(row: any): AttendanceRecord {
  return {
    id: String(row.id),
    workerId: String(row.worker_id),
    date: String(row.date),
    slot: row.slot || undefined,
    checkInTime: String(row.check_in_time),
    checkOutTime: row.check_out_time || undefined,
    scannedDivision: row.scanned_division || undefined,
  };
}

function mapAttendanceToDb(r: AttendanceRecord) {
  return {
    id: r.id,
    worker_id: r.workerId,
    date: r.date,
    slot: r.slot || null,
    check_in_time: r.checkInTime,
    check_out_time: r.checkOutTime || null,
    scanned_division: r.scannedDivision || null,
    updated_at: new Date().toISOString(),
  };
}

function mapProductFromDb(row: any): ProductDefinition {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    group: (row.group || 'MLN') as ProductDefinition['group'],
    code: String(row.code || ''),
    factor: Number(row.factor) || 1.0,
    description: row.description || '',
    price: row.price !== null && row.price !== undefined ? Number(row.price) : undefined,
  };
}

function mapProductToDb(p: ProductDefinition) {
  return {
    id: p.id,
    name: p.name,
    group: p.group,
    code: p.code,
    factor: Number(p.factor) || 1.0,
    description: p.description || '',
    price: p.price ?? null,
    updated_at: new Date().toISOString(),
  };
}

function mapLogFromDb(row: any): ProductionLog {
  return {
    id: String(row.id),
    date: String(row.date || row.work_date || ''),
    shift: String(row.shift || 'Ca HC (08:00 - 17:00)'),
    lineId: String(row.line_id || 'dcro'),
    lineName: String(row.line_name || 'Dây chuyền Lắp Ráp RO (DCRO)'),
    productId: String(row.product_id || row.product_code || ''),
    productName: String(row.product_name || row.product_code || ''),
    productGroup: (row.product_group || 'MLN') as ProductionLog['productGroup'],
    actualUnits: Number(row.actual_units ?? row.quantity ?? 0),
    workersCount: Number(row.workers_count ?? 0),
    officialWorkers: Number(row.official_workers ?? 0),
    seasonalWorkers: Number(row.seasonal_workers ?? 0),
    equivalentFactor: Number(row.equivalent_factor ?? 1.0),
    equivalentProducts: Number(row.equivalent_products ?? 0),
    laborProductivityPercent: Number(row.labor_productivity_percent ?? 0),
    technicianName: String(row.technician_name || 'Nguyễn Minh Hoàng Khiêm ( DCLR )'),
    dailyPlan: row.daily_plan !== null && row.daily_plan !== undefined ? Number(row.daily_plan) : undefined,
    delayedWeeklyQty:
      row.delayed_weekly_qty !== null && row.delayed_weekly_qty !== undefined
        ? Number(row.delayed_weekly_qty)
        : undefined,
    hourlyActuals: row.hourly_actuals || {},
    hourlyWorkers: row.hourly_workers || {},
    hourlyOfficialWorkers: row.hourly_official_workers || {},
    hourlySeasonalWorkers: row.hourly_seasonal_workers || {},
  };
}

function mapLogToDb(log: ProductionLog) {
  return {
    id: log.id,
    work_date: log.date,
    department: log.productGroup === 'BG' ? 'BG' : log.productGroup === 'RMA' ? 'RMA' : 'RO',
    product_code: log.productId,
    shift: log.shift,
    quantity: Number(log.actualUnits) || 0,
    status: 'OK',
    date: log.date,
    line_id: log.lineId,
    line_name: log.lineName,
    product_id: log.productId,
    product_name: log.productName,
    product_group: log.productGroup,
    actual_units: Number(log.actualUnits) || 0,
    workers_count: Number(log.workersCount) || 0,
    official_workers: Number(log.officialWorkers) || 0,
    seasonal_workers: Number(log.seasonalWorkers) || 0,
    equivalent_factor: Number(log.equivalentFactor) || 1,
    equivalent_products: Number(log.equivalentProducts) || 0,
    labor_productivity_percent: Number(log.laborProductivityPercent) || 0,
    technician_name: log.technicianName || '',
    daily_plan: log.dailyPlan !== undefined ? Number(log.dailyPlan) || 0 : 0,
    delayed_weekly_qty: log.delayedWeeklyQty !== undefined ? Number(log.delayedWeeklyQty) : null,
    hourly_actuals: log.hourlyActuals || {},
    hourly_workers: log.hourlyWorkers || {},
    hourly_official_workers: log.hourlyOfficialWorkers || {},
    hourly_seasonal_workers: log.hourlySeasonalWorkers || {},
    updated_at: new Date().toISOString(),
  };
}

// =========================================================================
// WORKERS
// =========================================================================

export async function getWorkers(): Promise<Worker[] | null> {
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('workers')
      .select('id,name,division,type,qr_code,image_url');
    if (error) throw new Error(`[workers] ${error.message}`);
    const mapped = (data || []).map(mapWorkerFromDb);
    writeLS(LS_KEYS.WORKERS, mapped);
    return mapped;
  }
  return readLS<Worker[] | null>(LS_KEYS.WORKERS, null);
}

export async function saveAllWorkers(workers: Worker[]): Promise<void> {
  writeLS(LS_KEYS.WORKERS, workers);
  if (supabase && isSupabaseConfigured && workers.length > 0) {
    await upsertInChunks('workers', workers.map(mapWorkerToDb));
  }
}

export async function upsertWorkersDelta(workers: Worker[]): Promise<void> {
  if (!supabase || !isSupabaseConfigured || workers.length === 0) return;
  await upsertInChunks('workers', workers.map(mapWorkerToDb));
}

export async function deleteWorkersBatch(ids: string[]): Promise<void> {
  await deleteInChunks('workers', ids);
}

// =========================================================================
// ATTENDANCE
// =========================================================================

export async function getAttendanceLogs(): Promise<AttendanceRecord[] | null> {
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('attendance_records')
      .select('id,worker_id,date,slot,check_in_time,check_out_time,scanned_division')
      .order('date', { ascending: false });
    if (error) throw new Error(`[attendance_records] ${error.message}`);
    const mapped = (data || []).map(mapAttendanceFromDb);
    writeLS(LS_KEYS.ATTENDANCE, mapped);
    return mapped;
  }
  return readLS<AttendanceRecord[] | null>(LS_KEYS.ATTENDANCE, null);
}

export async function upsertAttendanceDelta(records: AttendanceRecord[]): Promise<void> {
  if (!supabase || !isSupabaseConfigured || records.length === 0) return;
  await upsertInChunks('attendance_records', records.map(mapAttendanceToDb));
}

export async function deleteAttendanceLogsBatch(ids: string[]): Promise<void> {
  await deleteInChunks('attendance_records', ids);
}

// =========================================================================
// PRODUCTS
// =========================================================================

export async function getProducts(): Promise<ProductDefinition[] | null> {
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('products')
      .select('id,name,"group",code,factor,description,price');
    if (error) throw new Error(`[products] ${error.message}`);
    if (data && data.length > 0) {
      const mapped = data.map(mapProductFromDb);
      writeLS(LS_KEYS.PRODUCTS, mapped);
      return mapped;
    }
    return null;
  }
  return readLS<ProductDefinition[] | null>(LS_KEYS.PRODUCTS, null);
}

export async function saveProducts(products: ProductDefinition[]): Promise<void> {
  writeLS(LS_KEYS.PRODUCTS, products);
  if (supabase && isSupabaseConfigured && products.length > 0) {
    await upsertInChunks('products', products.map(mapProductToDb));
  }
}

export async function upsertProductsDelta(products: ProductDefinition[]): Promise<void> {
  if (!supabase || !isSupabaseConfigured || products.length === 0) return;
  await upsertInChunks('products', products.map(mapProductToDb));
}

export async function deleteProductsBatch(ids: string[]): Promise<void> {
  await deleteInChunks('products', ids);
}

// =========================================================================
// PRODUCTION LOGS
// =========================================================================

export async function getProductionLogs(): Promise<ProductionLog[] | null> {
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('production_logs')
      .select(
        'id,work_date,date,shift,line_id,line_name,product_id,product_code,product_name,product_group,actual_units,quantity,workers_count,official_workers,seasonal_workers,equivalent_factor,equivalent_products,labor_productivity_percent,technician_name,daily_plan,delayed_weekly_qty,hourly_actuals,hourly_official_workers,hourly_seasonal_workers'
      )
      .order('date', { ascending: false });
    if (error) throw new Error(`[production_logs] ${error.message}`);
    if (data && data.length > 0) {
      const mapped = data.map(mapLogFromDb);
      writeLS(LS_KEYS.LOGS, mapped);
      return mapped;
    }
    return [];
  }
  return readLS<ProductionLog[] | null>(LS_KEYS.LOGS, null);
}

export async function saveProductionLogs(logs: ProductionLog[]): Promise<void> {
  writeLS(LS_KEYS.LOGS, logs);
  if (supabase && isSupabaseConfigured && logs.length > 0) {
    await upsertInChunks('production_logs', logs.map(mapLogToDb));
  }
}

export async function upsertProductionLogsDelta(logs: ProductionLog[]): Promise<void> {
  if (!supabase || !isSupabaseConfigured || logs.length === 0) return;
  await upsertInChunks('production_logs', logs.map(mapLogToDb));
}

export async function deleteProductionLogsBatch(ids: string[]): Promise<void> {
  await deleteInChunks('production_logs', ids);
}

// =========================================================================
// MONTHLY PLAN / TARGETS / METRICS
// =========================================================================

export async function getMonthlyPlan(): Promise<Record<string, Record<string, Record<number, number>>> | null> {
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('monthly_plan')
      .select('plan_data')
      .eq('id', 'default_plan')
      .maybeSingle();
    if (error) throw new Error(`[monthly_plan] ${error.message}`);
    if (data?.plan_data) {
      writeLS(LS_KEYS.MONTHLY_PLAN, data.plan_data);
      return data.plan_data;
    }
    return null;
  }
  return readLS(LS_KEYS.MONTHLY_PLAN, null);
}

export async function saveMonthlyPlan(plan: Record<string, Record<string, Record<number, number>>>): Promise<void> {
  writeLS(LS_KEYS.MONTHLY_PLAN, plan);
  if (supabase && isSupabaseConfigured) {
    const { error } = await supabase.from('monthly_plan').upsert([
      {
        id: 'default_plan',
        plan_data: plan,
        updated_at: new Date().toISOString(),
      },
    ]);
    if (error) throw new Error(`[monthly_plan] ${error.message}`);
  }
}

export async function getMonthlyTargets(): Promise<Record<string, number> | null> {
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('monthly_targets')
      .select('targets_data')
      .eq('id', 'default_targets')
      .maybeSingle();
    if (error) throw new Error(`[monthly_targets] ${error.message}`);
    if (data?.targets_data) {
      writeLS(LS_KEYS.MONTHLY_TARGETS, data.targets_data);
      return data.targets_data;
    }
    return null;
  }
  return readLS(LS_KEYS.MONTHLY_TARGETS, null);
}

export async function saveMonthlyTargets(targets: Record<string, number>): Promise<void> {
  writeLS(LS_KEYS.MONTHLY_TARGETS, targets);
  if (supabase && isSupabaseConfigured) {
    const { error } = await supabase.from('monthly_targets').upsert([
      {
        id: 'default_targets',
        targets_data: targets,
        updated_at: new Date().toISOString(),
      },
    ]);
    if (error) throw new Error(`[monthly_targets] ${error.message}`);
  }
}

export async function getMonthlyMetrics(year: 2025 | 2026): Promise<MonthlyMetric[] | null> {
  const id = `metrics_${year}`;
  const lsKey = year === 2025 ? LS_KEYS.METRICS_2025 : LS_KEYS.METRICS_2026;
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('monthly_metrics')
      .select('metrics_data')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`[monthly_metrics] ${error.message}`);
    if (Array.isArray(data?.metrics_data)) {
      writeLS(lsKey, data.metrics_data);
      return data.metrics_data;
    }
    return null;
  }
  return readLS<MonthlyMetric[] | null>(lsKey, null);
}

export async function saveMonthlyMetrics(year: 2025 | 2026, metrics: MonthlyMetric[]): Promise<void> {
  const id = `metrics_${year}`;
  const lsKey = year === 2025 ? LS_KEYS.METRICS_2025 : LS_KEYS.METRICS_2026;
  writeLS(lsKey, metrics);
  if (supabase && isSupabaseConfigured) {
    const { error } = await supabase.from('monthly_metrics').upsert([
      {
        id,
        year,
        metrics_data: metrics,
        updated_at: new Date().toISOString(),
      },
    ]);
    if (error) throw new Error(`[monthly_metrics] ${error.message}`);
  }
}

// =========================================================================
// IMEI RECORDS (NEW: CLOUD SYNC SUPPORT)
// =========================================================================

export async function getImeiRecords(): Promise<{
  declared: DeclaredImeiRecord[];
  scanned: ScannedImeiRecord[];
} | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('imei_records')
    .select('id,imei,record_type,product_id,date,slot,scan_timestamp');
  if (error) {
    // Graceful fallback nếu user chưa chạy phần schema mới của imei_records
    console.warn('imei_records read skipped:', error.message);
    return null;
  }
  const declared: DeclaredImeiRecord[] = [];
  const scanned: ScannedImeiRecord[] = [];
  (data || []).forEach((row: any) => {
    if (row.record_type === 'declared') {
      declared.push({
        imei: String(row.imei),
        productId: String(row.product_id),
        date: String(row.date),
      });
    } else if (row.record_type === 'scanned') {
      scanned.push({
        id: String(row.id).replace(/^scan_/, ''),
        imei: String(row.imei),
        productId: String(row.product_id),
        date: String(row.date),
        slot: String(row.slot || ''),
        timestamp: String(row.scan_timestamp || new Date().toISOString()),
      });
    }
  });
  writeLS(LS_KEYS.DECLARED_IMEIS, declared);
  writeLS(LS_KEYS.SCANNED_IMEIS, scanned);
  return { declared, scanned };
}

export async function upsertImeiRecordsDelta(
  declared: DeclaredImeiRecord[],
  scanned: ScannedImeiRecord[]
): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  const nowIso = new Date().toISOString();
  const rows = [
    ...declared.map((d) => ({
      id: `decl_${d.imei}`,
      imei: d.imei,
      record_type: 'declared',
      product_id: d.productId,
      date: d.date,
      slot: null,
      scan_timestamp: null,
      updated_at: nowIso,
    })),
    ...scanned.map((s) => ({
      id: s.id.startsWith('scan_') ? s.id : `scan_${s.id}`,
      imei: s.imei,
      record_type: 'scanned',
      product_id: s.productId,
      date: s.date,
      slot: s.slot || '',
      scan_timestamp: s.timestamp,
      updated_at: nowIso,
    })),
  ];
  if (rows.length > 0) {
    await upsertInChunks('imei_records', rows);
  }
}

export async function deleteImeiRecordsBatch(keys: string[]): Promise<void> {
  if (!supabase || !isSupabaseConfigured || keys.length === 0) return;
  const dbIds = keys.map((k) => {
    if (k.startsWith('decl:')) return `decl_${k.slice(5)}`;
    if (k.startsWith('scan:')) {
      const raw = k.slice(5);
      return raw.startsWith('scan_') ? raw : `scan_${raw}`;
    }
    return k;
  });
  await deleteInChunks('imei_records', dbIds);
}

export async function clearImeiRecordsByType(type: 'declared' | 'scanned'): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  const { error } = await supabase.from('imei_records').delete().eq('record_type', type);
  if (error) console.warn('clearImeiRecordsByType error:', error.message);
}

// =========================================================================
// QUALITY REPORTS (SCRAP & DCLR ERROR RATE - SINGLE ROW JSONB)
// =========================================================================

export interface QualityReportsBundle {
  monthlyScrap: MonthlyScrapReport[];
  weeklyScrap: WeeklyScrapReport[];
  monthlyDclrError: MonthlyDclreErrorRate[];
  weeklyDclrError: WeeklyDclreErrorRate[];
}

export async function getQualityReports(): Promise<QualityReportsBundle | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('quality_reports')
    .select('monthly_scrap,weekly_scrap,monthly_dclr_error,weekly_dclr_error')
    .eq('id', 'default_quality')
    .maybeSingle();
  if (error) {
    console.warn('quality_reports read skipped:', error.message);
    return null;
  }
  if (!data) return null;
  const result: QualityReportsBundle = {
    monthlyScrap: Array.isArray(data.monthly_scrap) ? data.monthly_scrap : [],
    weeklyScrap: Array.isArray(data.weekly_scrap) ? data.weekly_scrap : [],
    monthlyDclrError: Array.isArray(data.monthly_dclr_error) ? data.monthly_dclr_error : [],
    weeklyDclrError: Array.isArray(data.weekly_dclr_error) ? data.weekly_dclr_error : [],
  };
  writeLS(LS_KEYS.MONTHLY_SCRAP, result.monthlyScrap);
  writeLS(LS_KEYS.WEEKLY_SCRAP, result.weeklyScrap);
  writeLS(LS_KEYS.MONTHLY_DCLR_ERR, result.monthlyDclrError);
  writeLS(LS_KEYS.WEEKLY_DCLR_ERR, result.weeklyDclrError);
  return result;
}

export async function saveQualityReports(bundle: QualityReportsBundle): Promise<void> {
  writeLS(LS_KEYS.MONTHLY_SCRAP, bundle.monthlyScrap);
  writeLS(LS_KEYS.WEEKLY_SCRAP, bundle.weeklyScrap);
  writeLS(LS_KEYS.MONTHLY_DCLR_ERR, bundle.monthlyDclrError);
  writeLS(LS_KEYS.WEEKLY_DCLR_ERR, bundle.weeklyDclrError);
  if (supabase && isSupabaseConfigured) {
    const { error } = await supabase.from('quality_reports').upsert([
      {
        id: 'default_quality',
        monthly_scrap: bundle.monthlyScrap,
        weekly_scrap: bundle.weeklyScrap,
        monthly_dclr_error: bundle.monthlyDclrError,
        weekly_dclr_error: bundle.weeklyDclrError,
        updated_at: new Date().toISOString(),
      },
    ]);
    if (error) throw new Error(`[quality_reports] ${error.message}`);
  }
}

// =========================================================================
// LOCALSTORAGE MONITORING & CLEANUP
// =========================================================================

export function getLocalStorageUsage(): { bytes: number; kb: string; percentage: number; status: 'optimal' | 'warning' } {
  try {
    let totalChars = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) {
        const v = localStorage.getItem(k) || '';
        totalChars += k.length + v.length;
      }
    }
    const bytes = totalChars * 2;
    const kb = (bytes / 1024).toFixed(1);
    const maxBytes = 5 * 1024 * 1024;
    const percentage = Math.min(100, Number(((bytes / maxBytes) * 100).toFixed(1)));
    return {
      bytes,
      kb,
      percentage,
      status: percentage < 70 ? 'optimal' : 'warning',
    };
  } catch {
    return { bytes: 0, kb: '0.0', percentage: 0, status: 'optimal' };
  }
}

export function optimizeLocalStorage(): void {
  try {
    const validKeys = new Set<string>([
      ...Object.values(LS_KEYS),
      'sunhouse_unlocked_history_months',
    ]);
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sunhouse_') && !validKeys.has(k)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}
