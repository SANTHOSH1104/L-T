import React, { useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  UploadCloud,
  Download,
  Search,
  CheckCircle2,
  Users,
  ClipboardList,
  RotateCcw,
  CalendarDays,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { AttendanceRecord, EmployeeSummary, ShiftConfig } from '../types/attendance';
import { readExcelFile } from '../utils/excelParser';
import { exportDirectSheetToExcel, processDirectSheet } from '../utils/directSheetCalculator';
import { Button } from './common';

interface DirectSheetTabProps {
  config: ShiftConfig;
}

export const DirectSheetTab: React.FC<DirectSheetTabProps> = ({ config }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [summaries, setSummaries] = useState<EmployeeSummary[]>([]);
  const [activeView, setActiveView] = useState<'summary' | 'logs'>('summary');
  const [searchTerm, setSearchTerm] = useState('');
  const [logsPage, setLogsPage] = useState(1);
  const LOGS_PAGE_SIZE = 100;

  const handleFileSelected = async (file: File) => {
    setErrorMsg(null);
    setIsProcessing(true);
    setFileName(file.name);
    try {
      const parsed = await readExcelFile(file);
      if (!parsed.rawRows || parsed.rawRows.length === 0) {
        throw new Error('No attendance rows found in the uploaded file.');
      }
      const result = processDirectSheet(parsed.rawRows, parsed.detectedMapping, config);
      setRecords(result.records);
      setSummaries(result.summaries);
      setLogsPage(1);
      setActiveView('summary');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to parse Excel sheet. Please check the file format.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setFileName('');
    setRecords([]);
    setSummaries([]);
    setSearchTerm('');
    setErrorMsg(null);
    setLogsPage(1);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const filteredSummaries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return summaries;
    return summaries.filter(
      s =>
        s.empId.toLowerCase().includes(q) ||
        s.empName.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q)
    );
  }, [summaries, searchTerm]);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      r =>
        r.empId.toLowerCase().includes(q) ||
        r.empName.toLowerCase().includes(q) ||
        r.date.toLowerCase().includes(q) ||
        (r.muster || '').toLowerCase().includes(q) ||
        (r.shift || '').toLowerCase().includes(q)
    );
  }, [records, searchTerm]);

  const totalLogsPages = Math.max(1, Math.ceil(filteredLogs.length / LOGS_PAGE_SIZE));
  const pagedLogs = useMemo(() => {
    const start = (logsPage - 1) * LOGS_PAGE_SIZE;
    return filteredLogs.slice(start, start + LOGS_PAGE_SIZE);
  }, [filteredLogs, logsPage]);

  const stats = useMemo(() => {
    const totalOt = Number(summaries.reduce((a, s) => a + (s.totalOtDuties || 0), 0).toFixed(2));
    const totalHolidays = Number(summaries.reduce((a, s) => a + (s.totalHolidays || 0), 0).toFixed(1));
    return {
      employees: summaries.length,
      rows: records.length,
      totalOt,
      totalHolidays,
    };
  }, [summaries, records]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-lg border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center space-x-2 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Direct Biometric Sheet Processor (Independent Mode)</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Direct Sheet Payroll &amp; Logs
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Upload your full biometric Excel sheet directly — existing <strong className="text-white">Muster, Worktime, Extra, LateCome, EarlyGo &amp; LateGo</strong> values are preserved as-is to compute OT Duty, On Duty, Sunday, Holiday, Day Total &amp; Payroll Summary.
            </p>
          </div>

          {records.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                icon={<RotateCcw className="w-4 h-4" />}
                onClick={handleReset}
              >
                New File
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Download className="w-4 h-4" />}
                onClick={() => exportDirectSheetToExcel(records, summaries, config.companyName)}
              >
                Download Excel (.xlsx)
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Upload Dropzone (shown when no data loaded yet) */}
      {records.length === 0 && (
        <div className="bg-white rounded-2xl border-2 border-dashed border-indigo-200 hover:border-indigo-400 transition-colors p-10 text-center shadow-xs">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelected(f);
            }}
          />

          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
            <UploadCloud className="w-8 h-8" />
          </div>

          <h3 className="text-lg font-bold text-slate-800">
            Upload Biometric Full Sheet (.xlsx / .xls / .csv)
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-lg mx-auto">
            Required columns: <span className="font-mono text-slate-700">Emp Code, Employee Name, Shift, Punch Date, IN Time, OUT Time, Muster, Worktime, Extra</span>.
            Processed completely in-browser without affecting existing database records.
          </p>

          <div className="mt-6">
            <Button
              variant="primary"
              size="md"
              icon={<FileSpreadsheet className="w-4 h-4" />}
              isLoading={isProcessing}
              onClick={() => fileInputRef.current?.click()}
            >
              {isProcessing ? 'Processing Sheet...' : 'Select Biometric Excel File'}
            </Button>
          </div>

          {errorMsg && (
            <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>
      )}

      {/* Results Area */}
      {records.length > 0 && (
        <>
          {/* Quick Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Loaded File</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="mt-1.5 font-bold text-slate-800 text-sm truncate" title={fileName}>
                {fileName}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total Employees</span>
                <Users className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900 font-mono">
                {stats.employees}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total Punch Rows</span>
                <ClipboardList className="w-4 h-4 text-blue-500" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900 font-mono">
                {stats.rows.toLocaleString()}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total OT Duties / Paid Holidays</span>
                <Clock className="w-4 h-4 text-purple-500" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-purple-700 font-mono">
                {stats.totalOt} <span className="text-xs font-semibold text-teal-700">/ {stats.totalHolidays} Hol</span>
              </div>
            </div>
          </div>

          {/* Sub-Tabs & Search */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveView('summary')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeView === 'summary'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Payroll Summary ({filteredSummaries.length})</span>
              </button>
              <button
                onClick={() => setActiveView('logs')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeView === 'logs'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Daily Punch Logs ({filteredLogs.length.toLocaleString()})</span>
              </button>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setLogsPage(1);
                }}
                placeholder="Search emp code, name, date, muster..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>
          </div>

          {/* View 1: Payroll Summary Table */}
          {activeView === 'summary' && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                    <tr>
                      <th className="py-3 px-2 text-center">S.No</th>
                      <th className="py-3 px-3">Emp Code</th>
                      <th className="py-3 px-4 sticky left-0 bg-slate-50 z-20 border-r border-slate-200 min-w-[160px]">
                        Employee Name
                      </th>
                      <th className="py-3 px-3">Department</th>
                      <th className="py-3 px-2 text-center">Working day</th>
                      <th className="py-3 px-2 text-center text-emerald-700">Present</th>
                      <th className="py-3 px-2 text-center text-purple-700">OT</th>
                      <th className="py-3 px-2 text-center text-rose-600">Absent</th>
                      <th className="py-3 px-2 text-center text-indigo-600">sunday/off</th>
                      <th className="py-3 px-2 text-center text-teal-700">Holiday</th>
                      <th className="py-3 px-2 text-center text-amber-700 bg-amber-50/40">compooff</th>
                      <th className="py-3 px-2 text-center text-emerald-800 bg-emerald-50/40">total work paid</th>
                      <th className="py-3 px-2 text-center text-purple-900 bg-purple-50/50">OT paid</th>
                      <th className="py-3 px-2 text-center text-teal-800 bg-teal-50/40">Comp-Off (Next Month)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSummaries.map((s, idx) => (
                      <tr key={s.empId} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-2 text-center font-mono text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-700">{s.empId}</td>
                        <td className="py-2.5 px-4 sticky left-0 bg-white z-10 border-r border-slate-100 font-bold text-slate-800">
                          {s.empName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{s.department}</td>
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-700">
                          {s.monthWorkingDays ?? s.totalDays}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-700">
                          {s.actualPresentDays ?? s.totalOnDuty ?? s.presentDays}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-purple-700">
                          {s.totalOtDuties ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-semibold text-rose-600">
                          {s.monthAbsentDays ?? s.absentDays ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-indigo-700">
                          {s.totalSundays || 0}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-teal-700">
                          {s.totalHolidays || 0}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-amber-700 bg-amber-50/30">
                          {s.compOffDays && s.compOffDays > 0 ? `+${s.compOffDays}` : '-'}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-extrabold text-emerald-800 bg-emerald-50/30">
                          {s.finalWorkDays ?? (s.totalOnDuty ?? s.presentDays)}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-purple-900 bg-purple-50/30">
                          {s.paidOtDuties ?? (s.totalOtDuties ?? 0)}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-teal-800 bg-teal-50/30">
                          {s.compOffNextMonth && s.compOffNextMonth > 0 ? `+${s.compOffNextMonth}` : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* View 2: Daily Punch Logs Table */}
          {activeView === 'logs' && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                    <tr>
                      <th className="py-3 px-2 text-center">S.No</th>
                      <th className="py-3 px-3">Emp Code</th>
                      <th className="py-3 px-3">Employee Name</th>
                      <th className="py-3 px-2">Dept</th>
                      <th className="py-3 px-2">Shift</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-2 text-center">IN</th>
                      <th className="py-3 px-2 text-center">OUT</th>
                      <th className="py-3 px-2 text-center">Muster</th>
                      <th className="py-3 px-2 text-center">Worktime</th>
                      <th className="py-3 px-2 text-center">Extra</th>
                      <th className="py-3 px-2 text-center">OT (h)</th>
                      <th className="py-3 px-2 text-center">LateCome</th>
                      <th className="py-3 px-2 text-center">EarlyGo</th>
                      <th className="py-3 px-2 text-center">LateGo</th>
                      <th className="py-3 px-2 text-center text-purple-700">OT Duty</th>
                      <th className="py-3 px-2 text-center text-emerald-700">On Duty</th>
                      <th className="py-3 px-2 text-center text-indigo-600">Sunday</th>
                      <th className="py-3 px-2 text-center text-teal-700">Holiday</th>
                      <th className="py-3 px-2 text-center font-bold">Day Total</th>
                      <th className="py-3 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                    {pagedLogs.map((r, idx) => (
                      <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2 px-2 text-center text-slate-400">
                          {(logsPage - 1) * LOGS_PAGE_SIZE + idx + 1}
                        </td>
                        <td className="py-2 px-3 text-slate-700">{r.empId}</td>
                        <td className="py-2 px-3 font-sans font-semibold text-slate-800">{r.empName}</td>
                        <td className="py-2 px-2 font-sans text-slate-600">{r.department}</td>
                        <td className="py-2 px-2">{r.shift}</td>
                        <td className="py-2 px-3">{r.date}</td>
                        <td className="py-2 px-2 text-center">{r.inTime}</td>
                        <td className="py-2 px-2 text-center">{r.outTime}</td>
                        <td className="py-2 px-2 text-center font-bold">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] ${
                              r.muster === 'PP' || r.muster === 'HP'
                                ? 'bg-emerald-100 text-emerald-800'
                                : r.muster === 'PA' || r.muster === 'AP'
                                ? 'bg-amber-100 text-amber-800'
                                : r.muster === 'WW' || r.muster === 'HL'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {r.muster}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-center">{r.worktime || '-'}</td>
                        <td className="py-2 px-2 text-center">{r.extraTime || '-'}</td>
                        <td className="py-2 px-2 text-center font-bold text-purple-700">{r.overtimeHours ?? 0}</td>
                        <td className="py-2 px-2 text-center text-rose-600">{r.lateCome || '-'}</td>
                        <td className="py-2 px-2 text-center text-amber-600">{r.earlyGo || '-'}</td>
                        <td className="py-2 px-2 text-center text-blue-600">{r.lateGo || '-'}</td>
                        <td className="py-2 px-2 text-center font-bold text-purple-700">{r.otDuty ?? 0}</td>
                        <td className="py-2 px-2 text-center font-bold text-emerald-700">{r.onDuty ?? 0}</td>
                        <td className="py-2 px-2 text-center text-indigo-700">{r.sunday ?? 0}</td>
                        <td className="py-2 px-2 text-center text-teal-700">{r.holiday ?? 0}</td>
                        <td className="py-2 px-2 text-center font-extrabold text-slate-900">{r.dayTotal ?? 0}</td>
                        <td className="py-2 px-3 font-sans text-[11px]">{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalLogsPages > 1 && (
                <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    Page <strong>{logsPage}</strong> of <strong>{totalLogsPages}</strong> ({filteredLogs.length.toLocaleString()} rows)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={logsPage <= 1}
                      onClick={() => setLogsPage(p => Math.max(1, p - 1))}
                    >
                      Prev
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={logsPage >= totalLogsPages}
                      onClick={() => setLogsPage(p => Math.min(totalLogsPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
