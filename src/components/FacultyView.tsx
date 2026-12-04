import React, { useMemo, useState } from 'react';
import { Download, Edit2, FileSpreadsheet, Plus, Search, Trash2, Check, X } from 'lucide-react';
import type {
  Course,
  CourseAssignment,
  DepartmentThresholds,
  Teacher,
} from '../types/workload';
import { DESIGNATION_OPTIONS } from '../data/seedData';
import { buildTeacherWorkloadSummaries, formatHours } from '../utils/calculations';
import { downloadTeacherTemplate } from '../utils/excel';

interface FacultyViewProps {
  teachers: Teacher[];
  courses: Course[];
  assignments: CourseAssignment[];
  thresholds: DepartmentThresholds;
  onAddTeacher: (teacher: Omit<Teacher, 'id'>) => void;
  onUpdateTeacher: (id: string, patch: Omit<Teacher, 'id'>) => void;
  onDeleteTeacher: (id: string) => void;
  onOpenExcelImport: () => void;
}

export const FacultyView: React.FC<FacultyViewProps> = ({
  teachers,
  courses,
  assignments,
  thresholds,
  onAddTeacher,
  onUpdateTeacher,
  onDeleteTeacher,
  onOpenExcelImport,
}) => {
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('Assistant Professor');
  const [customDesignation, setCustomDesignation] = useState('');
  const [formError, setFormError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ name: '', designation: '' });

  const summaries = useMemo(
    () => buildTeacherWorkloadSummaries(teachers, courses, assignments, thresholds),
    [teachers, courses, assignments, thresholds]
  );

  const filteredSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return summaries;
    return summaries.filter(
      (s) =>
        s.teacher.name.toLowerCase().includes(q) ||
        s.teacher.designation.toLowerCase().includes(q)
    );
  }, [summaries, searchQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const resolvedDesignation =
      designation === '__custom__' ? customDesignation.trim() : designation;

    if (!name.trim()) {
      setFormError('Teacher name is required.');
      return;
    }
    if (!resolvedDesignation) {
      setFormError('Designation is required.');
      return;
    }

    onAddTeacher({
      name: name.trim(),
      designation: resolvedDesignation,
    });
    setName('');
    setCustomDesignation('');
  };

  const startEdit = (teacher: Teacher) => {
    setEditingId(teacher.id);
    setEditDraft({ name: teacher.name, designation: teacher.designation });
  };

  const saveEdit = (id: string) => {
    if (!editDraft.name.trim() || !editDraft.designation.trim()) return;
    onUpdateTeacher(id, {
      name: editDraft.name.trim(),
      designation: editDraft.designation.trim(),
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      {/* Add Teacher Form */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Add Faculty Member</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter teacher name and academic designation, or import your faculty roster from Excel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={downloadTeacherTemplate}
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
              Import Teachers from Excel
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-end">
            <div className="sm:col-span-5">
              <label
                htmlFor="teacher-name"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Teacher Name
              </label>
              <input
                id="teacher-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dr. Ayesha Rahman"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className={designation === '__custom__' ? 'sm:col-span-3' : 'sm:col-span-5'}>
              <label
                htmlFor="teacher-designation"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Designation
              </label>
              <select
                id="teacher-designation"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {DESIGNATION_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
                <option value="__custom__">Custom Designation...</option>
              </select>
            </div>

            {designation === '__custom__' && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="custom-designation"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Custom Title
                </label>
                <input
                  id="custom-designation"
                  type="text"
                  value={customDesignation}
                  onChange={(e) => setCustomDesignation(e.target.value)}
                  placeholder="e.g. Teaching Fellow"
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add Teacher
              </button>
            </div>
          </div>

          {formError && (
            <p className="mt-2.5 text-xs font-medium text-red-600">{formError}</p>
          )}
        </form>
      </section>

      {/* Faculty Directory Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <h3 className="text-base font-semibold text-slate-900">
            Faculty Directory ({teachers.length})
          </h3>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or designation..."
              className="w-60 rounded-md border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="py-3 pl-5 pr-3">Teacher Name</th>
                <th className="px-3 py-3">Designation</th>
                <th className="px-3 py-3 text-right">Assigned Courses</th>
                <th className="px-3 py-3 text-right">Credit Hours</th>
                <th className="px-3 py-3 text-right">Weekly Contact Hrs</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredSummaries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                    {teachers.length === 0
                      ? 'No teachers added yet. Add a teacher above or import from Excel.'
                      : 'No teachers match your search.'}
                  </td>
                </tr>
              ) : (
                filteredSummaries.map((s) => {
                  const isEditing = editingId === s.teacher.id;
                  if (isEditing) {
                    return (
                      <tr key={s.teacher.id} className="bg-blue-50/40">
                        <td className="py-2 pl-5 pr-2">
                          <input
                            type="text"
                            value={editDraft.name}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, name: e.target.value }))
                            }
                            className="w-full max-w-xs rounded border border-slate-300 bg-white px-2.5 py-1 text-sm"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={editDraft.designation}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, designation: e.target.value }))
                            }
                            className="w-full max-w-xs rounded border border-slate-300 bg-white px-2.5 py-1 text-sm"
                          />
                        </td>
                        <td colSpan={3} className="px-3 py-2 text-xs text-slate-500">
                          Editing faculty profile
                        </td>
                        <td className="py-2 pl-2 pr-5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(s.teacher.id)}
                              className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50"
                              title="Save"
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
                    <tr key={s.teacher.id} className="hover:bg-slate-50/80">
                      <td className="py-3 pl-5 pr-3 font-medium text-slate-900">
                        {s.teacher.name}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{s.teacher.designation}</td>
                      <td className="px-3 py-3 text-right font-mono-tabular text-slate-700">
                        {s.courseCount}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular text-slate-700">
                        {formatHours(s.totalCredits)} cr
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular font-semibold text-slate-900">
                        {formatHours(s.totalContactHours)} hrs
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(s.teacher)}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                            title="Edit teacher"
                            aria-label={`Edit ${s.teacher.name}`}
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTeacher(s.teacher.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                            title="Delete teacher"
                            aria-label={`Delete ${s.teacher.name}`}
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
