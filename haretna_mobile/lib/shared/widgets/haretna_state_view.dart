import 'package:flutter/material.dart';

import '../../core/theme/haretna_colors.dart';

/// Centered empty / error state: tinted icon disc, title, message and an
/// optional outlined action.
///
/// Always built as an [AlwaysScrollableScrollPhysics] list so it can sit
/// directly inside a [RefreshIndicator] (pull-to-refresh keeps working on an
/// empty or failed screen).
class HaretnaStateView extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? message;
  final String? actionLabel;
  final IconData? actionIcon;
  final VoidCallback? onAction;
  final Key? actionKey;

  /// Error states tint the icon with the error colour.
  final bool isError;

  const HaretnaStateView({
    super.key,
    required this.icon,
    required this.title,
    this.message,
    this.actionLabel,
    this.actionIcon,
    this.onAction,
    this.actionKey,
    this.isError = false,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final tint = isError ? c.error : c.primary;
    final disc = isError ? c.errorContainer : c.primarySurface;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(32, 64, 32, 32),
      children: [
        Center(
          child: Container(
            width: 88,
            height: 88,
            decoration: BoxDecoration(color: disc, shape: BoxShape.circle),
            child: Icon(icon, size: 40, color: tint),
          ),
        ),
        const SizedBox(height: 20),
        Text(
          title,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.bold,
            height: 1.4,
            color: c.textPrimary,
          ),
        ),
        if (message != null) ...[
          const SizedBox(height: 8),
          Text(
            message!,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13.5,
              height: 1.6,
              color: c.textSecondary,
            ),
          ),
        ],
        if (actionLabel != null && onAction != null) ...[
          const SizedBox(height: 20),
          Center(
            child: OutlinedButton.icon(
              key: actionKey,
              onPressed: onAction,
              icon: Icon(actionIcon ?? Icons.refresh_rounded, size: 18),
              label: Text(actionLabel!),
            ),
          ),
        ],
      ],
    );
  }
}
