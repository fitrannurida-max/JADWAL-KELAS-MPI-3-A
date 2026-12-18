import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import {
  BookOpen,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  LayoutDashboard,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  RefreshCw,
  Settings,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser, BootstrapData, PageKey } from './types.ts';
import { ApiError, apiRequest, getRoleLabel } from './lib/api.ts';
import { AlertBanner } from './components/UiPrimitives.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { DailyScheduleView } from './components/DailyScheduleView.tsx';
import { WeeklyScheduleView } from './components/WeeklyScheduleView.tsx';
import { AnnouncementsView } from './components/AnnouncementsView.tsx';
import { ManageScheduleView } from './components/ManageScheduleView.tsx';
import { MasterDataView } from './components/MasterDataView.tsx';
import { UsersView } from './components/UsersView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { LoginView } from './components/LoginView.tsx';

interface NavItem {
  key: PageKey;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const PUBLIC_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'harian', label: 'Jadwal Harian', icon: CalendarDays },
  { key: 'mingguan', label: 'Jadwal Mingguan', icon: CalendarRange },
  { key: 'pengumuman', label: 'Pengumuman', icon: Megaphone },
];

const ADMIN_NAV: NavItem[] = [
  { key: 'kelola-jadwal', label: 'Kelola Jadwal', icon: CalendarPlus },
  { key: 'mapel', label: 'Mata Pelajaran', icon: BookOpen },
  { key: 'guru', label: 'Data Guru', icon: Users },
  { key: 'pengguna', label: 'Akun Pengguna', icon: UserCog },
  { key: 'pengaturan', label: 'Pengaturan Kelas', icon: Settings },
];

const ADMIN_ONLY_KEYS = new Set<PageKey>([
  'kelola-jadwal',
  'mapel',
  'guru',
  'pengguna',
  'pengaturan',
]);

const PAGE_TITLES: Record<PageKey, string> = {
  dashboard: 'Dashboard',
  harian: 'Jadwal Harian',
  mingguan: 'Jadwal Mingguan',
  pengumuman: 'Pengumuman Perubahan',
  'kelola-jadwal': 'Kelola Jadwal',
  mapel: 'Data Mata Pelajaran',
  guru: 'Data Guru',
  pengguna: 'Akun Pengguna',
  pengaturan: 'Pengaturan Kelas',
  masuk: 'Masuk',
};

function BrandMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-blue-700"
    >
      <rect x="2" y="3" width="16" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
      <line x1="2" y1="7.5" x2="18" y2="7.5" stroke="currentColor" strokeWidth="1.5" />
      <line x1="7.5" y1="7.5" x2="7.5" y2="17" stroke="currentColor" strokeWidth="1.4" />
      <line x1="12.5" y1="7.5" x2="12.5" y2="17" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export default function App() {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Auth bearer token is kept strictly in React memory (never localStorage or sessionStorage).
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [page, setPage] = useState<PageKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const fetchBootstrap = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    setLoadError(null);

    const maxAttempts = isInitial ? 3 : 1;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const payload = await apiRequest<BootstrapData>('/api/bootstrap');
        if (!payload || typeof payload !== 'object' || !payload.kelas) {
          throw new ApiError(
            'Format data jadwal tidak sesuai. Silakan muat ulang halaman.',
            502,
          );
        }
        setData(payload);
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        const retryable =
          err instanceof ApiError &&
          (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504);
        if (attempt < maxAttempts && retryable) {
          await new Promise((resolve) => window.setTimeout(resolve, attempt * 1000));
          continue;
        }
        break;
      }
    }

    if (lastError) {
      setLoadError(
        lastError instanceof ApiError
          ? lastError.message
          : 'Gagal memuat data jadwal dari server.',
      );
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void fetchBootstrap(true);
  }, [fetchBootstrap]);

  const navigate = useCallback(
    (target: PageKey) => {
      setMobileMenuOpen(false);
      if (ADMIN_ONLY_KEYS.has(target) && user?.peran !== 'admin') {
        if (!user) {
          setPage('masuk');
        } else {
          setPage('dashboard');
          showNotice('Halaman tersebut hanya dapat diakses oleh Admin Kelas / Wali Kelas.');
        }
        return;
      }
      setPage(target);
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [user, showNotice],
  );

  async function handleAuthenticated(newToken: string, newUser: AuthUser) {
    setToken(newToken);
    setUser(newUser);
    await fetchBootstrap(false);
    setPage('dashboard');
    showNotice(`Berhasil masuk sebagai ${newUser.nama} (${getRoleLabel(newUser.peran)}).`);
  }

  async function handleLogout() {
    const activeToken = token;
    setToken(null);
    setUser(null);
    setMobileMenuOpen(false);
    if (ADMIN_ONLY_KEYS.has(page)) {
      setPage('dashboard');
    }
    if (activeToken) {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST', token: activeToken });
      } catch {
        // Ignore network errors while clearing local session state.
      }
    }
    showNotice('Anda telah keluar dari akun.');
  }

  const isAdmin = user?.peran === 'admin';
  const className = data?.kelas.nama_kelas.trim() ?? '';

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const active = page === item.key;
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => navigate(item.key)}
        aria-current={active ? 'page' : undefined}
        className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
          active
            ? 'bg-blue-50 text-blue-800'
            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-500'}`} />
        <span className="truncate">{item.label}</span>
      </button>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5 shrink-0">
        <button
          type="button"
          onClick={() => navigate('dashboard')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          <BrandMark />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Jadwal Kelas
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Tutup menu navigasi"
          className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {className ? (
        <div className="border-b border-slate-200 px-5 py-3 shrink-0">
          <p className="text-xs text-slate-500">Kelas</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate" title={className}>
            {className}
          </p>
        </div>
      ) : null}

      <nav aria-label="Navigasi utama" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          <p className="px-3 pb-1 text-xs font-medium text-slate-500">Jadwal</p>
          {PUBLIC_NAV.map(renderNavButton)}
        </div>

        {isAdmin ? (
          <div className="space-y-1 border-t border-slate-200 pt-4">
            <p className="px-3 pb-1 text-xs font-medium text-slate-500">Pengelolaan</p>
            {ADMIN_NAV.map(renderNavButton)}
          </div>
        ) : null}
      </nav>

      <div className="border-t border-slate-200 p-4 shrink-0">
        {user ? (
          <div className="space-y-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">{user.nama}</p>
              <p className="text-xs text-slate-500 truncate">
                {getRoleLabel(user.peran)} · {user.username}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              Keluar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => navigate('masuk')}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" />
            {data?.auth_status.needs_admin_setup ? 'Buat Akun Admin' : 'Masuk'}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 lg:block print-hidden">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-40 flex lg:hidden print-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] border-r border-slate-200 bg-white">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main workspace column */}
      <div className="lg:pl-64 print-main flex min-h-screen flex-col">
        {/* Top bar (56px height, strict 15% mobile sticky compliance) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 print-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 lg:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="hidden sm:inline text-slate-500 whitespace-nowrap shrink-0">
                Jadwal Kelas
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 truncate">{PAGE_TITLES[page]}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchBootstrap(false)}
              disabled={refreshing}
              aria-label="Muat ulang data jadwal"
              title="Muat ulang data"
              className="inline-flex h-9 w-9 sm:w-auto sm:px-3 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Muat ulang</span>
            </button>
            {!user && page !== 'masuk' ? (
              <button
                type="button"
                onClick={() => navigate('masuk')}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Masuk
              </button>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 print-main">
          {notice ? (
            <div className="mb-5 print-hidden">
              <AlertBanner
                tone="success"
                message={notice}
                onDismiss={() => setNotice(null)}
              />
            </div>
          ) : null}

          {loading ? (
            <div className="space-y-6 animate-pulse" aria-label="Memuat data">
              <div className="space-y-2">
                <div className="h-7 w-48 rounded bg-slate-200" />
                <div className="h-4 w-80 max-w-full rounded bg-slate-200/80" />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 rounded-lg border border-slate-200 overflow-hidden">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="bg-white p-5 space-y-3">
                    <div className="h-3 w-20 rounded bg-slate-200" />
                    <div className="h-7 w-12 rounded bg-slate-200" />
                  </div>
                ))}
              </div>
              <div className="h-64 rounded-lg border border-slate-200 bg-white" />
            </div>
          ) : loadError || !data ? (
            <div className="mx-auto max-w-lg py-12 space-y-4">
              <AlertBanner
                tone="error"
                title="Gagal memuat data"
                message={loadError ?? 'Data jadwal tidak tersedia saat ini.'}
              />
              <button
                type="button"
                onClick={() => void fetchBootstrap(true)}
                className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                Coba Lagi
              </button>
            </div>
          ) : page === 'masuk' ? (
            <LoginView
              needsAdminSetup={data.auth_status.needs_admin_setup}
              onAuthenticated={handleAuthenticated}
              onNavigate={navigate}
            />
          ) : page === 'dashboard' ? (
            <DashboardView data={data} user={user} onNavigate={navigate} />
          ) : page === 'harian' ? (
            <DailyScheduleView data={data} user={user} onNavigate={navigate} />
          ) : page === 'mingguan' ? (
            <WeeklyScheduleView data={data} user={user} onNavigate={navigate} />
          ) : page === 'pengumuman' ? (
            <AnnouncementsView
              pengumuman={data.pengumuman}
              user={user}
              token={token}
              onRefresh={() => fetchBootstrap(false)}
              onNotice={showNotice}
            />
          ) : page === 'kelola-jadwal' && isAdmin ? (
            <ManageScheduleView
              data={data}
              token={token}
              onRefresh={() => fetchBootstrap(false)}
              onNavigate={navigate}
              onNotice={showNotice}
            />
          ) : page === 'mapel' && isAdmin ? (
            <MasterDataView
              mode="mapel"
              items={data.mapel}
              jadwal={data.jadwal}
              token={token}
              onRefresh={() => fetchBootstrap(false)}
              onNotice={showNotice}
            />
          ) : page === 'guru' && isAdmin ? (
            <MasterDataView
              mode="guru"
              items={data.guru}
              jadwal={data.jadwal}
              token={token}
              onRefresh={() => fetchBootstrap(false)}
              onNotice={showNotice}
            />
          ) : page === 'pengguna' && isAdmin && user ? (
            <UsersView
              currentUser={user}
              envAdminEnabled={data.auth_status.env_admin_enabled}
              token={token}
              onNotice={showNotice}
            />
          ) : page === 'pengaturan' && isAdmin ? (
            <SettingsView
              data={data}
              token={token}
              onRefresh={() => fetchBootstrap(false)}
              onNavigate={navigate}
              onNotice={showNotice}
            />
          ) : (
            <DashboardView data={data} user={user} onNavigate={navigate} />
          )}
        </main>
      </div>
    </div>
  );
}
