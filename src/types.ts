export type PeranPengguna = 'admin' | 'guru' | 'siswa';

export interface SlotWaktu {
  id: string;
  label: string;
  jam_mulai: string;
  jam_selesai: string;
  tipe: 'pelajaran' | 'istirahat';
}

export interface Kelas {
  id_kelas: number;
  nama_kelas: string;
  daftar_hari: string[];
  slot_waktu: SlotWaktu[];
  cetak_aktif: boolean;
  info_database: string;
  info_hosting: string;
  updated_at: string;
}

export interface Guru {
  id_guru: number;
  nama_guru: string;
  created_at: string;
}

export interface Mapel {
  id_mapel: number;
  nama_mapel: string;
  created_at: string;
}

export interface Jadwal {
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

export interface Pengumuman {
  id_pengumuman: number;
  id_user: number | null;
  judul: string;
  isi: string;
  tanggal: string;
  created_at: string;
  updated_at: string;
  penulis: string;
}

export interface Pengguna {
  id_user: number;
  nama: string;
  username: string;
  peran: PeranPengguna;
  created_at: string;
}

export interface AuthUser {
  id_user: number | null;
  nama: string;
  username: string;
  peran: PeranPengguna;
  is_env_admin: boolean;
}

export interface BootstrapData {
  kelas: Kelas;
  guru: Guru[];
  mapel: Mapel[];
  jadwal: Jadwal[];
  pengumuman: Pengumuman[];
  auth_status: {
    needs_admin_setup: boolean;
    env_admin_enabled: boolean;
  };
  runtime_storage: {
    engine: string;
    mode: string;
  };
}

export type PageKey =
  | 'dashboard'
  | 'harian'
  | 'mingguan'
  | 'pengumuman'
  | 'kelola-jadwal'
  | 'mapel'
  | 'guru'
  | 'pengguna'
  | 'pengaturan'
  | 'masuk';

export type TimelineItem =
  | { kind: 'jadwal'; jam_mulai: string; jam_selesai: string; data: Jadwal }
  | { kind: 'istirahat'; jam_mulai: string; jam_selesai: string; data: SlotWaktu };
