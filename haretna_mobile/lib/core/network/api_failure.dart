import 'package:dio/dio.dart';

import '../errors/failures.dart';
import 'photo_part.dart';

/// An open dispute freezes the exchange until the committee decides.
const String swapFrozenMessage =
    'التبادل مجمّد مؤقتاً لوجود نزاع مفتوح بانتظار قرار اللجنة';

/// Arabic text for the server's closed list of refusal details (`detail`), and
/// for the few `code`s that are specific enough on their own.
const Map<String, String> _refusalMessages = {
  'ACCOUNT_PENDING_VERIFICATION':
      'حسابك بانتظار توثيق لجنة الحي. ستُفتح لك صلاحية النشر والمساعدة بعد الموافقة.',
  'NAME_INVALID': 'أدخل اسمك الكامل (حرفان على الأقل).',
  'PHONE_INVALID': 'رقم الهاتف غير صالح. مثال: 09xxxxxxxx',
  'PASSWORD_INVALID': 'كلمة المرور قصيرة أو أطول من المسموح.',
  'PHONE_ALREADY_REGISTERED':
      'هذا الرقم مسجّل من قبل. سجّل الدخول، أو استخدم استعادة الوصول.',
  'INVITATION_PENDING':
      'لهذا الرقم دعوة قائمة. اطلب رمز الإعداد من لجنة الحي وفعّل حسابك به.',
  'TITLE_REQUIRED': 'عنوان الطلب مطلوب.',
  'CATEGORY_REQUIRED': 'اختر فئة الطلب.',
  'DESCRIPTION_INVALID': 'وصف الطلب غير صالح. عدّل النص وأعد المحاولة.',
  'NEIGHBORHOOD_INVALID':
      'الحي المختار لم يعد متاحاً. اختر الحي من القائمة مجدداً.',
  'ASSISTANCE_TYPE_INVALID': 'اختر نوع المساعدة المطلوبة.',
  'ASSISTANCE_TYPE_LOCKED':
      'لا يمكن تغيير نوع المساعدة وهناك عروض بانتظار ردك.',
  'ASSISTANCE_TYPE_MISMATCH':
      'صاحب الطلب هو من يحدد نوع المساعدة. حدّث الصفحة ثم أرسل الشروط.',
  'ANONYMOUS_MEDIA_NOT_ALLOWED': 'لا يمكن إرفاق صورة بطلب مجهول.',
  'PHOTO_TYPE_UNSUPPORTED': photoTypeMessage,
  'PHOTO_TOO_LARGE': photoTooLargeMessage,
  'APPLICATION_ALREADY_ACTIVE':
      'لديك عرض قائم على هذا الطلب. تجده في "مبادلاتي".',
  'REQUEST_NOT_OPEN':
      'لم يعد هذا الطلب مفتوحاً لعروض جديدة. إذا أُلغي تبادل سابق عليه، فعلى صاحب الطلب إعادة فتحه أولاً.',
  'CASE_OPEN': swapFrozenMessage,
  'VERSION_CHANGED':
      'عدّل الطرف الآخر هذا التبادل قبل لحظات. راجع الحالة الجديدة ثم أعد المحاولة.',
  'NEW_PHONE_INVALID': 'الرقم الجديد غير صالح أو مطابق لرقمك الحالي.',
  'STAFF_ACCOUNT_RECOVERY':
      'حسابات اللجنة والإدارة لا تُستعاد من التطبيق. تواصل مع إدارة النظام مباشرة.',
  'INITIATIVE_FULL': 'اكتمل عدد المشاركين في هذه المبادرة.',
  'INITIATIVE_CLOSED': 'لم يعد الانضمام أو الانسحاب متاحاً لهذه المبادرة.',
  // Servers that predate `detail`.
  'POST_NEIGHBORHOOD_UNAVAILABLE':
      'الحي المختار لم يعد متاحاً. اختر الحي من القائمة مجدداً.',
  'POST_ANONYMOUS_UNAVAILABLE':
      'لم يقبل الخادم هذا الطلب المجهول. قد تكون نسخة الخادم أقدم من التطبيق.',
};

/// The server's safe refusal detail, e.g. `TITLE_REQUIRED`; null if absent.
String? refusalDetail(DioException error) {
  final body = error.response?.data;
  final detail = body is Map ? body['detail'] : null;
  return detail is String ? detail : null;
}

String? _refusalMessage(DioException error) {
  final body = error.response?.data;
  final code = body is Map ? body['code'] : null;
  return _refusalMessages[refusalDetail(error)] ?? _refusalMessages[code];
}

/// Maps transport failures to safe Arabic messages. Raw server codes/records
/// are never displayed and no failure is ever treated as success.
Failure mapDioException(DioException error) {
  if (error.requestOptions.extra['networkDuringRefresh'] == true) {
    return const NetworkFailure(
      'تعذر إكمال تجديد الجلسة بسبب انقطاع الشبكة. لم يتم حذف جلستك؛ أعد المحاولة.',
    );
  }
  switch (error.type) {
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.connectionError:
    case DioExceptionType.badCertificate:
    case DioExceptionType.transformTimeout:
      return const NetworkFailure();
    case DioExceptionType.cancel:
      return const NetworkFailure('تم إلغاء الطلب. لم يتم تنفيذ أي تغيير.');
    case DioExceptionType.badResponse:
    case DioExceptionType.unknown:
      break;
  }

  final status = error.response?.statusCode;
  switch (status) {
    case 400:
      return ServerFailure(
        _refusalMessage(error) ??
            'بيانات الطلب غير صالحة. راجع الحقول وأعد المحاولة.',
        detail: refusalDetail(error),
      );
    case 401:
      return const AuthFailure(
        'انتهت صلاحية الجلسة أو تم إلغاؤها. يرجى تسجيل الدخول مجدداً.',
      );
    case 403:
      return AuthFailure(
        _refusalMessages[refusalDetail(error)] ??
            'هذا الحساب غير مصرح له بهذا الإجراء حالياً.',
      );
    case 404:
      return const ServerFailure('العنصر غير متاح أو لم يعد مصرحاً بعرضه.');
    case 409:
      return ConflictFailure(
        _refusalMessage(error) ??
            'تغيّرت البيانات على الخادم. أعد تحميل الحالة قبل المحاولة مجدداً.',
        refusalDetail(error),
      );
    case 429:
      return const ServerFailure('محاولات كثيرة. يرجى الانتظار ثم إعادة المحاولة.');
    case 503:
      return const ServerFailure(
        'الخدمة غير متاحة مؤقتاً. لم يتم تأكيد نجاح العملية.',
      );
    default:
      return const ServerFailure(
        'تعذر إكمال الطلب. لم يتم تأكيد نجاح العملية.',
      );
  }
}

/// Shown when `POST /auth/login` is rejected with 401.
const String invalidCredentialsMessage = 'رقم الهاتف أو كلمة المرور غير صحيحة';

/// Login-specific mapping: a 401 on `POST /auth/login` means a wrong phone or
/// password, not an expired session (there is no session yet). The
/// session-expired text of [mapDioException] stays reserved for
/// authenticated requests.
Failure mapLoginDioException(DioException error) {
  if (error.requestOptions.extra['networkDuringRefresh'] != true &&
      error.response?.statusCode == 401) {
    return const AuthFailure(invalidCredentialsMessage);
  }
  return mapDioException(error);
}
