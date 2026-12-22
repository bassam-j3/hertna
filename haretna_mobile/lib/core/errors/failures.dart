abstract class Failure {
  final String message;
  const Failure(this.message);

  @override
  String toString() => message;
}

class ServerFailure extends Failure {
  final int? statusCode;

  /// The server's safe refusal detail, e.g. `NEIGHBORHOOD_INVALID`.
  final String? detail;
  const ServerFailure(super.message, {this.statusCode, this.detail});
}

class NetworkFailure extends Failure {
  const NetworkFailure([super.message = 'تعذر الاتصال بالشبكة. تأكد من تفعيل الإنترنت.']);
}

class AuthFailure extends Failure {
  const AuthFailure([super.message = 'بيانات الدخول غير صحيحة.']);
}

class ConflictFailure extends Failure {
  /// The server's safe refusal detail, e.g. `REQUEST_NOT_OPEN`.
  final String? detail;
  const ConflictFailure([
    super.message = 'تغيّرت البيانات على الخادم.',
    this.detail,
  ]);
}
