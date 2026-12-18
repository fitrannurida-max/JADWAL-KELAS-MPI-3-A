import type { Jadwal, PeranPengguna, SlotWaktu, TimelineItem } from '../types.ts';

export class ApiError extends Error {
  status: number;
  conflict?: {
    id_jadwal: number;
    hari: string;
    jam_mulai: string;
    jam_selesai: string;
    nama_mapel: string;
    nama_guru: string;
  };

  constructor(
    message: string,
    status: number,
    conflict?: ApiError['conflict'],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.conflict = conflict;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const safePath = path.startsWith('/') && !path.startsWith('//') ? path : `/${path.replace(/^\/+/, '')}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  let response: Response;
  try {
    response = await fetch(safePath, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.', 0);
  }

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    const message =
      record && typeof record.error === 'string' && record.error.trim().length > 0
        ? record.error
        : `Terjadi kesalahan (kode ${response.status}).`;
    const conflict = record?.conflict as ApiError['conflict'] | undefined;
    throw new ApiError(message, response.status, conflict);
  }

  if (response.status !== 204 && payload === null) {
    throw new ApiError(
      'Server mengembalikan respons yang tidak sesuai. Silakan muat ulang halaman.',
      502,
    );
  }

  return payload as T;
}

const BULAN_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function formatTanggal(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = BULAN_ID[monthIdx];
  if (!month) return isoDate;
  return `${day} ${month} ${year}`;
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatRentangWaktu(mulai: string, selesai: string): string {
  return `${mulai} – ${selesai}`;
}

export function getRoleLabel(peran: PeranPengguna): string {
  if (peran === 'admin') return 'Admin Kelas';
  if (peran === 'guru') return 'Guru';
  return 'Siswa';
}

export function getClassDisplayName(namaKelas: string): string {
  return namaKelas.trim().length > 0 ? namaKelas.trim() : 'Kelas Belum Dinamai';
}

export function buildDailyTimeline(
  dayJadwal: Jadwal[],
  slotWaktu: SlotWaktu[],
): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const row of dayJadwal) {
    items.push({
      kind: 'jadwal',
      jam_mulai: row.jam_mulai,
      jam_selesai: row.jam_selesai,
      data: row,
    });
  }
  for (const slot of slotWaktu) {
    if (slot.tipe === 'istirahat') {
      items.push({
        kind: 'istirahat',
        jam_mulai: slot.jam_mulai,
        jam_selesai: slot.jam_selesai,
        data: slot,
      });
    }
  }
  items.sort((a, b) => {
    const startCmp = a.jam_mulai.localeCompare(b.jam_mulai);
    if (startCmp !== 0) return startCmp;
    const endCmp = a.jam_selesai.localeCompare(b.jam_selesai);
    if (endCmp !== 0) return endCmp;
    return a.kind === 'jadwal' ? -1 : 1;
  });
  return items;
}

export function findJadwalConflict(
  list: Jadwal[],
  hari: string,
  jamMulai: string,
  jamSelesai: string,
  excludeId?: number | null,
): Jadwal | null {
  if (!hari || !jamMulai || !jamSelesai || jamSelesai <= jamMulai) return null;
  for (const item of list) {
    if (excludeId && item.id_jadwal === excludeId) continue;
    if (item.hari !== hari) continue;
    if (item.jam_mulai < jamSelesai && item.jam_selesai > jamMulai) {
      return item;
    }
  }
  return null;
}

function escapeCsvCell(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Neutralize spreadsheet formula injection characters
  const safe = /^[=+\-@\t\r]/.test(normalized) ? `'${normalized}` : normalized;
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadJadwalCsv(
  namaKelas: string,
  daftarHari: string[],
  jadwal: Jadwal[],
): void {
  const dayOrder = new Map<string, number>();
  daftarHari.forEach((hari, idx) => dayOrder.set(hari, idx));

  const sorted = [...jadwal].sort((a, b) => {
    const da = dayOrder.get(a.hari) ?? 999;
    const db = dayOrder.get(b.hari) ?? 999;
    if (da !== db) return da - db;
    return a.jam_mulai.localeCompare(b.jam_mulai);
  });

  const header = ['Kelas', 'Hari', 'Jam Mulai', 'Jam Selesai', 'Mata Pelajaran', 'Guru Pengampu', 'Catatan'];
  const classLabel = namaKelas.trim() || '-';
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...sorted.map((row) =>
      [
        classLabel,
        row.hari,
        row.jam_mulai,
        row.jam_selesai,
        row.nama_mapel,
        row.nama_guru,
        row.catatan || '',
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const slug = (namaKelas.trim() || 'kelas')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'kelas';

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `jadwal-${slug}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
