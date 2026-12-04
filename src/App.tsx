import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  DoorOpen,
  Download,
  FileSpreadsheet,
  GitPullRequest,
  Lock,
  LogOut,
  Menu,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AdminAuthModal } from './components/AdminAuthModal';
import { AssignCourseView } from './components/AssignCourseView';
import { BatchScheduleView } from './components/BatchScheduleView';
import { CoursesView } from './components/CoursesView';
import { DashboardView } from './components/DashboardView';
import { ExcelImportModal, type ExcelImportTab } from './components/ExcelImportModal';
import { FacultyView } from './components/FacultyView';
import { RoomScheduleView } from './components/RoomScheduleView';
import { RoomsView } from './components/RoomsView';
import {
  DEFAULT_THRESHOLDS,
  SEED_ASSIGNMENTS,
  SEED_COURSES,
  SEED_ROOMS,
  SEED_SCHEDULE,
  SEED_TEACHERS,
} from './data/seedData';
import type {
  AssignmentScope,
  Course,
  CourseAssignment,
  DepartmentThresholds,
  NavSection,
  Room,
  ScheduleSlot,
  Teacher,
} from './types/workload';
import { buildTeacherWorkloadSummaries, generateId } from './utils/calculations';
import {
  exportWorkloadSummaryExcel,
  type CompleteWorkbookImportData,
} from './utils/excel';

interface NavItemConfig {
  id: NavSection;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'dashboard',
    label: 'Workload Dashboard',
    breadcrumb: 'Workload Summary',
    icon: BarChart3,
  },
  {
    id: 'schedule',
    label: 'Batch Schedule',
    breadcrumb: 'Batch Timetable',
    icon: CalendarDays,
  },
  {
    id: 'room-schedule',
    label: 'Room Schedule',
    breadcrumb: 'Room Timetable',
    icon: DoorOpen,
  },
  {
    id: 'assign',
    label: 'Assign Courses',
    breadcrumb: 'Course Assignment',
    icon: GitPullRequest,
  },
  {
    id: 'courses',
    label: 'Courses',
    breadcrumb: 'Course Catalog',
    icon: BookOpen,
  },
  {
    id: 'faculty',
    label: 'Faculty',
    breadcrumb: 'Faculty Directory',
    icon: Users,
  },
  {
    id: 'rooms',
    label: 'Rooms',
    breadcrumb: 'Rooms & Labs Directory',
    icon: Building2,
  },
];

const VIEWER_NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'schedule',
    label: 'Class Schedule',
    breadcrumb: 'Class Schedule',
    icon: CalendarDays,
  },
  {
    id: 'room-schedule',
    label: 'Room Schedule',
    breadcrumb: 'Room Schedule',
    icon: DoorOpen,
  },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('schedule');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // In-memory admin session state (never stored in browser storage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);

  const isAdmin = Boolean(authToken);

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [assignments, setAssignments] = useState<CourseAssignment[]>([]);
  const [thresholds, setThresholds] = useState<DepartmentThresholds>(DEFAULT_THRESHOLDS);
  const [scheduleSlots, setScheduleSlots] = useState<ScheduleSlot[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);

  const [preselectedTeacherId, setPreselectedTeacherId] = useState<string | undefined>(
    undefined
  );
  const [preselectedRoomId, setPreselectedRoomId] = useState<string | undefined>(
    undefined
  );
  const [excelModalState, setExcelModalState] = useState<{
    open: boolean;
    tab: ExcelImportTab;
  }>({ open: false, tab: 'courses' });

  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<string>('');

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 4500);
  };

  const fetchPublicSchedules = async () => {
    const res = await fetch('/api/schedules');
    if (!res.ok) return;
    const data = (await res.json()) as {
      courses: Course[];
      teachers: Teacher[];
      assignments: CourseAssignment[];
      rooms: Room[];
      scheduleSlots: ScheduleSlot[];
    };
    setCourses(data.courses ?? []);
    setTeachers(data.teachers ?? []);
    setAssignments(data.assignments ?? []);
    setRooms(data.rooms ?? []);
    setScheduleSlots(data.scheduleSlots ?? []);
  };

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      try {
        const [statusRes, schedulesRes] = await Promise.all([
          fetch('/api/auth/status'),
          fetch('/api/schedules'),
        ]);

        if (cancelled) return;

        if (statusRes.ok) {
          const statusData = (await statusRes.json()) as {
            adminConfigured?: boolean;
          };
          setAdminConfigured(Boolean(statusData.adminConfigured));
        }

        if (schedulesRes.ok) {
          const scheduleData = (await schedulesRes.json()) as {
            courses: Course[];
            teachers: Teacher[];
            assignments: CourseAssignment[];
            rooms: Room[];
            scheduleSlots: ScheduleSlot[];
          };
          setCourses(scheduleData.courses ?? []);
          setTeachers(scheduleData.teachers ?? []);
          setAssignments(scheduleData.assignments ?? []);
          setRooms(scheduleData.rooms ?? []);
          setScheduleSlots(scheduleData.scheduleSlots ?? []);
        }
      } catch {
        if (!cancelled) {
          showNotice('Could not load schedule data from the server.');
        }
      } finally {
        if (!cancelled) {
          setInitialLoading(false);
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSessionExpired = () => {
    setAuthToken(null);
    setAdminUsername(null);
    setConfirmClear(false);
    setExcelModalState({ open: false, tab: 'courses' });
    setActiveNav((prev) =>
      prev === 'schedule' || prev === 'room-schedule' ? prev : 'schedule'
    );
    showNotice('Admin session expired. Please sign in again.');
  };

  const persistEndpoint = async (endpoint: string, payload: unknown) => {
    if (!authToken) return;
    try {
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.status === 401) {
        handleSessionExpired();
        return;
      }

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        showNotice(errBody.error || 'Failed to save changes to the server.');
      }
    } catch {
      showNotice('Network error while saving changes to the server.');
    }
  };

  const persistWorkspace = (next: {
    teachers: Teacher[];
    courses: Course[];
    assignments: CourseAssignment[];
    rooms: Room[];
    scheduleSlots: ScheduleSlot[];
    thresholds: DepartmentThresholds;
  }) => {
    void persistEndpoint('/api/workspace', next);
  };

  const handleAuthSuccess = async ({
    token,
    username,
  }: {
    token: string;
    username: string;
  }) => {
    setAuthToken(token);
    setAdminUsername(username);
    setAdminConfigured(true);
    setAuthModalOpen(false);

    try {
      const res = await fetch('/api/workspace', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          teachers: Teacher[];
          courses: Course[];
          assignments: CourseAssignment[];
          rooms: Room[];
          scheduleSlots: ScheduleSlot[];
          thresholds: DepartmentThresholds;
        };
        setTeachers(data.teachers ?? []);
        setCourses(data.courses ?? []);
        setAssignments(data.assignments ?? []);
        setRooms(data.rooms ?? []);
        setScheduleSlots(data.scheduleSlots ?? []);
        setThresholds(data.thresholds ?? DEFAULT_THRESHOLDS);
      }
    } catch {
      showNotice('Signed in, but could not refresh workspace data.');
    }

    setActiveNav('dashboard');
    showNotice(`Signed in as ${username}. Full editing enabled.`);
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setAdminUsername(null);
    setConfirmClear(false);
    setExcelModalState({ open: false, tab: 'courses' });
    setActiveNav((prev) =>
      prev === 'schedule' || prev === 'room-schedule' ? prev : 'schedule'
    );
    void fetchPublicSchedules();
    showNotice('Signed out. Viewing mode enabled.');
  };

  const summaries = useMemo(
    () => buildTeacherWorkloadSummaries(teachers, courses, assignments, thresholds),
    [teachers, courses, assignments, thresholds]
  );

  const visibleNavItems = isAdmin ? ADMIN_NAV_ITEMS : VIEWER_NAV_ITEMS;

  const handleNavigate = (section: NavSection, teacherId?: string) => {
    if (!isAdmin && section !== 'schedule' && section !== 'room-schedule') {
      return;
    }
    setPreselectedTeacherId(teacherId);
    setActiveNav(section);
    setMobileMenuOpen(false);
  };

  // Threshold update
  const handleUpdateThresholds = (nextThresholds: DepartmentThresholds) => {
    if (!isAdmin) return;
    setThresholds(nextThresholds);
    void persistEndpoint('/api/data/thresholds', { thresholds: nextThresholds });
  };

  // Course CRUD
  const handleAddCourse = (course: Omit<Course, 'id'>) => {
    if (!isAdmin) return;
    const nextCourses = [{ ...course, id: generateId('c') }, ...courses];
    setCourses(nextCourses);
    void persistEndpoint('/api/data/courses', { courses: nextCourses });
    showNotice(`Added ${course.code} (${course.creditInput}) to catalog.`);
  };

  const handleUpdateCourse = (id: string, patch: Omit<Course, 'id'>) => {
    if (!isAdmin) return;
    const nextCourses = courses.map((c) => (c.id === id ? { ...patch, id } : c));
    setCourses(nextCourses);
    void persistEndpoint('/api/data/courses', { courses: nextCourses });
    showNotice(`Updated ${patch.code}.`);
  };

  const handleDeleteCourse = (id: string) => {
    if (!isAdmin) return;
    const nextCourses = courses.filter((c) => c.id !== id);
    const nextAssignments = assignments.filter((a) => a.courseId !== id);
    const nextSlots = scheduleSlots.filter((s) => s.courseId !== id);
    setCourses(nextCourses);
    setAssignments(nextAssignments);
    setScheduleSlots(nextSlots);
    persistWorkspace({
      teachers,
      courses: nextCourses,
      assignments: nextAssignments,
      rooms,
      scheduleSlots: nextSlots,
      thresholds,
    });
  };

  // Teacher CRUD
  const handleAddTeacher = (teacher: Omit<Teacher, 'id'>) => {
    if (!isAdmin) return;
    const nextTeachers = [...teachers, { ...teacher, id: generateId('t') }];
    setTeachers(nextTeachers);
    void persistEndpoint('/api/data/teachers', { teachers: nextTeachers });
    showNotice(`Added ${teacher.name} (${teacher.designation}).`);
  };

  const handleUpdateTeacher = (id: string, patch: Omit<Teacher, 'id'>) => {
    if (!isAdmin) return;
    const nextTeachers = teachers.map((t) => (t.id === id ? { ...patch, id } : t));
    setTeachers(nextTeachers);
    void persistEndpoint('/api/data/teachers', { teachers: nextTeachers });
    showNotice(`Updated ${patch.name}.`);
  };

  const handleDeleteTeacher = (id: string) => {
    if (!isAdmin) return;
    const nextTeachers = teachers.filter((t) => t.id !== id);
    const nextAssignments = assignments.filter((a) => a.teacherId !== id);
    setTeachers(nextTeachers);
    setAssignments(nextAssignments);
    persistWorkspace({
      teachers: nextTeachers,
      courses,
      assignments: nextAssignments,
      rooms,
      scheduleSlots,
      thresholds,
    });
  };

  // Assignment CRUD
  const handleAssignCourse = (
    courseId: string,
    teacherId: string,
    scope: AssignmentScope
  ) => {
    if (!isAdmin) return;
    const newAssignment: CourseAssignment = {
      id: generateId('a'),
      courseId,
      teacherId,
      scope,
      assignedAt: new Date().toISOString(),
    };
    const nextAssignments = [...assignments, newAssignment];
    setAssignments(nextAssignments);
    void persistEndpoint('/api/data/assignments', { assignments: nextAssignments });
  };

  const handleRemoveAssignment = (assignmentId: string) => {
    if (!isAdmin) return;
    const nextAssignments = assignments.filter((a) => a.id !== assignmentId);
    setAssignments(nextAssignments);
    void persistEndpoint('/api/data/assignments', { assignments: nextAssignments });
  };

  // Room CRUD
  const handleAddRoom = (room: Omit<Room, 'id'>) => {
    if (!isAdmin) return;
    const nextRooms = [...rooms, { ...room, id: generateId('r') }];
    setRooms(nextRooms);
    void persistEndpoint('/api/data/rooms', { rooms: nextRooms });
    showNotice(`Added room ${room.roomNumber} (${room.block}).`);
  };

  const handleUpdateRoom = (id: string, patch: Omit<Room, 'id'>) => {
    if (!isAdmin) return;
    const nextRooms = rooms.map((r) => (r.id === id ? { ...patch, id } : r));
    const nextSlots = scheduleSlots.map((s) =>
      s.roomId === id ? { ...s, room: patch.roomNumber } : s
    );
    setRooms(nextRooms);
    setScheduleSlots(nextSlots);
    persistWorkspace({
      teachers,
      courses,
      assignments,
      rooms: nextRooms,
      scheduleSlots: nextSlots,
      thresholds,
    });
    showNotice(`Updated room ${patch.roomNumber}.`);
  };

  const handleDeleteRoom = (id: string) => {
    if (!isAdmin) return;
    const nextRooms = rooms.filter((r) => r.id !== id);
    const nextSlots = scheduleSlots.map((s) =>
      s.roomId === id ? { ...s, roomId: undefined, room: undefined } : s
    );
    setRooms(nextRooms);
    setScheduleSlots(nextSlots);
    persistWorkspace({
      teachers,
      courses,
      assignments,
      rooms: nextRooms,
      scheduleSlots: nextSlots,
      thresholds,
    });
  };

  // Schedule CRUD
  const handleAddSlot = (slot: Omit<ScheduleSlot, 'id'>) => {
    if (!isAdmin) return;
    const nextSlots = [...scheduleSlots, { ...slot, id: generateId('s') }];
    setScheduleSlots(nextSlots);
    void persistEndpoint('/api/data/schedule', { scheduleSlots: nextSlots });
    showNotice(
      `Scheduled ${slot.sessionType === 'lab' ? '3h Lab' : '1h Theory'} on ${slot.day} for ${slot.batch}.`
    );
  };

  const handleUpdateSlot = (id: string, slot: Omit<ScheduleSlot, 'id'>) => {
    if (!isAdmin) return;
    const nextSlots = scheduleSlots.map((s) => (s.id === id ? { ...slot, id } : s));
    setScheduleSlots(nextSlots);
    void persistEndpoint('/api/data/schedule', { scheduleSlots: nextSlots });
    showNotice(`Updated ${slot.batch} schedule slot on ${slot.day}.`);
  };

  const handleDeleteSlot = (id: string) => {
    if (!isAdmin) return;
    const nextSlots = scheduleSlots.filter((s) => s.id !== id);
    setScheduleSlots(nextSlots);
    void persistEndpoint('/api/data/schedule', { scheduleSlots: nextSlots });
  };

  const handleClearBatchSchedule = (batch: string) => {
    if (!isAdmin) return;
    const nextSlots = scheduleSlots.filter((s) => s.batch !== batch);
    setScheduleSlots(nextSlots);
    void persistEndpoint('/api/data/schedule', { scheduleSlots: nextSlots });
    showNotice(`Cleared schedule for ${batch}.`);
  };

  // Excel Imports
  const handleImportCourses = (
    imported: Omit<Course, 'id'>[],
    mode: 'append' | 'replace'
  ) => {
    if (!isAdmin) return;
    const withIds: Course[] = imported.map((c) => ({ ...c, id: generateId('c') }));
    if (mode === 'replace') {
      setCourses(withIds);
      setAssignments([]);
      setScheduleSlots([]);
      persistWorkspace({
        teachers,
        courses: withIds,
        assignments: [],
        rooms,
        scheduleSlots: [],
        thresholds,
      });
      showNotice(`Replaced catalog with ${withIds.length} courses from Excel.`);
    } else {
      const nextCourses = [...courses, ...withIds];
      setCourses(nextCourses);
      void persistEndpoint('/api/data/courses', { courses: nextCourses });
      showNotice(`Imported ${withIds.length} courses from Excel.`);
    }
  };

  const handleImportTeachers = (
    imported: Omit<Teacher, 'id'>[],
    mode: 'append' | 'replace'
  ) => {
    if (!isAdmin) return;
    const withIds: Teacher[] = imported.map((t) => ({ ...t, id: generateId('t') }));
    if (mode === 'replace') {
      setTeachers(withIds);
      setAssignments([]);
      persistWorkspace({
        teachers: withIds,
        courses,
        assignments: [],
        rooms,
        scheduleSlots,
        thresholds,
      });
      showNotice(`Replaced faculty roster with ${withIds.length} teachers from Excel.`);
    } else {
      const nextTeachers = [...teachers, ...withIds];
      setTeachers(nextTeachers);
      void persistEndpoint('/api/data/teachers', { teachers: nextTeachers });
      showNotice(`Imported ${withIds.length} teachers from Excel.`);
    }
  };

  const handleImportRooms = (
    imported: Omit<Room, 'id'>[],
    mode: 'append' | 'replace'
  ) => {
    if (!isAdmin) return;
    const withIds: Room[] = imported.map((r) => ({ ...r, id: generateId('r') }));
    if (mode === 'replace') {
      const nextSlots = scheduleSlots.map((s) => ({ ...s, roomId: undefined }));
      setRooms(withIds);
      setScheduleSlots(nextSlots);
      persistWorkspace({
        teachers,
        courses,
        assignments,
        rooms: withIds,
        scheduleSlots: nextSlots,
        thresholds,
      });
      showNotice(`Replaced room directory with ${withIds.length} rooms from Excel.`);
    } else {
      const nextRooms = [...rooms, ...withIds];
      setRooms(nextRooms);
      void persistEndpoint('/api/data/rooms', { rooms: nextRooms });
      showNotice(`Imported ${withIds.length} rooms from Excel.`);
    }
  };

  const handleImportCompleteWorkbook = (
    data: CompleteWorkbookImportData,
    mode: 'append' | 'replace'
  ) => {
    if (!isAdmin) return;
    if (mode === 'replace') {
      setTeachers(data.teachers);
      setCourses(data.courses);
      setAssignments(data.assignments);
      setRooms(data.rooms);
      setScheduleSlots(data.scheduleSlots);
      persistWorkspace({
        teachers: data.teachers,
        courses: data.courses,
        assignments: data.assignments,
        rooms: data.rooms,
        scheduleSlots: data.scheduleSlots,
        thresholds,
      });
      showNotice(
        `Restored workbook: ${data.courses.length} courses, ${data.teachers.length} teachers, ${data.rooms.length} rooms, ${data.scheduleSlots.length} schedule slots.`
      );
      return;
    }

    const mergedTeachers = [...teachers];
    const teacherIdMap = new Map<string, string>();
    for (const impT of data.teachers) {
      const existing = mergedTeachers.find(
        (t) => t.name.trim().toLowerCase() === impT.name.trim().toLowerCase()
      );
      if (existing) {
        teacherIdMap.set(impT.id, existing.id);
      } else {
        mergedTeachers.push(impT);
        teacherIdMap.set(impT.id, impT.id);
      }
    }

    const mergedCourses = [...courses];
    const courseIdMap = new Map<string, string>();
    for (const impC of data.courses) {
      const existing = mergedCourses.find(
        (c) =>
          c.code.trim().toUpperCase() === impC.code.trim().toUpperCase() &&
          c.batch.trim().toLowerCase() === impC.batch.trim().toLowerCase()
      );
      if (existing) {
        courseIdMap.set(impC.id, existing.id);
      } else {
        mergedCourses.push(impC);
        courseIdMap.set(impC.id, impC.id);
      }
    }

    const mergedRooms = [...rooms];
    const roomIdMap = new Map<string, string>();
    for (const impR of data.rooms) {
      const existing = mergedRooms.find(
        (r) =>
          r.roomNumber.trim().toLowerCase() === impR.roomNumber.trim().toLowerCase() &&
          r.block.trim().toLowerCase() === impR.block.trim().toLowerCase()
      );
      if (existing) {
        roomIdMap.set(impR.id, existing.id);
      } else {
        mergedRooms.push(impR);
        roomIdMap.set(impR.id, impR.id);
      }
    }

    const mergedAssignments = [...assignments];
    for (const impA of data.assignments) {
      const mappedCourseId = courseIdMap.get(impA.courseId) ?? impA.courseId;
      const mappedTeacherId = teacherIdMap.get(impA.teacherId) ?? impA.teacherId;
      const exists = mergedAssignments.some(
        (a) =>
          a.courseId === mappedCourseId &&
          a.teacherId === mappedTeacherId &&
          a.scope === impA.scope
      );
      if (!exists) {
        mergedAssignments.push({
          ...impA,
          courseId: mappedCourseId,
          teacherId: mappedTeacherId,
        });
      }
    }

    const mergedSlots = [...scheduleSlots];
    for (const impS of data.scheduleSlots) {
      const mappedCourseId = impS.courseId
        ? courseIdMap.get(impS.courseId) ?? impS.courseId
        : undefined;
      const mappedTeacherId = impS.teacherId
        ? teacherIdMap.get(impS.teacherId) ?? impS.teacherId
        : undefined;
      const mappedRoomId = impS.roomId
        ? roomIdMap.get(impS.roomId) ?? impS.roomId
        : undefined;
      mergedSlots.push({
        ...impS,
        courseId: mappedCourseId,
        teacherId: mappedTeacherId,
        roomId: mappedRoomId,
      });
    }

    setTeachers(mergedTeachers);
    setCourses(mergedCourses);
    setAssignments(mergedAssignments);
    setRooms(mergedRooms);
    setScheduleSlots(mergedSlots);
    persistWorkspace({
      teachers: mergedTeachers,
      courses: mergedCourses,
      assignments: mergedAssignments,
      rooms: mergedRooms,
      scheduleSlots: mergedSlots,
      thresholds,
    });
    showNotice('Merged workbook data into current workspace.');
  };

  const handleLoadSampleData = () => {
    if (!isAdmin) return;
    setTeachers(SEED_TEACHERS);
    setCourses(SEED_COURSES);
    setAssignments(SEED_ASSIGNMENTS);
    setThresholds(DEFAULT_THRESHOLDS);
    setRooms(SEED_ROOMS);
    setScheduleSlots(SEED_SCHEDULE);
    setConfirmClear(false);
    persistWorkspace({
      teachers: SEED_TEACHERS,
      courses: SEED_COURSES,
      assignments: SEED_ASSIGNMENTS,
      rooms: SEED_ROOMS,
      scheduleSlots: SEED_SCHEDULE,
      thresholds: DEFAULT_THRESHOLDS,
    });
    showNotice('Loaded sample Computer Science department schedule.');
  };

  const handleClearAll = () => {
    if (!isAdmin) return;
    setTeachers([]);
    setCourses([]);
    setAssignments([]);
    setRooms([]);
    setScheduleSlots([]);
    setConfirmClear(false);
    persistWorkspace({
      teachers: [],
      courses: [],
      assignments: [],
      rooms: [],
      scheduleSlots: [],
      thresholds,
    });
    showNotice('Cleared all courses, teachers, rooms, assignments, and schedules.');
  };

  const effectiveNav: NavSection =
    isAdmin || activeNav === 'schedule' || activeNav === 'room-schedule'
      ? activeNav
      : 'schedule';

  const currentNav =
    visibleNavItems.find((item) => item.id === effectiveNav) ?? visibleNavItems[0];

  const authButtonLabel = adminConfigured ? 'Admin Sign In' : 'Create Admin Account';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-6">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            FacultyLoad
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Primary navigation">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = effectiveNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 ${isActive ? 'text-blue-700' : 'text-slate-400'}`}
                  />
                  <span>{item.label}</span>
                </span>
                {isAdmin && item.id === 'courses' && (
                  <span className="font-mono-tabular text-xs text-slate-400">
                    {courses.length}
                  </span>
                )}
                {isAdmin && item.id === 'faculty' && (
                  <span className="font-mono-tabular text-xs text-slate-400">
                    {teachers.length}
                  </span>
                )}
                {isAdmin && item.id === 'rooms' && (
                  <span className="font-mono-tabular text-xs text-slate-400">
                    {rooms.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Role & Data Controls */}
        <div className="border-t border-slate-200 p-4 space-y-2">
          {isAdmin ? (
            <>
              <button
                type="button"
                onClick={handleLoadSampleData}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
                Load Sample Data
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-slate-500 hover:bg-red-50 hover:text-red-700 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear All Data
                </button>
              ) : (
                <div className="rounded-md border border-red-200 bg-red-50 p-2.5 space-y-2">
                  <p className="text-xs text-red-800 font-medium">
                    Clear all courses and teachers?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="flex-1 rounded bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <p className="px-3 text-xs text-slate-500 truncate">
                  Signed in as <span className="font-medium text-slate-800">{adminUsername}</span>
                </p>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5 text-slate-500" />
                  Sign Out
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2.5">
              <p className="px-1 text-xs text-slate-500 leading-relaxed">
                Viewing schedules in read-only mode. Sign in as admin to manage courses, rooms, and timetables.
              </p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                {adminConfigured ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                {authButtonLabel}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex w-64 flex-col bg-white border-r border-slate-200">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                FacultyLoad
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = effectiveNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-slate-200 p-4">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleSignOut();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out ({adminUsername})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalOpen(true);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {authButtonLabel}
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">
                {isAdmin ? 'Department Workload' : 'Schedule Viewer'}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {currentNav.breadcrumb}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const defaultTab: ExcelImportTab =
                      effectiveNav === 'faculty'
                        ? 'teachers'
                        : effectiveNav === 'rooms'
                          ? 'rooms'
                          : effectiveNav === 'courses'
                            ? 'courses'
                            : 'complete';
                    setExcelModalState({
                      open: true,
                      tab: defaultTab,
                    });
                  }}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-4 w-4 text-slate-500" />
                  <span>Import Excel</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    exportWorkloadSummaryExcel(
                      summaries,
                      courses,
                      teachers,
                      scheduleSlots,
                      rooms,
                      assignments
                    );
                    showNotice('Exported faculty_workload_summary.xlsx');
                  }}
                  className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-4 w-4" />
                  <span>Export Summary</span>
                </button>

                <button
                  type="button"
                  onClick={handleSignOut}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  title={`Signed in as ${adminUsername}`}
                >
                  <LogOut className="h-4 w-4 text-slate-500" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <span className="hidden md:inline text-xs font-medium text-slate-500 mr-1 whitespace-nowrap">
                  View-Only Mode
                </span>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {adminConfigured ? (
                    <Lock className="h-4 w-4" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  <span>{authButtonLabel}</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 py-6 sm:px-8 max-w-[1440px] w-full mx-auto">
          {notice && (
            <div className="mb-5 flex items-center justify-between rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice('')}
                className="text-blue-700 hover:text-blue-900"
                aria-label="Dismiss message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {initialLoading ? (
            <div className="rounded-lg border border-slate-200 bg-white px-8 py-16 text-center text-sm text-slate-500">
              Loading schedules...
            </div>
          ) : (
            <>
              {isAdmin && effectiveNav === 'dashboard' && (
                <DashboardView
                  teachers={teachers}
                  courses={courses}
                  assignments={assignments}
                  thresholds={thresholds}
                  onUpdateThresholds={handleUpdateThresholds}
                  onRemoveAssignment={handleRemoveAssignment}
                  onNavigate={handleNavigate}
                  onLoadSampleData={handleLoadSampleData}
                  onExportSummary={() => {
                    exportWorkloadSummaryExcel(
                      summaries,
                      courses,
                      teachers,
                      scheduleSlots,
                      rooms,
                      assignments
                    );
                    showNotice('Exported faculty_workload_summary.xlsx');
                  }}
                />
              )}

              {effectiveNav === 'schedule' && (
                <BatchScheduleView
                  courses={courses}
                  teachers={teachers}
                  assignments={assignments}
                  rooms={rooms}
                  scheduleSlots={scheduleSlots}
                  readOnly={!isAdmin}
                  onAddSlot={handleAddSlot}
                  onUpdateSlot={handleUpdateSlot}
                  onDeleteSlot={handleDeleteSlot}
                  onClearBatch={handleClearBatchSchedule}
                  onNavigate={(sec) => handleNavigate(sec)}
                />
              )}

              {effectiveNav === 'room-schedule' && (
                <RoomScheduleView
                  rooms={rooms}
                  courses={courses}
                  teachers={teachers}
                  assignments={assignments}
                  scheduleSlots={scheduleSlots}
                  preselectedRoomId={preselectedRoomId}
                  readOnly={!isAdmin}
                  onAddSlot={handleAddSlot}
                  onUpdateSlot={handleUpdateSlot}
                  onDeleteSlot={handleDeleteSlot}
                  onNavigate={(sec) => handleNavigate(sec)}
                />
              )}

              {isAdmin && effectiveNav === 'assign' && (
                <AssignCourseView
                  courses={courses}
                  teachers={teachers}
                  assignments={assignments}
                  thresholds={thresholds}
                  preselectedTeacherId={preselectedTeacherId}
                  onAssign={handleAssignCourse}
                  onRemoveAssignment={handleRemoveAssignment}
                  onNavigate={(sec) => handleNavigate(sec)}
                />
              )}

              {isAdmin && effectiveNav === 'courses' && (
                <CoursesView
                  courses={courses}
                  teachers={teachers}
                  assignments={assignments}
                  onAddCourse={handleAddCourse}
                  onUpdateCourse={handleUpdateCourse}
                  onDeleteCourse={handleDeleteCourse}
                  onOpenExcelImport={() =>
                    setExcelModalState({ open: true, tab: 'courses' })
                  }
                />
              )}

              {isAdmin && effectiveNav === 'faculty' && (
                <FacultyView
                  teachers={teachers}
                  courses={courses}
                  assignments={assignments}
                  thresholds={thresholds}
                  onAddTeacher={handleAddTeacher}
                  onUpdateTeacher={handleUpdateTeacher}
                  onDeleteTeacher={handleDeleteTeacher}
                  onOpenExcelImport={() =>
                    setExcelModalState({ open: true, tab: 'teachers' })
                  }
                />
              )}

              {isAdmin && effectiveNav === 'rooms' && (
                <RoomsView
                  rooms={rooms}
                  scheduleSlots={scheduleSlots}
                  onAddRoom={handleAddRoom}
                  onUpdateRoom={handleUpdateRoom}
                  onDeleteRoom={handleDeleteRoom}
                  onOpenExcelImport={() =>
                    setExcelModalState({ open: true, tab: 'rooms' })
                  }
                  onViewRoomSchedule={(roomId) => {
                    setPreselectedRoomId(roomId);
                    handleNavigate('room-schedule');
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      {isAdmin && (
        <ExcelImportModal
          isOpen={excelModalState.open}
          initialTab={excelModalState.tab}
          onClose={() => setExcelModalState((s) => ({ ...s, open: false }))}
          onImportCourses={handleImportCourses}
          onImportTeachers={handleImportTeachers}
          onImportRooms={handleImportRooms}
          onImportCompleteWorkbook={handleImportCompleteWorkbook}
        />
      )}

      <AdminAuthModal
        isOpen={authModalOpen}
        adminConfigured={adminConfigured}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(auth) => void handleAuthSuccess(auth)}
      />
    </div>
  );
}
