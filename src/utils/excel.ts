import * as XLSX from 'xlsx';
import type {
  AssignmentScope,
  Course,
  CourseAssignment,
  DayOfWeek,
  Room,
  RoomType,
  ScheduleSlot,
  SessionType,
  Teacher,
  TeacherWorkloadSummary,
} from '../types/workload';
import { calculateContactHours, generateId, parseCreditHours } from './calculations';
import {
  buildBatchGridMap,
  buildRoomGridMap,
  formatClockHour,
  formatRoomType,
  parseRoomType,
  resolveSlotRoom,
  resolveSlotTeachers,
  SCHEDULE_DAYS,
  SCHEDULE_HOURS,
} from './schedule';

export interface ExcelCourseParseResult {
  rows: Array<{
    rowNumber: number;
    code: string;
    title: string;
    creditInput: string;
    theoryCredits: number;
    labCredits: number;
    batch: string;
    valid: boolean;
    error?: string;
  }>;
  detectedColumns: string[];
}

export interface ExcelTeacherParseResult {
  rows: Array<{
    rowNumber: number;
    name: string;
    designation: string;
    valid: boolean;
    error?: string;
  }>;
  detectedColumns: string[];
}

export interface ExcelRoomParseResult {
  rows: Array<{
    rowNumber: number;
    roomNumber: string;
    block: string;
    capacity: number;
    type: RoomType;
    valid: boolean;
    error?: string;
  }>;
  detectedColumns: string[];
}

export interface CompleteWorkbookImportData {
  teachers: Teacher[];
  courses: Course[];
  assignments: CourseAssignment[];
  rooms: Room[];
  scheduleSlots: ScheduleSlot[];
  detectedSheets: string[];
  warnings: string[];
}

function normalizeHeader(header: string): string {
  return String(header ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function findColumnKey(
  normalizedMap: Map<string, string>,
  candidates: string[]
): string | undefined {
  for (const candidate of candidates) {
    if (normalizedMap.has(candidate)) {
      return normalizedMap.get(candidate);
    }
  }
  for (const [norm, original] of normalizedMap.entries()) {
    if (candidates.some((c) => norm.includes(c))) {
      return original;
    }
  }
  return undefined;
}

function buildNormalizedKeyMap(records: Record<string, unknown>[]): Map<string, string> {
  const normMap = new Map<string, string>();
  if (records.length === 0) return normMap;
  for (const k of Object.keys(records[0])) {
    normMap.set(normalizeHeader(k), k);
  }
  return normMap;
}

function sheetToJsonRecords(sheet: XLSX.WorkSheet): {
  records: Record<string, unknown>[];
  headers: string[];
} {
  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });
  const headerRows = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    defval: '',
  });
  const headers = (headerRows[0] ?? []).map((h) => String(h).trim()).filter(Boolean);
  return { records, headers };
}

async function readFirstSheetJson(file: File): Promise<{
  records: Record<string, unknown>[];
  headers: string[];
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('The uploaded Excel file contains no worksheets.');
  }
  return sheetToJsonRecords(workbook.Sheets[firstSheetName]);
}

export async function parseCoursesFromExcel(file: File): Promise<ExcelCourseParseResult> {
  const { records, headers } = await readFirstSheetJson(file);

  if (records.length === 0) {
    return { rows: [], detectedColumns: headers };
  }

  const normMap = buildNormalizedKeyMap(records);
  const codeKey = findColumnKey(normMap, ['coursecode', 'code', 'subjectcode', 'courseid']);
  const titleKey = findColumnKey(normMap, [
    'coursetitle',
    'title',
    'coursename',
    'subjectname',
    'subject',
    'name',
  ]);
  const creditKey = findColumnKey(normMap, [
    'credithours',
    'credithour',
    'credits',
    'credit',
    'crhrs',
    'ch',
    'cr',
  ]);
  const theoryKey = findColumnKey(normMap, ['theorycredits', 'theorycr', 'theory', 'lecture']);
  const labKey = findColumnKey(normMap, ['labcredits', 'labcr', 'lab', 'practical']);
  const batchKey = findColumnKey(normMap, ['batch', 'section', 'class', 'program', 'semester']);

  const rows = records.map((rec, index) => {
    const rowNumber = index + 2;
    const code = codeKey ? String(rec[codeKey] ?? '').trim() : '';
    const title = titleKey ? String(rec[titleKey] ?? '').trim() : '';
    const batch = batchKey ? String(rec[batchKey] ?? '').trim() : '';

    let rawCredit = creditKey ? String(rec[creditKey] ?? '').trim() : '';
    if (!rawCredit && (theoryKey || labKey)) {
      const tVal = theoryKey ? String(rec[theoryKey] ?? '0').trim() || '0' : '0';
      const lVal = labKey ? String(rec[labKey] ?? '0').trim() || '0' : '0';
      rawCredit = `${tVal}+${lVal}`;
    }

    const parsedCredit = parseCreditHours(rawCredit);
    const errors: string[] = [];

    if (!code) errors.push('Missing Course Code');
    if (!title) errors.push('Missing Course Title');
    if (!parsedCredit.valid) errors.push(parsedCredit.error ?? 'Invalid Credit Hours');
    if (!batch) errors.push('Missing Batch');

    return {
      rowNumber,
      code,
      title,
      creditInput: parsedCredit.valid ? parsedCredit.normalized : rawCredit,
      theoryCredits: parsedCredit.theoryCredits,
      labCredits: parsedCredit.labCredits,
      batch,
      valid: errors.length === 0,
      error: errors.length > 0 ? errors.join('; ') : undefined,
    };
  });

  return {
    rows,
    detectedColumns: headers,
  };
}

export async function parseTeachersFromExcel(file: File): Promise<ExcelTeacherParseResult> {
  const { records, headers } = await readFirstSheetJson(file);

  if (records.length === 0) {
    return { rows: [], detectedColumns: headers };
  }

  const normMap = buildNormalizedKeyMap(records);
  const nameKey = findColumnKey(normMap, [
    'teachername',
    'facultyname',
    'instructorname',
    'name',
    'teacher',
    'instructor',
    'faculty',
  ]);
  const designationKey = findColumnKey(normMap, [
    'designation',
    'rank',
    'title',
    'role',
    'position',
  ]);

  const rows = records.map((rec, index) => {
    const rowNumber = index + 2;
    const name = nameKey ? String(rec[nameKey] ?? '').trim() : '';
    const designation = designationKey ? String(rec[designationKey] ?? '').trim() : '';

    const errors: string[] = [];
    if (!name) errors.push('Missing Teacher Name');
    if (!designation) errors.push('Missing Designation');

    return {
      rowNumber,
      name,
      designation,
      valid: errors.length === 0,
      error: errors.length > 0 ? errors.join('; ') : undefined,
    };
  });

  return {
    rows,
    detectedColumns: headers,
  };
}

export async function parseRoomsFromExcel(file: File): Promise<ExcelRoomParseResult> {
  const { records, headers } = await readFirstSheetJson(file);

  if (records.length === 0) {
    return { rows: [], detectedColumns: headers };
  }

  const normMap = buildNormalizedKeyMap(records);
  const roomNumberKey = findColumnKey(normMap, [
    'roomnumber',
    'roomno',
    'roomname',
    'room',
    'number',
    'name',
  ]);
  const blockKey = findColumnKey(normMap, [
    'block',
    'building',
    'wing',
    'department',
    'floor',
    'location',
  ]);
  const capacityKey = findColumnKey(normMap, ['capacity', 'seats', 'cap', 'size']);
  const typeKey = findColumnKey(normMap, ['type', 'roomtype', 'category', 'kind']);

  const rows = records.map((rec, index) => {
    const rowNumber = index + 2;
    const roomNumber = roomNumberKey ? String(rec[roomNumberKey] ?? '').trim() : '';
    const block = blockKey ? String(rec[blockKey] ?? '').trim() : '';
    const rawCap = capacityKey ? String(rec[capacityKey] ?? '').trim() : '';
    const capacity = Number(rawCap);
    const rawType = typeKey ? String(rec[typeKey] ?? '').trim() : '';
    const parsedType = parseRoomType(rawType);

    const errors: string[] = [];
    if (!roomNumber) errors.push('Missing Room Number');
    if (!block) errors.push('Missing Block');
    if (!rawCap || !Number.isFinite(capacity) || capacity <= 0) {
      errors.push('Capacity must be a positive number');
    }
    if (!parsedType) {
      errors.push('Type must be Lab, Class, or Other');
    }

    return {
      rowNumber,
      roomNumber,
      block,
      capacity: Number.isFinite(capacity) && capacity > 0 ? Math.round(capacity) : 0,
      type: parsedType ?? 'class',
      valid: errors.length === 0,
      error: errors.length > 0 ? errors.join('; ') : undefined,
    };
  });

  return {
    rows,
    detectedColumns: headers,
  };
}

function parseSingleClockToken(token: string): number | null {
  const m = token.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const ampm = m[3]?.toLowerCase();
  if (ampm === 'pm' && hour < 12) hour += 12;
  if (ampm === 'am' && hour === 12) hour = 0;
  return hour;
}

function parseTimeRangeString(
  rawTime: string,
  sessionType: SessionType
): { startHour: number; durationHours: 1 | 3 } | null {
  const parts = String(rawTime ?? '')
    .split(/[–—-]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const start = parseSingleClockToken(parts[0]);
  if (start === null || start < 9 || start > 13) return null;

  let duration: 1 | 3 = sessionType === 'lab' ? 3 : 1;
  if (parts.length >= 2) {
    const end = parseSingleClockToken(parts[1]);
    if (end !== null && end > start) {
      const diff = end - start;
      if (diff === 3) duration = 3;
      else if (diff === 1) duration = 1;
    }
  }
  if (start + duration > 14) return null;
  return { startHour: start, durationHours: duration };
}

function normalizeDayOfWeek(rawDay: string): DayOfWeek | null {
  const norm = String(rawDay ?? '').trim().toLowerCase();
  const match = SCHEDULE_DAYS.find(
    (d) => d.toLowerCase() === norm || d.toLowerCase().startsWith(norm.slice(0, 3))
  );
  return match ?? null;
}

function parseAssignmentScopeLabel(raw: string): AssignmentScope {
  const norm = String(raw ?? '').trim().toLowerCase();
  if (norm.includes('theory') && norm.includes('lab')) return 'full';
  if (norm === 'full') return 'full';
  if (norm.includes('lab')) return 'lab';
  if (norm.includes('theory')) return 'theory';
  return 'full';
}

export async function parseCompleteWorkbookFromExcel(
  file: File
): Promise<CompleteWorkbookImportData> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });

  if (workbook.SheetNames.length === 0) {
    throw new Error('The uploaded Excel file contains no worksheets.');
  }

  const sheetByNormName = new Map<string, string>();
  for (const name of workbook.SheetNames) {
    sheetByNormName.set(normalizeHeader(name), name);
  }

  const findSheet = (candidates: string[]) => {
    for (const c of candidates) {
      if (sheetByNormName.has(c)) return workbook.Sheets[sheetByNormName.get(c)!];
    }
    return undefined;
  };

  const summarySheet = findSheet(['workloadsummary', 'summary', 'teachers', 'faculty']);
  const assignmentsSheet = findSheet(['courseassignments', 'assignments']);
  const catalogSheet = findSheet(['coursecatalog', 'courses']);
  const roomsSheet = findSheet(['rooms', 'roomdirectory', 'roomdetails']);
  const scheduleSheet = findSheet(['batchschedules', 'schedules', 'timetable', 'schedule']);

  if (!summarySheet && !assignmentsSheet && !catalogSheet && !roomsSheet && !scheduleSheet) {
    throw new Error(
      'No recognized sheets found. Expected sheets exported by Export Summary (Workload Summary, Course Assignments, Course Catalog, Rooms, Batch Schedules).'
    );
  }

  const warnings: string[] = [];
  const teachers: Teacher[] = [];
  const teacherByKey = new Map<string, Teacher>();

  const ensureTeacher = (name: string, designation: string): Teacher | null => {
    const cleanName = name.trim();
    if (!cleanName || cleanName.toUpperCase() === 'DEPARTMENT TOTAL') return null;
    const key = cleanName.toLowerCase();
    const existing = teacherByKey.get(key);
    if (existing) {
      if (!existing.designation && designation.trim()) {
        existing.designation = designation.trim();
      }
      return existing;
    }
    const created: Teacher = {
      id: generateId('t'),
      name: cleanName,
      designation: designation.trim() || 'Faculty',
    };
    teachers.push(created);
    teacherByKey.set(key, created);
    return created;
  };

  // 1. Teachers from Workload Summary
  if (summarySheet) {
    const { records } = sheetToJsonRecords(summarySheet);
    const normMap = buildNormalizedKeyMap(records);
    const nameKey = findColumnKey(normMap, ['teachername', 'name', 'teacher', 'facultyname']);
    const desigKey = findColumnKey(normMap, ['designation', 'rank', 'title', 'role']);
    for (const rec of records) {
      const name = nameKey ? String(rec[nameKey] ?? '').trim() : '';
      const desig = desigKey ? String(rec[desigKey] ?? '').trim() : '';
      if (!name || name.toUpperCase() === 'DEPARTMENT TOTAL') continue;
      ensureTeacher(name, desig);
    }
  }

  // 2. Courses from Course Catalog
  const courses: Course[] = [];
  const courseByCodeBatch = new Map<string, Course>();
  const ensureCourse = (
    code: string,
    title: string,
    creditInput: string,
    batch: string
  ): Course | null => {
    const cleanCode = code.trim().toUpperCase();
    const cleanBatch = batch.trim();
    if (!cleanCode || !cleanBatch) return null;
    const key = `${cleanCode}::${cleanBatch.toLowerCase()}`;
    const existing = courseByCodeBatch.get(key);
    if (existing) return existing;
    const parsed = parseCreditHours(creditInput);
    const created: Course = {
      id: generateId('c'),
      code: cleanCode,
      title: title.trim() || cleanCode,
      creditInput: parsed.valid ? parsed.normalized : creditInput || '3+0',
      theoryCredits: parsed.valid ? parsed.theoryCredits : 3,
      labCredits: parsed.valid ? parsed.labCredits : 0,
      batch: cleanBatch,
    };
    courses.push(created);
    courseByCodeBatch.set(key, created);
    return created;
  };

  if (catalogSheet) {
    const { records } = sheetToJsonRecords(catalogSheet);
    const normMap = buildNormalizedKeyMap(records);
    const codeKey = findColumnKey(normMap, ['coursecode', 'code']);
    const titleKey = findColumnKey(normMap, ['coursetitle', 'title']);
    const batchKey = findColumnKey(normMap, ['batch', 'section']);
    const creditKey = findColumnKey(normMap, ['credithours', 'credits', 'credit']);
    const theoryKey = findColumnKey(normMap, ['theorycredits']);
    const labKey = findColumnKey(normMap, ['labcredits']);

    records.forEach((rec, idx) => {
      if (rec['Info']) return;
      const code = codeKey ? String(rec[codeKey] ?? '').trim() : '';
      const title = titleKey ? String(rec[titleKey] ?? '').trim() : '';
      const batch = batchKey ? String(rec[batchKey] ?? '').trim() : '';
      let rawCredit = creditKey ? String(rec[creditKey] ?? '').trim() : '';
      if (!rawCredit && (theoryKey || labKey)) {
        rawCredit = `${theoryKey ? rec[theoryKey] : 0}+${labKey ? rec[labKey] : 0}`;
      }
      if (!code && !title) return;
      const parsed = parseCreditHours(rawCredit);
      if (!code || !batch || !parsed.valid) {
        warnings.push(`Course Catalog row ${idx + 2}: skipped incomplete or invalid row.`);
        return;
      }
      ensureCourse(code, title, parsed.normalized, batch);
    });
  }

  // 3. Course Assignments
  const assignments: CourseAssignment[] = [];
  if (assignmentsSheet) {
    const { records } = sheetToJsonRecords(assignmentsSheet);
    const normMap = buildNormalizedKeyMap(records);
    const tNameKey = findColumnKey(normMap, ['teachername', 'teacher']);
    const tDesigKey = findColumnKey(normMap, ['designation']);
    const cCodeKey = findColumnKey(normMap, ['coursecode', 'code']);
    const cTitleKey = findColumnKey(normMap, ['coursetitle', 'title']);
    const batchKey = findColumnKey(normMap, ['batch', 'section']);
    const creditsKey = findColumnKey(normMap, ['coursecredits', 'credithours', 'credits']);
    const scopeKey = findColumnKey(normMap, ['assignedscope', 'scope']);

    records.forEach((rec, idx) => {
      if (rec['Info']) return;
      const tName = tNameKey ? String(rec[tNameKey] ?? '').trim() : '';
      const tDesig = tDesigKey ? String(rec[tDesigKey] ?? '').trim() : '';
      const cCode = cCodeKey ? String(rec[cCodeKey] ?? '').trim() : '';
      const cTitle = cTitleKey ? String(rec[cTitleKey] ?? '').trim() : '';
      const batch = batchKey ? String(rec[batchKey] ?? '').trim() : '';
      const credits = creditsKey ? String(rec[creditsKey] ?? '').trim() : '3+0';
      const scopeRaw = scopeKey ? String(rec[scopeKey] ?? '').trim() : 'full';

      if (!tName || !cCode) return;
      const teacher = ensureTeacher(tName, tDesig);
      const course = ensureCourse(cCode, cTitle, credits, batch || 'General');
      if (!teacher || !course) {
        warnings.push(`Course Assignments row ${idx + 2}: missing teacher or course.`);
        return;
      }

      const scope = parseAssignmentScopeLabel(scopeRaw);
      const alreadyExists = assignments.some(
        (a) => a.courseId === course.id && a.teacherId === teacher.id && a.scope === scope
      );
      if (!alreadyExists) {
        assignments.push({
          id: generateId('a'),
          courseId: course.id,
          teacherId: teacher.id,
          scope,
          assignedAt: new Date().toISOString(),
        });
      }
    });
  }

  // 4. Rooms
  const rooms: Room[] = [];
  const roomByKey = new Map<string, Room>();
  const ensureRoom = (
    roomNumber: string,
    block: string,
    capacity: number,
    type: RoomType
  ): Room | null => {
    const cleanNum = roomNumber.trim();
    if (!cleanNum) return null;
    const cleanBlock = block.trim();
    const key = `${cleanNum.toLowerCase()}::${cleanBlock.toLowerCase()}`;
    const existing = roomByKey.get(key) ?? rooms.find((r) => r.roomNumber.toLowerCase() === cleanNum.toLowerCase() && (!cleanBlock || r.block.toLowerCase() === cleanBlock.toLowerCase()));
    if (existing) return existing;
    const created: Room = {
      id: generateId('r'),
      roomNumber: cleanNum,
      block: cleanBlock || 'Main Block',
      capacity: capacity > 0 ? capacity : 40,
      type,
    };
    rooms.push(created);
    roomByKey.set(key, created);
    return created;
  };

  if (roomsSheet) {
    const { records } = sheetToJsonRecords(roomsSheet);
    const normMap = buildNormalizedKeyMap(records);
    const numKey = findColumnKey(normMap, ['roomnumber', 'roomno', 'room']);
    const blockKey = findColumnKey(normMap, ['block', 'building']);
    const capKey = findColumnKey(normMap, ['capacity', 'seats']);
    const typeKey = findColumnKey(normMap, ['type', 'roomtype']);

    records.forEach((rec, idx) => {
      if (rec['Info']) return;
      const roomNumber = numKey ? String(rec[numKey] ?? '').trim() : '';
      const block = blockKey ? String(rec[blockKey] ?? '').trim() : '';
      const cap = capKey ? Number(String(rec[capKey] ?? '').trim()) : 40;
      const parsedType = typeKey ? parseRoomType(String(rec[typeKey] ?? '')) : 'class';
      if (!roomNumber) return;
      if (!parsedType) {
        warnings.push(`Rooms row ${idx + 2}: unrecognized type, defaulted to Class.`);
      }
      ensureRoom(
        roomNumber,
        block || 'Main Block',
        Number.isFinite(cap) && cap > 0 ? Math.round(cap) : 40,
        parsedType ?? 'class'
      );
    });
  }

  // 5. Batch Schedules
  const scheduleSlots: ScheduleSlot[] = [];
  if (scheduleSheet) {
    const { records } = sheetToJsonRecords(scheduleSheet);
    const normMap = buildNormalizedKeyMap(records);
    const batchKey = findColumnKey(normMap, ['batch', 'section']);
    const dayKey = findColumnKey(normMap, ['day']);
    const timeKey = findColumnKey(normMap, ['time', 'timeslot', 'slot']);
    const typeKey = findColumnKey(normMap, ['type', 'sessiontype']);
    const codeKey = findColumnKey(normMap, ['coursecode', 'code']);
    const titleKey = findColumnKey(normMap, ['coursetitle', 'title']);
    const teacherKey = findColumnKey(normMap, ['instructor', 'teacher', 'teachername']);
    const roomKey = findColumnKey(normMap, ['room', 'roomnumber']);
    const roomBlockKey = findColumnKey(normMap, ['roomblock', 'block']);

    records.forEach((rec, idx) => {
      if (rec['Info']) return;
      const batch = batchKey ? String(rec[batchKey] ?? '').trim() : '';
      const dayRaw = dayKey ? String(rec[dayKey] ?? '').trim() : '';
      const timeRaw = timeKey ? String(rec[timeKey] ?? '').trim() : '';
      const typeRaw = typeKey ? String(rec[typeKey] ?? '').trim().toLowerCase() : '';
      const code = codeKey ? String(rec[codeKey] ?? '').trim() : '';
      const title = titleKey ? String(rec[titleKey] ?? '').trim() : '';
      const instructor = teacherKey ? String(rec[teacherKey] ?? '').trim() : '';
      const roomName = roomKey ? String(rec[roomKey] ?? '').trim() : '';
      const roomBlock = roomBlockKey ? String(rec[roomBlockKey] ?? '').trim() : '';

      if (!batch && !dayRaw && !timeRaw) return;

      const day = normalizeDayOfWeek(dayRaw);
      const sessionType: SessionType = typeRaw.includes('lab') ? 'lab' : 'theory';
      const parsedTime = parseTimeRangeString(timeRaw, sessionType);

      if (!batch || !day || !parsedTime) {
        warnings.push(`Batch Schedules row ${idx + 2}: invalid batch, day, or time range.`);
        return;
      }

      const isCustom = !code || code.toLowerCase() === 'custom';
      const matchedCourse = !isCustom
        ? courseByCodeBatch.get(`${code.toUpperCase()}::${batch.toLowerCase()}`) ??
          courses.find((c) => c.code.toUpperCase() === code.toUpperCase())
        : undefined;

      let matchedTeacher: Teacher | undefined;
      if (instructor) {
        matchedTeacher =
          teacherByKey.get(instructor.toLowerCase()) ??
          ensureTeacher(instructor, 'Faculty') ??
          undefined;
      }

      let matchedRoom: Room | undefined;
      if (roomName) {
        matchedRoom =
          ensureRoom(
            roomName,
            roomBlock || 'Main Block',
            40,
            sessionType === 'lab' ? 'lab' : 'class'
          ) ?? undefined;
      }

      scheduleSlots.push({
        id: generateId('s'),
        batch,
        day,
        startHour: parsedTime.startHour,
        durationHours: parsedTime.durationHours,
        sessionType,
        courseId: matchedCourse?.id,
        customTitle: !matchedCourse ? title || code || 'Scheduled Session' : undefined,
        teacherId: matchedTeacher?.id,
        roomId: matchedRoom?.id,
        room: matchedRoom?.roomNumber ?? (roomName || undefined),
      });
    });
  }

  return {
    teachers,
    courses,
    assignments,
    rooms,
    scheduleSlots,
    detectedSheets: workbook.SheetNames,
    warnings,
  };
}

export function downloadCourseTemplate() {
  const data = [
    {
      'Course Code': 'CS-101',
      'Course Title': 'Programming Fundamentals',
      'Credit Hours': '2+1',
      Batch: 'BSCS-2026-A',
    },
    {
      'Course Code': 'CS-201',
      'Course Title': 'Data Structures & Algorithms',
      'Credit Hours': '3+1',
      Batch: 'BSCS-2025-A',
    },
    {
      'Course Code': 'CS-402',
      'Course Title': 'Theory of Automata',
      'Credit Hours': '3+0',
      Batch: 'BSCS-2023-A',
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(data);
  sheet['!cols'] = [{ wch: 15 }, { wch: 34 }, { wch: 15 }, { wch: 18 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Courses');
  XLSX.writeFile(wb, 'courses_template.xlsx');
}

export function downloadTeacherTemplate() {
  const data = [
    { 'Teacher Name': 'Dr. Ayesha Rahman', Designation: 'Professor' },
    { 'Teacher Name': 'Sanaullah Khan', Designation: 'Assistant Professor' },
    { 'Teacher Name': 'Hina Farooq', Designation: 'Lecturer' },
  ];
  const sheet = XLSX.utils.json_to_sheet(data);
  sheet['!cols'] = [{ wch: 28 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Teachers');
  XLSX.writeFile(wb, 'teachers_template.xlsx');
}

export function downloadRoomTemplate() {
  const data = [
    { 'Room Number': '104', Block: 'Academic Block A', Capacity: 60, Type: 'Class' },
    { 'Room Number': 'CS Lab 1', Block: 'Computing Block', Capacity: 40, Type: 'Lab' },
    { 'Room Number': 'Seminar Hall', Block: 'Admin Block', Capacity: 120, Type: 'Other' },
  ];
  const sheet = XLSX.utils.json_to_sheet(data);
  sheet['!cols'] = [{ wch: 18 }, { wch: 22 }, { wch: 12 }, { wch: 12 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Rooms');
  XLSX.writeFile(wb, 'rooms_template.xlsx');
}

export function exportWorkloadSummaryExcel(
  summaries: TeacherWorkloadSummary[],
  courses: Course[],
  teachers: Teacher[],
  scheduleSlots: ScheduleSlot[] = [],
  rooms: Room[] = [],
  assignments: CourseAssignment[] = []
) {
  const summaryRows: Array<{
    'Teacher Name': string;
    Designation: string;
    'Assigned Courses': number;
    'Theory Credit Hrs': number;
    'Lab Credit Hrs': number;
    'Total Credit Hrs': number;
    'Theory Contact Hrs/Wk (1:1)': number;
    'Lab Contact Hrs/Wk (1:3)': number;
    'Total Weekly Contact Hrs': number;
    'Workload Status': string;
  }> = summaries.map((s) => ({
    'Teacher Name': s.teacher.name,
    Designation: s.teacher.designation,
    'Assigned Courses': s.courseCount,
    'Theory Credit Hrs': s.theoryCredits,
    'Lab Credit Hrs': s.labCredits,
    'Total Credit Hrs': s.totalCredits,
    'Theory Contact Hrs/Wk (1:1)': s.theoryContactHours,
    'Lab Contact Hrs/Wk (1:3)': s.labContactHours,
    'Total Weekly Contact Hrs': s.totalContactHours,
    'Workload Status': s.status,
  }));

  const totals = summaries.reduce(
    (acc, s) => ({
      courses: acc.courses + s.courseCount,
      tCr: acc.tCr + s.theoryCredits,
      lCr: acc.lCr + s.labCredits,
      totCr: acc.totCr + s.totalCredits,
      tHrs: acc.tHrs + s.theoryContactHours,
      lHrs: acc.lHrs + s.labContactHours,
      totHrs: acc.totHrs + s.totalContactHours,
    }),
    { courses: 0, tCr: 0, lCr: 0, totCr: 0, tHrs: 0, lHrs: 0, totHrs: 0 }
  );

  summaryRows.push({
    'Teacher Name': 'DEPARTMENT TOTAL',
    Designation: `${teachers.length} Faculty`,
    'Assigned Courses': totals.courses,
    'Theory Credit Hrs': totals.tCr,
    'Lab Credit Hrs': totals.lCr,
    'Total Credit Hrs': totals.totCr,
    'Theory Contact Hrs/Wk (1:1)': totals.tHrs,
    'Lab Contact Hrs/Wk (1:3)': totals.lHrs,
    'Total Weekly Contact Hrs': totals.totHrs,
    'Workload Status': '',
  });

  const assignmentRows = summaries.flatMap((s) =>
    s.assignments.map((a) => ({
      'Teacher Name': s.teacher.name,
      Designation: s.teacher.designation,
      'Course Code': a.course.code,
      'Course Title': a.course.title,
      Batch: a.course.batch,
      'Course Credits': a.course.creditInput,
      'Assigned Scope':
        a.scope === 'full' ? 'Theory + Lab' : a.scope === 'theory' ? 'Theory Only' : 'Lab Only',
      'Theory Credit Hrs': a.theoryCredits,
      'Lab Credit Hrs': a.labCredits,
      'Theory Hrs/Wk': a.theoryContactHours,
      'Lab Hrs/Wk': a.labContactHours,
      'Total Contact Hrs/Wk': a.totalContactHours,
    }))
  );

  const catalogRows = courses.map((c) => {
    const ch = calculateContactHours(c.theoryCredits, c.labCredits);
    return {
      'Course Code': c.code,
      'Course Title': c.title,
      Batch: c.batch,
      'Credit Hours': c.creditInput,
      'Theory Credits': c.theoryCredits,
      'Lab Credits': c.labCredits,
      'Weekly Theory Hrs': ch.theoryContactHours,
      'Weekly Lab Hrs': ch.labContactHours,
      'Total Weekly Contact Hrs': ch.totalContactHours,
    };
  });

  const roomRows = rooms.map((r) => ({
    'Room Number': r.roomNumber,
    Block: r.block,
    Capacity: r.capacity,
    Type: formatRoomType(r.type),
  }));

  const wb = XLSX.utils.book_new();
  const s1 = XLSX.utils.json_to_sheet(summaryRows);
  s1['!cols'] = [
    { wch: 24 },
    { wch: 22 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 15 },
    { wch: 24 },
    { wch: 22 },
    { wch: 22 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, s1, 'Workload Summary');

  const s2 = XLSX.utils.json_to_sheet(
    assignmentRows.length > 0
      ? assignmentRows
      : [{ Info: 'No course assignments recorded yet.' }]
  );
  s2['!cols'] = [
    { wch: 22 },
    { wch: 20 },
    { wch: 13 },
    { wch: 30 },
    { wch: 15 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 13 },
    { wch: 13 },
    { wch: 12 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, s2, 'Course Assignments');

  const s3 = XLSX.utils.json_to_sheet(
    catalogRows.length > 0 ? catalogRows : [{ Info: 'No courses in catalog.' }]
  );
  s3['!cols'] = [
    { wch: 14 },
    { wch: 30 },
    { wch: 15 },
    { wch: 13 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 15 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, s3, 'Course Catalog');

  const sRooms = XLSX.utils.json_to_sheet(
    roomRows.length > 0 ? roomRows : [{ Info: 'No rooms registered.' }]
  );
  sRooms['!cols'] = [{ wch: 18 }, { wch: 22 }, { wch: 12 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, sRooms, 'Rooms');

  if (scheduleSlots.length > 0) {
    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const scheduleRows = [...scheduleSlots]
      .sort((a, b) => a.batch.localeCompare(b.batch) || a.startHour - b.startHour)
      .map((slot) => {
        const course = slot.courseId ? courseMap.get(slot.courseId) : undefined;
        const resolvedTeachers = resolveSlotTeachers(slot, courses, assignments, teachers);
        const resolvedRoom = resolveSlotRoom(slot, rooms);
        return {
          Batch: slot.batch,
          Day: slot.day,
          Time: `${formatClockHour(slot.startHour)} – ${formatClockHour(
            slot.startHour + slot.durationHours
          )}`,
          Type: slot.sessionType === 'lab' ? 'Lab (3h)' : 'Theory (1h)',
          'Course Code': course?.code ?? 'Custom',
          'Course Title': course?.title ?? slot.customTitle ?? '',
          Instructor: resolvedTeachers.map((t) => t.name).join(', '),
          Room: resolvedRoom?.roomNumber ?? slot.room ?? '',
          'Room Block': resolvedRoom?.block ?? '',
        };
      });
    const s4 = XLSX.utils.json_to_sheet(scheduleRows);
    s4['!cols'] = [
      { wch: 16 },
      { wch: 12 },
      { wch: 22 },
      { wch: 14 },
      { wch: 14 },
      { wch: 30 },
      { wch: 24 },
      { wch: 16 },
      { wch: 20 },
    ];
    XLSX.utils.book_append_sheet(wb, s4, 'Batch Schedules');
  }

  XLSX.writeFile(wb, 'faculty_workload_summary.xlsx');
}

export function exportBatchScheduleExcel(
  batch: string,
  slots: ScheduleSlot[],
  courses: Course[],
  teachers: Teacher[],
  assignments: CourseAssignment[],
  rooms: Room[] = []
) {
  const gridMap = buildBatchGridMap(slots, batch);
  const courseMap = new Map(courses.map((c) => [c.id, c]));

  const rows = SCHEDULE_HOURS.map((hour) => {
    const row: Record<string, string> = {
      Time: `${formatClockHour(hour)} – ${formatClockHour(hour + 1)}`,
    };
    for (const day of SCHEDULE_DAYS) {
      const entry = gridMap.get(`${day}-${hour}`);
      if (!entry) {
        row[day] = '';
      } else {
        const { slot } = entry;
        const course = slot.courseId ? courseMap.get(slot.courseId) : undefined;
        const resolved = resolveSlotTeachers(slot, courses, assignments, teachers);
        const resolvedRoom = resolveSlotRoom(slot, rooms);
        const label = course ? `${course.code} (${course.title})` : slot.customTitle || 'Class';
        const kind = slot.sessionType === 'lab' ? '[Lab 3h]' : '[Theory]';
        const teacherText = resolved.length > 0 ? ` — ${resolved.map((t) => t.name).join(', ')}` : '';
        const roomName = resolvedRoom
          ? `${resolvedRoom.roomNumber}, ${resolvedRoom.block}`
          : slot.room ?? '';
        const roomText = roomName ? ` (${roomName})` : '';
        row[day] = `${label} ${kind}${teacherText}${roomText}`;
      }
    }
    return row;
  });

  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet['!cols'] = [
    { wch: 22 },
    ...SCHEDULE_DAYS.map(() => ({ wch: 32 })),
  ];
  const wb = XLSX.utils.book_new();
  const safeSheetName = batch.replace(/[\\/*?:[\]]/g, '_').slice(0, 31) || 'Timetable';
  XLSX.utils.book_append_sheet(wb, sheet, safeSheetName);
  const safeFile = batch.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `${safeFile}_timetable.xlsx`);
}

export function exportRoomScheduleExcel(
  room: Room,
  slots: ScheduleSlot[],
  courses: Course[],
  teachers: Teacher[],
  assignments: CourseAssignment[],
  rooms: Room[]
) {
  const gridMap = buildRoomGridMap(slots, room.id, rooms);
  const courseMap = new Map(courses.map((c) => [c.id, c]));

  const rows = SCHEDULE_HOURS.map((hour) => {
    const row: Record<string, string> = {
      Time: `${formatClockHour(hour)} – ${formatClockHour(hour + 1)}`,
    };
    for (const day of SCHEDULE_DAYS) {
      const entry = gridMap.get(`${day}-${hour}`);
      if (!entry) {
        row[day] = '';
      } else {
        const { slot } = entry;
        const course = slot.courseId ? courseMap.get(slot.courseId) : undefined;
        const resolved = resolveSlotTeachers(slot, courses, assignments, teachers);
        const label = course ? `${course.code} (${course.title})` : slot.customTitle || 'Class';
        const kind = slot.sessionType === 'lab' ? '[Lab 3h]' : '[Theory]';
        const teacherText = resolved.length > 0 ? ` — ${resolved.map((t) => t.name).join(', ')}` : '';
        row[day] = `${slot.batch} · ${label} ${kind}${teacherText}`;
      }
    }
    return row;
  });

  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet['!cols'] = [
    { wch: 22 },
    ...SCHEDULE_DAYS.map(() => ({ wch: 32 })),
  ];
  const wb = XLSX.utils.book_new();
  const safeSheetName = room.roomNumber.replace(/[\\/*?:[\]]/g, '_').slice(0, 31) || 'Room';
  XLSX.utils.book_append_sheet(wb, sheet, safeSheetName);
  const safeFile = `${room.roomNumber}_${room.block}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `${safeFile}_schedule.xlsx`);
}
