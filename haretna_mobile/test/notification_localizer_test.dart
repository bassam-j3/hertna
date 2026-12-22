import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/notifications/domain/entities/notification_item.dart';
import 'package:haretna_mobile/features/notifications/domain/notification_localizer.dart';
import 'package:haretna_mobile/features/notifications/presentation/screens/notifications_screen.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

LocalizedNotification _l(String type, String title, String message) =>
    localizeNotification(type: type, title: title, message: message);

final RegExp _latin = RegExp('[A-Za-z]');

void main() {
  setUpAll(configureTestFonts);

  group('localizeNotification', () {
    test('translates the legacy outbox template seen on staging', () {
      final text =
          _l('REQUEST', 'New application', 'A helper applied to your request.');
      expect(text.title, 'طلب مساعدة جديد');
      expect(text.message, 'تقدّم أحد الجيران للمساعدة في طلبك.');
    });

    test('translates every legacy English template to Arabic', () {
      const legacy = <(String, String, String)>[
        (
          'SYSTEM',
          'Exchange terms proposed',
          'Terms were proposed for an exchange you participate in.'
        ),
        (
          'APPROVAL',
          'Application accepted',
          'An exchange application was accepted.'
        ),
        (
          'SYSTEM',
          'Terms acknowledged',
          'Exchange terms were acknowledged by a participant.'
        ),
        (
          'SYSTEM',
          'Handover reported',
          'A handover was reported for an exchange you participate in.'
        ),
        (
          'SYSTEM',
          'Fulfillment reported',
          'A fulfillment statement was recorded for an exchange you participate in.'
        ),
        (
          'SYSTEM',
          'Application withdrawn',
          'A helper withdrew an application.'
        ),
        ('SYSTEM', 'Application declined', 'An application was declined.'),
        (
          'SYSTEM',
          'Exchange cancelled',
          'An exchange you participate in was cancelled.'
        ),
        (
          'SYSTEM',
          'Application not selected',
          'Another helper was selected for this request. There is no penalty and no completed-help credit.'
        ),
        (
          'SYSTEM',
          'Contact shared',
          'Your counterpart shared information with you for this exchange.'
        ),
        (
          'SYSTEM',
          'Shared contact withdrawn',
          'Your counterpart withdrew shared information for this exchange.'
        ),
        (
          'URGENT',
          'Loan return due within one day',
          'A loan return deadline is less than one day away.'
        ),
        (
          'URGENT',
          'Loan return due today',
          'A loan return deadline has been reached.'
        ),
        (
          'URGENT',
          'Loan return overdue',
          'A loan return is overdue. No penalty, cancellation or completion was applied automatically.'
        ),
        (
          'SYSTEM',
          'Exchange update',
          'An exchange you participate in was updated.'
        ),
        (
          'SYSTEM',
          'Dispute decision notice',
          'A dispute decision is available for review.'
        ),
      ];
      for (final (type, title, message) in legacy) {
        final text = _l(type, title, message);
        expect(containsArabic(text.title), isTrue, reason: title);
        expect(containsArabic(text.message), isTrue, reason: message);
        expect(_latin.hasMatch(text.title), isFalse, reason: title);
        expect(_latin.hasMatch(text.message), isFalse, reason: message);
      }
      expect(
        _l('SYSTEM', 'Dispute decision notice',
                'A dispute decision is available for review.')
            .title,
        'إشعار بقرار النزاع',
      );
    });

    test('initiative cancellation keeps the (Arabic) reason', () {
      final text = _l(
        'SYSTEM',
        'Initiative cancelled',
        'Initiative cancelled: تأجيل بسبب الطقس',
      );
      expect(text.title, 'أُلغيت المبادرة');
      expect(text.message, 'أُلغيت المبادرة: تأجيل بسبب الطقس');
    });

    test('Arabic rows are shown as is', () {
      final text = _l('REQUEST', 'طلب مساعدة جديد', 'تقدّم جار للمساعدة.');
      expect(text.title, 'طلب مساعدة جديد');
      expect(text.message, 'تقدّم جار للمساعدة.');
    });

    test('matching tolerates case, spacing and a missing period', () {
      final text = _l('REQUEST', '  new   APPLICATION ',
          'a helper applied to your request');
      expect(text.title, 'طلب مساعدة جديد');
      expect(text.message, 'تقدّم أحد الجيران للمساعدة في طلبك.');
    });

    test('unknown English falls back to Arabic by notification type', () {
      expect(_l('URGENT', 'Something new', 'Unknown body').title, 'تنبيه عاجل');
      expect(_l('APPROVAL', 'Something', 'Body').title, 'تمت الموافقة');
      expect(_l('REQUEST', 'Something', 'Body').title, 'تحديث على طلبك');
      final system = _l('SYSTEM', 'Something', 'Body');
      expect(system.title, 'إشعار من حارتنا');
      expect(_latin.hasMatch(system.message), isFalse);
    });

    test('NotificationItem exposes the localized text', () {
      const item = NotificationItem(
        id: 'n1',
        title: 'Exchange cancelled',
        message: 'An exchange you participate in was cancelled.',
        type: 'SYSTEM',
        isRead: false,
      );
      expect(item.localized.title, 'أُلغي التبادل');
    });
  });

  testWidgets('notifications screen renders Arabic RTL text for legacy rows',
      (tester) async {
    useTallSurface(tester);
    await tester.pumpWidget(
      testApp(
        child: const NotificationsScreen(),
        overrides: [
          authOverride(),
          notificationsRepositoryProvider.overrideWithValue(
            FakeNotificationsRepository(
              items: const [
                NotificationItem(
                  id: 'a',
                  title: 'New application',
                  message: 'A helper applied to your request.',
                  type: 'REQUEST',
                  isRead: false,
                ),
              ],
            ),
          ),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('New application'), findsNothing);
    expect(find.text('A helper applied to your request.'), findsNothing);
    expect(find.text('طلب مساعدة جديد'), findsOneWidget);
    final body = tester.widget<Text>(
      find.text('تقدّم أحد الجيران للمساعدة في طلبك.'),
    );
    expect(body.textDirection, TextDirection.rtl);
    expect(
      Directionality.of(tester.element(find.text('طلب مساعدة جديد'))),
      TextDirection.rtl,
    );
  });
}
