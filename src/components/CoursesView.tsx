import React, { useMemo, useState } from 'react';
import { Download, Edit2, FileSpreadsheet, Plus, Search, Trash2, Check, X } from 'lucide-react';
import type { Course, CourseAssignment, Teacher } from '../types/workload';
import {
  calculateContactHours,
  formatHours,
  getCourseCoverageMap,
  parseCreditHours,
} from '../utils/calculations';
import { downloadCourseTemplate } from '../utils/excel';

interface CoursesViewProps {
  courses: Course[];
  teachers: Teacher[];
  assignments: CourseAssignment[];
  onAddCourse: (course: Omit<Course, 'id'>) => void;
  onUpdateCourse: (id: string, patch: Omit<Course, 'id'>) => void;
  onDeleteCourse: (id: string) => void;
  onOpenExcelImport: () => void;
}

export const CoursesView: React.FC<CoursesViewProps> = ({
  courses,
  teachers,
  assignments,
  onAddCourse,
  onUpdateCourse,
  onDeleteCourse,
  onOpenExcelImport,
}) => {
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [creditInput, setCreditInput] = useState('2+1');
  const [batch, setBatch] = useState('');
  const [formError, setFormError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    code: '',
    title: '',
    creditInput: '',
    batch: '',
  });
  const [editError, setEditError] = useState('');

  const parsedFormCredit = useMemo(() => parseCreditHours(creditInput), [creditInput]);
  const formContactPreview = useMemo(
    () =>
      calculateContactHours(
        parsedFormCredit.theoryCredits,
        parsedFormCredit.labCredits
      ),
    [parsedFormCredit]
  );

  const coverageMap = useMemo(
    () => getCourseCoverageMap(courses, assignments, teachers),
    [courses, assignments, teachers]
  );

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.batch.toLowerCase().includes(q)
    );
  }, [courses, searchQuery]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!code.trim() || !title.trim() || !batch.trim()) {
      setFormError('Please enter Course Code, Course Title, and Batch.');
      return;
    }
    if (!parsedFormCredit.valid) {
      setFormError(parsedFormCredit.error ?? 'Invalid credit hours.');
      return;
    }

    onAddCourse({
      code: code.trim().toUpperCase(),
      title: title.trim(),
      creditInput: parsedFormCredit.normalized,
      theoryCredits: parsedFormCredit.theoryCredits,
      labCredits: parsedFormCredit.labCredits,
      batch: batch.trim(),
    });

    setCode('');
    setTitle('');
    setCreditInput('2+1');
    setBatch('');
  };

  const startEdit = (course: Course) => {
    setEditingId(course.id);
    setEditError('');
    setEditDraft({
      code: course.code,
      title: course.title,
      creditInput: course.creditInput,
      batch: course.batch,
    });
  };

  const saveEdit = (id: string) => {
    const parsed = parseCreditHours(editDraft.creditInput);
    if (!editDraft.code.trim() || !editDraft.title.trim() || !editDraft.batch.trim()) {
      setEditError('All fields are required.');
      return;
    }
    if (!parsed.valid) {
      setEditError(parsed.error ?? 'Invalid credits');
      return;
    }
    onUpdateCourse(id, {
      code: editDraft.code.trim().toUpperCase(),
      title: editDraft.title.trim(),
      creditInput: parsed.normalized,
      theoryCredits: parsed.theoryCredits,
      labCredits: parsed.labCredits,
      batch: editDraft.batch.trim(),
    });
    setEditingId(null);
    setEditError('');
  };

  return (
    <div className="space-y-6">
      {/* Add Course Form + Excel Actions */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Add Course Offering</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter course details manually or import a full course schedule from Excel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={downloadCourseTemplate}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Excel Template
            </button>
            <button
              type="button"
              onClick={onOpenExcelImport}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Import Courses from Excel
            </button>
          </div>
        </div>

        <form onSubmit={handleAddSubmit} className="p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-end">
            <div className="sm:col-span-2">
              <label
                htmlFor="course-code"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Course Code
              </label>
              <input
                id="course-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. CS-101"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="course-title"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Course Title
              </label>
              <input
                id="course-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Programming Fundamentals"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="course-credits"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Credit Hours
              </label>
              <input
                id="course-credits"
                type="text"
                value={creditInput}
                onChange={(e) => setCreditInput(e.target.value)}
                placeholder="2+1 or 3+0"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="course-batch"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Batch
              </label>
              <input
                id="course-batch"
                type="text"
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
                placeholder="e.g. BSCS-2026-A"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add Course
              </button>
            </div>
          </div>

          {/* Live Credit-to-Contact Preview */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            {parsedFormCredit.valid ? (
              <div className="text-slate-600">
                Weekly schedule preview:{' '}
                <span className="font-mono-tabular font-medium text-slate-900">
                  {formatHours(formContactPreview.theoryContactHours)} hrs theory
                </span>{' '}
                +{' '}
                <span className="font-mono-tabular font-medium text-slate-900">
                  {formatHours(formContactPreview.labContactHours)} hrs lab
                </span>{' '}
                ={' '}
                <span className="font-mono-tabular font-semibold text-blue-700">
                  {formatHours(formContactPreview.totalContactHours)} contact hrs/wk
                </span>
              </div>
            ) : (
              <span className="text-amber-700">{parsedFormCredit.error}</span>
            )}
            {formError && <span className="font-medium text-red-600">{formError}</span>}
          </div>
        </form>
      </section>

      {/* Course Catalog Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Course Catalog ({courses.length})
            </h3>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by code, title, or batch..."
              className="w-64 rounded-md border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {editError && (
          <div className="border-b border-red-200 bg-red-50 px-5 py-2 text-xs font-medium text-red-700">
            {editError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="py-3 pl-5 pr-3">Course Code</th>
                <th className="px-3 py-3">Course Title</th>
                <th className="px-3 py-3">Batch</th>
                <th className="px-3 py-3 text-right">Credits (T+L)</th>
                <th className="px-3 py-3 text-right">Theory Hrs/Wk</th>
                <th className="px-3 py-3 text-right">Lab Hrs/Wk</th>
                <th className="px-3 py-3 text-right">Total Contact</th>
                <th className="px-3 py-3">Assigned Faculty</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredCourses.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-10 text-center text-sm text-slate-500">
                    {courses.length === 0
                      ? 'No courses added yet. Add a course above or import an Excel sheet.'
                      : 'No courses match your search.'}
                  </td>
                </tr>
              ) : (
                filteredCourses.map((course) => {
                  const isEditing = editingId === course.id;
                  const ch = calculateContactHours(course.theoryCredits, course.labCredits);
                  const cov = coverageMap.get(course.id);

                  if (isEditing) {
                    return (
                      <tr key={course.id} className="bg-blue-50/40">
                        <td className="py-2 pl-5 pr-2">
                          <input
                            type="text"
                            value={editDraft.code}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, code: e.target.value }))
                            }
                            className="w-24 rounded border border-slate-300 bg-white px-2 py-1 font-mono-tabular text-xs"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={editDraft.title}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, title: e.target.value }))
                            }
                            className="w-full min-w-44 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={editDraft.batch}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, batch: e.target.value }))
                            }
                            className="w-28 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="text"
                            value={editDraft.creditInput}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, creditInput: e.target.value }))
                            }
                            className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono-tabular text-xs"
                          />
                        </td>
                        <td colSpan={4} className="px-3 py-2 text-xs text-slate-500">
                          Editing course details
                        </td>
                        <td className="py-2 pl-2 pr-5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(course.id)}
                              className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50"
                              title="Save changes"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                              title="Cancel"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={course.id} className="hover:bg-slate-50/80">
                      <td className="py-3 pl-5 pr-3 font-mono-tabular font-medium text-slate-900">
                        {course.code}
                      </td>
                      <td className="px-3 py-3 text-slate-800">{course.title}</td>
                      <td className="px-3 py-3 text-slate-600">{course.batch}</td>
                      <td className="px-3 py-3 text-right font-mono-tabular text-slate-900">
                        {course.creditInput}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular text-slate-700">
                        {formatHours(ch.theoryContactHours)} hrs
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular text-slate-700">
                        {formatHours(ch.labContactHours)} hrs
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular font-semibold text-slate-900">
                        {formatHours(ch.totalContactHours)} hrs
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600">
                        {cov?.isUnassigned ? (
                          <span className="text-amber-700 font-medium">Unassigned</span>
                        ) : (
                          <span>
                            {cov?.theoryAssignedTo.length
                              ? `T: ${cov.theoryAssignedTo.join(', ')}`
                              : ''}
                            {cov?.theoryAssignedTo.length && cov?.labAssignedTo.length
                              ? ' · '
                              : ''}
                            {cov?.labAssignedTo.length
                              ? `L: ${cov.labAssignedTo.join(', ')}`
                              : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(course)}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                            title="Edit course"
                            aria-label={`Edit ${course.code}`}
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCourse(course.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                            title="Delete course"
                            aria-label={`Delete ${course.code}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
