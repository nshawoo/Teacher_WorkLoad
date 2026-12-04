import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Trash2, X } from 'lucide-react';
import type {
  Course,
  CourseAssignment,
  DayOfWeek,
  Room,
  ScheduleSlot,
  SessionType,
  Teacher,
} from '../types/workload';
import {
  checkScheduleConflicts,
  formatClockHour,
  formatRoomType,
  formatTimeRange,
  isValidLabStartHour,
  resolveSlotRoom,
  resolveSlotTeachers,
  SCHEDULE_DAYS,
  SCHEDULE_HOURS,
} from '../utils/schedule';

export interface ScheduleEditorState {
  open: boolean;
  editingSlotId?: string;
  batch: string;
  day: DayOfWeek;
  startHour: number;
  sessionType: SessionType;
  courseId: string;
  customTitle: string;
  teacherId: string;
  roomId: string;
}

interface ScheduleSlotModalProps {
  editor: ScheduleEditorState;
  availableBatches: string[];
  lockBatch?: boolean;
  courses: Course[];
  teachers: Teacher[];
  assignments: CourseAssignment[];
  rooms: Room[];
  scheduleSlots: ScheduleSlot[];
  onClose: () => void;
  onSave: (payload: Omit<ScheduleSlot, 'id'>) => void;
  onDelete?: () => void;
}

export const ScheduleSlotModal: React.FC<ScheduleSlotModalProps> = ({
  editor,
  availableBatches,
  lockBatch = true,
  courses,
  teachers,
  assignments,
  rooms,
  scheduleSlots,
  onClose,
  onSave,
  onDelete,
}) => {
  const [batch, setBatch] = useState<string>(editor.batch || availableBatches[0] || '');
  const [day, setDay] = useState<DayOfWeek>(editor.day);
  const [startHour, setStartHour] = useState<number>(editor.startHour);
  const [sessionType, setSessionType] = useState<SessionType>(editor.sessionType);
  const [courseId, setCourseId] = useState<string>(editor.courseId);
  const [customTitle, setCustomTitle] = useState<string>(editor.customTitle);
  const [teacherId, setTeacherId] = useState<string>(editor.teacherId);
  const [roomId, setRoomId] = useState<string>(editor.roomId);
  const [formError, setFormError] = useState<string>('');

  const batchCourses = useMemo(
    () => courses.filter((c) => c.batch === batch),
    [courses, batch]
  );
  const otherCourses = useMemo(
    () => courses.filter((c) => c.batch !== batch),
    [courses, batch]
  );

  const selectedCourse = useMemo(
    () => (courseId !== '__custom__' ? courses.find((c) => c.id === courseId) : undefined),
    [courses, courseId]
  );

  const selectedRoom = useMemo(
    () => (roomId ? rooms.find((r) => r.id === roomId) : undefined),
    [rooms, roomId]
  );

  const durationHours: 1 | 3 = sessionType === 'lab' ? 3 : 1;

  const handleBatchChange = (nextBatch: string) => {
    setBatch(nextBatch);
    const nextBatchCourses = courses.filter((c) => c.batch === nextBatch);
    if (nextBatchCourses.length > 0 && !nextBatchCourses.some((c) => c.id === courseId)) {
      setCourseId(nextBatchCourses[0].id);
    }
  };

  const handleSessionTypeChange = (nextType: SessionType) => {
    setSessionType(nextType);
    if (nextType === 'lab' && !isValidLabStartHour(startHour)) {
      setStartHour(11);
    }
  };

  const resolvedAutoTeachers = useMemo(
    () =>
      resolveSlotTeachers(
        {
          courseId: courseId !== '__custom__' ? courseId : undefined,
          sessionType,
          teacherId: undefined,
        },
        courses,
        assignments,
        teachers
      ),
    [courseId, sessionType, courses, assignments, teachers]
  );

  const courseMap = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  // Room availability map for the currently chosen day & time window
  const roomAvailabilityMap = useMemo(() => {
    const map = new Map<
      string,
      { available: boolean; conflictLabel?: string }
    >();
    const candStart = startHour;
    const candEnd = startHour + durationHours;

    for (const r of rooms) {
      let conflictLabel: string | undefined;
      for (const s of scheduleSlots) {
        if (editor.editingSlotId && s.id === editor.editingSlotId) continue;
        if (s.day !== day) continue;
        const sStart = s.startHour;
        const sEnd = s.startHour + s.durationHours;
        if (!(candStart < sEnd && sStart < candEnd)) continue;
        const slotRoom = resolveSlotRoom(s, rooms);
        if (slotRoom?.id === r.id) {
          const c = s.courseId ? courseMap.get(s.courseId) : undefined;
          conflictLabel = `${s.batch}${c ? ` (${c.code})` : ''}`;
          break;
        }
      }
      map.set(r.id, {
        available: !conflictLabel,
        conflictLabel,
      });
    }
    return map;
  }, [rooms, scheduleSlots, day, startHour, durationHours, editor.editingSlotId, courseMap]);

  const availableRoomCount = useMemo(() => {
    let count = 0;
    for (const r of rooms) {
      if (roomAvailabilityMap.get(r.id)?.available) count++;
    }
    return count;
  }, [rooms, roomAvailabilityMap]);

  const conflictCheck = useMemo(
    () =>
      checkScheduleConflicts(
        {
          batch,
          day,
          startHour,
          durationHours,
          sessionType,
          courseId: courseId !== '__custom__' ? courseId : undefined,
          teacherId: teacherId || undefined,
          roomId: roomId || undefined,
        },
        scheduleSlots,
        courses,
        assignments,
        teachers,
        rooms,
        editor.editingSlotId
      ),
    [
      batch,
      day,
      startHour,
      durationHours,
      sessionType,
      courseId,
      teacherId,
      roomId,
      scheduleSlots,
      courses,
      assignments,
      teachers,
      rooms,
      editor.editingSlotId,
    ]
  );

  const roomTypeMismatchNote = useMemo(() => {
    if (!selectedRoom) return '';
    if (sessionType === 'lab' && selectedRoom.type === 'class') {
      return `Room ${selectedRoom.roomNumber} is registered as a Class room, not a Lab.`;
    }
    if (sessionType === 'theory' && selectedRoom.type === 'lab') {
      return `Room ${selectedRoom.roomNumber} is registered as a Lab.`;
    }
    return '';
  }, [selectedRoom, sessionType]);

  const hasBlockingConflict =
    conflictCheck.outOfBounds ||
    conflictCheck.batchConflicts.length > 0 ||
    conflictCheck.roomConflicts.length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!batch.trim()) {
      setFormError('Please select or enter a batch.');
      return;
    }
    if (courseId === '__custom__' && !customTitle.trim()) {
      setFormError('Please select a course or enter a session title.');
      return;
    }
    if (conflictCheck.outOfBounds) {
      setFormError('Classes must fit within 9:00 AM – 2:00 PM.');
      return;
    }
    if (conflictCheck.batchConflicts.length > 0) {
      setFormError('This time window overlaps an existing class in this batch.');
      return;
    }
    if (conflictCheck.roomConflicts.length > 0) {
      setFormError('The selected room is already booked during this time window.');
      return;
    }

    onSave({
      batch: batch.trim(),
      day,
      startHour,
      durationHours,
      sessionType,
      courseId: courseId !== '__custom__' ? courseId : undefined,
      customTitle: courseId === '__custom__' ? customTitle.trim() : undefined,
      teacherId: teacherId || undefined,
      roomId: roomId || undefined,
      room: selectedRoom?.roomNumber || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="schedule-modal-title" className="text-base font-semibold text-slate-900">
              {editor.editingSlotId ? 'Edit Scheduled Class' : 'Schedule Class'}
              {batch ? ` · ${batch}` : ''}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {formatTimeRange(startHour, durationHours)} on {day}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4">
          {/* Batch selector when scheduling from Room Schedule */}
          {!lockBatch && (
            <div>
              <label
                htmlFor="slot-batch"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Batch
              </label>
              {availableBatches.length > 0 ? (
                <select
                  id="slot-batch"
                  value={batch}
                  onChange={(e) => handleBatchChange(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {availableBatches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="slot-batch"
                  type="text"
                  value={batch}
                  onChange={(e) => setBatch(e.target.value)}
                  placeholder="e.g. BSCS-2026-A"
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              )}
            </div>
          )}

          {/* Course Selector */}
          <div>
            <label
              htmlFor="slot-course"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Course
            </label>
            <select
              id="slot-course"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {batchCourses.length > 0 && (
                <optgroup label={`Courses in ${batch}`}>
                  {batchCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.title} ({c.creditInput})
                    </option>
                  ))}
                </optgroup>
              )}
              {otherCourses.length > 0 && (
                <optgroup label="Other Catalog Courses">
                  {otherCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.title} ({c.batch})
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="__custom__">Custom Session / Seminar...</option>
            </select>
          </div>

          {courseId === '__custom__' && (
            <div>
              <label
                htmlFor="slot-custom-title"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Session Title
              </label>
              <input
                id="slot-custom-title"
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. FYP Lab / Department Seminar"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}

          {/* Session Type */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Session Type & Duration
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => handleSessionTypeChange('theory')}
                className={`rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  sessionType === 'theory'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Theory (1 hour slot)
              </button>
              <button
                type="button"
                onClick={() => handleSessionTypeChange('lab')}
                className={`rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  sessionType === 'lab'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lab (3 consecutive hours)
              </button>
            </div>
            {selectedCourse && sessionType === 'lab' && selectedCourse.labCredits === 0 && (
              <p className="mt-1.5 text-[11px] text-amber-700">
                Note: {selectedCourse.code} is listed as {selectedCourse.creditInput} (0 lab credits) in the catalog.
              </p>
            )}
          </div>

          {/* Day & Start Time */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="slot-day"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Day (Mon – Sat)
              </label>
              <select
                id="slot-day"
                value={day}
                onChange={(e) => setDay(e.target.value as DayOfWeek)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {SCHEDULE_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="slot-start-hour"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Start Time {sessionType === 'lab' ? '(3h block)' : '(1h slot)'}
              </label>
              <select
                id="slot-start-hour"
                value={startHour}
                onChange={(e) => setStartHour(Number(e.target.value))}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {SCHEDULE_HOURS.map((h) => {
                  const invalidForLab = sessionType === 'lab' && !isValidLabStartHour(h);
                  const testConflicts = checkScheduleConflicts(
                    {
                      batch,
                      day,
                      startHour: h,
                      durationHours,
                      sessionType,
                    },
                    scheduleSlots,
                    courses,
                    assignments,
                    teachers,
                    rooms,
                    editor.editingSlotId
                  );
                  const occupied = !invalidForLab && testConflicts.batchConflicts.length > 0;
                  return (
                    <option key={h} value={h} disabled={invalidForLab}>
                      {formatClockHour(h)} – {formatClockHour(h + (sessionType === 'lab' ? 3 : 1))}
                      {invalidForLab ? ' (Past 2 PM)' : occupied ? ' (Batch Busy)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Instructor & Room */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="slot-teacher"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Instructor
              </label>
              <select
                id="slot-teacher"
                value={teacherId}
                onChange={(e) => setTeacherId(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">
                  {resolvedAutoTeachers.length > 0
                    ? `Assigned: ${resolvedAutoTeachers.map((t) => t.name).join(', ')}`
                    : 'Unassigned / Follow Assignment'}
                </option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.designation})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="slot-room"
                  className="block text-xs font-medium text-slate-700"
                >
                  Room / Lab
                </label>
                {rooms.length > 0 && (
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    {availableRoomCount}/{rooms.length} free
                  </span>
                )}
              </div>
              <select
                id="slot-room"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">No Room Assigned</option>
                {rooms.map((r) => {
                  const status = roomAvailabilityMap.get(r.id);
                  return (
                    <option key={r.id} value={r.id}>
                      {r.roomNumber} · {r.block} ({formatRoomType(r.type)}, Cap {r.capacity})
                      {status?.available
                        ? ' — Free'
                        : ` — Booked: ${status?.conflictLabel}`}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {roomTypeMismatchNote && conflictCheck.roomConflicts.length === 0 && (
            <p className="text-[11px] text-amber-700">{roomTypeMismatchNote}</p>
          )}

          {/* Batch Overlap Error */}
          {conflictCheck.batchConflicts.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Slot already occupied in {batch}:</p>
                <p className="mt-0.5">
                  {conflictCheck.batchConflicts
                    .map((c) => {
                      const cc = c.courseId ? courseMap.get(c.courseId) : undefined;
                      return `${cc ? cc.code : c.customTitle ?? 'Class'} (${formatTimeRange(
                        c.startHour,
                        c.durationHours
                      )})`;
                    })
                    .join(', ')}
                </p>
              </div>
            </div>
          )}

          {/* Room Clash Error */}
          {conflictCheck.roomConflicts.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">
                  Room clash: {conflictCheck.roomConflicts[0].roomLabel} is unavailable
                </p>
                <ul className="mt-0.5 space-y-0.5">
                  {conflictCheck.roomConflicts.map((rc, idx) => (
                    <li key={idx}>
                      Booked by {rc.conflictingSlot.batch}{' '}
                      {rc.conflictingCourse ? `(${rc.conflictingCourse.code})` : ''} from{' '}
                      {formatTimeRange(
                        rc.conflictingSlot.startHour,
                        rc.conflictingSlot.durationHours
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Cross-Batch Teacher Clash Warning */}
          {!hasBlockingConflict && conflictCheck.teacherConflicts.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Instructor schedule overlap detected:</p>
                <ul className="mt-0.5 space-y-0.5">
                  {conflictCheck.teacherConflicts.map((tc, idx) => (
                    <li key={idx}>
                      {tc.teacher.name} is scheduled in {tc.conflictingSlot.batch}{' '}
                      {tc.conflictingCourse ? `(${tc.conflictingCourse.code})` : ''} at{' '}
                      {formatTimeRange(
                        tc.conflictingSlot.startHour,
                        tc.conflictingSlot.durationHours
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {formError && <p className="text-xs font-medium text-red-600">{formError}</p>}

          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div>
              {onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Slot
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={hasBlockingConflict}
                className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {editor.editingSlotId ? 'Save Changes' : 'Add to Schedule'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
