import React from 'react';
import {
  RefreshCw, Download, Upload, CheckCircle, Info, FileSpreadsheet, FileCode, Layers, Users, Package, Calendar, Database, ShieldCheck, Sparkles, HardDrive, Zap, Check, Cloud
} from 'lucide-react';
import { motion } from 'motion/react';

const SECTION_LABELS: Record<string, string> = {
  workers: 'Nhân sự',
  attendance: 'Điểm danh QR',
  products: 'Danh mục SP',
  logs: 'Nhật ký ca',
  plan: 'KHSX Tháng',
  targets: 'Mục tiêu NSLĐ',
  metrics2025: 'Lịch sử 2025',
  metrics2026: 'Lịch sử 2026',
  imeis: 'Theo dõi IMEI',
  quality: 'Hao hụt & Lỗi DCLR',
};

export const SystemDataTab = ({
  handleExportFullBackup,
  handleExportJsonBackup,
  handleImportFullBackup,
  restoreMode,
  setRestoreMode,
  isRestoringBackup = false,
  restoreSummary = null,
  syncEntireSystem,
  pushDirtyToSupabase,
  pushAllDataToSupabase,
  syncStatus,
  syncMessage,
  dirtySections = [],
  dirtyCount = 0,
  lastSyncAt,
  isSupabaseConfigured,
  refreshFromCloud,
  refreshFullFromCloud,
  productionLogs = [],
  products = [],
  workers = [],
  attendanceLogs = [],
  declaredImeis = [],
  scannedImeis = [],
  storageInfo,
  handleOptimizeStorage,
}: any) => {
  return (
    <motion.div
      key="system-data"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        {/* Header - Đồng bộ thủ công Supabase tối ưu Free Tier */}
        <div className="p-6 md:p-8 border-b border-slate-200 bg-slate-50/70">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 flex items-center justify-center border border-emerald-200 shrink-0">
                <RefreshCw className={`w-6 h-6 text-emerald-700 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
                    Đồng Bộ Thủ Công & Quản Lý Dữ Liệu
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-emerald-700" />
                    Tắt Realtime • Chỉ đồng bộ khi bấm nút
                  </span>
                </div>
                <p className="text-slate-600 text-sm max-w-2xl leading-relaxed">
                  Mọi thao tác nhập liệu được lưu tức thì trên máy (0 query thừa). Khi hoàn tất, bấm nút đồng bộ để đẩy phần thay đổi theo từng lô nhỏ lên Supabase Cloud hoặc tải dữ liệu mới từ thiết bị khác.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {handleOptimizeStorage && (
                <button
                  onClick={handleOptimizeStorage}
                  className="flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-800 rounded-lg font-bold transition border border-slate-300 shadow-2xs cursor-pointer text-xs whitespace-nowrap"
                  title="Dọn dẹp các cache rác khỏi LocalStorage"
                >
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  Tối ưu bộ nhớ
                </button>
              )}

              {pushDirtyToSupabase && (
                <button
                  onClick={pushDirtyToSupabase}
                  disabled={syncStatus === 'syncing' || (isSupabaseConfigured && dirtyCount === 0)}
                  className="flex items-center gap-2 px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold transition shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-xs whitespace-nowrap"
                  title="Chỉ đẩy các phần có thay đổi lên Supabase (tiết kiệm tối đa Query & Egress)"
                >
                  <Upload className="w-4 h-4" />
                  Đẩy thay đổi ({dirtyCount})
                </button>
              )}

              {refreshFromCloud && (
                <button
                  onClick={refreshFromCloud}
                  disabled={syncStatus === 'syncing'}
                  className="flex items-center gap-2 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold transition shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-xs whitespace-nowrap"
                  title="Kiểm tra Watermark 1-query và chỉ tải các bảng có dữ liệu mới (tiết kiệm tối đa Egress)"
                >
                  <Download className="w-4 h-4" />
                  Kéo thay đổi mới
                </button>
              )}

              {refreshFullFromCloud && (
                <button
                  onClick={refreshFullFromCloud}
                  disabled={syncStatus === 'syncing'}
                  className="flex items-center gap-2 px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 rounded-lg font-bold transition border border-slate-300 shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-xs whitespace-nowrap"
                  title="Tải lại đầy đủ toàn bộ các bảng từ Cloud (dùng khi cần đối chiếu dữ liệu đã xóa từ máy khác)"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
                  Tải lại toàn bộ
                </button>
              )}

              {syncEntireSystem && (
                <button
                  onClick={syncEntireSystem}
                  disabled={syncStatus === 'syncing'}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold transition shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-xs whitespace-nowrap"
                  title="Đẩy các phần đã sửa lên Supabase rồi kéo dữ liệu mới nhất về"
                >
                  <RefreshCw className={`w-4 h-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  {syncStatus === 'syncing' ? 'Đang đồng bộ...' : 'Đồng bộ 2 chiều'}
                </button>
              )}

              {pushAllDataToSupabase && (
                <button
                  onClick={pushAllDataToSupabase}
                  disabled={syncStatus === 'syncing'}
                  className="flex items-center gap-2 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold transition shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-xs whitespace-nowrap"
                  title="Đẩy cưỡng bức toàn bộ 10 nhóm dữ liệu lên Supabase (dùng khi khởi tạo Cloud mới)"
                >
                  <Cloud className="w-4 h-4" />
                  Đẩy toàn bộ lên Cloud
                </button>
              )}
            </div>
          </div>

          {/* Setup Prompt when Supabase env vars are not yet added */}
          {!isSupabaseConfigured && (
            <div className="mt-5 p-4 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950 space-y-1.5">
              <div className="font-bold text-sky-900 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-sky-600 shrink-0" />
                Chưa gắn khóa kết nối Supabase (Ứng dụng đang lưu cục bộ trên trình duyệt)
              </div>
              <p className="text-sky-800 leading-relaxed">
                Để kích hoạt các nút <strong>Đồng bộ Cloud</strong>: 1) Chạy file <strong>supabase_schema.sql</strong> trong SQL Editor của Supabase → 2) Copy <strong>Project URL</strong> &amp; <strong>anon public key</strong> trong <em>Project Settings → API</em> → 3) Thêm 2 biến <strong>VITE_SUPABASE_URL</strong> và <strong>VITE_SUPABASE_ANON_KEY</strong> vào mục <strong>Secrets</strong> (hoặc file <strong>.env</strong>) rồi tải lại trang.
              </p>
            </div>
          )}

          {/* Pending Changes Banner */}
          {dirtyCount > 0 && (
            <div className="mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-900 flex flex-wrap items-center gap-2">
                <span className="font-bold">Có {dirtyCount} mục đang thay đổi ở máy chưa đẩy lên Supabase:</span>
                {dirtySections.map((sec: string) => (
                  <span key={sec} className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs">
                    {SECTION_LABELS[sec] || sec}
                  </span>
                ))}
              </div>
              {isSupabaseConfigured && pushDirtyToSupabase && (
                <button
                  onClick={pushDirtyToSupabase}
                  disabled={syncStatus === 'syncing'}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer transition"
                >
                  Đẩy ngay
                </button>
              )}
            </div>
          )}

          {/* Hộp thông tin tối ưu hóa dung lượng */}
          <div className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <HardDrive className="w-4 h-4 text-sky-600 shrink-0" />
                <div>
                  <div className="text-xs text-slate-500 font-semibold">Dung lượng bộ nhớ máy</div>
                  <div className="text-sm font-bold text-slate-900">
                    {storageInfo?.kb || '0.0'} KB <span className="text-xs text-slate-500 font-normal">({storageInfo?.percentage || 0}% hạn mức)</span>
                  </div>
                </div>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                {storageInfo?.status === 'optimal' ? 'Rất nhẹ & Tối ưu' : 'Ổn định'}
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <div className="text-xs text-slate-500 font-semibold">Cơ chế Supabase Free Tier</div>
                  <div className="text-sm font-bold text-slate-900">Bấm nút Đồng bộ (No Realtime)</div>
                </div>
              </div>
              <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 shrink-0">
                {lastSyncAt ? `Sync: ${lastSyncAt}` : 'Chưa sync'}
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Check className="w-4 h-4 text-teal-600 shrink-0" />
                <div>
                  <div className="text-xs text-slate-500 font-semibold">Trạng thái kết nối</div>
                  <div className={`text-xs font-bold flex items-center gap-1.5 ${
                    syncStatus === 'error' ? 'text-rose-700' : dirtyCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                  }`}>
                    <span className={`w-2 h-2 rounded-full shrink-0 ${
                      syncStatus === 'error' ? 'bg-rose-500' : dirtyCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}></span>
                    <span>{syncMessage || (isSupabaseConfigured ? 'Supabase Ready' : 'Local Storage')}</span>
                  </div>
                </div>
              </div>
              <span className={`text-xs font-bold shrink-0 px-2 py-0.5 rounded border ${
                isSupabaseConfigured
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}>
                {isSupabaseConfigured ? 'Đã cấu hình Cloud' : 'Offline Cache'}
              </span>
            </div>
          </div>
        </div>

        <div className="p-6 md:p-8 space-y-8">
          {/* Live Database Statistics */}
          <div className="space-y-3">
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
              <Database className="w-4 h-4 text-sky-600" />
              Tổng hợp dữ liệu đang hoạt động trên hệ thống
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col">
                <span className="text-xs text-slate-600 flex items-center gap-1.5 font-semibold"><Calendar className="w-3.5 h-3.5 text-sky-600" /> Nhật ký ca</span>
                <span className="text-xl font-black text-slate-900 mt-1">{productionLogs.length} <span className="text-xs font-normal text-slate-500">bản ghi</span></span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col">
                <span className="text-xs text-slate-600 flex items-center gap-1.5 font-semibold"><Package className="w-3.5 h-3.5 text-emerald-600" /> Sản phẩm</span>
                <span className="text-xl font-black text-slate-900 mt-1">{products.length} <span className="text-xs font-normal text-slate-500">mã SP</span></span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col">
                <span className="text-xs text-slate-600 flex items-center gap-1.5 font-semibold"><Users className="w-3.5 h-3.5 text-amber-600" /> Nhân sự</span>
                <span className="text-xl font-black text-slate-900 mt-1">{workers.length} <span className="text-xs font-normal text-slate-500">công nhân</span></span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col">
                <span className="text-xs text-slate-600 flex items-center gap-1.5 font-semibold"><CheckCircle className="w-3.5 h-3.5 text-teal-600" /> Điểm danh</span>
                <span className="text-xl font-black text-slate-900 mt-1">{attendanceLogs.length} <span className="text-xs font-normal text-slate-500">lượt</span></span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col">
                <span className="text-xs text-slate-600 flex items-center gap-1.5 font-semibold"><Layers className="w-3.5 h-3.5 text-indigo-600" /> IMEI (KB / Quét)</span>
                <span className="text-xl font-black text-slate-900 mt-1">{declaredImeis.length} <span className="text-xs font-normal text-slate-500">/ {scannedImeis.length}</span></span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col">
                <span className="text-xs text-slate-600 flex items-center gap-1.5 font-semibold"><ShieldCheck className="w-3.5 h-3.5 text-purple-600" /> Lưu trữ Cloud</span>
                <span className={`text-sm font-bold mt-2 flex items-center gap-1.5 ${isSupabaseConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                  <span className={`w-2 h-2 rounded-full ${isSupabaseConfigured ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                  {isSupabaseConfigured ? 'Supabase Ready' : 'Local Storage'}
                </span>
              </div>
            </div>
          </div>

          {/* Tùy chọn sao lưu ngoại tuyến */}
          <div className="pt-2 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-slate-600" />
                <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
                  Công Cụ Sao Lưu Ngoại Tuyến (Offline Tools)
                </h3>
              </div>
              <span className="text-xs text-slate-500">Tùy chọn phụ khi cần xuất file mang đi nơi khác</span>
            </div>

            {/* Restore Mode Selection */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6">
              <div className="space-y-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-amber-600" />
                    Chế độ khôi phục dữ liệu khi nạp file ngoại tuyến
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Lựa chọn cách thức xử lý dữ liệu khi bạn tải lên file backup ngoại tuyến:
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <label 
                    onClick={() => setRestoreMode?.('overwrite')}
                    className={`p-4 rounded-xl border cursor-pointer transition-all flex items-start gap-3 ${
                      restoreMode === 'overwrite' || restoreMode === 'replace'
                        ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400/50' 
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="restoreMode"
                      value="overwrite"
                      checked={restoreMode === 'overwrite' || restoreMode === 'replace'}
                      onChange={() => setRestoreMode?.('overwrite')}
                      className="mt-1 text-amber-600 focus:ring-amber-500"
                    />
                    <div>
                      <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        Ghi đè hoàn toàn (Khuyên dùng)
                        <span className="px-2 py-0.5 text-xs bg-amber-100 text-amber-800 rounded font-bold border border-amber-200">Chuẩn xác</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Xóa dữ liệu hiện tại và thay thế hoàn toàn bằng dữ liệu trong file backup. Đảm bảo dữ liệu đồng nhất 100%.
                      </p>
                    </div>
                  </label>

                  <label 
                    onClick={() => setRestoreMode?.('merge')}
                    className={`p-4 rounded-xl border cursor-pointer transition-all flex items-start gap-3 ${
                      restoreMode === 'merge' 
                        ? 'bg-sky-50 border-sky-400 ring-1 ring-sky-400/50' 
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="restoreMode"
                      value="merge"
                      checked={restoreMode === 'merge'}
                      onChange={() => setRestoreMode?.('merge')}
                      className="mt-1 text-sky-600 focus:ring-sky-500"
                    />
                    <div>
                      <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        Hợp nhất dữ liệu (Merge)
                        <span className="px-2 py-0.5 text-xs bg-sky-100 text-sky-800 rounded font-bold border border-sky-200">Giữ lại</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Giữ lại dữ liệu hiện có và bổ sung các bản ghi mới từ file backup (trùng ID sẽ được cập nhật mới).
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            {/* Import / Restore Section */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 hover:border-slate-300 transition-colors space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
                <div className="space-y-2">
                  <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Upload className="w-5 h-5 text-amber-600" />
                    Khôi Phục Dữ Liệu Từ File Ngoại Tuyến (.xlsx, .xls, .json)
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
                    Hỗ trợ tự động nhận diện cả file JSON lẫn các file Excel sao lưu từ phiên bản offline cũ (mọi tên sheet / dòng tiêu đề). Sau khi khôi phục vào máy, hệ thống sẽ <strong>tự động đẩy trực tiếp toàn bộ dữ liệu lên Supabase Cloud</strong>.
                  </p>
                </div>
                <div className="flex flex-col gap-2 shrink-0 self-start sm:self-auto">
                  <label
                    className={`px-5 py-3 text-white rounded-xl font-bold transition shadow-sm flex items-center justify-center gap-2 ${
                      isRestoringBackup
                        ? 'bg-amber-500 cursor-wait opacity-85'
                        : 'bg-amber-600 hover:bg-amber-700 cursor-pointer'
                    }`}
                  >
                    {isRestoringBackup ? (
                      <RefreshCw className="w-5 h-5 animate-spin" />
                    ) : (
                      <Upload className="w-5 h-5" />
                    )}
                    {isRestoringBackup ? 'Đang nạp & đẩy Supabase...' : 'Chọn File Khôi Phục'}
                    <input
                      type="file"
                      accept=".xlsx, .xls, .json"
                      disabled={isRestoringBackup}
                      onChange={handleImportFullBackup}
                      className="hidden"
                    />
                  </label>
                  <span className="text-xs text-center text-slate-500 font-medium">Chế độ: {restoreMode === 'merge' ? 'Hợp nhất dữ liệu' : 'Ghi đè hoàn toàn'}</span>
                </div>
              </div>

              {restoreSummary && (
                <div
                  className={`p-3.5 rounded-xl border text-xs font-medium flex items-start gap-2.5 ${
                    restoreSummary.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {restoreSummary.ok ? (
                    <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span className="leading-relaxed">{restoreSummary.text}</span>
                </div>
              )}
            </div>

            {/* Export / Backup Section */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 hover:border-slate-300 transition-colors">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
                <div className="space-y-2">
                  <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Download className="w-5 h-5 text-sky-600" />
                    Xuất File Sao Lưu Ngoại Tuyến (Backup Excel / JSON)
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
                    Tải về file Excel (14 Sheet đầy đủ dữ liệu theo giờ, KHSX &amp; Lỗi DCLR) hoặc file JSON nguyên bản để lưu trữ dự phòng.
                  </p>
                </div>
                <div className="flex flex-wrap sm:flex-nowrap gap-3 shrink-0 self-start sm:self-auto">
                  <button
                    onClick={handleExportFullBackup}
                    className="px-5 py-3 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold transition shadow-sm flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    title="Xuất file Excel gồm 14 sheet đầy đủ"
                  >
                    <FileSpreadsheet className="w-5 h-5" />
                    Xuất Excel (14 Sheet)
                  </button>
                  {handleExportJsonBackup && (
                    <button
                      onClick={handleExportJsonBackup}
                      className="px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition shadow-sm flex items-center gap-2 cursor-pointer whitespace-nowrap"
                      title="Xuất file JSON nguyên bản"
                    >
                      <FileCode className="w-5 h-5" />
                      Xuất JSON
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Guidelines */}
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
              <div className="flex items-start gap-3">
                <Info className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-900 leading-relaxed space-y-1">
                  <span className="font-bold text-emerald-800 block mb-1 uppercase tracking-wider">Kiến trúc tối ưu gói Free Supabase (5GB Egress / 500MB DB / 100GB Log Query):</span>
                  <div>• <strong>Không bật Realtime WebSocket:</strong> Loại bỏ hoàn toàn kết nối ngầm, Log Ingestion và replication log.</div>
                  <div>• <strong>Kiểm tra Watermark 1-Query &amp; Delta Pull (<code>updated_at</code>):</strong> Khi bấm <em>Đồng bộ Cloud</em>, app kiểm tra 1 hàm RPC duy nhất (~280 bytes) rồi chỉ tải đúng các bảng và dòng mới thay đổi (0 KB Egress nếu không có dữ liệu mới).</div>
                  <div>• <strong>Chỉ đẩy phần thay đổi &amp; nén JSONB:</strong> Tự động lọc bỏ các dòng không đổi, loại bỏ khung giờ bằng 0 khỏi <code>hourly_actuals</code>/<code>monthly_plan</code> và gom batch 200 dòng/query để tiết kiệm Database Size và Log Query.</div>
                  <div>• <strong>Cache nội bộ tốc độ cao:</strong> Phục vụ tức thì khi chuyển tab hoặc F5 (0 query nền) cho tới khi bạn bấm nút đồng bộ.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};
