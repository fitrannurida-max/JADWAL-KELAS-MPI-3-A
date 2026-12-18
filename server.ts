import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import {
  db,
  getKelas,
  runInImmediateTransaction,
} from './server/db.ts';
import type {
  GuruRow,
  JadwalRow,
  MapelRow,
  PenggunaPublic,
  PenggunaRow,
  PengumumanRow,
  PeranPengguna,
  SlotWaktu,
} from './server/db.ts';
import {
  checkLoginRateLimit,
  createSession,
  extractBearerToken,
  getEnvAdminConfig,
  hashPassword,
  hasAnyDbAdmin,
  needsAdminSetup,
  requireAdmin,
  requireAuth,
  resetLoginRateLimit,
  resolveSessionUser,
  revokeSession,
  verifyEnvAdminCredentials,
  verifyPassword,
} from './server/auth.ts';

const PORT = Number(process.env.PORT) || 3000;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,40}$/;
const ALLOWED_ROLES: readonly PeranPengguna[] = ['admin', 'guru', 'siswa'];

function asTrimmedString(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length > maxLen) return null;
  return trimmed;
}

function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function isRole(value: unknown): value is PeranPengguna {
  return typeof value === 'string' && (ALLOWED_ROLES as readonly string[]).includes(value);
}

function listGuru(): GuruRow[] {
  return db
    .prepare('SELECT id_guru, nama_guru, created_at FROM guru ORDER BY nama_guru COLLATE NOCASE ASC')
    .all() as unknown as GuruRow[];
}

function listMapel(): MapelRow[] {
  return db
    .prepare('SELECT id_mapel, nama_mapel, created_at FROM mata_pelajaran ORDER BY nama_mapel COLLATE NOCASE ASC')
    .all() as unknown as MapelRow[];
}

function listJadwal(): JadwalRow[] {
  return db
    .prepare(`
      SELECT
        j.id_jadwal,
        j.id_kelas,
        j.id_guru,
        j.id_mapel,
        j.hari,
        j.jam_mulai,
        j.jam_selesai,
        j.catatan,
        j.updated_at,
        g.nama_guru,
        m.nama_mapel
      FROM jadwal j
      INNER JOIN guru g ON g.id_guru = j.id_guru
      INNER JOIN mata_pelajaran m ON m.id_mapel = j.id_mapel
      WHERE j.id_kelas = 1
      ORDER BY j.jam_mulai ASC, j.jam_selesai ASC, j.id_jadwal ASC
    `)
    .all() as unknown as JadwalRow[];
}

function listPengumuman(): PengumumanRow[] {
  return db
    .prepare(`
      SELECT
        p.id_pengumuman,
        p.id_user,
        p.judul,
        p.isi,
        p.tanggal,
        p.created_at,
        p.updated_at,
        COALESCE(u.nama, 'Admin Kelas') AS penulis
      FROM pengumuman p
      LEFT JOIN pengguna u ON u.id_user = p.id_user
      ORDER BY p.tanggal DESC, p.id_pengumuman DESC
    `)
    .all() as unknown as PengumumanRow[];
}

function listPengguna(): PenggunaPublic[] {
  return db
    .prepare(
      'SELECT id_user, nama, username, peran, created_at FROM pengguna ORDER BY CASE peran WHEN \'admin\' THEN 0 WHEN \'guru\' THEN 1 ELSE 2 END, nama COLLATE NOCASE ASC',
    )
    .all() as unknown as PenggunaPublic[];
}

function mapSqliteError(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return '';
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));

// Security headers (omit X-Frame-Options because AI Studio preview runs inside an iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Public bootstrap endpoint: published class schedule & announcements (never returns users/hashes)
app.get('/api/bootstrap', (_req: Request, res: Response) => {
  const kelas = getKelas();
  res.json({
    kelas,
    guru: listGuru(),
    mapel: listMapel(),
    jadwal: listJadwal(),
    pengumuman: listPengumuman(),
    auth_status: {
      needs_admin_setup: needsAdminSetup(),
      env_admin_enabled: getEnvAdminConfig() !== null,
    },
    runtime_storage: {
      engine: 'SQLite (server-side)',
      mode: 'single-class',
    },
  });
});

// Auth routes
app.get('/api/auth/status', (_req: Request, res: Response) => {
  res.json({
    needs_admin_setup: needsAdminSetup(),
    env_admin_enabled: getEnvAdminConfig() !== null,
  });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.json({ user: null });
    return;
  }
  const user = resolveSessionUser(token);
  res.json({ user });
});

app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
  const nama = asTrimmedString(req.body?.nama, 80);
  const username = asTrimmedString(req.body?.username, 40);
  const kataSandi = typeof req.body?.kata_sandi === 'string' ? req.body.kata_sandi : '';
  const namaKelas = asTrimmedString(req.body?.nama_kelas ?? '', 80);

  if (!nama || nama.length < 2) {
    res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    return;
  }
  if (!username || !USERNAME_RE.test(username)) {
    res.status(400).json({
      error: 'Username harus 3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }
  if (kataSandi.length < 8 || kataSandi.length > 128) {
    res.status(400).json({ error: 'Kata sandi minimal 8 karakter.' });
    return;
  }
  if (namaKelas === null) {
    res.status(400).json({ error: 'Nama kelas tidak valid.' });
    return;
  }

  try {
    const result = runInImmediateTransaction(() => {
      if (getEnvAdminConfig() !== null || hasAnyDbAdmin()) {
        return { conflict: true as const };
      }
      const passwordHash = hashPassword(kataSandi);
      const inserted = db
        .prepare(
          "INSERT INTO pengguna (nama, username, kata_sandi, peran) VALUES (?, ?, ?, 'admin')",
        )
        .run(nama, username.toLowerCase(), passwordHash);

      const idUser = Number(inserted.lastInsertRowid);
      if (namaKelas.length > 0) {
        db.prepare(
          "UPDATE kelas SET nama_kelas = ?, updated_at = datetime('now') WHERE id_kelas = 1",
        ).run(namaKelas);
      }

      return {
        conflict: false as const,
        user: {
          id_user: idUser,
          nama,
          username: username.toLowerCase(),
          peran: 'admin' as const,
          is_env_admin: false,
        },
      };
    });

    if (result.conflict) {
      res.status(409).json({ error: 'Akun admin sudah terdaftar. Silakan masuk melalui halaman login.' });
      return;
    }

    const token = createSession(result.user.id_user, false);
    res.status(201).json({ token, user: result.user });
  } catch (err) {
    const msg = mapSqliteError(err);
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Username tersebut sudah digunakan.' });
      return;
    }
    res.status(500).json({ error: 'Gagal membuat akun admin.' });
  }
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const username = asTrimmedString(req.body?.username, 60);
  const kataSandi = typeof req.body?.kata_sandi === 'string' ? req.body.kata_sandi : '';

  if (!username || !kataSandi || kataSandi.length > 128) {
    res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
    return;
  }

  const rateKey = `${req.ip || 'local'}:${username.toLowerCase()}`;
  if (!checkLoginRateLimit(rateKey)) {
    res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi.' });
    return;
  }

  if (verifyEnvAdminCredentials(username, kataSandi)) {
    resetLoginRateLimit(rateKey);
    const envAdmin = getEnvAdminConfig()!;
    const token = createSession(null, true);
    res.json({
      token,
      user: {
        id_user: null,
        nama: 'Admin Kelas',
        username: envAdmin.username,
        peran: 'admin',
        is_env_admin: true,
      },
    });
    return;
  }

  const user = db
    .prepare('SELECT id_user, nama, username, kata_sandi, peran FROM pengguna WHERE username = ? COLLATE NOCASE')
    .get(username) as unknown as Pick<PenggunaRow, 'id_user' | 'nama' | 'username' | 'kata_sandi' | 'peran'> | undefined;

  if (!user || !verifyPassword(kataSandi, user.kata_sandi)) {
    res.status(401).json({ error: 'Username atau kata sandi salah.' });
    return;
  }

  resetLoginRateLimit(rateKey);
  const token = createSession(user.id_user, false);
  res.json({
    token,
    user: {
      id_user: user.id_user,
      nama: user.nama,
      username: user.username,
      peran: user.peran,
      is_env_admin: false,
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req: Request, res: Response) => {
  if (req.authToken) {
    revokeSession(req.authToken);
  }
  res.json({ ok: true });
});

// Single-class settings (Admin only)
app.put('/api/kelas', requireAdmin, (req: Request, res: Response) => {
  const namaKelas = asTrimmedString(req.body?.nama_kelas ?? '', 80);
  const infoDatabase = asTrimmedString(req.body?.info_database ?? '', 240);
  const infoHosting = asTrimmedString(req.body?.info_hosting ?? '', 240);
  const cetakAktif = typeof req.body?.cetak_aktif === 'boolean' ? req.body.cetak_aktif : null;
  const rawHari = req.body?.daftar_hari;
  const rawSlot = req.body?.slot_waktu;

  if (namaKelas === null || infoDatabase === null || infoHosting === null || cetakAktif === null) {
    res.status(400).json({ error: 'Data pengaturan kelas tidak valid.' });
    return;
  }

  if (!Array.isArray(rawHari) || rawHari.length > 14) {
    res.status(400).json({ error: 'Daftar hari belajar maksimal 14 entri.' });
    return;
  }

  const daftarHari: string[] = [];
  const seenDays = new Set<string>();
  for (const item of rawHari) {
    const clean = asTrimmedString(item, 40);
    if (!clean) {
      res.status(400).json({ error: 'Nama hari belajar tidak boleh kosong.' });
      return;
    }
    const key = clean.toLowerCase();
    if (seenDays.has(key)) {
      res.status(400).json({ error: `Nama hari "${clean}" tidak boleh duplikat.` });
      return;
    }
    seenDays.add(key);
    daftarHari.push(clean);
  }

  if (!Array.isArray(rawSlot) || rawSlot.length > 40) {
    res.status(400).json({ error: 'Daftar slot jam pelajaran maksimal 40 entri.' });
    return;
  }

  const slotWaktu: SlotWaktu[] = [];
  for (let i = 0; i < rawSlot.length; i += 1) {
    const item = rawSlot[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') {
      res.status(400).json({ error: 'Format slot jam pelajaran tidak valid.' });
      return;
    }
    const id = asTrimmedString(item.id, 64) || `slot-${i + 1}`;
    const label = asTrimmedString(item.label, 60);
    const jamMulai = asTrimmedString(item.jam_mulai, 5);
    const jamSelesai = asTrimmedString(item.jam_selesai, 5);
    const tipe = item.tipe;

    if (!label) {
      res.status(400).json({ error: 'Setiap slot jam wajib memiliki label.' });
      return;
    }
    if (!jamMulai || !TIME_RE.test(jamMulai) || !jamSelesai || !TIME_RE.test(jamSelesai)) {
      res.status(400).json({ error: `Format waktu pada "${label}" harus HH:MM (24 jam).` });
      return;
    }
    if (jamSelesai <= jamMulai) {
      res.status(400).json({ error: `Jam selesai pada "${label}" harus lebih besar dari jam mulai.` });
      return;
    }
    if (tipe !== 'pelajaran' && tipe !== 'istirahat') {
      res.status(400).json({ error: `Tipe slot pada "${label}" harus "pelajaran" atau "istirahat".` });
      return;
    }

    slotWaktu.push({ id, label, jam_mulai: jamMulai, jam_selesai: jamSelesai, tipe });
  }

  slotWaktu.sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai));

  try {
    const blockedDay = runInImmediateTransaction(() => {
      const usedDays = db
        .prepare('SELECT DISTINCT hari FROM jadwal WHERE id_kelas = 1')
        .all() as { hari: string }[];

      const allowedSet = new Set(daftarHari);
      const removed = usedDays.find((row) => !allowedSet.has(row.hari));
      if (removed) {
        return removed.hari;
      }

      db.prepare(`
        UPDATE kelas
        SET nama_kelas = ?,
            daftar_hari = ?,
            slot_waktu = ?,
            cetak_aktif = ?,
            info_database = ?,
            info_hosting = ?,
            updated_at = datetime('now')
        WHERE id_kelas = 1
      `).run(
        namaKelas,
        JSON.stringify(daftarHari),
        JSON.stringify(slotWaktu),
        cetakAktif ? 1 : 0,
        infoDatabase,
        infoHosting,
      );
      return null;
    });

    if (blockedDay) {
      res.status(409).json({
        error: `Hari "${blockedDay}" masih digunakan pada jadwal pelajaran. Hapus atau pindahkan jadwal pada hari tersebut terlebih dahulu.`,
      });
      return;
    }

    res.json({ kelas: getKelas() });
  } catch {
    res.status(500).json({ error: 'Gagal menyimpan pengaturan kelas.' });
  }
});

// Guru CRUD (Admin only for write)
app.post('/api/guru', requireAdmin, (req: Request, res: Response) => {
  const namaGuru = asTrimmedString(req.body?.nama_guru, 100);
  if (!namaGuru) {
    res.status(400).json({ error: 'Nama guru wajib diisi.' });
    return;
  }
  const existing = db
    .prepare('SELECT id_guru FROM guru WHERE nama_guru = ? COLLATE NOCASE')
    .get(namaGuru) as { id_guru: number } | undefined;
  if (existing) {
    res.status(409).json({ error: 'Nama guru tersebut sudah terdaftar.' });
    return;
  }

  const inserted = db.prepare('INSERT INTO guru (nama_guru) VALUES (?)').run(namaGuru);
  const row = db
    .prepare('SELECT id_guru, nama_guru, created_at FROM guru WHERE id_guru = ?')
    .get(Number(inserted.lastInsertRowid)) as unknown as GuruRow;
  res.status(201).json({ guru: row });
});

app.put('/api/guru/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const namaGuru = asTrimmedString(req.body?.nama_guru, 100);
  if (!id || !namaGuru) {
    res.status(400).json({ error: 'Data guru tidak valid.' });
    return;
  }
  const duplicate = db
    .prepare('SELECT id_guru FROM guru WHERE nama_guru = ? COLLATE NOCASE AND id_guru != ?')
    .get(namaGuru, id) as { id_guru: number } | undefined;
  if (duplicate) {
    res.status(409).json({ error: 'Nama guru tersebut sudah digunakan.' });
    return;
  }

  const result = db.prepare('UPDATE guru SET nama_guru = ? WHERE id_guru = ?').run(namaGuru, id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Data guru tidak ditemukan.' });
    return;
  }
  const row = db
    .prepare('SELECT id_guru, nama_guru, created_at FROM guru WHERE id_guru = ?')
    .get(id) as unknown as GuruRow;
  res.json({ guru: row });
});

app.delete('/api/guru/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID guru tidak valid.' });
    return;
  }
  const ref = db
    .prepare('SELECT COUNT(1) AS total FROM jadwal WHERE id_guru = ?')
    .get(id) as { total: number };
  if (ref.total > 0) {
    res.status(409).json({
      error: `Guru masih tercantum pada ${ref.total} jadwal pelajaran. Ubah atau hapus jadwal terkait terlebih dahulu.`,
    });
    return;
  }

  const result = db.prepare('DELETE FROM guru WHERE id_guru = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Data guru tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

// Mata Pelajaran CRUD (Admin only for write)
app.post('/api/mapel', requireAdmin, (req: Request, res: Response) => {
  const namaMapel = asTrimmedString(req.body?.nama_mapel, 100);
  if (!namaMapel) {
    res.status(400).json({ error: 'Nama mata pelajaran wajib diisi.' });
    return;
  }
  const existing = db
    .prepare('SELECT id_mapel FROM mata_pelajaran WHERE nama_mapel = ? COLLATE NOCASE')
    .get(namaMapel) as { id_mapel: number } | undefined;
  if (existing) {
    res.status(409).json({ error: 'Mata pelajaran tersebut sudah terdaftar.' });
    return;
  }

  const inserted = db.prepare('INSERT INTO mata_pelajaran (nama_mapel) VALUES (?)').run(namaMapel);
  const row = db
    .prepare('SELECT id_mapel, nama_mapel, created_at FROM mata_pelajaran WHERE id_mapel = ?')
    .get(Number(inserted.lastInsertRowid)) as unknown as MapelRow;
  res.status(201).json({ mapel: row });
});

app.put('/api/mapel/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const namaMapel = asTrimmedString(req.body?.nama_mapel, 100);
  if (!id || !namaMapel) {
    res.status(400).json({ error: 'Data mata pelajaran tidak valid.' });
    return;
  }
  const duplicate = db
    .prepare('SELECT id_mapel FROM mata_pelajaran WHERE nama_mapel = ? COLLATE NOCASE AND id_mapel != ?')
    .get(namaMapel, id) as { id_mapel: number } | undefined;
  if (duplicate) {
    res.status(409).json({ error: 'Nama mata pelajaran tersebut sudah digunakan.' });
    return;
  }

  const result = db
    .prepare('UPDATE mata_pelajaran SET nama_mapel = ? WHERE id_mapel = ?')
    .run(namaMapel, id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
    return;
  }
  const row = db
    .prepare('SELECT id_mapel, nama_mapel, created_at FROM mata_pelajaran WHERE id_mapel = ?')
    .get(id) as unknown as MapelRow;
  res.json({ mapel: row });
});

app.delete('/api/mapel/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID mata pelajaran tidak valid.' });
    return;
  }
  const ref = db
    .prepare('SELECT COUNT(1) AS total FROM jadwal WHERE id_mapel = ?')
    .get(id) as { total: number };
  if (ref.total > 0) {
    res.status(409).json({
      error: `Mata pelajaran masih digunakan pada ${ref.total} jadwal. Ubah atau hapus jadwal terkait terlebih dahulu.`,
    });
    return;
  }

  const result = db.prepare('DELETE FROM mata_pelajaran WHERE id_mapel = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

// Jadwal CRUD with atomic overlap conflict checking (F-04, F-06)
interface JadwalInput {
  hari: string;
  jam_mulai: string;
  jam_selesai: string;
  id_guru: number;
  id_mapel: number;
  catatan: string;
}

function validateJadwalInput(body: Record<string, unknown> | undefined): { data?: JadwalInput; error?: string } {
  const hari = asTrimmedString(body?.hari, 40);
  const jamMulai = asTrimmedString(body?.jam_mulai, 5);
  const jamSelesai = asTrimmedString(body?.jam_selesai, 5);
  const catatan = asTrimmedString(body?.catatan ?? '', 300);
  const idGuruRaw = body?.id_guru;
  const idMapelRaw = body?.id_mapel;
  const idGuru = typeof idGuruRaw === 'number' && Number.isSafeInteger(idGuruRaw) && idGuruRaw > 0
    ? idGuruRaw
    : typeof idGuruRaw === 'string'
      ? parsePositiveInt(idGuruRaw)
      : null;
  const idMapel = typeof idMapelRaw === 'number' && Number.isSafeInteger(idMapelRaw) && idMapelRaw > 0
    ? idMapelRaw
    : typeof idMapelRaw === 'string'
      ? parsePositiveInt(idMapelRaw)
      : null;

  if (!hari) return { error: 'Hari wajib dipilih.' };
  if (!jamMulai || !TIME_RE.test(jamMulai)) return { error: 'Jam mulai wajib diisi dengan format HH:MM.' };
  if (!jamSelesai || !TIME_RE.test(jamSelesai)) return { error: 'Jam selesai wajib diisi dengan format HH:MM.' };
  if (jamSelesai <= jamMulai) return { error: 'Jam selesai harus lebih besar daripada jam mulai.' };
  if (!idMapel) return { error: 'Mata pelajaran wajib dipilih.' };
  if (!idGuru) return { error: 'Guru pengampu wajib dipilih.' };
  if (catatan === null) return { error: 'Catatan maksimal 300 karakter.' };

  return {
    data: {
      hari,
      jam_mulai: jamMulai,
      jam_selesai: jamSelesai,
      id_guru: idGuru,
      id_mapel: idMapel,
      catatan,
    },
  };
}

function getJadwalById(id: number): JadwalRow | undefined {
  return db
    .prepare(`
      SELECT
        j.id_jadwal, j.id_kelas, j.id_guru, j.id_mapel, j.hari,
        j.jam_mulai, j.jam_selesai, j.catatan, j.updated_at,
        g.nama_guru, m.nama_mapel
      FROM jadwal j
      INNER JOIN guru g ON g.id_guru = j.id_guru
      INNER JOIN mata_pelajaran m ON m.id_mapel = j.id_mapel
      WHERE j.id_jadwal = ? AND j.id_kelas = 1
    `)
    .get(id) as unknown as JadwalRow | undefined;
}

app.post('/api/jadwal', requireAdmin, (req: Request, res: Response) => {
  const parsed = validateJadwalInput(req.body as Record<string, unknown> | undefined);
  if (parsed.error || !parsed.data) {
    res.status(400).json({ error: parsed.error || 'Data jadwal tidak valid.' });
    return;
  }
  const input = parsed.data;

  try {
    const outcome = runInImmediateTransaction(() => {
      const kelas = getKelas();
      if (kelas.daftar_hari.length === 0) {
        return { status: 400, error: 'Daftar hari belajar belum diatur. Atur terlebih dahulu di Pengaturan Kelas.' };
      }
      if (!kelas.daftar_hari.includes(input.hari)) {
        return { status: 400, error: 'Hari yang dipilih tidak terdaftar dalam daftar hari belajar kelas.' };
      }

      const guruExists = db.prepare('SELECT 1 FROM guru WHERE id_guru = ?').get(input.id_guru);
      if (!guruExists) return { status: 400, error: 'Guru pengampu tidak ditemukan.' };

      const mapelExists = db.prepare('SELECT 1 FROM mata_pelajaran WHERE id_mapel = ?').get(input.id_mapel);
      if (!mapelExists) return { status: 400, error: 'Mata pelajaran tidak ditemukan.' };

      const conflict = db
        .prepare(`
          SELECT j.id_jadwal, j.hari, j.jam_mulai, j.jam_selesai, m.nama_mapel, g.nama_guru
          FROM jadwal j
          INNER JOIN mata_pelajaran m ON m.id_mapel = j.id_mapel
          INNER JOIN guru g ON g.id_guru = j.id_guru
          WHERE j.id_kelas = 1
            AND j.hari = ?
            AND j.jam_mulai < ?
            AND j.jam_selesai > ?
          ORDER BY j.jam_mulai ASC
          LIMIT 1
        `)
        .get(input.hari, input.jam_selesai, input.jam_mulai) as
        | { id_jadwal: number; hari: string; jam_mulai: string; jam_selesai: string; nama_mapel: string; nama_guru: string }
        | undefined;

      if (conflict) {
        return {
          status: 409,
          error: `Jadwal bentrok pada hari ${conflict.hari} dengan ${conflict.nama_mapel} (${conflict.nama_guru}, ${conflict.jam_mulai}–${conflict.jam_selesai}).`,
          conflict,
        };
      }

      const inserted = db
        .prepare(`
          INSERT INTO jadwal (id_kelas, id_guru, id_mapel, hari, jam_mulai, jam_selesai, catatan)
          VALUES (1, ?, ?, ?, ?, ?, ?)
        `)
        .run(input.id_guru, input.id_mapel, input.hari, input.jam_mulai, input.jam_selesai, input.catatan);

      return { status: 201, jadwal: getJadwalById(Number(inserted.lastInsertRowid)) };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error, conflict: outcome.conflict });
      return;
    }
    res.status(201).json({ jadwal: outcome.jadwal });
  } catch {
    res.status(500).json({ error: 'Gagal menyimpan jadwal pelajaran.' });
  }
});

app.put('/api/jadwal/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID jadwal tidak valid.' });
    return;
  }

  const parsed = validateJadwalInput(req.body as Record<string, unknown> | undefined);
  if (parsed.error || !parsed.data) {
    res.status(400).json({ error: parsed.error || 'Data jadwal tidak valid.' });
    return;
  }
  const input = parsed.data;

  try {
    const outcome = runInImmediateTransaction(() => {
      const existing = db.prepare('SELECT id_jadwal FROM jadwal WHERE id_jadwal = ? AND id_kelas = 1').get(id);
      if (!existing) return { status: 404, error: 'Jadwal tidak ditemukan.' };

      const kelas = getKelas();
      if (!kelas.daftar_hari.includes(input.hari)) {
        return { status: 400, error: 'Hari yang dipilih tidak terdaftar dalam daftar hari belajar kelas.' };
      }

      const guruExists = db.prepare('SELECT 1 FROM guru WHERE id_guru = ?').get(input.id_guru);
      if (!guruExists) return { status: 400, error: 'Guru pengampu tidak ditemukan.' };

      const mapelExists = db.prepare('SELECT 1 FROM mata_pelajaran WHERE id_mapel = ?').get(input.id_mapel);
      if (!mapelExists) return { status: 400, error: 'Mata pelajaran tidak ditemukan.' };

      const conflict = db
        .prepare(`
          SELECT j.id_jadwal, j.hari, j.jam_mulai, j.jam_selesai, m.nama_mapel, g.nama_guru
          FROM jadwal j
          INNER JOIN mata_pelajaran m ON m.id_mapel = j.id_mapel
          INNER JOIN guru g ON g.id_guru = j.id_guru
          WHERE j.id_kelas = 1
            AND j.hari = ?
            AND j.jam_mulai < ?
            AND j.jam_selesai > ?
            AND j.id_jadwal != ?
          ORDER BY j.jam_mulai ASC
          LIMIT 1
        `)
        .get(input.hari, input.jam_selesai, input.jam_mulai, id) as
        | { id_jadwal: number; hari: string; jam_mulai: string; jam_selesai: string; nama_mapel: string; nama_guru: string }
        | undefined;

      if (conflict) {
        return {
          status: 409,
          error: `Jadwal bentrok pada hari ${conflict.hari} dengan ${conflict.nama_mapel} (${conflict.nama_guru}, ${conflict.jam_mulai}–${conflict.jam_selesai}).`,
          conflict,
        };
      }

      db.prepare(`
        UPDATE jadwal
        SET id_guru = ?, id_mapel = ?, hari = ?, jam_mulai = ?, jam_selesai = ?, catatan = ?, updated_at = datetime('now')
        WHERE id_jadwal = ? AND id_kelas = 1
      `).run(input.id_guru, input.id_mapel, input.hari, input.jam_mulai, input.jam_selesai, input.catatan, id);

      return { status: 200, jadwal: getJadwalById(id) };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error, conflict: outcome.conflict });
      return;
    }
    res.json({ jadwal: outcome.jadwal });
  } catch {
    res.status(500).json({ error: 'Gagal memperbarui jadwal pelajaran.' });
  }
});

app.delete('/api/jadwal/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID jadwal tidak valid.' });
    return;
  }
  const result = db.prepare('DELETE FROM jadwal WHERE id_jadwal = ? AND id_kelas = 1').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

// Pengumuman CRUD (Admin only for write)
function getPengumumanById(id: number): PengumumanRow | undefined {
  return db
    .prepare(`
      SELECT
        p.id_pengumuman, p.id_user, p.judul, p.isi, p.tanggal,
        p.created_at, p.updated_at, COALESCE(u.nama, 'Admin Kelas') AS penulis
      FROM pengumuman p
      LEFT JOIN pengguna u ON u.id_user = p.id_user
      WHERE p.id_pengumuman = ?
    `)
    .get(id) as unknown as PengumumanRow | undefined;
}

app.post('/api/pengumuman', requireAdmin, (req: Request, res: Response) => {
  const judul = asTrimmedString(req.body?.judul, 140);
  const isi = asTrimmedString(req.body?.isi, 3000);
  const tanggal = asTrimmedString(req.body?.tanggal, 10);

  if (!judul) {
    res.status(400).json({ error: 'Judul pengumuman wajib diisi.' });
    return;
  }
  if (!isi) {
    res.status(400).json({ error: 'Isi pengumuman wajib diisi.' });
    return;
  }
  if (!tanggal || !DATE_RE.test(tanggal)) {
    res.status(400).json({ error: 'Tanggal pengumuman wajib diisi dengan format YYYY-MM-DD.' });
    return;
  }

  const inserted = db
    .prepare('INSERT INTO pengumuman (id_user, judul, isi, tanggal) VALUES (?, ?, ?, ?)')
    .run(req.authUser?.id_user ?? null, judul, isi, tanggal);
  res.status(201).json({ pengumuman: getPengumumanById(Number(inserted.lastInsertRowid)) });
});

app.put('/api/pengumuman/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const judul = asTrimmedString(req.body?.judul, 140);
  const isi = asTrimmedString(req.body?.isi, 3000);
  const tanggal = asTrimmedString(req.body?.tanggal, 10);

  if (!id || !judul || !isi || !tanggal || !DATE_RE.test(tanggal)) {
    res.status(400).json({ error: 'Data pengumuman tidak valid.' });
    return;
  }

  const result = db
    .prepare("UPDATE pengumuman SET judul = ?, isi = ?, tanggal = ?, updated_at = datetime('now') WHERE id_pengumuman = ?")
    .run(judul, isi, tanggal, id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
    return;
  }
  res.json({ pengumuman: getPengumumanById(id) });
});

app.delete('/api/pengumuman/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID pengumuman tidak valid.' });
    return;
  }
  const result = db.prepare('DELETE FROM pengumuman WHERE id_pengumuman = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

// Pengguna CRUD (Admin only — never exposes kata_sandi hash)
app.get('/api/pengguna', requireAdmin, (_req: Request, res: Response) => {
  res.json({ pengguna: listPengguna() });
});

app.post('/api/pengguna', requireAdmin, (req: Request, res: Response) => {
  const nama = asTrimmedString(req.body?.nama, 80);
  const username = asTrimmedString(req.body?.username, 40);
  const kataSandi = typeof req.body?.kata_sandi === 'string' ? req.body.kata_sandi : '';
  const peran = req.body?.peran;

  if (!nama || nama.length < 2) {
    res.status(400).json({ error: 'Nama pengguna minimal 2 karakter.' });
    return;
  }
  if (!username || !USERNAME_RE.test(username)) {
    res.status(400).json({
      error: 'Username harus 3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }
  if (kataSandi.length < 8 || kataSandi.length > 128) {
    res.status(400).json({ error: 'Kata sandi minimal 8 karakter.' });
    return;
  }
  if (!isRole(peran)) {
    res.status(400).json({ error: 'Peran pengguna harus admin, guru, atau siswa.' });
    return;
  }

  try {
    const inserted = db
      .prepare('INSERT INTO pengguna (nama, username, kata_sandi, peran) VALUES (?, ?, ?, ?)')
      .run(nama, username.toLowerCase(), hashPassword(kataSandi), peran);
    const created = db
      .prepare('SELECT id_user, nama, username, peran, created_at FROM pengguna WHERE id_user = ?')
      .get(Number(inserted.lastInsertRowid)) as unknown as PenggunaPublic;
    res.status(201).json({ pengguna: created });
  } catch (err) {
    if (mapSqliteError(err).includes('UNIQUE')) {
      res.status(409).json({ error: 'Username tersebut sudah digunakan.' });
      return;
    }
    res.status(500).json({ error: 'Gagal menambahkan akun pengguna.' });
  }
});

app.put('/api/pengguna/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const nama = asTrimmedString(req.body?.nama, 80);
  const username = asTrimmedString(req.body?.username, 40);
  const kataSandi = typeof req.body?.kata_sandi === 'string' ? req.body.kata_sandi : '';
  const peran = req.body?.peran;

  if (!id || !nama || nama.length < 2) {
    res.status(400).json({ error: 'Data pengguna tidak valid.' });
    return;
  }
  if (!username || !USERNAME_RE.test(username)) {
    res.status(400).json({
      error: 'Username harus 3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }
  if (kataSandi.length > 0 && (kataSandi.length < 8 || kataSandi.length > 128)) {
    res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
    return;
  }
  if (!isRole(peran)) {
    res.status(400).json({ error: 'Peran pengguna harus admin, guru, atau siswa.' });
    return;
  }

  try {
    const outcome = runInImmediateTransaction(() => {
      const target = db
        .prepare('SELECT id_user, peran FROM pengguna WHERE id_user = ?')
        .get(id) as { id_user: number; peran: PeranPengguna } | undefined;
      if (!target) return { status: 404, error: 'Akun pengguna tidak ditemukan.' };

      if (target.peran === 'admin' && peran !== 'admin' && getEnvAdminConfig() === null) {
        const count = db
          .prepare("SELECT COUNT(1) AS total FROM pengguna WHERE peran = 'admin'")
          .get() as { total: number };
        if (count.total <= 1) {
          return {
            status: 409,
            error: 'Tidak dapat mengubah peran admin terakhir. Tambahkan akun admin lain terlebih dahulu.',
          };
        }
      }

      if (kataSandi.length > 0) {
        db.prepare(
          'UPDATE pengguna SET nama = ?, username = ?, kata_sandi = ?, peran = ? WHERE id_user = ?',
        ).run(nama, username.toLowerCase(), hashPassword(kataSandi), peran, id);
      } else {
        db.prepare(
          'UPDATE pengguna SET nama = ?, username = ?, peran = ? WHERE id_user = ?',
        ).run(nama, username.toLowerCase(), peran, id);
      }

      if (target.peran !== peran || kataSandi.length > 0) {
        // Invalidate other sessions of the updated user on role or password change
        if (req.authUser?.id_user !== id) {
          db.prepare('DELETE FROM sesi WHERE id_user = ?').run(id);
        }
      }

      const updated = db
        .prepare('SELECT id_user, nama, username, peran, created_at FROM pengguna WHERE id_user = ?')
        .get(id) as unknown as PenggunaPublic;
      return { status: 200, pengguna: updated };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ pengguna: outcome.pengguna });
  } catch (err) {
    if (mapSqliteError(err).includes('UNIQUE')) {
      res.status(409).json({ error: 'Username tersebut sudah digunakan.' });
      return;
    }
    res.status(500).json({ error: 'Gagal memperbarui akun pengguna.' });
  }
});

app.delete('/api/pengguna/:id', requireAdmin, (req: Request, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID pengguna tidak valid.' });
    return;
  }
  if (req.authUser?.id_user === id) {
    res.status(409).json({ error: 'Anda tidak dapat menghapus akun yang sedang digunakan.' });
    return;
  }

  const outcome = runInImmediateTransaction(() => {
    const target = db
      .prepare('SELECT id_user, peran FROM pengguna WHERE id_user = ?')
      .get(id) as { id_user: number; peran: PeranPengguna } | undefined;
    if (!target) return { status: 404, error: 'Akun pengguna tidak ditemukan.' };

    if (target.peran === 'admin' && getEnvAdminConfig() === null) {
      const count = db
        .prepare("SELECT COUNT(1) AS total FROM pengguna WHERE peran = 'admin'")
        .get() as { total: number };
      if (count.total <= 1) {
        return { status: 409, error: 'Tidak dapat menghapus akun admin terakhir.' };
      }
    }

    db.prepare('DELETE FROM pengguna WHERE id_user = ?').run(id);
    return { status: 200 };
  });

  if ('error' in outcome) {
    res.status(outcome.status).json({ error: outcome.error });
    return;
  }
  res.json({ ok: true });
});

// Unmatched API route
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

// Serve frontend
async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Jadwal Kelas server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
