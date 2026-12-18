import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import type { BootstrapData, PageKey, SlotWaktu } from '../types.ts';
import { ApiError, apiRequest, formatRentangWaktu } from '../lib/api.ts';
import { AlertBanner, PageHeader } from './UiPrimitives.tsx';

interface SettingsViewProps {
  data: BootstrapData;
  token: string | null;
  onRefresh: () => Promise<void>;
  onNavigate: (page: PageKey) => void;
  onNotice: (message: string) => void;
}

export function SettingsView({
  data,
  token,
  onRefresh,
  onNavigate,
  onNotice,
}: SettingsViewProps) {
  const { kelas, jadwal, runtime_storage } = data;
  const [namaKelas, setNamaKelas] = useState(kelas.nama_kelas);
  const [daftarHari, setDaftarHari] = useState<string[]>(kelas.daftar_hari);
  const [slotWaktu, setSlotWaktu] = useState<SlotWaktu[]>(kelas.slot_waktu);
  const [cetakAktif, setCetakAktif] = useState(kelas.cetak_aktif);
  const [infoDatabase, setInfoDatabase] = useState(kelas.info_database);
  const [infoHosting, setInfoHosting] = useState(kelas.info_hosting);

  const [newDay, setNewDay] = useState('');
  const [dayError, setDayError] = useState<string | null>(null);

  const [slotLabel, setSlotLabel] = useState('');
  const [slotMulai, setSlotMulai] = useState('');
  const [slotSelesai, setSlotSelesai] = useState('');
  const [slotTipe, setSlotTipe] = useState<'pelajaran' | 'istirahat'>('pelajaran');
  const [slotError, setSlotError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setNamaKelas(kelas.nama_kelas);
    setDaftarHari(kelas.daftar_hari);
    setSlotWaktu(kelas.slot_waktu);
    setCetakAktif(kelas.cetak_aktif);
    setInfoDatabase(kelas.info_database);
    setInfoHosting(kelas.info_hosting);
  }, [kelas]);

  const scheduleCountByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of jadwal) {
      map.set(row.hari, (map.get(row.hari) ?? 0) + 1);
    }
    return map;
  }, [jadwal]);

  const isDirty = useMemo(() => {
    return (
      namaKelas !== kelas.nama_kelas ||
      cetakAktif !== kelas.cetak_aktif ||
      infoDatabase !== kelas.info_database ||
      infoHosting !== kelas.info_hosting ||
      JSON.stringify(daftarHari) !== JSON.stringify(kelas.daftar_hari) ||
      JSON.stringify(slotWaktu) !== JSON.stringify(kelas.slot_waktu)
    );
  }, [namaKelas, cetakAktif, infoDatabase, infoHosting, daftarHari, slotWaktu, kelas]);

  function handleAddDay() {
    setDayError(null);
    const trimmed = newDay.trim();
    if (!trimmed) {
      setDayError('Masukkan nama hari belajar.');
      return;
    }
    if (daftarHari.some((d) => d.toLowerCase() === trimmed.toLowerCase())) {
      setDayError(`Hari "${trimmed}" sudah ada dalam daftar.`);
      return;
    }
    if (daftarHari.length >= 14) {
      setDayError('Maksimal 14 entri hari belajar.');
      return;
    }
    setDaftarHari([...daftarHari, trimmed]);
    setNewDay('');
  }

  function moveDay(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= daftarHari.length) return;
    const next = [...daftarHari];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setDaftarHari(next);
  }

  function removeDay(index: number) {
    setDayError(null);
    const day = daftarHari[index];
    const used = scheduleCountByDay.get(day) ?? 0;
    if (used > 0) {
      setDayError(
        `Hari "${day}" masih memiliki ${used} jadwal pelajaran. Hapus atau pindahkan jadwal tersebut terlebih dahulu.`,
      );
      return;
    }
    setDaftarHari(daftarHari.filter((_, i) => i !== index));
  }

  function handleAddSlot() {
    setSlotError(null);
    const label = slotLabel.trim();
    if (!label || !slotMulai || !slotSelesai) {
      setSlotError('Label, jam mulai, dan jam selesai wajib diisi.');
      return;
    }
    if (slotSelesai <= slotMulai) {
      setSlotError('Jam selesai harus lebih besar daripada jam mulai.');
      return;
    }
    if (slotWaktu.length >= 40) {
      setSlotError('Maksimal 40 slot jam pelajaran.');
      return;
    }
    const created: SlotWaktu = {
      id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      jam_mulai: slotMulai,
      jam_selesai: slotSelesai,
      tipe: slotTipe,
    };
    const next = [...slotWaktu, created].sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai));
    setSlotWaktu(next);
    setSlotLabel('');
    setSlotMulai(slotSelesai);
    setSlotSelesai('');
    setSlotTipe('pelajaran');
  }

  function removeSlot(id: string) {
    setSlotWaktu(slotWaktu.filter((s) => s.id !== id));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaving(true);
    try {
      await apiRequest('/api/kelas', {
        method: 'PUT',
        token,
        body: {
          nama_kelas: namaKelas.trim(),
          daftar_hari: daftarHari,
          slot_waktu: slotWaktu,
          cetak_aktif: cetakAktif,
          info_database: infoDatabase.trim(),
          info_hosting: infoHosting.trim(),
        },
      });
      await onRefresh();
      onNotice('Pengaturan kelas berhasil disimpan.');
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan kelas.');
    } finally {
      setSaving(false);
    }
  }

  const lessonSlotCount = slotWaktu.filter((s) => s.tipe === 'pelajaran').length;
  const breakSlotCount = slotWaktu.filter((s) => s.tipe === 'istirahat').length;

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <PageHeader
        title="Pengaturan Kelas"
        description="Sesuaikan identitas satu kelas, daftar hari belajar, format jam pelajaran dan istirahat, serta fitur cetak."
        actions={
          <button
            type="submit"
            disabled={saving || !isDirty}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        }
      />

      {saveError ? <AlertBanner tone="error" message={saveError} /> : null}
      {isDirty ? (
        <AlertBanner
          tone="info"
          message="Terdapat perubahan yang belum disimpan. Klik Simpan Pengaturan untuk menerapkannya."
        />
      ) : null}

      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {/* 1. Identitas Kelas */}
        <section className="p-5 sm:p-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="text-base font-semibold text-slate-900">Identitas Kelas</h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Aplikasi ini dirancang khusus untuk mengelola jadwal pelajaran satu kelas.
            </p>
          </div>
          <div className="lg:col-span-8 max-w-md space-y-3">
            <div>
              <label htmlFor="cfg-kelas" className="block text-sm font-medium text-slate-800">
                Nama Kelas
              </label>
              <input
                id="cfg-kelas"
                type="text"
                maxLength={80}
                value={namaKelas}
                onChange={(e) => setNamaKelas(e.target.value)}
                placeholder="Masukkan nama kelas"
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <p className="text-xs text-slate-500">
              Untuk menetapkan siapa yang berperan sebagai Admin Kelas / Wali Kelas, kelola melalui{' '}
              <button
                type="button"
                onClick={() => onNavigate('pengguna')}
                className="font-medium text-blue-700 hover:underline"
              >
                menu Akun Pengguna
              </button>
              .
            </p>
          </div>
        </section>

        {/* 2. Daftar Hari Belajar */}
        <section className="p-5 sm:p-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="text-base font-semibold text-slate-900">Daftar Hari Belajar</h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Tentukan sendiri urutan hari belajar sesuai kebutuhan kelas. Daftar ini digunakan pada
              Jadwal Harian, Jadwal Mingguan, dan formulir Kelola Jadwal.
            </p>
          </div>
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row max-w-md">
              <input
                type="text"
                maxLength={40}
                value={newDay}
                onChange={(e) => setNewDay(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddDay();
                  }
                }}
                placeholder="Tulis nama hari"
                aria-label="Nama hari belajar baru"
                className="h-10 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
              <button
                type="button"
                onClick={handleAddDay}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Tambah Hari
              </button>
            </div>

            {dayError ? <AlertBanner tone="error" message={dayError} /> : null}

            {daftarHari.length === 0 ? (
              <p className="text-sm text-slate-500">Belum ada hari belajar yang ditambahkan.</p>
            ) : (
              <ol className="divide-y divide-slate-200 border border-slate-200 rounded-md max-w-md">
                {daftarHari.map((hari, idx) => {
                  const used = scheduleCountByDay.get(hari) ?? 0;
                  return (
                    <li
                      key={`${hari}-${idx}`}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs tabular-nums text-slate-400 w-5">
                          {idx + 1}.
                        </span>
                        <span className="font-medium text-slate-900 truncate">{hari}</span>
                        {used > 0 ? (
                          <span className="text-xs text-slate-500 tabular-nums shrink-0">
                            · {used} jadwal
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveDay(idx, -1)}
                          aria-label={`Pindahkan ${hari} ke atas`}
                          className="flex h-8 w-8 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === daftarHari.length - 1}
                          onClick={() => moveDay(idx, 1)}
                          aria-label={`Pindahkan ${hari} ke bawah`}
                          className="flex h-8 w-8 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeDay(idx)}
                          aria-label={`Hapus ${hari}`}
                          className="flex h-8 w-8 items-center justify-center rounded text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>

        {/* 3. Format Jam Pelajaran & Istirahat */}
        <section className="p-5 sm:p-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="text-base font-semibold text-slate-900">
              Format Jam Pelajaran & Istirahat
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Tambahkan slot jam pelajaran (opsional untuk pengisian cepat) serta waktu istirahat
              agar tampil otomatis pada jadwal harian dan mingguan.
            </p>
            {slotWaktu.length > 0 ? (
              <p className="mt-2 text-xs text-slate-500 tabular-nums">
                {lessonSlotCount} jam pelajaran · {breakSlotCount} istirahat
              </p>
            ) : null}
          </div>
          <div className="lg:col-span-8 space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-end">
              <div className="sm:col-span-4">
                <label htmlFor="slot-label" className="block text-xs font-medium text-slate-700">
                  Label
                </label>
                <input
                  id="slot-label"
                  type="text"
                  maxLength={60}
                  value={slotLabel}
                  onChange={(e) => setSlotLabel(e.target.value)}
                  placeholder="Contoh: Jam ke-1"
                  className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="slot-mulai" className="block text-xs font-medium text-slate-700">
                  Mulai
                </label>
                <input
                  id="slot-mulai"
                  type="time"
                  value={slotMulai}
                  onChange={(e) => setSlotMulai(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="slot-selesai" className="block text-xs font-medium text-slate-700">
                  Selesai
                </label>
                <input
                  id="slot-selesai"
                  type="time"
                  value={slotSelesai}
                  onChange={(e) => setSlotSelesai(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="slot-tipe" className="block text-xs font-medium text-slate-700">
                  Tipe
                </label>
                <select
                  id="slot-tipe"
                  value={slotTipe}
                  onChange={(e) => setSlotTipe(e.target.value as 'pelajaran' | 'istirahat')}
                  className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                >
                  <option value="pelajaran">Pelajaran</option>
                  <option value="istirahat">Istirahat</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddSlot}
                  className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  Tambah
                </button>
              </div>
            </div>

            {slotError ? <AlertBanner tone="error" message={slotError} /> : null}

            {slotWaktu.length === 0 ? (
              <p className="text-sm text-slate-500">
                Belum ada slot waktu. Anda tetap dapat mengisi jam mulai dan jam selesai secara
                manual pada menu Kelola Jadwal.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-2.5 pl-3 pr-3">Label</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Waktu</th>
                      <th className="py-2.5 px-3">Tipe</th>
                      <th className="py-2.5 pl-3 pr-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {slotWaktu.map((slot) => (
                      <tr
                        key={slot.id}
                        className={slot.tipe === 'istirahat' ? 'bg-slate-50/80' : 'bg-white'}
                      >
                        <td className="py-2.5 pl-3 pr-3 font-medium text-slate-900">{slot.label}</td>
                        <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                          {formatRentangWaktu(slot.jam_mulai, slot.jam_selesai)}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">
                          {slot.tipe === 'istirahat' ? 'Istirahat' : 'Pelajaran'}
                        </td>
                        <td className="py-2.5 pl-3 pr-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeSlot(slot.id)}
                            aria-label={`Hapus ${slot.label}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* 4. Fitur Cetak / Unduh */}
        <section className="p-5 sm:p-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="text-base font-semibold text-slate-900">Cetak dan Unduh</h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Tentukan apakah tombol cetak dan unduh jadwal (CSV) ditampilkan kepada pengguna pada
              halaman Jadwal Harian dan Jadwal Mingguan.
            </p>
          </div>
          <div className="lg:col-span-8 flex items-start">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={cetakAktif}
                onChange={(e) => setCetakAktif(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span className="text-sm text-slate-800 leading-relaxed">
                Aktifkan fitur cetak dan unduh jadwal
              </span>
            </label>
          </div>
        </section>

        {/* 5. Basis Data & Hosting */}
        <section className="p-5 sm:p-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="text-base font-semibold text-slate-900">Basis Data dan Hosting</h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Catat layanan basis data dan hosting yang dipilih pihak kelas atau sekolah.
            </p>
          </div>
          <div className="lg:col-span-8 space-y-4 max-w-lg">
            <p className="text-xs text-slate-600">
              Mesin penyimpanan aktif saat ini:{' '}
              <span className="font-medium text-slate-900">{runtime_storage.engine}</span>
            </p>
            <div>
              <label htmlFor="cfg-db" className="block text-sm font-medium text-slate-800">
                Layanan Basis Data (catatan)
              </label>
              <input
                id="cfg-db"
                type="text"
                maxLength={240}
                value={infoDatabase}
                onChange={(e) => setInfoDatabase(e.target.value)}
                placeholder="Tulis nama layanan basis data yang digunakan"
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div>
              <label htmlFor="cfg-host" className="block text-sm font-medium text-slate-800">
                Layanan Hosting (catatan)
              </label>
              <input
                id="cfg-host"
                type="text"
                maxLength={240}
                value={infoHosting}
                onChange={(e) => setInfoHosting(e.target.value)}
                placeholder="Tulis nama layanan hosting yang digunakan"
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          </div>
        </section>
      </div>
    </form>
  );
}
