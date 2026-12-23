// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PinLoginScreen } from './features/auth/pin-login-screen';

describe('Phase 03 PIN Login Screen (Arabic RTL)', () => {
  it('renders approved 2-role operator cards and allows keypad PIN entry', () => {
    render(
      <PinLoginScreen
        operators={[
          {
            id: '1',
            username: 'owner',
            displayNameAr: 'صاحب المحل',
            role: 'OWNER',
            mustChangePin: false,
            isLocked: false,
            lockedUntilUtc: null,
          },
          {
            id: '2',
            username: 'staff1',
            displayNameAr: 'أحمد الكاشير',
            role: 'STAFF',
            mustChangePin: false,
            isLocked: false,
            lockedUntilUtc: null,
          },
        ]}
        onAuthenticated={vi.fn()}
      />,
    );

    expect(screen.getAllByText('صاحب المحل').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('أحمد الكاشير')).toBeDefined();
    expect(screen.getByText('موظف تشغيل')).toBeDefined();

    // Selecting short PIN and submitting shows Arabic validation message
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: 'دخول للنظام' }));
    expect(screen.getByText('يرجى إدخال رمز دخول مكون من 4 أرقام على الأقل')).toBeDefined();
  });
});
