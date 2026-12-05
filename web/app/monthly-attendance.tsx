'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { api, initials, prettyTime } from '../lib/api';

type AttendanceTotals = {
  presentDays: number;
  absentDays: number;
  lateDays: number;
  earlyCheckoutDays: number;
  completeDays: number;
  incompleteDays: number;
  leaveDays: number;
  holidayDays: number;
  sundayOffDays: number;
  offDays: number;
  specialWorkDays: number;
};

type AttendanceDay = {
  date: string;
  dayNumber: number;
  isSunday: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  scheduled: boolean;
  overrideType: 'WORKING' | 'OFF' | null;
  overrideNote: string | null;
  status: string;
  codes: string[];
  leaveName: string | null;
  attendance: {
    morningIn: string | null;
    morningOut: string | null;
    afternoonIn: string | null;
    afternoonOut: string | null;
    lateMinutes: number;
    earlyLeaveMinutes: number;
    workedMinutes: number;
  } | null;
};

type MonthCalendarDay = {
  date: string;
  dayNumber: number;
  isSunday: boolean;
  holidayName: string | null;
  overrideType: 'WORKING' | 'OFF' | null;
  overrideNote: string | null;
};

type StaffMonth = {
  employee: {
    uuid: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    status: string;
    department: { name: string } | null;
    position: { title: string } | null;
  };
  days: AttendanceDay[];
  totals: AttendanceTotals;
};

type MonthlyReport = {
  month: number;
  year: number;
  asOf: string;
  calendar: MonthCalendarDay[];
  totals: AttendanceTotals;
  employees: StaffMonth[];
};

type Props = { query: string; refreshKey: number };
type OverrideChoice = 'DEFAULT' | 'WORKING' | 'OFF';

const currentMonth = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}`;
};

const moveMonth = (month: string, offset: number) => {
  const date = new Date(`${month}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
};

const dayTitle = (day: AttendanceDay) => {
  const times = day.attendance
    ? `AM ${prettyTime(day.attendance.morningIn ?? undefined)} - ${prettyTime(day.attendance.morningOut ?? undefined)}; PM ${prettyTime(day.attendance.afternoonIn ?? undefined)} - ${prettyTime(day.attendance.afternoonOut ?? undefined)}`
    : '';
  return [day.date, day.holidayName, day.leaveName, times].filter(Boolean).join(' | ');
};
const minutesLabel = (minutes: number) => {
  const total = Math.max(0, Math.floor(minutes || 0));
  return `${Math.floor(total / 60)}h ${total % 60}m`;
};
const exportMonthlyCsv = (report: MonthlyReport, employees: StaffMonth[]) => {
  const headers = ['Employee code','Employee','Department','Position','Date','Status','Morning in','Morning out','Afternoon in','Afternoon out','Worked minutes','Late minutes','Early checkout minutes'];
  const quote = (value: unknown) => `"${String(value ?? '').replaceAll('"','""')}"`;
  const rows = employees.flatMap(({ employee, days }) => days.map(day => [employee.employeeCode, `${employee.firstName} ${employee.lastName}`, employee.department?.name, employee.position?.title, day.date, dayStatusLabel(day), day.attendance?.morningIn ? prettyTime(day.attendance.morningIn) : '', day.attendance?.morningOut ? prettyTime(day.attendance.morningOut) : '', day.attendance?.afternoonIn ? prettyTime(day.attendance.afternoonIn) : '', day.attendance?.afternoonOut ? prettyTime(day.attendance.afternoonOut) : '', day.attendance?.workedMinutes ?? 0, day.attendance?.lateMinutes ?? 0, day.attendance?.earlyLeaveMinutes ?? 0]));
  const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(quote).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = `monthly-attendance-${report.year}-${String(report.month).padStart(2,'0')}.csv`; link.click(); URL.revokeObjectURL(url);
};
const dayStatusLabel = (day: AttendanceDay) => day.codes.map(code => {
  if (code === 'P') return 'Present';
  if (code === 'A') return 'Absent';
  if (code === 'L') return `Late ${minutesLabel(day.attendance?.lateMinutes ?? 0)}`;
  if (code === 'E') return `Early checkout ${minutesLabel(day.attendance?.earlyLeaveMinutes ?? 0)}`;
  if (code === 'C') return 'Complete';
  if (code === 'I') return 'Incomplete punches';
  if (code === 'LV') return day.leaveName || 'Approved leave';
  if (code === 'H') return day.holidayName || 'Holiday';
  if (code === 'SUN') return 'Sunday off';
  if (code === 'NE') return 'Not employed';
  if (code === 'OFF') return 'Scheduled day off';
  return 'Future';
}).join(' · ');
const punchTimes = (first: string | null, second: string | null) =>
  [first, second].map(value => value ? prettyTime(value) : '—').join(' / ');

const totalFields: { key: keyof AttendanceTotals; label: string }[] = [
  { key: 'presentDays', label: 'P Present' },
  { key: 'absentDays', label: 'A Absent' },
  { key: 'lateDays', label: 'L Late' },
  { key: 'earlyCheckoutDays', label: 'E Early out' },
  { key: 'completeDays', label: 'C Complete' },
  { key: 'incompleteDays', label: 'I Incomplete' },
];

export default function MonthlyAttendance({ query, refreshKey }: Props) {
  const [month, setMonth] = useState(currentMonth);
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [overrideChoice, setOverrideChoice] = useState<OverrideChoice>('DEFAULT');
  const [overrideNote, setOverrideNote] = useState('');
  const [staffPage, setStaffPage] = useState(1);
  const [staffPageSize, setStaffPageSize] = useState(10);
  const [selectedAttendanceDay, setSelectedAttendanceDay] = useState<{ employeeUuid: string; date: string } | null>(null);

  const load = useCallback(async () => {
    const [year, monthNumber] = month.split('-');
    setLoading(true);
    setError('');
    try {
      const result = await api<MonthlyReport>(`/reports/monthly-attendance-summary?month=${Number(monthNumber)}&year=${year}`);
      setReport(result);
      setSelectedDate(current => result.calendar.some(day => day.date === current) ? current : '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load monthly attendance.');
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const filteredStaff = useMemo(() => {
    const search = query.trim().toLowerCase();
    return (report?.employees ?? []).filter(({ employee }) =>
      `${employee.firstName} ${employee.lastName} ${employee.employeeCode} ${employee.department?.name ?? ''}`.toLowerCase().includes(search),
    );
  }, [query, report]);
  const staffPageCount = Math.max(1, Math.ceil(filteredStaff.length / staffPageSize));
  const currentStaffPage = Math.min(staffPage, staffPageCount);
  const pagedStaff = filteredStaff.slice((currentStaffPage - 1) * staffPageSize, currentStaffPage * staffPageSize);

  const totals = useMemo(() => filteredStaff.reduce((sum, staff) => {
    for (const key of Object.keys(sum) as (keyof AttendanceTotals)[]) sum[key] += staff.totals[key];
    return sum;
  }, { presentDays: 0, absentDays: 0, lateDays: 0, earlyCheckoutDays: 0, completeDays: 0, incompleteDays: 0, leaveDays: 0, holidayDays: 0, sundayOffDays: 0, offDays: 0, specialWorkDays: 0 }), [filteredStaff]);

  const selectedCalendarDay = report?.calendar.find(day => day.date === selectedDate);
  const hasOverrideChange = !!selectedCalendarDay && (
    overrideChoice !== (selectedCalendarDay.overrideType ?? 'DEFAULT')
    || (overrideChoice !== 'DEFAULT' && overrideNote.trim() !== (selectedCalendarDay.overrideNote ?? ''))
  );
  const firstDayOffset = report ? (new Date(`${report.year}-${String(report.month).padStart(2, '0')}-01T00:00:00.000Z`).getUTCDay() + 6) % 7 : 0;
  const monthLabel = new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const isCurrentOrPastMonth = month <= currentMonth();

  useEffect(() => {
    setStaffPage(1);
  }, [month, query, staffPageSize]);

  const chooseCalendarDay = (day: MonthCalendarDay) => {
    setSelectedDate(day.date);
    setOverrideChoice(day.overrideType ?? 'DEFAULT');
    setOverrideNote(day.overrideNote ?? '');
  };

  const saveOverride = async () => {
    if (!selectedDate || !selectedCalendarDay) return;
    setSaving(true);
    setError('');
    try {
      if (overrideChoice === 'DEFAULT') {
        await api(`/admin/attendance-day-overrides/${selectedDate}`, { method: 'DELETE' });
      } else {
        await api(`/admin/attendance-day-overrides/${selectedDate}`, {
          method: 'PUT',
          body: JSON.stringify({ type: overrideChoice, note: overrideNote.trim() || undefined }),
        });
      }
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this calendar date.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="monthly-report">
      {error && <div className="error">{error}</div>}
      <section className="card">
        <div className="card-head monthly-controls">
          <div>
            <h2>Staff attendance by month</h2>
            <div className="sub">P = present, A = absent, L = late (minutes shown), E = early checkout, C = complete punches, I = checked in with punches missing, H = holiday.</div>
          </div>
          <div className="toolbar">
            {report && <button className="btn-subtle" disabled={loading || !filteredStaff.length} onClick={() => exportMonthlyCsv(report, filteredStaff)}><Download size={13}/> Export CSV</button>}
            <button className="btn-subtle" aria-label="Previous month" onClick={() => setMonth(value => moveMonth(value, -1))}>Previous</button>
            <input aria-label="Report month" className="month-input" type="month" max={currentMonth()} value={month} onChange={event => setMonth(event.target.value)} />
            <button className="btn-subtle" aria-label="Next month" disabled={month >= currentMonth()} onClick={() => setMonth(value => moveMonth(value, 1))}>Next</button>
          </div>
        </div>
        <div className="card-body">
          <div className="month-report-title">{monthLabel}{report && <span>Through {report.asOf}</span>}</div>
          <div className="grid metrics monthly-metrics">
            {totalFields.map(field => <div className="monthly-total" key={field.key}><span>{field.label}</span><b>{totals[field.key]}</b></div>)}
          </div>
          {!loading && filteredStaff.length > 0 && <div className="monthly-pagination"><span>Showing {(currentStaffPage - 1) * staffPageSize + 1}–{Math.min(currentStaffPage * staffPageSize, filteredStaff.length)} of {filteredStaff.length} employees</span><div><label>Rows<select value={staffPageSize} onChange={event => setStaffPageSize(Number(event.target.value))}>{[5, 10, 15, 20, 25, 50, 100].map(size => <option key={size} value={size}>{size}</option>)}</select></label><button className="btn-subtle" disabled={currentStaffPage <= 1} onClick={() => setStaffPage(currentStaffPage - 1)}>Previous</button><span>Page {currentStaffPage} of {staffPageCount}</span><button className="btn-subtle" disabled={currentStaffPage >= staffPageCount} onClick={() => setStaffPage(currentStaffPage + 1)}>Next</button></div></div>}
          {loading && <div className="empty">Loading attendance report...</div>}
          {!loading && filteredStaff.length === 0 && <div className="empty">No staff match this search for the selected month.</div>}
          {!loading && pagedStaff.map(({ employee, days, totals: staffTotals }) => (
            <article className="staff-month-card" key={employee.uuid}>
              <div className="staff-month-head">
                <div className="staff-month-person">
                  <span className="small-avatar">{initials(employee.firstName, employee.lastName)}</span>
                  <div><b>{employee.firstName} {employee.lastName}</b><small>{employee.employeeCode} · {employee.position?.title ?? 'No position'} · {employee.department?.name ?? 'No department'}</small></div>
                </div>
                <div className="staff-month-totals">{totalFields.map(field => <span key={field.key}><b>{field.key === 'presentDays' ? 'P' : field.key === 'absentDays' ? 'A' : field.key === 'lateDays' ? 'L' : field.key === 'earlyCheckoutDays' ? 'E' : field.key === 'completeDays' ? 'C' : 'I'}</b> {staffTotals[field.key]}</span>)}</div>
              </div>
              <div className="staff-day-grid">
                {days.map(day => (
                  <button type="button" className={`staff-day ${day.status.toLowerCase()} ${selectedAttendanceDay?.employeeUuid === employee.uuid && selectedAttendanceDay.date === day.date ? 'selected' : ''}`} key={day.date} title={`${day.date} · ${dayStatusLabel(day)}${dayTitle(day) ? ` · ${dayTitle(day)}` : ''}`} aria-label={`${employee.firstName} ${employee.lastName}, ${day.date}: ${dayStatusLabel(day)}. Click for punch details.`} onClick={() => setSelectedAttendanceDay(current => current?.employeeUuid === employee.uuid && current.date === day.date ? null : { employeeUuid: employee.uuid, date: day.date })}>
                    <b>{day.dayNumber}</b>
                    <span className="day-codes">{day.codes.join(' ')}</span>
                    {day.attendance && <small>{prettyTime(day.attendance.morningIn || day.attendance.afternoonIn || undefined)}</small>}
                  </button>
                ))}
              </div>
              {selectedAttendanceDay?.employeeUuid === employee.uuid && (() => {
                const day = days.find(item => item.date === selectedAttendanceDay.date);
                if (!day) return null;
                return <div className="monthly-selected-day"><div><b>{day.date}</b><span>{dayStatusLabel(day)}</span></div><div><span>AM in / out <b>{punchTimes(day.attendance?.morningIn ?? null, day.attendance?.morningOut ?? null)}</b></span><span>PM in / out <b>{punchTimes(day.attendance?.afternoonIn ?? null, day.attendance?.afternoonOut ?? null)}</b></span><span>Worked <b>{day.attendance ? minutesLabel(day.attendance.workedMinutes) : '—'}</b></span><span>Late <b>{day.attendance?.lateMinutes ? minutesLabel(day.attendance.lateMinutes) : '—'}</b></span><span>Early checkout <b>{day.attendance?.earlyLeaveMinutes ? minutesLabel(day.attendance.earlyLeaveMinutes) : '—'}</b></span></div></div>;
              })()}
              <details className="staff-more">
                <summary>View daily details ({days.length} days) · {staffTotals.incompleteDays} incomplete · {staffTotals.leaveDays} leave · {staffTotals.sundayOffDays} Sundays off · {staffTotals.holidayDays} holidays · {staffTotals.specialWorkDays} special workdays</summary>
                <div className="table-wrap monthly-day-table-wrap"><table className="table"><thead><tr><th>Date</th><th>Status</th><th>Check-in AM / PM</th><th>Check-out AM / PM</th><th>Worked</th><th>Late</th><th>Early checkout</th></tr></thead><tbody>{days.map(day=><tr key={day.date}><td>{day.date}</td><td>{dayStatusLabel(day)}</td><td>{punchTimes(day.attendance?.morningIn ?? null,day.attendance?.afternoonIn ?? null)}</td><td>{punchTimes(day.attendance?.morningOut ?? null,day.attendance?.afternoonOut ?? null)}</td><td>{day.attendance?minutesLabel(day.attendance.workedMinutes):'—'}</td><td>{day.attendance&&day.attendance.lateMinutes>0?minutesLabel(day.attendance.lateMinutes):'—'}</td><td>{day.attendance&&day.attendance.earlyLeaveMinutes>0?minutesLabel(day.attendance.earlyLeaveMinutes):'—'}</td></tr>)}</tbody></table></div>
                <div className="staff-more-grid">
                  <span>Incomplete punches <b>{staffTotals.incompleteDays}</b></span>
                  <span>Approved leave <b>{staffTotals.leaveDays}</b></span>
                  <span>Sunday days off <b>{staffTotals.sundayOffDays}</b></span>
                  <span>Holiday/festival dates <b>{staffTotals.holidayDays}</b></span>
                  <span>Other off-schedule days <b>{staffTotals.offDays}</b></span>
                  <span>Worked special dates <b>{staffTotals.specialWorkDays}</b></span>
                </div>
                <div className="staff-special-dates">
                  {days.filter(day => day.isSunday || day.isHoliday || day.overrideType || day.status === 'OFF').map(day => (
                    <span key={day.date} title={dayTitle(day)}>{day.date.slice(8)} {day.holidayName || day.overrideNote || (day.isSunday ? 'Sunday' : day.status)}</span>
                  ))}
                </div>
              </details>
            </article>
          ))}
        </div>
      </section>

      <section className="card calendar-admin-card">
        <div className="card-head"><div><h2>Workday and festival calendar</h2><div className="sub">Overrides apply to all staff. Mark a date as a working day or off, or reset it to each staff member&apos;s schedule and holidays.</div></div></div>
        <div className="card-body">
          <div className="month-calendar">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <b className="month-weekday" key={day}>{day}</b>)}
            {Array.from({ length: firstDayOffset }, (_, index) => <span className="calendar-blank" key={`blank-${index}`} />)}
            {report?.calendar.map(day => (
              <button
                type="button"
                key={day.date}
                className={`calendar-date ${day.overrideType?.toLowerCase() ?? ''} ${day.isSunday ? 'sunday' : ''} ${selectedDate === day.date ? 'selected' : ''}`}
                title={[day.date, day.holidayName, day.overrideNote].filter(Boolean).join(' · ')}
                onClick={() => chooseCalendarDay(day)}
              >
                <b>{day.dayNumber}</b>
                <small>{day.overrideType === 'WORKING' ? 'Work' : day.overrideType === 'OFF' ? 'Off' : day.holidayName || (day.isSunday ? 'Sunday' : 'Default')}</small>
              </button>
            ))}
          </div>
          {selectedCalendarDay && (
            <div className="override-editor">
              <div><b>{selectedDate}</b><small>Choose the schedule rule for this date.</small></div>
              <select className="select" value={overrideChoice} onChange={event => setOverrideChoice(event.target.value as OverrideChoice)}>
                <option value="DEFAULT">Follow weekly schedule and holidays</option>
                <option value="WORKING">Working day (allow scheduled scans)</option>
                <option value="OFF">Off day (block scans)</option>
              </select>
              <input aria-label="Festival or date note" maxLength={255} placeholder="Festival / reason (optional)" value={overrideNote} onChange={event => setOverrideNote(event.target.value)} />
              <button className="btn-primary" disabled={saving || !isCurrentOrPastMonth || !hasOverrideChange} onClick={() => void saveOverride()}>{saving ? 'Saving...' : 'Save date'}</button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
