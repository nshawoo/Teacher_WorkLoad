import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadCourseTemplate,
  downloadRoomTemplate,
  downloadTeacherTemplate,
  parseCompleteWorkbookFromExcel,
  parseCoursesFromExcel,
  parseRoomsFromExcel,
  parseTeachersFromExcel,
  type CompleteWorkbookImportData,
  type ExcelCourseParseResult,
  type ExcelRoomParseResult,
  type ExcelTeacherParseResult,
} from '../utils/excel';
import { calculateContactHours } from '../utils/calculations';
import { formatRoomType } from '../utils/schedule';
import type { Course, Room, Teacher } from '../types/workload';

export type ExcelImportTab = 'courses' | 'teachers' | 'rooms' | 'complete';

interface ExcelImportModalProps {
  isOpen: boolean;
  initialTab?: ExcelImportTab;
  onClose: () => void;
  onImportCourses: (courses: Omit<Course, 'id'>[], mode: 'append' | 'replace') => void;
  onImportTeachers: (teachers: Omit<Teacher, 'id'>[], mode: 'append' | 'replace') => void;
  onImportRooms: (rooms: Omit<Room, 'id'>[], mode: 'append' | 'replace') => void;
  onImportCompleteWorkbook: (
    data: CompleteWorkbookImportData,
    mode: 'append' | 'replace'
  ) => void;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  initialTab = 'courses',
  onClose,
  onImportCourses,
  onImportTeachers,
  onImportRooms,
  onImportCompleteWorkbook,
}) => {
  const [activeTab, setActiveTab] = useState<ExcelImportTab>(initialTab);
  const [importMode, setImportMode] = useState<'append' | 'replace'>(
    initialTab === 'complete' ? 'replace' : 'append'
  );
  const [fileName, setFileName] = useState<string>('');
  const [parseError, setParseError] = useState<string>('');
  const [courseResult, setCourseResult] = useState<ExcelCourseParseResult | null>(null);
  const [teacherResult, setTeacherResult] = useState<ExcelTeacherParseResult | null>(null);
  const [roomResult, setRoomResult] = useState<ExcelRoomParseResult | null>(null);
  const [completeResult, setCompleteResult] = useState<CompleteWorkbookImportData | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setImportMode(initialTab === 'complete' ? 'replace' : 'append');
      setFileName('');
      setParseError('');
      setCourseResult(null);
      setTeacherResult(null);
      setRoomResult(null);
      setCompleteResult(null);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleTabSwitch = (tab: ExcelImportTab) => {
    setActiveTab(tab);
    setImportMode(tab === 'complete' ? 'replace' : 'append');
    setFileName('');
    setParseError('');
    setCourseResult(null);
    setTeacherResult(null);
    setRoomResult(null);
    setCompleteResult(null);
  };

  const handleFile = async (file: File) => {
    setParseError('');
    setFileName(file.name);
    setCourseResult(null);
    setTeacherResult(null);
    setRoomResult(null);
    setCompleteResult(null);

    try {
      if (activeTab === 'courses') {
        const res = await parseCoursesFromExcel(file);
        if (res.rows.length === 0) {
          setParseError('The worksheet appears empty. Please add course rows and try again.');
        }
        setCourseResult(res);
      } else if (activeTab === 'teachers') {
        const res = await parseTeachersFromExcel(file);
        if (res.rows.length === 0) {
          setParseError('The worksheet appears empty. Please add teacher rows and try again.');
        }
        setTeacherResult(res);
      } else if (activeTab === 'rooms') {
        const res = await parseRoomsFromExcel(file);
        if (res.rows.length === 0) {
          setParseError('The worksheet appears empty. Please add room rows and try again.');
        }
        setRoomResult(res);
      } else {
        const res = await parseCompleteWorkbookFromExcel(file);
        const totalItems =
          res.courses.length +
          res.teachers.length +
          res.assignments.length +
          res.rooms.length +
          res.scheduleSlots.length;
        if (totalItems === 0) {
          setParseError('No valid records were found across the workbook sheets.');
        }
        setCompleteResult(res);
      }
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Unable to parse spreadsheet. Ensure it is a valid .xlsx, .xls, or .csv file.'
      );
    }
  };

  const handleConfirmImport = () => {
    if (activeTab === 'courses' && courseResult) {
      const valid = courseResult.rows
        .filter((r) => r.valid)
        .map((r) => ({
          code: r.code,
          title: r.title,
          creditInput: r.creditInput,
          theoryCredits: r.theoryCredits,
          labCredits: r.labCredits,
          batch: r.batch,
        }));
      if (valid.length > 0) {
        onImportCourses(valid, importMode);
        onClose();
      }
    } else if (activeTab === 'teachers' && teacherResult) {
      const valid = teacherResult.rows
        .filter((r) => r.valid)
        .map((r) => ({
          name: r.name,
          designation: r.designation,
        }));
      if (valid.length > 0) {
        onImportTeachers(valid, importMode);
        onClose();
      }
    } else if (activeTab === 'rooms' && roomResult) {
      const valid = roomResult.rows
        .filter((r) => r.valid)
        .map((r) => ({
          roomNumber: r.roomNumber,
          block: r.block,
          capacity: r.capacity,
          type: r.type,
        }));
      if (valid.length > 0) {
        onImportRooms(valid, importMode);
        onClose();
      }
    } else if (activeTab === 'complete' && completeResult) {
      onImportCompleteWorkbook(completeResult, importMode);
      onClose();
    }
  };

  const validCourseCount = courseResult?.rows.filter((r) => r.valid).length ?? 0;
  const invalidCourseCount = (courseResult?.rows.length ?? 0) - validCourseCount;
  const validTeacherCount = teacherResult?.rows.filter((r) => r.valid).length ?? 0;
  const invalidTeacherCount = (teacherResult?.rows.length ?? 0) - validTeacherCount;
  const validRoomCount = roomResult?.rows.filter((r) => r.valid).length ?? 0;
  const invalidRoomCount = (roomResult?.rows.length ?? 0) - validRoomCount;

  const completeTotalCount = completeResult
    ? completeResult.courses.length +
      completeResult.teachers.length +
      completeResult.assignments.length +
      completeResult.rooms.length +
      completeResult.scheduleSlots.length
    : 0;

  const validCount =
    activeTab === 'courses'
      ? validCourseCount
      : activeTab === 'teachers'
        ? validTeacherCount
        : activeTab === 'rooms'
          ? validRoomCount
          : completeTotalCount;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
    >
      <div className="w-full max-w-4xl rounded-lg border border-slate-200 bg-white shadow-xl flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="excel-import-title" className="text-lg font-semibold text-slate-900">
              Import Data from Excel Sheet
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Upload single-sheet lists or restore a complete multi-sheet workbook exported from FacultyLoad.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 py-5 space-y-5">
          {/* Type Switch + Template Download */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => handleTabSwitch('courses')}
                className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'courses'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Courses
              </button>
              <button
                type="button"
                onClick={() => handleTabSwitch('teachers')}
                className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'teachers'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Teachers
              </button>
              <button
                type="button"
                onClick={() => handleTabSwitch('rooms')}
                className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'rooms'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Rooms
              </button>
              <button
                type="button"
                onClick={() => handleTabSwitch('complete')}
                className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'complete'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Complete Workbook (All Data)
              </button>
            </div>

            {activeTab !== 'complete' && (
              <button
                type="button"
                onClick={
                  activeTab === 'courses'
                    ? downloadCourseTemplate
                    : activeTab === 'teachers'
                      ? downloadTeacherTemplate
                      : downloadRoomTemplate
                }
                className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4 text-slate-500" />
                Download{' '}
                {activeTab === 'courses'
                  ? 'Course'
                  : activeTab === 'teachers'
                    ? 'Teacher'
                    : 'Room'}{' '}
                Template (.xlsx)
              </button>
            )}
          </div>

          {/* Expected Columns Note */}
          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            {activeTab === 'courses' && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium text-slate-800">Expected columns:</span>
                <span>Course Code</span>
                <span aria-hidden="true">·</span>
                <span>Course Title</span>
                <span aria-hidden="true">·</span>
                <span>Credit Hours (e.g. 2+1, 3+0, 0+1)</span>
                <span aria-hidden="true">·</span>
                <span>Batch</span>
              </div>
            )}
            {activeTab === 'teachers' && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium text-slate-800">Expected columns:</span>
                <span>Teacher Name</span>
                <span aria-hidden="true">·</span>
                <span>Designation</span>
              </div>
            )}
            {activeTab === 'rooms' && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium text-slate-800">Expected columns:</span>
                <span>Room Number</span>
                <span aria-hidden="true">·</span>
                <span>Block</span>
                <span aria-hidden="true">·</span>
                <span>Capacity</span>
                <span aria-hidden="true">·</span>
                <span>Type (Lab / Class / Other)</span>
              </div>
            )}
            {activeTab === 'complete' && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium text-slate-800">Expected workbook sheets (same format as Export Summary):</span>
                <span>Workload Summary</span>
                <span aria-hidden="true">·</span>
                <span>Course Assignments</span>
                <span aria-hidden="true">·</span>
                <span>Course Catalog</span>
                <span aria-hidden="true">·</span>
                <span>Rooms</span>
                <span aria-hidden="true">·</span>
                <span>Batch Schedules</span>
              </div>
            )}
          </div>

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-lg border border-dashed px-6 py-8 text-center transition-colors ${
              isDragging
                ? 'border-blue-500 bg-blue-50/50'
                : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = '';
              }}
            />
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
              {fileName ? (
                <FileSpreadsheet className="h-5 w-5 text-blue-600" />
              ) : (
                <Upload className="h-5 w-5" />
              )}
            </div>
            {fileName ? (
              <div>
                <p className="text-sm font-medium text-slate-900">{fileName}</p>
                <p className="text-xs text-slate-500 mt-1">
                  Click or drop another spreadsheet to replace this preview
                </p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Click to choose an Excel file or drag and drop here
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Supports .xlsx, .xls, and .csv spreadsheets
                </p>
              </div>
            )}
          </div>

          {parseError && (
            <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Preview Results: Courses */}
          {activeTab === 'courses' && courseResult && courseResult.rows.length > 0 && (
            <div className="space-y-3">
              <ImportModeToolbar
                validCount={validCourseCount}
                invalidCount={invalidCourseCount}
                importMode={importMode}
                setImportMode={setImportMode}
                appendLabel="Append to catalog"
              />

              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Course Code</th>
                      <th className="px-3 py-2.5">Course Title</th>
                      <th className="px-3 py-2.5">Batch</th>
                      <th className="px-3 py-2.5 text-right">Credits</th>
                      <th className="px-3 py-2.5 text-right">Weekly Contact</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {courseResult.rows.slice(0, 50).map((row) => {
                      const ch = calculateContactHours(row.theoryCredits, row.labCredits);
                      return (
                        <tr
                          key={row.rowNumber}
                          className={row.valid ? 'bg-white' : 'bg-red-50/40'}
                        >
                          <td className="px-3 py-2 font-mono-tabular text-xs text-slate-500">
                            {row.rowNumber}
                          </td>
                          <td className="px-3 py-2 font-mono-tabular font-medium text-slate-900">
                            {row.code || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-800">{row.title || '—'}</td>
                          <td className="px-3 py-2 text-slate-600">{row.batch || '—'}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-800">
                            {row.creditInput || '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-600">
                            {row.valid
                              ? `${ch.theoryContactHours}h T + ${ch.labContactHours}h L = ${ch.totalContactHours}h`
                              : '—'}
                          </td>
                          <td className="px-3 py-2 text-xs">
                            {row.valid ? (
                              <span className="font-medium text-emerald-700">Ready</span>
                            ) : (
                              <span className="font-medium text-red-700">{row.error}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Preview Results: Teachers */}
          {activeTab === 'teachers' && teacherResult && teacherResult.rows.length > 0 && (
            <div className="space-y-3">
              <ImportModeToolbar
                validCount={validTeacherCount}
                invalidCount={invalidTeacherCount}
                importMode={importMode}
                setImportMode={setImportMode}
                appendLabel="Append to faculty"
              />

              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Teacher Name</th>
                      <th className="px-3 py-2.5">Designation</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {teacherResult.rows.slice(0, 50).map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={row.valid ? 'bg-white' : 'bg-red-50/40'}
                      >
                        <td className="px-3 py-2 font-mono-tabular text-xs text-slate-500">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {row.name || '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{row.designation || '—'}</td>
                        <td className="px-3 py-2 text-xs">
                          {row.valid ? (
                            <span className="font-medium text-emerald-700">Ready</span>
                          ) : (
                            <span className="font-medium text-red-700">{row.error}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Preview Results: Rooms */}
          {activeTab === 'rooms' && roomResult && roomResult.rows.length > 0 && (
            <div className="space-y-3">
              <ImportModeToolbar
                validCount={validRoomCount}
                invalidCount={invalidRoomCount}
                importMode={importMode}
                setImportMode={setImportMode}
                appendLabel="Append to rooms"
              />

              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Room Number</th>
                      <th className="px-3 py-2.5">Block</th>
                      <th className="px-3 py-2.5 text-right">Capacity</th>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {roomResult.rows.slice(0, 50).map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={row.valid ? 'bg-white' : 'bg-red-50/40'}
                      >
                        <td className="px-3 py-2 font-mono-tabular text-xs text-slate-500">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {row.roomNumber || '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{row.block || '—'}</td>
                        <td className="px-3 py-2 text-right font-mono-tabular text-slate-700">
                          {row.capacity > 0 ? row.capacity : '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{formatRoomType(row.type)}</td>
                        <td className="px-3 py-2 text-xs">
                          {row.valid ? (
                            <span className="font-medium text-emerald-700">Ready</span>
                          ) : (
                            <span className="font-medium text-red-700">{row.error}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Preview Results: Complete Workbook */}
          {activeTab === 'complete' && completeResult && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-slate-700">
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    Detected {completeResult.detectedSheets.length} sheet
                    {completeResult.detectedSheets.length === 1 ? '' : 's'}:{' '}
                  </span>
                  <span className="text-xs text-slate-500">
                    {completeResult.detectedSheets.join(', ')}
                  </span>
                </div>

                <div className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setImportMode('replace')}
                    className={`px-2.5 py-1 rounded font-medium transition-colors ${
                      importMode === 'replace'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Replace all data
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('append')}
                    className={`px-2.5 py-1 rounded font-medium transition-colors ${
                      importMode === 'append'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Append & merge
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-y sm:divide-y-0 sm:grid-cols-5 sm:divide-x divide-slate-200 rounded-md border border-slate-200 bg-white">
                <div className="p-3.5">
                  <div className="text-xs text-slate-500">Teachers</div>
                  <div className="mt-1 font-mono-tabular text-lg font-semibold text-slate-900">
                    {completeResult.teachers.length}
                  </div>
                </div>
                <div className="p-3.5 border-l sm:border-l-0 border-slate-200">
                  <div className="text-xs text-slate-500">Courses</div>
                  <div className="mt-1 font-mono-tabular text-lg font-semibold text-slate-900">
                    {completeResult.courses.length}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-xs text-slate-500">Assignments</div>
                  <div className="mt-1 font-mono-tabular text-lg font-semibold text-slate-900">
                    {completeResult.assignments.length}
                  </div>
                </div>
                <div className="p-3.5 border-l sm:border-l-0 border-slate-200">
                  <div className="text-xs text-slate-500">Rooms</div>
                  <div className="mt-1 font-mono-tabular text-lg font-semibold text-slate-900">
                    {completeResult.rooms.length}
                  </div>
                </div>
                <div className="p-3.5 col-span-2 sm:col-span-1">
                  <div className="text-xs text-slate-500">Schedule Slots</div>
                  <div className="mt-1 font-mono-tabular text-lg font-semibold text-blue-700">
                    {completeResult.scheduleSlots.length}
                  </div>
                </div>
              </div>

              {completeResult.warnings.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 space-y-1">
                  <p className="font-medium">
                    {completeResult.warnings.length} warning
                    {completeResult.warnings.length === 1 ? '' : 's'} while parsing:
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {completeResult.warnings.slice(0, 5).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 rounded-b-lg">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={validCount === 0}
            onClick={handleConfirmImport}
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            {activeTab === 'complete'
              ? validCount > 0
                ? `${importMode === 'replace' ? 'Restore' : 'Merge'} All Data (${validCount} records)`
                : 'Import Workbook'
              : `Import ${
                  validCount > 0
                    ? `${validCount} ${
                        activeTab === 'courses'
                          ? 'Courses'
                          : activeTab === 'teachers'
                            ? 'Teachers'
                            : 'Rooms'
                      }`
                    : ''
                }`}
          </button>
        </div>
      </div>
    </div>
  );
};

interface ImportModeToolbarProps {
  validCount: number;
  invalidCount: number;
  importMode: 'append' | 'replace';
  setImportMode: (mode: 'append' | 'replace') => void;
  appendLabel: string;
}

const ImportModeToolbar: React.FC<ImportModeToolbarProps> = ({
  validCount,
  invalidCount,
  importMode,
  setImportMode,
  appendLabel,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div className="flex items-center gap-3 text-sm">
      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
        <CheckCircle2 className="h-4 w-4" />
        {validCount} valid rows ready
      </span>
      {invalidCount > 0 && (
        <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
          <AlertCircle className="h-4 w-4" />
          {invalidCount} rows skipped due to errors
        </span>
      )}
    </div>

    <div className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-1 text-xs">
      <button
        type="button"
        onClick={() => setImportMode('append')}
        className={`px-2.5 py-1 rounded font-medium transition-colors ${
          importMode === 'append'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        {appendLabel}
      </button>
      <button
        type="button"
        onClick={() => setImportMode('replace')}
        className={`px-2.5 py-1 rounded font-medium transition-colors ${
          importMode === 'replace'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Replace existing
      </button>
    </div>
  </div>
);
