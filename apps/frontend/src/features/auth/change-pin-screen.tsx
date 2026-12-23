import * as React from 'react';
import { KeyRound } from 'lucide-react';
import type { AuthenticatedUserDto } from '@modern-store/shared-types';
import { changePinRequestSchema } from '@modern-store/validation';
import { FormField } from '@/components/shared/form-field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiClientError, apiRequest } from '@/lib/api-client';

/**
 * Mandatory first-run PIN change gate blocking system access until bootstrap PIN `1234` is replaced.
 */
export function ChangePinScreen({
  token,
  user,
  onChanged,
}: {
  token: string;
  user: AuthenticatedUserDto;
  onChanged: (updatedUser: AuthenticatedUserDto) => void;
}): React.JSX.Element {
  const [currentPin, setCurrentPin] = React.useState('');
  const [newPin, setNewPin] = React.useState('');
  const [confirmNewPin, setConfirmNewPin] = React.useState('');
  const [errorAr, setErrorAr] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = changePinRequestSchema.safeParse({ currentPin, newPin, confirmNewPin });
    if (!parsed.success) {
      setErrorAr(parsed.error.issues[0]?.message ?? 'يرجى مراجعة رمز الدخول المدخل');
      return;
    }

    setIsSubmitting(true);
    setErrorAr(null);
    try {
      const response = await apiRequest<{ user: AuthenticatedUserDto }>('/auth/change-pin', {
        method: 'POST',
        token,
        body: JSON.stringify(parsed.data),
      });
      onChanged(response.user);
    } catch (error) {
      setErrorAr(error instanceof ApiClientError ? error.messageAr : 'تعذر تغيير رمز الدخول حالياً');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div dir="rtl" className="flex min-h-screen items-center justify-center bg-navy p-6">
      <Card className="w-full max-w-lg shadow-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5 text-2xl">
            <KeyRound className="h-6 w-6 text-primary" />
            <span>تغيير رمز الدخول الافتراضي (إجباري)</span>
          </CardTitle>
          <CardDescription>
            مرحباً {user.displayNameAr} — لحماية بيانات المحل، يجب اختيار رمز PIN جديد خاص بك بدلاً من
            الرمز الافتراضي (1234).
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <FormField id="cp-current" label="رمز الدخول الحالي" required>
              <Input
                id="cp-current"
                type="password"
                inputMode="numeric"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                placeholder="أدخل الرمز الحالي"
              />
            </FormField>

            <FormField id="cp-new" label="رمز الدخول الجديد (4 إلى 8 أرقام)" required>
              <Input
                id="cp-new"
                type="password"
                inputMode="numeric"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="أدخل رمزاً جديداً غير 1234"
              />
            </FormField>

            <FormField id="cp-confirm" label="تأكيد رمز الدخول الجديد" required>
              <Input
                id="cp-confirm"
                type="password"
                inputMode="numeric"
                value={confirmNewPin}
                onChange={(e) => setConfirmNewPin(e.target.value)}
                placeholder="أعد إدخال الرمز الجديد"
              />
            </FormField>

            {errorAr ? (
              <p role="alert" className="text-sm font-semibold text-destructive">
                {errorAr}
              </p>
            ) : null}

            <Button type="submit" size="xl" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'جاري الحفظ...' : 'حفظ الرمز الجديد وبدء العمل'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
