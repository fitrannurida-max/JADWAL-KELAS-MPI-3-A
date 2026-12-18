import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Megaphone,
  Plus,
} from 'lucide-react';
import type { AuthUser, BootstrapData, PageKey } from '../types.ts';
import {
  buildDailyTimeline,
  formatRentangWaktu,
  formatTanggal,
  getClassDisplayName,
} from '../lib/api.ts';
import { AlertBanner, EmptyState, PageHeader } from './UiPrimitives.tsx';

interface DashboardViewProps {
  data: BootstrapData;
  user: AuthUser | null;
  onNavigate: (page: PageKey) => void;
}

export function DashboardView({ data, user, onNavigate }: DashboardViewProps) {
  const { kelas, guru, mapel, jadwal, pengumuman, auth_status } = data;
  const isAdmin = user?.peran === 'admin';
  const [selectedDay, setSelectedDay] = useState<string>(() => kelas.daftar_hari[0] ?? '');

  const activeDay = useMemo(() => {
    if (kelas.daftar_hari.length === 0) return '';
    if (selectedDay && kelas.daftar_hari.includes(selectedDay)) return selectedDay;
    return kelas.daftar_hari[0];
  }, [kelas.daftar_hari, selectedDay]);

  const dayTimeline = useMemo(() => {
    if (!activeDay) return [];
    const dayLessons = jadwal.filter((item) => item.hari === activeDay);
    return buildDailyTimeline(dayLessons, kelas.slot_waktu);
  }, [activeDay, jadwal, kelas.slot_waktu]);

  const recentAnnouncements = useMemo(() => pengumuman.slice(0, 4), [pengumuman]);

  const setupSteps = useMemo(
    () => [
      {
        label: 'Tentukan nama kelas dan daftar hari belajar',
        done: kelas.nama_kelas.trim().length > 0 && kelas.daftar_hari.length > 0,
        page: 'pengaturan' as PageKey,
      },
      {
        label: 'Tambahkan data mata pelajaran',
        done: mapel.length > 0,
        page: 'mapel' as PageKey,
      },
      {
        label: 'Tambahkan data guru pengampu',
        done: guru.length > 0,
        page: 'guru' as PageKey,
      },
      {
        label: 'Susun jadwal pelajaran kelas',
        done: jadwal.length > 0,
        page: 'kelola-jadwal' as PageKey,
      },
    ],
    [kelas.nama_kelas, kelas.daftar_hari.length, mapel.length, guru.length, jadwal.length],
  );

  const completedSteps = setupSteps.filter((s) => s.done).length;
  const showAdminChecklist = isAdmin && completedSteps < setupSteps.length;
  const classTitle = getClassDisplayName(kelas.nama_kelas);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={`Ringkasan jadwal pelajaran dan informasi terbaru untuk ${classTitle}.`}
        actions={
          isAdmin ? (
            <button
              type="button"
              onClick={() => onNavigate('kelola-jadwal')}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <Plus className="h-4 w-4" />
              Kelola Jadwal
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('mingguan')}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              Lihat Mingguan
              <ArrowRight className="h-4 w-4" />
            </button>
          )
        }
      />

      {!user && auth_status.needs_admin_setup ? (
        <div className="flex flex-col gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-blue-950 leading-relaxed">
            Akun Admin Kelas belum dibuat. Daftarkan akun admin pertama untuk mengatur nama kelas,
            hari belajar, mata pelajaran, guru, dan jadwal pelajaran.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('masuk')}
            className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 self-start sm:self-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Buat Akun Admin
          </button>
        </div>
      ) : null}

      {showAdminChecklist ? (
        <section
          aria-label="Langkah penyiapan awal"
          className="rounded-lg border border-slate-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Langkah Penyiapan Kelas</h2>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              {completedSteps} / {setupSteps.length} selesai
            </span>
          </div>
          <ol className="mt-4 divide-y divide-slate-200 border-t border-slate-200">
            {setupSteps.map((step, index) => (
              <li key={step.page} className="flex items-center justify-between gap-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-mono tabular-nums ${
                      step.done
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-slate-300 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {step.done ? <Check className="h-3.5 w-3.5" /> : index + 1}
                  </span>
                  <span
                    className={`text-sm truncate ${
                      step.done ? 'text-slate-500 line-through' : 'text-slate-900 font-medium'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(step.page)}
                  className="text-sm font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  {step.done ? 'Tinjau' : 'Buka'}
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {isAdmin && kelas.nama_kelas.trim().length === 0 && completedSteps === setupSteps.length ? (
        <AlertBanner
          tone="info"
          message="Nama kelas belum diisi. Anda dapat menentukannya pada menu Pengaturan Kelas."
        />
      ) : null}

      {/* Flat 4-column summary strip (no nested cards) */}
      <section
        aria-label="Ringkasan data kelas"
        className="grid grid-cols-2 divide-x divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:grid-cols-4 lg:divide-y-0"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-600">Total Jadwal</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {jadwal.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {kelas.daftar_hari.length} hari belajar
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-600">Mata Pelajaran</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {mapel.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Terdaftar di kelas</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-600">Guru Pengampu</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {guru.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Mengajar di kelas</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-600">Pengumuman</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {pengumuman.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Informasi perubahan</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Daily preview */}
        <section className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Jadwal Pelajaran</h2>
            <button
              type="button"
              onClick={() => onNavigate('harian')}
              className="text-sm font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap shrink-0"
            >
              Lihat jadwal harian
            </button>
          </div>

          {kelas.daftar_hari.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="h-5 w-5" />}
              title="Jadwal belum tersedia"
              description={
                isAdmin
                  ? 'Daftar hari belajar belum diatur. Buka Pengaturan Kelas untuk menentukan hari belajar dan jam pelajaran.'
                  : 'Admin kelas belum menerbitkan daftar hari dan jadwal pelajaran.'
              }
              action={
                isAdmin ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('pengaturan')}
                    className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    Atur Hari Belajar
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div
                className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 p-1.5"
                role="tablist"
                aria-label="Pilih hari"
              >
                {kelas.daftar_hari.map((hari) => {
                  const isSelected = hari === activeDay;
                  return (
                    <button
                      key={hari}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setSelectedDay(hari)}
                      className={`h-9 rounded-md px-3 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                        isSelected
                          ? 'bg-white text-slate-900 border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900 border border-transparent'
                      }`}
                    >
                      {hari}
                    </button>
                  );
                })}
              </div>

              {dayTimeline.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <p className="text-sm text-slate-600">
                    Belum ada jadwal pelajaran pada hari <span className="font-medium text-slate-900">{activeDay}</span>.
                  </p>
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('kelola-jadwal')}
                      className="mt-3 text-sm font-medium text-blue-700 hover:underline"
                    >
                      Tambahkan jadwal
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-white text-xs font-medium text-slate-500">
                        <th className="py-2.5 pl-4 pr-3 whitespace-nowrap">Waktu</th>
                        <th className="py-2.5 px-3">Mata Pelajaran</th>
                        <th className="py-2.5 pl-3 pr-4">Guru Pengampu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {dayTimeline.map((item) =>
                        item.kind === 'istirahat' ? (
                          <tr key={`break-${item.data.id}`} className="bg-slate-50 text-slate-600">
                            <td className="py-2.5 pl-4 pr-3 font-mono text-xs tabular-nums whitespace-nowrap">
                              {formatRentangWaktu(item.jam_mulai, item.jam_selesai)}
                            </td>
                            <td colSpan={2} className="py-2.5 pl-3 pr-4 text-xs font-medium">
                              {item.data.label} · Waktu istirahat
                            </td>
                          </tr>
                        ) : (
                          <tr key={`lesson-${item.data.id_jadwal}`} className="hover:bg-slate-50/70">
                            <td className="py-3 pl-4 pr-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap align-top">
                              {formatRentangWaktu(item.jam_mulai, item.jam_selesai)}
                            </td>
                            <td className="py-3 px-3 align-top">
                              <p className="font-medium text-slate-900">{item.data.nama_mapel}</p>
                              {item.data.catatan ? (
                                <p className="mt-0.5 text-xs text-slate-500">{item.data.catatan}</p>
                              ) : null}
                            </td>
                            <td className="py-3 pl-3 pr-4 text-slate-700 align-top">
                              {item.data.nama_guru}
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Latest announcements */}
        <section className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Pengumuman Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('pengumuman')}
              className="text-sm font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap shrink-0"
            >
              Semua pengumuman
            </button>
          </div>

          {recentAnnouncements.length === 0 ? (
            <EmptyState
              icon={<Megaphone className="h-5 w-5" />}
              title="Belum ada pengumuman"
              description={
                isAdmin
                  ? 'Terbitkan pengumuman apabila terdapat perubahan jam, guru pengampu, atau jadwal pelajaran.'
                  : 'Informasi perubahan jadwal dari admin kelas akan tampil di sini.'
              }
              action={
                isAdmin ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('pengumuman')}
                    className="h-10 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Buat Pengumuman
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {recentAnnouncements.map((item) => (
                <article key={item.id_pengumuman} className="p-4">
                  <h3 className="text-sm font-semibold text-slate-900">{item.judul}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    <span className="tabular-nums">{formatTanggal(item.tanggal)}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{item.penulis}</span>
                  </p>
                  <p className="mt-2 text-sm text-slate-600 line-clamp-3 whitespace-pre-line leading-relaxed">
                    {item.isi}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
