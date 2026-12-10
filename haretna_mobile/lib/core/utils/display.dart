import '../constants/api_endpoints.dart';

/// Resolves a server-relative media path against the API origin.
///
/// Returns null for empty values so widgets never request an invented image.
String? resolveMediaUrl(String? value) {
  final raw = value?.trim();
  if (raw == null || raw.isEmpty) return null;
  final uri = Uri.tryParse(raw);
  if (uri != null && (uri.scheme == 'http' || uri.scheme == 'https')) {
    return raw;
  }
  final base = Uri.tryParse(ApiEndpoints.baseUrl);
  if (base == null) return null;
  final path = raw.startsWith('/') ? raw : '/$raw';
  return base.replace(path: path, query: null, fragment: null).toString();
}

String twoDigits(int value) => value.toString().padLeft(2, '0');

String formatDate(DateTime? value) {
  if (value == null) return '—';
  final local = value.toLocal();
  return '${local.year}/${twoDigits(local.month)}/${twoDigits(local.day)}';
}

String formatDateTime(DateTime? value) {
  if (value == null) return '—';
  final local = value.toLocal();
  return '${formatDate(local)} • ${twoDigits(local.hour)}:${twoDigits(local.minute)}';
}

String relativeTime(DateTime? value) {
  if (value == null) return '—';
  final difference = DateTime.now().difference(value.toLocal());
  if (difference.isNegative) return formatDateTime(value);
  if (difference.inMinutes < 1) return 'الآن';
  if (difference.inHours < 1) return 'منذ ${difference.inMinutes} دقيقة';
  if (difference.inDays < 1) return 'منذ ${difference.inHours} ساعة';
  if (difference.inDays < 7) return 'منذ ${difference.inDays} يوم';
  return formatDate(value);
}

String ratingText(double? average, int count) {
  if (count <= 0 || average == null) return 'لا تقييمات موثّقة بعد';
  return '${average.toStringAsFixed(1)} من ٥ • $count تقييم';
}
