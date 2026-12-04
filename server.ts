import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  DEFAULT_THRESHOLDS,
  SEED_ASSIGNMENTS,
  SEED_COURSES,
  SEED_ROOMS,
  SEED_SCHEDULE,
  SEED_TEACHERS,
} from './src/data/seedData.ts';
import type {
  Course,
  CourseAssignment,
  DepartmentThresholds,
  Room,
  ScheduleSlot,
  Teacher,
} from './src/types/workload.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const ALLOWED_DATA_FILES = new Set([
  'teachers.json',
  'courses.json',
  'assignments.json',
  'rooms.json',
  'schedule.json',
  'thresholds.json',
  'admin.json',
]);

interface AdminCredentialRecord {
  username: string;
  salt: string;
  passwordHash: string;
  updatedAt: string;
}

interface SessionPayload {
  role: 'admin';
  username: string;
  exp: number;
}

function resolveDataFile(filename: string): string {
  if (!ALLOWED_DATA_FILES.has(filename)) {
    throw new Error(`Disallowed data filename: ${filename}`);
  }
  const resolved = path.resolve(DATA_DIR, filename);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Path traversal rejected.');
  }
  return resolved;
}

function readJsonFile<T>(filename: string, fallback: T): T {
  const filePath = resolveDataFile(filename);
  if (!fs.existsSync(filePath)) {
    return fallback;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filename: string, data: unknown): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const filePath = resolveDataFile(filename);
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function ensureDataDirectorySeeded(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const defaults: Array<[string, unknown]> = [
    ['teachers.json', SEED_TEACHERS],
    ['courses.json', SEED_COURSES],
    ['assignments.json', SEED_ASSIGNMENTS],
    ['rooms.json', SEED_ROOMS],
    ['schedule.json', SEED_SCHEDULE],
    ['thresholds.json', DEFAULT_THRESHOLDS],
  ];
  for (const [file, seed] of defaults) {
    const filePath = resolveDataFile(file);
    if (!fs.existsSync(filePath)) {
      writeJsonFile(file, seed);
    }
  }
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPasswordHash(password: string, salt: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(hashPassword(password, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function verifyEnvPassword(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signSessionToken(username: string): string {
  const payload: SessionPayload = {
    role: 'admin',
    username,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (parsed.role !== 'admin' || typeof parsed.username !== 'string' || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.header('authorization');
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function getAdminAuthConfigState(): {
  hasEnvPassword: boolean;
  envPassword: string;
  envUsername: string;
  storedAdmin: AdminCredentialRecord | null;
  adminConfigured: boolean;
} {
  const envPassword = process.env.ADMIN_PASSWORD?.trim() ?? '';
  const envUsername = process.env.ADMIN_USERNAME?.trim() || 'admin';
  const hasEnvPassword = envPassword.length > 0;
  const storedAdmin = readJsonFile<AdminCredentialRecord | null>('admin.json', null);
  const hasStoredAdmin = Boolean(
    storedAdmin && storedAdmin.username && storedAdmin.salt && storedAdmin.passwordHash
  );
  return {
    hasEnvPassword,
    envPassword,
    envUsername,
    storedAdmin: hasStoredAdmin ? storedAdmin : null,
    adminConfigured: hasEnvPassword || hasStoredAdmin,
  };
}

// Simple rate limiter for auth routes
const authAttempts = new Map<string, { count: number; resetAt: number }>();
function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = authAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 20) {
    return false;
  }
  entry.count += 1;
  return true;
}

interface AuthenticatedRequest extends Request {
  adminSession?: SessionPayload;
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Invalid or expired admin session.' });
    return;
  }
  req.adminSession = session;
  next();
}

function isValidString(val: unknown, maxLen = 200): val is string {
  return typeof val === 'string' && val.length <= maxLen;
}

function sanitizeTeachers(input: unknown): Teacher[] | null {
  if (!Array.isArray(input) || input.length > 1000) return null;
  const out: Teacher[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    if (!isValidString(obj.id, 100) || !isValidString(obj.name, 160) || !isValidString(obj.designation, 120)) {
      return null;
    }
    out.push({ id: obj.id, name: obj.name, designation: obj.designation });
  }
  return out;
}

function sanitizeCourses(input: unknown): Course[] | null {
  if (!Array.isArray(input) || input.length > 2000) return null;
  const out: Course[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    if (
      !isValidString(obj.id, 100) ||
      !isValidString(obj.code, 40) ||
      !isValidString(obj.title, 200) ||
      !isValidString(obj.creditInput, 30) ||
      !isValidString(obj.batch, 80) ||
      typeof obj.theoryCredits !== 'number' ||
      typeof obj.labCredits !== 'number' ||
      !Number.isFinite(obj.theoryCredits) ||
      !Number.isFinite(obj.labCredits)
    ) {
      return null;
    }
    out.push({
      id: obj.id,
      code: obj.code,
      title: obj.title,
      creditInput: obj.creditInput,
      theoryCredits: obj.theoryCredits,
      labCredits: obj.labCredits,
      batch: obj.batch,
    });
  }
  return out;
}

function sanitizeAssignments(input: unknown): CourseAssignment[] | null {
  if (!Array.isArray(input) || input.length > 5000) return null;
  const out: CourseAssignment[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    if (
      !isValidString(obj.id, 100) ||
      !isValidString(obj.courseId, 100) ||
      !isValidString(obj.teacherId, 100) ||
      (obj.scope !== 'full' && obj.scope !== 'theory' && obj.scope !== 'lab') ||
      !isValidString(obj.assignedAt, 60)
    ) {
      return null;
    }
    out.push({
      id: obj.id,
      courseId: obj.courseId,
      teacherId: obj.teacherId,
      scope: obj.scope,
      assignedAt: obj.assignedAt,
    });
  }
  return out;
}

function sanitizeRooms(input: unknown): Room[] | null {
  if (!Array.isArray(input) || input.length > 1000) return null;
  const out: Room[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    if (
      !isValidString(obj.id, 100) ||
      !isValidString(obj.roomNumber, 80) ||
      !isValidString(obj.block, 120) ||
      typeof obj.capacity !== 'number' ||
      !Number.isFinite(obj.capacity) ||
      obj.capacity <= 0 ||
      (obj.type !== 'lab' && obj.type !== 'class' && obj.type !== 'other')
    ) {
      return null;
    }
    out.push({
      id: obj.id,
      roomNumber: obj.roomNumber,
      block: obj.block,
      capacity: Math.round(obj.capacity),
      type: obj.type,
    });
  }
  return out;
}

const VALID_DAYS = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);

function sanitizeSchedule(input: unknown): ScheduleSlot[] | null {
  if (!Array.isArray(input) || input.length > 5000) return null;
  const out: ScheduleSlot[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    if (
      !isValidString(obj.id, 100) ||
      !isValidString(obj.batch, 80) ||
      typeof obj.day !== 'string' ||
      !VALID_DAYS.has(obj.day) ||
      typeof obj.startHour !== 'number' ||
      obj.startHour < 9 ||
      obj.startHour > 13 ||
      (obj.durationHours !== 1 && obj.durationHours !== 3) ||
      (obj.sessionType !== 'theory' && obj.sessionType !== 'lab')
    ) {
      return null;
    }
    const clean: ScheduleSlot = {
      id: obj.id,
      batch: obj.batch,
      day: obj.day as ScheduleSlot['day'],
      startHour: obj.startHour,
      durationHours: obj.durationHours,
      sessionType: obj.sessionType,
    };
    if (obj.courseId !== undefined) {
      if (!isValidString(obj.courseId, 100)) return null;
      clean.courseId = obj.courseId;
    }
    if (obj.customTitle !== undefined) {
      if (!isValidString(obj.customTitle, 200)) return null;
      clean.customTitle = obj.customTitle;
    }
    if (obj.teacherId !== undefined) {
      if (!isValidString(obj.teacherId, 100)) return null;
      clean.teacherId = obj.teacherId;
    }
    if (obj.roomId !== undefined) {
      if (!isValidString(obj.roomId, 100)) return null;
      clean.roomId = obj.roomId;
    }
    if (obj.room !== undefined) {
      if (!isValidString(obj.room, 100)) return null;
      clean.room = obj.room;
    }
    out.push(clean);
  }
  return out;
}

function sanitizeThresholds(input: unknown): DepartmentThresholds | null {
  if (!input || typeof input !== 'object') return null;
  const obj = input as Record<string, unknown>;
  if (
    typeof obj.minContactHours !== 'number' ||
    typeof obj.maxContactHours !== 'number' ||
    !Number.isFinite(obj.minContactHours) ||
    !Number.isFinite(obj.maxContactHours) ||
    obj.minContactHours < 0 ||
    obj.maxContactHours < 1
  ) {
    return null;
  }
  return {
    minContactHours: obj.minContactHours,
    maxContactHours: obj.maxContactHours,
  };
}

async function startServer() {
  ensureDataDirectorySeeded();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Auth status endpoint
  app.get('/api/auth/status', (req: Request, res: Response) => {
    const config = getAdminAuthConfigState();
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    res.json({
      authenticated: Boolean(session),
      role: session ? 'admin' : 'viewer',
      adminConfigured: config.adminConfigured,
      username: session?.username ?? null,
    });
  });

  // First-run admin setup endpoint (only allowed when no env password and no admin.json exist)
  app.post('/api/auth/setup', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many attempts. Please try again in a few minutes.' });
      return;
    }

    const config = getAdminAuthConfigState();
    if (config.adminConfigured) {
      res.status(403).json({ error: 'Admin account is already configured.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || username.length > 60) {
      res.status(400).json({ error: 'Admin username is required (max 60 characters).' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const record: AdminCredentialRecord = {
      username,
      salt,
      passwordHash: hashPassword(password, salt),
      updatedAt: new Date().toISOString(),
    };

    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const adminPath = resolveDataFile('admin.json');
      const fd = fs.openSync(adminPath, 'wx');
      try {
        fs.writeFileSync(fd, JSON.stringify(record, null, 2), 'utf8');
      } finally {
        fs.closeSync(fd);
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'EEXIST') {
        res.status(403).json({ error: 'Admin account is already configured.' });
        return;
      }
      res.status(500).json({ error: 'Failed to save admin credentials.' });
      return;
    }

    const token = signSessionToken(username);
    res.json({ token, role: 'admin', username });
  });

  // Admin sign-in endpoint
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }

    const config = getAdminAuthConfigState();
    if (!config.adminConfigured) {
      res.status(400).json({ error: 'Admin account has not been set up yet.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const usernameInput = typeof body.username === 'string' ? body.username.trim() : '';
    const passwordInput = typeof body.password === 'string' ? body.password : '';

    if (!passwordInput) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }

    if (config.hasEnvPassword) {
      const expectedUser = config.envUsername;
      if (
        usernameInput &&
        usernameInput.toLowerCase() !== expectedUser.toLowerCase()
      ) {
        res.status(401).json({ error: 'Invalid admin username or password.' });
        return;
      }
      if (!verifyEnvPassword(passwordInput, config.envPassword)) {
        res.status(401).json({ error: 'Invalid admin username or password.' });
        return;
      }
      const token = signSessionToken(expectedUser);
      res.json({ token, role: 'admin', username: expectedUser });
      return;
    }

    const stored = config.storedAdmin!;
    if (
      usernameInput &&
      usernameInput.toLowerCase() !== stored.username.toLowerCase()
    ) {
      res.status(401).json({ error: 'Invalid admin username or password.' });
      return;
    }
    if (!verifyPasswordHash(passwordInput, stored.salt, stored.passwordHash)) {
      res.status(401).json({ error: 'Invalid admin username or password.' });
      return;
    }

    const token = signSessionToken(stored.username);
    res.json({ token, role: 'admin', username: stored.username });
  });

  // Read-only schedule endpoint for Viewers (Class Schedule & Room Schedule only)
  app.get('/api/schedules', (_req: Request, res: Response) => {
    const courses = readJsonFile<Course[]>('courses.json', SEED_COURSES);
    const teachers = readJsonFile<Teacher[]>('teachers.json', SEED_TEACHERS);
    const assignments = readJsonFile<CourseAssignment[]>('assignments.json', SEED_ASSIGNMENTS);
    const rooms = readJsonFile<Room[]>('rooms.json', SEED_ROOMS);
    const scheduleSlots = readJsonFile<ScheduleSlot[]>('schedule.json', SEED_SCHEDULE);

    res.json({
      courses,
      teachers,
      assignments,
      rooms,
      scheduleSlots,
    });
  });

  // Full editable workspace read (Admin only)
  app.get('/api/workspace', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({
      teachers: readJsonFile<Teacher[]>('teachers.json', SEED_TEACHERS),
      courses: readJsonFile<Course[]>('courses.json', SEED_COURSES),
      assignments: readJsonFile<CourseAssignment[]>('assignments.json', SEED_ASSIGNMENTS),
      rooms: readJsonFile<Room[]>('rooms.json', SEED_ROOMS),
      scheduleSlots: readJsonFile<ScheduleSlot[]>('schedule.json', SEED_SCHEDULE),
      thresholds: readJsonFile<DepartmentThresholds>('thresholds.json', DEFAULT_THRESHOLDS),
    });
  });

  // Collection write endpoints (Admin only)
  app.put('/api/data/teachers', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const clean = sanitizeTeachers((req.body as Record<string, unknown>)?.teachers);
    if (!clean) {
      res.status(400).json({ error: 'Invalid teachers payload.' });
      return;
    }
    writeJsonFile('teachers.json', clean);
    res.json({ ok: true });
  });

  app.put('/api/data/courses', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const clean = sanitizeCourses((req.body as Record<string, unknown>)?.courses);
    if (!clean) {
      res.status(400).json({ error: 'Invalid courses payload.' });
      return;
    }
    writeJsonFile('courses.json', clean);
    res.json({ ok: true });
  });

  app.put('/api/data/assignments', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const clean = sanitizeAssignments((req.body as Record<string, unknown>)?.assignments);
    if (!clean) {
      res.status(400).json({ error: 'Invalid assignments payload.' });
      return;
    }
    writeJsonFile('assignments.json', clean);
    res.json({ ok: true });
  });

  app.put('/api/data/rooms', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const clean = sanitizeRooms((req.body as Record<string, unknown>)?.rooms);
    if (!clean) {
      res.status(400).json({ error: 'Invalid rooms payload.' });
      return;
    }
    writeJsonFile('rooms.json', clean);
    res.json({ ok: true });
  });

  app.put('/api/data/schedule', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const clean = sanitizeSchedule((req.body as Record<string, unknown>)?.scheduleSlots);
    if (!clean) {
      res.status(400).json({ error: 'Invalid schedule payload.' });
      return;
    }
    writeJsonFile('schedule.json', clean);
    res.json({ ok: true });
  });

  app.put('/api/data/thresholds', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const clean = sanitizeThresholds((req.body as Record<string, unknown>)?.thresholds);
    if (!clean) {
      res.status(400).json({ error: 'Invalid thresholds payload.' });
      return;
    }
    writeJsonFile('thresholds.json', clean);
    res.json({ ok: true });
  });

  app.put('/api/workspace', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const teachers = sanitizeTeachers(body.teachers);
    const courses = sanitizeCourses(body.courses);
    const assignments = sanitizeAssignments(body.assignments);
    const rooms = sanitizeRooms(body.rooms);
    const scheduleSlots = sanitizeSchedule(body.scheduleSlots);
    const thresholds = sanitizeThresholds(body.thresholds);

    if (!teachers || !courses || !assignments || !rooms || !scheduleSlots || !thresholds) {
      res.status(400).json({ error: 'Invalid workspace payload.' });
      return;
    }

    writeJsonFile('teachers.json', teachers);
    writeJsonFile('courses.json', courses);
    writeJsonFile('assignments.json', assignments);
    writeJsonFile('rooms.json', rooms);
    writeJsonFile('schedule.json', scheduleSlots);
    writeJsonFile('thresholds.json', thresholds);

    res.json({ ok: true });
  });

  // Catch unknown /api routes with JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FacultyLoad server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
