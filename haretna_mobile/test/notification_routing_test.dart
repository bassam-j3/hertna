import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/notifications/domain/entities/notification_item.dart';

NotificationItem _item(String? link) => NotificationItem(
      id: 'n1',
      title: 'إشعار',
      message: 'رسالة',
      type: 'SYSTEM',
      isRead: false,
      deepLink: link,
    );

void main() {
  group('NotificationItem.mobileRoute', () {
    test('maps participant exchange and dispute paths only', () {
      expect(_item('/exchanges/s1').mobileRoute, '/exchanges/s1');
      expect(_item('/disputes/d1').mobileRoute, '/disputes/d1');
      expect(_item('/disputes').mobileRoute, '/swaps');
      expect(_item('/account').mobileRoute, '/profile');
    });

    test('rejects web-only, admin and malformed paths', () {
      expect(_item('/initiatives/i1').mobileRoute, isNull);
      expect(_item('/admin/users').mobileRoute, isNull);
      expect(_item('/exchanges/').mobileRoute, isNull);
      expect(_item('/exchanges/s1/extra').mobileRoute, isNull);
      expect(_item('https://evil.example/exchanges/s1').mobileRoute, isNull);
      expect(_item(null).mobileRoute, isNull);
      expect(_item('  ').mobileRoute, isNull);
    });
  });
}
