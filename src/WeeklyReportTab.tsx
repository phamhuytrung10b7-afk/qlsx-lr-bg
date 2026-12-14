import { YAXIS_DOMAIN, getProductModelCode, getWeeksInMonth, getYearWeeks, getStandardYearWeeks } from "./appUtils";
import * as XLSX from "xlsx";
import { SUNHOUSE_LINES, INDUSTRIAL_STANDARDS } from "./data";
import React, { useMemo } from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ComposedChart, ReferenceLine, LabelList
} from 'recharts';
import {
  TrendingUp, Users, Award, Calendar, Layers, ChevronRight, Database, PlusCircle, Clock, Sparkles, Info, CheckCircle, RotateCcw, Sliders, Flame, Droplet, FileText, FileCheck, Building, ArrowRight, Calculator, FileSpreadsheet, Trash2, Edit, Pencil, X, Upload, Download, Check, AlertCircle, Zap, DollarSign, Activity, Lock, Unlock, History, ScanBarcode, Barcode, List, Search, Filter, Eye, RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
// Types might be needed, let's just use any for now or import from types
import { ProductGroup, MonthlyMetric } from './types';

export const WeeklyReportTab = ({
  setSelectedReportWeek,
  selectedReportWeek,
  selectedYear,
  handleExportWeeklyExcel,
  weeklyReportData,
  filterDivision
}: any) => {
  return (
    <motion.div
              key="weekly-report"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.2 }}
              className="space-y-6"
            >
              {/* Controls */}
              <div className="bg-slate-900/40 p-4 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-rose-500/10 rounded-lg border border-rose-500/20">
                    <FileSpreadsheet className="w-5 h-5 text-rose-500" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-white uppercase tracking-tight">Báo Cáo Kết Quả Sản Xuất Tuần</h2>
                    <p className="text-xs text-slate-400">Chi tiết kế hoạch & thực tế toàn phân xưởng</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center bg-slate-950 border border-slate-700 rounded-lg overflow-hidden">
                    <button 
                      onClick={() => setSelectedReportWeek(prev => Math.max(1, prev - 1))}
                      className="p-2 hover:bg-slate-800 text-slate-400 transition cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4 rotate-180" />
                    </button>
                    <select 
                      value={selectedReportWeek} 
                      onChange={(e) => setSelectedReportWeek(Number(e.target.value))}
                      className="bg-transparent px-3 py-2 text-sm text-white focus:outline-none font-bold"
                    >
                      {getStandardYearWeeks(selectedYear).map(w => (
                        <option key={w.id} value={w.id} className="bg-slate-900 text-white">W{w.id}: {w.days[0].dateStr.split('-').reverse().slice(0,2).join('/')} - {w.days[w.days.length-1].dateStr.split('-').reverse().slice(0,2).join('/')}</option>
                      ))}
                    </select>
                    <button 
                      onClick={() => setSelectedReportWeek(prev => Math.min(53, prev + 1))}
                      className="p-2 hover:bg-slate-800 text-slate-400 transition cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <button 
                    onClick={handleExportWeeklyExcel}
                    className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-black transition cursor-pointer shadow-lg shadow-emerald-900/20 border border-emerald-400"
                  >
                    <Download className="w-4 h-4" /> XUẤT EXCEL
                  </button>
                </div>
              </div>

              {/* Main Table Container */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xl">
                <div className="overflow-x-auto overflow-y-auto scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent">
                  <table className="w-full text-[11px] border-collapse min-w-[1200px] bg-white text-black">
                    <thead className="sticky top-0 z-20 bg-slate-50 shadow-md">
                      {/* Top Header Row */}
                      <tr className="bg-white text-black border-b border-slate-200">
                        <th rowSpan={2} className="px-3 py-2 border-r border-slate-200 text-center sticky left-0 z-30 bg-white">STT</th>
                        <th rowSpan={2} className="px-3 py-2 border-r border-slate-200 text-left sticky left-[40px] z-30 bg-white min-w-[100px]">Mã SP</th>
                        <th rowSpan={2} className="px-3 py-2 border-r border-slate-200 text-left sticky left-[140px] z-30 bg-white min-w-[200px]">Tên sản phẩm</th>
                        <th rowSpan={2} className="px-2 py-2 border-r border-slate-200 text-center">ĐVT</th>
                        <th rowSpan={2} className="px-2 py-2 border-r border-slate-200 text-center text-black font-bold">Hệ số<br/>quy đổi</th>
                        
                        {weeklyReportData.weekObj?.days.map((day, i) => {
                          const dayNames = ["Chủ Nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
                          const dayName = dayNames[new Date(day.dateStr).getDay()];
                          return (
                            <th key={i} colSpan={2} className="px-2 py-1 border-r border-slate-200 text-center font-black">
                              <div className="flex flex-col">
                                <span className="text-[10px] text-black font-bold uppercase tracking-tighter">{dayName}</span>
                                <span className="text-black font-bold text-xs">{day.dayNum}/{day.monthNum}</span>
                              </div>
                            </th>
                          );
                        })}
                        
                        <th colSpan={4} className="px-3 py-1 border-slate-200 text-center font-black bg-white !text-rose-600 uppercase tracking-widest border-l-2 border-l-slate-300">Kết quả SX (Lũy kế tuần)</th>
                      </tr>
                      {/* Sub-Header Row */}
                      <tr className="bg-slate-50 text-black border-b border-slate-200">
                        {weeklyReportData.weekObj?.days.map((_, i) => (
                          <React.Fragment key={i}>
                            <th className="px-2 py-1.5 border-r border-slate-200 text-center font-mono text-[10px] !text-rose-600 font-bold ">KH</th>
                            <th className="px-2 py-1.5 border-r border-slate-200 text-center font-mono text-[10px] !text-blue-700 font-bold ">TT</th>
                          </React.Fragment>
                        ))}
                        <th className="px-2.5 py-1.5 border-r border-slate-200 text-center font-mono text-[10px] text-slate-700 font-bold border-l-2 border-l-slate-300 leading-tight min-w-[82px] whitespace-nowrap" title="Nợ / Dư từ các tuần trước TRONG CÙNG THÁNG (tính theo tab KHSX Tháng). Số âm (ngoặc đơn) = còn nợ từ tuần trước trong tháng; dấu (+) = chạy vượt trong tháng">Nợ / Dư<br/>tuần trước</th>
                        <th className="px-2.5 py-1.5 border-r border-slate-200 text-center font-mono text-[10px] !text-rose-600 font-bold leading-tight min-w-[66px] whitespace-nowrap">KHSX<br/>Tuần</th>
                        <th className="px-2.5 py-1.5 border-r border-slate-200 text-center font-mono text-[10px] !text-blue-700 font-bold leading-tight min-w-[70px] whitespace-nowrap">Tổng<br/>thực tế</th>
                        <th className="px-2.5 py-1.5 border-slate-200 text-center font-mono text-[10px] text-black font-bold bg-slate-50 leading-tight min-w-[100px] whitespace-nowrap" title="Chênh lệch lũy kế trong tháng = Nợ/Dư tuần trước + Tổng thực tế tuần - KHSX Tuần. Nếu tuần sau có sản xuất bù sẽ ghi rõ ngày bù.">Chênh lệch<br/>(Lũy kế)</th>
                      </tr>
                    </thead>
                    
                    <tbody className="divide-y divide-slate-200">
                      {weeklyReportData.rows.map((row, idx) => {
                        const priorDiff = row.priorDiff || 0;
                        const weeklyDiff = row.weeklyDiff !== undefined ? row.weeklyDiff : ((row.totalActual || 0) - (row.totalPlan || 0));
                        const cumDiff = row.diff || 0;
                        return (
                        <tr key={idx} className="hover:bg-slate-50 transition-colors group">
                          <td className="px-3 py-2 border-r border-slate-200 text-center text-black font-mono sticky left-0 z-10 bg-white group-hover:bg-slate-50">{idx + 1}</td>
                          <td className="px-3 py-2 border-r border-slate-200 text-black font-bold font-mono sticky left-[40px] z-10 bg-white group-hover:bg-slate-50">{row.product.code}</td>
                          <td className="px-3 py-2 border-r border-slate-200 text-black font-medium sticky left-[140px] z-10 bg-white group-hover:bg-slate-50 line-clamp-1">{row.product.name}</td>
                          <td className="px-2 py-2 border-r border-slate-200 text-center text-black">{row.product.unit || "Cái"}</td>
                          <td className="px-2 py-2 border-r border-slate-200 text-center text-amber-600 font-bold font-mono">{row.product.factor?.toFixed(2)}</td>
                          
                          {row.dayData.map((d, i) => (
                            <React.Fragment key={i}>
                              <td className={`px-2 py-2 border-r border-slate-200 text-center font-mono !text-rose-600`}>
                                {d.plan > 0 ? d.plan.toLocaleString() : "-"}
                              </td>
                              <td className={`px-2 py-2 border-r border-slate-200 text-center font-mono font-bold ${d.actual > 0 ? "!text-blue-700" : "text-black"}`}>
                                {d.actual > 0 ? d.actual.toLocaleString() : "-"}
                              </td>
                            </React.Fragment>
                          ))}
                          
                          <td
                            className={`px-2 py-2 border-r border-slate-200 text-center font-mono font-bold bg-slate-50 border-l-2 border-l-slate-300 ${
                              priorDiff < 0 ? "!text-rose-600" : priorDiff > 0 ? "!text-emerald-700" : "text-slate-400"
                            }`}
                            title={
                              priorDiff < 0
                                ? `Tuần trước còn nợ ${Math.abs(priorDiff).toLocaleString()} cái`
                                : priorDiff > 0
                                ? `Tuần trước chạy vượt +${priorDiff.toLocaleString()} cái`
                                : "Tuần trước cân bằng (0)"
                            }
                          >
                            {priorDiff < 0
                              ? `(${Math.abs(priorDiff).toLocaleString()})`
                              : priorDiff > 0
                              ? `+${priorDiff.toLocaleString()}`
                              : "-"}
                          </td>
                          <td className="px-2 py-2 border-r border-slate-200 text-center font-mono font-black !text-rose-600 bg-slate-50">{(row.totalPlan || 0).toLocaleString()}</td>
                          <td className="px-2 py-2 border-r border-slate-200 text-center font-mono font-black !text-blue-700 bg-slate-50">{(row.totalActual || 0).toLocaleString()}</td>
                          <td
                            className={`px-2 py-2 text-center font-mono font-black border-slate-200 bg-slate-50 ${
                              cumDiff < 0 ? "!text-rose-600" : cumDiff === 0 ? "!text-emerald-700" : "!text-emerald-700"
                            }`}
                            title={`Lũy kế tháng = (${priorDiff}) + ${row.totalActual || 0} - ${row.totalPlan || 0} = ${cumDiff}`}
                          >
                            <div>
                              {cumDiff < 0
                                ? `(${Math.abs(cumDiff).toLocaleString()})`
                                : cumDiff === 0
                                ? "0"
                                : `+${cumDiff.toLocaleString()}`}
                            </div>
                            {priorDiff !== 0 && (
                              <div className={`text-[9px] font-normal ${weeklyDiff < 0 ? "!text-rose-500" : "!text-emerald-600"}`}>
                                Tuần: {weeklyDiff < 0 ? `(${Math.abs(weeklyDiff).toLocaleString()})` : weeklyDiff === 0 ? "0" : `+${weeklyDiff.toLocaleString()}`}
                              </div>
                            )}
                            {cumDiff < 0 && row.nextWeekMakeup?.summaryText && (
                              <div
                                className={`mt-0.5 inline-block px-1.5 py-0.5 rounded text-[9px] font-sans font-bold whitespace-nowrap ${
                                  row.nextWeekMakeup.isFullyMadeUp
                                    ? "bg-emerald-100 !text-emerald-800 border border-emerald-300"
                                    : "bg-amber-100 !text-amber-800 border border-amber-300"
                                }`}
                                title={`Tuần sau (W${weeklyReportData.nextWeekObj?.id || selectedReportWeek + 1}): ${row.nextWeekMakeup.summaryText}`}
                              >
                                {row.nextWeekMakeup.summaryText}
                              </div>
                            )}
                            {priorDiff < 0 && row.currentWeekMakeup?.summaryText && (
                              <div
                                className="mt-0.5 inline-block px-1.5 py-0.5 rounded text-[9px] font-sans font-bold whitespace-nowrap bg-sky-100 !text-sky-800 border border-sky-300"
                                title={`Bù nợ tuần trước trong tuần này: ${row.currentWeekMakeup.summaryText}`}
                              >
                                {row.currentWeekMakeup.summaryText}
                              </div>
                            )}
                          </td>
                        </tr>
                      );})}
                    </tbody>

                    {/* Footer Rows for Totals */}
                    <tfoot className="sticky bottom-0 z-20 !bg-[#fbcfa5] font-black uppercase text-[11px] text-black">
                      {/* Unconverted Total */}
                      <tr className="!bg-[#fbcfa5] text-black border-t-2 border-slate-300">
                        <td colSpan={3} className="px-4 py-3 border-r border-slate-300 text-left sticky left-0 z-10 !bg-[#fbcfa5]">Tổng sản phẩm chưa quy đổi</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">Cái</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">-</td>
                        {weeklyReportData.dayTotals.map((d, i) => (
                          <React.Fragment key={i}>
                            <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !text-rose-600">{(d.plan || 0).toLocaleString()}</td>
                            <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !text-blue-700">{(d.actual || 0).toLocaleString()}</td>
                          </React.Fragment>
                        ))}
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs border-l-2 border-l-slate-300">
                          {(() => {
                            const pd = weeklyReportData.grandTotal.priorDiff || 0;
                            return <span className={pd < 0 ? "!text-rose-600" : pd > 0 ? "!text-emerald-800" : "text-black"}>{pd < 0 ? `(${Math.abs(pd).toLocaleString()})` : pd > 0 ? `+${pd.toLocaleString()}` : "-"}</span>;
                          })()}
                        </td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !text-rose-600">{weeklyReportData.grandTotal.plan?.toLocaleString()}</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !text-blue-700">{weeklyReportData.grandTotal.actual?.toLocaleString()}</td>
                        <td className="px-2 py-3 text-center font-mono text-xs">
                          {(() => {
                            const diff = weeklyReportData.grandTotal.cumulativeDiff !== undefined
                              ? weeklyReportData.grandTotal.cumulativeDiff
                              : (weeklyReportData.grandTotal.actual || 0) - (weeklyReportData.grandTotal.plan || 0);
                            return <span className={diff < 0 ? "!text-rose-600" : "!text-emerald-800"}>{diff < 0 ? `(${Math.abs(diff).toLocaleString()})` : diff === 0 ? "0" : `+${diff.toLocaleString()}`}</span>;
                          })()}
                        </td>
                      </tr>

                      {/* Converted Total */}
                      <tr className="!bg-[#fbcfa5] text-black border-t border-slate-300">
                        <td colSpan={3} className="px-4 py-3 border-r border-slate-300 text-left sticky left-0 z-10 !bg-[#fbcfa5]">Tổng sản phẩm quy đổi</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">Cái</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">-</td>
                        {weeklyReportData.dayTotals.map((d, i) => (
                          <React.Fragment key={i}>
                            <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !text-rose-600">{Number((d.planEq || 0).toFixed(2)).toLocaleString()}</td>
                            <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !text-blue-700">{Number((d.actualEq || 0).toFixed(2)).toLocaleString()}</td>
                          </React.Fragment>
                        ))}
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs border-l-2 border-l-slate-300">
                          {(() => {
                            const pdEq = Number((weeklyReportData.grandTotal.priorDiffEq || 0).toFixed(2));
                            return <span className={pdEq < 0 ? "!text-rose-600" : pdEq > 0 ? "!text-emerald-800" : "text-black"}>{pdEq < 0 ? `(${Math.abs(pdEq).toLocaleString()})` : pdEq > 0 ? `+${pdEq.toLocaleString()}` : "-"}</span>;
                          })()}
                        </td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !text-rose-600">{Number((weeklyReportData.grandTotal.planEq || 0).toFixed(2)).toLocaleString()}</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !text-blue-700">{Number((weeklyReportData.grandTotal.actualEq || 0).toFixed(2)).toLocaleString()}</td>
                        <td className="px-2 py-3 text-center font-mono text-xs">
                          {(() => {
                            const diff = Number((weeklyReportData.grandTotal.cumulativeDiffEq !== undefined
                              ? weeklyReportData.grandTotal.cumulativeDiffEq
                              : (weeklyReportData.grandTotal.actualEq || 0) - (weeklyReportData.grandTotal.planEq || 0)).toFixed(2));
                            return <span className={diff < 0 ? "!text-rose-600" : "!text-emerald-800"}>{diff < 0 ? `(${Math.abs(diff).toLocaleString()})` : diff === 0 ? "0" : `+${diff.toLocaleString()}`}</span>;
                          })()}
                        </td>
                      </tr>

                      {/* Workers Total */}
                      <tr className="!bg-[#fbcfa5] text-black border-t border-slate-300">
                        <td colSpan={3} className="px-4 py-3 border-r border-slate-300 text-left sticky left-0 z-10 !bg-[#fbcfa5]">Tổng số người (Công thao tác)</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">Người</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">-</td>
                        {weeklyReportData.dayTotals.map((d, i) => (
                          <React.Fragment key={i}>
                            <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">-</td>
                            <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">{d.workers ? Number((d.workers as number).toFixed(2)).toLocaleString() : "-"}</td>
                          </React.Fragment>
                        ))}
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs border-l-2 border-l-slate-300">-</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">-</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">{weeklyReportData.grandTotal.workers ? Number(weeklyReportData.grandTotal.workers.toFixed(2)).toLocaleString() : "-"}</td>
                        <td className="px-2 py-3 text-center font-mono text-xs">-</td>
                      </tr>

                      {/* Productivity Row */}
                      <tr className="!bg-[#fbcfa5] text-black border-t border-slate-300">
                        <td colSpan={3} className="px-4 py-3 border-r border-slate-300 text-left sticky left-0 z-10 !bg-[#fbcfa5]">ĐỊNH MỨC NĂNG SUẤT</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">Cái</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">9.03</td>
                        {weeklyReportData.dayTotals.map((d, i) => {
                          const dots = d.workers > 0 ? (d.actualEq / d.workers) : 0;
                          return (
                            <React.Fragment key={i}>
                              <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">-</td>
                              <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs font-black">
                                {dots > 0 ? dots.toFixed(2) : "-"}
                              </td>
                            </React.Fragment>
                          );
                        })}
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs border-l-2 border-l-slate-300">-</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs">-</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs font-black">
                          {/* Use weekly calculation logic */}
                          {(() => {
                            const totalMandays = weeklyReportData.grandTotal.workers;
                            const avgDots = totalMandays > 0 ? (weeklyReportData.grandTotal.actualEq / totalMandays) : 0;
                            return avgDots > 0 ? avgDots.toFixed(2) : "-";
                          })()}
                        </td>
                        <td className="px-2 py-3 text-center font-mono text-xs">-</td>
                      </tr>

                      {/* Productivity Percent Row */}
                      <tr className="!bg-[#a4c2f4] text-black border-t border-slate-300">
                        <td colSpan={3} className="px-4 py-3 border-r border-slate-300 text-left sticky left-0 z-10 !bg-[#a4c2f4]">Hiệu suất NSLĐ (%)</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !bg-[#a4c2f4]">%</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !bg-[#a4c2f4]">100%</td>
                        {weeklyReportData.dayTotals.map((d, i) => {
                          const dots = d.workers > 0 ? (d.actualEq / (d.workers as number)) : 0;
                          const percent = (dots / 9.03) * 100;
                          return (
                            <React.Fragment key={i}>
                              <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !bg-[#a4c2f4]">-</td>
                              <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs font-bold !bg-[#a4c2f4]">
                                {dots > 0 ? `${percent.toFixed(1)}%` : "-"}
                              </td>
                            </React.Fragment>
                          );
                        })}
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs border-l-2 border-l-slate-300 !bg-[#a4c2f4]">-</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs !bg-[#a4c2f4]">-</td>
                        <td className="px-2 py-3 border-r border-slate-300 text-center font-mono text-xs font-bold !bg-[#a4c2f4]">
                          {(() => {
                            const totalMandays = weeklyReportData.grandTotal.workers;
                            const avgDots = totalMandays > 0 ? (weeklyReportData.grandTotal.actualEq / totalMandays) : 0;
                            const avgPercent = (avgDots / 9.03) * 100;
                            return avgDots > 0 ? `${avgPercent.toFixed(1)}%` : "-";
                          })()}
                        </td>
                        <td className="px-2 py-3 text-center font-mono text-xs !bg-[#a4c2f4]">-</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Bottom Summary & Charts Section */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Weekly Summary Card */}
                <div className="bg-slate-900/40 p-6 rounded-xl border border-slate-800 flex flex-col justify-between shadow-lg">
                  <div className="space-y-4">
                    <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-rose-500" />
                      TỔNG KẾT TUẦN W{selectedReportWeek}
                    </h3>
                    
                    <div className="grid grid-cols-3 gap-4 pt-2">
                      <div className="text-center p-3 bg-slate-950/50 rounded-lg border border-slate-800">
                        <span className="block text-[10px] text-slate-500 font-mono uppercase mb-1">KH (Tuần)</span>
                        <span className="text-xl font-black text-white font-mono">{weeklyReportData.grandTotal.planEq > 0 ? Math.round(weeklyReportData.grandTotal.planEq).toLocaleString() : "0"}</span>
                      </div>
                      <div className="text-center p-3 bg-slate-950/50 rounded-lg border border-slate-800">
                        <span className="block text-[10px] text-slate-500 font-mono uppercase mb-1">TH (Tuần)</span>
                        <span className="text-xl font-black text-emerald-400 font-mono">{weeklyReportData.grandTotal.actualEq > 0 ? Math.round(weeklyReportData.grandTotal.actualEq).toLocaleString() : "0"}</span>
                      </div>
                      <div className="text-center p-3 bg-slate-950/50 rounded-lg border border-slate-800">
                        <span className="block text-[10px] text-slate-500 font-mono uppercase mb-1">Tỉ lệ (%)</span>
                        <span className={`text-xl font-black font-mono ${weeklyReportData.grandTotal.actualEq >= weeklyReportData.grandTotal.planEq ? "text-emerald-400" : "text-rose-500"}`}>
                          {weeklyReportData.grandTotal.planEq > 0 ? `${(weeklyReportData.grandTotal.actualEq / weeklyReportData.grandTotal.planEq * 100).toFixed(1)}%` : "0%"}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 bg-slate-950/60 rounded-lg border border-slate-800/80 space-y-1.5 text-xs">
                      <div className="flex justify-between items-center text-slate-400">
                        <span>Lũy kế tháng {weeklyReportData.reportYm?.split("-")[1] || ""} đến W{selectedReportWeek}:</span>
                        <span className="font-mono font-bold text-slate-200">
                          {((weeklyReportData.grandTotal.priorActual || 0) + (weeklyReportData.grandTotal.actual || 0)).toLocaleString()} / {((weeklyReportData.grandTotal.priorPlan || 0) + (weeklyReportData.grandTotal.plan || 0)).toLocaleString()} cái
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-slate-400">
                        <span>Chênh lệch lũy kế:</span>
                        {(() => {
                          const cumDiff = weeklyReportData.grandTotal.cumulativeDiff || 0;
                          return (
                            <span className={`font-mono font-black ${cumDiff < 0 ? "text-rose-400" : "text-emerald-400"}`}>
                              {cumDiff < 0 ? `Nợ (${Math.abs(cumDiff).toLocaleString()}) cái` : cumDiff === 0 ? "0 cái (Cân bằng)" : `Vượt +${cumDiff.toLocaleString()} cái`}
                            </span>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="pt-2 space-y-2 text-xs">
                      <div className="flex justify-between items-center text-slate-400">
                        <span>Trạng thái lũy kế tuần:</span>
                        {(() => {
                          const data = weeklyReportData as any;
                          const isCumulativeAchieved = data.cumulativeActualEq >= data.cumulativePlanEq && data.cumulativePlanEq > 0;
                          const status = isCumulativeAchieved ? "ĐẠT KẾ HOẠCH" : "CHƯA ĐẠT KẾ HOẠCH";
                          const color = isCumulativeAchieved ? "bg-emerald-500/20 text-emerald-400" : "bg-rose-500/20 text-rose-500";
                          
                          return (
                            <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${color}`}>
                              {status}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="flex justify-between items-center text-slate-400">
                        <span>NSLĐ Trung bình:</span>
                        <div className="text-right">
                          <span className={`text-xl font-black font-mono block ${((weeklyReportData.grandTotal.actualEq / (weeklyReportData.grandTotal.workers || 1)) / 9.03 * 100) >= 100 ? "text-emerald-400" : "text-amber-400"}`}>
                            {(() => {
                              const totalMandays = weeklyReportData.grandTotal.workers;
                              const avgDots = totalMandays > 0 ? (weeklyReportData.grandTotal.actualEq / totalMandays) : 0;
                              const avgPercent = (avgDots / 9.03) * 100;
                              return `${avgPercent.toFixed(1)}%`;
                            })()}
                          </span>
                          <span className="text-white/60 font-bold font-mono text-[10px]">
                            {(() => {
                              const totalMandays = weeklyReportData.grandTotal.workers;
                              const avgDots = totalMandays > 0 ? (weeklyReportData.grandTotal.actualEq / totalMandays) : 0;
                              return `${avgDots.toFixed(2)} Cái / Định mức 9.03`;
                            })()}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  <div className="mt-6 pt-6 border-t border-slate-800/60">
                    <div className="flex items-center gap-3 p-3 bg-rose-500/5 rounded-lg border border-rose-500/10 text-[11px] text-rose-200/70 leading-relaxed">
                      <Info className="w-4 h-4 text-rose-500 shrink-0" />
                      Số liệu được tổng hợp từ nhật ký sản xuất hằng ngày và kế hoạch tháng đã thiết lập.
                    </div>
                  </div>
                </div>

                {/* Chart Card */}
                <div className="lg:col-span-2 bg-slate-900/40 p-6 rounded-xl border border-slate-800 shadow-lg">
                  <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest flex items-center justify-between mb-6">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-emerald-500" />
                      BIỂU ĐỒ NĂNG SUẤT VÀ SẢN LƯỢNG {filterDivision === "ALL" ? "PHÂN XƯỞNG" : filterDivision}
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-slate-700"></div>
                        <span className="text-[10px] font-mono">KH (Quy đổi)</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-rose-500"></div>
                        <span className="text-[10px] font-mono">TH (Thực tế)</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-emerald-500"></div>
                        <span className="text-[10px] font-mono">NSLĐ (%)</span>
                      </div>
                    </div>
                  </h3>
                  
                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={weeklyReportData.dayTotals.map((d, i) => ({
                        name: weeklyReportData.weekObj?.days[i].dayNum + "/" + weeklyReportData.weekObj?.days[i].monthNum,
                        kh: Math.round(d.planEq),
                        tt: Math.round(d.actualEq),
                        prod: d.workers > 0 ? Number(((d.actualEq / (d.workers as number)) / 9.03 * 100).toFixed(1)) : 0
                      }))} margin={{ top: 30, right: 10, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                        <XAxis 
                          dataKey="name" 
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 700 }}
                          dy={10}
                        />
                        <YAxis 
                          yAxisId="left"
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 'bold' }}
                        />
                        <YAxis 
                          yAxisId="right"
                          orientation="right"
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fill: '#10b981', fontSize: 11, fontWeight: 'bold' }}
                          domain={[0, 160]}
                          unit="%"
                        />
                        <Tooltip 
                          contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '8px', padding: '12px' }}
                          itemStyle={{ fontSize: '11px', fontWeight: 'bold' }}
                          labelStyle={{ color: '#94a3b8', marginBottom: '8px', fontSize: '12px' }}
                        />
                        <ReferenceLine yAxisId="right" y={100} stroke="#475569" strokeWidth={1} strokeDasharray="3 3" label={{ position: 'right', value: '100%', fill: '#94a3b8', fontSize: 11, fontWeight: 'bold' }} />
                        
                        <Bar yAxisId="left" dataKey="kh" fill="#3b82f6" radius={[2, 2, 0, 0]} name="Kế hoạch (QĐ)" barSize={20}>
                          <LabelList dataKey="kh" position="top" fill="#3b82f6" fontSize={10} fontWeight="bold" offset={5} formatter={(val: any) => Number(val) > 0 ? Number(val).toLocaleString() : ""} />
                        </Bar>
                        <Bar yAxisId="left" dataKey="tt" fill="#ef4444" radius={[2, 2, 0, 0]} name="Thực tế (QĐ)" barSize={20}>
                          <LabelList dataKey="tt" position="top" fill="#ef4444" fontSize={10} fontWeight="bold" offset={5} formatter={(val: any) => Number(val) > 0 ? Number(val).toLocaleString() : ""} />
                        </Bar>
                        
                        <Line yAxisId="right" type="monotone" dataKey="prod" stroke="#10b981" strokeWidth={3} dot={{ r: 4, fill: '#10b981', strokeWidth: 2, stroke: '#0f172a' }} name="NSLĐ (%)">
                          <LabelList dataKey="prod" position="top" fill="#ef4444" fontSize={18} fontWeight="900" offset={25} formatter={(val: any) => Number(val) > 0 ? `${val}%` : ""} />
                        </Line>
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </motion.div>
  );
};
