import 'package:dio/dio.dart';

import '../errors/failures.dart';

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
      return const ServerFailure('بيانات الطلب غير صالحة. راجع الحقول وأعد المحاولة.');
    case 401:
      return const AuthFailure(
        'انتهت صلاحية الجلسة أو تم إلغاؤها. يرجى تسجيل الدخول مجدداً.',
      );
    case 403:
      return const AuthFailure(
        'هذا الحساب غير مصرح له بهذا الإجراء حالياً.',
      );
    case 404:
      return const ServerFailure('العنصر غير متاح أو لم يعد مصرحاً بعرضه.');
    case 409:
      return const ConflictFailure(
        'تغيّرت البيانات على الخادم. أعد تحميل الحالة قبل المحاولة مجدداً.',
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
