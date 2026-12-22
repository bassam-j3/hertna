import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/constants/api_endpoints.dart';

void main() {
  const fallback = 'http://10.0.2.2:3000/api';

  group('resolveApiBaseUrl in release builds', () {
    String release(String configured) => resolveApiBaseUrl(
          configured: configured,
          isRelease: true,
          developmentFallback: fallback,
        );

    test('accepts an absolute https URL', () {
      expect(
        release('https://api.example.org/api'),
        'https://api.example.org/api',
      );
    });

    test('fails closed when API_URL is unset or blank', () {
      expect(() => release(''), throwsA(isA<ApiUrlConfigurationError>()));
      expect(() => release('   '), throwsA(isA<ApiUrlConfigurationError>()));
    });

    test('rejects cleartext, localhost-style and malformed URLs', () {
      for (final value in const [
        'http://api.example.org/api',
        'http://localhost:3000/api',
        'http://10.0.2.2:3000/api',
        'HTTPS-ish://api.example.org',
        'api.example.org/api',
        'https:///api',
      ]) {
        expect(
          () => release(value),
          throwsA(isA<ApiUrlConfigurationError>()),
          reason: value,
        );
      }
    });
  });

  group('resolveApiBaseUrl in debug/test builds', () {
    String debug(String configured) => resolveApiBaseUrl(
          configured: configured,
          isRelease: false,
          developmentFallback: fallback,
        );

    test('uses the development fallback when unset', () {
      expect(debug(''), fallback);
    });

    test('uses a configured URL, including local http', () {
      expect(debug('http://192.168.1.5:3000/api'), 'http://192.168.1.5:3000/api');
    });
  });

  test('test builds have a usable base URL and no configuration error', () {
    expect(ApiEndpoints.configurationError, isNull);
    expect(ApiEndpoints.baseUrl, isNotEmpty);
  });
}
