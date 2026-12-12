import * as XLSX from 'xlsx';
import {
  Worker,
  AttendanceRecord,
  ProductDefinition,
  ProductGroup,
  ProductionLog,
  MonthlyMetric,
  MonthlyScrapReport,
  WeeklyScrapReport,
  MonthlyDclreErrorRate,
  WeeklyDclreErrorRate,
  DeclaredImeiRecord,
  ScannedImeiRecord,
} from './types';
import { compactNumberMap, compactMonthlyPlan } from './storage';
import { canonicalizeHourlyActuals, findProductByIdOrCode } from './appUtils';

export interface ParsedBackupBundle {
  workers?: Worker[];
  attendanceLogs?: AttendanceRecord[];
  products?: ProductDefinition[];
  productionLogs?: ProductionLog[];
  monthlyPlan?: Record<string, Record<string, Record<number, number>>>;
  monthlyTargets?: Record<string, number>;
  metrics2025?: MonthlyMetric[];
  metrics2026?: MonthlyMetric[];
  monthlyScrap?: MonthlyScrapReport[];
  weeklyScrap?: WeeklyScrapReport[];
  monthlyDclrError?: MonthlyDclreErrorRate[];
  weeklyDclrError?: WeeklyDclreErrorRate[];
  declaredImeis?: DeclaredImeiRecord[];
  scannedImeis?: ScannedImeiRecord[];
  matchedSheets: string[];
  unmatchedSheets: string[];
}

function normText(s: unknown): string {
  return String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function pickField(row: Record<string, any>, aliases: string[]): any {
  for (const alias of aliases) {
    if (row[alias] !== undefined && row[alias] !== '') return row[alias];
  }
  const normalizedTargets = aliases.map(normText);
  for (const [k, v] of Object.entries(row)) {
    if (v === undefined || v === '') continue;
    const nk = normText(k);
    if (normalizedTargets.includes(nk)) return v;
  }
  return undefined;
}

export function toNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  if (typeof v === 'string') {
    const cleaned = v.replace(/,/g, '').replace(/%/g, '').trim();
    if (!cleaned) return fallback;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function tryParseJsonObj(v: unknown): Record<string, any> | null {
  if (!v) return null;
  if (typeof v === 'object' && !Array.isArray(v)) return v as Record<string, any>;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return typeof parsed === 'object' && parsed !== null ? parsed : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function normalizeDateStr(v: unknown): string {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const parsed = XLSX.SSF.parse_date_code(v);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const ymdSlash = s.match(/^(\d{4})[\/](\d{1,2})[\/](\d{1,2})$/);
  if (ymdSlash) {
    return `${ymdSlash[1]}-${ymdSlash[2].padStart(2, '0')}-${ymdSlash[3].padStart(2, '0')}`;
  }
  return s;
}

// Đọc sheet thông minh: tự tìm dòng tiêu đề thật nếu dòng đầu là tiêu đề gộp ô / banner
export function readSheetSmart(ws: XLSX.WorkSheet): Record<string, any>[] {
  const direct = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' });
  if (direct.length === 0) return [];

  const firstKeys = Object.keys(direct[0]);
  const emptyColCount = firstKeys.filter((k) => k.startsWith('__EMPTY')).length;
  if (emptyColCount < Math.max(2, Math.floor(firstKeys.length * 0.5))) {
    return direct;
  }

  // Scan top 6 rows as AoA to locate real header row
  const matrix = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' });
  let bestHeaderIdx = 0;
  let bestNonEmptyCount = 0;
  for (let i = 0; i < Math.min(6, matrix.length); i++) {
    const row = matrix[i] || [];
    const nonEmpty = row.filter((c) => String(c ?? '').trim() !== '').length;
    if (nonEmpty > bestNonEmptyCount) {
      bestNonEmptyCount = nonEmpty;
      bestHeaderIdx = i;
    }
  }
  if (bestHeaderIdx === 0 || bestNonEmptyCount < 2) return direct;

  const headers = (matrix[bestHeaderIdx] || []).map((h, idx) => {
    const label = String(h ?? '').trim();
    return label || `col_${idx}`;
  });

  const rows: Record<string, any>[] = [];
  for (let r = bestHeaderIdx + 1; r < matrix.length; r++) {
    const arr = matrix[r] || [];
    const hasValue = arr.some((c) => String(c ?? '').trim() !== '');
    if (!hasValue) continue;
    const obj: Record<string, any> = {};
    headers.forEach((h, idx) => {
      obj[h] = arr[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

function normalizeGroup(v: unknown): ProductGroup {
  const s = normText(v).toUpperCase();
  if (s.includes('BG') || s.includes('GAS') || s.includes('BEP')) return 'BG';
  if (s.includes('RMA')) return 'RMA';
  return 'MLN';
}

function normalizeWorkerDivision(v: unknown): Worker['division'] {
  const s = normText(v).toUpperCase();
  if (s.includes('BG') || s.includes('GAS') || s.includes('BEP')) return 'BG';
  if (s.includes('RMA')) return 'RMA';
  return 'RO';
}

function normalizeWorkerType(v: unknown, idHint = ''): Worker['type'] {
  const s = normText(v).toUpperCase();
  if (s.includes('THOIVU') || s.includes('SEASONAL') || s === 'TV') return 'SEASONAL';
  if (s.includes('THUVIEC') || s.includes('PROBATION')) return 'PROBATION';
  if (s.includes('CHINHTHUC') || s.includes('OFFICIAL')) return 'OFFICIAL';
  const idUp = idHint.toUpperCase();
  if (idUp.includes('THUVIEC')) return 'PROBATION';
  if (idUp.includes('TV') || idUp.includes('SEASONAL')) return 'SEASONAL';
  return 'OFFICIAL';
}

const SLOT_COL_REGEX = /^\d{1,2}h(\d{2})?[-–]\d{1,2}h(\d{2})?$/i;

export function parseSystemExcelBackup(
  wb: XLSX.WorkBook,
  existingProducts: ProductDefinition[] = []
): ParsedBackupBundle {
  const bundle: ParsedBackupBundle = {
    matchedSheets: [],
    unmatchedSheets: [],
  };

  const productByCodeOrId = new Map<string, ProductDefinition>();
  existingProducts.forEach((p) => {
    productByCodeOrId.set(p.id.toLowerCase(), p);
    productByCodeOrId.set(p.code.toLowerCase(), p);
    productByCodeOrId.set(p.name.toLowerCase(), p);
  });

  // Pass 1: Kiểm tra sheet JSON nguyên bản hoặc sheet dump LocalStorage (sunhouse_*)
  for (const sheetName of wb.SheetNames) {
    const nName = normText(sheetName);
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    if (
      nName.includes('rawjson') ||
      nName.includes('backupjson') ||
      nName === 'json' ||
      nName === 'systemjson'
    ) {
      const matrix = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' });
      const joined = matrix
        .flat()
        .map((c) => String(c ?? ''))
        .join('');
      const parsed = tryParseJsonObj(joined);
      if (parsed) {
        const d = (parsed.data || parsed) as Record<string, any>;
        if (Array.isArray(d.workers)) bundle.workers = d.workers;
        if (Array.isArray(d.attendanceLogs)) bundle.attendanceLogs = d.attendanceLogs;
        if (Array.isArray(d.products)) bundle.products = d.products;
        if (Array.isArray(d.productionLogs)) bundle.productionLogs = d.productionLogs;
        if (d.monthlyPlan && typeof d.monthlyPlan === 'object') {
          bundle.monthlyPlan = compactMonthlyPlan(d.monthlyPlan);
        }
        if (d.monthlyTargets && typeof d.monthlyTargets === 'object') {
          bundle.monthlyTargets = d.monthlyTargets;
        }
        if (Array.isArray(d.metrics2025)) bundle.metrics2025 = d.metrics2025;
        if (Array.isArray(d.metrics2026)) bundle.metrics2026 = d.metrics2026;
        if (Array.isArray(d.monthlyScrap)) bundle.monthlyScrap = d.monthlyScrap;
        if (Array.isArray(d.weeklyScrap)) bundle.weeklyScrap = d.weeklyScrap;
        if (Array.isArray(d.monthlyDclrError)) bundle.monthlyDclrError = d.monthlyDclrError;
        if (Array.isArray(d.weeklyDclrError)) bundle.weeklyDclrError = d.weeklyDclrError;
        if (Array.isArray(d.declaredImeis)) bundle.declaredImeis = d.declaredImeis;
        if (Array.isArray(d.scannedImeis)) bundle.scannedImeis = d.scannedImeis;
        bundle.matchedSheets.push(sheetName);
        continue;
      }
    }

    // Hỗ trợ sheet KV dump LocalStorage (sunhouse_workers_v1, sunhouse_production_logs_v1...)
    const kvRows = readSheetSmart(ws);
    if (kvRows.length > 0) {
      const hasLsKeyRow = kvRows.some((r) => {
        const k = String(pickField(r, ['key', 'Key', 'lsKey', 'storageKey', 'Khóa']) || '').trim();
        return k.startsWith('sunhouse_');
      });
      if (hasLsKeyRow) {
        const groupedRaw = new Map<string, string>();
        kvRows.forEach((r) => {
          const k = String(pickField(r, ['key', 'Key', 'lsKey', 'storageKey', 'Khóa']) || '').trim();
          if (!k.startsWith('sunhouse_')) return;
          const chunkParts: string[] = [];
          const directVal = pickField(r, ['value', 'Value', 'data', 'json', 'Giá trị']);
          if (directVal !== undefined && directVal !== '') chunkParts.push(String(directVal));
          Object.keys(r)
            .filter((col) => /^value_?\d+$/i.test(col.trim()))
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
            .forEach((col) => {
              if (r[col]) chunkParts.push(String(r[col]));
            });
          const prevStr = groupedRaw.get(k) || '';
          groupedRaw.set(k, prevStr + chunkParts.join(''));
        });

        groupedRaw.forEach((rawStr, lsKey) => {
          try {
            const val = JSON.parse(rawStr);
            if (lsKey.includes('workers') && Array.isArray(val)) bundle.workers = val;
            else if (lsKey.includes('attendance') && Array.isArray(val)) bundle.attendanceLogs = val;
            else if (lsKey.includes('products') && Array.isArray(val)) bundle.products = val;
            else if (lsKey.includes('production_logs') && Array.isArray(val)) bundle.productionLogs = val;
            else if (lsKey.includes('monthly_plan') && val && typeof val === 'object') {
              bundle.monthlyPlan = compactMonthlyPlan(val);
            } else if (lsKey.includes('monthly_targets') && val && typeof val === 'object') {
              bundle.monthlyTargets = val;
            } else if (lsKey.includes('metrics_2025') && Array.isArray(val)) bundle.metrics2025 = val;
            else if (lsKey.includes('metrics_2026') && Array.isArray(val)) bundle.metrics2026 = val;
            else if (lsKey.includes('monthly_scrap') && Array.isArray(val)) bundle.monthlyScrap = val;
            else if (lsKey.includes('weekly_scrap') && Array.isArray(val)) bundle.weeklyScrap = val;
            else if (lsKey.includes('monthly_dclr_err') && Array.isArray(val)) bundle.monthlyDclrError = val;
            else if (lsKey.includes('weekly_dclr_err') && Array.isArray(val)) bundle.weeklyDclrError = val;
            else if (lsKey.includes('declared_imeis') && Array.isArray(val)) bundle.declaredImeis = val;
            else if (lsKey.includes('scanned_imeis') && Array.isArray(val)) bundle.scannedImeis = val;
          } catch {
            // ignore malformed JSON row
          }
        });
        bundle.matchedSheets.push(sheetName);
      }
    }
  }

  // Đưa các sheet Sản phẩm lên trước để productByCodeOrId được nạp đầy đủ trước khi map Nhật ký ca / KHSX / IMEI
  const orderedSheets = [...wb.SheetNames].sort((a, b) => {
    const na = normText(a);
    const nb = normText(b);
    const pa = na.includes('sanpham') || na.includes('product') || na.includes('danhmucsp') ? 0 : 1;
    const pb = nb.includes('sanpham') || nb.includes('product') || nb.includes('danhmucsp') ? 0 : 1;
    return pa - pb;
  });

  // Pass 2: Đọc & nhận diện linh hoạt từng sheet theo tên + cấu trúc cột
  for (const sheetName of orderedSheets) {
    if (bundle.matchedSheets.includes(sheetName)) continue;
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const rows = readSheetSmart(ws);
    const nName = normText(sheetName);

    // Bỏ qua các sheet phụ chỉ để xem / đối chiếu / hướng dẫn
    if (
      nName.includes('tongquan') ||
      nName.includes('huongdan') ||
      nName.includes('doichieuimei') ||
      nName.includes('sosanhimei')
    ) {
      continue;
    }

    // Cho phép sheet trống với một số bảng hợp lệ nếu tên sheet khớp chính xác,
    // nhưng ưu tiên kiểm tra dữ liệu thực tế
    if (rows.length === 0) {
      if (
        nName.includes('nhatky') ||
        nName.includes('baocaosanxuat') ||
        nName.includes('sanpham') ||
        nName.includes('nhansu') ||
        nName.includes('diemdanh') ||
        nName.includes('lichsu') ||
        nName.includes('muctieu') ||
        nName.includes('scrap') ||
        nName.includes('haohut') ||
        nName.includes('dclr') ||
        nName.includes('imei') ||
        nName.includes('khsx') ||
        nName.includes('kehoach')
      ) {
        bundle.matchedSheets.push(sheetName);
      }
      continue;
    }

    const colKeys = Object.keys(rows[0]).map(normText);
    const hasCol = (...candidates: string[]) =>
      candidates.some((c) => colKeys.includes(normText(c)));

    // 1. PRODUCTION LOGS
    if (
      nName.includes('nhatky') ||
      nName.includes('productionlog') ||
      nName.includes('baocaoca') ||
      nName.includes('baocaosanxuat') ||
      (hasCol('productId', 'productName', 'Mã SP', 'MaSP', 'Model') &&
        hasCol('actualUnits', 'actual_units', 'ThucHien', 'SanLuong', 'date', 'Ngay'))
    ) {
      const mappedLogs: ProductionLog[] = rows
        .map((r, idx): ProductionLog | null => {
          const date = normalizeDateStr(
            pickField(r, ['date', 'work_date', 'workDate', 'Ngày', 'Ngày SX', 'NgaySX'])
          );
          if (!date) return null;

          const rawProdId = String(
            pickField(r, ['productId', 'product_id', 'productCode', 'product_code', 'Mã SP', 'MaSP', 'Mã hàng']) || ''
          ).trim();
          const rawProdName = String(
            pickField(r, ['productName', 'product_name', 'Tên Sản Phẩm', 'TenSP', 'Sản phẩm', 'Model']) || rawProdId
          ).trim();
          const matchedProd =
            productByCodeOrId.get(rawProdId.toLowerCase()) ||
            productByCodeOrId.get(rawProdName.toLowerCase());

          const productId = matchedProd?.id || rawProdId || rawProdName;
          if (!productId) return null;

          const shift = String(
            pickField(r, ['shift', 'Ca', 'Ca làm việc', 'CaLamViec']) || 'Ca HC (08:00 - 17:00)'
          ).trim();

          const parsedHourlyActuals = tryParseJsonObj(
            pickField(r, ['hourlyActuals', 'hourly_actuals', 'ChiTietGio', 'SanLuongTheoGio'])
          );
          const hourlyActuals: Record<string, number> = parsedHourlyActuals
            ? compactNumberMap(parsedHourlyActuals as Record<string, number>)
            : {};

          // Thu thập thêm các cột khung giờ nếu file Excel lưu dạng cột ngang 6h-7h, 8h-9h...
          for (const [k, v] of Object.entries(r)) {
            const cleanKey = k.trim().toLowerCase().replace(/–/g, '-');
            if (SLOT_COL_REGEX.test(cleanKey)) {
              const num = toNum(v, 0);
              if (num > 0) hourlyActuals[cleanKey] = num;
            }
          }
          const cleanHourlyActuals = canonicalizeHourlyActuals(hourlyActuals);

          const parsedHourlyWorkers = tryParseJsonObj(
            pickField(r, ['hourlyWorkers', 'hourly_workers', 'NhanSuTheoGio', 'TongCongTheoGio'])
          );
          const parsedHourlyOfficial = tryParseJsonObj(
            pickField(r, ['hourlyOfficialWorkers', 'hourly_official_workers'])
          );
          const parsedHourlySeasonal = tryParseJsonObj(
            pickField(r, ['hourlySeasonalWorkers', 'hourly_seasonal_workers'])
          );

          const groupVal = pickField(r, ['productGroup', 'product_group', 'Phân nhóm', 'Nhóm', 'Bộ phận', 'department']);
          const productGroup: ProductGroup = groupVal
            ? normalizeGroup(groupVal)
            : matchedProd?.group || 'MLN';

          const actualFromHourly = Object.values(cleanHourlyActuals).reduce((s, n) => s + n, 0);
          const actualUnits =
            toNum(
              pickField(r, ['actualUnits', 'actual_units', 'quantity', 'Thực hiện', 'Sản lượng', 'Tổng SL', 'ThucHien']),
              0
            ) || actualFromHourly;

          const factor =
            toNum(
              pickField(r, ['equivalentFactor', 'equivalent_factor', 'factor', 'Hệ số QĐ', 'HSQĐ', 'HeSo']),
              0
            ) ||
            matchedProd?.factor ||
            1.0;

          const eqProducts =
            toNum(
              pickField(r, ['equivalentProducts', 'equivalent_products', 'SP Quy đổi', 'QuyDoi']),
              0
            ) || Math.round(actualUnits * factor);

          const workersCount = toNum(
            pickField(r, ['workersCount', 'workers_count', 'Tổng CN', 'Số CN', 'Nhân lực', 'TongCN']),
            0
          );
          const officialWorkers = toNum(
            pickField(r, ['officialWorkers', 'official_workers', 'Chính thức', 'CNCT']),
            0
          );
          const seasonalWorkers = toNum(
            pickField(r, ['seasonalWorkers', 'seasonal_workers', 'Thời vụ', 'CNTV']),
            0
          );

          const lpPct = toNum(
            pickField(r, ['laborProductivityPercent', 'labor_productivity_percent', 'NSLĐ (%)', 'NSLĐ', 'NSLD']),
            0
          );

          const rawDailyPlan = pickField(r, ['dailyPlan', 'daily_plan', 'KHSX Ngày', 'KHSX', 'KeHoachNgay']);
          const rawDelayed = pickField(r, ['delayedWeeklyQty', 'delayed_weekly_qty', 'Trễ KH', 'SoLuongTreKH']);

          const logId =
            String(pickField(r, ['id', 'ID', 'Mã bản ghi']) || '').trim() ||
            `log-${date}-${productId}-${idx}`;

          return {
            id: logId,
            date,
            shift,
            lineId: String(
              pickField(r, ['lineId', 'line_id']) ||
                (productGroup === 'BG' ? 'dcbg' : productGroup === 'RMA' ? 'dcrma' : 'dcro')
            ),
            lineName: String(
              pickField(r, ['lineName', 'line_name', 'Chuyền', 'Dây chuyền']) ||
                (productGroup === 'BG'
                  ? 'Dây chuyền Bếp Gas (DCBG)'
                  : productGroup === 'RMA'
                  ? 'Dây chuyền Bảo hành RMA'
                  : 'Dây chuyền Lắp Ráp RO (DCRO)')
            ),
            productId,
            productName: rawProdName || matchedProd?.name || productId,
            productGroup,
            actualUnits,
            workersCount,
            officialWorkers,
            seasonalWorkers,
            equivalentFactor: factor,
            equivalentProducts: eqProducts,
            laborProductivityPercent: lpPct,
            technicianName: String(
              pickField(r, ['technicianName', 'technician_name', 'Kỹ thuật', 'Người lập']) ||
                'Nguyễn Minh Hoàng Khiêm ( DCLR )'
            ),
            dailyPlan: rawDailyPlan !== undefined && rawDailyPlan !== '' ? toNum(rawDailyPlan, 0) : undefined,
            delayedWeeklyQty:
              rawDelayed !== undefined && rawDelayed !== '' ? toNum(rawDelayed, 0) : undefined,
            hourlyActuals: cleanHourlyActuals,
            hourlyWorkers: parsedHourlyWorkers
              ? canonicalizeHourlyActuals(parsedHourlyWorkers as Record<string, number>)
              : {},
            hourlyOfficialWorkers: parsedHourlyOfficial
              ? canonicalizeHourlyActuals(parsedHourlyOfficial as Record<string, number>)
              : {},
            hourlySeasonalWorkers: parsedHourlySeasonal
              ? canonicalizeHourlyActuals(parsedHourlySeasonal as Record<string, number>)
              : {},
          };
        })
        .filter((x): x is ProductionLog => x !== null);

      if (mappedLogs.length > 0) {
        bundle.productionLogs = [...(bundle.productionLogs || []), ...mappedLogs];
      }
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    // 2. PRODUCTS
    if (
      nName.includes('sanpham') ||
      nName.includes('product') ||
      nName.includes('danhmucsp') ||
      (hasCol('code', 'Mã SP', 'MaSP') && hasCol('factor', 'Hệ số quy đổi', 'HSQĐ', 'HeSo'))
    ) {
      const mappedProds: ProductDefinition[] = rows
        .map((r, idx): ProductDefinition | null => {
          const code = String(
            pickField(r, ['code', 'Mã SP', 'MaSP', 'Mã hàng', 'Model']) || ''
          )
            .trim()
            .toUpperCase();
          const name = String(
            pickField(r, ['name', 'Tên Sản Phẩm', 'TenSP', 'Tên hàng']) || code
          ).trim();
          const id = String(pickField(r, ['id', 'ID']) || '').trim() || `prod-${code.toLowerCase()}-${idx}`;
          if (!code && !name) return null;
          const group = normalizeGroup(pickField(r, ['group', 'Phân nhóm', 'Nhóm', 'Bộ phận']));
          const factor = toNum(pickField(r, ['factor', 'Hệ số quy đổi', 'Hệ số QĐ', 'HSQĐ', 'HeSo']), 1.0) || 1.0;
          const rawPrice = pickField(r, ['price', 'Đơn giá', 'Đơn giá (VND)', 'Gia']);
          const p: ProductDefinition = {
            id,
            code: code || id.toUpperCase(),
            name: name || code,
            group,
            factor,
            unit: String(pickField(r, ['unit', 'ĐVT', 'Đơn vị']) || 'Cái'),
            description: String(pickField(r, ['description', 'Mô tả', 'Ghi chú']) || ''),
            ...(rawPrice !== undefined && rawPrice !== '' ? { price: toNum(rawPrice, 0) } : {}),
          };
          productByCodeOrId.set(p.id.toLowerCase(), p);
          productByCodeOrId.set(p.code.toLowerCase(), p);
          return p;
        })
        .filter((x): x is ProductDefinition => x !== null);

      if (mappedProds.length > 0) {
        bundle.products = [...(bundle.products || []), ...mappedProds];
      }
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    // 3. WORKERS
    if (
      nName.includes('nhansu') ||
      nName.includes('worker') ||
      nName.includes('congnhan') ||
      nName.includes('nhanvien') ||
      (hasCol('name', 'Họ và Tên', 'HoTen', 'TenNV') && hasCol('division', 'Bộ phận', 'BoPhan'))
    ) {
      const mappedWorkers: Worker[] = rows
        .map((r, idx): Worker | null => {
          const name = String(pickField(r, ['name', 'Họ và Tên', 'Họ tên', 'HoTen', 'Tên NV']) || '').trim();
          if (!name) return null;
          const rawId = String(
            pickField(r, ['id', 'ID', 'Mã NV', 'MaNV', 'qrCode', 'qr_code', 'Mã QR']) || `NV-${idx + 1}`
          ).trim();
          const division = normalizeWorkerDivision(
            pickField(r, ['division', 'Bộ phận', 'BoPhan', 'Chuyền'])
          );
          const type = normalizeWorkerType(
            pickField(r, ['type', 'Loại nhân sự', 'Loại NV', 'LoaiLaoDong']),
            rawId
          );
          const qrCode = String(
            pickField(r, ['qrCode', 'qr_code', 'Mã QR', 'Mã NV']) || rawId
          ).trim();
          const imageUrl = String(pickField(r, ['imageUrl', 'image_url', 'Anh']) || '').trim();
          return {
            id: rawId,
            name,
            division,
            type,
            qrCode,
            ...(imageUrl ? { imageUrl } : {}),
          };
        })
        .filter((x): x is Worker => x !== null);

      if (mappedWorkers.length > 0) {
        bundle.workers = [...(bundle.workers || []), ...mappedWorkers];
      }
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    // 4. ATTENDANCE
    if (
      nName.includes('diemdanh') ||
      nName.includes('attendance') ||
      nName.includes('chamcong') ||
      hasCol('workerId', 'worker_id', 'checkInTime', 'check_in_time', 'Giờ vào')
    ) {
      const mappedAtt: AttendanceRecord[] = rows
        .map((r, idx): AttendanceRecord | null => {
          const workerId = String(
            pickField(r, ['workerId', 'worker_id', 'Mã NV', 'MaNV']) || ''
          ).trim();
          const date = normalizeDateStr(pickField(r, ['date', 'Ngày', 'Ngay']));
          const checkInTime = String(
            pickField(r, ['checkInTime', 'check_in_time', 'Giờ vào', 'GioVao']) || ''
          ).trim();
          if (!workerId || !date || !checkInTime) return null;
          const slot = String(pickField(r, ['slot', 'Khung giờ', 'Ca']) || '').trim();
          const checkOutTime = String(
            pickField(r, ['checkOutTime', 'check_out_time', 'Giờ ra', 'GioRa']) || ''
          ).trim();
          const divRaw = pickField(r, ['scannedDivision', 'scanned_division', 'Bộ phận', 'BoPhan']);
          const id =
            String(pickField(r, ['id', 'ID']) || '').trim() ||
            `att-${date}-${workerId}-${idx}`;
          return {
            id,
            workerId,
            date,
            ...(slot ? { slot } : {}),
            checkInTime,
            ...(checkOutTime ? { checkOutTime } : {}),
            ...(divRaw ? { scannedDivision: normalizeWorkerDivision(divRaw) } : {}),
          };
        })
        .filter((x): x is AttendanceRecord => x !== null);

      if (mappedAtt.length > 0) {
        bundle.attendanceLogs = [...(bundle.attendanceLogs || []), ...mappedAtt];
      }
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    // 5. MONTHLY PLAN (KHSX THÁNG)
    if (
      nName.includes('khsx') ||
      nName.includes('kehoach') ||
      nName.includes('monthlyplan')
    ) {
      const planMap: Record<string, Record<string, Record<number, number>>> = {
        ...(bundle.monthlyPlan || {}),
      };
      for (const r of rows) {
        const jsonPlan = tryParseJsonObj(pickField(r, ['plan_data', 'planData', 'data']));
        if (jsonPlan) {
          Object.assign(planMap, compactMonthlyPlan(jsonPlan as any));
          continue;
        }
        const ymRaw = String(
          pickField(r, ['ym', 'yearMonth', 'Tháng', 'Thang', 'monthKey', 'Kỳ']) || ''
        ).trim();
        let ym = '';
        if (/^\d{4}[\/\-]\d{1,2}/.test(ymRaw)) {
          const m = ymRaw.match(/^(\d{4})[\/\-](\d{1,2})/);
          if (m) ym = `${m[1]}-${m[2].padStart(2, '0')}`;
        } else if (/^\d{1,2}[\/\-]\d{4}/.test(ymRaw)) {
          const m = ymRaw.match(/^(\d{1,2})[\/\-](\d{4})/);
          if (m) ym = `${m[2]}-${m[1].padStart(2, '0')}`;
        } else {
          const mTh = ymRaw.match(/(\d{1,2})\D+(\d{4})/);
          if (mTh) ym = `${mTh[2]}-${mTh[1].padStart(2, '0')}`;
        }

        const dateColStr = normalizeDateStr(pickField(r, ['date', 'Ngày SX', 'NgaySX']));
        if (!ym && /^\d{4}-\d{2}-\d{2}$/.test(dateColStr)) {
          ym = dateColStr.slice(0, 7);
        }

        const prodRaw = String(
          pickField(r, ['productId', 'product_id', 'code', 'Mã SP', 'MaSP', 'Mã hàng', 'Model']) || ''
        ).trim();
        const matched =
          productByCodeOrId.get(prodRaw.toLowerCase()) ||
          findProductByIdOrCode(prodRaw, existingProducts);
        const prodId = matched?.id || prodRaw;
        if (!ym || !prodId) continue;

        if (!planMap[ym]) planMap[ym] = {};
        if (!planMap[ym][prodId]) planMap[ym][prodId] = {};

        // Dạng dòng đơn (day, qty)
        const singleDay = pickField(r, ['day', 'Ngày', 'Ngay']);
        const singleQty = pickField(r, ['qty', 'plan', 'Số lượng', 'SL', 'KHSX']);
        if (singleDay !== undefined && singleQty !== undefined) {
          const dNum = parseInt(String(singleDay), 10);
          const qNum = toNum(singleQty, 0);
          if (dNum >= 1 && dNum <= 31 && qNum > 0) {
            planMap[ym][prodId][dNum] = qNum;
          }
          continue;
        }

        // Dạng bảng ngang 31 ngày ('1'..'31' hoặc 'Ngày 1'..'Ngày 31' hoặc 'N1'..'N31')
        for (const [k, v] of Object.entries(r)) {
          const m = k.trim().match(/^(?:ngày\s*|ngay\s*|n|day\s*)?0?(\d{1,2})$/i);
          if (m) {
            const dNum = parseInt(m[1], 10);
            const qNum = toNum(v, 0);
            if (dNum >= 1 && dNum <= 31 && qNum > 0) {
              planMap[ym][prodId][dNum] = qNum;
            }
          }
        }
      }
      const compactedPlan = compactMonthlyPlan(planMap);
      if (Object.keys(compactedPlan).length > 0) {
        bundle.monthlyPlan = compactedPlan;
      }
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    // 6. METRICS 2025 / 2026
    if (
      nName.includes('lichsu2025') ||
      nName.includes('lichsu2026') ||
      nName.includes('history2025') ||
      nName.includes('history2026') ||
      nName.includes('metrics2025') ||
      nName.includes('metrics2026') ||
      hasCol('productionMandays', 'actualProducts', 'equivalentProducts')
    ) {
      const is2025 = nName.includes('2025');
      const is2026 = nName.includes('2026');
      const mappedMetrics: MonthlyMetric[] = rows
        .map((r): MonthlyMetric | null => {
          const month = toNum(pickField(r, ['month', 'Tháng', 'Thang']), 0);
          if (!month || month < 1 || month > 12) return null;

          const pickNullableNum = (aliases: string[]): number | null => {
            const raw = pickField(r, aliases);
            if (raw === undefined || raw === null || raw === '') return null;
            return toNum(raw, 0);
          };

          const lp = pickNullableNum([
            'laborProductivityPercent',
            'NSLĐ (%)',
            'NSLĐ',
            'NSLD',
          ]);
          const act = pickNullableNum([
            'actualProducts',
            'totalActualUnits',
            'Tổng thực hiện',
            'ThucHien',
            'Sản lượng thực tế',
          ]);
          const eq = pickNullableNum([
            'equivalentProducts',
            'totalEqProducts',
            'Tổng SP quy đổi',
            'SPQuyDoi',
            'Sản phẩm quy đổi',
          ]);
          const md = pickNullableNum([
            'productionMandays',
            'totalWorkers',
            'Tổng công',
            'Ngày công',
            'CongSX',
          ]);
          const manualRaw = pickField(r, ['manualOverride', 'Thủ công']);
          const manualOverride =
            manualRaw === true ||
            String(manualRaw).toLowerCase() === 'true' ||
            String(manualRaw) === '1';

          return {
            month,
            laborProductivityPercent: lp,
            actualProducts: act,
            equivalentProducts: eq,
            productionMandays: md,
            ...(manualOverride ? { manualOverride: true } : {}),
          };
        })
        .filter((x): x is MonthlyMetric => x !== null);

      if (mappedMetrics.length > 0) {
        if (is2025) bundle.metrics2025 = mappedMetrics;
        else if (is2026 || !is2025) bundle.metrics2026 = mappedMetrics;
      }
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    // 7. TARGETS (MỤC TIÊU)
    if (
      nName.includes('muctieu') ||
      nName.includes('target') ||
      (hasCol('key', 'Mục', 'Khoa') && hasCol('target', 'Mục tiêu', 'GiaTri'))
    ) {
      const targetObj: Record<string, number> = { ...(bundle.monthlyTargets || {}) };
      rows.forEach((r) => {
        const k = String(pickField(r, ['key', 'Key', 'Mã', 'Tháng', 'Mục']) || '').trim();
        const val = pickField(r, ['target', 'Target', 'Mục tiêu', 'Giá trị', 'value']);
        if (k && val !== undefined && val !== '') {
          targetObj[k] = toNum(val, 110);
        }
      });
      if (Object.keys(targetObj).length > 0) {
        bundle.monthlyTargets = targetObj;
      }
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    // 8. QUALITY: SCRAP & DCLR ERROR RATE
    if (
      nName.includes('scrapthang') ||
      nName.includes('monthlyscrap') ||
      nName.includes('haohutthang') ||
      (nName.includes('haohut') && nName.includes('thang'))
    ) {
      const mapped = rows
        .map((r): MonthlyScrapReport | null => {
          const month = toNum(pickField(r, ['month', 'Tháng', 'Thang']), 0);
          if (!month) return null;
          const rawCost = pickField(r, ['scrapCost', 'Chi phí', 'Hao hụt', 'GiaTri', 'cost']);
          return {
            month,
            scrapCost:
              rawCost === undefined || rawCost === null || rawCost === ''
                ? null
                : toNum(rawCost, 0),
          };
        })
        .filter((x): x is MonthlyScrapReport => x !== null);
      if (mapped.length > 0) bundle.monthlyScrap = mapped;
      bundle.matchedSheets.push(sheetName);
      continue;
    }
    if (
      nName.includes('scraptuan') ||
      nName.includes('weeklyscrap') ||
      nName.includes('haohuttuan') ||
      (nName.includes('haohut') && nName.includes('tuan'))
    ) {
      const mapped = rows
        .map((r): WeeklyScrapReport | null => {
          const week = String(pickField(r, ['week', 'Tuần', 'Tuan']) || '').trim();
          if (!week) return null;
          const rawCost = pickField(r, ['scrapCost', 'Chi phí', 'Hao hụt', 'GiaTri', 'cost']);
          const rawMonth = pickField(r, ['month', 'Tháng', 'Thang']);
          return {
            week,
            scrapCost:
              rawCost === undefined || rawCost === null || rawCost === ''
                ? null
                : toNum(rawCost, 0),
            ...(rawMonth !== undefined && rawMonth !== '' ? { month: toNum(rawMonth, 1) } : {}),
          };
        })
        .filter((x): x is WeeklyScrapReport => x !== null);
      if (mapped.length > 0) bundle.weeklyScrap = mapped;
      bundle.matchedSheets.push(sheetName);
      continue;
    }
    if (
      nName.includes('dclrthang') ||
      nName.includes('loithang') ||
      nName.includes('monthlydclr') ||
      nName.includes('tyleloithang') ||
      (nName.includes('loi') && nName.includes('thang') && !nName.includes('nhatky'))
    ) {
      const mapped = rows
        .map((r): MonthlyDclreErrorRate | null => {
          const month = toNum(pickField(r, ['month', 'Tháng', 'Thang']), 0);
          if (!month) return null;
          const rawErr = pickField(r, ['errorRate', 'Tỷ lệ lỗi', 'TyLeLoi', 'rate']);
          return {
            month,
            errorRate:
              rawErr === undefined || rawErr === null || rawErr === '' ? null : toNum(rawErr, 0),
          };
        })
        .filter((x): x is MonthlyDclreErrorRate => x !== null);
      if (mapped.length > 0) bundle.monthlyDclrError = mapped;
      bundle.matchedSheets.push(sheetName);
      continue;
    }
    if (
      nName.includes('dclrtuan') ||
      nName.includes('loituan') ||
      nName.includes('weeklydclr') ||
      nName.includes('tyleloituan') ||
      (nName.includes('loi') && nName.includes('tuan'))
    ) {
      const mapped = rows
        .map((r): WeeklyDclreErrorRate | null => {
          const week = String(pickField(r, ['week', 'Tuần', 'Tuan']) || '').trim();
          if (!week) return null;
          const rawErr = pickField(r, ['errorRate', 'Tỷ lệ lỗi', 'TyLeLoi', 'rate']);
          const rawMonth = pickField(r, ['month', 'Tháng', 'Thang']);
          return {
            week,
            errorRate:
              rawErr === undefined || rawErr === null || rawErr === '' ? null : toNum(rawErr, 0),
            ...(rawMonth !== undefined && rawMonth !== '' ? { month: toNum(rawMonth, 1) } : {}),
          };
        })
        .filter((x): x is WeeklyDclreErrorRate => x !== null);
      if (mapped.length > 0) bundle.weeklyDclrError = mapped;
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    // 9. IMEI DECLARED & SCANNED
    if (
      nName.includes('imeikhaibao') ||
      nName.includes('imeikhsx') ||
      nName.includes('declaredimei') ||
      (nName.includes('imei') && (nName.includes('khaibao') || nName.includes('khsx') || nName.includes('declare')))
    ) {
      const mappedDecl: DeclaredImeiRecord[] = rows
        .map((r): DeclaredImeiRecord | null => {
          const imei = String(pickField(r, ['imei', 'IMEI', 'Mã IMEI', 'MaIMEI']) || '')
            .trim()
            .toUpperCase();
          if (!imei) return null;
          const rawProd = String(
            pickField(r, ['productId', 'product_id', 'code', 'Mã SP', 'MaSP', 'Model']) || ''
          ).trim();
          const matched = productByCodeOrId.get(rawProd.toLowerCase());
          const date = normalizeDateStr(pickField(r, ['date', 'Ngày', 'Ngày KHSX', 'Ngay']));
          return {
            imei,
            productId: matched?.id || rawProd,
            date: date || new Date().toISOString().slice(0, 10),
          };
        })
        .filter((x): x is DeclaredImeiRecord => x !== null);

      if (mappedDecl.length > 0) {
        const declMap = new Map<string, DeclaredImeiRecord>();
        [...(bundle.declaredImeis || []), ...mappedDecl].forEach((d) => declMap.set(d.imei, d));
        bundle.declaredImeis = Array.from(declMap.values());
      }
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    if (
      nName.includes('imeidaquet') ||
      nName.includes('imeiquet') ||
      nName.includes('scannedimei') ||
      (nName.includes('imei') && (nName.includes('quet') || nName.includes('scan') || nName.includes('thucte'))) ||
      ((nName.includes('imei') || hasCol('imei', 'Mã IMEI')) && !nName.includes('doichieu') && !nName.includes('sosanh'))
    ) {
      const mappedScan: ScannedImeiRecord[] = rows
        .map((r, idx): ScannedImeiRecord | null => {
          const imei = String(pickField(r, ['imei', 'IMEI', 'Mã IMEI', 'MaIMEI']) || '')
            .trim()
            .toUpperCase();
          if (!imei) return null;
          const rawProd = String(
            pickField(r, ['productId', 'product_id', 'code', 'Mã SP', 'MaSP', 'Model']) || ''
          ).trim();
          const matched = productByCodeOrId.get(rawProd.toLowerCase());
          const date = normalizeDateStr(pickField(r, ['date', 'Ngày', 'Ngay']));
          const slot = String(pickField(r, ['slot', 'Khung giờ', 'Ca']) || '').trim();
          const ts = String(
            pickField(r, ['timestamp', 'scan_timestamp', 'Thời gian quét', 'ThoiGian']) ||
              new Date().toISOString()
          ).trim();
          const id =
            String(pickField(r, ['id', 'ID']) || '').trim() ||
            `scan-imp-${date}-${imei}-${idx}`;
          return {
            id,
            imei,
            productId: matched?.id || rawProd,
            date: date || ts.slice(0, 10) || new Date().toISOString().slice(0, 10),
            slot,
            timestamp: ts,
          };
        })
        .filter((x): x is ScannedImeiRecord => x !== null);

      if (mappedScan.length > 0) {
        const scanMap = new Map<string, ScannedImeiRecord>();
        [...(bundle.scannedImeis || []), ...mappedScan].forEach((s) => scanMap.set(s.id, s));
        bundle.scannedImeis = Array.from(scanMap.values());
      }
      bundle.matchedSheets.push(sheetName);
      continue;
    }

    bundle.unmatchedSheets.push(sheetName);
  }

  return bundle;
}
