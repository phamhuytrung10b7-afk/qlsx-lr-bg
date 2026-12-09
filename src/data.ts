import {
  ProductDefinition,
  ProductionLine,
  ProductionLog,
  MonthlyMetric,
  WeeklyAttendance,
  MonthlyScrapReport,
  WeeklyScrapReport,
  WeeklyDclreErrorRate,
  MonthlyDclreErrorRate,
  DailyReportRowGas,
  DailyReportRowAssembly,
  Worker,
} from "./types";

export const INDUSTRIAL_STANDARDS = {
  standardQtyPerManday: 9.03,
  targetYearProductivity: 110,
  targetSecondHalfRO: 125,
  targetSecondHalfBG: 100,
  targetSecondHalfCombined: 121,
  hoursPerManday: 8,
};

export const SUNHOUSE_LINES: ProductionLine[] = [
  { id: "dcro", name: "Dây chuyền Lắp Ráp RO (DCRO)", division: "MLN" },
  { id: "dcbg", name: "Dây chuyền Bếp Gas (DCBG)", division: "BG" },
  { id: "dcrma", name: "Dây chuyền Bảo hành RMA (DCRMA)", division: "RMA" },
];

export const SUNHOUSE_PRODUCTS: ProductDefinition[] = [
  {
    id: "mln-01",
    code: "SHA8896L",
    name: "Máy lọc nước RO Sunhouse 10 lõi SHA8896L",
    group: "MLN",
    factor: 1.0,
    price: 4590000,
    unit: "Cái",
    description: "Dòng máy lọc nước RO tủ đứng tiêu chuẩn 10 lõi",
  },
  {
    id: "mln-02",
    code: "SHA76213CK",
    name: "Máy lọc nước RO UltraPURE Sunhouse 10 lõi SHA76213CK",
    group: "MLN",
    factor: 1.05,
    price: 4990000,
    unit: "Cái",
    description: "Dòng tủ kính cường lực UltraPURE",
  },
  {
    id: "mln-03",
    code: "SHA76222KL",
    name: "Máy lọc nước RO UltraPURE Sunhouse 11 lõi SHA76222KL",
    group: "MLN",
    factor: 1.15,
    price: 5490000,
    unit: "Cái",
    description: "Dòng lọc nước 11 lõi Hydrogen Alkaline",
  },
  {
    id: "mln-04",
    code: "SHA88510K",
    name: "Máy lọc nước RO Nóng Lạnh Sunhouse SHA88510K",
    group: "MLN",
    factor: 1.35,
    price: 6890000,
    unit: "Cái",
    description: "Máy lọc nước 2 vòi 3 chế độ Nóng - Lạnh - RO",
  },
  {
    id: "mln-05",
    code: "SHA76622KL",
    name: "Máy lọc nước RO Nóng Lạnh Sunhouse SHA76622KL",
    group: "MLN",
    factor: 1.45,
    price: 7290000,
    unit: "Cái",
    description: "Dòng RO Nóng lạnh Block cao cấp",
  },
  {
    id: "mln-06",
    code: "SHA8889K",
    name: "Máy lọc nước RO Slim Sunhouse SHA8889K",
    group: "MLN",
    factor: 1.1,
    price: 5190000,
    unit: "Cái",
    description: "Thiết kế tủ kính Slim nhỏ gọn",
  },
  {
    id: "mln-11",
    code: "SHA76656",
    name: "Máy lọc nước RO Nóng Lạnh Cao Cấp Sunhouse SHA76656",
    group: "MLN",
    factor: 2.4,
    price: 9490000,
    unit: "Cái",
    description: "Model cao cấp công suất lớn, hệ số quy đổi IE 2.40",
  },
  {
    id: "bg-01",
    code: "SHB5546",
    name: "Bếp gas dương kính cường lực Sunhouse SHB5546",
    group: "BG",
    factor: 0.65,
    price: 1290000,
    unit: "Cái",
    description: "Bếp gas đôi mặt kính chịu lực",
  },
  {
    id: "bg-02",
    code: "SHB3365",
    name: "Bếp gas dương kính Sunhouse SHB3365",
    group: "BG",
    factor: 0.6,
    price: 1150000,
    unit: "Cái",
    description: "Bếp gas đôi đầu đốt đồng thau",
  },
  {
    id: "bg-03",
    code: "MMB3569MT",
    name: "Bếp gas âm kính Sunhouse Mama MMB3569MT",
    group: "BG",
    factor: 0.95,
    price: 3290000,
    unit: "Cái",
    description: "Bếp gas âm cao cấp Sunhouse Mama",
  },
  {
    id: "bg-04",
    code: "MMB9208MT",
    name: "Bếp gas âm cao cấp Sunhouse Mama MMB9208MT",
    group: "BG",
    factor: 1.0,
    price: 3690000,
    unit: "Cái",
    description: "Bếp gas âm 2 lò cảm ứng ngắt gas tự động",
  },
  {
    id: "bg-05",
    code: "SHB201MT",
    name: "Bếp gas dương inox Sunhouse SHB201MT",
    group: "BG",
    factor: 0.5,
    price: 850000,
    unit: "Cái",
    description: "Bếp gas inox chống gỉ tiết kiệm gas",
  },
  {
    id: "rma-01",
    code: "RMASHA8896",
    name: "Máy lọc nước RO tái chế/bảo hành RMASHA8896",
    group: "RMA",
    factor: 1.0,
    price: 3500000,
    unit: "Cái",
    description: "Hàng bảo hành & xử lý kỹ thuật RMA RO",
  },
  {
    id: "rma-02",
    code: "RMASHB5546",
    name: "Bếp gas bảo hành & tân trang RMASHB5546",
    group: "RMA",
    factor: 0.7,
    price: 950000,
    unit: "Cái",
    description: "Hàng bảo hành & xử lý kỹ thuật RMA Bếp Gas",
  },
];

export const HISTORICAL_2025: MonthlyMetric[] = [
  { month: 1, laborProductivityPercent: 98.4, actualProducts: 12450, equivalentProducts: 13820, productionMandays: 1555 },
  { month: 2, laborProductivityPercent: 101.2, actualProducts: 11200, equivalentProducts: 12650, productionMandays: 1384 },
  { month: 3, laborProductivityPercent: 103.5, actualProducts: 14100, equivalentProducts: 15980, productionMandays: 1710 },
  { month: 4, laborProductivityPercent: 104.8, actualProducts: 14650, equivalentProducts: 16420, productionMandays: 1735 },
  { month: 5, laborProductivityPercent: 106.1, actualProducts: 15200, equivalentProducts: 17100, productionMandays: 1785 },
  { month: 6, laborProductivityPercent: 108.4, actualProducts: 15900, equivalentProducts: 17940, productionMandays: 1833 },
  { month: 7, laborProductivityPercent: 107.2, actualProducts: 15400, equivalentProducts: 17350, productionMandays: 1792 },
  { month: 8, laborProductivityPercent: 109.5, actualProducts: 16150, equivalentProducts: 18240, productionMandays: 1844 },
  { month: 9, laborProductivityPercent: 111.0, actualProducts: 16800, equivalentProducts: 19050, productionMandays: 1901 },
  { month: 10, laborProductivityPercent: 112.4, actualProducts: 17200, equivalentProducts: 19480, productionMandays: 1919 },
  { month: 11, laborProductivityPercent: 113.8, actualProducts: 17900, equivalentProducts: 20150, productionMandays: 1961 },
  { month: 12, laborProductivityPercent: 115.2, actualProducts: 18500, equivalentProducts: 20920, productionMandays: 2011 },
];

export const HISTORICAL_2026: MonthlyMetric[] = [
  { month: 1, laborProductivityPercent: 108.5, actualProducts: 14200, equivalentProducts: 16210, productionMandays: 1655, manualOverride: true },
  { month: 2, laborProductivityPercent: 110.2, actualProducts: 13100, equivalentProducts: 14950, productionMandays: 1502, manualOverride: true },
  { month: 3, laborProductivityPercent: 112.4, actualProducts: 15600, equivalentProducts: 17880, productionMandays: 1762, manualOverride: true },
  { month: 4, laborProductivityPercent: 114.0, actualProducts: 16120, equivalentProducts: 18450, productionMandays: 1792, manualOverride: true },
  { month: 5, laborProductivityPercent: 115.6, actualProducts: 16800, equivalentProducts: 19320, productionMandays: 1851, manualOverride: true },
  { month: 6, laborProductivityPercent: 118.2, actualProducts: 17450, equivalentProducts: 20180, productionMandays: 1891, manualOverride: true },
  { month: 7, laborProductivityPercent: 119.5, actualProducts: 17900, equivalentProducts: 20750, productionMandays: 1923, manualOverride: true },
  { month: 8, laborProductivityPercent: 121.0, actualProducts: 18300, equivalentProducts: 21240, productionMandays: 1944, manualOverride: true },
  { month: 9, laborProductivityPercent: 122.4, actualProducts: 18850, equivalentProducts: 21950, productionMandays: 1986, manualOverride: true },
  { month: 10, laborProductivityPercent: null, actualProducts: null, equivalentProducts: null, productionMandays: null },
  { month: 11, laborProductivityPercent: null, actualProducts: null, equivalentProducts: null, productionMandays: null },
  { month: 12, laborProductivityPercent: null, actualProducts: null, equivalentProducts: null, productionMandays: null },
];

export const CURRENT_STATE_SUMMARY = {
  year: 2026,
  cumulativeAvgProductivity: 115.8,
  targetYearProductivity: 110,
  totalOfficialWorkers: 42,
  totalSeasonalWorkers: 18,
};

const todayDateStr = (() => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
})();

export const INITIAL_PRODUCTION_LOGS: ProductionLog[] = [
  {
    id: "seed-log-1",
    date: todayDateStr,
    shift: "Ca HC (08:00 - 17:00)",
    lineId: "dcro",
    lineName: "Dây chuyền Lắp Ráp RO (DCRO)",
    productId: "mln-01",
    productName: "Máy lọc nước RO Sunhouse 10 lõi SHA8896L",
    productGroup: "MLN",
    actualUnits: 320,
    workersCount: 30,
    officialWorkers: 22,
    seasonalWorkers: 8,
    equivalentFactor: 1.0,
    equivalentProducts: 320,
    laborProductivityPercent: 118.1,
    technicianName: "Nguyễn Minh Hoàng Khiêm ( DCLR )",
    dailyPlan: 340,
    hourlyActuals: {
      "8h-9h": 42,
      "9h-10h": 45,
      "10h-11h": 48,
      "11h-12h": 40,
      "13h-14h": 44,
      "14h-15h": 46,
      "15h-16h": 45,
      "16h-17h": 10,
    },
  },
  {
    id: "seed-log-2",
    date: todayDateStr,
    shift: "Ca HC (08:00 - 17:00)",
    lineId: "dcro",
    lineName: "Dây chuyền Lắp Ráp RO (DCRO)",
    productId: "mln-11",
    productName: "Máy lọc nước RO Nóng Lạnh Cao Cấp Sunhouse SHA76656",
    productGroup: "MLN",
    actualUnits: 95,
    workersCount: 18,
    officialWorkers: 14,
    seasonalWorkers: 4,
    equivalentFactor: 2.4,
    equivalentProducts: 228,
    laborProductivityPercent: 140.3,
    technicianName: "Nguyễn Minh Hoàng Khiêm ( DCLR )",
    dailyPlan: 90,
    hourlyActuals: {
      "8h-9h": 12,
      "9h-10h": 14,
      "10h-11h": 15,
      "11h-12h": 12,
      "13h-14h": 14,
      "14h-15h": 14,
      "15h-16h": 14,
    },
  },
  {
    id: "seed-log-3",
    date: todayDateStr,
    shift: "Ca HC (08:00 - 17:00)",
    lineId: "dcbg",
    lineName: "Dây chuyền Bếp Gas (DCBG)",
    productId: "bg-01",
    productName: "Bếp gas dương kính cường lực Sunhouse SHB5546",
    productGroup: "BG",
    actualUnits: 380,
    workersCount: 24,
    officialWorkers: 16,
    seasonalWorkers: 8,
    equivalentFactor: 0.65,
    equivalentProducts: 247,
    laborProductivityPercent: 114.0,
    technicianName: "Nguyễn Quốc Thịnh ( DCBG )",
    dailyPlan: 400,
    hourlyActuals: {
      "8h-9h": 50,
      "9h-10h": 52,
      "10h-11h": 55,
      "11h-12h": 48,
      "13h-14h": 54,
      "14h-15h": 56,
      "15h-16h": 55,
      "16h-17h": 10,
    },
  },
  {
    id: "seed-log-4",
    date: todayDateStr,
    shift: "Ca HC (08:00 - 17:00)",
    lineId: "dcrma",
    lineName: "Dây chuyền Bảo hành RMA (DCRMA)",
    productId: "rma-01",
    productName: "Máy lọc nước RO tái chế/bảo hành RMASHA8896",
    productGroup: "RMA",
    actualUnits: 64,
    workersCount: 6,
    officialWorkers: 6,
    seasonalWorkers: 0,
    equivalentFactor: 1.0,
    equivalentProducts: 64,
    laborProductivityPercent: 118.1,
    technicianName: "Nguyễn Minh Hoàng Khiêm ( DCLR )",
    dailyPlan: 60,
    hourlyActuals: {
      "8h-9h": 8,
      "9h-10h": 10,
      "10h-11h": 10,
      "11h-12h": 8,
      "13h-14h": 9,
      "14h-15h": 10,
      "15h-16h": 9,
    },
  },
];

export const WEEKLY_ATTENDANCE: WeeklyAttendance[] = [
  { week: "W1", officialWorkers: 42, seasonalWorkers: 16, totalWorkers: 58, attendanceRate: 96.5 },
  { week: "W2", officialWorkers: 42, seasonalWorkers: 18, totalWorkers: 60, attendanceRate: 97.2 },
  { week: "W3", officialWorkers: 41, seasonalWorkers: 17, totalWorkers: 58, attendanceRate: 95.8 },
  { week: "W4", officialWorkers: 42, seasonalWorkers: 18, totalWorkers: 60, attendanceRate: 98.1 },
];

export const MONTHLY_SCRAP_REPORT: MonthlyScrapReport[] = [
  { month: 1, scrapCost: 14250000 },
  { month: 2, scrapCost: 12800000 },
  { month: 3, scrapCost: 28390000 },
  { month: 4, scrapCost: 18600000 },
  { month: 5, scrapCost: 15400000 },
  { month: 6, scrapCost: 11900000 },
  { month: 7, scrapCost: 13200000 },
  { month: 8, scrapCost: 10850000 },
  { month: 9, scrapCost: 9750000 },
  { month: 10, scrapCost: null },
  { month: 11, scrapCost: null },
  { month: 12, scrapCost: null },
];

export const WEEKLY_SCRAP_REPORT: WeeklyScrapReport[] = Array.from({ length: 52 }, (_, i) => {
  const weekNum = i + 1;
  const month = Math.min(12, Math.floor(i / 4.33) + 1);
  const sampleCosts: Record<number, number> = {
    1: 3400000,
    2: 3650000,
    3: 3200000,
    4: 4000000,
    9: 7200000,
    10: 7800000,
    11: 6950000,
    12: 6440000,
    22: 2900000,
    23: 3100000,
    24: 2850000,
    25: 3050000,
  };
  return {
    week: `W${weekNum}`,
    month,
    scrapCost: sampleCosts[weekNum] ?? (month <= 9 ? 3200000 : null),
  };
});

export const WEEKLY_DCLR_ERROR_RATE: WeeklyDclreErrorRate[] = Array.from({ length: 52 }, (_, i) => {
  const weekNum = i + 1;
  const month = Math.min(12, Math.floor(i / 4.33) + 1);
  const baseRate = month === 6 ? 2.3 : month === 3 ? 3.8 : month <= 9 ? 2.7 : null;
  return {
    week: `W${weekNum}`,
    month,
    errorRate: baseRate,
  };
});

export const MONTHLY_DCLR_ERROR_RATE: MonthlyDclreErrorRate[] = [
  { month: 1, errorRate: 3.1 },
  { month: 2, errorRate: 2.9 },
  { month: 3, errorRate: 3.8 },
  { month: 4, errorRate: 2.8 },
  { month: 5, errorRate: 2.6 },
  { month: 6, errorRate: 2.3 },
  { month: 7, errorRate: 2.4 },
  { month: 8, errorRate: 2.2 },
  { month: 9, errorRate: 2.1 },
  { month: 10, errorRate: null },
  { month: 11, errorRate: null },
  { month: 12, errorRate: null },
];

export const INITIAL_GAS_DAILY_REPORTS: DailyReportRowGas[] = [
  { date: todayDateStr, model: "SHB5546", planQty: 400, actualQty: 380, workers: 24 },
];

export const INITIAL_ASSEMBLY_DAILY_REPORTS: DailyReportRowAssembly[] = [
  { date: todayDateStr, model: "SHA8896L", planQty: 340, actualQty: 320, workers: 30 },
];

export const INITIAL_WORKERS: Worker[] = [
  { id: "600001058", name: "Lê Văn Đà", division: "RO", type: "OFFICIAL", qrCode: "600001058" },
  { id: "600001124", name: "Nguyễn Ngọc Dàng", division: "BG", type: "OFFICIAL", qrCode: "600001124" },
  { id: "600000567TV", name: "Lê Ngọc Phước", division: "BG", type: "SEASONAL", qrCode: "600000567TV" },
  { id: "600001087", name: "Võ Minh Nghĩa", division: "RMA", type: "PROBATION", qrCode: "600001087" },
  { id: "600000701TV", name: "Bùi Minh Quang", division: "RO", type: "SEASONAL", qrCode: "600000701TV" },
  { id: "600001053", name: "Nguyễn Lý Hữu Tiến", division: "BG", type: "OFFICIAL", qrCode: "600001053" },
  { id: "600000806", name: "Trần Minh Tâm", division: "RO", type: "OFFICIAL", qrCode: "600000806" },
  { id: "600000912", name: "Phạm Quốc Bảo", division: "RMA", type: "OFFICIAL", qrCode: "600000912" },
];
