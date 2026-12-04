import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { AttendanceRecord, AttendanceStatus, ColumnMapping, EmployeeSummary, ShiftConfig } from '../types/attendance';
import {
  applyHolidaySandwichRule,
  formatMinutesToTime,
  generateEmployeeSummaries,
  isSundayDate,
  parseDateString,
  parseTimeToMinutes,
} from './calculator';

/**
 * Parses an Overtime cell value (e.g. "4", "04:00", "2.5") into hours.
 */
function parseRawOvertimeHours(raw: string): number {
  if (!raw || raw === '-' || raw.toLowerCase() === 'nil') return 0;
  if (raw.includes(':')) {
    const mins = parseTimeToMinutes(raw);
    return mins ? Math.floor((mins + 4) / 60) : 0;
  }
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}

/**
 * Processes a single row from the full biometric Excel sheet WITHOUT recalculating
 * Muster, Worktime, Extra, LateCome, EarlyGo, or LateGo — trusting the sheet values
 * and computing only OT, OT Duty, On Duty, Sunday, Holiday, Day Total, and Status.
 */
export function processDirectSheetRow(
  row: Record<string, unknown>,
  idx: number,
  mapping: ColumnMapping,
  config: ShiftConfig
): AttendanceRecord {
  const id = `direct-${idx + 1}-${Date.now().toString(36)}`;
  const empId = String(row[mapping.empId] || `EMP-${idx + 1}`).trim();
  const empName = String(row[mapping.empName] || 'Unnamed Employee').trim();
  const department = mapping.department ? String(row[mapping.department] || 'TVS & CO').trim() : 'TVS & CO';
  const shift = mapping.shift ? String(row[mapping.shift] || 'KG').trim() : 'KG';
  const date = parseDateString(row[mapping.date]);

  const rawIn = mapping.inTime ? String(row[mapping.inTime] ?? '').trim() : '';
  const rawOut = mapping.outTime ? String(row[mapping.outTime] ?? '').trim() : '';
  const inMinutes = parseTimeToMinutes(rawIn);
  const outMinutes = parseTimeToMinutes(rawOut);

  const formattedIn = inMinutes !== null ? formatMinutesToTime(inMinutes) : '--:--';
  const formattedOut = outMinutes !== null ? formatMinutesToTime(outMinutes) : '--:--';

  const rawMuster = mapping.muster ? String(row[mapping.muster] ?? '').trim().toUpperCase() : '';
  const rawWorktime = mapping.worktime ? String(row[mapping.worktime] ?? '').trim() : '';
  const rawExtra = mapping.extra ? String(row[mapping.extra] ?? '').trim() : '';
  const rawOvertime = mapping.overtime ? String(row[mapping.overtime] ?? '').trim() : '';
  const rawLateCome = mapping.lateCome ? String(row[mapping.lateCome] ?? '').trim() : '';
  const rawEarlyGo = mapping.earlyGo ? String(row[mapping.earlyGo] ?? '').trim() : '';
  const rawLateGo = mapping.lateGo ? String(row[mapping.lateGo] ?? '').trim() : '';

  const isDateSunday = isSundayDate(date) || rawMuster === 'WW' || shift.toUpperCase() === 'WW';
  const companyHoliday = config.holidays?.find(h => h.date === date);
  const isConfiguredHoliday = Boolean(companyHoliday);

  let workedMinutes = 0;
  if (inMinutes !== null && outMinutes !== null) {
    workedMinutes = outMinutes - inMinutes;
    if (workedMinutes < 0) workedMinutes += 24 * 60;
  } else if (rawWorktime) {
    workedMinutes = parseTimeToMinutes(rawWorktime) || 0;
  }
  const totalHours = Number((workedMinutes / 60).toFixed(2));

  let status: AttendanceStatus = 'ABSENT';
  let muster = rawMuster || 'AA';
  let onDuty = 0;
  let sunday = 0;
  let holiday = 0;

  if (isConfiguredHoliday) {
    // Company Holiday: actual sandwich eligibility is finalized by applyHolidaySandwichRule
    if (inMinutes !== null || outMinutes !== null) {
      muster = 'HP';
      status = 'PRESENT';
      holiday = companyHoliday?.isPaid !== false ? 1.0 : 0.0;
    } else {
      muster = 'HL';
      status = 'HOLIDAY';
      holiday = companyHoliday?.isPaid !== false ? 1.0 : 0.0;
    }
  } else if (isDateSunday) {
    muster = 'WW';
    const hasPunch = inMinutes !== null && outMinutes !== null && workedMinutes > 0;
    if (hasPunch) {
      if (rawMuster === 'PP' || workedMinutes >= 450) {
        sunday = 1;
        status = 'PRESENT';
      } else if (rawMuster === 'PA' || rawMuster === 'AP' || workedMinutes >= 210) {
        sunday = 0.5;
        status = 'HALF_DAY';
      } else {
        sunday = 0;
        status = 'ABSENT';
      }
    } else if (rawMuster === 'PP') {
      sunday = 1;
      status = 'PRESENT';
    } else if (rawMuster === 'PA' || rawMuster === 'AP') {
      sunday = 0.5;
      status = 'HALF_DAY';
    } else {
      sunday = 0;
      status = 'WEEKLY_OFF';
    }
    onDuty = 0;
  } else {
    // Weekday: use sheet's Muster directly
    if (rawMuster === 'PP' || rawMuster === 'OD') {
      status = 'PRESENT';
      muster = rawMuster;
      onDuty = 1;
    } else if (rawMuster === 'PA' || rawMuster === 'AP') {
      status = 'HALF_DAY';
      muster = rawMuster;
      onDuty = 0.5;
    } else if (rawMuster === 'HL' || rawMuster === 'HP' || rawMuster === 'PH') {
      status = 'HOLIDAY';
      muster = rawMuster;
      holiday = 1;
    } else if (rawMuster === 'AA' || rawMuster === 'AB') {
      status = 'ABSENT';
      muster = 'AA';
      onDuty = 0;
    } else if (inMinutes !== null && outMinutes !== null) {
      if (workedMinutes >= 450) {
        status = 'PRESENT';
        muster = 'PP';
        onDuty = 1;
      } else if (workedMinutes >= 210) {
        status = 'HALF_DAY';
        muster = 'PA';
        onDuty = 0.5;
      } else {
        status = 'ABSENT';
        muster = 'AA';
        onDuty = 0;
      }
    } else if (inMinutes !== null || outMinutes !== null) {
      status = 'MISSED_PUNCH';
      muster = 'MISSED';
      onDuty = 0;
    }
  }

  // OT calculation directly from sheet's Extra / Overtime column
  const extraMin = parseTimeToMinutes(rawExtra) || 0;
  let overtimeHours = 0;
  let otDuty = 0;

  if (!isDateSunday && status !== 'ABSENT' && status !== 'WEEKLY_OFF') {
    if (extraMin >= 116) {
      overtimeHours = Math.min(8, Math.floor((extraMin + 4) / 60));
      const isNightOtAfter11Pm =
        outMinutes !== null &&
        inMinutes !== null &&
        (outMinutes < inMinutes || outMinutes >= 23 * 60 || inMinutes >= 22 * 60);
      if (isNightOtAfter11Pm && extraMin >= 416 && overtimeHours >= 7) {
        overtimeHours = 8;
      }
    } else if (rawOvertime) {
      overtimeHours = Math.min(8, parseRawOvertimeHours(rawOvertime));
    }

    if (overtimeHours >= 2) {
      otDuty = Number(Math.min(1.0, overtimeHours / 8).toFixed(3));
    }
  }

  const dayTotal = Number((onDuty + otDuty + sunday + holiday).toFixed(3));

  const worktime = rawWorktime || (isDateSunday && sunday === 0 ? '' : rawWorktime);
  const lateComeMin = parseTimeToMinutes(rawLateCome) || 0;
  const earlyGoMin = parseTimeToMinutes(rawEarlyGo) || 0;

  let notes = '';
  if (isDateSunday) {
    if (sunday === 1) notes = 'Sunday Full Duty (WW)';
    else if (sunday === 0.5) notes = 'Sunday Half Duty (WW)';
    else notes = 'Sunday Week Off (WW)';
  } else if (otDuty > 0) {
    notes = `OT Qualified: ${overtimeHours}h (OT Duty ${otDuty})`;
  } else if (status === 'HALF_DAY') {
    notes = 'Half Day (0.5d)';
  } else if (status === 'ABSENT') {
    notes = 'Absent';
  }

  return {
    id,
    empId,
    empName,
    department: department || 'TVS & CO',
    shift,
    date,
    inTime: formattedIn,
    outTime: formattedOut,
    muster,
    worktime,
    extraTime: rawExtra === '-' ? '' : rawExtra,
    overtimeHours,
    lateCome: rawLateCome === '-' ? '' : rawLateCome,
    earlyGo: rawEarlyGo === '-' ? '' : rawEarlyGo,
    lateGo: rawLateGo === '-' ? '' : rawLateGo,
    otDuty,
    totalMinutes: workedMinutes,
    totalHours,
    status,
    isLate: lateComeMin > (config.graceMinutes || 15),
    isEarlyExit: earlyGoMin > 0,
    otMinutes: overtimeHours * 60,
    otHours: overtimeHours,
    onDuty,
    sunday,
    holiday,
    dayTotal,
    notes: notes || undefined,
  };
}

/**
 * Processes all parsed rows from a full biometric Excel sheet and generates
 * both adjusted Daily Records (with Holiday Sandwich Rule) and Employee Summaries.
 */
export function processDirectSheet(
  rawRows: Record<string, unknown>[],
  mapping: ColumnMapping,
  config: ShiftConfig
): { records: AttendanceRecord[]; summaries: EmployeeSummary[] } {
  const initialRecords = rawRows
    .map((row, idx) => processDirectSheetRow(row, idx, mapping, config))
    .filter(r => r.date && r.empId);

  const records = applyHolidaySandwichRule(initialRecords, config.holidays || []);
  const summaries = generateEmployeeSummaries(records, config);
  return { records, summaries };
}

/**
 * Exports 2 sheets (Payroll Summary + Daily Punch Logs) from Direct Sheet processing.
 */
export function exportDirectSheetToExcel(
  records: AttendanceRecord[],
  summaries: EmployeeSummary[],
  companyName = 'TVS & CO'
) {
  const dates = records.map(r => r.date).filter(Boolean).sort();
  const minDate = dates[0] || 'Start';
  const maxDate = dates[dates.length - 1] || 'End';
  const cleanComp = (companyName || 'TVS & CO').replace(/[^a-zA-Z0-9 &]/g, '_').trim();
  const filename = `${cleanComp}_Payroll_Report_${minDate}_to_${maxDate}.xlsx`;

  const workbook = XLSX.utils.book_new();

  const payrollData = summaries.map((s, i) => ({
    'S.No': i + 1,
    'Emp Code': s.empId,
    'Employee Name': s.empName,
    'Department': s.department,
    'Working day': s.monthWorkingDays ?? s.totalDays,
    'Present': s.actualPresentDays ?? s.totalOnDuty ?? s.presentDays,
    'OT': s.totalOtDuties ?? 0,
    'Absent': s.monthAbsentDays ?? s.absentDays ?? 0,
    'sunday/off': s.totalSundays || 0,
    'Holiday': s.totalHolidays || 0,
    'compooff': s.compOffDays ?? 0,
    'total work paid': s.finalWorkDays ?? (s.totalOnDuty ?? s.presentDays),
    'OT paid': s.paidOtDuties ?? (s.totalOtDuties ?? 0),
    'Comp-Off (Next Month)': s.compOffNextMonth ?? 0,
  }));
  const payrollSheet = XLSX.utils.json_to_sheet(payrollData);
  XLSX.utils.book_append_sheet(workbook, payrollSheet, 'Payroll Summary');

  const dailyData = records.map((r, i) => ({
    'S.No': i + 1,
    'Emp Code': r.empId,
    'Employee Name': r.empName,
    'Department': r.department,
    'Shift': r.shift || 'KG',
    'Punch Date': r.date,
    'IN Time': r.inTime,
    'OUT Time': r.outTime,
    'Muster': r.muster || '-',
    'Working time': r.worktime || '-',
    'Extra Time': r.extraTime || '-',
    'Overtime (ht)': r.overtimeHours ?? 0,
    'Late Come': r.lateCome || '-',
    'Early Go': r.earlyGo || '-',
    'Late Go': r.lateGo || '-',
    'OT Duty': r.otDuty ?? 0,
    'On Duty': r.onDuty ?? 0,
    'Sunday': r.sunday ?? 0,
    'Holiday': r.holiday ?? 0,
    'Day Total': r.dayTotal ?? 0,
    'Status': r.status,
  }));
  const dailySheet = XLSX.utils.json_to_sheet(dailyData);
  XLSX.utils.book_append_sheet(workbook, dailySheet, 'Daily Punch Logs');

  const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([excelBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  saveAs(blob, filename);
}
