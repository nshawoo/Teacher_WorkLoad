import type {
  Course,
  CourseAssignment,
  DayOfWeek,
  Room,
  RoomType,
  ScheduleSlot,
  SessionType,
  Teacher,
} from '../types/workload';
import { computeAssignmentDetail } from './calculations';

export const SCHEDULE_DAYS: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

// 9 AM to 2 PM -> 5 hourly slots: 9–10, 10–11, 11–12, 12–1, 1–2
export const SCHEDULE_HOURS = [9, 10, 11, 12, 13] as const;
export const SCHEDULE_START_HOUR = 9;
export const SCHEDULE_END_HOUR = 14; // 2:00 PM

export function formatClockHour(hour24: number): string {
  if (hour24 === 12) return '12:00 PM';
  if (hour24 > 12) return `${hour24 - 12}:00 PM`;
  return `${hour24}:00 AM`;
}

export function formatShortClockHour(hour24: number): string {
  if (hour24 === 12) return '12:00';
  if (hour24 > 12) return `${hour24 - 12}:00`;
  return `${hour24}:00`;
}

export function formatTimeRange(startHour: number, durationHours: number): string {
  return `${formatClockHour(startHour)} – ${formatClockHour(startHour + durationHours)}`;
}

export function isValidLabStartHour(startHour: number): boolean {
  return startHour >= SCHEDULE_START_HOUR && startHour + 3 <= SCHEDULE_END_HOUR;
}

export function formatRoomType(type: RoomType): string {
  if (type === 'lab') return 'Lab';
  if (type === 'class') return 'Class';
  return 'Other';
}

export function parseRoomType(raw: string): RoomType | null {
  const norm = String(raw ?? '').trim().toLowerCase();
  if (!norm) return null;
  if (norm === 'lab' || norm.includes('lab')) return 'lab';
  if (
    norm === 'class' ||
    norm === 'classroom' ||
    norm === 'lecture' ||
    norm.includes('class') ||
    norm.includes('lecture')
  ) {
    return 'class';
  }
  if (norm === 'other' || norm.includes('hall') || norm.includes('seminar') || norm.includes('auditorium')) {
    return 'other';
  }
  return null;
}

export function resolveSlotRoom(
  slot: Pick<ScheduleSlot, 'roomId' | 'room'>,
  rooms: Room[]
): Room | undefined {
  if (slot.roomId) {
    const byId = rooms.find((r) => r.id === slot.roomId);
    if (byId) return byId;
  }
  if (slot.room) {
    const target = slot.room.trim().toLowerCase();
    const byNumber = rooms.find(
      (r) =>
        r.roomNumber.trim().toLowerCase() === target ||
        `room ${r.roomNumber}`.trim().toLowerCase() === target
    );
    if (byNumber) return byNumber;
  }
  return undefined;
}

export function formatSlotRoomLabel(
  slot: Pick<ScheduleSlot, 'roomId' | 'room'>,
  rooms: Room[]
): string {
  const resolved = resolveSlotRoom(slot, rooms);
  if (resolved) {
    return `${resolved.roomNumber}${resolved.block ? ` (${resolved.block})` : ''}`;
  }
  return slot.room?.trim() ?? '';
}

export interface OccupiedCellEntry {
  slot: ScheduleSlot;
  isStart: boolean;
}

/**
 * Returns a lookup map keyed by `${day}-${hour}` for a specific batch.
 */
export function buildBatchGridMap(
  slots: ScheduleSlot[],
  batch: string
): Map<string, OccupiedCellEntry> {
  const map = new Map<string, OccupiedCellEntry>();
  for (const slot of slots) {
    if (slot.batch !== batch) continue;
    for (let offset = 0; offset < slot.durationHours; offset++) {
      const hour = slot.startHour + offset;
      map.set(`${slot.day}-${hour}`, {
        slot,
        isStart: offset === 0,
      });
    }
  }
  return map;
}

/**
 * Returns a lookup map keyed by `${day}-${hour}` for a specific room.
 */
export function buildRoomGridMap(
  slots: ScheduleSlot[],
  roomId: string,
  rooms: Room[]
): Map<string, OccupiedCellEntry> {
  const map = new Map<string, OccupiedCellEntry>();
  for (const slot of slots) {
    const resolved = resolveSlotRoom(slot, rooms);
    if (resolved?.id !== roomId) continue;
    for (let offset = 0; offset < slot.durationHours; offset++) {
      const hour = slot.startHour + offset;
      map.set(`${slot.day}-${hour}`, {
        slot,
        isStart: offset === 0,
      });
    }
  }
  return map;
}

/**
 * Resolves the teacher(s) responsible for a scheduled slot.
 */
export function resolveSlotTeachers(
  slot: Pick<ScheduleSlot, 'courseId' | 'sessionType' | 'teacherId'>,
  courses: Course[],
  assignments: CourseAssignment[],
  teachers: Teacher[]
): Teacher[] {
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  if (slot.teacherId) {
    const explicit = teacherMap.get(slot.teacherId);
    return explicit ? [explicit] : [];
  }

  if (!slot.courseId) return [];
  const course = courses.find((c) => c.id === slot.courseId);
  if (!course) return [];

  const matched: Teacher[] = [];
  for (const a of assignments) {
    if (a.courseId !== course.id) continue;
    const detail = computeAssignmentDetail(a, course);
    const matches =
      slot.sessionType === 'theory' ? detail.theoryCredits > 0 : detail.labCredits > 0;
    if (matches) {
      const t = teacherMap.get(a.teacherId);
      if (t && !matched.some((existing) => existing.id === t.id)) {
        matched.push(t);
      }
    }
  }

  return matched;
}

export interface ScheduleConflictResult {
  batchConflicts: ScheduleSlot[];
  teacherConflicts: Array<{
    teacher: Teacher;
    conflictingSlot: ScheduleSlot;
    conflictingCourse?: Course;
  }>;
  roomConflicts: Array<{
    room?: Room;
    roomLabel: string;
    conflictingSlot: ScheduleSlot;
    conflictingCourse?: Course;
  }>;
  outOfBounds: boolean;
}

export function checkScheduleConflicts(
  candidate: {
    batch: string;
    day: DayOfWeek;
    startHour: number;
    durationHours: 1 | 3;
    sessionType: SessionType;
    courseId?: string;
    teacherId?: string;
    roomId?: string;
    room?: string;
  },
  allSlots: ScheduleSlot[],
  courses: Course[],
  assignments: CourseAssignment[],
  teachers: Teacher[],
  rooms: Room[],
  excludeSlotId?: string
): ScheduleConflictResult {
  const outOfBounds =
    candidate.startHour < SCHEDULE_START_HOUR ||
    candidate.startHour + candidate.durationHours > SCHEDULE_END_HOUR;

  const candidateStart = candidate.startHour;
  const candidateEnd = candidate.startHour + candidate.durationHours;

  const batchConflicts: ScheduleSlot[] = [];
  const teacherConflicts: ScheduleConflictResult['teacherConflicts'] = [];
  const roomConflicts: ScheduleConflictResult['roomConflicts'] = [];

  const candidateTeachers = resolveSlotTeachers(candidate, courses, assignments, teachers);
  const candidateTeacherIds = new Set(candidateTeachers.map((t) => t.id));
  const candidateRoom = resolveSlotRoom(candidate, rooms);
  const candidateRoomKey = candidateRoom
    ? `id:${candidateRoom.id}`
    : candidate.room?.trim()
      ? `name:${candidate.room.trim().toLowerCase()}`
      : '';

  const courseMap = new Map(courses.map((c) => [c.id, c]));

  for (const existing of allSlots) {
    if (excludeSlotId && existing.id === excludeSlotId) continue;
    if (existing.day !== candidate.day) continue;

    const existingStart = existing.startHour;
    const existingEnd = existing.startHour + existing.durationHours;
    const overlaps = candidateStart < existingEnd && existingStart < candidateEnd;

    if (!overlaps) continue;

    if (existing.batch === candidate.batch) {
      batchConflicts.push(existing);
    } else if (candidateTeacherIds.size > 0) {
      const existingTeachers = resolveSlotTeachers(existing, courses, assignments, teachers);
      for (const t of existingTeachers) {
        if (candidateTeacherIds.has(t.id)) {
          teacherConflicts.push({
            teacher: t,
            conflictingSlot: existing,
            conflictingCourse: existing.courseId ? courseMap.get(existing.courseId) : undefined,
          });
        }
      }
    }

    if (candidateRoomKey) {
      const existingRoom = resolveSlotRoom(existing, rooms);
      const existingRoomKey = existingRoom
        ? `id:${existingRoom.id}`
        : existing.room?.trim()
          ? `name:${existing.room.trim().toLowerCase()}`
          : '';
      if (existingRoomKey && existingRoomKey === candidateRoomKey) {
        roomConflicts.push({
          room: existingRoom ?? candidateRoom,
          roomLabel:
            existingRoom?.roomNumber ??
            candidateRoom?.roomNumber ??
            existing.room ??
            candidate.room ??
            'Room',
          conflictingSlot: existing,
          conflictingCourse: existing.courseId ? courseMap.get(existing.courseId) : undefined,
        });
      }
    }
  }

  return { batchConflicts, teacherConflicts, roomConflicts, outOfBounds };
}

export interface BatchCourseProgress {
  course: Course;
  requiredTheoryHours: number;
  scheduledTheoryHours: number;
  requiredLabHours: number;
  scheduledLabHours: number;
}

export function getBatchCourseProgress(
  batch: string,
  courses: Course[],
  slots: ScheduleSlot[]
): BatchCourseProgress[] {
  const batchCourses = courses.filter((c) => c.batch === batch);
  const batchSlots = slots.filter((s) => s.batch === batch);

  return batchCourses.map((course) => {
    const courseSlots = batchSlots.filter((s) => s.courseId === course.id);
    const scheduledTheoryHours = courseSlots
      .filter((s) => s.sessionType === 'theory')
      .reduce((sum, s) => sum + s.durationHours, 0);
    const scheduledLabHours = courseSlots
      .filter((s) => s.sessionType === 'lab')
      .reduce((sum, s) => sum + s.durationHours, 0);

    return {
      course,
      requiredTheoryHours: course.theoryCredits * 1,
      scheduledTheoryHours,
      requiredLabHours: course.labCredits * 3,
      scheduledLabHours,
    };
  });
}

export function getRoomBookedHours(
  roomId: string,
  slots: ScheduleSlot[],
  rooms: Room[]
): number {
  let hours = 0;
  for (const slot of slots) {
    const resolved = resolveSlotRoom(slot, rooms);
    if (resolved?.id === roomId) {
      hours += slot.durationHours;
    }
  }
  return hours;
}
