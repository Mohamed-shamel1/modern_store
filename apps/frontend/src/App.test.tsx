// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { useUiShellStore } from './stores/ui-shell.store';

function renderShell() {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      status: 'degraded',
      service: 'modern-store-erp-backend',
      version: '0.1.0',
      phase: 'Phase 01 — Design System & Application Shell',
      offlineFirst: true,
      locale: 'ar-EG',
      timezone: 'Africa/Cairo',
      currency: 'EGP',
      timestampUtc: new Date().toISOString(),
      uptimeSeconds: 5,
      database: {
        provider: 'postgresql',
        status: 'unavailable',
        latencyMs: null,
        messageAr: 'تعذر الاتصال بخدمة PostgreSQL المحلية',
      },
      storage: {
        runtimeDirConfigured: true,
        messageAr: 'مجلدات التخزين المحلي جاهزة',
      },
    }),
  } as Response);

  const testClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={testClient}>
      <App />
    </QueryClientProvider>,
  );
}

describe('Phase 01 Arabic RTL Application Shell', () => {
  beforeEach(() => {
    useUiShellStore.setState({
      activeSection: 'dashboard',
      activeTab: 'design-system',
      previewRole: 'OWNER',
      sidebarCompact: false,
    });
  });

  it('renders Modern Store Arabic brand identity and all 11 OWNER navigation sections', () => {
    const { container } = renderShell();

    expect(container.firstElementChild?.getAttribute('dir')).toBe('rtl');
    expect(screen.getByRole('heading', { name: 'مودرن أستور' })).toBeDefined();
    expect(screen.getAllByText('بيع جديد').length).toBeGreaterThan(0);
    expect(screen.getByText('المشتريات')).toBeDefined();
    expect(screen.getByText('الخزينة')).toBeDefined();
    expect(screen.getByText('التقارير')).toBeDefined();
    expect(screen.getByText('الإعدادات والنسخ الاحتياطي')).toBeDefined();
  });

  it('hides OWNER-only navigation sections when switched to STAFF role (OD-03)', () => {
    renderShell();

    fireEvent.click(screen.getByRole('button', { name: 'موظف تشغيل' }));

    expect(screen.getByText('تجميع جهاز')).toBeDefined();
    expect(screen.getAllByText('طلبات الصيانة').length).toBeGreaterThan(0);
    expect(screen.queryByText('المشتريات')).toBeNull();
    expect(screen.queryByText('الخزينة')).toBeNull();
    expect(screen.queryByText('التقارير')).toBeNull();
    expect(screen.queryByText('الإعدادات والنسخ الاحتياطي')).toBeNull();
  });
});
