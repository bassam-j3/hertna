/// Renders server notifications in natural Arabic.
///
/// New backend rows are written in Arabic and are shown untouched. Legacy rows
/// in the live database were written from English templates
/// (`outbox-delivery.service.ts`, the dispute decision notice and the
/// initiative cancellation notice); those are matched by their exact English
/// title/message and translated here. Any other English text falls back to a
/// neutral Arabic notice chosen by the stored notification `type`
/// (`REQUEST` / `APPROVAL` / `URGENT` / `SYSTEM`), so raw English is never
/// displayed.
class LocalizedNotification {
  final String title;
  final String message;

  const LocalizedNotification({required this.title, required this.message});
}

class _Template {
  final String englishTitle;
  final String englishMessage;
  final String title;
  final String message;

  const _Template(
      this.englishTitle, this.englishMessage, this.title, this.message);
}

const List<_Template> _templates = [
  _Template(
    'New application',
    'A helper applied to your request.',
    'طلب مساعدة جديد',
    'تقدّم أحد الجيران للمساعدة في طلبك.',
  ),
  _Template(
    'Exchange terms proposed',
    'Terms were proposed for an exchange you participate in.',
    'شروط تبادل مقترحة',
    'قُدّمت شروط لتبادل تشارك فيه.',
  ),
  _Template(
    'Application accepted',
    'An exchange application was accepted.',
    'قُبل عرض المساعدة',
    'قُبل عرض المساعدة في أحد تبادلاتك.',
  ),
  _Template(
    'Terms acknowledged',
    'Exchange terms were acknowledged by a participant.',
    'إقرار الشروط',
    'أقرّ أحد الطرفين بشروط التبادل.',
  ),
  _Template(
    'Handover reported',
    'A handover was reported for an exchange you participate in.',
    'تأكيد التسليم',
    'سُجّل تأكيد تسليم في تبادل تشارك فيه.',
  ),
  _Template(
    'Fulfillment reported',
    'A fulfillment statement was recorded for an exchange you participate in.',
    'تأكيد الإنجاز',
    'سُجّل تأكيد إنجاز في تبادل تشارك فيه.',
  ),
  _Template(
    'Application withdrawn',
    'A helper withdrew an application.',
    'سحب عرض المساعدة',
    'سحب أحد المساعدين عرضه.',
  ),
  _Template(
    'Application declined',
    'An application was declined.',
    'رُفض عرض المساعدة',
    'رُفض أحد عروض المساعدة.',
  ),
  _Template(
    'Exchange cancelled',
    'An exchange you participate in was cancelled.',
    'أُلغي التبادل',
    'أُلغي تبادل تشارك فيه.',
  ),
  _Template(
    'Application not selected',
    'Another helper was selected for this request. There is no penalty and no completed-help credit.',
    'لم يُختر عرضك',
    'اختير مساعد آخر لهذا الطلب. لا توجد أي عقوبة ولا يُحتسب إنجاز مساعدة.',
  ),
  _Template(
    'Contact shared',
    'Your counterpart shared information with you for this exchange.',
    'مشاركة معلومات',
    'شارك الطرف الآخر معلومات معك لهذا التبادل.',
  ),
  _Template(
    'Shared contact withdrawn',
    'Your counterpart withdrew shared information for this exchange.',
    'سحب المعلومات المشاركة',
    'سحب الطرف الآخر المعلومات التي شاركها لهذا التبادل.',
  ),
  _Template(
    'Loan return due within one day',
    'A loan return deadline is less than one day away.',
    'موعد الإرجاع خلال يوم',
    'يحين موعد إرجاع الإعارة خلال أقل من يوم.',
  ),
  _Template(
    'Loan return due today',
    'A loan return deadline has been reached.',
    'موعد الإرجاع اليوم',
    'حان موعد إرجاع الإعارة.',
  ),
  _Template(
    'Loan return overdue',
    'A loan return is overdue. No penalty, cancellation or completion was applied automatically.',
    'تأخّر إرجاع الإعارة',
    'تأخّر إرجاع الإعارة. لم تُطبَّق أي عقوبة أو إلغاء أو إكمال تلقائياً.',
  ),
  _Template(
    'Exchange update',
    'An exchange you participate in was updated.',
    'تحديث على التبادل',
    'طرأ تحديث على تبادل تشارك فيه.',
  ),
  _Template(
    'Dispute decision notice',
    'A dispute decision is available for review.',
    'إشعار بقرار النزاع',
    'صدر قرار في النزاع وهو متاح للمراجعة.',
  ),
];

const String _initiativeCancelledTitle = 'initiative cancelled';
const String _initiativeCancelledPrefix = 'initiative cancelled:';

final RegExp _arabicLetters = RegExp(r'[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]');
final RegExp _latinLetters = RegExp(r'[A-Za-z]');

/// True when [text] contains Arabic script (already localized).
bool containsArabic(String text) => _arabicLetters.hasMatch(text);

String _normalize(String text) => text
    .trim()
    .toLowerCase()
    .replaceAll(RegExp(r'\s+'), ' ')
    .replaceAll(RegExp(r'[.!]+$'), '');

_Template? _byTitle(String title) {
  final key = _normalize(title);
  for (final template in _templates) {
    if (_normalize(template.englishTitle) == key) return template;
  }
  return null;
}

_Template? _byMessage(String message) {
  final key = _normalize(message);
  for (final template in _templates) {
    if (_normalize(template.englishMessage) == key) return template;
  }
  return null;
}

LocalizedNotification _typeFallback(String type) {
  switch (type.trim().toUpperCase()) {
    case 'REQUEST':
      return const LocalizedNotification(
        title: 'تحديث على طلبك',
        message: 'لديك تحديث جديد على أحد طلباتك.',
      );
    case 'APPROVAL':
      return const LocalizedNotification(
        title: 'تمت الموافقة',
        message: 'تمت الموافقة على أحد عروضك أو طلباتك.',
      );
    case 'URGENT':
      return const LocalizedNotification(
        title: 'تنبيه عاجل',
        message: 'لديك تنبيه عاجل يتعلق بأحد تبادلاتك.',
      );
    default:
      return const LocalizedNotification(
        title: 'إشعار من حارتنا',
        message: 'لديك تحديث جديد في حارتنا.',
      );
  }
}

/// Arabic title and message for a stored notification.
LocalizedNotification localizeNotification({
  required String type,
  required String title,
  required String message,
}) {
  final cleanTitle = title.trim();
  final cleanMessage = message.trim();

  // Initiative cancellation embeds a free-text reason after a fixed prefix.
  String? initiativeMessage;
  if (_normalize(cleanMessage).startsWith(_initiativeCancelledPrefix)) {
    final reason =
        cleanMessage.substring(_initiativeCancelledPrefix.length).trim();
    initiativeMessage =
        reason.isEmpty ? 'أُلغيت المبادرة.' : 'أُلغيت المبادرة: $reason';
  }

  final template = _byTitle(cleanTitle) ?? _byMessage(cleanMessage);
  final fallback = _typeFallback(type);

  String localizedTitle;
  if (cleanTitle.isEmpty || containsArabic(cleanTitle)) {
    localizedTitle = cleanTitle;
  } else if (_normalize(cleanTitle) == _initiativeCancelledTitle) {
    localizedTitle = 'أُلغيت المبادرة';
  } else if (template != null) {
    localizedTitle = template.title;
  } else if (_latinLetters.hasMatch(cleanTitle)) {
    localizedTitle = fallback.title;
  } else {
    localizedTitle = cleanTitle;
  }

  String localizedMessage;
  if (initiativeMessage != null) {
    localizedMessage = initiativeMessage;
  } else if (cleanMessage.isEmpty || containsArabic(cleanMessage)) {
    localizedMessage = cleanMessage;
  } else if (_byMessage(cleanMessage) != null) {
    localizedMessage = _byMessage(cleanMessage)!.message;
  } else if (template != null) {
    localizedMessage = template.message;
  } else if (_latinLetters.hasMatch(cleanMessage)) {
    localizedMessage = fallback.message;
  } else {
    localizedMessage = cleanMessage;
  }

  return LocalizedNotification(
    title: localizedTitle.isEmpty ? 'إشعار' : localizedTitle,
    message: localizedMessage,
  );
}
