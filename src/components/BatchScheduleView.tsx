import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  Course,
  CourseAssignment,
  DayOfWeek,
  NavSection,
  Room,
  ScheduleSlot,
  SessionType,
  Teacher,
} from '../types/workload';
import {
  buildBatchGridMap,
  checkScheduleConflicts,
  formatClockHour,
  formatShortClockHour,
  formatSlotRoomLabel,
  formatTimeRange,
  getBatchCourseProgress,
  isValidLabStartHour,
  resolveSlotRoom,
  resolveSlotTeachers,
  SCHEDULE_DAYS,
  SCHEDULE_HOURS,
} from '../utils/schedule';
import { exportBatchScheduleExcel } from '../utils/excel';
import { ScheduleSlotModal, type ScheduleEditorState } from './ScheduleSlotModal';

interface BatchScheduleViewProps {
  courses: Course[];
  teachers: Teacher[];
  assignments: CourseAssignment[];
  rooms: Room[];
  scheduleSlots: ScheduleSlot[];
  readOnly?: boolean;
  onAddSlot: (slot: Omit<ScheduleSlot, 'id'>) => void;
  onUpdateSlot: (id: string, slot: Omit<ScheduleSlot, 'id'>) => void;
  onDeleteSlot: (id: string) => void;
  onClearBatch: (batch: string) => void;
  onNavigate: (section: NavSection) => void;
}

export const BatchScheduleView: React.FC<BatchScheduleViewProps> = ({
  courses,
  teachers,
  assignments,
  rooms,
  scheduleSlots,
  readOnly = false,
  onAddSlot,
  onUpdateSlot,
  onDeleteSlot,
  onClearBatch,
  onNavigate,
}) => {
  const [customBatches, setCustomBatches] = useState<string[]>([]);
  const [newBatchName, setNewBatchName] = useState('');
  const [addingBatch, setAddingBatch] = useState(false);
  const [confirmClearBatch, setConfirmClearBatch] = useState(false);

  const allBatches = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      if (c.batch.trim()) set.add(c.batch.trim());
    }
    for (const s of scheduleSlots) {
      if (s.batch.trim()) set.add(s.batch.trim());
    }
    for (const b of customBatches) {
      if (b.trim()) set.add(b.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [courses, scheduleSlots, customBatches]);

  const [selectedBatch, setSelectedBatch] = useState<string>(allBatches[0] ?? '');

  useEffect(() => {
    if (allBatches.length > 0 && !allBatches.includes(selectedBatch)) {
      setSelectedBatch(allBatches[0]);
    } else if (allBatches.length === 0 && selectedBatch !== '') {
      setSelectedBatch('');
    }
  }, [allBatches, selectedBatch]);

  useEffect(() => {
    setConfirmClearBatch(false);
  }, [selectedBatch]);

  const batchSlots = useMemo(
    () => scheduleSlots.filter((s) => s.batch === selectedBatch),
    [scheduleSlots, selectedBatch]
  );

  const gridMap = useMemo(
    () => buildBatchGridMap(scheduleSlots, selectedBatch),
    [scheduleSlots, selectedBatch]
  );

  const courseMap = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const batchProgress = useMemo(
    () => getBatchCourseProgress(selectedBatch, courses, scheduleSlots),
    [selectedBatch, courses, scheduleSlots]
  );

  const batchStats = useMemo(() => {
    const theoryHours = batchSlots
      .filter((s) => s.sessionType === 'theory')
      .reduce((sum, s) => sum + s.durationHours, 0);
    const labHours = batchSlots
      .filter((s) => s.sessionType === 'lab')
      .reduce((sum, s) => sum + s.durationHours, 0);
    const totalHours = theoryHours + labHours;
    const totalGridSlots = SCHEDULE_DAYS.length * SCHEDULE_HOURS.length;
    return {
      theoryHours,
      labHours,
      totalHours,
      freeSlots: Math.max(0, totalGridSlots - totalHours),
    };
  }, [batchSlots]);

  // Precompute both teacher clashes and room clashes per slot in the current batch
  const slotConflictMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const slot of batchSlots) {
      const res = checkScheduleConflicts(
        slot,
        scheduleSlots,
        courses,
        assignments,
        teachers,
        rooms,
        slot.id
      );
      const msgs: string[] = [];
      for (const rc of res.roomConflicts) {
        msgs.push(
          `Room ${rc.roomLabel} clash with ${rc.conflictingSlot.batch}${
            rc.conflictingCourse ? ` (${rc.conflictingCourse.code})` : ''
          }`
        );
      }
      for (const tc of res.teacherConflicts) {
        msgs.push(
          `${tc.teacher.name} also in ${tc.conflictingSlot.batch}${
            tc.conflictingCourse ? ` (${tc.conflictingCourse.code})` : ''
          }`
        );
      }
      if (msgs.length > 0) {
        map.set(slot.id, msgs);
      }
    }
    return map;
  }, [batchSlots, scheduleSlots, courses, assignments, teachers, rooms]);

  const [editor, setEditor] = useState<ScheduleEditorState>({
    open: false,
    batch: '',
    day: 'Monday',
    startHour: 9,
    sessionType: 'theory',
    courseId: '',
    customTitle: '',
    teacherId: '',
    roomId: '',
  });

  const openNewSlotModal = (
    day: DayOfWeek = 'Monday',
    startHour = 9,
    preferredCourseId?: string,
    preferredType?: SessionType
  ) => {
    const batchCourses = courses.filter((c) => c.batch === selectedBatch);
    const defaultCourse =
      (preferredCourseId ? courses.find((c) => c.id === preferredCourseId) : undefined) ??
      batchCourses[0] ??
      courses[0];

    let sessionType: SessionType = preferredType ?? 'theory';
    if (!preferredType && defaultCourse) {
      if (
        defaultCourse.theoryCredits === 0 &&
        defaultCourse.labCredits > 0 &&
        isValidLabStartHour(startHour)
      ) {
        sessionType = 'lab';
      }
    }

    const adjustedHour =
      sessionType === 'lab' && !isValidLabStartHour(startHour) ? 9 : startHour;

    setEditor({
      open: true,
      editingSlotId: undefined,
      batch: selectedBatch,
      day,
      startHour: adjustedHour,
      sessionType,
      courseId: defaultCourse?.id ?? '__custom__',
      customTitle: '',
      teacherId: '',
      roomId: '',
    });
  };

  const openEditSlotModal = (slot: ScheduleSlot) => {
    const resolvedRoom = resolveSlotRoom(slot, rooms);
    setEditor({
      open: true,
      editingSlotId: slot.id,
      batch: slot.batch,
      day: slot.day,
      startHour: slot.startHour,
      sessionType: slot.sessionType,
      courseId: slot.courseId ?? '__custom__',
      customTitle: slot.customTitle ?? '',
      teacherId: slot.teacherId ?? '',
      roomId: resolvedRoom?.id ?? slot.roomId ?? '',
    });
  };

  const handleCreateBatch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newBatchName.trim();
    if (!cleaned) return;
    if (!allBatches.includes(cleaned)) {
      setCustomBatches((prev) => [...prev, cleaned]);
    }
    setSelectedBatch(cleaned);
    setNewBatchName('');
    setAddingBatch(false);
  };

  const batchCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of scheduleSlots) {
      counts.set(s.batch, (counts.get(s.batch) ?? 0) + s.durationHours);
    }
    return counts;
  }, [scheduleSlots]);

  if (allBatches.length === 0 && !addingBatch) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-8 py-14 text-center">
        <h2 className="text-xl font-semibold text-slate-900">
          {readOnly ? 'No Class Schedules Available' : 'No Batches Found Yet'}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 leading-relaxed">
          {readOnly
            ? 'No batch class schedules have been published yet. Sign in as an administrator to create batches and schedule classes.'
            : 'Add courses with a batch name (e.g., BSCS-2026-A) or create a batch right here to build its Monday to Saturday timetable (9:00 AM – 2:00 PM).'}
        </p>
        {!readOnly && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setAddingBatch(true)}
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Create First Batch
            </button>
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Go to Courses
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Batch Selector & Actions Bar */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label
                htmlFor="batch-select"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                Active Batch Timetable
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="batch-select"
                  value={selectedBatch}
                  onChange={(e) => setSelectedBatch(e.target.value)}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {allBatches.map((batch) => (
                    <option key={batch} value={batch}>
                      {batch} ({batchCounts.get(batch) ?? 0} hrs/wk)
                    </option>
                  ))}
                </select>

                {!readOnly && (
                  !addingBatch ? (
                    <button
                      type="button"
                      onClick={() => setAddingBatch(true)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5 text-slate-500" />
                      New Batch
                    </button>
                  ) : (
                    <form onSubmit={handleCreateBatch} className="inline-flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newBatchName}
                        onChange={(e) => setNewBatchName(e.target.value)}
                        placeholder="e.g. BSCS-2026-B"
                        autoFocus
                        className="w-36 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingBatch(false);
                          setNewBatchName('');
                        }}
                        className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </form>
                  )
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!readOnly && batchSlots.length > 0 && !confirmClearBatch && (
              <button
                type="button"
                onClick={() => setConfirmClearBatch(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Batch
              </button>
            )}

            {!readOnly && confirmClearBatch && (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1">
                <span className="text-xs font-medium text-red-800">Clear {selectedBatch}?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearBatch(selectedBatch);
                    setConfirmClearBatch(false);
                  }}
                  className="rounded bg-red-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-red-700"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearBatch(false)}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                exportBatchScheduleExcel(
                  selectedBatch,
                  scheduleSlots,
                  courses,
                  teachers,
                  assignments,
                  rooms
                )
              }
              disabled={!selectedBatch}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export Timetable
            </button>

            {!readOnly && (
              <button
                type="button"
                onClick={() => openNewSlotModal('Monday', 9)}
                disabled={!selectedBatch}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Schedule Class
              </button>
            )}
          </div>
        </div>

        {/* Batch Switcher Quick Tabs + Schedule Rule Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 bg-slate-50/60">
          <div className="flex flex-wrap items-center gap-1.5">
            {allBatches.map((batch) => {
              const isActive = batch === selectedBatch;
              return (
                <button
                  key={batch}
                  type="button"
                  onClick={() => setSelectedBatch(batch)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {batch}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span className="font-mono-tabular">
              <strong className="text-slate-900">{batchStats.totalHours}h</strong> scheduled
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono-tabular">
              {batchStats.theoryHours}h Theory + {batchStats.labHours}h Lab
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono-tabular text-slate-500">
              {batchStats.freeSlots} free slots
            </span>
          </div>
        </div>
      </section>

      {/* Schedule Timing Rules Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            Grid Rules:
          </span>
          <span className="font-mono-tabular">Monday – Saturday</span>
          <span aria-hidden="true" className="text-slate-300">
            |
          </span>
          <span className="font-mono-tabular">9:00 AM – 2:00 PM (1 hr / slot)</span>
          <span aria-hidden="true" className="text-slate-300">
            |
          </span>
          <span>
            Lab = <span className="font-mono-tabular font-medium text-slate-900">3 consecutive hours</span>{' '}
            (starts 9:00, 10:00, or 11:00 AM)
          </span>
        </div>

        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs border border-blue-300 bg-blue-100 inline-block" />
            Theory (1h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs border border-amber-300 bg-amber-100 inline-block" />
            Lab (3h block)
          </span>
        </div>
      </div>

      {/* Main Weekly Grid */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] table-fixed border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="w-32 py-3 pl-4 pr-3 font-medium">Time Slot</th>
                {SCHEDULE_DAYS.map((day) => (
                  <th
                    key={day}
                    className="border-l border-slate-200 px-3 py-3 font-medium text-slate-800"
                  >
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {SCHEDULE_HOURS.map((hour) => (
                <tr key={hour} className="h-24">
                  <td className="bg-slate-50/50 py-3 pl-4 pr-3 align-top">
                    <div className="font-mono-tabular text-xs font-semibold text-slate-900">
                      {formatShortClockHour(hour)} – {formatShortClockHour(hour + 1)}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">
                      {hour < 12 ? 'AM' : 'PM'} · 1 hr
                    </div>
                  </td>

                  {SCHEDULE_DAYS.map((day) => {
                    const entry = gridMap.get(`${day}-${hour}`);

                    if (entry && !entry.isStart) {
                      return null;
                    }

                    if (!entry) {
                      return (
                        <td
                          key={day}
                          className="border-l border-slate-200 p-1.5 align-top"
                        >
                          {readOnly ? (
                            <div className="h-[84px] w-full" />
                          ) : (
                            <button
                              type="button"
                              onClick={() => openNewSlotModal(day, hour)}
                              className="group flex h-[84px] w-full flex-col items-center justify-center rounded-md border border-dashed border-transparent text-slate-400 hover:border-blue-300 hover:bg-blue-50/40 hover:text-blue-700 transition-colors"
                              aria-label={`Add class on ${day} at ${formatClockHour(hour)}`}
                            >
                              <Plus className="h-4 w-4 opacity-40 group-hover:opacity-100 transition-opacity" />
                              <span className="mt-1 text-[11px] font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                                Add class
                              </span>
                            </button>
                          )}
                        </td>
                      );
                    }

                    const { slot } = entry;
                    const course = slot.courseId ? courseMap.get(slot.courseId) : undefined;
                    const slotTeachers = resolveSlotTeachers(
                      slot,
                      courses,
                      assignments,
                      teachers
                    );
                    const roomLabel = formatSlotRoomLabel(slot, rooms);
                    const clashes = slotConflictMap.get(slot.id) ?? [];
                    const isLab = slot.sessionType === 'lab';

                    return (
                      <td
                        key={day}
                        rowSpan={slot.durationHours}
                        className="border-l border-slate-200 p-1.5 align-top"
                      >
                        <div
                          onClick={readOnly ? undefined : () => openEditSlotModal(slot)}
                          role={readOnly ? undefined : 'button'}
                          tabIndex={readOnly ? undefined : 0}
                          onKeyDown={
                            readOnly
                              ? undefined
                              : (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openEditSlotModal(slot);
                                  }
                                }
                          }
                          className={`group relative flex h-full flex-col justify-between rounded-md border p-2.5 transition-colors ${
                            readOnly ? 'cursor-default' : 'cursor-pointer'
                          } ${
                            isLab
                              ? readOnly
                                ? 'min-h-[268px] border-amber-200 bg-amber-50/75'
                                : 'min-h-[268px] border-amber-200 bg-amber-50/75 hover:border-amber-300 hover:bg-amber-50'
                              : readOnly
                                ? 'min-h-[84px] border-blue-200 bg-blue-50/65'
                                : 'min-h-[84px] border-blue-200 bg-blue-50/65 hover:border-blue-300 hover:bg-blue-50'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-xs">
                                  <span className="font-mono-tabular font-semibold text-slate-900 truncate">
                                    {course ? course.code : 'Session'}
                                  </span>
                                  <span aria-hidden="true" className="text-slate-400">
                                    ·
                                  </span>
                                  <span
                                    className={`font-medium whitespace-nowrap ${
                                      isLab ? 'text-amber-800' : 'text-blue-800'
                                    }`}
                                  >
                                    {isLab ? 'Lab (3h)' : 'Theory'}
                                  </span>
                                </div>
                              </div>

                              {!readOnly && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteSlot(slot.id);
                                  }}
                                  className="rounded p-1 text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-white/80 hover:text-red-600 transition-opacity"
                                  title="Remove from schedule"
                                  aria-label={`Remove ${course?.code ?? slot.customTitle ?? 'class'} on ${day}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>

                            <p
                              className={`text-xs font-medium text-slate-800 leading-snug ${
                                isLab ? 'line-clamp-3' : 'line-clamp-1'
                              }`}
                            >
                              {course ? course.title : slot.customTitle || 'Scheduled Class'}
                            </p>

                            {isLab && (
                              <p className="font-mono-tabular text-[11px] font-medium text-amber-900/80 pt-0.5">
                                {formatTimeRange(slot.startHour, slot.durationHours)}
                              </p>
                            )}
                          </div>

                          <div className="mt-2 space-y-1 pt-1 border-t border-slate-900/5">
                            <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-600">
                              <span className="truncate font-medium text-slate-700">
                                {slotTeachers.length > 0
                                  ? slotTeachers.map((t) => t.name).join(', ')
                                  : 'Unassigned'}
                              </span>
                              {roomLabel && (
                                <>
                                  <span aria-hidden="true" className="text-slate-400">
                                    ·
                                  </span>
                                  <span className="truncate text-slate-500">{roomLabel}</span>
                                </>
                              )}
                            </div>

                            {clashes.length > 0 && (
                              <div
                                className="flex items-start gap-1 text-[11px] font-medium text-red-700"
                                title={clashes.join('; ')}
                              >
                                <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                                <span className="line-clamp-2">{clashes[0]}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Batch Course Schedule Coverage (Admin only) */}
      {!readOnly && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {selectedBatch} Course Schedule Coverage
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare catalog credit-hour requirements against scheduled weekly slots in the grid above.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              Manage Batch Courses
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="py-3 pl-5 pr-3">Course</th>
                  <th className="px-3 py-3 text-right">Credits</th>
                  <th className="px-3 py-3 text-right">Theory Scheduled</th>
                  <th className="px-3 py-3 text-right">Lab Scheduled (3h/block)</th>
                  <th className="py-3 pl-3 pr-5 text-right">Quick Schedule</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {batchProgress.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-sm text-slate-500">
                      No catalog courses are registered under batch {selectedBatch}. You can still add
                      sessions directly on the grid or assign courses to this batch.
                    </td>
                  </tr>
                ) : (
                  batchProgress.map((item) => {
                    const theoryDone =
                      item.requiredTheoryHours === 0 ||
                      item.scheduledTheoryHours >= item.requiredTheoryHours;
                    const labDone =
                      item.requiredLabHours === 0 ||
                      item.scheduledLabHours >= item.requiredLabHours;
                    const allDone = theoryDone && labDone;

                    return (
                      <tr key={item.course.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pl-5 pr-3">
                          <span className="font-mono-tabular font-medium text-slate-900">
                            {item.course.code}
                          </span>{' '}
                          <span className="text-slate-700">· {item.course.title}</span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono-tabular text-slate-700">
                          {item.course.creditInput}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-tabular text-xs">
                          {item.requiredTheoryHours === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span
                              className={
                                theoryDone
                                  ? 'font-medium text-emerald-700'
                                  : 'font-medium text-amber-700'
                              }
                            >
                              {item.scheduledTheoryHours} / {item.requiredTheoryHours} hrs
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-tabular text-xs">
                          {item.requiredLabHours === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span
                              className={
                                labDone
                                  ? 'font-medium text-emerald-700'
                                  : 'font-medium text-amber-700'
                              }
                            >
                              {item.scheduledLabHours} / {item.requiredLabHours} hrs
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right">
                          <div className="inline-flex items-center gap-2">
                            {item.requiredTheoryHours > 0 && !theoryDone && (
                              <button
                                type="button"
                                onClick={() =>
                                  openNewSlotModal('Monday', 9, item.course.id, 'theory')
                                }
                                className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap"
                              >
                                + Theory (1h)
                              </button>
                            )}
                            {item.requiredLabHours > 0 && !labDone && (
                              <button
                                type="button"
                                onClick={() =>
                                  openNewSlotModal('Monday', 9, item.course.id, 'lab')
                                }
                                className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 transition-colors whitespace-nowrap"
                              >
                                + Lab (3h)
                              </button>
                            )}
                            {allDone && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Complete
                              </span>
                            )}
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
      )}

      {!readOnly && editor.open && (
        <ScheduleSlotModal
          editor={editor}
          availableBatches={allBatches}
          lockBatch={true}
          courses={courses}
          teachers={teachers}
          assignments={assignments}
          rooms={rooms}
          scheduleSlots={scheduleSlots}
          onClose={() => setEditor((prev) => ({ ...prev, open: false }))}
          onSave={(payload) => {
            if (editor.editingSlotId) {
              onUpdateSlot(editor.editingSlotId, payload);
            } else {
              onAddSlot(payload);
            }
            setEditor((prev) => ({ ...prev, open: false }));
          }}
          onDelete={
            editor.editingSlotId
              ? () => {
                  if (editor.editingSlotId) onDeleteSlot(editor.editingSlotId);
                  setEditor((prev) => ({ ...prev, open: false }));
                }
              : undefined
          }
        />
      )}
    </div>
  );
};
