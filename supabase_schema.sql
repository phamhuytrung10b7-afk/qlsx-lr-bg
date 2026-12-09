-- ====================================================================
-- SUNHOUSE MES - SUPABASE POSTGRESQL DATABASE SCHEMA (FREE-TIER OPTIMIZED)
-- Hệ thống điều hành sản xuất DCLR (Máy lọc nước RO, Bếp Gas & RMA)
-- Chế độ: Đồng bộ thủ công theo nút bấm (Tắt Realtime để tiết kiệm Egress & Quota)
-- Sao chép toàn bộ mã này dán vào: Supabase Dashboard -> SQL Editor -> Run
-- ====================================================================

-- 1. BẢNG QUẢN LÝ NHÂN SỰ (WORKERS)
CREATE TABLE IF NOT EXISTS public.workers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    division TEXT NOT NULL,                    -- 'RO', 'BG', 'RMA'
    type TEXT NOT NULL,                        -- 'OFFICIAL', 'SEASONAL', 'PROBATION'
    qr_code TEXT NOT NULL,
    image_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. BẢNG NHẬT KÝ ĐIỂM DANH (ATTENDANCE RECORDS)
CREATE TABLE IF NOT EXISTS public.attendance_records (
    id TEXT PRIMARY KEY,
    worker_id TEXT NOT NULL REFERENCES public.workers(id) ON DELETE CASCADE ON UPDATE CASCADE,
    date TEXT NOT NULL,                        -- YYYY-MM-DD
    slot TEXT,
    check_in_time TEXT NOT NULL,
    check_out_time TEXT,
    scanned_division TEXT,                     -- 'RO', 'BG', 'RMA'
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_date ON public.attendance_records(date);
CREATE INDEX IF NOT EXISTS idx_attendance_worker_id ON public.attendance_records(worker_id);

-- 3. BẢNG DANH MỤC SẢN PHẨM & HỆ SỐ QUY ĐỔI (PRODUCTS)
CREATE TABLE IF NOT EXISTS public.products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    "group" TEXT NOT NULL,                     -- 'MLN', 'BG', 'RMA'
    code TEXT NOT NULL,
    factor NUMERIC NOT NULL DEFAULT 1.0,
    description TEXT DEFAULT '',
    price NUMERIC,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. BẢNG NHẬT KÝ SẢN XUẤT CA LÀM VIỆC (PRODUCTION LOGS)
CREATE TABLE IF NOT EXISTS public.production_logs (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    work_date TEXT,
    department TEXT DEFAULT 'RO',
    product_code TEXT,
    shift TEXT,
    quantity NUMERIC NOT NULL DEFAULT 0,
    status TEXT DEFAULT 'OK',
    date TEXT,
    line_id TEXT,
    line_name TEXT,
    product_id TEXT,
    product_name TEXT,
    product_group TEXT,
    actual_units NUMERIC NOT NULL DEFAULT 0,
    workers_count NUMERIC NOT NULL DEFAULT 0,
    official_workers NUMERIC DEFAULT 0,
    seasonal_workers NUMERIC DEFAULT 0,
    equivalent_factor NUMERIC NOT NULL DEFAULT 1.0,
    equivalent_products NUMERIC NOT NULL DEFAULT 0,
    labor_productivity_percent NUMERIC NOT NULL DEFAULT 0,
    technician_name TEXT,
    daily_plan NUMERIC DEFAULT 0,
    delayed_weekly_qty NUMERIC,
    hourly_actuals JSONB DEFAULT '{}'::jsonb,
    hourly_workers JSONB DEFAULT '{}'::jsonb,
    hourly_official_workers JSONB DEFAULT '{}'::jsonb,
    hourly_seasonal_workers JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.production_logs ADD COLUMN IF NOT EXISTS work_date TEXT;
ALTER TABLE public.production_logs ADD COLUMN IF NOT EXISTS department TEXT DEFAULT 'RO';
ALTER TABLE public.production_logs ADD COLUMN IF NOT EXISTS product_code TEXT;
ALTER TABLE public.production_logs ADD COLUMN IF NOT EXISTS shift TEXT;
ALTER TABLE public.production_logs ADD COLUMN IF NOT EXISTS quantity NUMERIC DEFAULT 0;
ALTER TABLE public.production_logs ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'OK';
ALTER TABLE public.production_logs ADD COLUMN IF NOT EXISTS daily_plan NUMERIC DEFAULT 0;
ALTER TABLE public.production_logs ADD COLUMN IF NOT EXISTS delayed_weekly_qty NUMERIC;

CREATE UNIQUE INDEX IF NOT EXISTS idx_prod_logs_workdate_product_shift 
ON public.production_logs (work_date, product_code, shift);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'production_logs_work_date_product_code_shift_key'
    ) THEN
        ALTER TABLE public.production_logs 
        ADD CONSTRAINT production_logs_work_date_product_code_shift_key 
        UNIQUE USING INDEX idx_prod_logs_workdate_product_shift;
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_production_logs_date ON public.production_logs(date);
CREATE INDEX IF NOT EXISTS idx_production_logs_work_date ON public.production_logs(work_date);
CREATE INDEX IF NOT EXISTS idx_production_logs_line ON public.production_logs(line_name);

-- 5. BẢNG KẾ HOẠCH SẢN XUẤT THÁNG (MONTHLY PLAN)
CREATE TABLE IF NOT EXISTS public.monthly_plan (
    id TEXT PRIMARY KEY DEFAULT 'default_plan',
    month_key TEXT,
    plan_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. BẢNG MỤC TIÊU NĂNG SUẤT THÁNG (MONTHLY TARGETS)
CREATE TABLE IF NOT EXISTS public.monthly_targets (
    id TEXT PRIMARY KEY DEFAULT 'default_targets',
    targets_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. BẢNG SỐ LIỆU TỔNG HỢP THEO THÁNG (MONTHLY METRICS 2025 / 2026)
CREATE TABLE IF NOT EXISTS public.monthly_metrics (
    id TEXT PRIMARY KEY,
    year INTEGER NOT NULL,
    metrics_data JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. BẢNG BÁO CÁO HÀNG NGÀY CHI TIẾT (DAILY REPORTS)
CREATE TABLE IF NOT EXISTS public.daily_reports (
    id TEXT PRIMARY KEY,
    report_type TEXT NOT NULL,
    report_data JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. BẢNG THEO DÕI IMEI SẢN XUẤT (KHAI BÁO & ĐÃ QUÉT)
CREATE TABLE IF NOT EXISTS public.imei_records (
    id TEXT PRIMARY KEY,                       -- VD: 'decl_<IMEI>' hoặc 'scan_<id>'
    imei TEXT NOT NULL,
    record_type TEXT NOT NULL,                 -- 'declared' | 'scanned'
    product_id TEXT NOT NULL,
    date TEXT NOT NULL,                        -- YYYY-MM-DD
    slot TEXT,
    scan_timestamp TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_imei_records_type_date ON public.imei_records(record_type, date);
CREATE INDEX IF NOT EXISTS idx_imei_records_imei ON public.imei_records(imei);

-- 10. BẢNG BÁO CÁO CHẤT LƯỢNG & HAO HỤT SCRAP (LƯU GỘP 1 DÒNG TIẾT KIỆM QUOTA)
CREATE TABLE IF NOT EXISTS public.quality_reports (
    id TEXT PRIMARY KEY DEFAULT 'default_quality',
    monthly_scrap JSONB NOT NULL DEFAULT '[]'::jsonb,
    weekly_scrap JSONB NOT NULL DEFAULT '[]'::jsonb,
    monthly_dclr_error JSONB NOT NULL DEFAULT '[]'::jsonb,
    weekly_dclr_error JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ====================================================================
-- CẤU HÌNH BẢO MẬT ROW LEVEL SECURITY (RLS)
-- ====================================================================
ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_plan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imei_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quality_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cho phep doc ghi workers" ON public.workers;
CREATE POLICY "Cho phep doc ghi workers" ON public.workers FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cho phep doc ghi attendance" ON public.attendance_records;
CREATE POLICY "Cho phep doc ghi attendance" ON public.attendance_records FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cho phep doc ghi products" ON public.products;
CREATE POLICY "Cho phep doc ghi products" ON public.products FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cho phep doc ghi production_logs" ON public.production_logs;
CREATE POLICY "Cho phep doc ghi production_logs" ON public.production_logs FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cho phep doc ghi monthly_plan" ON public.monthly_plan;
CREATE POLICY "Cho phep doc ghi monthly_plan" ON public.monthly_plan FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cho phep doc ghi monthly_targets" ON public.monthly_targets;
CREATE POLICY "Cho phep doc ghi monthly_targets" ON public.monthly_targets FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cho phep doc ghi monthly_metrics" ON public.monthly_metrics;
CREATE POLICY "Cho phep doc ghi monthly_metrics" ON public.monthly_metrics FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cho phep doc ghi daily_reports" ON public.daily_reports;
CREATE POLICY "Cho phep doc ghi daily_reports" ON public.daily_reports FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cho phep doc ghi imei_records" ON public.imei_records;
CREATE POLICY "Cho phep doc ghi imei_records" ON public.imei_records FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cho phep doc ghi quality_reports" ON public.quality_reports;
CREATE POLICY "Cho phep doc ghi quality_reports" ON public.quality_reports FOR ALL USING (true) WITH CHECK (true);

-- ====================================================================
-- CHỈ MỤC TỐI ƯU DELTA SYNC & QUERY FREE TIER (TRÁNH FULL TABLE SCAN)
-- ====================================================================
CREATE INDEX IF NOT EXISTS idx_workers_updated_at ON public.workers(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_updated_at ON public.attendance_records(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_updated_at ON public.products(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_production_logs_updated_at ON public.production_logs(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_imei_records_updated_at ON public.imei_records(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_monthly_plan_updated_at ON public.monthly_plan(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_monthly_targets_updated_at ON public.monthly_targets(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_monthly_metrics_updated_at ON public.monthly_metrics(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_quality_reports_updated_at ON public.quality_reports(updated_at DESC);

-- ====================================================================
-- HÀM RPC 1-QUERY KIỂM TRA THAY ĐỔI (GIẢM ~90% EGRESS & LOG QUERY)
-- Khi bấm "Đồng bộ Cloud", app gọi hàm này (~280 bytes) để biết chính xác
-- bảng nào có dữ liệu mới thay vì tải lại toàn bộ 10 bảng.
-- ====================================================================
CREATE OR REPLACE FUNCTION public.get_sync_watermark()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT jsonb_build_object(
    'workers', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.workers),
      'cnt', (SELECT COUNT(*) FROM public.workers)
    ),
    'attendance', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.attendance_records),
      'cnt', (SELECT COUNT(*) FROM public.attendance_records)
    ),
    'products', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.products),
      'cnt', (SELECT COUNT(*) FROM public.products)
    ),
    'logs', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.production_logs),
      'cnt', (SELECT COUNT(*) FROM public.production_logs)
    ),
    'plan', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.monthly_plan WHERE id = 'default_plan'),
      'cnt', (SELECT COUNT(*) FROM public.monthly_plan)
    ),
    'targets', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.monthly_targets WHERE id = 'default_targets'),
      'cnt', (SELECT COUNT(*) FROM public.monthly_targets)
    ),
    'metrics2025', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.monthly_metrics WHERE id = 'metrics_2025')
    ),
    'metrics2026', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.monthly_metrics WHERE id = 'metrics_2026')
    ),
    'imeis', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.imei_records),
      'cnt', (SELECT COUNT(*) FROM public.imei_records)
    ),
    'quality', jsonb_build_object(
      'max_at', (SELECT MAX(updated_at) FROM public.quality_reports WHERE id = 'default_quality'),
      'cnt', (SELECT COUNT(*) FROM public.quality_reports)
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_sync_watermark() TO anon, authenticated;

-- ====================================================================
-- LƯU Ý TỐI ƯU FREE TIER:
-- KHÔNG kích hoạt supabase_realtime để tránh tốn kết nối WebSocket & replication log.
-- Ứng dụng đồng bộ theo cơ chế bấm nút (Manual Delta Sync) & chỉ đẩy phần thay đổi.
-- ====================================================================
