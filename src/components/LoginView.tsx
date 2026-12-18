import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import type { AuthUser, PageKey } from '../types.ts';
import { ApiError, apiRequest } from '../lib/api.ts';
import { AlertBanner } from './UiPrimitives.tsx';

interface LoginViewProps {
  needsAdminSetup: boolean;
  onAuthenticated: (token: string, user: AuthUser) => Promise<void>;
  onNavigate: (page: PageKey) => void;
}

export function LoginView({
  needsAdminSetup,
  onAuthenticated,
  onNavigate,
}: LoginViewProps) {
  const [nama, setNama] = useState('');
  const [namaKelas, setNamaKelas] = useState('');
  const [username, setUsername] = useState('');
  const [kataSandi, setKataSandi] = useState('');
  const [konfirmasi, setKonfirmasi] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSetupAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (kataSandi.length < 8) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (kataSandi !== konfirmasi) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/setup-admin', {
        method: 'POST',
        body: {
          nama: nama.trim(),
          username: username.trim().toLowerCase(),
          kata_sandi: kataSandi,
          nama_kelas: namaKelas.trim(),
        },
      });
      await onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat akun admin.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !kataSandi) {
      setError('Username dan kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: {
          username: username.trim().toLowerCase(),
          kata_sandi: kataSandi,
        },
      });
      await onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-6 sm:py-10">
      <button
        type="button"
        onClick={() => onNavigate('dashboard')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5"
      >
        <ArrowLeft className="h-4 w-4" />
        Kembali ke dashboard
      </button>

      <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-7">
        {needsAdminSetup ? (
          <>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Buat Akun Admin Pertama
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Belum ada akun Admin Kelas / Wali Kelas yang terdaftar. Formulir ini hanya muncul
              sekali untuk penyiapan awal.
            </p>

            <form onSubmit={handleSetupAdmin} className="mt-6 space-y-4">
              {error ? <AlertBanner tone="error" message={error} /> : null}
              <div>
                <label htmlFor="setup-nama" className="block text-sm font-medium text-slate-800">
                  Nama Lengkap
                </label>
                <input
                  id="setup-nama"
                  type="text"
                  required
                  autoFocus
                  maxLength={80}
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div>
                <label htmlFor="setup-kelas" className="block text-sm font-medium text-slate-800">
                  Nama Kelas (opsional)
                </label>
                <input
                  id="setup-kelas"
                  type="text"
                  maxLength={80}
                  value={namaKelas}
                  onChange={(e) => setNamaKelas(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div>
                <label htmlFor="setup-user" className="block text-sm font-medium text-slate-800">
                  Username
                </label>
                <input
                  id="setup-user"
                  type="text"
                  required
                  maxLength={40}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
                <p className="mt-1 text-xs text-slate-500">
                  3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).
                </p>
              </div>
              <div>
                <label htmlFor="setup-pass" className="block text-sm font-medium text-slate-800">
                  Kata Sandi
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="setup-pass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={kataSandi}
                    onChange={(e) => setKataSandi(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-300 bg-white pl-3 pr-10 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded text-slate-500 hover:text-slate-800"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-500">Minimal 8 karakter.</p>
              </div>
              <div>
                <label htmlFor="setup-confirm" className="block text-sm font-medium text-slate-800">
                  Konfirmasi Kata Sandi
                </label>
                <input
                  id="setup-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={konfirmasi}
                  onChange={(e) => setKonfirmasi(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 w-full rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                {submitting ? 'Membuat akun...' : 'Buat Akun Admin & Masuk'}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Masuk</h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Masuk menggunakan akun Admin Kelas / Wali Kelas untuk mengelola jadwal, atau akun Guru
              dan Siswa yang telah dibuat admin.
            </p>

            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              {error ? <AlertBanner tone="error" message={error} /> : null}
              <div>
                <label htmlFor="login-user" className="block text-sm font-medium text-slate-800">
                  Username
                </label>
                <input
                  id="login-user"
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div>
                <label htmlFor="login-pass" className="block text-sm font-medium text-slate-800">
                  Kata Sandi
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-pass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={kataSandi}
                    onChange={(e) => setKataSandi(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-300 bg-white pl-3 pr-10 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded text-slate-500 hover:text-slate-800"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 w-full rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                {submitting ? 'Memverifikasi...' : 'Masuk'}
              </button>
            </form>

            <p className="mt-5 border-t border-slate-200 pt-4 text-xs text-slate-500 leading-relaxed">
              Guru dan siswa juga dapat langsung melihat jadwal harian, jadwal mingguan, dan
              pengumuman yang telah diterbitkan tanpa masuk.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
