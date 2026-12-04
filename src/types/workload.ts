export type AssignmentScope = 'full' | 'theory' | 'lab';

export type NavSection =
  | 'dashboard'
  | 'schedule'
  | 'room-schedule'
  | 'assign'
  | 'courses'
  | 'faculty'
  | 'rooms';

export type RoomType = 'lab' | 'class' | 'other';

export interface Room {
  id: string;
  roomNumber: string;
  block: string;
  capacity: number;
  type: RoomType;
}

export type DayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday';

export type SessionType = 'theory' | 'lab';

export interface ScheduleSlot {
  id: string;
  batch: string;
  day: DayOfWeek;
  startHour: number; // 9..13 (9 AM to 2 PM, 1-hour slots)
  durationHours: 1 | 3; // 1 hr for theory, 3 consecutive hrs for lab
  sessionType: SessionType;
  courseId?: string;
  customTitle?: string;
  teacherId?: string;
  roomId?: string;
  room?: string;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  creditInput: string; // e.g. "2+1", "3+0", "0+1"
  theoryCredits: number;
  labCredits: number;
  batch: string;
}

export interface Teacher {
  id: string;
  name: string;
  designation: string;
}

export interface CourseAssignment {
  id: string;
  courseId: string;
  teacherId: string;
  scope: AssignmentScope;
  assignedAt: string;
}

export interface AssignmentWorkloadDetail {
  assignmentId: string;
  course: Course;
  scope: AssignmentScope;
  theoryCredits: number;
  labCredits: number;
  totalCredits: number;
  theoryContactHours: number; // 1 theory cr = 1 hr/wk
  labContactHours: number;    // 1 lab cr = 3 hrs/wk
  totalContactHours: number;
}

export type WorkloadStatus = 'Light' | 'Standard' | 'Overload';

export interface TeacherWorkloadSummary {
  teacher: Teacher;
  assignments: AssignmentWorkloadDetail[];
  courseCount: number;
  theoryCredits: number;
  labCredits: number;
  totalCredits: number;
  theoryContactHours: number;
  labContactHours: number;
  totalContactHours: number;
  status: WorkloadStatus;
}

export interface DepartmentThresholds {
  minContactHours: number; // below this is Light
  maxContactHours: number; // above this is Overload
}
