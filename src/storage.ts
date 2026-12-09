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
  TABLE_CURSORS: 'sunhouse_table_sync_cursors_v1',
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

export type TableSyncCursors = Record<SyncSectionKey, string | null>;

export const EMPTY_TABLE_CURSORS: TableSyncCursors = {
  workers: null,
  attendance: null,
  products: null,
  logs: null,
  plan: null,
  targets: null,
  metrics2025: null,
  metrics2026: null,
  imeis: null,
  quality: null,
};

export interface WatermarkEntry {
  max_at: string | null;
  cnt?: number;
}

export type SyncWatermarkMap = Partial<Record<SyncSectionKey, WatermarkEntry>>;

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

export function readTableCursors(): TableSyncCursors {
  const raw = readLS<Partial<TableSyncCursors>>(LS_KEYS.TABLE_CURSORS, EMPTY_TABLE_CURSORS);
  return {
    workers: raw.workers ?? null,
    attendance: raw.attendance ?? null,
    products: raw.products ?? null,
    logs: raw.logs ?? null,
    plan: raw.plan ?? null,
    targets: raw.targets ?? null,
    metrics2025: raw.metrics2025 ?? null,
    metrics2026: raw.metrics2026 ?? null,
    imeis: raw.imeis ?? null,
    quality: raw.quality ?? null,
  };
}

export function writeTableCursors(cursors: TableSyncCursors): void {
  writeLS(LS_KEYS.TABLE_CURSORS, cursors);
}

// =========================================================================
// COMPACTION & MERGE HELPERS (GIẢM DUNG LƯỢNG DB & EGRESS)
// =========================================================================

// Loại bỏ giá trị 0 / rỗng trong map khung giờ để giảm 50-70% dung lượng JSONB
export function compactNumberMap(map?: Record<string, number> | null): Record<string, number> {
  if (!map || typeof map !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(map)) {
    const num = Number(v);
    if (Number.isFinite(num) && num > 0) {
      out[k] = num;
    }
  }
  return out;
}

// Loại bỏ ngày có kế hoạch = 0 khỏi JSONB KHSX tháng
export function compactMonthlyPlan(
  plan?: Record<string, Record<string, Record<number, number>>> | null
): Record<string, Record<string, Record<number, number>>> {
  if (!plan || typeof plan !== 'object') return {};
  const result: Record<string, Record<string, Record<number, number>>> = {};
  for (const [ym, prodMap] of Object.entries(plan)) {
    if (!prodMap || typeof prodMap !== 'object') continue;
    const cleanProdMap: Record<string, Record<number, number>> = {};
    for (const [prodId, dayMap] of Object.entries(prodMap)) {
      if (!dayMap || typeof dayMap !== 'object') continue;
      const cleanDayMap: Record<number, number> = {};
      for (const [dKey, val] of Object.entries(dayMap)) {
        const num = Number(val);
        const dayNum = Number(dKey);
        if (Number.isFinite(num) && num > 0 && Number.isFinite(dayNum)) {
          cleanDayMap[dayNum] = num;
        }
      }
      if (Object.keys(cleanDayMap).length > 0) {
        cleanProdMap[prodId] = cleanDayMap;
      }
    }
    if (Object.keys(cleanProdMap).length > 0) {
      result[ym] = cleanProdMap;
    }
  }
  return result;
}

export function mergeByKey<T>(existing: T[], incoming: T[], getKey: (item: T) => string): T[] {
  if (incoming.length === 0) return existing;
  const map = new Map<string, T>();
  for (const item of existing) {
    map.set(getKey(item), item);
  }
  for (const item of incoming) {
    map.set(getKey(item), item);
  }
  return Array.from(map.values());
}

function getMaxUpdatedAt(rows: any[], fallback: string | null = null): string | null {
  let maxVal = fallback;
  let maxMs = fallback ? Date.parse(fallback) : -Infinity;
  for (const row of rows) {
    if (!row?.updated_at) continue;
    const ms = Date.parse(String(row.updated_at));
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
      maxVal = String(row.updated_at);
    }
  }
  return maxVal;
}

// Helper: Phân trang tự động vượt giới hạn 1,000 dòng mặc định của PostgREST
async function fetchAllPages(
  buildPageQuery: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>,
  tableName: string
): Promise<any[]> {
  const PAGE_SIZE = 1000;
  const allRows: any[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await buildPageQuery(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`[${tableName}] ${error.message}`);
    const batch = data || [];
    allRows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

// Helper: Upsert theo từng lô (200 dòng/request) để không vượt giới hạn payload của Supabase Free Tier
// Tự động lọc trùng ID trong cùng một lô để Postgres không bao giờ báo lỗi ON CONFLICT DO UPDATE twice
async function upsertInChunks(table: string, rows: any[], chunkSize = 200): Promise<void> {
  if (!supabase || !isSupabaseConfigured || rows.length === 0) return;
  const dedupedRows =
    rows[0]?.id !== undefined
      ? Array.from(new Map(rows.map((r) => [String(r.id), r])).values())
      : rows;
  for (let i = 0; i < dedupedRows.length; i += chunkSize) {
    const chunk = dedupedRows.slice(i, i + chunkSize);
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
// WATERMARK CHECK (1-QUERY KIỂM TRA THAY ĐỔI TOÀN HỆ THỐNG)
// =========================================================================

export async function getSyncWatermark(): Promise<{
  supported: boolean;
  data: SyncWatermarkMap | null;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { supported: false, data: null };
  }
  try {
    const { data, error } = await supabase.rpc('get_sync_watermark');
    if (error) {
      // PGRST202 / 42883: RPC chưa tồn tại trên SQL Editor -> fallback mượt sang delta từng bảng
      return { supported: false, data: null };
    }
    if (!data || typeof data !== 'object') {
      return { supported: false, data: null };
    }
    return { supported: true, data: data as SyncWatermarkMap };
  } catch {
    return { supported: false, data: null };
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
    hourlyActuals: compactNumberMap(row.hourly_actuals),
    hourlyWorkers: row.hourly_workers ? compactNumberMap(row.hourly_workers) : {},
    hourlyOfficialWorkers: compactNumberMap(row.hourly_official_workers),
    hourlySeasonalWorkers: compactNumberMap(row.hourly_seasonal_workers),
  };
}

function mapLogToDb(log: ProductionLog) {
  const hOfficial = compactNumberMap(log.hourlyOfficialWorkers);
  const hSeasonal = compactNumberMap(log.hourlySeasonalWorkers);
  const hWorkersRaw = compactNumberMap(log.hourlyWorkers);
  // Chỉ lưu hourly_workers cho các khung giờ chưa có tách Chính thức / Thời vụ (tiết kiệm dung lượng JSONB)
  const hWorkers: Record<string, number> = {};
  Object.entries(hWorkersRaw).forEach(([slot, val]) => {
    if (val > 0 && (hOfficial[slot] || 0) + (hSeasonal[slot] || 0) === 0) {
      hWorkers[slot] = val;
    }
  });
  return {
    id: log.id,
    work_date: log.date,
    department: log.productGroup === 'BG' ? 'BG' : log.productGroup === 'RMA' ? 'RMA' : 'RO',
    product_code: log.productId,
    shift: log.shift,
    quantity: Number(log.actualUnits) || 0,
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
    hourly_actuals: compactNumberMap(log.hourlyActuals),
    hourly_workers: hWorkers,
    hourly_official_workers: hOfficial,
    hourly_seasonal_workers: hSeasonal,
    updated_at: new Date().toISOString(),
  };
}

// =========================================================================
// WORKERS
// =========================================================================

export async function fetchWorkersDelta(since?: string | null): Promise<{
  items: Worker[] | null;
  maxUpdatedAt: string | null;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { items: readLS<Worker[] | null>(LS_KEYS.WORKERS, null), maxUpdatedAt: since || null };
  }
  const rows = await fetchAllPages((from, to) => {
    let q = supabase!
      .from('workers')
      .select('id,name,division,type,qr_code,image_url,updated_at')
      .order('id', { ascending: true })
      .range(from, to);
    if (since) q = q.gt('updated_at', since);
    return q;
  }, 'workers');

  const items = rows.map(mapWorkerFromDb);
  const maxUpdatedAt = getMaxUpdatedAt(rows, since || null);
  return { items, maxUpdatedAt };
}

export async function getWorkers(): Promise<Worker[] | null> {
  if (supabase && isSupabaseConfigured) {
    const { items } = await fetchWorkersDelta(null);
    if (items) writeLS(LS_KEYS.WORKERS, items);
    return items;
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

export async function fetchAttendanceDelta(since?: string | null): Promise<{
  items: AttendanceRecord[] | null;
  maxUpdatedAt: string | null;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { items: readLS<AttendanceRecord[] | null>(LS_KEYS.ATTENDANCE, null), maxUpdatedAt: since || null };
  }
  const rows = await fetchAllPages((from, to) => {
    let q = supabase!
      .from('attendance_records')
      .select('id,worker_id,date,slot,check_in_time,check_out_time,scanned_division,updated_at')
      .order('date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to);
    if (since) q = q.gt('updated_at', since);
    return q;
  }, 'attendance_records');

  const items = rows.map(mapAttendanceFromDb);
  const maxUpdatedAt = getMaxUpdatedAt(rows, since || null);
  return { items, maxUpdatedAt };
}

export async function getAttendanceLogs(): Promise<AttendanceRecord[] | null> {
  if (supabase && isSupabaseConfigured) {
    const { items } = await fetchAttendanceDelta(null);
    if (items) writeLS(LS_KEYS.ATTENDANCE, items);
    return items;
  }
  return readLS<AttendanceRecord[] | null>(LS_KEYS.ATTENDANCE, null);
}

export function reconcileAttendanceWorkerIds(
  records: AttendanceRecord[],
  workers: Worker[]
): AttendanceRecord[] {
  if (!workers || workers.length === 0) return records;
  const idByLookup = new Map<string, string>();
  workers.forEach((w) => {
    idByLookup.set(w.id.toLowerCase(), w.id);
    if (w.qrCode) idByLookup.set(w.qrCode.toLowerCase(), w.id);
  });
  return records.map((r) => {
    const resolved = idByLookup.get(String(r.workerId || '').trim().toLowerCase());
    return resolved ? { ...r, workerId: resolved } : r;
  });
}

export async function upsertAttendanceDelta(
  records: AttendanceRecord[],
  knownWorkers?: Worker[]
): Promise<void> {
  if (!supabase || !isSupabaseConfigured || records.length === 0) return;
  const normalized = knownWorkers
    ? reconcileAttendanceWorkerIds(records, knownWorkers)
    : records;
  const dbRows = normalized.map(mapAttendanceToDb);
  try {
    await upsertInChunks('attendance_records', dbRows);
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.includes('attendance_records_worker_id_fkey') || msg.includes('foreign key constraint')) {
      // Lọc bỏ các lượt điểm danh mồ côi (nhân sự đã bị xóa ở máy offline trước đó) để không chặn đồng bộ toàn hệ thống
      const { data: validWorkers, error: wErr } = await supabase.from('workers').select('id');
      if (wErr) throw err;
      const validMap = new Map<string, string>();
      (validWorkers || []).forEach((w: any) => {
        if (w?.id) validMap.set(String(w.id).toLowerCase(), String(w.id));
      });
      const safeRows = dbRows
        .map((r) => {
          const matchedId = validMap.get(String(r.worker_id || '').trim().toLowerCase());
          return matchedId ? { ...r, worker_id: matchedId } : null;
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);
      if (safeRows.length > 0) {
        await upsertInChunks('attendance_records', safeRows);
      }
      return;
    }
    throw err;
  }
}

export async function deleteAttendanceLogsBatch(ids: string[]): Promise<void> {
  await deleteInChunks('attendance_records', ids);
}

// =========================================================================
// PRODUCTS
// =========================================================================

export async function fetchProductsDelta(since?: string | null): Promise<{
  items: ProductDefinition[] | null;
  maxUpdatedAt: string | null;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { items: readLS<ProductDefinition[] | null>(LS_KEYS.PRODUCTS, null), maxUpdatedAt: since || null };
  }
  const rows = await fetchAllPages((from, to) => {
    let q = supabase!
      .from('products')
      .select('id,name,"group",code,factor,description,price,updated_at')
      .order('id', { ascending: true })
      .range(from, to);
    if (since) q = q.gt('updated_at', since);
    return q;
  }, 'products');

  if (!since && rows.length === 0) {
    return { items: null, maxUpdatedAt: null };
  }
  const items = rows.map(mapProductFromDb);
  const maxUpdatedAt = getMaxUpdatedAt(rows, since || null);
  return { items, maxUpdatedAt };
}

export async function getProducts(): Promise<ProductDefinition[] | null> {
  if (supabase && isSupabaseConfigured) {
    const { items } = await fetchProductsDelta(null);
    if (items && items.length > 0) {
      writeLS(LS_KEYS.PRODUCTS, items);
      return items;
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

const PRODUCTION_LOGS_SLIM_COLS =
  'id,date,shift,line_id,line_name,product_id,product_name,product_group,actual_units,workers_count,official_workers,seasonal_workers,equivalent_factor,equivalent_products,labor_productivity_percent,technician_name,daily_plan,delayed_weekly_qty,hourly_actuals,hourly_workers,hourly_official_workers,hourly_seasonal_workers,updated_at';

export async function fetchProductionLogsDelta(since?: string | null): Promise<{
  items: ProductionLog[];
  maxUpdatedAt: string | null;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { items: readLS<ProductionLog[]>(LS_KEYS.LOGS, []), maxUpdatedAt: since || null };
  }
  const rows = await fetchAllPages((from, to) => {
    let q = supabase!
      .from('production_logs')
      .select(PRODUCTION_LOGS_SLIM_COLS)
      .order('date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to);
    if (since) q = q.gt('updated_at', since);
    return q;
  }, 'production_logs');

  const items = rows.map(mapLogFromDb);
  const maxUpdatedAt = getMaxUpdatedAt(rows, since || null);
  return { items, maxUpdatedAt };
}

export async function getProductionLogs(): Promise<ProductionLog[] | null> {
  if (supabase && isSupabaseConfigured) {
    const { items } = await fetchProductionLogsDelta(null);
    if (items.length > 0) {
      writeLS(LS_KEYS.LOGS, items);
      return items;
    }
    return [];
  }
  return readLS<ProductionLog[] | null>(LS_KEYS.LOGS, null);
}

async function upsertProductionLogsSafe(logs: ProductionLog[]): Promise<void> {
  if (!supabase || !isSupabaseConfigured || logs.length === 0) return;
  // Loại bỏ bản ghi trùng khóa (work_date, product_code, shift) trong cùng tập dữ liệu trước khi đẩy
  const dedupByComposite = new Map<string, ReturnType<typeof mapLogToDb>>();
  for (const log of logs) {
    const dbRow = mapLogToDb(log);
    const compKey = `${dbRow.work_date || ''}__${dbRow.product_code || ''}__${dbRow.shift || ''}`;
    const existing = dedupByComposite.get(compKey);
    if (!existing || (Number(dbRow.actual_units) || 0) >= (Number(existing.actual_units) || 0)) {
      dedupByComposite.set(compKey, dbRow);
    }
  }
  const dedupById = Array.from(
    new Map(Array.from(dedupByComposite.values()).map((r) => [String(r.id), r])).values()
  );

  const chunkSize = 200;
  for (let i = 0; i < dedupById.length; i += chunkSize) {
    const chunk = dedupById.slice(i, i + chunkSize);
    const { error } = await supabase.from('production_logs').upsert(chunk);
    if (!error) continue;
    const msg = String(error.message || '');
    if (
      msg.includes('idx_prod_logs_workdate_product_shift') ||
      msg.includes('production_logs_work_date_product_code_shift_key') ||
      msg.includes('duplicate key value')
    ) {
      // Nếu DB đã có dòng cùng (work_date, product_code, shift) với id khác, cập nhật theo khóa nghiệp vụ
      const withoutId = chunk.map(({ id: _omitId, ...rest }) => rest);
      const { error: retryErr } = await supabase
        .from('production_logs')
        .upsert(withoutId, { onConflict: 'work_date,product_code,shift' });
      if (retryErr) throw new Error(`[production_logs] ${retryErr.message}`);
    } else {
      throw new Error(`[production_logs] ${error.message}`);
    }
  }
}

export async function saveProductionLogs(logs: ProductionLog[]): Promise<void> {
  writeLS(LS_KEYS.LOGS, logs);
  if (supabase && isSupabaseConfigured && logs.length > 0) {
    await upsertProductionLogsSafe(logs);
  }
}

export async function upsertProductionLogsDelta(logs: ProductionLog[]): Promise<void> {
  if (!supabase || !isSupabaseConfigured || logs.length === 0) return;
  await upsertProductionLogsSafe(logs);
}

export async function deleteProductionLogsBatch(ids: string[]): Promise<void> {
  await deleteInChunks('production_logs', ids);
}

// =========================================================================
// MONTHLY PLAN / TARGETS / METRICS
// =========================================================================

export async function fetchMonthlyPlanDelta(since?: string | null): Promise<{
  data: Record<string, Record<string, Record<number, number>>> | null;
  maxUpdatedAt: string | null;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { data: readLS(LS_KEYS.MONTHLY_PLAN, null), maxUpdatedAt: since || null };
  }
  let q = supabase
    .from('monthly_plan')
    .select('plan_data,updated_at')
    .eq('id', 'default_plan');
  if (since) q = q.gt('updated_at', since);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(`[monthly_plan] ${error.message}`);
  if (data?.plan_data) {
    const compacted = compactMonthlyPlan(data.plan_data);
    return { data: compacted, maxUpdatedAt: data.updated_at || since || null };
  }
  return { data: null, maxUpdatedAt: since || null };
}

export async function getMonthlyPlan(): Promise<Record<string, Record<string, Record<number, number>>> | null> {
  if (supabase && isSupabaseConfigured) {
    const { data } = await fetchMonthlyPlanDelta(null);
    if (data) {
      writeLS(LS_KEYS.MONTHLY_PLAN, data);
      return data;
    }
    return null;
  }
  return readLS(LS_KEYS.MONTHLY_PLAN, null);
}

export async function saveMonthlyPlan(plan: Record<string, Record<string, Record<number, number>>>): Promise<void> {
  const compacted = compactMonthlyPlan(plan);
  writeLS(LS_KEYS.MONTHLY_PLAN, compacted);
  if (supabase && isSupabaseConfigured) {
    const { error } = await supabase.from('monthly_plan').upsert([
      {
        id: 'default_plan',
        plan_data: compacted,
        updated_at: new Date().toISOString(),
      },
    ]);
    if (error) throw new Error(`[monthly_plan] ${error.message}`);
  }
}

export async function fetchMonthlyTargetsDelta(since?: string | null): Promise<{
  data: Record<string, number> | null;
  maxUpdatedAt: string | null;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { data: readLS(LS_KEYS.MONTHLY_TARGETS, null), maxUpdatedAt: since || null };
  }
  let q = supabase
    .from('monthly_targets')
    .select('targets_data,updated_at')
    .eq('id', 'default_targets');
  if (since) q = q.gt('updated_at', since);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(`[monthly_targets] ${error.message}`);
  if (data?.targets_data) {
    return { data: data.targets_data, maxUpdatedAt: data.updated_at || since || null };
  }
  return { data: null, maxUpdatedAt: since || null };
}

export async function getMonthlyTargets(): Promise<Record<string, number> | null> {
  if (supabase && isSupabaseConfigured) {
    const { data } = await fetchMonthlyTargetsDelta(null);
    if (data) {
      writeLS(LS_KEYS.MONTHLY_TARGETS, data);
      return data;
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

export async function fetchMonthlyMetricsDelta(
  year: 2025 | 2026,
  since?: string | null
): Promise<{
  data: MonthlyMetric[] | null;
  maxUpdatedAt: string | null;
}> {
  const id = `metrics_${year}`;
  const lsKey = year === 2025 ? LS_KEYS.METRICS_2025 : LS_KEYS.METRICS_2026;
  if (!supabase || !isSupabaseConfigured) {
    return { data: readLS<MonthlyMetric[] | null>(lsKey, null), maxUpdatedAt: since || null };
  }
  let q = supabase
    .from('monthly_metrics')
    .select('metrics_data,updated_at')
    .eq('id', id);
  if (since) q = q.gt('updated_at', since);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(`[monthly_metrics] ${error.message}`);
  if (Array.isArray(data?.metrics_data)) {
    return { data: data.metrics_data, maxUpdatedAt: data.updated_at || since || null };
  }
  return { data: null, maxUpdatedAt: since || null };
}

export async function getMonthlyMetrics(year: 2025 | 2026): Promise<MonthlyMetric[] | null> {
  const lsKey = year === 2025 ? LS_KEYS.METRICS_2025 : LS_KEYS.METRICS_2026;
  if (supabase && isSupabaseConfigured) {
    const { data } = await fetchMonthlyMetricsDelta(year, null);
    if (data) {
      writeLS(lsKey, data);
      return data;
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
// IMEI RECORDS (PAGINATED + INCREMENTAL DELTA SYNC)
// =========================================================================

export async function fetchImeiRecordsDelta(since?: string | null): Promise<{
  declared: DeclaredImeiRecord[];
  scanned: ScannedImeiRecord[];
  maxUpdatedAt: string | null;
  skipped?: boolean;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return {
      declared: readLS<DeclaredImeiRecord[]>(LS_KEYS.DECLARED_IMEIS, []),
      scanned: readLS<ScannedImeiRecord[]>(LS_KEYS.SCANNED_IMEIS, []),
      maxUpdatedAt: since || null,
    };
  }

  try {
    const rows = await fetchAllPages((from, to) => {
      let q = supabase!
        .from('imei_records')
        .select('id,imei,record_type,product_id,date,slot,scan_timestamp,updated_at')
        .order('id', { ascending: true })
        .range(from, to);
      if (since) q = q.gt('updated_at', since);
      return q;
    }, 'imei_records');

    const declared: DeclaredImeiRecord[] = [];
    const scanned: ScannedImeiRecord[] = [];
    rows.forEach((row: any) => {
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

    return {
      declared,
      scanned,
      maxUpdatedAt: getMaxUpdatedAt(rows, since || null),
    };
  } catch (err: any) {
    console.warn('imei_records read skipped:', err?.message || err);
    return { declared: [], scanned: [], maxUpdatedAt: since || null, skipped: true };
  }
}

export async function getImeiRecords(): Promise<{
  declared: DeclaredImeiRecord[];
  scanned: ScannedImeiRecord[];
} | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const res = await fetchImeiRecordsDelta(null);
  if (res.skipped) return null;
  writeLS(LS_KEYS.DECLARED_IMEIS, res.declared);
  writeLS(LS_KEYS.SCANNED_IMEIS, res.scanned);
  return { declared: res.declared, scanned: res.scanned };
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

export async function fetchQualityReportsDelta(since?: string | null): Promise<{
  bundle: QualityReportsBundle | null;
  maxUpdatedAt: string | null;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { bundle: null, maxUpdatedAt: since || null };
  }
  let q = supabase
    .from('quality_reports')
    .select('monthly_scrap,weekly_scrap,monthly_dclr_error,weekly_dclr_error,updated_at')
    .eq('id', 'default_quality');
  if (since) q = q.gt('updated_at', since);
  const { data, error } = await q.maybeSingle();
  if (error) {
    console.warn('quality_reports read skipped:', error.message);
    return { bundle: null, maxUpdatedAt: since || null };
  }
  if (!data) return { bundle: null, maxUpdatedAt: since || null };
  const result: QualityReportsBundle = {
    monthlyScrap: Array.isArray(data.monthly_scrap) ? data.monthly_scrap : [],
    weeklyScrap: Array.isArray(data.weekly_scrap) ? data.weekly_scrap : [],
    monthlyDclrError: Array.isArray(data.monthly_dclr_error) ? data.monthly_dclr_error : [],
    weeklyDclrError: Array.isArray(data.weekly_dclr_error) ? data.weekly_dclr_error : [],
  };
  return { bundle: result, maxUpdatedAt: data.updated_at || since || null };
}

export async function getQualityReports(): Promise<QualityReportsBundle | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { bundle } = await fetchQualityReportsDelta(null);
  if (!bundle) return null;
  writeLS(LS_KEYS.MONTHLY_SCRAP, bundle.monthlyScrap);
  writeLS(LS_KEYS.WEEKLY_SCRAP, bundle.weeklyScrap);
  writeLS(LS_KEYS.MONTHLY_DCLR_ERR, bundle.monthlyDclrError);
  writeLS(LS_KEYS.WEEKLY_DCLR_ERR, bundle.weeklyDclrError);
  return bundle;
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
