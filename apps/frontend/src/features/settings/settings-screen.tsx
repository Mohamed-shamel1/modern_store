import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HardDriveDownload, KeyRound, Save, ShieldCheck } from 'lucide-react';
import { FormField } from '@/components/shared/form-field';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { apiRequest } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

interface ShopSettingsPayload {
  shopNameAr: string;
  shopSubtitleAr: string | null;
  shopNameEn: string | null;
  addressAr: string | null;
  phonePrimary: string | null;
  phoneSecondary: string | null;
  receiptFooterAr: string | null;
  maintenanceTermsAr: string | null;
  thermalPrinterName: string | null;
  thermalWidthMm: number;
  backupDirectory: string | null;
  backupRetentionDays: number;
  dailyBackupEnabled: boolean;
  autoLockMinutes: number;
}

interface BackupRecordRow {
  id: string;
  fileName: string;
  filePath: string;
  sizeBytes: number;
  sha256Checksum: string;
  createdAt: string;
}

export function SettingsScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();
  const [backupPassphrase, setBackupPassphrase] = React.useState('');
  const [backupTargetDir, setBackupTargetDir] = React.useState('');
  const [currentPin, setCurrentPin] = React.useState('');
  const [newPin, setNewPin] = React.useState('');
  const [confirmPin, setConfirmPin] = React.useState('');

  const changePinMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ messageAr: string }>('/auth/change-pin', {
        method: 'POST',
        token,
        body: JSON.stringify({
          currentPin,
          newPin,
        }),
      }),
    onSuccess: () => {
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      pushToast({
        title: 'تم تغيير رمز الدخول (PIN) بنجاح',
        description: 'استخدم الرمز الجديد في المرة القادمة لتسجيل الدخول.',
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر تغيير رمز الدخول',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  const backupsQuery = useQuery({
    queryKey: ['backup-records', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ backups: BackupRecordRow[] }>('/settings/backups', {
        token,
      });
      return data.backups;
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (filePath: string) =>
      apiRequest<{ messageAr: string }>('/settings/restore-backup', {
        method: 'POST',
        token,
        body: JSON.stringify({ filePath, passphrase: backupPassphrase }),
      }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries();
      pushToast({
        title: data.messageAr,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر استعادة النسخة الاحتياطية',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  const backupMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ messageAr: string; backup: { fileName: string; filePath: string } }>(
        '/settings/backup-now',
        {
          method: 'POST',
          token,
          body: JSON.stringify({
          passphrase: backupPassphrase,
          targetDirectory: backupTargetDir.trim() || null,
        }),
        },
      ),
    onSuccess: (data) => {
      setBackupPassphrase('');
      void queryClient.invalidateQueries({ queryKey: ['backup-records'] });
      pushToast({
        title: data.messageAr,
        description: `تم الحفظ في: ${data.backup.filePath}`,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر إنشاء النسخة الاحتياطية',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  const settingsQuery = useQuery({
    queryKey: ['shop-settings', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ settings: ShopSettingsPayload | null }>('/settings', {
        token,
      });
      return data.settings;
    },
  });

  const [form, setForm] = React.useState<ShopSettingsPayload>({
    shopNameAr: 'مودرن أستور',
    shopSubtitleAr: 'معدات ومستلزمات مغاسل السيارات وضواغط الهواء',
    shopNameEn: 'Modern Store',
    addressAr: '',
    phonePrimary: '',
    phoneSecondary: '',
    receiptFooterAr: '',
    maintenanceTermsAr: 'المحل غير مسؤول عن الأجهزة بعد 30 يوماً من الإبلاغ بانتهاء الصيانة.',
    thermalPrinterName: '',
    thermalWidthMm: 80,
    backupDirectory: '',
    backupRetentionDays: 30,
    dailyBackupEnabled: true,
    autoLockMinutes: 15,
  });

  React.useEffect(() => {
    if (settingsQuery.data) {
      setForm({
        ...settingsQuery.data,
        shopSubtitleAr: settingsQuery.data.shopSubtitleAr ?? '',
        shopNameEn: settingsQuery.data.shopNameEn ?? '',
        addressAr: settingsQuery.data.addressAr ?? '',
        phonePrimary: settingsQuery.data.phonePrimary ?? '',
        phoneSecondary: settingsQuery.data.phoneSecondary ?? '',
        receiptFooterAr: settingsQuery.data.receiptFooterAr ?? '',
        maintenanceTermsAr: settingsQuery.data.maintenanceTermsAr ?? '',
        thermalPrinterName: settingsQuery.data.thermalPrinterName ?? '',
        backupDirectory: settingsQuery.data.backupDirectory ?? '',
      });
      if (!backupTargetDir && settingsQuery.data.backupDirectory) {
        setBackupTargetDir(settingsQuery.data.backupDirectory);
      }
    }
  }, [settingsQuery.data, backupTargetDir]);

  const saveMutation = useMutation({
    mutationFn: async () =>
      apiRequest<{ settings: ShopSettingsPayload; messageAr: string }>('/settings', {
        method: 'PUT',
        token,
        body: JSON.stringify({
          shopNameAr: form.shopNameAr,
          shopSubtitleAr: form.shopSubtitleAr || null,
          shopNameEn: form.shopNameEn || null,
          addressAr: form.addressAr || null,
          phonePrimary: form.phonePrimary || null,
          phoneSecondary: form.phoneSecondary || null,
          receiptFooterAr: form.receiptFooterAr || null,
          maintenanceTermsAr: form.maintenanceTermsAr || null,
          thermalPrinterName: form.thermalPrinterName || null,
          thermalWidthMm: Number(form.thermalWidthMm) || 80,
          backupDirectory: form.backupDirectory || null,
          backupRetentionDays: Number(form.backupRetentionDays) || 30,
          dailyBackupEnabled: form.dailyBackupEnabled,
          autoLockMinutes: Number(form.autoLockMinutes) || 15,
        }),
      }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['shop-settings'] });
      pushToast({
        title: data.messageAr,
        description: 'سيظهر التحديث فوراً على الفواتير والإيصالات الحرارية.',
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر حفظ الإعدادات',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2.5">
              <ShieldCheck className="h-6 w-6 text-primary" />
              <span>الإعدادات والنسخ الاحتياطي المشفّر (OWNER فقط)</span>
            </CardTitle>
            <CardDescription>
              بيانات المحل التي تُطبع على الإيصالات الحرارية 80mm وسياسة النسخ الاحتياطي المشفّر
              (AES-256-GCM / OD-05 / OD-07).
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Input
              value={backupTargetDir}
              onChange={(e) => {
                setBackupTargetDir(e.target.value);
                setForm((f) => ({ ...f, backupDirectory: e.target.value }));
              }}
              placeholder="الافتراضي: سطح المكتب (ModernStore-Backups)"
              dir="ltr"
              className="w-64"
            />
            <Input
              type="password"
              value={backupPassphrase}
              onChange={(e) => setBackupPassphrase(e.target.value)}
              placeholder="كلمة مرور التشفير (6+ أحرف)"
              className="w-56"
            />
            <Button
              size="lg"
              disabled={!token || backupPassphrase.length < 6 || backupMutation.isPending}
              onClick={() => backupMutation.mutate()}
            >
              <HardDriveDownload className="h-5 w-5" />
              <span>
                {backupMutation.isPending
                  ? 'جارٍ التشفير والحفظ...'
                  : 'إنشاء نسخة احتياطية مشفرة الآن'}
              </span>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {!token ? (
            <ErrorState
              title="يلزم تسجيل الدخول بحساب صاحب المحل"
              message="سجّل الدخول بالرقم السري (PIN) لتحميل وتعديل إعدادات المحل."
            />
          ) : settingsQuery.isLoading ? (
            <LoadingState label="جارٍ تحميل إعدادات المحل..." />
          ) : settingsQuery.isError ? (
            <ErrorState
              title="تعذر تحميل إعدادات المحل"
              message="تأكد من تشغيل PostgreSQL وتطبيق التهجير (db:migrate:deploy)."
              onRetry={() => void settingsQuery.refetch()}
            />
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField id="set-name" label="اسم المحل (عربي)" required>
                  <Input
                    id="set-name"
                    value={form.shopNameAr}
                    onChange={(e) => setForm((f) => ({ ...f, shopNameAr: e.target.value }))}
                  />
                </FormField>
                <FormField id="set-sub" label="السطر التعريفي">
                  <Input
                    id="set-sub"
                    value={form.shopSubtitleAr ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, shopSubtitleAr: e.target.value }))}
                  />
                </FormField>
                <FormField id="set-phone1" label="رقم التليفون / واتساب الأساسي">
                  <Input
                    id="set-phone1"
                    dir="ltr"
                    value={form.phonePrimary ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, phonePrimary: e.target.value }))}
                  />
                </FormField>
                <FormField id="set-phone2" label="رقم تليفون إضافي">
                  <Input
                    id="set-phone2"
                    dir="ltr"
                    value={form.phoneSecondary ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, phoneSecondary: e.target.value }))}
                  />
                </FormField>
                <FormField id="set-addr" label="عنوان المحل">
                  <Input
                    id="set-addr"
                    value={form.addressAr ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, addressAr: e.target.value }))}
                  />
                </FormField>
                <FormField id="set-printer" label="اسم الطابعة الحرارية (80mm)">
                  <Input
                    id="set-printer"
                    value={form.thermalPrinterName ?? ''}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, thermalPrinterName: e.target.value }))
                    }
                    placeholder="مثال: XP-80C"
                  />
                </FormField>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField id="set-footer" label="رسالة أسفل فاتورة البيع">
                  <Textarea
                    id="set-footer"
                    value={form.receiptFooterAr ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, receiptFooterAr: e.target.value }))}
                    placeholder="سياسة الاستبدال والاسترجاع..."
                  />
                </FormField>
                <FormField id="set-mnt-terms" label="شروط إيصال الصيانة (30 يوماً)">
                  <Textarea
                    id="set-mnt-terms"
                    value={form.maintenanceTermsAr ?? ''}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, maintenanceTermsAr: e.target.value }))
                    }
                  />
                </FormField>
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="lg" disabled={saveMutation.isPending}>
                  <Save className="h-5 w-5" />
                  <span>{saveMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}</span>
                </Button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-border bg-background p-4">
              <div className="text-base font-bold">التشفير والسلامة</div>
              <p className="mt-1.5 text-sm text-muted-foreground">
                خوارزمية <span dir="ltr">AES-256-GCM</span> مع بصمة تحقق{' '}
                <span dir="ltr">SHA-256</span> لكل نسخة.
              </p>
              <Badge variant="success" className="mt-3">
                مفعّل
              </Badge>
            </div>
            <div className="rounded-lg border border-border bg-background p-4">
              <div className="text-base font-bold">سياسة الاحتفاظ (OD-07)</div>
              <p className="mt-1.5 text-sm text-muted-foreground">
                آخر {form.backupRetentionDays} نسخة يومية + كل نسخ ما قبل التحديثات + خيار USB.
              </p>
              <Badge variant="info" className="mt-3">
                {form.backupRetentionDays} يوم + التحديثات
              </Badge>
            </div>
            <div className="rounded-lg border border-border bg-background p-4">
              <div className="text-base font-bold">أمان التحديثات والحذف</div>
              <p className="mt-1.5 text-sm text-muted-foreground">
                المثبّت يحمي مجلد البيانات والصور (
                <span dir="ltr">deleteAppDataOnUninstall: false</span>).
              </p>
              <Badge variant="success" className="mt-3">
                بياناتك محمية
              </Badge>
            </div>
          </div>

          {backupsQuery.data && backupsQuery.data.length > 0 ? (
            <div className="rounded-lg border border-border bg-background p-4">
              <div className="mb-2 text-base font-bold">النسخ الاحتياطية المشفّرة المحفوظة</div>
              <div className="space-y-1.5 text-sm">
                {backupsQuery.data.slice(0, 5).map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1.5 last:border-b-0 last:pb-0"
                  >
                    <span className="font-mono text-xs" dir="ltr">
                      {b.fileName}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {Math.max(1, Math.round(b.sizeBytes / 1024))} KB
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={backupPassphrase.length < 6 || restoreMutation.isPending}
                        onClick={() => restoreMutation.mutate(b.filePath)}
                      >
                        استعادة
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <KeyRound className="h-6 w-6 text-primary" />
            <span>تغيير رمز الدخول (PIN)</span>
          </CardTitle>
          <CardDescription>
            يمكنك تعديل رمز الدخول الخاص بحسابك في أي وقت (4 إلى 8 أرقام).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid grid-cols-1 gap-4 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (newPin !== confirmPin) {
                pushToast({
                  title: 'رمز الدخول الجديد غير متطابق',
                  description: 'تأكد من كتابة نفس الرمز في خانة التأكيد.',
                  variant: 'warning',
                });
                return;
              }
              changePinMutation.mutate();
            }}
          >
            <FormField id="pin-cur" label="الرمز الحالي" required>
              <Input
                id="pin-cur"
                type="password"
                inputMode="numeric"
                dir="ltr"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="••••"
              />
            </FormField>
            <FormField id="pin-new" label="الرمز الجديد" required>
              <Input
                id="pin-new"
                type="password"
                inputMode="numeric"
                dir="ltr"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="••••"
              />
            </FormField>
            <FormField id="pin-confirm" label="تأكيد الرمز الجديد" required>
              <Input
                id="pin-confirm"
                type="password"
                inputMode="numeric"
                dir="ltr"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="••••"
              />
            </FormField>
            <div className="flex items-end">
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={
                  !token || currentPin.length < 4 || newPin.length < 4 || changePinMutation.isPending
                }
              >
                <KeyRound className="h-5 w-5" />
                <span>{changePinMutation.isPending ? 'جارٍ التحديث...' : 'حفظ الرمز الجديد'}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
