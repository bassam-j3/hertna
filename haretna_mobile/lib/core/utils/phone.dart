const String _arabicIndicDigits = '٠١٢٣٤٥٦٧٨٩';
const String _persianDigits = '۰۱۲۳۴۵۶۷۸۹';

/// Normalizes a Syrian mobile number to the `+9639XXXXXXXX` form the backend
/// stores, before login.
///
/// * trims and removes spaces, dashes, dots and parentheses
///   (Arabic-Indic/Persian digits are converted to ASCII);
/// * `09XXXXXXXX` → `+9639XXXXXXXX`;
/// * `9639…` → `+9639…`; `009639…` → `+9639…`; `+9639…` is unchanged.
///
/// Anything else (another country code, too short) is returned cleaned but
/// otherwise untouched, so the server keeps the final say.
String normalizeSyrianPhone(String input) {
  final buffer = StringBuffer();
  for (final rune in input.trim().runes) {
    final char = String.fromCharCode(rune);
    final arabic = _arabicIndicDigits.indexOf(char);
    final persian = _persianDigits.indexOf(char);
    if (arabic >= 0) {
      buffer.write(arabic);
    } else if (persian >= 0) {
      buffer.write(persian);
    } else if (!RegExp(r'[\s\-().‎‏]').hasMatch(char)) {
      buffer.write(char);
    }
  }
  var phone = buffer.toString();

  if (phone.startsWith('00')) phone = '+${phone.substring(2)}';
  if (RegExp(r'^09\d{8}$').hasMatch(phone)) {
    return '+963${phone.substring(1)}';
  }
  if (RegExp(r'^9639\d{8}$').hasMatch(phone)) return '+$phone';
  return phone;
}
