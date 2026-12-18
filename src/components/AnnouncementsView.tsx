import { useMemo, useState } from 'react';
import { Megaphone, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { AuthUser, Pengumuman } from '../types.ts';
import { ApiError, apiRequest, formatTanggal, getTodayIso } from '../lib/api.ts';
import {
  AlertBanner,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
} from './UiPrimitives.tsx';

interface AnnouncementsViewProps {
  pengumuman: Pengumuman[];
  user: AuthUser | null;
  token: string | null;
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
}

export function AnnouncementsView({
  pengumuman,
  user,
  token,
  onRefresh,
  onNotice,
}: AnnouncementsViewProps) {
  const isAdmin = user?.peran === 'admin';
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Pengumuman | null>(null);
  const [judul, setJudul] = useState('');
  const [tanggal, setTanggal] = useState(getTodayIso());
  const [isi, setIsi] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<Pengumuman | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pengumuman;
    return pengumuman.filter(
      (item) =>
        item.judul.toLowerCase().includes(q) ||
        item.isi.toLowerCase().includes(q) ||
        item.penulis.toLowerCase().includes(q),
    );
  }, [pengumuman, query]);

  function openCreate() {
    setEditing(null);
    setJudul('');
    setTanggal(getTodayIso());
    setIsi('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(item: Pengumuman) {
    setEditing(item);
    setJudul(item.judul);
    setTanggal(item.tanggal);
    setIsi(item.isi);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!judul.trim() || !isi.trim() || !tanggal) {
      setFormError('Judul, tanggal, dan isi pengumuman wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/pengumuman/${editing.id_pengumuman}`, {
          method: 'PUT',
          token,
          body: { judul: judul.trim(), tanggal, isi: isi.trim() },
        });
        onNotice('Pengumuman berhasil diperbarui.');
      } else {
        await apiRequest('/api/pengumuman', {
          method: 'POST',
          token,
          body: { judul: judul.trim(), tanggal, isi: isi.trim() },
        });
        onNotice('Pengumuman berhasil diterbitkan.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan pengumuman.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiRequest(`/api/pengumuman/${deleting.id_pengumuman}`, {
        method: 'DELETE',
        token,
      });
      setDeleting(null);
      onNotice('Pengumuman berhasil dihapus.');
      await onRefresh();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Gagal menghapus pengumuman.');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengumuman Perubahan"
        description="Informasi resmi mengenai perubahan jadwal pelajaran yang diterbitkan untuk guru dan siswa."
        actions={
          isAdmin ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <Plus className="h-4 w-4" />
              Buat Pengumuman
            </button>
          ) : undefined
        }
      />

      {pengumuman.length > 0 ? (
        <div className="flex items-center justify-between gap-4">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul atau isi pengumuman..."
              aria-label="Cari pengumuman"
              className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>
          <span className="hidden sm:inline text-xs text-slate-500 tabular-nums shrink-0">
            {filtered.length} pengumuman
          </span>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-5 w-5" />}
          title={query.trim() ? 'Pengumuman tidak ditemukan' : 'Belum ada pengumuman'}
          description={
            query.trim()
              ? 'Coba kata kunci pencarian lain.'
              : isAdmin
                ? 'Buat pengumuman baru agar guru dan siswa mengetahui setiap perubahan jadwal.'
                : 'Belum ada informasi perubahan jadwal yang diterbitkan.'
          }
          action={
            !query.trim() && isAdmin ? (
              <button
                type="button"
                onClick={openCreate}
                className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                Buat Pengumuman
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {filtered.map((item) => (
            <article key={item.id_pengumuman} className="p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900">{item.judul}</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    <span className="tabular-nums">{formatTanggal(item.tanggal)}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Diterbitkan oleh {item.penulis}</span>
                  </p>
                </div>
                {isAdmin ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleting(item);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-50 hover:border-red-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus
                    </button>
                  </div>
                ) : null}
              </div>
              <p className="mt-3 text-sm text-slate-700 whitespace-pre-line leading-relaxed max-w-3xl">
                {item.isi}
              </p>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Ubah Pengumuman' : 'Buat Pengumuman Baru'}
        description="Pengumuman yang disimpan akan langsung tampil pada halaman guru dan siswa."
        onClose={() => (saving ? undefined : setModalOpen(false))}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? <AlertBanner tone="error" message={formError} /> : null}
          <div>
            <label htmlFor="ann-title" className="block text-sm font-medium text-slate-800">
              Judul Pengumuman
            </label>
            <input
              id="ann-title"
              type="text"
              required
              maxLength={140}
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>
          <div>
            <label htmlFor="ann-date" className="block text-sm font-medium text-slate-800">
              Tanggal
            </label>
            <input
              id="ann-date"
              type="date"
              required
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>
          <div>
            <label htmlFor="ann-body" className="block text-sm font-medium text-slate-800">
              Isi Pengumuman
            </label>
            <textarea
              id="ann-body"
              required
              rows={5}
              maxLength={3000}
              value={isi}
              onChange={(e) => setIsi(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 leading-relaxed focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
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
              disabled={saving}
              className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Terbitkan'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Hapus Pengumuman"
        message={`Pengumuman "${deleting?.judul ?? ''}" akan dihapus secara permanen.`}
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
