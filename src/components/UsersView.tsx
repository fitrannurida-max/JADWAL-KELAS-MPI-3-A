import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, UserCog } from 'lucide-react';
import type { AuthUser, Pengguna, PeranPengguna } from '../types.ts';
import { ApiError, apiRequest, getRoleLabel } from '../lib/api.ts';
import {
  AlertBanner,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
} from './UiPrimitives.tsx';

interface UsersViewProps {
  currentUser: AuthUser;
  envAdminEnabled: boolean;
  token: string | null;
  onNotice: (message: string) => void;
}

export function UsersView({
  currentUser,
  envAdminEnabled,
  token,
  onNotice,
}: UsersViewProps) {
  const [users, setUsers] = useState<Pengguna[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Pengguna | null>(null);
  const [nama, setNama] = useState('');
  const [username, setUsername] = useState('');
  const [peran, setPeran] = useState<PeranPengguna>('siswa');
  const [kataSandi, setKataSandi] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<Pengguna | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiRequest<{ pengguna: Pengguna[] }>('/api/pengguna', { token });
      setUsers(res.pengguna);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Gagal memuat daftar pengguna.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  function openCreate() {
    setEditing(null);
    setNama('');
    setUsername('');
    setPeran('siswa');
    setKataSandi('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(u: Pengguna) {
    setEditing(u);
    setNama(u.nama);
    setUsername(u.username);
    setPeran(u.peran);
    setKataSandi('');
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!nama.trim() || !username.trim()) {
      setFormError('Nama lengkap dan username wajib diisi.');
      return;
    }
    if (!editing && kataSandi.length < 8) {
      setFormError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (editing && kataSandi.length > 0 && kataSandi.length < 8) {
      setFormError('Kata sandi baru minimal 8 karakter.');
      return;
    }

    setSaving(true);
    try {
      const body = {
        nama: nama.trim(),
        username: username.trim().toLowerCase(),
        peran,
        ...(kataSandi.length > 0 ? { kata_sandi: kataSandi } : {}),
      };
      if (editing) {
        await apiRequest(`/api/pengguna/${editing.id_user}`, {
          method: 'PUT',
          token,
          body,
        });
        onNotice('Akun pengguna berhasil diperbarui.');
      } else {
        await apiRequest('/api/pengguna', {
          method: 'POST',
          token,
          body: { ...body, kata_sandi: kataSandi },
        });
        onNotice('Akun pengguna berhasil ditambahkan.');
      }
      setModalOpen(false);
      await loadUsers();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan akun pengguna.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiRequest(`/api/pengguna/${deleting.id_user}`, {
        method: 'DELETE',
        token,
      });
      setDeleting(null);
      onNotice('Akun pengguna berhasil dihapus.');
      await loadUsers();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Gagal menghapus akun pengguna.');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Akun Pengguna"
        description="Tetapkan akun Admin Kelas / Wali Kelas yang dapat mengelola jadwal, serta akun Guru dan Siswa dengan akses lihat saja."
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Plus className="h-4 w-4" />
            Tambah Pengguna
          </button>
        }
      />

      {envAdminEnabled ? (
        <AlertBanner
          tone="info"
          message="Akun admin bawaan melalui variabel lingkungan server sedang aktif dan tetap dapat digunakan selain daftar akun di bawah ini."
        />
      ) : null}

      {loadError ? <AlertBanner tone="error" message={loadError} /> : null}

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200">
          {[1, 2, 3].map((row) => (
            <div key={row} className="flex items-center justify-between px-4 py-4 animate-pulse">
              <div className="h-4 w-48 rounded bg-slate-200" />
              <div className="h-4 w-24 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : users.length === 0 ? (
        <EmptyState
          icon={<UserCog className="h-5 w-5" />}
          title="Belum ada akun tersimpan"
          description="Tambahkan akun untuk Admin Kelas / Wali Kelas, Guru, atau Siswa."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
            >
              Tambah Pengguna
            </button>
          }
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 pl-4 pr-3">Nama</th>
                  <th className="py-3 px-3">Username</th>
                  <th className="py-3 px-3">Peran</th>
                  <th className="py-3 px-3">Hak Akses</th>
                  <th className="py-3 pl-3 pr-4 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {users.map((u) => {
                  const isSelf = currentUser.id_user === u.id_user;
                  return (
                    <tr key={u.id_user} className="hover:bg-slate-50/70">
                      <td className="py-3 pl-4 pr-3 font-medium text-slate-900">
                        {u.nama}
                        {isSelf ? (
                          <span className="ml-2 text-xs font-normal text-slate-500">· Anda</span>
                        ) : null}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700">{u.username}</td>
                      <td className="py-3 px-3 text-slate-800">{getRoleLabel(u.peran)}</td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        {u.peran === 'admin' ? 'Kelola penuh' : 'Lihat saja'}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(u)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => {
                              setDeleteError(null);
                              setDeleting(u);
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 hover:border-red-200 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Ubah Akun Pengguna' : 'Tambah Akun Pengguna'}
        description="Kata sandi disimpan dalam bentuk terenkripsi (hash) di server."
        onClose={() => (saving ? undefined : setModalOpen(false))}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? <AlertBanner tone="error" message={formError} /> : null}
          <div>
            <label htmlFor="usr-name" className="block text-sm font-medium text-slate-800">
              Nama Lengkap
            </label>
            <input
              id="usr-name"
              type="text"
              required
              maxLength={80}
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>
          <div>
            <label htmlFor="usr-username" className="block text-sm font-medium text-slate-800">
              Username
            </label>
            <input
              id="usr-username"
              type="text"
              required
              maxLength={40}
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
            <p className="mt-1 text-xs text-slate-500">
              3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).
            </p>
          </div>
          <div>
            <label htmlFor="usr-role" className="block text-sm font-medium text-slate-800">
              Peran
            </label>
            <select
              id="usr-role"
              value={peran}
              onChange={(e) => setPeran(e.target.value as PeranPengguna)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            >
              <option value="admin">Admin Kelas / Wali Kelas</option>
              <option value="guru">Guru (lihat saja)</option>
              <option value="siswa">Siswa (lihat saja)</option>
            </select>
          </div>
          <div>
            <label htmlFor="usr-pass" className="block text-sm font-medium text-slate-800">
              {editing ? 'Kata Sandi Baru (kosongkan jika tidak diubah)' : 'Kata Sandi'}
            </label>
            <input
              id="usr-pass"
              type="password"
              required={!editing}
              minLength={editing ? undefined : 8}
              maxLength={128}
              autoComplete="new-password"
              value={kataSandi}
              onChange={(e) => setKataSandi(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
            <p className="mt-1 text-xs text-slate-500">Minimal 8 karakter.</p>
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
        title="Hapus Akun Pengguna"
        message={`Hapus akun "${deleting?.nama ?? ''}" (${deleting?.username ?? ''})?`}
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
