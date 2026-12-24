import type React from 'react';
import {
  BarChart3,
  Boxes,
  Cog,
  Home,
  Package,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { APPROVED_ARABIC_TERMS } from '@modern-store/shared-config';
import type { FixedUserRole } from '@modern-store/shared-types';
import type { NavigationGroupKey } from '@/stores/ui-shell.store';

export interface SubScreenTab {
  key: string;
  labelAr: string;
  route: string;
  ownerOnly?: boolean;
}

export interface NavigationSectionConfig {
  key: NavigationGroupKey;
  labelAr: string;
  subtitleAr: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
  tabs: SubScreenTab[];
}

/**
 * 11 clean right-hand sidebar sections organizing all 27 planned screens.
 * Reflects the approved 2-role model (OD-03):
 * - OWNER: Full unrestricted access to all 11 sections.
 * - STAFF: Daily sales, products (no cost), inventory view, assembly & maintenance;
 *          blocked from purchases, reports, treasury/expenses, employees/commissions, and settings.
 */
export const NAVIGATION_SECTIONS: NavigationSectionConfig[] = [
  {
    key: 'dashboard',
    labelAr: APPROVED_ARABIC_TERMS.dashboard,
    subtitleAr: 'ملخص اليوم والوصول السريع',
    icon: Home,
    tabs: [
      { key: 'overview', labelAr: 'نظرة عامة', route: '/' },
      { key: 'design-system', labelAr: 'معاينة نظام التصميم', route: '/design-system' },
    ],
  },
  {
    key: 'pos',
    labelAr: APPROVED_ARABIC_TERMS.newSale,
    subtitleAr: 'الفواتير والمرتجعات',
    icon: ShoppingCart,
    tabs: [
      { key: 'pos-new', labelAr: 'بيع جديد', route: '/pos' },
      { key: 'daily-sales', labelAr: 'مبيعات اليوم', route: '/sales/daily' },
      { key: 'credit', labelAr: 'الآجل', route: '/sales/credit' },
      { key: 'invoices', labelAr: 'فواتير المبيعات', route: '/sales/invoices' },
      { key: 'returns', labelAr: 'مرتجعات المبيعات', route: '/sales/returns' },
    ],
  },
  {
    key: 'products',
    labelAr: APPROVED_ARABIC_TERMS.products,
    subtitleAr: 'الأصناف والتصنيفات والمواصفات',
    icon: Package,
    tabs: [
      { key: 'catalog', labelAr: 'المنتجات', route: '/products' },
      { key: 'add-product', labelAr: 'إضافة منتج', route: '/products/new', ownerOnly: true },
      {
        key: 'categories',
        labelAr: 'التصنيفات والمواصفات',
        route: '/products/categories',
        ownerOnly: true,
      },
    ],
  },
  {
    key: 'inventory',
    labelAr: APPROVED_ARABIC_TERMS.inventory,
    subtitleAr: 'الأرصدة والحركات والجرد الفعلي',
    icon: Boxes,
    tabs: [
      { key: 'balances', labelAr: 'أرصدة المخزون', route: '/inventory' },
      {
        key: 'movements',
        labelAr: 'حركات المخزون',
        route: '/inventory/movements',
        ownerOnly: true,
      },
      {
        key: 'stocktaking',
        labelAr: 'الجرد والتسويات',
        route: '/inventory/stocktaking',
        ownerOnly: true,
      },
    ],
  },
  {
    key: 'purchases',
    labelAr: APPROVED_ARABIC_TERMS.purchases,
    subtitleAr: 'فواتير التوريد والموردون',
    icon: ShoppingBag,
    ownerOnly: true,
    tabs: [
      { key: 'purchase-list', labelAr: 'فواتير الشراء', route: '/purchases' },
      { key: 'purchase-new', labelAr: 'تسجيل فاتورة شراء', route: '/purchases/new' },
      { key: 'suppliers', labelAr: 'الموردون', route: '/suppliers' },
    ],
  },
  {
    key: 'assembly',
    labelAr: APPROVED_ARABIC_TERMS.assembleDevice,
    subtitleAr: 'أوامر ومكونات التجميع',
    icon: Cog,
    tabs: [
      { key: 'orders', labelAr: 'أوامر التجميع', route: '/assembly/orders' },
      {
        key: 'templates',
        labelAr: 'مكونات التجميع',
        route: '/assembly/templates',
        ownerOnly: true,
      },
    ],
  },
  {
    key: 'maintenance',
    labelAr: APPROVED_ARABIC_TERMS.maintenanceOrders,
    subtitleAr: 'استلام وفحص وصيانة الأجهزة',
    icon: Wrench,
    tabs: [
      { key: 'queue', labelAr: 'طلبات الصيانة', route: '/maintenance' },
      { key: 'intake', labelAr: 'استلام جهاز للصيانة', route: '/maintenance/new' },
    ],
  },
  {
    key: 'parties',
    labelAr: APPROVED_ARABIC_TERMS.customers,
    subtitleAr: 'حسابات العملاء والموظفين',
    icon: Users,
    tabs: [
      { key: 'customers', labelAr: 'العملاء', route: '/customers' },
      {
        key: 'employees',
        labelAr: 'الموظفون والعمولات',
        route: '/employees',
        ownerOnly: true,
      },
    ],
  },
  {
    key: 'treasury',
    labelAr: APPROVED_ARABIC_TERMS.treasury,
    subtitleAr: 'الورديات والتحصيل والمصروفات',
    icon: Wallet,
    ownerOnly: true,
    tabs: [
      { key: 'shifts', labelAr: 'الخزينة والورديات', route: '/treasury' },
      { key: 'expenses', labelAr: 'المصروفات', route: '/expenses' },
    ],
  },
  {
    key: 'reports',
    labelAr: APPROVED_ARABIC_TERMS.reports,
    subtitleAr: 'تقارير المبيعات والمخزون والأرباح',
    icon: BarChart3,
    ownerOnly: true,
    tabs: [{ key: 'center', labelAr: 'مركز التقارير', route: '/reports' }],
  },
  {
    key: 'settings',
    labelAr: APPROVED_ARABIC_TERMS.settingsAndBackup,
    subtitleAr: 'بيانات المحل والطابعة والنسخ الاحتياطي',
    icon: Settings,
    ownerOnly: true,
    tabs: [{ key: 'general', labelAr: 'الإعدادات والنسخ الاحتياطي', route: '/settings' }],
  },
];

export function getVisibleNavigationSections(role: FixedUserRole): NavigationSectionConfig[] {
  return NAVIGATION_SECTIONS.filter((section) => role === 'OWNER' || !section.ownerOnly).map(
    (section) => ({
      ...section,
      tabs: section.tabs.filter((tab) => role === 'OWNER' || !tab.ownerOnly),
    }),
  );
}
