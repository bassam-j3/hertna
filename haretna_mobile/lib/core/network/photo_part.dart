import 'dart:io';

import 'package:dio/dio.dart';

import '../errors/failures.dart';

/// Upload limit enforced by the server's image pipe.
const int maxPhotoBytes = 5 * 1024 * 1024;

/// The image type the server accepts for these leading bytes, or null.
String? detectPhotoSubtype(List<int> bytes) {
  bool at(int offset, List<int> signature) =>
      bytes.length >= offset + signature.length &&
      Iterable<int>.generate(signature.length)
          .every((i) => bytes[offset + i] == signature[i]);
  if (at(0, const [0xFF, 0xD8, 0xFF])) return 'jpeg';
  if (at(0, const [0x89, 0x50, 0x4E, 0x47])) return 'png';
  if (at(0, const [0x52, 0x49, 0x46, 0x46]) &&
      at(8, const [0x57, 0x45, 0x42, 0x50])) {
    return 'webp';
  }
  return null;
}

/// Builds the multipart photo with the type taken from its content.
///
/// The server compares the declared type with the content, and a name is not
/// reliable: galleries hand out PNG data named `.jpg`, which was refused as an
/// invalid request. The original file name is not sent; it can be personal.
Future<MultipartFile> photoPart(String filePath) async {
  final file = File(filePath);
  if (await file.length() > maxPhotoBytes) {
    throw const ServerFailure(photoTooLargeMessage);
  }
  final header = await file
      .openRead(0, 12)
      .fold<List<int>>(<int>[], (all, chunk) => all..addAll(chunk));
  final subtype = detectPhotoSubtype(header);
  if (subtype == null) throw const ServerFailure(photoTypeMessage);
  return MultipartFile.fromFile(
    filePath,
    filename: 'photo.${subtype == 'jpeg' ? 'jpg' : subtype}',
    contentType: DioMediaType('image', subtype),
  );
}

const String photoTypeMessage =
    'صيغة الصورة غير مدعومة. اختر صورة JPG أو PNG أو WebP.';
const String photoTooLargeMessage =
    'حجم الصورة أكبر من 5 ميغابايت. اختر صورة أصغر.';
