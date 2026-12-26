export interface TranslatedHttpError {
  status: number;
  code: string;
  messageAr: string;
}

/**
 * Translates common Prisma & PostgreSQL constraint errors into clear Arabic HTTP responses (#21).
 */
export function translatePrismaError(error: unknown): TranslatedHttpError | null {
  if (!error || typeof error !== 'object') {
    return null;
  }

  const errObj = error as { code?: unknown; message?: unknown };
  const message = typeof errObj.message === 'string' ? errObj.message : '';
  const code = typeof errObj.code === 'string' ? errObj.code : '';

  if (message.includes('chk_stock_balances_on_hand_non_negative')) {
    return {
      status: 409,
      code: 'INSUFFICIENT_STOCK',
      messageAr:
        'الكمية غير كافية في المخزون لإتمام العملية — يرجى تحديث الأرصدة والمحاولة مرة أخرى',
    };
  }

  if (code === 'P2002') {
    return {
      status: 409,
      code: 'DUPLICATE_RECORD',
      messageAr: 'هذا السجل موجود بالفعل — يرجى التحقق من الكود أو البيانات المدخلة',
    };
  }

  if (code === 'P2025') {
    return {
      status: 404,
      code: 'RECORD_NOT_FOUND',
      messageAr: 'السجل المطلوب غير موجود أو تم حذفه',
    };
  }

  if (code === 'P2003') {
    return {
      status: 409,
      code: 'RELATED_RECORD_CONFLICT',
      messageAr: 'تعذر إتمام العملية لارتباط السجل ببيانات أخرى في النظام',
    };
  }

  return null;
}
