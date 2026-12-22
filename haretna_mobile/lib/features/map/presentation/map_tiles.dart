import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Android applicationId, sent as the OSM tile User-Agent as required by the
/// OpenStreetMap tile usage policy.
const String mapUserAgentPackageName = 'com.example.haretna_mobile';

const String _osmTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

bool get _runningUnderFlutterTest {
  if (kIsWeb) return false;
  try {
    return Platform.environment.containsKey('FLUTTER_TEST');
  } catch (_) {
    return false;
  }
}

/// Base layers (tiles + attribution) drawn under every Haretna map.
///
/// Injectable so widget tests never hit the network: tests override it with
/// an empty list, and as a safety net it is also empty when running under
/// `flutter test`. Without tiles the map still draws its neighborhood markers
/// on a plain background.
final mapTileLayersProvider = Provider<List<Widget>>((ref) {
  if (_runningUnderFlutterTest) return const [];
  return [
    TileLayer(
      urlTemplate: _osmTileUrl,
      userAgentPackageName: mapUserAgentPackageName,
      maxNativeZoom: 19,
    ),
    SimpleAttributionLayer.singleLink(
      text: '© OpenStreetMap contributors',
      alignment: Alignment.bottomLeft,
    ),
  ];
});
