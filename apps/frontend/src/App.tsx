import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Database,
  HardDrive,
  Lock,
  LogOut,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Shield,
  Sun,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { APP_METADATA } from '@modern-store/shared-config';
import type { SystemHealthResponse } from '@modern-store/shared-types';
import { EmptyState } from '@/components/shared/states';
import { ToastContainer } from '@/components/shared/toast-container';
import { useToastStore } from '@/stores/toast.store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getVisibleNavigationSections } from '@/config/navigation';
import { AssemblyOrdersScreen, BomTemplatesScreen } from '@/features/assembly/assembly-screens';
import { ChangePinScreen } from '@/features/auth/change-pin-screen';
import { PinLoginScreen } from '@/features/auth/pin-login-screen';
import { CategoriesScreen } from '@/features/catalog/categories-screen';
import { ProductFormScreen } from '@/features/catalog/product-form-screen';
import { ProductsScreen } from '@/features/catalog/products-screen';
import { PowerBiDashboard } from '@/features/dashboard/power-bi-dashboard';
import { DesignSystemShowcase } from '@/features/design-system/design-system-showcase';
import { EmployeesScreen } from '@/features/employees/employees-screen';
import {
  InventoryBalancesScreen,
  InventoryMovementsScreen,
  PurchasesHistoryScreen,
  PurchasesScreen,
  SuppliersScreen,
} from '@/features/inventory/inventory-screens';
import {
  MaintenanceIntakeScreen,
  MaintenanceQueueScreen,
} from '@/features/maintenance/maintenance-screens';
import { ReportsScreen, StocktakingScreen } from '@/features/reports/reports-screens';
import { ReturnsScreen } from '@/features/returns/returns-screen';
import { SettingsScreen } from '@/features/settings/settings-screen';
import {
  CreditInvoicesScreen,
  CustomersScreen,
  DailySalesScreen,
  PosScreen,
  SalesInvoicesScreen,
} from '@/features/sales/sales-screens';
import { ExpensesScreen, TreasuryScreen } from '@/features/treasury/treasury-screens';
import { useAuthStore } from '@/stores/auth.store';
import { useUiShellStore } from '@/stores/ui-shell.store';

async function fetchLocalSystemHealth(): Promise<SystemHealthResponse> {
  if (window.modernStoreDesktop) {
    return window.modernStoreDesktop.checkBackendHealth();
  }
  const apiUrl =
    import.meta.env.VITE_LOCAL_API_URL ||
    `http://${APP_METADATA.defaultApiHost}:${APP_METADATA.defaultApiPort}${APP_METADATA.apiBasePath}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${apiUrl}/health`, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP_${response.status}`);
    }
    return (await response.json()) as SystemHealthResponse;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function App(): React.JSX.Element {
  const {
    activeSection,
    activeTab,
    previewRole,
    sidebarCompact,
    theme,
    setActiveSection,
    setPreviewRole,
    toggleSidebarCompact,
    toggleTheme,
  } = useUiShellStore();
  const {
    token,
    user,
    isLockScreenOpen,
    setSession,
    updateUser,
    openLockScreen,
    closeLockScreen,
    clearSession,
  } = useAuthStore();
  const pushToast = useToastStore((state) => state.pushToast);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [expandedSections, setExpandedSections] = React.useState<Record<string, boolean>>(() => ({
    [activeSection]: true,
  }));

  React.useEffect(() => {
    setExpandedSections((prev) =>
      prev[activeSection] ? prev : { ...prev, [activeSection]: true },
    );
  }, [activeSection]);

  React.useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [activeSection, activeTab]);

  // #19 & L6: Auto-lock screen after 15 minutes of inactivity with a 30-second warning
  React.useEffect(() => {
    if (!token || isLockScreenOpen || typeof window === 'undefined') return;
    const IDLE_LIMIT_MS = 15 * 60 * 1000;
    const WARN_BEFORE_MS = 30 * 1000;
    let warnTimer = window.setTimeout(() => {
      pushToast({
        title: 'سيتم قفل الشاشة خلال 30 ثانية',
        description: 'حرّك الماوس أو اضغط أي زر لاستمرار العمل — السلة والبيانات محفوظة.',
        variant: 'warning',
      });
    }, IDLE_LIMIT_MS - WARN_BEFORE_MS);
    let timer = window.setTimeout(() => openLockScreen(), IDLE_LIMIT_MS);
    const resetTimer = () => {
      window.clearTimeout(warnTimer);
      window.clearTimeout(timer);
      warnTimer = window.setTimeout(() => {
        pushToast({
          title: 'سيتم قفل الشاشة خلال 30 ثانية',
          description: 'حرّك الماوس أو اضغط أي زر لاستمرار العمل — السلة والبيانات محفوظة.',
          variant: 'warning',
        });
      }, IDLE_LIMIT_MS - WARN_BEFORE_MS);
      timer = window.setTimeout(() => openLockScreen(), IDLE_LIMIT_MS);
    };
    const events = ['mousemove', 'keydown', 'click', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(warnTimer);
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [token, isLockScreenOpen, openLockScreen, pushToast]);

  // L6: Keep Tab keyboard focus trapped inside the lock-screen overlay
  const lockOverlayRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (!isLockScreenOpen) return;
    const handleTrap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !lockOverlayRef.current) return;
      const focusables = lockOverlayRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleTrap);
    return () => document.removeEventListener('keydown', handleTrap);
  }, [isLockScreenOpen]);

  const effectiveRole = user ? user.role : previewRole;

  const visibleSections = React.useMemo(
    () => getVisibleNavigationSections(effectiveRole),
    [effectiveRole],
  );

  const activeNav =
    visibleSections.find((item) => item.key === activeSection) ?? visibleSections[0]!;

  const resolvedTabKey = activeNav.tabs.some((tab) => tab.key === activeTab)
    ? activeTab
    : (activeNav.tabs[0]?.key ?? '');

  const healthQuery = useQuery({
    queryKey: ['system-health'],
    queryFn: fetchLocalSystemHealth,
  });

  const dashboardSummaryQuery = useQuery({
    queryKey: ['dashboard-summary', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const apiUrl =
        import.meta.env.VITE_LOCAL_API_URL ||
        `http://${APP_METADATA.defaultApiHost}:${APP_METADATA.defaultApiPort}${APP_METADATA.apiBasePath}`;
      const res = await fetch(`${apiUrl}/settings/dashboard-summary`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP_${res.status}`);
      return (await res.json()) as {
        summary: {
          todayInvoiceCount: number;
          todaySalesTotal: number;
          todayCollectedTotal: number;
          customerReceivablesTotal: number;
          openMaintenanceCount: number;
        };
      };
    },
    refetchInterval: 30_000,
  });

  if (token && user?.mustChangePin) {
    return (
      <ChangePinScreen token={token} user={user} onChanged={(updated) => updateUser(updated)} />
    );
  }

  const handleSelectSection = (key: typeof activeNav.key, defaultTab?: string) => {
    setActiveSection(key, defaultTab);
    setExpandedSections((prev) => ({ ...prev, [key]: true }));
    setMobileMenuOpen(false);
  };

  const handleToggleSection = (item: typeof activeNav) => {
    if (item.tabs.length <= 1) {
      handleSelectSection(item.key, item.tabs[0]?.key);
      return;
    }
    if (sidebarCompact) {
      toggleSidebarCompact();
      setExpandedSections((prev) => ({ ...prev, [item.key]: true }));
      return;
    }
    setExpandedSections((prev) => ({ ...prev, [item.key]: !prev[item.key] }));
  };

  const mobileBottomKeys: Array<typeof activeNav.key> = [
    'dashboard',
    'pos',
    'products',
    'maintenance',
  ];
  const mobileBottomSections = mobileBottomKeys
    .map((k) => visibleSections.find((s) => s.key === k))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return (
    <div
      dir="rtl"
      className="flex min-h-screen w-full overflow-x-hidden bg-background text-foreground"
    >
      {/* Mobile Slide-Over Backdrop */}
      {mobileMenuOpen ? (
        <button
          type="button"
          aria-label="إغلاق القائمة"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] lg:hidden"
        />
      ) : null}

      {/* Responsive Sidebar: Fixed Desktop Sidebar (lg+) / Native Slide-Over Drawer on Mobile */}
      <aside
        aria-label="القائمة الرئيسية"
        className={`fixed inset-y-0 right-0 z-50 flex shrink-0 flex-col border-l border-sidebar-border bg-sidebar text-sidebar-foreground transition-all duration-200 lg:static lg:z-auto lg:translate-x-0 ${
          mobileMenuOpen ? 'w-[82vw] max-w-[300px] translate-x-0 shadow-2xl' : 'translate-x-full'
        } ${sidebarCompact ? 'lg:w-[84px]' : 'lg:w-72'}`}
      >
        {/* Brand Header Area */}
        <div
          className={`flex min-h-[80px] items-center justify-between gap-2 border-b border-sidebar-border px-4 py-3 ${
            sidebarCompact ? 'lg:justify-center' : ''
          }`}
        >
          {sidebarCompact ? (
            <div className="hidden h-12 w-12 items-center justify-center rounded-xl border border-sidebar-border bg-card p-1.5 shadow-sm lg:flex">
              <img
                src={
                  theme === 'dark'
                    ? './branding/modern-store-icon-dark.svg'
                    : './branding/modern-store-icon-light.svg'
                }
                alt="شعار مودرن أستور"
                className="h-full w-full object-contain"
              />
            </div>
          ) : null}
          <div className={`w-full space-y-1.5 ${sidebarCompact ? 'lg:hidden' : ''}`}>
            <div className="rounded-xl border border-sidebar-border bg-background/60 px-3 py-2">
              <img
                src={
                  theme === 'dark'
                    ? './branding/modern-store-horizontal-dark.svg'
                    : './branding/modern-store-horizontal-light.svg'
                }
                alt="شعار مودرن أستور"
                className="mx-auto h-7 w-full object-contain"
              />
            </div>
            <div className="flex items-center justify-between px-1">
              <h1 className="text-sm font-bold text-foreground">{APP_METADATA.brandNameAr}</h1>
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
              <p className="text-[11px] font-medium text-sidebar-muted">معدات خدمة السيارات</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="إغلاق القائمة الجانبية"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sidebar-border bg-muted/60 text-foreground lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
          {!sidebarCompact ? (
            <p className="mb-2 px-2.5 text-[11px] font-bold tracking-wide text-sidebar-muted">
              الأقسام الرئيسية
            </p>
          ) : null}
          {visibleSections.map((item) => {
            const Icon = item.icon;
            const isSelected = item.key === activeNav.key;
            const hasSubItems = item.tabs.length > 1;
            const isExpanded = hasSubItems && Boolean(expandedSections[item.key]);
            return (
              <div key={item.key} className="space-y-1">
                <button
                  type="button"
                  title={item.labelAr}
                  aria-expanded={hasSubItems ? isExpanded : undefined}
                  onClick={() => handleToggleSection(item)}
                  className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    sidebarCompact ? 'lg:justify-center lg:px-2' : 'text-right'
                  } ${
                    isSelected
                      ? 'bg-primary/15 font-bold text-primary shadow-sm ring-1 ring-primary/30'
                      : 'text-sidebar-foreground hover:bg-sidebar-hover'
                  }`}
                >
                  {/* Sleek RTL right-edge red active indicator bar */}
                  {isSelected && !sidebarCompact ? (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-l-full bg-primary"
                    />
                  ) : null}
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-primary text-white shadow-sm'
                        : 'bg-muted/70 text-sidebar-muted group-hover:bg-muted group-hover:text-foreground'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <div className={`min-w-0 flex-1 text-right ${sidebarCompact ? 'lg:hidden' : ''}`}>
                    <span className="block truncate text-[15px] leading-snug">{item.labelAr}</span>
                    {isSelected ? (
                      <span className="block truncate text-[11px] font-normal text-sidebar-muted">
                        {item.subtitleAr}
                      </span>
                    ) : null}
                  </div>
                  {hasSubItems && !sidebarCompact ? (
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-4 w-4 shrink-0 text-sidebar-muted transition-transform duration-150 ${
                        isExpanded ? 'rotate-180 text-primary' : ''
                      }`}
                    />
                  ) : null}
                </button>

                {hasSubItems && isExpanded && !sidebarCompact ? (
                  <div
                    role="group"
                    aria-label={`عناصر ${item.labelAr}`}
                    className="mr-5 space-y-1 border-r-2 border-sidebar-border pr-3 pt-0.5"
                  >
                    {item.tabs.map((tab) => {
                      const isTabActive = isSelected && resolvedTabKey === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          aria-current={isTabActive ? 'page' : undefined}
                          onClick={() => handleSelectSection(item.key, tab.key)}
                          className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            isTabActive
                              ? 'bg-primary text-white font-bold shadow-sm'
                              : 'text-sidebar-foreground/90 hover:bg-sidebar-hover hover:text-foreground'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              isTabActive ? 'bg-white' : 'bg-sidebar-muted'
                            }`}
                          />
                          <span className="truncate">{tab.labelAr}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        {/* Sleek Offline Status Footer */}
        <div className="border-t border-sidebar-border p-3">
          <div
            className={`flex items-center gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 ${
              sidebarCompact ? 'lg:justify-center lg:px-2' : ''
            }`}
          >
            <WifiOff className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className={`min-w-0 ${sidebarCompact ? 'lg:hidden' : ''}`}>
              <p className="truncate text-xs font-bold text-emerald-700 dark:text-emerald-300">
                يعمل بالكامل بدون إنترنت
              </p>
              <p className="text-[11px] text-sidebar-muted">الإصدار 1.0 • محلي وآمن</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Operational Header (Mobile-App Friendly) */}
        <header className="sticky top-0 z-30 flex min-h-[68px] flex-wrap items-center justify-between gap-2.5 border-b border-border bg-card/95 px-3.5 py-2.5 shadow-sm backdrop-blur sm:px-6 lg:min-h-[80px] lg:gap-4 lg:py-3 xl:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            {/* Mobile Drawer Trigger */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة"
              className="h-10 w-10 shrink-0 px-0 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </Button>

            {/* Desktop Collapse Trigger */}
            <Button
              variant="outline"
              size="sm"
              onClick={toggleSidebarCompact}
              aria-label={sidebarCompact ? 'توسيع القائمة الجانبية' : 'تصغير القائمة الجانبية'}
              className="hidden h-10 shrink-0 px-3 lg:inline-flex"
            >
              {sidebarCompact ? (
                <PanelRightOpen className="h-5 w-5" />
              ) : (
                <PanelRightClose className="h-5 w-5" />
              )}
              <span>{sidebarCompact ? 'إظهار' : 'تصغير'}</span>
            </Button>

            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold leading-tight text-foreground sm:text-2xl">
                {activeNav.tabs.length > 1
                  ? (activeNav.tabs.find((tab) => tab.key === resolvedTabKey)?.labelAr ??
                    activeNav.labelAr)
                  : activeNav.labelAr}
              </h2>
              <p className="hidden truncate text-xs text-muted-foreground sm:block sm:text-sm">
                {activeNav.tabs.length > 1
                  ? `${activeNav.labelAr} — ${activeNav.subtitleAr}`
                  : activeNav.subtitleAr}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
            {/* Two-Role Shell Preview Toggle (OD-03: OWNER vs STAFF) */}
            <div
              role="group"
              aria-label="معاينة الصلاحيات"
              className="hidden items-center gap-1 rounded-lg border border-border bg-background p-1 sm:flex"
            >
              <button
                type="button"
                onClick={() => setPreviewRole('OWNER')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors ${
                  previewRole === 'OWNER'
                    ? 'bg-primary text-white'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                <Shield className="h-4 w-4" />
                <span>صاحب المحل</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewRole('STAFF')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors ${
                  previewRole === 'STAFF'
                    ? 'bg-primary text-white'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                <UserCheck className="h-4 w-4" />
                <span>موظف تشغيل</span>
              </button>
            </div>

            {/* Dark / Light Segmented Switcher */}
            <div
              role="group"
              aria-label="المظهر"
              className="flex items-center gap-0.5 rounded-lg border border-border bg-background p-1"
            >
              <button
                type="button"
                onClick={() => {
                  if (theme !== 'dark') toggleTheme();
                }}
                aria-pressed={theme === 'dark'}
                aria-label="الوضع الداكن"
                className={`flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                  theme === 'dark'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                <Moon className="h-4 w-4" />
                <span className="hidden sm:inline">داكن</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (theme !== 'light') toggleTheme();
                }}
                aria-pressed={theme === 'light'}
                aria-label="الوضع الفاتح"
                className={`flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                  theme === 'light'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                <Sun className="h-4 w-4" />
                <span className="hidden sm:inline">فاتح</span>
              </button>
            </div>

            {user ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  clearSession();
                  setPreviewRole('STAFF');
                }}
                className="h-10 px-2.5 sm:px-4"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden md:inline">تسجيل الخروج</span>
              </Button>
            ) : null}

            <Button
              variant="outline"
              size="sm"
              onClick={openLockScreen}
              className="h-10 px-2.5 sm:px-4"
            >
              <Lock className="h-4 w-4" />
              <span className="hidden md:inline">قفل الشاشة (PIN)</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void healthQuery.refetch()}
              disabled={healthQuery.isFetching}
              className="hidden h-10 px-3 md:inline-flex"
            >
              <RefreshCw className={`h-4 w-4 ${healthQuery.isFetching ? 'animate-spin' : ''}`} />
              <span>فحص</span>
            </Button>
          </div>
        </header>

        {/* Main Content Container (extra bottom space on mobile for bottom tab bar) */}
        <main className="flex-1 space-y-5 p-3.5 pb-24 sm:space-y-6 sm:p-6 sm:pb-24 lg:pb-8 xl:p-8">
          {activeNav.key === 'dashboard' && resolvedTabKey === 'design-system' ? (
            <DesignSystemShowcase />
          ) : activeNav.key === 'products' && resolvedTabKey === 'catalog' ? (
            <ProductsScreen
              role={effectiveRole}
              onAddProduct={() => setActiveSection('products', 'add-product')}
            />
          ) : activeNav.key === 'products' && resolvedTabKey === 'add-product' ? (
            <ProductFormScreen onSaved={() => setActiveSection('products', 'catalog')} />
          ) : activeNav.key === 'products' && resolvedTabKey === 'categories' ? (
            <CategoriesScreen />
          ) : activeNav.key === 'pos' && resolvedTabKey === 'pos-new' ? (
            <PosScreen />
          ) : activeNav.key === 'pos' && resolvedTabKey === 'daily-sales' ? (
            <DailySalesScreen />
          ) : activeNav.key === 'pos' && resolvedTabKey === 'credit' ? (
            <CreditInvoicesScreen />
          ) : activeNav.key === 'pos' && resolvedTabKey === 'returns' ? (
            <ReturnsScreen />
          ) : activeNav.key === 'pos' && resolvedTabKey === 'invoices' ? (
            <SalesInvoicesScreen />
          ) : activeNav.key === 'treasury' && resolvedTabKey === 'expenses' ? (
            <ExpensesScreen />
          ) : activeNav.key === 'treasury' ? (
            <TreasuryScreen />
          ) : activeNav.key === 'parties' && resolvedTabKey === 'customers' ? (
            <CustomersScreen />
          ) : activeNav.key === 'inventory' && resolvedTabKey === 'stocktaking' ? (
            <StocktakingScreen />
          ) : activeNav.key === 'settings' ? (
            <SettingsScreen />
          ) : activeNav.key === 'reports' ? (
            <ReportsScreen />
          ) : activeNav.key === 'inventory' && resolvedTabKey === 'balances' ? (
            <InventoryBalancesScreen />
          ) : activeNav.key === 'inventory' && resolvedTabKey === 'movements' ? (
            <InventoryMovementsScreen />
          ) : activeNav.key === 'maintenance' && resolvedTabKey === 'intake' ? (
            <MaintenanceIntakeScreen />
          ) : activeNav.key === 'maintenance' ? (
            <MaintenanceQueueScreen />
          ) : activeNav.key === 'assembly' && resolvedTabKey === 'templates' ? (
            <BomTemplatesScreen />
          ) : activeNav.key === 'assembly' ? (
            <AssemblyOrdersScreen />
          ) : activeNav.key === 'purchases' && resolvedTabKey === 'suppliers' ? (
            <SuppliersScreen />
          ) : activeNav.key === 'purchases' && resolvedTabKey === 'purchase-new' ? (
            <PurchasesScreen />
          ) : activeNav.key === 'purchases' ? (
            <PurchasesHistoryScreen />
          ) : activeNav.key === 'parties' && resolvedTabKey === 'employees' ? (
            <EmployeesScreen />
          ) : activeNav.key === 'dashboard' ? (
            <div className="space-y-6">
              {dashboardSummaryQuery.data?.summary ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>مبيعات وصيانة اليوم</CardDescription>
                      <CardTitle className="text-2xl tabular-nums">
                        {dashboardSummaryQuery.data.summary.todaySalesTotal.toLocaleString('ar-EG')}{' '}
                        ج.م
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs text-muted-foreground">
                      عدد الفواتير اليوم: {dashboardSummaryQuery.data.summary.todayInvoiceCount}
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>المحصل اليوم</CardDescription>
                      <CardTitle className="text-2xl tabular-nums text-emerald-500">
                        {dashboardSummaryQuery.data.summary.todayCollectedTotal.toLocaleString(
                          'ar-EG',
                        )}{' '}
                        ج.م
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card
                    className="cursor-pointer transition-colors hover:border-amber-500/60"
                    onClick={() => setActiveSection('pos', 'credit')}
                  >
                    <CardHeader className="pb-2">
                      <CardDescription>فلوس عند العملاء (آجل) — اضغط للعرض</CardDescription>
                      <CardTitle className="text-2xl tabular-nums text-amber-500">
                        {dashboardSummaryQuery.data.summary.customerReceivablesTotal.toLocaleString(
                          'ar-EG',
                        )}{' '}
                        ج.م
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>أجهزة مفتوحة بالصيانة</CardDescription>
                      <CardTitle className="text-2xl tabular-nums">
                        {dashboardSummaryQuery.data.summary.openMaintenanceCount}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                </div>
              ) : null}

              {effectiveRole === 'OWNER' ? (
                <PowerBiDashboard onNavigate={(section, tab) => setActiveSection(section, tab)} />
              ) : null}

              <Card>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
                  <div>
                    <CardTitle className="flex items-center gap-2.5">
                      <ClipboardList className="h-6 w-6 text-primary" />
                      <span>حالة البنية التحتية المحلية (بدون إنترنت)</span>
                    </CardTitle>
                    <CardDescription>
                      فحص الاتصال بالخادم المحلي وقاعدة بيانات PostgreSQL ومجلدات التخزين المستقلة
                    </CardDescription>
                  </div>
                  {healthQuery.isSuccess ? (
                    <Badge variant={healthQuery.data.status === 'ok' ? 'success' : 'warning'}>
                      {healthQuery.data.status === 'ok'
                        ? 'جميع الخدمات المحلية متصلة'
                        : 'الخادم يعمل — بانتظار تشغيل قاعدة البيانات'}
                    </Badge>
                  ) : healthQuery.isLoading ? (
                    <Badge variant="neutral">جاري الفحص...</Badge>
                  ) : (
                    <Badge variant="danger">الخادم المحلي غير متصل حالياً</Badge>
                  )}
                </CardHeader>

                <CardContent>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div className="rounded-lg border border-border bg-background p-4">
                      <div className="flex items-center gap-2 text-base font-bold text-foreground">
                        <CheckCircle2 className="h-5 w-5 text-primary" />
                        <span>الخادم المحلي (Express API)</span>
                      </div>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {healthQuery.isSuccess
                          ? `متصل محلياً — العملة: ${healthQuery.data.currency} (ج.م)`
                          : 'شغّل أمر التطوير المحلي للاتصال بالخادم على المنفذ 4100'}
                      </p>
                    </div>

                    <div className="rounded-lg border border-border bg-background p-4">
                      <div className="flex items-center gap-2 text-base font-bold text-foreground">
                        <Database className="h-5 w-5 text-primary" />
                        <span>قاعدة البيانات (PostgreSQL)</span>
                      </div>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {healthQuery.isSuccess
                          ? healthQuery.data.database.messageAr
                          : 'سيتم التحقق فور اتصال الخادم المحلي'}
                      </p>
                    </div>

                    <div className="rounded-lg border border-border bg-background p-4">
                      <div className="flex items-center gap-2 text-base font-bold text-foreground">
                        <HardDrive className="h-5 w-5 text-primary" />
                        <span>مجلدات التخزين المستقلة</span>
                      </div>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {healthQuery.isSuccess
                          ? healthQuery.data.storage.messageAr
                          : 'مفصولة بالكامل عن ملفات التثبيت لحماية صور المنتجات والنسخ الاحتياطية'}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : (
            <EmptyState
              icon={activeNav.icon}
              title={`قسم "${activeNav.labelAr}" جاهز للبناء`}
              description="هيكل التنقل والتبويبات ونظام التصميم جاهزون بالكامل. سيتم ربط البيانات الفعلية لهذا القسم بعد اعتماد تصميم قاعدة البيانات (Phase 02) والمراحل اللاحقة."
              actionLabel="العودة لمعاينة نظام التصميم"
              onAction={() => setActiveSection('dashboard', 'design-system')}
            />
          )}
        </main>
      </div>

      {/* Native Mobile Bottom Navigation Bar (< lg screens) */}
      <nav
        aria-label="التنقل السريع للموبايل"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border bg-card/95 px-2 pt-1.5 shadow-[0_-4px_20px_rgba(0,0,0,0.12)] backdrop-blur lg:hidden"
      >
        {mobileBottomSections.map((item) => {
          const Icon = item.icon;
          const isSelected = item.key === activeNav.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSelectSection(item.key, item.tabs[0]?.key)}
              className={`flex min-h-[54px] min-w-[60px] flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 transition-colors ${
                isSelected ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                  isSelected ? 'bg-primary/15' : ''
                }`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="truncate text-[11px] font-bold leading-none">{item.labelAr}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex min-h-[54px] min-w-[60px] flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          <span className="flex h-7 w-11 items-center justify-center rounded-full">
            <Menu className="h-5 w-5" />
          </span>
          <span className="truncate text-[11px] font-bold leading-none">المزيد</span>
        </button>
      </nav>

      <ToastContainer />

      {/* S3 & L6: Render lock screen as a fixed focus-trapped overlay so PosScreen cart/customer/idempotencyKey never unmount */}
      {isLockScreenOpen ? (
        <div
          ref={lockOverlayRef}
          className="fixed inset-0 z-[100] overflow-y-auto bg-background"
          role="dialog"
          aria-modal="true"
          aria-label="شاشة قفل النظام"
        >
          <PinLoginScreen
            onCancel={token ? undefined : closeLockScreen}
            onAuthenticated={(loginResponse) => {
              setSession(loginResponse.token, loginResponse.user);
              setPreviewRole(loginResponse.user.role);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
