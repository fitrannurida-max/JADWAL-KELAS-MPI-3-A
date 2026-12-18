import { useMemo, useState } from 'react';
import { CalendarDays, Download, Printer, Search, SlidersHorizontal } from 'lucide-react';
import type { AuthUser, BootstrapData, PageKey } from '../types.ts';
import {
  buildDailyTimeline,
  downloadJadwalCsv,
  formatRentangWaktu,
  getClassDisplayName,
} from '../lib/api.ts';
import { EmptyState, PageHeader } from './UiPrimitives.tsx';

interface DailyScheduleViewProps {
  data: BootstrapData;
  user: AuthUser | null;
  onNavigate: (page: PageKey) => void;
}

export function DailyScheduleView({ data, user, onNavigate }: DailyScheduleViewProps) {
  const { kelas, jadwal } = data;
  const isAdmin = user?.peran === 'admin';
  const [selectedDay, setSelectedDay] = useState<string>(() => kelas.daftar_hari[0] ?? '');
  const [query, setQuery] = useState('');

  const activeDay = useMemo(() => {
    if (kelas.daftar_hari.length === 0) return '';
    if (selectedDay && kelas.daftar_hari.includes(selectedDay)) return selectedDay;
    return kelas.daftar_hari[0];
  }, [kelas.daftar_hari, selectedDay]);

  const timeline = useMemo(() => {
    if (!activeDay) return [];
    const normalized = query.trim().toLowerCase();
    const dayLessons = jadwal.filter((row) => {
      if (row.hari !== activeDay) return false;
      if (!normalized) return true;
      return (
        row.nama_mapel.toLowerCase().includes(normalized) ||
        row.nama_guru.toLowerCase().includes(normalized) ||
        row.catatan.toLowerCase().includes(normalized)
      );
    });
    if (normalized) {
      return buildDailyTimeline(dayLessons, []);
    }
    return buildDailyTimeline(dayLessons, kelas.slot_waktu);
  }, [activeDay, jadwal, kelas.slot_waktu, query]);

  const lessonCount = useMemo(
    () => jadwal.filter((row) => row.hari === activeDay).length,
    [jadwal, activeDay],
  );

  const classTitle = getClassDisplayName(kelas.nama_kelas);

  return (
    <div className="space-y-6">
      {/* Print-only heading */}
      <div className="hidden print-block border-b border-slate-300 pb-3 mb-4">
        <p className="text-xs text-slate-600">Jadwal Kelas · Jadwal Harian</p>
        <h1 className="text-xl font-bold text-slate-900 mt-0.5">
          {classTitle}{activeDay ? ` — ${activeDay}` : ''}
        </h1>
      </div>

      <PageHeader
        title="Jadwal Harian"
        description={`Susunan mata pelajaran berdasarkan hari belajar untuk ${classTitle}.`}
        actions={
          <>
            {kelas.cetak_aktif && jadwal.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => downloadJadwalCsv(kelas.nama_kelas, kelas.daftar_hari, jadwal)}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  <Download className="h-4 w-4" />
                  Unduh CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  <Printer className="h-4 w-4" />
                  Cetak
                </button>
              </>
            ) : null}
            {isAdmin ? (
              <button
                type="button"
                onClick={() => onNavigate('kelola-jadwal')}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Kelola Jadwal
              </button>
            ) : null}
          </>
        }
      />

      {kelas.daftar_hari.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title="Daftar hari belajar belum ditentukan"
          description={
            isAdmin
              ? 'Tambahkan hari belajar pada menu Pengaturan Kelas agar jadwal harian dapat disusun dan ditampilkan.'
              : 'Admin kelas belum menetapkan daftar hari belajar.'
          }
          action={
            isAdmin ? (
              <button
                type="button"
                onClick={() => onNavigate('pengaturan')}
                className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                Buka Pengaturan Kelas
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Controls bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print-hidden">
            <div
              className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100/80 p-1"
              role="tablist"
              aria-label="Pilih hari belajar"
            >
              {kelas.daftar_hari.map((hari) => {
                const active = hari === activeDay;
                return (
                  <button
                    key={hari}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedDay(hari)}
                    className={`h-9 rounded-md px-3.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                      active
                        ? 'bg-white text-slate-900 border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900 border border-transparent'
                    }`}
                  >
                    {hari}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari mapel atau guru..."
                aria-label="Cari mata pelajaran atau guru"
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              {activeDay} · <span className="tabular-nums">{lessonCount}</span> mata pelajaran
            </span>
            {query.trim() ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-blue-700 hover:underline print-hidden"
              >
                Reset pencarian
              </button>
            ) : null}
          </div>

          {timeline.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="h-5 w-5" />}
              title={query.trim() ? 'Tidak ada hasil yang cocok' : `Belum ada jadwal pada hari ${activeDay}`}
              description={
                query.trim()
                  ? 'Coba kata kunci mata pelajaran atau nama guru yang lain.'
                  : isAdmin
                    ? 'Tambahkan pelajaran melalui menu Kelola Jadwal.'
                    : 'Belum terdapat mata pelajaran yang dijadwalkan pada hari ini.'
              }
            />
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden print-sheet">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-3 pl-4 pr-3 whitespace-nowrap">Hari</th>
                      <th className="py-3 px-3 whitespace-nowrap">Jam Mulai – Selesai</th>
                      <th className="py-3 px-3">Mata Pelajaran</th>
                      <th className="py-3 px-3">Guru Pengampu</th>
                      <th className="py-3 pl-3 pr-4">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {timeline.map((item) =>
                      item.kind === 'istirahat' ? (
                        <tr key={`break-${item.data.id}`} className="bg-slate-50/90 text-slate-600">
                          <td className="py-3 pl-4 pr-3 text-xs whitespace-nowrap">{activeDay}</td>
                          <td className="py-3 px-3 font-mono text-xs tabular-nums whitespace-nowrap">
                            {formatRentangWaktu(item.jam_mulai, item.jam_selesai)}
                          </td>
                          <td colSpan={3} className="py-3 pl-3 pr-4 text-xs font-medium">
                            {item.data.label} · Waktu istirahat
                          </td>
                        </tr>
                      ) : (
                        <tr key={`lesson-${item.data.id_jadwal}`} className="hover:bg-slate-50/60">
                          <td className="py-3.5 pl-4 pr-3 text-slate-700 whitespace-nowrap align-top">
                            {item.data.hari}
                          </td>
                          <td className="py-3.5 px-3 font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap align-top">
                            {formatRentangWaktu(item.data.jam_mulai, item.data.jam_selesai)}
                          </td>
                          <td className="py-3.5 px-3 font-medium text-slate-900 align-top">
                            {item.data.nama_mapel}
                          </td>
                          <td className="py-3.5 px-3 text-slate-700 align-top">
                            {item.data.nama_guru}
                          </td>
                          <td className="py-3.5 pl-3 pr-4 text-slate-600 align-top">
                            {item.data.catatan || '—'}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
