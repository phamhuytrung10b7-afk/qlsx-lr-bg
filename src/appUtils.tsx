import { useState, useEffect } from 'react';
export interface FormModelItem {
  id: string;
  productId: string;
  dailyPlan?: number;
  delayedWeeklyQty?: number;
  note?: string;
  hourlyActuals: { [slotName: string]: number };
}

export interface YearWeek {
  id: number; // e.g. 1 to 53
  days: { dateStr: string; dayNum: number; monthNum: number }[];
  label: string;
}



// Function to calculate ISO-like weeks but shifted to Friday-Thursday
export function getFridayToThursdayWeeksForMonth(year: number, month: number): string[] {
  let w1Start = new Date(year, 0, 1);
  while (w1Start.getDay() !== 5) {
    w1Start.setDate(w1Start.getDate() - 1);
  }
  
  let weeks: string[] = [];
  for (let i = 1; i <= 53; i++) {
    let weekStart = new Date(w1Start);
    weekStart.setDate(w1Start.getDate() + (i - 1) * 7);
    let weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    
    let mStart = new Date(year, month - 1, 1);
    let mEnd = new Date(year, month, 0); // Last day of month
    
    // Check overlap
    if (weekStart <= mEnd && weekEnd >= mStart) {
      weeks.push("W" + i);
    }
  }
  return weeks;
}

export function getStandardYearWeeks(year: number): YearWeek[] {
  const weeks: YearWeek[] = [];
  let currentWeekDays: { dateStr: string; dayNum: number; monthNum: number }[] = [];
  let weekIndex = 1;

  for (let m = 1; m <= 12; m++) {
    const daysInMonth = new Date(year, m, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, m - 1, d);
      const dayOfWeek = date.getDay(); // 0: CN, 1: T2, ..., 5: T6, 6: T7
      const dateStr = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

      // Monday starts a new week!
      if (dayOfWeek === 1 && currentWeekDays.length > 0) {
        weeks.push({
          id: weekIndex,
          days: [...currentWeekDays],
          label: ""
        });
        weekIndex++;
        currentWeekDays = [];
      }

      currentWeekDays.push({ dateStr, dayNum: d, monthNum: m });
    }
  }

  if (currentWeekDays.length > 0) {
    weeks.push({
      id: weekIndex,
      days: [...currentWeekDays],
      label: ""
    });
  }

  const getDayName = (y: number, mon: number, day: number) => {
    const dayNames = ["CN", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
    return dayNames[new Date(y, mon - 1, day).getDay()];
  };

  return weeks.map(w => {
    const first = w.days[0];
    const last = w.days[w.days.length - 1];
    const firstLabel = `${getDayName(year, first.monthNum, first.dayNum)} ${String(first.dayNum).padStart(2, '0')}/${String(first.monthNum).padStart(2, '0')}`;
    const lastLabel = `${getDayName(year, last.monthNum, last.dayNum)} ${String(last.dayNum).padStart(2, '0')}/${String(last.monthNum).padStart(2, '0')}`;
    return {
      ...w,
      label: `Tuần W${w.id} (${firstLabel} - ${lastLabel})`
    };
  });
}

export function getYearWeeks(year: number): YearWeek[] {
  const weeks: YearWeek[] = [];
  let currentWeekDays: { dateStr: string; dayNum: number; monthNum: number }[] = [];
  let weekIndex = 1;

  for (let m = 1; m <= 12; m++) {
    const daysInMonth = new Date(year, m, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, m - 1, d);
      const dayOfWeek = date.getDay(); // 0: CN, 1: T2, ..., 5: T6, 6: T7
      const dateStr = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

      // Friday starts a new week!
      if (dayOfWeek === 5 && currentWeekDays.length > 0) {
        weeks.push({
          id: weekIndex,
          days: [...currentWeekDays],
          label: ""
        });
        weekIndex++;
        currentWeekDays = [];
      }

      currentWeekDays.push({ dateStr, dayNum: d, monthNum: m });
    }
  }

  if (currentWeekDays.length > 0) {
    weeks.push({
      id: weekIndex,
      days: [...currentWeekDays],
      label: ""
    });
  }

  const getDayName = (y: number, mon: number, day: number) => {
    const dayNames = ["CN", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
    return dayNames[new Date(y, mon - 1, day).getDay()];
  };

  return weeks.map(w => {
    const first = w.days[0];
    const last = w.days[w.days.length - 1];
    const firstLabel = `${getDayName(year, first.monthNum, first.dayNum)} ${String(first.dayNum).padStart(2, '0')}/${String(first.monthNum).padStart(2, '0')}`;
    const lastLabel = `${getDayName(year, last.monthNum, last.dayNum)} ${String(last.dayNum).padStart(2, '0')}/${String(last.monthNum).padStart(2, '0')}`;
    return {
      ...w,
      label: `Tuần W${w.id} (${firstLabel} - ${lastLabel})`
    };
  });
}

export function getWeeksInMonth(year: number, month: number): YearWeek[] {
  const allWeeks = getYearWeeks(year);
  return allWeeks.filter(w => w.days.some(d => d.monthNum === month));
}

export const EXCEL_STANDARD_SLOTS = [
  "6h-7h", "7h-8h", "8h-9h", "9h-10h", "10h-11h", "11h-12h",
  "13h-14h", "14h-15h", "15h-16h", "16h-17h", "17h-18h",
  "18h-19h", "19h-20h", "20h-21h", "21h-21h30"
];

export function getShiftSlots(_shift?: string): string[] {
  return [
    "6h-7h", "7h-8h", "8h-9h", "9h-10h", "10h-11h", "11h-12h",
    "13h-14h", "14h-15h", "15h-16h", "16h-17h", "17h-18h",
    "18h-19h", "19h-20h", "20h-21h", "21h-21h30"
  ];
}

// Phân tích thành phần thời gian (ví dụ: '6', '6h', '6h30', '06:00', '21h30') thành số phút tính từ 00:00
export function parseSlotTimePart(timeStr: string): number | null {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const clean = timeStr.trim().toLowerCase().replace(/\s+/g, '');
  const match = clean.match(/^(\d{1,2})(?:[h:.](\d{1,2})?|h)?$/);
  if (!match) return null;

  const hour = parseInt(match[1], 10);
  const min = match[2] ? parseInt(match[2], 10) : 0;
  if (isNaN(hour) || isNaN(min) || hour < 0 || hour > 24 || min < 0 || min >= 60) {
    return null;
  }
  return hour * 60 + min;
}

// Chuyển đổi số phút thành chuỗi chuẩn Excel (ví dụ: 360 -> '6h', 1290 -> '21h30')
export function formatMinutesToSlotTime(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const min = minutes % 60;
  if (min === 0) return `${hour}h`;
  return `${hour}h${String(min).padStart(2, '0')}`;
}

// Phân tích khung giờ thành khoảng thời gian [startMin, endMin) và chuỗi hiển thị chuẩn tắc
export function parseSlotRange(slot: string): { startMin: number; endMin: number; canonical: string } | null {
  if (!slot || typeof slot !== 'string') return null;
  const s = slot.trim().toLowerCase().replace(/–/g, '-').replace(/\s+/g, '');
  if (s.startsWith('ca') || s.includes('08:00-17:00') || s.includes('cahc')) return null;

  const parts = s.split('-');
  if (parts.length === 2) {
    const startMin = parseSlotTimePart(parts[0]);
    const endMin = parseSlotTimePart(parts[1]);
    if (startMin === null || endMin === null || startMin >= endMin) {
      return null;
    }
    const canonical = `${formatMinutesToSlotTime(startMin)}-${formatMinutesToSlotTime(endMin)}`;
    return { startMin, endMin, canonical };
  } else if (parts.length === 1) {
    // Xử lý các khung giờ biểu diễn đơn lẻ (ví dụ: '7h', '8h', '07:00', '7')
    const startMin = parseSlotTimePart(parts[0]);
    if (startMin !== null && startMin >= 0 && startMin < 24 * 60) {
      let endMin = startMin + 60;
      if (startMin === 21 * 60) {
        endMin = 21 * 60 + 30; // 21h - 21h30
      }
      const canonical = `${formatMinutesToSlotTime(startMin)}-${formatMinutesToSlotTime(endMin)}`;
      return { startMin, endMin, canonical };
    }
  }

  return null;
}

// Kiểm tra 2 khung giờ có bị trùng lặp hoặc giao thoa thời gian với nhau không
export function areSlotsOverlapping(slotA: string, slotB: string): boolean {
  if (!slotA || !slotB) return false;
  const rangeA = parseSlotRange(slotA);
  const rangeB = parseSlotRange(slotB);

  if (rangeA && rangeB) {
    // Hai khoảng [S1, E1) và [S2, E2) giao nhau khi và chỉ khi: max(S1, S2) < min(E1, E2)
    return Math.max(rangeA.startMin, rangeB.startMin) < Math.min(rangeA.endMin, rangeB.endMin);
  }

  // Fallback so sánh chuỗi nếu định dạng đặc biệt
  const normA = slotA.toLowerCase().replace(/\s+/g, '');
  const normB = slotB.toLowerCase().replace(/\s+/g, '');
  return normA === normB;
}

// Loại bỏ hoàn toàn các khung giờ trùng lặp hoặc giao thoa nhau, sắp xếp tăng dần theo thời gian
export function deduplicateAndSortSlots(slots: string[]): string[] {
  if (!slots || !Array.isArray(slots) || slots.length === 0) {
    return [...EXCEL_STANDARD_SLOTS];
  }

  const validParsed: { startMin: number; endMin: number; canonical: string }[] = [];

  for (const s of slots) {
    if (!s || typeof s !== 'string') continue;
    const parsed = parseSlotRange(s);
    if (!parsed) continue;

    // Kiểm tra xem đã có slot nào giao thoa thời gian với slot này chưa
    const isConflict = validParsed.some(existing =>
      Math.max(existing.startMin, parsed.startMin) < Math.min(existing.endMin, parsed.endMin)
    );

    if (!isConflict) {
      validParsed.push(parsed);
    }
  }

  if (validParsed.length === 0) {
    return [...EXCEL_STANDARD_SLOTS];
  }

  // Sắp xếp thứ tự thời gian tăng dần từ sớm đến muộn
  validParsed.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  return validParsed.map(p => p.canonical);
}

export function isValidHourlySlot(slot: string): boolean {
  if (!slot || typeof slot !== 'string') return false;
  const s = slot.trim().toUpperCase();
  if (
    s.startsWith("CA ") ||
    s.startsWith("CA_") ||
    s.includes("08:00 - 17:00") ||
    s.includes("08:00-17:00") ||
    s.includes("CA HC") ||
    s.includes("CA 1") ||
    s.includes("CA 2") ||
    s.includes("CA 3")
  ) {
    return false;
  }
  return parseSlotRange(slot) !== null;
}

export function formatSlotLabel(slot: string): string {
  if (!slot || typeof slot !== 'string') return "";
  const parsed = parseSlotRange(slot);
  if (parsed) return parsed.canonical;
  return slot.trim().toLowerCase();
}

export function cleanModelCode(str: string): string {
  if (!str || typeof str !== "string") return "";
  let s = str.trim().toUpperCase();
  // Loại bỏ các tiền tố quản lý nội bộ nhà máy (BBDK2, BBDK, BBD, RMV, RRO1, MMKRO, MMLN)
  s = s.replace(/^(BBDK2|BBDK|BBD|RMV|RRO1|MMKRO|MMLN)/i, "");
  return s;
}

export function getProductModelCode(name: string, fallbackCode?: string): string {
  if (!name && !fallbackCode) return "";
  const text = ((name || "") + " " + (fallbackCode || "")).normalize("NFC");
  const words = text.replace(/[\(\)\[\],\-_\/]/g, " ").split(/\s+/);
  
  // Ưu tiên các họ model chuẩn của Sunhouse: SHA, SHB, SHD, MMB, MMBB, APB, MH
  for (const word of words) {
    const cleanWord = cleanModelCode(word);
    if (/^(SHA|SHB|SHD|MMB|MMBB|APB|MH)[A-Z0-9-]+$/i.test(cleanWord)) {
      return cleanWord.toUpperCase();
    }
  }
  
  // Nhận diện mã có cả chữ cái và số độ dài >= 4
  for (const word of words) {
    const cleanWord = cleanModelCode(word);
    if (/[A-Z]/.test(cleanWord) && /[0-9]/.test(cleanWord) && cleanWord.length >= 4) {
      return cleanWord.toUpperCase();
    }
  }
  
  if (fallbackCode) return cleanModelCode(fallbackCode);
  return cleanModelCode(name);
}

export const YAXIS_DOMAIN: [number, "auto"] = [0, "auto"];

// Bộ nhớ đệm O(1) tăng tốc độ nhận diện Canonical Key cho Model
const canonicalKeyCache = new Map<string, string>();

// Lấy Canonical Key đại diện duy nhất cho một Model
export function getCanonicalProductKey(prodOrId: any, prodList: any[] = []): string {
  if (!prodOrId) return "";
  if (typeof prodOrId === "object") {
    const extracted = getProductModelCode(prodOrId.name, prodOrId.code);
    if (extracted) return extracted.toUpperCase();
    if (prodOrId.code) return cleanModelCode(prodOrId.code);
    return String(prodOrId.id || "").trim().toUpperCase();
  }

  const c = String(prodOrId).trim().toUpperCase();
  if (canonicalKeyCache.has(c)) {
    return canonicalKeyCache.get(c)!;
  }

  let resolvedKey = "";
  const found = prodList.find(x => 
    (x.id && String(x.id).trim().toUpperCase() === c) || 
    (x.code && String(x.code).trim().toUpperCase() === c) || 
    (x.code && cleanModelCode(x.code) === cleanModelCode(c)) ||
    (x.name && getProductModelCode(x.name, x.code) === c)
  );

  if (found) {
    const code = getProductModelCode(found.name, found.code);
    resolvedKey = code ? code.toUpperCase() : (found.code ? cleanModelCode(found.code) : String(found.id).trim().toUpperCase());
  } else {
    const directExtracted = getProductModelCode(c);
    resolvedKey = directExtracted ? directExtracted.toUpperCase() : cleanModelCode(c);
  }

  if (c && resolvedKey) {
    canonicalKeyCache.set(c, resolvedKey);
  }
  return resolvedKey;
}

export function getModelKeyForItem(productId?: string, prodList: any[] = []): string {
  return getCanonicalProductKey(productId, prodList);
}

// So khớp sản phẩm thông minh chuẩn hóa 100% (theo ID, Code hoặc Canonical Model key)
export function isSameProduct(id1?: string, id2?: string, prodList: any[] = []): boolean {
  if (!id1 || !id2) return false;
  const c1 = String(id1).trim().toUpperCase();
  const c2 = String(id2).trim().toUpperCase();
  if (c1 === c2) return true;

  const k1 = getCanonicalProductKey(id1, prodList);
  const k2 = getCanonicalProductKey(id2, prodList);
  return Boolean(k1 && k2 && k1 === k2);
}

// Tìm ProductDefinition theo ID, Code hoặc Canonical Model key
export function findProductByIdOrCode<T extends { id?: string; code?: string; name?: string }>(
  prodIdOrCode: string | undefined,
  prodList: T[] = []
): T | undefined {
  if (!prodIdOrCode || !prodList || prodList.length === 0) return undefined;
  const direct = prodList.find((p) => p.id === prodIdOrCode);
  if (direct) return direct;
  return prodList.find((p) => isSameProduct(p.id, prodIdOrCode, prodList));
}

// Lấy số lượng kế hoạch của một sản phẩm theo ngày (hỗ trợ cả khóa ID trực tiếp và khóa alias cùng model)
export function getPlanQtyForProductDay(
  monthlyPlan: Record<string, Record<string, Record<number, number>>> | undefined,
  ym: string,
  productId: string,
  dayNum: number,
  prodList: any[] = []
): number {
  const ymPlan = monthlyPlan?.[ym];
  if (!ymPlan) return 0;
  if (ymPlan[productId]?.[dayNum] !== undefined) {
    return Number(ymPlan[productId][dayNum]) || 0;
  }
  for (const [k, dayMap] of Object.entries(ymPlan)) {
    if (isSameProduct(k, productId, prodList) && dayMap?.[dayNum] !== undefined) {
      return Number(dayMap[dayNum]) || 0;
    }
  }
  return 0;
}

// Khử trùng lặp danh mục sản phẩm hoàn toàn (chỉ giữ 1 bản ghi duy nhất cho mỗi model)
export function deduplicateProductDefinitions<T extends { id?: string; name?: string; code?: string; group?: string; factor?: number; price?: number; description?: string }>(prods: T[]): T[] {
  if (!prods || prods.length === 0) return [];
  const groups = new Map<string, T[]>();

  for (const p of prods) {
    const key = getProductModelCode(p.name || "", p.code || "").toUpperCase() || cleanModelCode(p.code || "").toUpperCase() || (p.id || "");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }

  const result: T[] = [];
  for (const [, items] of groups.entries()) {
    // Ưu tiên chọn ID chuẩn tiêu chuẩn (mln-, bg-, rma-) hoặc ID ngắn gọn
    items.sort((a, b) => {
      const aStd = /^(mln|bg|rma)-/i.test(a.id || "");
      const bStd = /^(mln|bg|rma)-/i.test(b.id || "");
      if (aStd && !bStd) return -1;
      if (!aStd && bStd) return 1;
      return (a.id || "").localeCompare(b.id || "");
    });
    const canonical = items[0];
    result.push(canonical);
  }

  return result;
}

// Lấy sản lượng khung giờ chuẩn hóa (chống lệch chữ hoa/thường hoặc khoảng trắng hoặc biến thể cú pháp)
export function getModelSlotActual(hourlyActuals?: { [k: string]: number }, slotName?: string): number {
  if (!hourlyActuals || !slotName) return 0;
  if (hourlyActuals[slotName] !== undefined && hourlyActuals[slotName] !== null) {
    return Number(hourlyActuals[slotName]) || 0;
  }
  const normTarget = slotName.toLowerCase().replace(/\s+/g, '');
  const parsedTarget = parseSlotRange(slotName);
  const targetCanonical = parsedTarget ? parsedTarget.canonical : normTarget;

  for (const [k, v] of Object.entries(hourlyActuals)) {
    const normK = k.toLowerCase().replace(/\s+/g, '');
    if (normK === normTarget) {
      return Number(v) || 0;
    }
    const parsedK = parseSlotRange(k);
    if (parsedK && parsedK.canonical === targetCanonical) {
      return Number(v) || 0;
    }
  }
  return 0;
}

// Chuẩn hóa và gộp sạch các khung giờ trùng lặp (ví dụ: '7h', '7h-8h', '7h - 8h') về dạng canonical duy nhất
export function canonicalizeHourlyActuals(hourlyActuals?: { [k: string]: number } | null): { [k: string]: number } {
  if (!hourlyActuals || typeof hourlyActuals !== 'object') return {};
  const result: { [k: string]: number } = {};

  for (const [k, v] of Object.entries(hourlyActuals)) {
    if (!k) continue;
    const num = Number(v) || 0;
    if (num <= 0) continue;

    const parsed = parseSlotRange(k);
    const canonicalKey = parsed ? parsed.canonical : k.trim().toLowerCase();

    // Lấy giá trị lớn nhất (thay vì cộng dồn làm sai lệch sản lượng)
    result[canonicalKey] = Math.max(result[canonicalKey] || 0, num);
  }

  return result;
}

// Tính tổng sản lượng thực tế theo danh sách khung giờ hợp lệ không trùng lặp
export function calculateModelTotalActual(hourlyActuals?: { [k: string]: number }, activeSlots?: string[]): number {
  if (!hourlyActuals) return 0;
  if (activeSlots && activeSlots.length > 0) {
    const uniqueSlots = deduplicateAndSortSlots(activeSlots);
    return uniqueSlots.reduce((sum, slot) => sum + getModelSlotActual(hourlyActuals, slot), 0);
  }
  // Nếu không truyền activeSlots, tính tổng các khung giờ duy nhất (chống cộng lặp các biến thể)
  const canonical = canonicalizeHourlyActuals(hourlyActuals);
  return Object.values(canonical).reduce((sum, val) => sum + val, 0);
}

// Hàm đảm bảo 1 bảng nhật ký ca KHÔNG BAO GIỜ có 2 model sản xuất trùng nhau, giữ thứ tự ổn định không nhảy
export function deduplicateFormModelItems(items: FormModelItem[], prodList: any[] = []): FormModelItem[] {
  if (!items || items.length === 0) return [];
  const result: FormModelItem[] = [];
  const keyToIndex = new Map<string, number>();

  for (const item of items) {
    if (!item.productId) continue;
    const modelKey = getCanonicalProductKey(item.productId, prodList) || String(item.productId).trim().toUpperCase();
    const existingIndex = keyToIndex.get(modelKey);

    // Chuẩn hóa slot keys sạch hoàn toàn
    const cleanActuals = canonicalizeHourlyActuals(item.hourlyActuals);

    if (existingIndex === undefined) {
      const newIndex = result.length;
      keyToIndex.set(modelKey, newIndex);
      const uniqueId = item.id && !result.some(r => r.id === item.id) ? item.id : `model_item_${modelKey}_${newIndex}`;
      result.push({
        ...item,
        id: uniqueId,
        hourlyActuals: cleanActuals
      });
    } else {
      // Khi model bị trùng lặp trong mảng, gộp giá trị lớn nhất của từng khung giờ (chống cộng dồn gấp đôi số lượng)
      const existing = result[existingIndex];
      const mergedActuals: { [k: string]: number } = { ...existing.hourlyActuals };
      Object.entries(cleanActuals).forEach(([k, v]) => {
        mergedActuals[k] = Math.max(mergedActuals[k] || 0, v);
      });
      result[existingIndex] = {
        ...existing,
        dailyPlan: Math.max(existing.dailyPlan || 0, item.dailyPlan || 0),
        delayedWeeklyQty: existing.delayedWeeklyQty !== undefined ? existing.delayedWeeklyQty : item.delayedWeeklyQty,
        note: existing.note || item.note,
        hourlyActuals: canonicalizeHourlyActuals(mergedActuals),
      };
    }
  }

  return result;
}

export function resolveLogEquivalentFactor(log: { productId?: string; productName?: string; equivalentFactor?: number }, productsList?: any[]): number {
  const pName = String(log.productName || "").toUpperCase().replace(/\s+/g, "");
  const pId = String(log.productId || "").toUpperCase().replace(/\s+/g, "");

  if (
    pName.includes("SHA76656") ||
    pId.includes("SHA76656") ||
    pId.includes("RMVSHA76656") ||
    pId === "MLN-11" ||
    pId === "MLN11"
  ) {
    return 2.40;
  }

  if (productsList && productsList.length > 0) {
    const matched = productsList.find((p: any) => {
      const codeClean = String(p.code || "").toUpperCase().replace(/\s+/g, "");
      const nameClean = String(p.name || "").toUpperCase().replace(/\s+/g, "");
      const idClean = String(p.id || "").toUpperCase().replace(/\s+/g, "");
      return (
        idClean === pId ||
        (codeClean && (codeClean === pId || pName.includes(codeClean))) ||
        (nameClean && (nameClean === pName || pName.includes(nameClean) || nameClean.includes(pName)))
      );
    });
    if (matched && typeof matched.factor === "number" && matched.factor > 0) {
      if (
        matched.id === "mln-11" ||
        String(matched.code || "").includes("SHA76656") ||
        String(matched.name || "").includes("SHA76656")
      ) {
        return 2.40;
      }
      return matched.factor;
    }
  }

  return Number(log.equivalentFactor) || 1.0;
}

export function getSlotEffectiveWorkers(
  officialMap?: Record<string, number> | null,
  seasonalMap?: Record<string, number> | null,
  hourlyTotalMap?: Record<string, number> | null,
  slot?: string
): number {
  if (!slot) return 0;
  const off = Number(officialMap?.[slot]) || 0;
  const sea = Number(seasonalMap?.[slot]) || 0;
  if (off + sea > 0) return off + sea;
  return Number(hourlyTotalMap?.[slot]) || 0;
}

export function extractGroupWorkerMaps(
  allLogs: Array<{
    date: string;
    shift?: string;
    productGroup: string;
    officialWorkers?: number;
    seasonalWorkers?: number;
    workersCount?: number;
    hourlyWorkers?: Record<string, number>;
    hourlyOfficialWorkers?: Record<string, number>;
    hourlySeasonalWorkers?: Record<string, number>;
  }>,
  date: string,
  group: string,
  shift?: string
): {
  official: Record<string, number>;
  seasonal: Record<string, number>;
  total: Record<string, number>;
} {
  const dayLogsAllGroups = allLogs.filter(
    (l) => l.date === date && (!shift || l.shift === shift)
  );
  const groupLogs = dayLogsAllGroups.filter((l) => l.productGroup === group);
  if (groupLogs.length === 0) {
    return { official: {}, seasonal: {}, total: {} };
  }

  const official: Record<string, number> = {};
  const seasonal: Record<string, number> = {};
  const rawTotal: Record<string, number> = {};

  for (const l of groupLogs) {
    const cleanOff = canonicalizeHourlyActuals(l.hourlyOfficialWorkers);
    Object.entries(cleanOff).forEach(([k, v]) => {
      official[k] = Math.max(official[k] || 0, v);
    });
    const cleanSea = canonicalizeHourlyActuals(l.hourlySeasonalWorkers);
    Object.entries(cleanSea).forEach(([k, v]) => {
      seasonal[k] = Math.max(seasonal[k] || 0, v);
    });
    const cleanTot = canonicalizeHourlyActuals(l.hourlyWorkers);
    Object.entries(cleanTot).forEach(([k, v]) => {
      rawTotal[k] = Math.max(rawTotal[k] || 0, v);
    });
  }

  // Nếu khung giờ đã có chi tiết Chính thức / Thời vụ thì không ghi đè bằng tổng legacy
  const total: Record<string, number> = {};
  Object.entries(rawTotal).forEach(([k, v]) => {
    if (v > 0 && (official[k] || 0) + (seasonal[k] || 0) === 0) {
      total[k] = v;
    }
  });

  if (
    Object.keys(official).length > 0 ||
    Object.keys(seasonal).length > 0 ||
    Object.keys(total).length > 0
  ) {
    return { official, seasonal, total };
  }

  // Nếu cùng ngày có bộ phận dùng định dạng legacy `hourlyWorkers` (không tách Chính thức / Thời vụ),
  // giữ nguyên ô chi tiết trống thay vì suy diễn từ cột tổng hợp gây sai số (VD: 140.5 người).
  const dayHasLegacyHourlyOnly = dayLogsAllGroups.some(
    (l) =>
      Object.keys(canonicalizeHourlyActuals(l.hourlyWorkers)).length > 0 &&
      Object.keys(canonicalizeHourlyActuals(l.hourlyOfficialWorkers)).length === 0 &&
      Object.keys(canonicalizeHourlyActuals(l.hourlySeasonalWorkers)).length === 0
  );
  if (dayHasLegacyHourlyOnly) {
    return { official: {}, seasonal: {}, total: {} };
  }

  const offCount = groupLogs.reduce((s, l) => s + (Number(l.officialWorkers) || 0), 0);
  const seaCount = groupLogs.reduce((s, l) => s + (Number(l.seasonalWorkers) || 0), 0);
  const daytimeSlots = ["8h-9h", "9h-10h", "10h-11h", "11h-12h", "13h-14h", "14h-15h", "15h-16h", "16h-17h"];
  if (offCount > 0) {
    daytimeSlots.forEach((s) => (official[s] = offCount));
  }
  if (seaCount > 0) {
    daytimeSlots.forEach((s) => (seasonal[s] = seaCount));
  }

  return { official, seasonal, total };
}

export function computePrevDayNetBalanceFromState(
  productId: string,
  dateStr: string,
  monthlyPlan: Record<string, Record<string, Record<number, number>>> | undefined,
  productionLogs: Array<{
    date?: string;
    productId?: string;
    dailyPlan?: number;
    actualUnits?: number;
    hourlyActuals?: Record<string, number>;
  }>,
  prodList: any[] = []
): number {
  if (!dateStr) return 0;
  const parts = dateStr.split("-");
  if (parts.length < 3) return 0;
  const ym = `${parts[0]}-${parts[1]}`;
  const curDay = parseInt(parts[2], 10);
  if (isNaN(curDay) || curDay <= 1) return 0;

  let cumPlan = 0;
  for (let d = 1; d < curDay; d++) {
    cumPlan += getPlanQtyForProductDay(monthlyPlan, ym, productId, d, prodList);
  }

  let cumActual = 0;
  (productionLogs || []).forEach((l) => {
    if (!l.date || !l.date.startsWith(ym)) return;
    const logDay = parseInt(l.date.split("-")[2], 10);
    if (isNaN(logDay) || logDay >= curDay) return;
    if (isSameProduct(l.productId, productId, prodList)) {
      cumActual += calculateModelTotalActual(l.hourlyActuals) || Number(l.actualUnits) || 0;
    }
  });

  // Dương (+) = Trễ/nợ KH từ các ngày trước trong tháng; Âm (-) = Đã chạy trước KH trong tháng
  return cumPlan - cumActual;
}

export function computePrevDayLeftoverFromState(
  productId: string,
  dateStr: string,
  monthlyPlan: Record<string, Record<string, Record<number, number>>> | undefined,
  productionLogs: Array<{
    date?: string;
    productId?: string;
    actualUnits?: number;
    hourlyActuals?: Record<string, number>;
  }>,
  prodList: any[] = []
): number {
  return Math.max(
    0,
    computePrevDayNetBalanceFromState(productId, dateStr, monthlyPlan, productionLogs, prodList)
  );
}

export function findMonthlyPlanEntryKey(
  ymPlan: Record<string, Record<number, number>> | undefined,
  productId: string,
  prodList: any[] = []
): string | undefined {
  if (!ymPlan) return undefined;
  if (ymPlan[productId] !== undefined) return productId;
  return Object.keys(ymPlan).find((k) => isSameProduct(k, productId, prodList));
}

export function buildFormItemsFromLogsAndPlan(params: {
  dateStr: string;
  shift?: string;
  productionLogs: Array<{
    id?: string;
    date: string;
    shift?: string;
    productId: string;
    dailyPlan?: number;
    delayedWeeklyQty?: number;
    actualUnits?: number;
    hourlyActuals?: Record<string, number>;
  }>;
  monthlyPlan: Record<string, Record<string, Record<number, number>>> | undefined;
  products: any[];
}): FormModelItem[] {
  const { dateStr, shift, productionLogs, monthlyPlan, products } = params;
  const parts = (dateStr || "").split("-");
  const ym = parts.length >= 2 ? `${parts[0]}-${parts[1]}` : "";
  const dayNum = parts.length >= 3 ? parseInt(parts[2], 10) : NaN;
  const uniqueProds = deduplicateProductDefinitions(products || []);

  const dayLogs = (productionLogs || []).filter(
    (l) => l.date === dateStr && (!shift || l.shift === shift)
  );

  const items: FormModelItem[] = [];
  const presentKeys = new Set<string>();

  dayLogs.forEach((l, idx) => {
    const resolved = findProductByIdOrCode(l.productId, uniqueProds) || findProductByIdOrCode(l.productId, products);
    const pid = resolved?.id || l.productId;
    const planQty =
      ym && !isNaN(dayNum) ? getPlanQtyForProductDay(monthlyPlan, ym, pid, dayNum, products) : 0;
    const logPlan =
      l.dailyPlan !== undefined && l.dailyPlan !== null ? Number(l.dailyPlan) || 0 : 0;
    const effectiveDailyPlan = logPlan > 0 ? logPlan : planQty;
    const cKey = getCanonicalProductKey(pid, products);
    if (cKey) presentKeys.add(cKey);
    items.push({
      id: l.id || `item-${dateStr}-${idx}-${pid}`,
      productId: pid,
      dailyPlan: effectiveDailyPlan,
      delayedWeeklyQty: l.delayedWeeklyQty,
      hourlyActuals: canonicalizeHourlyActuals(l.hourlyActuals),
    });
  });

  if (ym && !isNaN(dayNum)) {
    uniqueProds.forEach((p) => {
      if (!p?.id) return;
      const planVal = getPlanQtyForProductDay(monthlyPlan, ym, p.id, dayNum, products);
      const leftover = computePrevDayLeftoverFromState(
        p.id,
        dateStr,
        monthlyPlan,
        productionLogs,
        products
      );
      if (planVal <= 0 && leftover <= 0) return;
      const cKey = getCanonicalProductKey(p.id, products);
      if (cKey && presentKeys.has(cKey)) return;
      if (cKey) presentKeys.add(cKey);
      items.push({
        id: `plan-${dateStr}-${p.id}`,
        productId: p.id,
        dailyPlan: planVal,
        hourlyActuals: {},
      });
    });

    // Dự phòng nếu KHSX tháng có mã chưa nằm trong uniqueProds nhưng khớp theo key
    const ymPlan = monthlyPlan?.[ym] || {};
    Object.entries(ymPlan).forEach(([rawKey, dayMap]) => {
      const planVal = Number(dayMap?.[dayNum]) || 0;
      if (planVal <= 0) return;
      const resolved = findProductByIdOrCode(rawKey, uniqueProds) || findProductByIdOrCode(rawKey, products);
      const pid = resolved?.id || rawKey;
      const cKey = getCanonicalProductKey(pid, products);
      if (cKey && presentKeys.has(cKey)) return;
      if (cKey) presentKeys.add(cKey);
      items.push({
        id: `plan-${dateStr}-${pid}`,
        productId: pid,
        dailyPlan: planVal,
        hourlyActuals: {},
      });
    });
  }

  if (items.length === 0) {
    const fallbackProd = uniqueProds[0] || products[0];
    return [
      {
        id: `empty-${dateStr}-1`,
        productId: fallbackProd?.id || "mln-01",
        dailyPlan: 0,
        hourlyActuals: {},
      },
    ];
  }

  return deduplicateFormModelItems(items, products);
}

function areFormModelItemsEquivalent(a: FormModelItem[], b: FormModelItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.productId !== y.productId ||
      (Number(x.dailyPlan) || 0) !== (Number(y.dailyPlan) || 0) ||
      (x.delayedWeeklyQty ?? null) !== (y.delayedWeeklyQty ?? null)
    ) {
      return false;
    }
    const xKeys = Object.keys(x.hourlyActuals || {}).filter((k) => (x.hourlyActuals[k] || 0) > 0);
    const yKeys = Object.keys(y.hourlyActuals || {}).filter((k) => (y.hourlyActuals[k] || 0) > 0);
    if (xKeys.length !== yKeys.length) return false;
    for (const k of xKeys) {
      if ((x.hourlyActuals[k] || 0) !== (y.hourlyActuals[k] || 0)) return false;
    }
  }
  return true;
}

export function mergePlanIntoFormItems(params: {
  prevItems: FormModelItem[];
  dateStr: string;
  monthlyPlan: Record<string, Record<string, Record<number, number>>> | undefined;
  productionLogs: Array<{
    date?: string;
    productId?: string;
    actualUnits?: number;
    hourlyActuals?: Record<string, number>;
  }>;
  products: any[];
  removedProductIds?: Set<string>;
}): FormModelItem[] {
  const { prevItems, dateStr, monthlyPlan, productionLogs, products, removedProductIds } = params;
  const parts = (dateStr || "").split("-");
  if (parts.length < 3) return prevItems;
  const ym = `${parts[0]}-${parts[1]}`;
  const dayNum = parseInt(parts[2], 10);
  if (isNaN(dayNum)) return prevItems;

  const uniqueProds = deduplicateProductDefinitions(products || []);
  const removedKeys = new Set<string>();
  if (removedProductIds && removedProductIds.size > 0) {
    removedProductIds.forEach((rid) => {
      const k = getCanonicalProductKey(rid, products);
      if (k) removedKeys.add(k);
    });
  }

  const nextItems: FormModelItem[] = [];
  const presentKeys = new Set<string>();

  for (const it of prevItems) {
    const resolved = findProductByIdOrCode(it.productId, uniqueProds) || findProductByIdOrCode(it.productId, products);
    const pid = resolved?.id || it.productId;
    const cKey = getCanonicalProductKey(pid, products);
    const planVal = getPlanQtyForProductDay(monthlyPlan, ym, pid, dayNum, products);
    const leftover = computePrevDayLeftoverFromState(
      pid,
      dateStr,
      monthlyPlan,
      productionLogs,
      products
    );
    const actualSum = calculateModelTotalActual(it.hourlyActuals);
    const isPlaceholderRow =
      it.id.startsWith("init-") ||
      it.id.startsWith("empty-") ||
      it.id.startsWith("plan-") ||
      it.id.startsWith("sync-");

    // Bỏ qua dòng placeholder rỗng nếu model không còn kế hoạch/trễ KH/thực tế
    if (isPlaceholderRow && actualSum === 0 && planVal <= 0 && leftover <= 0) {
      continue;
    }

    // Nếu KHSX Tháng có giá trị > 0 hoặc đây là dòng tự đồng bộ từ KHSX -> cập nhật KHSX Ngày theo KHSX Tháng
    const updatedDailyPlan =
      planVal > 0 || isPlaceholderRow ? planVal : Number(it.dailyPlan) || 0;

    if (cKey) presentKeys.add(cKey);
    nextItems.push({
      ...it,
      productId: pid,
      dailyPlan: updatedDailyPlan,
    });
  }

  // Tự động nạp thêm tất cả các model có KHSX hoặc tồn đọng từ đầu tháng cho ngày này
  uniqueProds.forEach((p) => {
    if (!p?.id) return;
    const cKey = getCanonicalProductKey(p.id, products);
    if (cKey && (presentKeys.has(cKey) || removedKeys.has(cKey))) return;
    const planVal = getPlanQtyForProductDay(monthlyPlan, ym, p.id, dayNum, products);
    const leftover = computePrevDayLeftoverFromState(
      p.id,
      dateStr,
      monthlyPlan,
      productionLogs,
      products
    );
    if (planVal <= 0 && leftover <= 0) return;
    if (cKey) presentKeys.add(cKey);
    nextItems.push({
      id: `plan-${dateStr}-${p.id}`,
      productId: p.id,
      dailyPlan: planVal,
      hourlyActuals: {},
    });
  });

  if (nextItems.length === 0) {
    const fallbackProd = uniqueProds[0] || products[0];
    const fallbackArr: FormModelItem[] = [
      {
        id: `empty-${dateStr}-1`,
        productId: fallbackProd?.id || "mln-01",
        dailyPlan: 0,
        hourlyActuals: {},
      },
    ];
    return areFormModelItemsEquivalent(prevItems, fallbackArr) ? prevItems : fallbackArr;
  }

  const deduped = deduplicateFormModelItems(nextItems, products);
  return areFormModelItemsEquivalent(prevItems, deduped) ? prevItems : deduped;
}

export interface MakeupDayDetail {
  dateStr: string;
  dateLabel: string;
  qty: number;
}

function traceDebtMakeupDates(params: {
  initialDebtDiff: number; // < 0 (VD: -100)
  daysToScan: { dateStr: string; dayNum: number; monthNum: number }[];
  getPlan: (dateStr: string, dayNum: number) => number;
  getActual: (dateStr: string) => number;
}): {
  details: MakeupDayDetail[];
  totalMadeUp: number;
  isFullyMadeUp: boolean;
  remainingDebt: number;
  summaryText: string;
} {
  const { initialDebtDiff, daysToScan, getPlan, getActual } = params;
  if (initialDebtDiff >= 0 || !daysToScan || daysToScan.length === 0) {
    return {
      details: [],
      totalMadeUp: 0,
      isFullyMadeUp: false,
      remainingDebt: Math.max(0, -initialDebtDiff),
      summaryText: "",
    };
  }

  let runningBal = initialDebtDiff; // Âm (-) = đang nợ
  const details: MakeupDayDetail[] = [];

  for (const d of daysToScan) {
    if (runningBal >= 0) break;
    const plan = getPlan(d.dateStr, d.dayNum);
    const actual = getActual(d.dateStr);
    const delta = actual - plan;
    if (delta > 0) {
      const applied = Math.min(Math.abs(runningBal), delta);
      if (applied > 0) {
        details.push({
          dateStr: d.dateStr,
          dateLabel: `${String(d.dayNum).padStart(2, "0")}/${String(d.monthNum).padStart(2, "0")}`,
          qty: applied,
        });
      }
    }
    runningBal += delta;
  }

  const totalMadeUp = details.reduce((s, item) => s + item.qty, 0);
  const isFullyMadeUp = runningBal >= 0 && totalMadeUp > 0;
  const remainingDebt = runningBal < 0 ? Math.abs(runningBal) : 0;

  let summaryText = "";
  if (details.length === 1 && isFullyMadeUp) {
    summaryText = `Bù đủ ngày ${details[0].dateLabel}`;
  } else if (details.length > 0) {
    const parts = details.map((x) => `${x.dateLabel} (+${x.qty.toLocaleString()})`).join(", ");
    summaryText = isFullyMadeUp
      ? `Bù đủ: ${parts}`
      : `Đã bù ${parts} (còn nợ ${remainingDebt.toLocaleString()})`;
  }

  return { details, totalMadeUp, isFullyMadeUp, remainingDebt, summaryText };
}

export function computeWeeklyReportData(params: {
  selectedYear: number;
  selectedReportWeek: number;
  products: any[];
  filterDivision: string;
  monthlyPlan: Record<string, Record<string, Record<number, number>>> | undefined;
  productionLogs: Array<{
    date?: string;
    productId?: string;
    productGroup?: string;
    dailyPlan?: number;
    actualUnits?: number;
    workersCount?: number;
    hourlyActuals?: Record<string, number>;
  }>;
}) {
  const { selectedYear, selectedReportWeek, products, filterDivision, monthlyPlan, productionLogs } = params;
  const weeks = getStandardYearWeeks(selectedYear);
  const weekObj = weeks.find((w) => w.id === selectedReportWeek) || weeks[0];
  const days = weekObj?.days || [];

  // Xác định tháng chính của tuần được chọn (tháng chiếm đa số ngày trong tuần, VD W49: 30/11-06/12 -> 2026-12)
  const monthCounts = new Map<string, number>();
  days.forEach((d) => {
    const ym = d.dateStr.slice(0, 7);
    monthCounts.set(ym, (monthCounts.get(ym) || 0) + 1);
  });
  let reportYm = `${selectedYear}-01`;
  let maxCount = -1;
  monthCounts.forEach((cnt, ym) => {
    if (cnt > maxCount) {
      maxCount = cnt;
      reportYm = ym;
    }
  });

  // Tháng nào tháng đấy: chỉ lấy các ngày trước tuần đang xem TRONG CÙNG THÁNG reportYm
  const firstDayDateStr = days[0]?.dateStr || "";
  const priorDays = weeks
    .flatMap((w) => w.days)
    .filter((d) => d.dateStr.startsWith(reportYm) && d.dateStr < firstDayDateStr);

  // Các ngày tuần kế tiếp trong cùng tháng (để kiểm tra xem nợ tuần này có được bù ở tuần sau không & ghi rõ ngày nào bù)
  const nextWeekObj = weeks.find((w) => w.id === (weekObj?.id || 0) + 1);
  const nextWeekDays = (nextWeekObj?.days || []).filter((d) => d.dateStr.startsWith(reportYm));

  const filteredProds = deduplicateProductDefinitions(products || []).filter(
    (p: any) => filterDivision === "ALL" || p.group === filterDivision
  );

  // Lập chỉ mục nhật ký theo ngày O(N) để tránh lặp lồng nhau
  const logsByDate = new Map<string, typeof productionLogs>();
  (productionLogs || []).forEach((l) => {
    if (!l?.date) return;
    let arr = logsByDate.get(l.date);
    if (!arr) {
      arr = [];
      logsByDate.set(l.date, arr);
    }
    arr.push(l);
  });

  const getProductActualOnDate = (dateStr: string, productId: string): number => {
    const dayLogs = logsByDate.get(dateStr);
    if (!dayLogs || dayLogs.length === 0) return 0;
    let sum = 0;
    for (const l of dayLogs) {
      if (isSameProduct(l.productId, productId, products)) {
        sum += calculateModelTotalActual(l.hourlyActuals) || Number(l.actualUnits) || 0;
      }
    }
    return sum;
  };

  // Lấy kế hoạch chuẩn theo tab KHSX Tháng
  const getProductPlanOnDate = (dateStr: string, dayNum: number, productId: string): number => {
    const ym = dateStr.slice(0, 7);
    return getPlanQtyForProductDay(monthlyPlan, ym, productId, dayNum, products);
  };

  const rows = filteredProds
    .map((product: any) => {
      let priorPlan = 0;
      let priorActual = 0;
      for (const pDay of priorDays) {
        priorPlan += getProductPlanOnDate(pDay.dateStr, pDay.dayNum, product.id);
        priorActual += getProductActualOnDate(pDay.dateStr, product.id);
      }
      // Tháng nào tháng đấy: Âm (-) = các tuần trước trong tháng đang nợ; Dương (+) = chạy vượt trong tháng
      const priorDiff = priorActual - priorPlan;

      let totalPlan = 0;
      let totalActual = 0;
      const dayData = days.map((day) => {
        const plan = getProductPlanOnDate(day.dateStr, day.dayNum, product.id);
        const actual = getProductActualOnDate(day.dateStr, product.id);
        totalPlan += plan;
        totalActual += actual;
        return { plan, actual };
      });

      const weeklyDiff = totalActual - totalPlan;
      const diff = priorDiff + weeklyDiff;

      // Nếu cuối tuần này vẫn còn nợ (diff < 0), kiểm tra tuần kế tiếp có ngày nào bù không
      const nextWeekMakeup = traceDebtMakeupDates({
        initialDebtDiff: diff,
        daysToScan: nextWeekDays,
        getPlan: (ds, dn) => getProductPlanOnDate(ds, dn, product.id),
        getActual: (ds) => getProductActualOnDate(ds, product.id),
      });

      // Nếu đầu tuần này nhận nợ từ tuần trước (priorDiff < 0), ghi lại ngày trong tuần này đã bù nợ
      const currentWeekMakeup = traceDebtMakeupDates({
        initialDebtDiff: priorDiff,
        daysToScan: days.filter((d) => d.dateStr.startsWith(reportYm)),
        getPlan: (ds, dn) => getProductPlanOnDate(ds, dn, product.id),
        getActual: (ds) => getProductActualOnDate(ds, product.id),
      });

      return {
        product,
        dayData,
        priorPlan,
        priorActual,
        priorDiff,
        totalPlan,
        totalActual,
        weeklyDiff,
        diff,
        nextWeekMakeup,
        currentWeekMakeup,
      };
    })
    .filter((r) => r.totalPlan > 0 || r.totalActual > 0 || r.priorDiff !== 0);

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
    const dayLogs = (logsByDate.get(day.dateStr) || []).filter(
      (l) => filterDivision === "ALL" || l.productGroup === filterDivision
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

  let priorPlan = 0;
  let priorActual = 0;
  let priorPlanEq = 0;
  let priorActualEq = 0;
  rows.forEach((r) => {
    const factor = resolveLogEquivalentFactor(
      { productId: r.product.id, productName: r.product.name, equivalentFactor: r.product.factor },
      products
    );
    priorPlan += r.priorPlan;
    priorActual += r.priorActual;
    priorPlanEq += r.priorPlan * factor;
    priorActualEq += r.priorActual * factor;
  });

  const weekTotals = dayTotals.reduce(
    (acc, d) => ({
      plan: acc.plan + d.plan,
      actual: acc.actual + d.actual,
      planEq: acc.planEq + d.planEq,
      actualEq: acc.actualEq + d.actualEq,
      workers: Number((acc.workers + d.workers).toFixed(2)),
    }),
    { plan: 0, actual: 0, planEq: 0, actualEq: 0, workers: 0 }
  );

  const priorDiff = priorActual - priorPlan;
  const priorDiffEq = Number((priorActualEq - priorPlanEq).toFixed(2));
  const cumulativePlanEq = Number((priorPlanEq + weekTotals.planEq).toFixed(2));
  const cumulativeActualEq = Number((priorActualEq + weekTotals.actualEq).toFixed(2));

  const grandTotal = {
    ...weekTotals,
    priorPlan,
    priorActual,
    priorDiff,
    priorPlanEq: Number(priorPlanEq.toFixed(2)),
    priorActualEq: Number(priorActualEq.toFixed(2)),
    priorDiffEq,
    weeklyDiff: weekTotals.actual - weekTotals.plan,
    weeklyDiffEq: Number((weekTotals.actualEq - weekTotals.planEq).toFixed(2)),
    cumulativeDiff: priorDiff + (weekTotals.actual - weekTotals.plan),
    cumulativeDiffEq: Number((cumulativeActualEq - cumulativePlanEq).toFixed(2)),
  };

  return {
    reportYm,
    weekObj,
    nextWeekObj,
    rows,
    dayTotals,
    grandTotal,
    cumulativePlanEq,
    cumulativeActualEq,
  };
}

export const DigitalClock = () => {
  const [time, setTime] = useState(new Date().toLocaleTimeString("vi-VN", { hour12: false }));
  useEffect(() => {
    const timer = setInterval(() => {
      setTime(new Date().toLocaleTimeString("vi-VN", { hour12: false }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="text-rose-500 font-bold ml-1">{time}</span>;
};


