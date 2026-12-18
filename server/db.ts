import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface SlotWaktu {
  id: string;
  label: string;
  jam_mulai: string;
  jam_selesai: string;
  tipe: 'pelajaran' | 'istirahat';
}

export interface KelasRecord {
  id_kelas: number;
  nama_kelas: string;
  daftar_hari: string[];
  slot_waktu: SlotWaktu[];
  cetak_aktif: boolean;
  info_database: string;
  info_hosting: string;
  updated_at: string;
}

export interface KelasRow {
  id_kelas: number;
  nama_kelas: string;
  daftar_hari: string;
  slot_waktu: string;
  cetak_aktif: number;
  info_database: string;
  info_hosting: string;
  updated_at: string;
}

export interface GuruRow {
  id_guru: number;
  nama_guru: string;
  created_at: string;
}

export interface MapelRow {
  id_mapel: number;
  nama_mapel: string;
  created_at: string;
}

export interface JadwalRow {
  id_jadwal: number;
  id_kelas: number;
  id_guru: number;
  id_mapel: number;
  hari: string;
  jam_mulai: string;
  jam_selesai: string;
  catatan: string;
  updated_at: string;
  nama_guru: string;
  nama_mapel: string;
}

export interface PengumumanRow {
  id_pengumuman: number;
  id_user: number | null;
  judul: string;
  isi: string;
  tanggal: string;
  created_at: string;
  updated_at: string;
  penulis: string;
}

export type PeranPengguna = 'admin' | 'guru' | 'siswa';

export interface PenggunaRow {
  id_user: number;
  nama: string;
  username: string;
  kata_sandi: string;
  peran: PeranPengguna;
  created_at: string;
}

export interface PenggunaPublic {
  id_user: number;
  nama: string;
  username: string;
  peran: PeranPengguna;
  created_at: string;
}

function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  const baseDir = path.resolve(process.cwd(), 'data');
  if (!configured) {
    fs.mkdirSync(baseDir, { recursive: true });
    return path.join(baseDir, 'jadwal-kelas.db');
  }
  const resolved = path.resolve(process.cwd(), configured);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  return resolved;
}

export const DATABASE_FILE_PATH = resolveDatabasePath();
export const db = new DatabaseSync(DATABASE_FILE_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
  CREATE TABLE IF NOT EXISTS kelas (
    id_kelas INTEGER PRIMARY KEY CHECK (id_kelas = 1),
    nama_kelas TEXT NOT NULL DEFAULT '',
    daftar_hari TEXT NOT NULL DEFAULT '[]',
    slot_waktu TEXT NOT NULL DEFAULT '[]',
    cetak_aktif INTEGER NOT NULL DEFAULT 1 CHECK (cetak_aktif IN (0, 1)),
    info_database TEXT NOT NULL DEFAULT '',
    info_hosting TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS guru (
    id_guru INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_guru TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS mata_pelajaran (
    id_mapel INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_mapel TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS jadwal (
    id_jadwal INTEGER PRIMARY KEY AUTOINCREMENT,
    id_kelas INTEGER NOT NULL DEFAULT 1 CHECK (id_kelas = 1),
    id_guru INTEGER NOT NULL,
    id_mapel INTEGER NOT NULL,
    hari TEXT NOT NULL,
    jam_mulai TEXT NOT NULL,
    jam_selesai TEXT NOT NULL,
    catatan TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK (jam_selesai > jam_mulai),
    FOREIGN KEY (id_kelas) REFERENCES kelas(id_kelas) ON DELETE RESTRICT,
    FOREIGN KEY (id_guru) REFERENCES guru(id_guru) ON DELETE RESTRICT,
    FOREIGN KEY (id_mapel) REFERENCES mata_pelajaran(id_mapel) ON DELETE RESTRICT
  );

  CREATE INDEX IF NOT EXISTS idx_jadwal_kelas_hari ON jadwal (id_kelas, hari, jam_mulai);

  CREATE TABLE IF NOT EXISTS pengguna (
    id_user INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    kata_sandi TEXT NOT NULL,
    peran TEXT NOT NULL CHECK (peran IN ('admin', 'guru', 'siswa')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS pengumuman (
    id_pengumuman INTEGER PRIMARY KEY AUTOINCREMENT,
    id_user INTEGER,
    judul TEXT NOT NULL,
    isi TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (id_user) REFERENCES pengguna(id_user) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_pengumuman_tanggal ON pengumuman (tanggal DESC, id_pengumuman DESC);

  CREATE TABLE IF NOT EXISTS sesi (
    token_hash TEXT PRIMARY KEY,
    id_user INTEGER,
    is_env_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_env_admin IN (0, 1)),
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (id_user) REFERENCES pengguna(id_user) ON DELETE CASCADE
  );
`);

// Ensure the single-class row exists without fabricating any class name, days, hours, teachers, or subjects.
db.prepare(`
  INSERT OR IGNORE INTO kelas (id_kelas, nama_kelas, daftar_hari, slot_waktu, cetak_aktif, info_database, info_hosting)
  VALUES (1, '', '[]', '[]', 1, '', '')
`).run();

export function safeParseJsonArray<T>(raw: string): T[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function getKelas(): KelasRecord {
  const row = db
    .prepare(
      'SELECT id_kelas, nama_kelas, daftar_hari, slot_waktu, cetak_aktif, info_database, info_hosting, updated_at FROM kelas WHERE id_kelas = 1',
    )
    .get() as unknown as KelasRow;

  const slotWaktu = safeParseJsonArray<SlotWaktu>(row.slot_waktu).sort((a, b) =>
    a.jam_mulai.localeCompare(b.jam_mulai),
  );

  return {
    id_kelas: row.id_kelas,
    nama_kelas: row.nama_kelas,
    daftar_hari: safeParseJsonArray<string>(row.daftar_hari),
    slot_waktu: slotWaktu,
    cetak_aktif: row.cetak_aktif === 1,
    info_database: row.info_database,
    info_hosting: row.info_hosting,
    updated_at: row.updated_at,
  };
}

export function runInImmediateTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback failure when transaction is already closed.
    }
    throw err;
  }
}
