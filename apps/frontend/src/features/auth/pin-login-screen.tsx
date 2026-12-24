import * as React from 'react';
import { Delete, Eye, EyeOff, KeyRound, Lock, Shield, UserCheck } from 'lucide-react';
import { APP_METADATA } from '@modern-store/shared-config';
import type { LoginResponseDto, OperatorCardDto } from '@modern-store/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiClientError, apiRequest } from '@/lib/api-client';

const DEFAULT_FALLBACK_OPERATORS: OperatorCardDto[] = [
  {
    id: 'bootstrap-owner',
    username: 'owner',
    displayNameAr: 'صاحب المحل',
    role: 'OWNER',
    mustChangePin: true,
    isLocked: false,
    lockedUntilUtc: null,
  },
];

export interface PinLoginScreenProps {
  operators?: OperatorCardDto[];
  onAuthenticated: (response: LoginResponseDto) => void;
  onCancel?: () => void;
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Screen #01: Arabic RTL PIN Login with large touch/click numeric keypad,
 * direct physical keyboard input, show/hide PIN toggle, and approved 2-role
 * operator cards (OWNER | STAFF).
 */
export function PinLoginScreen({
  operators,
  onAuthenticated,
  onCancel,
}: PinLoginScreenProps): React.JSX.Element {
  const operatorList = operators && operators.length > 0 ? operators : DEFAULT_FALLBACK_OPERATORS;
  const [selectedUsername, setSelectedUsername] = React.useState(operatorList[0]!.username);
  const [pin, setPin] = React.useState('');
  const [showPin, setShowPin] = React.useState(false);
  const [errorAr, setErrorAr] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const pinInputRef = React.useRef<HTMLInputElement | null>(null);

  const selectedOperator =
    operatorList.find((op) => op.username === selectedUsername) ?? operatorList[0]!;

  const appendDigit = (digit: string) => {
    setErrorAr(null);
    setPin((prev) => (prev.length < 8 ? prev + digit : prev));
  };

  const handleBackspace = () => {
    setErrorAr(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setErrorAr(null);
    setPin('');
  };

  const handleSubmit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (pin.length < 4) {
      setErrorAr('يرجى إدخال رمز دخول مكون من 4 أرقام على الأقل');
      return;
    }

    setIsSubmitting(true);
    setErrorAr(null);
    try {
      const response = await apiRequest<LoginResponseDto>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: selectedOperator.username, pin }),
      });
      setPin('');
      onAuthenticated(response);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorAr(error.messageAr);
      } else {
        setErrorAr('تعذر الاتصال بالخادم المحلي — تأكد من تشغيل البرنامج');
      }
      setPin('');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Focus the keyboard PIN input automatically so typing works immediately
  React.useEffect(() => {
    pinInputRef.current?.focus();
  }, [selectedUsername]);

  return (
    <div
      dir="rtl"
      className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground"
    >
      <Card className="w-full max-w-2xl border-2 border-white/15 shadow-2xl">
        <CardHeader className="items-center text-center">
          <img
            src="./branding/modern-store-full-dark.svg"
            alt="شعار مودرن أستور"
            className="h-24 w-24 rounded-xl bg-[#121214] object-contain p-2 shadow-md ring-1 ring-white/10"
          />
          <CardTitle className="mt-3 text-2xl">{APP_METADATA.brandNameAr}</CardTitle>
          <CardDescription>
            اختر المستخدم ثم أدخل رمز الدخول (PIN) بالكيبورد أو لوحة الأرقام
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Operator Cards (OWNER | STAFF) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {operatorList.map((op) => {
              const isSelected = op.username === selectedOperator.username;
              const RoleIcon = op.role === 'OWNER' ? Shield : UserCheck;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => {
                    setSelectedUsername(op.username);
                    setErrorAr(null);
                    setPin('');
                  }}
                  className={`flex items-center justify-between gap-3 rounded-xl border-2 p-4 text-right transition-colors ${
                    isSelected
                      ? 'border-primary bg-accent text-foreground shadow-sm'
                      : 'border-border bg-card text-foreground hover:bg-muted'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-lg ${
                        isSelected ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      <RoleIcon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-base font-bold">{op.displayNameAr}</div>
                      <div className="text-xs text-muted-foreground">
                        {op.role === 'OWNER' ? 'صاحب المحل' : 'موظف تشغيل'}
                      </div>
                    </div>
                  </div>
                  {op.isLocked ? <Badge variant="danger">مقفول</Badge> : null}
                </button>
              );
            })}
          </div>

          {/* Direct Keyboard PIN Input + Show/Hide Toggle */}
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="rounded-xl border-2 border-input bg-background px-4 py-4 text-center">
              <div className="flex items-center justify-center gap-2 text-sm font-semibold text-muted-foreground">
                <Lock className="h-4 w-4" />
                <span>رمز الدخول للحساب: {selectedOperator.displayNameAr}</span>
              </div>
              <div className="mx-auto mt-3 flex max-w-xs items-center gap-2" dir="ltr">
                <Input
                  ref={pinInputRef}
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={8}
                  value={pin}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 8);
                    setErrorAr(null);
                    setPin(digitsOnly);
                  }}
                  placeholder="••••"
                  aria-label="رمز الدخول المدخل"
                  className="h-12 text-center text-2xl font-bold tracking-[0.35em]"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  aria-label={showPin ? 'إخفاء رمز الدخول' : 'إظهار رمز الدخول'}
                  onClick={() => setShowPin((prev) => !prev)}
                  className="h-12 px-3"
                >
                  {showPin ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </Button>
              </div>
            </div>

            {errorAr ? (
              <p
                role="alert"
                className="rounded-lg border border-red-500/40 bg-red-950/45 px-4 py-2.5 text-center text-sm font-semibold text-red-200"
              >
                {errorAr}
              </p>
            ) : null}

            {/* Large Numeric Keypad */}
            <div className="mx-auto grid max-w-xs grid-cols-3 gap-3" dir="ltr">
              {KEYPAD_DIGITS.map((digit) => (
                <Button
                  key={digit}
                  type="button"
                  variant="outline"
                  size="xl"
                  className="text-2xl font-bold"
                  onClick={() => appendDigit(digit)}
                >
                  {digit}
                </Button>
              ))}
              <Button
                type="button"
                variant="secondary"
                size="xl"
                className="text-base font-bold"
                onClick={handleClear}
              >
                مسح
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xl"
                className="text-2xl font-bold"
                onClick={() => appendDigit('0')}
              >
                0
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xl"
                aria-label="حذف رقم"
                onClick={handleBackspace}
              >
                <Delete className="h-6 w-6" />
              </Button>
            </div>

            <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
              {onCancel ? (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-1"
                  onClick={onCancel}
                >
                  العودة للمعاينة
                </Button>
              ) : null}
              <Button type="submit" size="xl" className="flex-1" disabled={isSubmitting}>
                <KeyRound className="h-5 w-5" />
                <span>{isSubmitting ? 'جاري التحقق...' : 'دخول للنظام'}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
