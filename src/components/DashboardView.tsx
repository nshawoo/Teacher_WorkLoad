import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Plus,
  Search,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
} from 'lucide-react';
import type {
  Course,
  CourseAssignment,
  DepartmentThresholds,
  NavSection,
  Teacher,
  TeacherWorkloadSummary,
} from '../types/workload';
import {
  buildTeacherWorkloadSummaries,
  formatHours,
  getCourseCoverageMap,
  roundHours,
} from '../utils/calculations';

interface DashboardViewProps {
  teachers: Teacher[];
  courses: Course[];
  assignments: CourseAssignment[];
  thresholds: DepartmentThresholds;
  onUpdateThresholds: (next: DepartmentThresholds) => void;
  onRemoveAssignment: (assignmentId: string) => void;
  onNavigate: (section: NavSection, preselectedTeacherId?: string) => void;
  onLoadSampleData: () => void;
  onExportSummary: () => void;
}

type SortField = 'contactHours' | 'totalCredits' | 'name' | 'courses';

export const DashboardView: React.FC<DashboardViewProps> = ({
  teachers,
  courses,
  assignments,
  thresholds,
  onUpdateThresholds,
  onRemoveAssignment,
  onNavigate,
  onLoadSampleData,
  onExportSummary,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [designationFilter, setDesignationFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<SortField>('contactHours');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const summaries = useMemo(
    () => buildTeacherWorkloadSummaries(teachers, courses, assignments, thresholds),
    [teachers, courses, assignments, thresholds]
  );

  const coverageMap = useMemo(
    () => getCourseCoverageMap(courses, assignments, teachers),
    [courses, assignments, teachers]
  );

  const designations = useMemo(() => {
    const unique = Array.from(new Set(teachers.map((t) => t.designation).filter(Boolean)));
    return ['All', ...unique];
  }, [teachers]);

  const filteredSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = summaries.filter((s) => {
      if (designationFilter !== 'All' && s.teacher.designation !== designationFilter) {
        return false;
      }
      if (!q) return true;
      if (s.teacher.name.toLowerCase().includes(q)) return true;
      if (s.teacher.designation.toLowerCase().includes(q)) return true;
      return s.assignments.some(
        (a) =>
          a.course.code.toLowerCase().includes(q) ||
          a.course.title.toLowerCase().includes(q) ||
          a.course.batch.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'contactHours') return b.totalContactHours - a.totalContactHours;
      if (sortBy === 'totalCredits') return b.totalCredits - a.totalCredits;
      if (sortBy === 'courses') return b.courseCount - a.courseCount;
      return a.teacher.name.localeCompare(b.teacher.name);
    });
  }, [summaries, searchQuery, designationFilter, sortBy]);

  const totals = useMemo(() => {
    return summaries.reduce(
      (acc, s) => ({
        activeTeachers: acc.activeTeachers + (s.courseCount > 0 ? 1 : 0),
        theoryCredits: roundHours(acc.theoryCredits + s.theoryCredits),
        labCredits: roundHours(acc.labCredits + s.labCredits),
        totalCredits: roundHours(acc.totalCredits + s.totalCredits),
        theoryContact: roundHours(acc.theoryContact + s.theoryContactHours),
        labContact: roundHours(acc.labContact + s.labContactHours),
        totalContact: roundHours(acc.totalContact + s.totalContactHours),
        overloadedCount: acc.overloadedCount + (s.status === 'Overload' ? 1 : 0),
      }),
      {
        activeTeachers: 0,
        theoryCredits: 0,
        labCredits: 0,
        totalCredits: 0,
        theoryContact: 0,
        labContact: 0,
        totalContact: 0,
        overloadedCount: 0,
      }
    );
  }, [summaries]);

  const unassignedCoursesCount = useMemo(() => {
    let count = 0;
    for (const c of courses) {
      if (!coverageMap.get(c.id)?.isFullyAssigned) count++;
    }
    return count;
  }, [courses, coverageMap]);

  const maxBarHours = useMemo(() => {
    const highest = Math.max(
      thresholds.maxContactHours,
      ...summaries.map((s) => s.totalContactHours),
      10
    );
    return Math.ceil(highest / 2) * 2;
  }, [summaries, thresholds.maxContactHours]);

  const toggleExpand = (teacherId: string) => {
    setExpandedIds((prev) => ({ ...prev, [teacherId]: !prev[teacherId] }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    for (const s of filteredSummaries) {
      if (s.assignments.length > 0) next[s.teacher.id] = true;
    }
    setExpandedIds(next);
  };

  const collapseAll = () => setExpandedIds({});

  if (teachers.length === 0 && courses.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-8 py-14 text-center">
        <h2 className="text-xl font-semibold text-slate-900">
          No Faculty or Courses Added Yet
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 leading-relaxed">
          Start by adding your courses (or importing an Excel sheet), adding faculty members,
          and assigning courses to calculate weekly theory and lab contact hours.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('courses')}
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            Add First Course
          </button>
          <button
            type="button"
            onClick={() => onNavigate('faculty')}
            className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Add Teachers
          </button>
          <button
            type="button"
            onClick={onLoadSampleData}
            className="rounded-md border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Load Sample Department
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip - Flat 4-column structural grid */}
      <section aria-label="Department workload totals">
        <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          <div className="p-5 sm:border-b lg:border-b-0 border-slate-200">
            <p className="text-xs font-medium text-slate-500">Faculty Load Coverage</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-tabular text-2xl font-semibold text-slate-900">
                {totals.activeTeachers}
              </span>
              <span className="text-sm text-slate-500 font-mono-tabular">
                / {teachers.length} teachers assigned
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {totals.overloadedCount > 0
                ? `${totals.overloadedCount} above ${thresholds.maxContactHours} hrs/wk threshold`
                : 'All faculty within max weekly limit'}
            </p>
          </div>

          <div className="p-5 sm:border-b sm:border-l lg:border-b-0 lg:border-l-0 border-slate-200">
            <p className="text-xs font-medium text-slate-500">Course Offerings</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-tabular text-2xl font-semibold text-slate-900">
                {courses.length - unassignedCoursesCount}
              </span>
              <span className="text-sm text-slate-500 font-mono-tabular">
                / {courses.length} fully assigned
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {unassignedCoursesCount > 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate('assign')}
                  className="font-medium text-blue-700 hover:underline"
                >
                  {unassignedCoursesCount} offering{unassignedCoursesCount > 1 ? 's' : ''} need assignment
                </button>
              ) : (
                'Every course offering covered'
              )}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Assigned Credit Hours</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-tabular text-2xl font-semibold text-slate-900">
                {formatHours(totals.totalCredits)}
              </span>
              <span className="text-sm text-slate-500">cr hrs</span>
            </div>
            <p className="mt-2 font-mono-tabular text-xs text-slate-600">
              {formatHours(totals.theoryCredits)} Theory · {formatHours(totals.labCredits)} Lab
            </p>
          </div>

          <div className="p-5 sm:border-l lg:border-l-0 border-slate-200">
            <p className="text-xs font-medium text-slate-500">Weekly Contact Hours</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-tabular text-2xl font-semibold text-blue-700">
                {formatHours(totals.totalContact)}
              </span>
              <span className="text-sm text-slate-500">hrs / week</span>
            </div>
            <p className="mt-2 font-mono-tabular text-xs text-slate-600">
              {formatHours(totals.theoryContact)}h Theory (1:1) · {formatHours(totals.labContact)}h Lab (1:3)
            </p>
          </div>
        </div>
      </section>

      {/* Conversion Rule Banner + Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
          <span className="font-medium text-slate-900">Calculation Rule:</span>
          <span className="font-mono-tabular text-xs sm:text-sm">
            1 Theory Credit = 1 hr/wk
          </span>
          <span aria-hidden="true" className="text-slate-300">
            |
          </span>
          <span className="font-mono-tabular text-xs sm:text-sm">
            1 Lab Credit = 3 hrs/wk
          </span>
          <span aria-hidden="true" className="text-slate-300">
            |
          </span>
          <span className="text-xs sm:text-sm text-slate-500">
            Example: <span className="font-mono-tabular font-medium text-slate-800">2+1</span> = 2h Theory + 3h Lab = <span className="font-mono-tabular font-medium text-slate-800">5 hrs/wk</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <label className="flex items-center gap-1.5">
            <span>Light &lt;</span>
            <input
              type="number"
              min={0}
              max={40}
              value={thresholds.minContactHours}
              onChange={(e) =>
                onUpdateThresholds({
                  ...thresholds,
                  minContactHours: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-14 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-right font-mono-tabular text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            <span>h</span>
          </label>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <label className="flex items-center gap-1.5">
            <span>Overload &gt;</span>
            <input
              type="number"
              min={1}
              max={60}
              value={thresholds.maxContactHours}
              onChange={(e) =>
                onUpdateThresholds({
                  ...thresholds,
                  maxContactHours: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="w-14 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-right font-mono-tabular text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            <span>h/wk</span>
          </label>
        </div>
      </div>

      {/* Teacher Workload Summary Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        {/* Table Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Teacher Workload Breakdown
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any teacher row to inspect assigned courses, batches, and theory vs. lab hours.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search teacher or course..."
                className="w-56 rounded-md border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <select
              value={designationFilter}
              onChange={(e) => setDesignationFilter(e.target.value)}
              aria-label="Filter by designation"
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              {designations.map((d) => (
                <option key={d} value={d}>
                  {d === 'All' ? 'All Designations' : d}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortField)}
              aria-label="Sort workload table"
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="contactHours">Sort: Contact Hours</option>
              <option value="totalCredits">Sort: Credit Hours</option>
              <option value="courses">Sort: Course Count</option>
              <option value="name">Sort: Teacher Name</option>
            </select>

            <div className="hidden sm:flex items-center gap-1 border-l border-slate-200 pl-2.5 text-xs">
              <button
                type="button"
                onClick={expandAll}
                className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Collapse
              </button>
            </div>
          </div>
        </div>

        {/* Data Grid */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
              <tr>
                <th className="py-3 pl-5 pr-3">Teacher</th>
                <th className="px-3 py-3 text-right">Courses</th>
                <th className="px-3 py-3 text-right">Credit Hrs (T+L)</th>
                <th className="px-3 py-3 text-right">Theory Hrs / Wk</th>
                <th className="px-3 py-3 text-right">Lab Hrs / Wk</th>
                <th className="px-3 py-3 text-right">Total Contact / Wk</th>
                <th className="py-3 pl-3 pr-5 text-right">Load Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredSummaries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">
                    No teachers match your current filter.
                  </td>
                </tr>
              ) : (
                filteredSummaries.map((summary) => {
                  const isExpanded = Boolean(expandedIds[summary.teacher.id]);
                  return (
                    <TeacherSummaryRow
                      key={summary.teacher.id}
                      summary={summary}
                      isExpanded={isExpanded}
                      onToggle={() => toggleExpand(summary.teacher.id)}
                      onRemoveAssignment={onRemoveAssignment}
                      onAssignCourse={() => onNavigate('assign', summary.teacher.id)}
                    />
                  );
                })
              )}
            </tbody>
            {filteredSummaries.length > 0 && (
              <tfoot className="border-t border-slate-300 bg-slate-50 font-medium text-slate-900">
                <tr>
                  <td className="py-3 pl-5 pr-3 text-xs uppercase tracking-wider text-slate-600">
                    Visible Total ({filteredSummaries.length} Faculty)
                  </td>
                  <td className="px-3 py-3 text-right font-mono-tabular">
                    {filteredSummaries.reduce((s, r) => s + r.courseCount, 0)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-tabular">
                    {formatHours(
                      filteredSummaries.reduce((s, r) => s + r.theoryCredits, 0)
                    )}
                    +
                    {formatHours(
                      filteredSummaries.reduce((s, r) => s + r.labCredits, 0)
                    )}{' '}
                    ={' '}
                    {formatHours(
                      filteredSummaries.reduce((s, r) => s + r.totalCredits, 0)
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-tabular">
                    {formatHours(
                      filteredSummaries.reduce((s, r) => s + r.theoryContactHours, 0)
                    )}{' '}
                    hrs
                  </td>
                  <td className="px-3 py-3 text-right font-mono-tabular">
                    {formatHours(
                      filteredSummaries.reduce((s, r) => s + r.labContactHours, 0)
                    )}{' '}
                    hrs
                  </td>
                  <td className="px-3 py-3 text-right font-mono-tabular font-semibold text-blue-700">
                    {formatHours(
                      filteredSummaries.reduce((s, r) => s + r.totalContactHours, 0)
                    )}{' '}
                    hrs
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right">
                    <button
                      type="button"
                      onClick={onExportSummary}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Sheet
                    </button>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Visual Contact Hours Comparison: Theory vs Lab */}
      {summaries.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Weekly Contact Hours Distribution (Theory vs. Lab)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Proportional breakdown of weekly classroom theory hours and lab hours against the {thresholds.maxContactHours}-hour limit.
              </p>
            </div>
            <div className="flex items-center gap-5 text-xs text-slate-600">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-700 inline-block" />
                Theory Hrs/Wk
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-500 inline-block" />
                Lab Hrs/Wk (1 Cr = 3h)
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-3.5 w-px border-l border-dashed border-red-500 inline-block" />
                Max Limit ({thresholds.maxContactHours}h)
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {filteredSummaries.map((s) => {
              const theoryPct = (s.theoryContactHours / maxBarHours) * 100;
              const labPct = (s.labContactHours / maxBarHours) * 100;
              const thresholdPct = (thresholds.maxContactHours / maxBarHours) * 100;

              return (
                <div
                  key={s.teacher.id}
                  className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4"
                >
                  <div className="sm:col-span-3 min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900">
                      {s.teacher.name}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {s.teacher.designation}
                    </div>
                  </div>

                  <div className="sm:col-span-7 relative h-6 rounded bg-slate-100 overflow-hidden">
                    <div className="flex h-full">
                      {theoryPct > 0 && (
                        <div
                          style={{ width: `${theoryPct}%` }}
                          className="h-full bg-blue-700 transition-all duration-200"
                          title={`Theory: ${formatHours(s.theoryContactHours)} hrs/wk`}
                        />
                      )}
                      {labPct > 0 && (
                        <div
                          style={{ width: `${labPct}%` }}
                          className="h-full bg-amber-500 transition-all duration-200"
                          title={`Lab: ${formatHours(s.labContactHours)} hrs/wk`}
                        />
                      )}
                    </div>
                    {/* Threshold marker line */}
                    <div
                      style={{ left: `${Math.min(thresholdPct, 100)}%` }}
                      className="pointer-events-none absolute inset-y-0 border-l border-dashed border-red-600/80"
                    />
                  </div>

                  <div className="sm:col-span-2 text-right font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                    <span className="font-semibold text-slate-900">
                      {formatHours(s.totalContactHours)}h
                    </span>{' '}
                    <span className="text-slate-500">
                      ({formatHours(s.theoryContactHours)}T + {formatHours(s.labContactHours)}L)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

interface TeacherSummaryRowProps {
  summary: TeacherWorkloadSummary;
  isExpanded: boolean;
  onToggle: () => void;
  onRemoveAssignment: (assignmentId: string) => void;
  onAssignCourse: () => void;
}

const TeacherSummaryRow: React.FC<TeacherSummaryRowProps> = ({
  summary,
  isExpanded,
  onToggle,
  onRemoveAssignment,
  onAssignCourse,
}) => {
  const { teacher, assignments, status } = summary;

  return (
    <>
      <tr
        onClick={onToggle}
        className="cursor-pointer hover:bg-slate-50/90 transition-colors"
      >
        <td className="py-3 pl-5 pr-3">
          <div className="flex items-center gap-2.5">
            <span className="text-slate-400">
              {isExpanded ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0">
              <div className="font-medium text-slate-900">{teacher.name}</div>
              <div className="text-xs text-slate-500">{teacher.designation}</div>
            </div>
          </div>
        </td>
        <td className="px-3 py-3 text-right font-mono-tabular text-slate-700">
          {summary.courseCount}
        </td>
        <td className="px-3 py-3 text-right font-mono-tabular text-slate-800">
          <span className="text-slate-500">
            {formatHours(summary.theoryCredits)}+{formatHours(summary.labCredits)} ={' '}
          </span>
          <span className="font-medium text-slate-900">
            {formatHours(summary.totalCredits)}
          </span>
        </td>
        <td className="px-3 py-3 text-right font-mono-tabular text-slate-700">
          {formatHours(summary.theoryContactHours)} hrs
        </td>
        <td className="px-3 py-3 text-right font-mono-tabular text-slate-700">
          {formatHours(summary.labContactHours)} hrs
        </td>
        <td className="px-3 py-3 text-right font-mono-tabular font-semibold text-slate-900">
          {formatHours(summary.totalContactHours)} hrs
        </td>
        <td className="py-3 pl-3 pr-5 text-right">
          <WorkloadStatusText status={status} />
        </td>
      </tr>

      {isExpanded && (
        <tr className="bg-slate-50/70">
          <td colSpan={7} className="px-6 py-4">
            {assignments.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
                <span>No courses assigned to {teacher.name} yet.</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAssignCourse();
                  }}
                  className="inline-flex items-center gap-1.5 font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  Assign a course
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">
                    Assigned Courses for {teacher.name}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAssignCourse();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Assignment
                  </button>
                </div>

                <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-medium">Code</th>
                        <th className="px-3 py-2 font-medium">Course Title</th>
                        <th className="px-3 py-2 font-medium">Batch</th>
                        <th className="px-3 py-2 font-medium">Assigned Scope</th>
                        <th className="px-3 py-2 text-right font-medium">Credits (T+L)</th>
                        <th className="px-3 py-2 text-right font-medium">Theory Hrs</th>
                        <th className="px-3 py-2 text-right font-medium">Lab Hrs</th>
                        <th className="px-3 py-2 text-right font-medium">Total Hrs/Wk</th>
                        <th className="px-3 py-2 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {assignments.map((item) => (
                        <tr key={item.assignmentId} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 font-mono-tabular font-medium text-slate-900">
                            {item.course.code}
                          </td>
                          <td className="px-3 py-2 text-slate-800">{item.course.title}</td>
                          <td className="px-3 py-2 text-slate-600">{item.course.batch}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {item.scope === 'full'
                              ? 'Theory + Lab'
                              : item.scope === 'theory'
                                ? 'Theory Only'
                                : 'Lab Only'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-700">
                            {item.theoryCredits}+{item.labCredits}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-700">
                            {formatHours(item.theoryContactHours)}h
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-700">
                            {formatHours(item.labContactHours)}h
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-slate-900">
                            {formatHours(item.totalContactHours)}h
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveAssignment(item.assignmentId);
                              }}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-red-600 hover:bg-red-50 transition-colors"
                              title="Remove assignment"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
};

const WorkloadStatusText: React.FC<{ status: TeacherWorkloadSummary['status'] }> = ({
  status,
}) => {
  if (status === 'Overload') {
    return (
      <span className="inline-flex items-center justify-end gap-1.5 text-xs font-medium text-red-700">
        <AlertTriangle className="h-3.5 w-3.5" />
        <span>Overload</span>
      </span>
    );
  }
  if (status === 'Light') {
    return (
      <span className="inline-flex items-center justify-end gap-1.5 text-xs font-medium text-amber-700">
        <MinusCircle className="h-3.5 w-3.5" />
        <span>Light</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-end gap-1.5 text-xs font-medium text-emerald-700">
      <CheckCircle2 className="h-3.5 w-3.5" />
      <span>Standard</span>
    </span>
  );
};
