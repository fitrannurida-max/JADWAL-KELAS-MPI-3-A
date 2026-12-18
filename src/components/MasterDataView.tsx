import { useMemo, useState } from 'react';
import { BookOpen, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import type { Guru, Jadwal, Mapel } from '../types.ts';
import { ApiError, apiRequest } from '../lib/api.ts';
import {
  AlertBanner,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
} from './UiPrimitives.tsx';

interface MasterDataViewProps {
  mode: 'mapel' | 'guru';
  items: Mapel[] | Guru[];
  jadwal: Jadwal[];
  token: string | null;
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
}

interface NormalizedRow {
  id: number;
  name: string;
}

export function MasterDataView({
  mode,
  items,
  jadwal,
  token,
  onRefresh,
  onNotice,
}: MasterDataViewProps) {
  const isMapel = mode === 'mapel';
  const copy = isMapel
    ? {
        title: 'Data Mata Pelajaran',
        description: 'Kelola daftar mata pelajaran yang diajarkan di kelas ini.',
        column: 'Nama Mata Pelajaran',
        addLabel: 'Tambah Mata Pelajaran',
        editTitle: 'Ubah Mata Pelajaran',
        createTitle: 'Tambah Mata Pelajaran',
        fieldLabel: 'Nama Mata Pelajaran',
        searchPlaceholder: 'Cari mata pelajaran...',
        emptyTitle: 'Belum ada mata pelajaran',
        emptyDescription: 'Tambahkan mata pelajaran agar dapat dipilih saat menyusun jadwal kelas.',
        endpoint: '/api/mapel',
        bodyKey: 'nama_mapel',
        deleteTitle: 'Hapus Mata Pelajaran',
        savedMsg: 'Mata pelajaran berhasil ditambahkan.',
        updatedMsg: 'Mata pelajaran berhasil diperbarui.',
        deletedMsg: 'Mata pelajaran berhasil dihapus.',
      }
    : {
        title: 'Data Guru',
        description: 'Kelola daftar guru pengampu yang mengajar di kelas ini.',
        column: 'Nama Guru',
        addLabel: 'Tambah Guru',
        editTitle: 'Ubah Data Guru',
        createTitle: 'Tambah Data Guru',
        fieldLabel: 'Nama Guru',
        searchPlaceholder: 'Cari nama guru...',
        emptyTitle: 'Belum ada data guru',
        emptyDescription: 'Tambahkan nama guru pengampu agar dapat dipilih saat menyusun jadwal kelas.',
        endpoint: '/api/guru',
        bodyKey: 'nama_guru',
        deleteTitle: 'Hapus Data Guru',
        savedMsg: 'Data guru berhasil ditambahkan.',
        updatedMsg: 'Data guru berhasil diperbarui.',
        deletedMsg: 'Data guru berhasil dihapus.',
      };

  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<NormalizedRow | null>(null);
  const [name, setName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<NormalizedRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const normalized = useMemo<NormalizedRow[]>(() => {
    if (isMapel) {
      return (items as Mapel[]).map((m) => ({ id: m.id_mapel, name: m.nama_mapel }));
    }
    return (items as Guru[]).map((g) => ({ id: g.id_guru, name: g.nama_guru }));
  }, [isMapel, items]);

  const usageMap = useMemo(() => {
    const counts = new Map<number, number>();
    for (const row of jadwal) {
      const key = isMapel ? row.id_mapel : row.id_guru;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [jadwal, isMapel]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalized;
    return normalized.filter((item) => item.name.toLowerCase().includes(q));
  }, [normalized, query]);

  function openCreate() {
    setEditing(null);
    setName('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(row: NormalizedRow) {
    setEditing(row);
    setName(row.name);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError(`${copy.fieldLabel} wajib diisi.`);
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`${copy.endpoint}/${editing.id}`, {
          method: 'PUT',
          token,
          body: { [copy.bodyKey]: trimmed },
        });
        onNotice(copy.updatedMsg);
      } else {
        await apiRequest(copy.endpoint, {
          method: 'POST',
          token,
          body: { [copy.bodyKey]: trimmed },
        });
        onNotice(copy.savedMsg);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan data.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiRequest(`${copy.endpoint}/${deleting.id}`, {
        method: 'DELETE',
        token,
      });
      setDeleting(null);
      onNotice(copy.deletedMsg);
      await onRefresh();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Gagal menghapus data.');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.title}
        description={copy.description}
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Plus className="h-4 w-4" />
            {copy.addLabel}
          </button>
        }
      />

      {normalized.length > 0 ? (
        <div className="flex items-center justify-between gap-4">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              aria-label={copy.searchPlaceholder}
              className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>
          <span className="text-xs text-slate-500 tabular-nums shrink-0">
            {filtered.length} data
          </span>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          icon={isMapel ? <BookOpen className="h-5 w-5" /> : <Users className="h-5 w-5" />}
          title={normalized.length > 0 ? 'Data tidak ditemukan' : copy.emptyTitle}
          description={
            normalized.length > 0 ? 'Coba kata kunci pencarian lain.' : copy.emptyDescription
          }
          action={
            normalized.length === 0 ? (
              <button
                type="button"
                onClick={openCreate}
                className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                {copy.addLabel}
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
                  <th className="py-3 pl-4 pr-3 w-14 tabular-nums">No</th>
                  <th className="py-3 px-3">{copy.column}</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Jumlah Jadwal</th>
                  <th className="py-3 pl-3 pr-4 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-4 pr-3 text-xs font-mono tabular-nums text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900">{row.name}</td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {usageMap.get(row.id) ?? 0}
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
        title={editing ? copy.editTitle : copy.createTitle}
        onClose={() => (saving ? undefined : setModalOpen(false))}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? <AlertBanner tone="error" message={formError} /> : null}
          <div>
            <label htmlFor="master-name" className="block text-sm font-medium text-slate-800">
              {copy.fieldLabel}
            </label>
            <input
              id="master-name"
              type="text"
              required
              autoFocus
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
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
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title={copy.deleteTitle}
        message={`Hapus "${deleting?.name ?? ''}" dari daftar? Data yang masih digunakan pada jadwal pelajaran tidak dapat dihapus.`}
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
