import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Incremented after login, logout, account switch or server session
/// rejection. User-scoped controllers listen and discard every cached
/// identity, request, exchange, notification and disclosure value.
final sessionEpochProvider = StateProvider<int>((ref) => 0);
