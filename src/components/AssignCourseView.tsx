import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Trash2, AlertCircle, CheckCircle2 } from 'lucide-react';
import type {
  AssignmentScope,
  Course,
  CourseAssignment,
  DepartmentThresholds,
  NavSection,
  Teacher,
} from '../types/workload';
import {
  buildTeacherWorkloadSummaries,
  calculateContactHours,
  computeAssignmentDetail,
  formatHours,
  getCourseCoverageMap,
  getEffectiveScope,
} from '../utils/calculations';

interface AssignCourseViewProps {
  courses: Course[];
  teachers: Teacher[];
  assignments: CourseAssignment[];
  thresholds: DepartmentThresholds;
  preselectedTeacherId?: string;
  onAssign: (courseId: string, teacherId: string, scope: AssignmentScope) => void;
  onRemoveAssignment: (assignmentId: string) => void;
  onNavigate: (section: NavSection) => void;
}

export const AssignCourseView: React.FC<AssignCourseViewProps> = ({
  courses,
  teachers,
  assignments,
  thresholds,
  preselectedTeacherId,
  onAssign,
  onRemoveAssignment,
  onNavigate,
}) => {
  const [selectedCourseId, setSelectedCourseId] = useState<string>(courses[0]?.id ?? '');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(
    preselectedTeacherId || teachers[0]?.id || ''
  );
  const [scope, setScope] = useState<AssignmentScope>('full');
  const [rightTab, setRightTab] = useState<'assignments' | 'unassigned'>('assignments');
  const [feedback, setFeedback] = useState<string>('');

  useEffect(() => {
    if (preselectedTeacherId && teachers.some((t) => t.id === preselectedTeacherId)) {
      setSelectedTeacherId(preselectedTeacherId);
    }
  }, [preselectedTeacherId, teachers]);

  useEffect(() => {
    if (!courses.some((c) => c.id === selectedCourseId)) {
      setSelectedCourseId(courses[0]?.id ?? '');
    }
  }, [courses, selectedCourseId]);

  useEffect(() => {
    if (!teachers.some((t) => t.id === selectedTeacherId)) {
      setSelectedTeacherId(teachers[0]?.id ?? '');
    }
  }, [teachers, selectedTeacherId]);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? null,
    [courses, selectedCourseId]
  );

  // Automatically pick sensible scope when course changes
  useEffect(() => {
    if (!selectedCourse) return;
    if (selectedCourse.theoryCredits > 0 && selectedCourse.labCredits > 0) {
      setScope('full');
    } else if (selectedCourse.theoryCredits > 0) {
      setScope('theory');
    } else {
      setScope('lab');
    }
  }, [selectedCourse]);

  const summaries = useMemo(
    () => buildTeacherWorkloadSummaries(teachers, courses, assignments, thresholds),
    [teachers, courses, assignments, thresholds]
  );

  const teacherSummaryMap = useMemo(
    () => new Map(summaries.map((s) => [s.teacher.id, s])),
    [summaries]
  );

  const coverageMap = useMemo(
    () => getCourseCoverageMap(courses, assignments, teachers),
    [courses, assignments, teachers]
  );

  const selectedTeacherSummary = selectedTeacherId
    ? teacherSummaryMap.get(selectedTeacherId)
    : undefined;

  const effectiveScope = selectedCourse ? getEffectiveScope(selectedCourse, scope) : 'full';
  const addedTheoryCr =
    selectedCourse && (effectiveScope === 'full' || effectiveScope === 'theory')
      ? selectedCourse.theoryCredits
      : 0;
  const addedLabCr =
    selectedCourse && (effectiveScope === 'full' || effectiveScope === 'lab')
      ? selectedCourse.labCredits
      : 0;
  const addedHours = calculateContactHours(addedTheoryCr, addedLabCr);

  const projectedContactHours =
    (selectedTeacherSummary?.totalContactHours ?? 0) + addedHours.totalContactHours;

  const courseCoverage = selectedCourse ? coverageMap.get(selectedCourse.id) : undefined;
  const hasOverlapWarning = useMemo(() => {
    if (!selectedCourse || !courseCoverage) return '';
    const overlaps: string[] = [];
    if (addedTheoryCr > 0 && courseCoverage.theoryAssignedTo.length > 0) {
      overlaps.push(`Theory already assigned to ${courseCoverage.theoryAssignedTo.join(', ')}`);
    }
    if (addedLabCr > 0 && courseCoverage.labAssignedTo.length > 0) {
      overlaps.push(`Lab already assigned to ${courseCoverage.labAssignedTo.join(', ')}`);
    }
    return overlaps.join(' · ');
  }, [selectedCourse, courseCoverage, addedTheoryCr, addedLabCr]);

  const unassignedCourses = useMemo(
    () => courses.filter((c) => !coverageMap.get(c.id)?.isFullyAssigned),
    [courses, coverageMap]
  );

  const enrichedAssignments = useMemo(() => {
    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const teacherMap = new Map(teachers.map((t) => [t.id, t]));
    return assignments
      .map((a) => {
        const course = courseMap.get(a.courseId);
        const teacher = teacherMap.get(a.teacherId);
        if (!course || !teacher) return null;
        return {
          ...a,
          teacher,
          detail: computeAssignmentDetail(a, course),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .reverse();
  }, [assignments, courses, teachers]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || !selectedTeacherId) return;
    onAssign(selectedCourseId, selectedTeacherId, effectiveScope);
    const teacherName = teachers.find((t) => t.id === selectedTeacherId)?.name ?? 'Teacher';
    setFeedback(
      `Assigned ${selectedCourse?.code} (${selectedCourse?.batch}) to ${teacherName}.`
    );
    window.setTimeout(() => setFeedback(''), 3500);
  };

  if (courses.length === 0 || teachers.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-8 py-12 text-center">
        <h2 className="text-lg font-semibold text-slate-900">
          {courses.length === 0 && teachers.length === 0
            ? 'Add Courses and Teachers First'
            : courses.length === 0
              ? 'No Courses Available to Assign'
              : 'No Teachers Available for Assignment'}
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          You need at least one course offering and one faculty member before creating teaching assignments.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          {courses.length === 0 && (
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors"
            >
              Go to Courses
            </button>
          )}
          {teachers.length === 0 && (
            <button
              type="button"
              onClick={() => onNavigate('faculty')}
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors"
            >
              Go to Faculty
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Left: Assignment Form */}
      <section className="lg:col-span-5 rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Assign Course to Teacher
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Select a course offering, faculty member, and whether they cover Theory, Lab, or both.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="assign-course"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Course Offering (Code · Title · Batch)
            </label>
            <select
              id="assign-course"
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {courses.map((c) => {
                const cov = coverageMap.get(c.id);
                const statusSuffix = cov?.isFullyAssigned
                  ? ' — Assigned'
                  : cov?.isUnassigned
                    ? ' — Unassigned'
                    : ' — Partial';
                return (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.title} ({c.creditInput}) · {c.batch}
                    {statusSuffix}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label
              htmlFor="assign-teacher"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Teacher
            </label>
            <select
              id="assign-teacher"
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {teachers.map((t) => {
                const current = teacherSummaryMap.get(t.id);
                return (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.designation}) — {formatHours(current?.totalContactHours ?? 0)} hrs/wk
                  </option>
                );
              })}
            </select>
          </div>

          {/* Scope selector */}
          {selectedCourse && (
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Assignment Component
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  disabled={
                    selectedCourse.theoryCredits === 0 || selectedCourse.labCredits === 0
                  }
                  onClick={() => setScope('full')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                    effectiveScope === 'full'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Theory + Lab
                </button>
                <button
                  type="button"
                  disabled={selectedCourse.theoryCredits === 0}
                  onClick={() => setScope('theory')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                    effectiveScope === 'theory'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Theory Only
                </button>
                <button
                  type="button"
                  disabled={selectedCourse.labCredits === 0}
                  onClick={() => setScope('lab')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                    effectiveScope === 'lab'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Lab Only
                </button>
              </div>
            </div>
          )}

          {/* Workload Impact Preview */}
          {selectedCourse && selectedTeacherSummary && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                <span>Weekly Contact Impact</span>
                <span className="font-mono-tabular text-blue-700">
                  +{formatHours(addedHours.totalContactHours)} hrs / week
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 border-t border-slate-200 pt-2.5 text-xs">
                <div>
                  <span className="text-slate-500 block">Credits Added</span>
                  <span className="font-mono-tabular font-medium text-slate-900">
                    {addedTheoryCr}+{addedLabCr} ({addedTheoryCr + addedLabCr} Cr)
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Theory Hrs/Wk</span>
                  <span className="font-mono-tabular font-medium text-slate-900">
                    +{formatHours(addedHours.theoryContactHours)} hrs
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Lab Hrs/Wk</span>
                  <span className="font-mono-tabular font-medium text-slate-900">
                    +{formatHours(addedHours.labContactHours)} hrs
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs">
                <span className="text-slate-600">
                  {selectedTeacherSummary.teacher.name} Projected Load:
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-slate-900">
                  <span>{formatHours(selectedTeacherSummary.totalContactHours)}h</span>
                  <ArrowRight className="h-3 w-3 text-slate-400" />
                  <span
                    className={
                      projectedContactHours > thresholds.maxContactHours
                        ? 'text-red-700'
                        : 'text-blue-700'
                    }
                  >
                    {formatHours(projectedContactHours)}h / wk
                  </span>
                </span>
              </div>
            </div>
          )}

          {hasOverlapWarning && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                {hasOverlapWarning}. Submitting will add another section/co-instructor assignment.
              </span>
            </div>
          )}

          {feedback && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            Assign Course to Teacher
          </button>
        </form>
      </section>

      {/* Right: Existing Assignments & Unassigned Queue */}
      <section className="lg:col-span-7 rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setRightTab('assignments')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                rightTab === 'assignments'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Active Assignments ({enrichedAssignments.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('unassigned')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                rightTab === 'unassigned'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Needs Assignment ({unassignedCourses.length})
            </button>
          </div>
        </div>

        {rightTab === 'assignments' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Course & Batch</th>
                  <th className="px-4 py-3">Teacher</th>
                  <th className="px-4 py-3">Scope</th>
                  <th className="px-4 py-3 text-right">Theory</th>
                  <th className="px-4 py-3 text-right">Lab</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {enrichedAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">
                      No courses have been assigned yet. Use the form on the left to assign a course.
                    </td>
                  </tr>
                ) : (
                  enrichedAssignments.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">
                          <span className="font-mono-tabular">{item.detail.course.code}</span>{' '}
                          · {item.detail.course.title}
                        </div>
                        <div className="text-xs text-slate-500">
                          Batch {item.detail.course.batch} · {item.detail.course.creditInput} cr
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{item.teacher.name}</div>
                        <div className="text-xs text-slate-500">{item.teacher.designation}</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {item.detail.scope === 'full'
                          ? 'Theory + Lab'
                          : item.detail.scope === 'theory'
                            ? 'Theory'
                            : 'Lab'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular text-xs text-slate-700">
                        {formatHours(item.detail.theoryContactHours)}h
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular text-xs text-slate-700">
                        {formatHours(item.detail.labContactHours)}h
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular text-xs font-semibold text-slate-900">
                        {formatHours(item.detail.totalContactHours)}h
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveAssignment(item.id)}
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                          title="Remove assignment"
                          aria-label={`Remove ${item.detail.course.code} from ${item.teacher.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3 text-right">Credits</th>
                  <th className="px-4 py-3">Missing Coverage</th>
                  <th className="px-4 py-3 text-right">Quick Fill</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {unassignedCourses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-sm text-slate-500">
                      Every course offering in the catalog has full Theory and Lab coverage.
                    </td>
                  </tr>
                ) : (
                  unassignedCourses.map((c) => {
                    const cov = coverageMap.get(c.id);
                    const needsTheory = c.theoryCredits > 0 && (cov?.theoryAssignedTo.length ?? 0) === 0;
                    const needsLab = c.labCredits > 0 && (cov?.labAssignedTo.length ?? 0) === 0;
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5">
                          <span className="font-mono-tabular font-medium text-slate-900">
                            {c.code}
                          </span>{' '}
                          <span className="text-slate-700">· {c.title}</span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{c.batch}</td>
                        <td className="px-4 py-2.5 text-right font-mono-tabular text-slate-800">
                          {c.creditInput}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-amber-700 font-medium">
                          {needsTheory && needsLab
                            ? 'Theory & Lab unassigned'
                            : needsTheory
                              ? 'Theory unassigned'
                              : 'Lab unassigned'}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCourseId(c.id);
                              if (needsTheory && !needsLab) setScope('theory');
                              else if (needsLab && !needsTheory) setScope('lab');
                              else setScope('full');
                            }}
                            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                          >
                            Select in form
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
