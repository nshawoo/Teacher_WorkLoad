import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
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
  Teacher,
} from '../types/workload';
import {
  buildRoomGridMap,
  checkScheduleConflicts,
  formatClockHour,
  formatRoomType,
  formatShortClockHour,
  formatTimeRange,
  getRoomBookedHours,
  resolveSlotRoom,
  resolveSlotTeachers,
  SCHEDULE_DAYS,
  SCHEDULE_HOURS,
} from '../utils/schedule';
import { exportRoomScheduleExcel } from '../utils/excel';
import { ScheduleSlotModal, type ScheduleEditorState } from './ScheduleSlotModal';

interface RoomScheduleViewProps {
  rooms: Room[];
  courses: Course[];
  teachers: Teacher[];
  assignments: CourseAssignment[];
  scheduleSlots: ScheduleSlot[];
  preselectedRoomId?: string;
  readOnly?: boolean;
  onAddSlot: (slot: Omit<ScheduleSlot, 'id'>) => void;
  onUpdateSlot: (id: string, slot: Omit<ScheduleSlot, 'id'>) => void;
  onDeleteSlot: (id: string) => void;
  onNavigate: (section: NavSection) => void;
}

export const RoomScheduleView: React.FC<RoomScheduleViewProps> = ({
  rooms,
  courses,
  teachers,
  assignments,
  scheduleSlots,
  preselectedRoomId,
  readOnly = false,
  onAddSlot,
  onUpdateSlot,
  onDeleteSlot,
  onNavigate,
}) => {
  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    preselectedRoomId || rooms[0]?.id || ''
  );

  useEffect(() => {
    if (preselectedRoomId && rooms.some((r) => r.id === preselectedRoomId)) {
      setSelectedRoomId(preselectedRoomId);
    }
  }, [preselectedRoomId, rooms]);

  useEffect(() => {
    if (rooms.length > 0 && !rooms.some((r) => r.id === selectedRoomId)) {
      setSelectedRoomId(rooms[0].id);
    } else if (rooms.length === 0 && selectedRoomId !== '') {
      setSelectedRoomId('');
    }
  }, [rooms, selectedRoomId]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId]
  );

  const availableBatches = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      if (c.batch.trim()) set.add(c.batch.trim());
    }
    for (const s of scheduleSlots) {
      if (s.batch.trim()) set.add(s.batch.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [courses, scheduleSlots]);

  const roomSlots = useMemo(() => {
    if (!selectedRoom) return [];
    return scheduleSlots.filter(
      (s) => resolveSlotRoom(s, rooms)?.id === selectedRoom.id
    );
  }, [scheduleSlots, selectedRoom, rooms]);

  const gridMap = useMemo(() => {
    if (!selectedRoom) return new Map();
    return buildRoomGridMap(scheduleSlots, selectedRoom.id, rooms);
  }, [scheduleSlots, selectedRoom, rooms]);

  const courseMap = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const totalWeeklySlots = SCHEDULE_DAYS.length * SCHEDULE_HOURS.length; // 30

  const roomStats = useMemo(() => {
    const theoryHours = roomSlots
      .filter((s) => s.sessionType === 'theory')
      .reduce((sum, s) => sum + s.durationHours, 0);
    const labHours = roomSlots
      .filter((s) => s.sessionType === 'lab')
      .reduce((sum, s) => sum + s.durationHours, 0);
    const bookedHours = theoryHours + labHours;
    return {
      theoryHours,
      labHours,
      bookedHours,
      freeSlots: Math.max(0, totalWeeklySlots - bookedHours),
    };
  }, [roomSlots, totalWeeklySlots]);

  // Detect any existing teacher or room clashes for slots in this room
  const slotConflictMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const slot of roomSlots) {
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
          `Room clash with ${rc.conflictingSlot.batch}${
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
      if (msgs.length > 0) map.set(slot.id, msgs);
    }
    return map;
  }, [roomSlots, scheduleSlots, courses, assignments, teachers, rooms]);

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

  const openBookRoomModal = (day: DayOfWeek = 'Monday', startHour = 9) => {
    const defaultBatch = availableBatches[0] ?? '';
    const batchCourse = courses.find((c) => c.batch === defaultBatch) ?? courses[0];
    const preferLab = selectedRoom?.type === 'lab' && startHour <= 11;

    setEditor({
      open: true,
      editingSlotId: undefined,
      batch: defaultBatch,
      day,
      startHour,
      sessionType: preferLab ? 'lab' : 'theory',
      courseId: batchCourse?.id ?? '__custom__',
      customTitle: '',
      teacherId: '',
      roomId: selectedRoom?.id ?? '',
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

  if (rooms.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-8 py-14 text-center">
        <h2 className="text-xl font-semibold text-slate-900">
          {readOnly ? 'No Room Schedules Available' : 'No Rooms Registered Yet'}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 leading-relaxed">
          {readOnly
            ? 'No classrooms or labs have been registered yet. Sign in as an administrator to add rooms and publish schedules.'
            : 'Add classrooms, labs, or seminar halls in the Rooms directory first to inspect their weekly occupancy and prevent room booking clashes.'}
        </p>
        {!readOnly && (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors"
            >
              Go to Rooms
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Room Selector & Actions */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label
                htmlFor="room-schedule-select"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                Selected Room Timetable
              </label>
              <select
                id="room-schedule-select"
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {rooms.map((r) => {
                  const booked = getRoomBookedHours(r.id, scheduleSlots, rooms);
                  return (
                    <option key={r.id} value={r.id}>
                      {r.roomNumber} · {r.block} ({formatRoomType(r.type)}, Cap {r.capacity}) —{' '}
                      {booked}/{totalWeeklySlots} hrs
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedRoom && (
              <div className="pt-4 hidden sm:flex items-center gap-2 text-xs text-slate-600">
                <span className="font-medium text-slate-900">{selectedRoom.block}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>{formatRoomType(selectedRoom.type)}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono-tabular">Capacity {selectedRoom.capacity}</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {selectedRoom && (
              <button
                type="button"
                onClick={() =>
                  exportRoomScheduleExcel(
                    selectedRoom,
                    scheduleSlots,
                    courses,
                    teachers,
                    assignments,
                    rooms
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                Export Room Timetable
              </button>
            )}

            {!readOnly && (
              <button
                type="button"
                onClick={() => openBookRoomModal('Monday', 9)}
                disabled={!selectedRoom}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Book This Room
              </button>
            )}
          </div>
        </div>

        {/* Quick Room Switcher & Occupancy Summary */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 bg-slate-50/60">
          <div className="flex flex-wrap items-center gap-1.5">
            {rooms.map((r) => {
              const isActive = r.id === selectedRoomId;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRoomId(r.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {r.roomNumber}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span className="font-mono-tabular">
              <strong className="text-slate-900">{roomStats.bookedHours}h</strong> booked
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono-tabular">
              {roomStats.theoryHours}h Theory + {roomStats.labHours}h Lab
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono-tabular text-slate-500">
              {roomStats.freeSlots} free slots
            </span>
          </div>
        </div>
      </section>

      {/* Schedule Timing Rules Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            Room Occupancy Grid:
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
            {readOnly
              ? `Read-only room occupancy view for ${selectedRoom?.roomNumber}`
              : `Click any empty slot to assign a batch class to ${selectedRoom?.roomNumber}`}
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

      {/* Room Weekly Grid */}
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
                              onClick={() => openBookRoomModal(day, hour)}
                              className="group flex h-[84px] w-full flex-col items-center justify-center rounded-md border border-dashed border-transparent text-slate-400 hover:border-blue-300 hover:bg-blue-50/40 hover:text-blue-700 transition-colors"
                              aria-label={`Book ${selectedRoom?.roomNumber} on ${day} at ${formatClockHour(hour)}`}
                            >
                              <Plus className="h-4 w-4 opacity-40 group-hover:opacity-100 transition-opacity" />
                              <span className="mt-1 text-[11px] font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                                Book slot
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
                                  <span className="font-semibold text-slate-900 truncate">
                                    {slot.batch}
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
                                  title="Remove booking"
                                  aria-label={`Remove ${slot.batch} on ${day}`}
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
                              <span className="font-mono-tabular">
                                {course ? course.code : 'Session'}
                              </span>{' '}
                              · {course ? course.title : slot.customTitle || 'Scheduled Class'}
                            </p>

                            {isLab && (
                              <p className="font-mono-tabular text-[11px] font-medium text-amber-900/80 pt-0.5">
                                {formatTimeRange(slot.startHour, slot.durationHours)}
                              </p>
                            )}
                          </div>

                          <div className="mt-2 space-y-1 pt-1 border-t border-slate-900/5">
                            <div className="text-[11px] text-slate-600 truncate font-medium">
                              {slotTeachers.length > 0
                                ? slotTeachers.map((t) => t.name).join(', ')
                                : 'Unassigned'}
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

      {/* All Rooms Weekly Utilization Summary */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              All Rooms Availability Overview
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Weekly utilization out of 30 available slots (Monday – Saturday, 9:00 AM – 2:00 PM).
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              Manage Rooms
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="py-3 pl-5 pr-3">Room Number</th>
                <th className="px-3 py-3">Block</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3 text-right">Capacity</th>
                <th className="px-3 py-3 text-right">Booked Hrs</th>
                <th className="px-3 py-3 text-right">Free Slots</th>
                <th className="py-3 pl-3 pr-5 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rooms.map((r) => {
                const booked = getRoomBookedHours(r.id, scheduleSlots, rooms);
                const free = Math.max(0, totalWeeklySlots - booked);
                const isSelected = r.id === selectedRoomId;
                return (
                  <tr
                    key={r.id}
                    className={isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'}
                  >
                    <td className="py-2.5 pl-5 pr-3 font-medium text-slate-900">
                      {r.roomNumber}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{r.block}</td>
                    <td className="px-3 py-2.5 text-xs font-medium text-slate-700">
                      {formatRoomType(r.type)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-600">
                      {r.capacity}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-medium text-slate-900">
                      {booked}h
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-600">
                      {free} / {totalWeeklySlots}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedRoomId(r.id)}
                        className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                      >
                        {isSelected ? 'Viewing' : 'View Grid'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {!readOnly && editor.open && (
        <ScheduleSlotModal
          editor={editor}
          availableBatches={availableBatches}
          lockBatch={false}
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
