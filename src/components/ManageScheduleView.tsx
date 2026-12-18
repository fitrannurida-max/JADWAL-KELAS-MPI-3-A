import { useMemo, useState } from 'react';
import { CalendarPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { BootstrapData, Jadwal, PageKey } from '../types.ts';
import {
  ApiError,
  apiRequest,
  findJadwalConflict,
  formatRentangWaktu,
} from '../lib/api.ts';
import {
  AlertBanner,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
} from './UiPrimitives.tsx';

interface ManageScheduleViewProps {
  data: BootstrapData;
  token: string | null;
  onRefresh: () => Promise<void>;
  onNavigate: (page: PageKey) => void;
  onNotice: (message: string) => void;
}

export function ManageScheduleView({
  data,
  token,
  onRefresh,
  onNavigate,
  onNotice,
}: ManageScheduleViewProps) {
  const { kelas, guru, mapel, jadwal } = data;
  const [dayFilter, setDayFilter] = useState<string>('');
  const [query, setQuery] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Jadwal | null>(null);
  const [hari, setHari] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [jamMulai, setJamMulai] = useState('');
  const [jamSelesai, setJamSelesai] = useState('');
  const [idMapel, setIdMapel] = useState('');
  const [idGuru, setIdGuru] = useState('');
  const [catatan, setCatatan] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<Jadwal | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const lessonSlots = useMemo(
    () => kelas.slot_waktu.filter((s) => s.tipe === 'pelajaran'),
    [kelas.slot_waktu],
  );
  const breakSlots = useMemo(
    () => kelas.slot_waktu.filter((s) => s.tipe === 'istirahat'),
    [kelas.slot_waktu],
  );

  const missingPrereqs = useMemo(() => {
    const items: { label: string; page: PageKey }[] = [];
    if (kelas.daftar_hari.length === 0) {
      items.push({ label: 'Daftar hari belajar', page: 'pengaturan' });
    }
    if (mapel.length === 0) {
      items.push({ label: 'Data mata pelajaran', page: 'mapel' });
    }
    if (guru.length === 0) {
      items.push({ label: 'Data guru pengampu', page: 'guru' });
    }
    return items;
  }, [kelas.daftar_hari.length, mapel.length, guru.length]);

  const sortedFiltered = useMemo(() => {
    const order = new Map<string, number>();
    kelas.daftar_hari.forEach((d, i) => order.set(d, i));
    const q = query.trim().toLowerCase();

    return [...jadwal]
      .filter((row) => {
        if (dayFilter && row.hari !== dayFilter) return false;
        if (!q) return true;
        return (
          row.nama_mapel.toLowerCase().includes(q) ||
          row.nama_guru.toLowerCase().includes(q) ||
          row.hari.toLowerCase().includes(q) ||
          row.catatan.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const da = order.get(a.hari) ?? 999;
        const db = order.get(b.hari) ?? 999;
        if (da !== db) return da - db;
        const s = a.jam_mulai.localeCompare(b.jam_mulai);
        if (s !== 0) return s;
        return a.jam_selesai.localeCompare(b.jam_selesai);
      });
  }, [jadwal, kelas.daftar_hari, dayFilter, query]);

  const invalidTimeOrder = Boolean(jamMulai && jamSelesai && jamSelesai <= jamMulai);

  const liveConflict = useMemo(() => {
    if (!modalOpen || invalidTimeOrder) return null;
    return findJadwalConflict(jadwal, hari, jamMulai, jamSelesai, editing?.id_jadwal ?? null);
  }, [modalOpen, invalidTimeOrder, jadwal, hari, jamMulai, jamSelesai, editing]);

  const overlappingBreak = useMemo(() => {
    if (!modalOpen || !jamMulai || !jamSelesai || jamSelesai <= jamMulai) return null;
    return (
      breakSlots.find((b) => b.jam_mulai < jamSelesai && b.jam_selesai > jamMulai) ?? null
    );
  }, [modalOpen, jamMulai, jamSelesai, breakSlots]);

  function openCreate() {
    setEditing(null);
    setHari(dayFilter || kelas.daftar_hari[0] || '');
    const firstSlot = lessonSlots[0];
    setSelectedSlotId(firstSlot ? firstSlot.id : '');
    setJamMulai(firstSlot ? firstSlot.jam_mulai : '');
    setJamSelesai(firstSlot ? firstSlot.jam_selesai : '');
    setIdMapel(mapel[0] ? String(mapel[0].id_mapel) : '');
    setIdGuru(guru[0] ? String(guru[0].id_guru) : '');
    setCatatan('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(row: Jadwal) {
    setEditing(row);
    setHari(row.hari);
    const matchedSlot = lessonSlots.find(
      (s) => s.jam_mulai === row.jam_mulai && s.jam_selesai === row.jam_selesai,
    );
    setSelectedSlotId(matchedSlot ? matchedSlot.id : '');
    setJamMulai(row.jam_mulai);
    setJamSelesai(row.jam_selesai);
    setIdMapel(String(row.id_mapel));
    setIdGuru(String(row.id_guru));
    setCatatan(row.catatan);
    setFormError(null);
    setModalOpen(true);
  }

  function handleSlotSelect(slotId: string) {
    setSelectedSlotId(slotId);
    const slot = lessonSlots.find((s) => s.id === slotId);
    if (slot) {
      setJamMulai(slot.jam_mulai);
      setJamSelesai(slot.jam_selesai);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!hari || !jamMulai || !jamSelesai || !idMapel || !idGuru) {
      setFormError('Hari, jam mulai, jam selesai, mata pelajaran, dan guru pengampu wajib diisi.');
      return;
    }
    if (jamSelesai <= jamMulai) {
      setFormError('Jam selesai harus lebih besar daripada jam mulai.');
      return;
    }
    if (liveConflict) {
      setFormError(
        `Jadwal bentrok pada hari ${liveConflict.hari} dengan ${liveConflict.nama_mapel} (${liveConflict.nama_guru}, ${liveConflict.jam_mulai}–${liveConflict.jam_selesai}).`,
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        hari,
        jam_mulai: jamMulai,
        jam_selesai: jamSelesai,
        id_mapel: Number(idMapel),
        id_guru: Number(idGuru),
        catatan: catatan.trim(),
      };
      if (editing) {
        await apiRequest(`/api/jadwal/${editing.id_jadwal}`, {
          method: 'PUT',
          token,
          body: payload,
        });
        onNotice('Jadwal pelajaran berhasil diperbarui.');
      } else {
        await apiRequest('/api/jadwal', {
          method: 'POST',
          token,
          body: payload,
        });
        onNotice('Jadwal pelajaran berhasil disimpan dan diterbitkan.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan jadwal pelajaran.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiRequest(`/api/jadwal/${deleting.id_jadwal}`, {
        method: 'DELETE',
        token,
      });
      setDeleting(null);
      onNotice('Jadwal pelajaran berhasil dihapus.');
      await onRefresh();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Gagal menghapus jadwal pelajaran.');
    } finally {
      setDeleteBusy(false);
    }
  }

  const canCreate = missingPrereqs.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kelola Jadwal"
        description="Buat, ubah, dan hapus jadwal pelajaran kelas. Sistem otomatis memeriksa kemungkinan bentrok waktu pada hari yang sama."
        actions={
          <button
            type="button"
            disabled={!canCreate}
            onClick={openCreate}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Plus className="h-4 w-4" />
            Tambah Jadwal
          </button>
        }
      />

      {missingPrereqs.length > 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 space-y-3">
          <p className="text-sm font-semibold text-amber-950">
            Lengkapi data awal sebelum membuat jadwal
          </p>
          <p className="text-sm text-amber-900">
            Sesuai alur pengelolaan, siapkan terlebih dahulu bagian berikut:
          </p>
          <div className="flex flex-wrap gap-2">
            {missingPrereqs.map((item) => (
              <button
                key={item.page}
                type="button"
                onClick={() => onNavigate(item.page)}
                className="h-9 rounded-md border border-amber-300 bg-white px-3 text-xs font-medium text-amber-950 hover:bg-amber-100/60 whitespace-nowrap"
              >
                Isi {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {jadwal.length > 0 ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter hari"
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            >
              <option value="">Semua hari</option>
              {kelas.daftar_hari.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari mapel atau guru..."
                aria-label="Cari jadwal"
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          </div>

          <span className="text-xs text-slate-500 tabular-nums shrink-0">
            {sortedFiltered.length} dari {jadwal.length} jadwal
          </span>
        </div>
      ) : null}

      {sortedFiltered.length === 0 ? (
        <EmptyState
          icon={<CalendarPlus className="h-5 w-5" />}
          title={jadwal.length > 0 ? 'Jadwal tidak ditemukan' : 'Belum ada jadwal pelajaran'}
          description={
            jadwal.length > 0
              ? 'Ubah filter hari atau kata kunci pencarian.'
              : canCreate
                ? 'Klik Tambah Jadwal untuk mulai menyusun jadwal pelajaran kelas.'
                : 'Setelah hari belajar, mata pelajaran, dan guru terisi, Anda dapat menambahkan jadwal di sini.'
          }
          action={
            jadwal.length === 0 && canCreate ? (
              <button
                type="button"
                onClick={openCreate}
                className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                Tambah Jadwal Pertama
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 pl-4 pr-3 whitespace-nowrap">Hari</th>
                  <th className="py-3 px-3 whitespace-nowrap">Waktu</th>
                  <th className="py-3 px-3">Mata Pelajaran</th>
                  <th className="py-3 px-3">Guru Pengampu</th>
                  <th className="py-3 px-3">Catatan</th>
                  <th className="py-3 pl-3 pr-4 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedFiltered.map((row) => (
                  <tr key={row.id_jadwal} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-4 pr-3 font-medium text-slate-800 whitespace-nowrap">
                      {row.hari}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {formatRentangWaktu(row.jam_mulai, row.jam_selesai)}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900">{row.nama_mapel}</td>
                    <td className="py-3 px-3 text-slate-700">{row.nama_guru}</td>
                    <td className="py-3 px-3 text-slate-600 max-w-xs truncate" title={row.catatan}>
                      {row.catatan || '—'}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleting(row);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 hover:border-red-200 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Ubah Jadwal Pelajaran' : 'Tambah Jadwal Pelajaran'}
        description="Pastikan rentang waktu tidak bertumpang tindih dengan jadwal lain pada hari yang sama."
        onClose={() => (saving ? undefined : setModalOpen(false))}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? <AlertBanner tone="error" message={formError} /> : null}

          {invalidTimeOrder ? (
            <AlertBanner
              tone="error"
              message="Jam selesai harus lebih besar daripada jam mulai."
            />
          ) : null}

          {liveConflict ? (
            <AlertBanner
              tone="error"
              title="Bentrok waktu terdeteksi"
              message={`Rentang waktu ini bertumpang tindih dengan ${liveConflict.nama_mapel} (${liveConflict.nama_guru}, ${liveConflict.jam_mulai}–${liveConflict.jam_selesai}) pada hari ${liveConflict.hari}.`}
            />
          ) : null}

          {!liveConflict && !invalidTimeOrder && overlappingBreak ? (
            <AlertBanner
              tone="warning"
              title="Bersinggungan dengan waktu istirahat"
              message={`Rentang waktu ini bersinggungan dengan ${overlappingBreak.label} (${overlappingBreak.jam_mulai}–${overlappingBreak.jam_selesai}).`}
            />
          ) : null}

          <div>
            <label htmlFor="jd-hari" className="block text-sm font-medium text-slate-800">
              Hari
            </label>
            <select
              id="jd-hari"
              required
              value={hari}
              onChange={(e) => setHari(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            >
              <option value="" disabled>
                Pilih hari
              </option>
              {kelas.daftar_hari.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {lessonSlots.length > 0 ? (
            <div>
              <label htmlFor="jd-slot" className="block text-sm font-medium text-slate-800">
                Isi cepat dari slot jam (opsional)
              </label>
              <select
                id="jd-slot"
                value={selectedSlotId}
                onChange={(e) => handleSlotSelect(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              >
                <option value="">Isi jam secara manual</option>
                {lessonSlots.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    {slot.label} ({slot.jam_mulai}–{slot.jam_selesai})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="jd-mulai" className="block text-sm font-medium text-slate-800">
                Jam Mulai
              </label>
              <input
                id="jd-mulai"
                type="time"
                required
                value={jamMulai}
                onChange={(e) => {
                  setSelectedSlotId('');
                  setJamMulai(e.target.value);
                }}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div>
              <label htmlFor="jd-selesai" className="block text-sm font-medium text-slate-800">
                Jam Selesai
              </label>
              <input
                id="jd-selesai"
                type="time"
                required
                value={jamSelesai}
                onChange={(e) => {
                  setSelectedSlotId('');
                  setJamSelesai(e.target.value);
                }}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          </div>

          <div>
            <label htmlFor="jd-mapel" className="block text-sm font-medium text-slate-800">
              Mata Pelajaran
            </label>
            <select
              id="jd-mapel"
              required
              value={idMapel}
              onChange={(e) => setIdMapel(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            >
              <option value="" disabled>
                Pilih mata pelajaran
              </option>
              {mapel.map((m) => (
                <option key={m.id_mapel} value={String(m.id_mapel)}>
                  {m.nama_mapel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="jd-guru" className="block text-sm font-medium text-slate-800">
              Guru Pengampu
            </label>
            <select
              id="jd-guru"
              required
              value={idGuru}
              onChange={(e) => setIdGuru(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            >
              <option value="" disabled>
                Pilih guru pengampu
              </option>
              {guru.map((g) => (
                <option key={g.id_guru} value={String(g.id_guru)}>
                  {g.nama_guru}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="jd-catatan" className="block text-sm font-medium text-slate-800">
              Catatan (opsional)
            </label>
            <input
              id="jd-catatan"
              type="text"
              maxLength={300}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Contoh: ruang praktik atau perlengkapan khusus"
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className="h-10 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(liveConflict) || invalidTimeOrder}
              className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Jadwal'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Hapus Jadwal"
        message={
          deleting
            ? `Hapus jadwal ${deleting.nama_mapel} pada hari ${deleting.hari} (${deleting.jam_mulai}–${deleting.jam_selesai})?`
            : ''
        }
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
