import { useMemo, useState } from 'react';
import { CalendarRange, Download, Printer, Search, SlidersHorizontal, X } from 'lucide-react';
import type { AuthUser, BootstrapData, Jadwal, PageKey } from '../types.ts';
import {
  buildDailyTimeline,
  downloadJadwalCsv,
  formatRentangWaktu,
  getClassDisplayName,
} from '../lib/api.ts';
import { EmptyState, PageHeader } from './UiPrimitives.tsx';

interface WeeklyScheduleViewProps {
  data: BootstrapData;
  user: AuthUser | null;
  onNavigate: (page: PageKey) => void;
}

interface TimeBand {
  key: string;
  jam_mulai: string;
  jam_selesai: string;
  label?: string;
  isBreak: boolean;
}

export function WeeklyScheduleView({ data, user, onNavigate }: WeeklyScheduleViewProps) {
  const { kelas, guru, mapel, jadwal } = data;
  const isAdmin = user?.peran === 'admin';
  const [filterGuru, setFilterGuru] = useState<string>('');
  const [guruQuery, setGuruQuery] = useState<string>('');
  const [filterMapel, setFilterMapel] = useState<string>('');

  const activeGuruId = useMemo(() => {
    if (!filterGuru) return '';
    return guru.some((g) => String(g.id_guru) === filterGuru) ? filterGuru : '';
  }, [filterGuru, guru]);

  const activeMapelId = useMemo(() => {
    if (!filterMapel) return '';
    return mapel.some((m) => String(m.id_mapel) === filterMapel) ? filterMapel : '';
  }, [filterMapel, mapel]);

  const selectedGuru = useMemo(
    () => (activeGuruId ? guru.find((g) => String(g.id_guru) === activeGuruId) ?? null : null),
    [guru, activeGuruId],
  );

  const matchingSelfGuru = useMemo(() => {
    if (user?.peran !== 'guru') return null;
    const normalized = user.nama.trim().toLowerCase();
    if (!normalized) return null;
    return guru.find((g) => g.nama_guru.trim().toLowerCase() === normalized) ?? null;
  }, [user, guru]);

  const guruLessonCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const row of jadwal) {
      counts.set(row.id_guru, (counts.get(row.id_guru) ?? 0) + 1);
    }
    return counts;
  }, [jadwal]);

  const trimmedGuruQuery = guruQuery.trim().toLowerCase();
  const hasGuruFilter = activeGuruId !== '' || trimmedGuruQuery !== '';
  const hasFilter = hasGuruFilter || activeMapelId !== '';

  const filteredJadwal = useMemo(() => {
    return jadwal.filter((row) => {
      if (activeGuruId && String(row.id_guru) !== activeGuruId) return false;
      if (trimmedGuruQuery && !row.nama_guru.toLowerCase().includes(trimmedGuruQuery)) return false;
      if (activeMapelId && String(row.id_mapel) !== activeMapelId) return false;
      return true;
    });
  }, [jadwal, activeGuruId, trimmedGuruQuery, activeMapelId]);

  const filteredDayCount = useMemo(() => {
    const days = new Set<string>();
    for (const row of filteredJadwal) days.add(row.hari);
    return days.size;
  }, [filteredJadwal]);

  const slotLabelByBand = useMemo(() => {
    const map = new Map<string, string>();
    for (const slot of kelas.slot_waktu) {
      const key = `${slot.jam_mulai}|${slot.jam_selesai}`;
      if (!map.has(key)) map.set(key, slot.label);
    }
    return map;
  }, [kelas.slot_waktu]);

  type MatrixCell =
    | { kind: 'skip' }
    | { kind: 'lesson'; entries: Jadwal[]; rowSpan: number };

  const { timeBands, matrixCells } = useMemo(() => {
    const baseMap = new Map<string, TimeBand>();
    for (const slot of kelas.slot_waktu) {
      const key = `${slot.jam_mulai}|${slot.jam_selesai}`;
      if (!baseMap.has(key)) {
        baseMap.set(key, {
          key,
          jam_mulai: slot.jam_mulai,
          jam_selesai: slot.jam_selesai,
          label: slot.label,
          isBreak: slot.tipe === 'istirahat',
        });
      }
    }
    const sortedBase = Array.from(baseMap.values()).sort((a, b) => {
      const s = a.jam_mulai.localeCompare(b.jam_mulai);
      return s !== 0 ? s : a.jam_selesai.localeCompare(b.jam_selesai);
    });

    const getRangeLabel = (mulai: string, selesai: string): string | undefined => {
      const exact = slotLabelByBand.get(`${mulai}|${selesai}`);
      if (exact) return exact;
      const startIdx = sortedBase.findIndex((b) => !b.isBreak && b.jam_mulai === mulai);
      if (startIdx < 0) return undefined;
      let cursor = startIdx;
      while (cursor < sortedBase.length && !sortedBase[cursor].isBreak) {
        if (sortedBase[cursor].jam_selesai === selesai) {
          const first = sortedBase[startIdx].label;
          const last = sortedBase[cursor].label;
          return first && last && first !== last ? `${first} – ${last}` : first;
        }
        if (
          cursor + 1 >= sortedBase.length ||
          sortedBase[cursor].jam_selesai !== sortedBase[cursor + 1].jam_mulai
        ) {
          break;
        }
        cursor += 1;
      }
      return undefined;
    };

    const findContiguousSpan = (
      bands: TimeBand[],
      mulai: string,
      selesai: string,
    ): { start: number; span: number } | null => {
      const start = bands.findIndex((b) => !b.isBreak && b.jam_mulai === mulai);
      if (start < 0) return null;
      let end = start;
      while (end < bands.length && !bands[end].isBreak) {
        if (bands[end].jam_selesai === selesai) {
          return { start, span: end - start + 1 };
        }
        if (end + 1 >= bands.length || bands[end].jam_selesai !== bands[end + 1].jam_mulai) {
          return null;
        }
        end += 1;
      }
      return null;
    };

    const bandMap = new Map<string, TimeBand>();
    if (!hasFilter) {
      for (const b of sortedBase) {
        bandMap.set(b.key, { ...b });
      }
    }

    for (const row of filteredJadwal) {
      const key = `${row.jam_mulai}|${row.jam_selesai}`;
      const existing = bandMap.get(key);
      if (existing) {
        if (existing.isBreak) existing.isBreak = false;
        continue;
      }
      if (!hasFilter && findContiguousSpan(sortedBase, row.jam_mulai, row.jam_selesai)) {
        // Covered cleanly by consecutive configured slots; no duplicate band needed.
        continue;
      }
      bandMap.set(key, {
        key,
        jam_mulai: row.jam_mulai,
        jam_selesai: row.jam_selesai,
        label: getRangeLabel(row.jam_mulai, row.jam_selesai),
        isBreak: false,
      });
    }

    let bands = Array.from(bandMap.values()).sort((a, b) => {
      const s = a.jam_mulai.localeCompare(b.jam_mulai);
      return s !== 0 ? s : a.jam_selesai.localeCompare(b.jam_selesai);
    });

    let addedFallback = false;
    for (const row of filteredJadwal) {
      const key = `${row.jam_mulai}|${row.jam_selesai}`;
      if (bandMap.has(key)) continue;
      if (!findContiguousSpan(bands, row.jam_mulai, row.jam_selesai)) {
        bandMap.set(key, {
          key,
          jam_mulai: row.jam_mulai,
          jam_selesai: row.jam_selesai,
          label: getRangeLabel(row.jam_mulai, row.jam_selesai),
          isBreak: false,
        });
        addedFallback = true;
      }
    }
    if (addedFallback) {
      bands = Array.from(bandMap.values()).sort((a, b) => {
        const s = a.jam_mulai.localeCompare(b.jam_mulai);
        return s !== 0 ? s : a.jam_selesai.localeCompare(b.jam_selesai);
      });
    }

    const cells = new Map<string, MatrixCell>();
    for (const row of filteredJadwal) {
      const exactIdx = bands.findIndex(
        (b) => b.jam_mulai === row.jam_mulai && b.jam_selesai === row.jam_selesai,
      );
      if (exactIdx >= 0) {
        const key = `${row.hari}||${exactIdx}`;
        const prev = cells.get(key);
        if (prev && prev.kind === 'lesson') {
          prev.entries.push(row);
        } else {
          cells.set(key, { kind: 'lesson', entries: [row], rowSpan: 1 });
        }
        continue;
      }

      const spanMatch = findContiguousSpan(bands, row.jam_mulai, row.jam_selesai);
      if (spanMatch) {
        let blocked = false;
        for (let i = spanMatch.start; i < spanMatch.start + spanMatch.span; i += 1) {
          if (cells.has(`${row.hari}||${i}`)) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          cells.set(`${row.hari}||${spanMatch.start}`, {
            kind: 'lesson',
            entries: [row],
            rowSpan: spanMatch.span,
          });
          for (let i = spanMatch.start + 1; i < spanMatch.start + spanMatch.span; i += 1) {
            cells.set(`${row.hari}||${i}`, { kind: 'skip' });
          }
        }
      }
    }

    return { timeBands: bands, matrixCells: cells };
  }, [kelas.slot_waktu, filteredJadwal, hasFilter, slotLabelByBand]);

  function resetFilters() {
    setFilterGuru('');
    setGuruQuery('');
    setFilterMapel('');
  }

  const classTitle = getClassDisplayName(kelas.nama_kelas);
  const teacherFilterLabel = selectedGuru
    ? selectedGuru.nama_guru
    : trimmedGuruQuery
      ? `"${guruQuery.trim()}"`
      : null;

  return (
    <div className="space-y-6">
      {/* Print-only heading */}
      <div className="hidden print-block border-b border-slate-300 pb-3 mb-4">
        <p className="text-xs text-slate-600">
          Jadwal Kelas · Jadwal Mingguan
          {teacherFilterLabel ? ` · Guru: ${teacherFilterLabel}` : ''}
        </p>
        <h1 className="text-xl font-bold text-slate-900 mt-0.5">{classTitle}</h1>
      </div>

      <PageHeader
        title="Jadwal Mingguan"
        description={`Keseluruhan jadwal pelajaran selama satu minggu untuk ${classTitle}.`}
        actions={
          <>
            {kelas.cetak_aktif && filteredJadwal.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => downloadJadwalCsv(kelas.nama_kelas, kelas.daftar_hari, filteredJadwal)}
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
          icon={<CalendarRange className="h-5 w-5" />}
          title="Jadwal mingguan belum tersedia"
          description={
            isAdmin
              ? 'Tambahkan daftar hari belajar pada Pengaturan Kelas, lalu susun jadwal pelajaran.'
              : 'Admin kelas belum menetapkan daftar hari belajar dan jadwal pelajaran.'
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
          <section
            aria-label="Filter jadwal mingguan"
            className="rounded-lg border border-slate-200 bg-white p-4 print-hidden"
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
                <div className="min-w-0 sm:min-w-[210px]">
                  <label
                    htmlFor="weekly-filter-guru"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Filter Guru
                  </label>
                  <select
                    id="weekly-filter-guru"
                    value={activeGuruId}
                    disabled={guru.length === 0}
                    onChange={(e) => {
                      setFilterGuru(e.target.value);
                      if (e.target.value) setGuruQuery('');
                    }}
                    className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  >
                    <option value="">
                      {guru.length === 0 ? 'Belum ada data guru' : 'Semua guru'}
                    </option>
                    {guru.map((g) => {
                      const count = guruLessonCounts.get(g.id_guru) ?? 0;
                      return (
                        <option key={g.id_guru} value={String(g.id_guru)}>
                          {jadwal.length > 0 ? `${g.nama_guru} (${count})` : g.nama_guru}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="min-w-0 sm:min-w-[220px]">
                  <label
                    htmlFor="weekly-search-guru"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Cari Nama Guru
                  </label>
                  <div className="relative mt-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="weekly-search-guru"
                      type="search"
                      value={guruQuery}
                      disabled={guru.length === 0 && jadwal.length === 0}
                      onChange={(e) => {
                        setGuruQuery(e.target.value);
                        if (e.target.value.trim()) setFilterGuru('');
                      }}
                      placeholder="Ketik nama guru..."
                      className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                    />
                  </div>
                </div>

                {mapel.length > 0 && jadwal.length > 0 ? (
                  <div className="min-w-0 sm:min-w-[190px]">
                    <label
                      htmlFor="weekly-filter-mapel"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Mata Pelajaran
                    </label>
                    <select
                      id="weekly-filter-mapel"
                      value={activeMapelId}
                      onChange={(e) => setFilterMapel(e.target.value)}
                      className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                    >
                      <option value="">Semua mata pelajaran</option>
                      {mapel.map((m) => (
                        <option key={m.id_mapel} value={String(m.id_mapel)}>
                          {m.nama_mapel}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {matchingSelfGuru ? (
                  <button
                    type="button"
                    onClick={() => {
                      const selfId = String(matchingSelfGuru.id_guru);
                      if (activeGuruId === selfId) {
                        setFilterGuru('');
                      } else {
                        setFilterGuru(selfId);
                        setGuruQuery('');
                      }
                    }}
                    className={`h-10 rounded-md border px-3.5 text-sm font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                      activeGuruId === String(matchingSelfGuru.id_guru)
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    Jadwal saya
                  </button>
                ) : null}

                {hasFilter ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    <X className="h-4 w-4" />
                    Reset filter
                  </button>
                ) : null}
              </div>
            </div>

            {hasFilter ? (
              <p className="mt-3 border-t border-slate-200 pt-3 text-xs text-slate-600">
                {teacherFilterLabel ? (
                  <>
                    Jadwal mengajar{' '}
                    <span className="font-medium text-slate-900">{teacherFilterLabel}</span>
                    <span aria-hidden="true"> · </span>
                  </>
                ) : null}
                <span className="tabular-nums font-medium text-slate-900">
                  {filteredJadwal.length}
                </span>{' '}
                sesi pada{' '}
                <span className="tabular-nums font-medium text-slate-900">{filteredDayCount}</span>{' '}
                hari
              </p>
            ) : null}
          </section>

          {timeBands.length === 0 ? (
            <EmptyState
              icon={<CalendarRange className="h-5 w-5" />}
              title={
                hasFilter
                  ? 'Tidak ada jadwal yang sesuai filter'
                  : 'Belum ada jadwal pelajaran'
              }
              description={
                hasFilter
                  ? teacherFilterLabel
                    ? `Belum ada jadwal mengajar untuk ${teacherFilterLabel}${activeMapelId ? ' pada mata pelajaran yang dipilih' : ''}.`
                    : 'Tidak ada jadwal yang sesuai dengan filter yang dipilih.'
                  : isAdmin
                    ? 'Tambahkan mata pelajaran, guru pengampu, dan jadwal melalui menu pengelolaan.'
                    : 'Admin kelas belum menerbitkan jadwal pelajaran.'
              }
              action={
                hasFilter ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="h-10 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Tampilkan semua jadwal
                  </button>
                ) : isAdmin ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('kelola-jadwal')}
                    className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    Tambah Jadwal
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Desktop & print matrix table */}
              <div className="hidden md:block print-block rounded-lg border border-slate-200 bg-white overflow-hidden print-sheet">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                        <th className="py-3 px-4 border-r border-slate-200 whitespace-nowrap w-36">
                          Waktu
                        </th>
                        {kelas.daftar_hari.map((hari) => (
                          <th
                            key={hari}
                            className="py-3 px-3 border-r last:border-r-0 border-slate-200 min-w-[148px]"
                          >
                            {hari}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {timeBands.map((band, bandIdx) => {
                        if (band.isBreak) {
                          return (
                            <tr key={band.key} className="bg-slate-50 text-slate-600">
                              <td className="py-2.5 px-4 border-b border-r border-slate-200 font-mono text-xs tabular-nums whitespace-nowrap">
                                {formatRentangWaktu(band.jam_mulai, band.jam_selesai)}
                              </td>
                              <td
                                colSpan={kelas.daftar_hari.length}
                                className="py-2.5 px-3 border-b border-slate-200 text-xs font-medium"
                              >
                                {band.label || 'Istirahat'} · Waktu istirahat
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={band.key} className="align-top">
                            <td className="py-3 px-4 border-b border-r border-slate-200 whitespace-nowrap bg-white">
                              <div className="font-mono text-xs tabular-nums text-slate-800">
                                {formatRentangWaktu(band.jam_mulai, band.jam_selesai)}
                              </div>
                              {band.label ? (
                                <div className="mt-0.5 text-[11px] text-slate-500">{band.label}</div>
                              ) : null}
                            </td>
                            {kelas.daftar_hari.map((hari) => {
                              const cell = matrixCells.get(`${hari}||${bandIdx}`);
                              if (cell?.kind === 'skip') return null;
                              const entries = cell?.kind === 'lesson' ? cell.entries : [];
                              const rowSpan = cell?.kind === 'lesson' ? cell.rowSpan : 1;
                              return (
                                <td
                                  key={`${hari}-${band.key}`}
                                  rowSpan={rowSpan > 1 ? rowSpan : undefined}
                                  className={`py-3 px-3 border-b border-r last:border-r-0 border-slate-200 align-top ${
                                    hasGuruFilter && entries.length > 0
                                      ? 'bg-blue-50/50'
                                      : entries.length > 0
                                        ? 'bg-slate-50/50'
                                        : 'bg-white'
                                  }`}
                                >
                                  {entries.length === 0 ? (
                                    <span className="text-xs text-slate-300">—</span>
                                  ) : (
                                    <div className="space-y-2.5">
                                      {entries.map((entry) => (
                                        <div key={entry.id_jadwal}>
                                          {rowSpan > 1 ? (
                                            <p className="font-mono text-[11px] tabular-nums text-slate-500 mb-0.5">
                                              {formatRentangWaktu(entry.jam_mulai, entry.jam_selesai)}
                                            </p>
                                          ) : null}
                                          <p className="font-semibold text-slate-900 leading-snug">
                                            {entry.nama_mapel}
                                          </p>
                                          <p className="mt-0.5 text-xs text-slate-700 leading-snug">
                                            {entry.nama_guru}
                                          </p>
                                          {entry.catatan ? (
                                            <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                                              {entry.catatan}
                                            </p>
                                          ) : null}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile stacked day-by-day list */}
              <div className="space-y-4 md:hidden print-hidden">
                {kelas.daftar_hari
                  .filter((hari) => !hasFilter || filteredJadwal.some((r) => r.hari === hari))
                  .map((hari) => {
                  const dayRows = filteredJadwal.filter((r) => r.hari === hari);
                  const items = buildDailyTimeline(dayRows, hasFilter ? [] : kelas.slot_waktu);
                  return (
                    <section
                      key={hari}
                      className="rounded-lg border border-slate-200 bg-white overflow-hidden"
                    >
                      <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 flex items-baseline justify-between">
                        <h2 className="text-sm font-semibold text-slate-900">{hari}</h2>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {dayRows.length} pelajaran
                        </span>
                      </div>
                      {items.length === 0 ? (
                        <p className="px-4 py-4 text-xs text-slate-500">Tidak ada jadwal.</p>
                      ) : (
                        <ul className="divide-y divide-slate-200">
                          {items.map((item) =>
                            item.kind === 'istirahat' ? (
                              <li
                                key={`m-break-${item.data.id}`}
                                className="bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600"
                              >
                                <span className="font-mono tabular-nums">
                                  {formatRentangWaktu(item.jam_mulai, item.jam_selesai)}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span>{item.data.label}</span>
                              </li>
                            ) : (
                              <li key={`m-lesson-${item.data.id_jadwal}`} className="px-4 py-3">
                                <p className="font-mono text-xs tabular-nums text-slate-600">
                                  {formatRentangWaktu(item.data.jam_mulai, item.data.jam_selesai)}
                                </p>
                                <p className="mt-0.5 text-sm font-medium text-slate-900">
                                  {item.data.nama_mapel}
                                </p>
                                <p className="text-xs text-slate-600">{item.data.nama_guru}</p>
                                {item.data.catatan ? (
                                  <p className="mt-1 text-xs text-slate-500">{item.data.catatan}</p>
                                ) : null}
                              </li>
                            ),
                          )}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
