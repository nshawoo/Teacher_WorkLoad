import type {
  AssignmentScope,
  AssignmentWorkloadDetail,
  Course,
  CourseAssignment,
  DepartmentThresholds,
  Teacher,
  TeacherWorkloadSummary,
  WorkloadStatus,
} from '../types/workload';

export interface ParsedCreditHours {
  valid: boolean;
  theoryCredits: number;
  labCredits: number;
  totalCredits: number;
  normalized: string;
  error?: string;
}

/**
 * Parses credit hour strings such as:
 * - "2+1" or "2 + 1" -> theory: 2, lab: 1
 * - "3+0" or "3"     -> theory: 3, lab: 0
 * - "0+1"            -> theory: 0, lab: 1
 * - "3(2+1)"         -> theory: 2, lab: 1
 */
export function parseCreditHours(rawInput: string | number): ParsedCreditHours {
  const raw = String(rawInput ?? '').trim();
  if (!raw) {
    return {
      valid: false,
      theoryCredits: 0,
      labCredits: 0,
      totalCredits: 0,
      normalized: '0+0',
      error: 'Credit hours are required (e.g., 2+1 or 3+0).',
    };
  }

  // Match pattern inside parentheses like "3(2+1)" or "3 (2 + 1)"
  const parenMatch = raw.match(/\(\s*(\d+(?:\.\d+)?)\s*[+\-]\s*(\d+(?:\.\d+)?)\s*\)/);
  if (parenMatch) {
    const t = Number(parenMatch[1]);
    const l = Number(parenMatch[2]);
    if (isFinite(t) && isFinite(l) && t >= 0 && l >= 0 && t + l > 0) {
      return {
        valid: true,
        theoryCredits: t,
        labCredits: l,
        totalCredits: t + l,
        normalized: `${t}+${l}`,
      };
    }
  }

  // Match "2+1" or "2 + 1" or "2-1"
  const splitMatch = raw.match(/^(\d+(?:\.\d+)?)\s*[+\-]\s*(\d+(?:\.\d+)?)$/);
  if (splitMatch) {
    const t = Number(splitMatch[1]);
    const l = Number(splitMatch[2]);
    if (isFinite(t) && isFinite(l) && t >= 0 && l >= 0 && t + l > 0) {
      return {
        valid: true,
        theoryCredits: t,
        labCredits: l,
        totalCredits: t + l,
        normalized: `${t}+${l}`,
      };
    }
  }

  // Match single number "3" -> 3+0
  const singleMatch = raw.match(/^(\d+(?:\.\d+)?)$/);
  if (singleMatch) {
    const t = Number(singleMatch[1]);
    if (isFinite(t) && t > 0) {
      return {
        valid: true,
        theoryCredits: t,
        labCredits: 0,
        totalCredits: t,
        normalized: `${t}+0`,
      };
    }
  }

  return {
    valid: false,
    theoryCredits: 0,
    labCredits: 0,
    totalCredits: 0,
    normalized: raw,
    error: 'Use format like 2+1, 3+0, 0+1, or a number.',
  };
}

export function calculateContactHours(theoryCredits: number, labCredits: number) {
  const theoryContactHours = roundHours(theoryCredits * 1);
  const labContactHours = roundHours(labCredits * 3);
  const totalContactHours = roundHours(theoryContactHours + labContactHours);
  return {
    theoryContactHours,
    labContactHours,
    totalContactHours,
  };
}

export function getEffectiveScope(course: Course, requestedScope: AssignmentScope): AssignmentScope {
  if (requestedScope === 'theory' && course.theoryCredits === 0 && course.labCredits > 0) {
    return 'lab';
  }
  if (requestedScope === 'lab' && course.labCredits === 0 && course.theoryCredits > 0) {
    return 'theory';
  }
  if (requestedScope === 'full') {
    if (course.theoryCredits > 0 && course.labCredits === 0) return 'theory';
    if (course.labCredits > 0 && course.theoryCredits === 0) return 'lab';
  }
  return requestedScope;
}

export function computeAssignmentDetail(
  assignment: CourseAssignment,
  course: Course
): AssignmentWorkloadDetail {
  const effectiveScope = getEffectiveScope(course, assignment.scope);
  const theoryCredits =
    effectiveScope === 'full' || effectiveScope === 'theory' ? course.theoryCredits : 0;
  const labCredits =
    effectiveScope === 'full' || effectiveScope === 'lab' ? course.labCredits : 0;

  const { theoryContactHours, labContactHours, totalContactHours } = calculateContactHours(
    theoryCredits,
    labCredits
  );

  return {
    assignmentId: assignment.id,
    course,
    scope: effectiveScope,
    theoryCredits,
    labCredits,
    totalCredits: roundHours(theoryCredits + labCredits),
    theoryContactHours,
    labContactHours,
    totalContactHours,
  };
}

export function getWorkloadStatus(
  totalContactHours: number,
  thresholds: DepartmentThresholds
): WorkloadStatus {
  if (totalContactHours > thresholds.maxContactHours) return 'Overload';
  if (totalContactHours < thresholds.minContactHours) return 'Light';
  return 'Standard';
}

export function buildTeacherWorkloadSummaries(
  teachers: Teacher[],
  courses: Course[],
  assignments: CourseAssignment[],
  thresholds: DepartmentThresholds
): TeacherWorkloadSummary[] {
  const courseMap = new Map(courses.map((c) => [c.id, c]));

  return teachers.map((teacher) => {
    const teacherAssignments = assignments
      .filter((a) => a.teacherId === teacher.id)
      .map((a) => {
        const course = courseMap.get(a.courseId);
        if (!course) return null;
        return computeAssignmentDetail(a, course);
      })
      .filter((d): d is AssignmentWorkloadDetail => d !== null);

    const theoryCredits = roundHours(
      teacherAssignments.reduce((sum, item) => sum + item.theoryCredits, 0)
    );
    const labCredits = roundHours(
      teacherAssignments.reduce((sum, item) => sum + item.labCredits, 0)
    );
    const totalCredits = roundHours(theoryCredits + labCredits);
    const theoryContactHours = roundHours(
      teacherAssignments.reduce((sum, item) => sum + item.theoryContactHours, 0)
    );
    const labContactHours = roundHours(
      teacherAssignments.reduce((sum, item) => sum + item.labContactHours, 0)
    );
    const totalContactHours = roundHours(theoryContactHours + labContactHours);

    return {
      teacher,
      assignments: teacherAssignments,
      courseCount: teacherAssignments.length,
      theoryCredits,
      labCredits,
      totalCredits,
      theoryContactHours,
      labContactHours,
      totalContactHours,
      status: getWorkloadStatus(totalContactHours, thresholds),
    };
  });
}

export interface CourseCoverageStatus {
  theoryAssignedTo: string[];
  labAssignedTo: string[];
  isFullyAssigned: boolean;
  isUnassigned: boolean;
}

export function getCourseCoverageMap(
  courses: Course[],
  assignments: CourseAssignment[],
  teachers: Teacher[]
): Map<string, CourseCoverageStatus> {
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const map = new Map<string, CourseCoverageStatus>();

  for (const course of courses) {
    const rel = assignments.filter((a) => a.courseId === course.id);
    const theoryAssignedTo: string[] = [];
    const labAssignedTo: string[] = [];

    for (const a of rel) {
      const tName = teacherMap.get(a.teacherId)?.name ?? 'Unknown';
      const detail = computeAssignmentDetail(a, course);
      if (detail.theoryCredits > 0) theoryAssignedTo.push(tName);
      if (detail.labCredits > 0) labAssignedTo.push(tName);
    }

    const needsTheory = course.theoryCredits > 0;
    const needsLab = course.labCredits > 0;
    const hasTheory = !needsTheory || theoryAssignedTo.length > 0;
    const hasLab = !needsLab || labAssignedTo.length > 0;

    map.set(course.id, {
      theoryAssignedTo,
      labAssignedTo,
      isFullyAssigned: hasTheory && hasLab,
      isUnassigned: theoryAssignedTo.length === 0 && labAssignedTo.length === 0,
    });
  }

  return map;
}

export function formatHours(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}

export function generateId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}
