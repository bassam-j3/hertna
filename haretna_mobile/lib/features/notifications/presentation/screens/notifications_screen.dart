import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/utils/display.dart';
import '../../../../shared/widgets/back_navigation.dart';
import '../../../../shared/widgets/haretna_notice.dart';
import '../../../../shared/widgets/haretna_pill.dart';
import '../../../../shared/widgets/haretna_state_view.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/notification_item.dart';
import '../controllers/notifications_controller.dart';

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  Future<void> _open(
    BuildContext context,
    WidgetRef ref,
    NotificationItem item,
  ) async {
    final controller = ref.read(notificationsControllerProvider.notifier);
    if (!item.isRead) {
      await controller.markAsRead(item.id);
    }
    if (!context.mounted) return;
    final route = item.mobileRoute;
    if (route == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('هذا الإشعار لا يملك وجهة متاحة داخل تطبيق الهاتف.'),
        ),
      );
      return;
    }
    if (route == '/swaps' || route == '/profile') {
      context.go(route);
    } else {
      context.push(route);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(notificationsControllerProvider);
    final controller = ref.read(notificationsControllerProvider.notifier);
    final auth = ref.watch(authControllerProvider);
    final c = context.haretna;

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(),
        title: Row(
          children: [
            const Flexible(
              child: Text('الإشعارات', overflow: TextOverflow.ellipsis),
            ),
            if (state.unreadCount > 0) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: c.accent,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  '${state.unreadCount}',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ],
          ],
        ),
        actions: [
          if (state.unreadCount > 0)
            TextButton(
              onPressed: state.isActionLoading
                  ? null
                  : () => controller.markAllAsRead(),
              child: const Text('قراءة الكل'),
            ),
          if (state.notifications.isNotEmpty)
            PopupMenuButton<String>(
              onSelected: (value) {
                if (value == 'clear_all') {
                  _confirmClearAll(context, controller);
                }
              },
              itemBuilder: (context) => [
                PopupMenuItem(
                  value: 'clear_all',
                  child: Row(
                    children: [
                      Icon(
                        Icons.delete_sweep_outlined,
                        color: context.haretna.error,
                        size: 20,
                      ),
                      const SizedBox(width: 8),
                      const Text('مسح الإشعارات القابلة للحذف'),
                    ],
                  ),
                ),
              ],
            ),
        ],
      ),
      body: Column(
        children: [
          if (auth.isOffline)
            const HaretnaNotice(
              icon: Icons.wifi_off_rounded,
              tone: HaretnaTone.urgent,
              margin: EdgeInsets.fromLTRB(16, 10, 16, 0),
              text: 'وضع غير متصل: لا يمكن تحميل الإشعارات أو تعديلها.',
            ),
          if (state.errorMessage != null)
            HaretnaNotice(
              icon: Icons.error_outline,
              tone: HaretnaTone.error,
              margin: const EdgeInsets.fromLTRB(16, 10, 16, 0),
              text: state.errorMessage!,
            ),
          if (state.noticeMessage != null)
            HaretnaNotice(
              icon: Icons.info_outline,
              tone: HaretnaTone.primary,
              margin: const EdgeInsets.fromLTRB(16, 10, 16, 0),
              text: state.noticeMessage!,
            ),
          Expanded(
            child: state.isLoading && state.isEmpty
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    color: c.primary,
                    onRefresh: controller.refresh,
                    child: state.isEmpty
                        ? const HaretnaStateView(
                            icon: Icons.notifications_none_rounded,
                            title: 'لا توجد إشعارات',
                            message:
                                'تُنشأ الإشعارات فقط من أحداث حقيقية على الخادم. لا يوجد توليد إشعارات محلي.',
                          )
                        : ListView.separated(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                            itemCount: state.notifications.length,
                            separatorBuilder: (_, __) =>
                                const SizedBox(height: 8),
                            itemBuilder: (context, index) {
                              final item = state.notifications[index];
                              // Explicit RTL so punctuation of server text
                              // lands at the Arabic sentence end.
                              return Directionality(
                                textDirection: TextDirection.rtl,
                                child: _NotificationTile(
                                  key: ValueKey(item.id),
                                  item: item,
                                  actionsEnabled: !state.isActionLoading,
                                  onTap: () => _open(context, ref, item),
                                  onDelete: () =>
                                      controller.deleteNotification(item.id),
                                ),
                              );
                            },
                          ),
                  ),
          ),
        ],
      ),
    );
  }

  void _confirmClearAll(
    BuildContext context,
    NotificationsController controller,
  ) {
    showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('مسح الإشعارات'),
        content: const Text(
          'سيُطلب من الخادم حذف الإشعارات القابلة للحذف. الإشعارات التي توثّق إشعاراً مسلّماً تبقى محفوظة كما ينص العقد.',
          style: TextStyle(height: 1.5),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: dialogContext.haretna.error,
            ),
            onPressed: () {
              Navigator.of(dialogContext).pop();
              controller.clearAll();
            },
            child: const Text('متابعة'),
          ),
        ],
      ),
    );
  }
}

/// One notification row: tinted icon disc, localized title/message, relative
/// time, unread dot and a per-item delete menu. Unread rows sit on the green
/// tint surface.
class _NotificationTile extends StatelessWidget {
  final NotificationItem item;
  final bool actionsEnabled;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  const _NotificationTile({
    super.key,
    required this.item,
    required this.actionsEnabled,
    required this.onTap,
    required this.onDelete,
  });

  static IconData _iconFor(String type) {
    switch (type.toUpperCase()) {
      case 'SWAP_REQUEST':
      case 'SWAP_APPLICATION_CREATED':
        return Icons.handshake_outlined;
      case 'SWAP_ACCEPTED':
        return Icons.check_circle_outline;
      case 'SWAP_REJECTED':
      case 'SWAP_CANCELLED':
        return Icons.cancel_outlined;
      case 'SWAP_COMPLETED':
        return Icons.task_alt_rounded;
      case 'DISPUTE':
      case 'CASE':
      case 'DECISION':
        return Icons.gavel_outlined;
      default:
        return Icons.notifications_outlined;
    }
  }

  static Color _colorFor(HaretnaColors c, String type) {
    switch (type.toUpperCase()) {
      case 'SWAP_ACCEPTED':
      case 'SWAP_COMPLETED':
        return c.success;
      case 'SWAP_REJECTED':
      case 'SWAP_CANCELLED':
        return c.error;
      case 'DISPUTE':
      case 'CASE':
      case 'DECISION':
        return c.accent;
      default:
        return c.primary;
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final color = _colorFor(c, item.type);
    final text = item.localized;
    final radius = BorderRadius.circular(14);
    return Material(
      color: item.isRead ? c.card : c.primarySurface,
      shape: RoundedRectangleBorder(
        borderRadius: radius,
        side: BorderSide(
          color: item.isRead
              ? (context.isDarkMode
                  ? c.border
                  : c.border.withValues(alpha: 0.5))
              : c.primary.withValues(alpha: 0.25),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(14, 12, 4, 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.12),
                  shape: BoxShape.circle,
                ),
                child: Icon(_iconFor(item.type), color: color, size: 21),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            text.title,
                            textDirection: TextDirection.rtl,
                            textAlign: TextAlign.start,
                            style: TextStyle(
                              fontSize: 14.5,
                              height: 1.4,
                              color: c.textPrimary,
                              fontWeight: item.isRead
                                  ? FontWeight.w600
                                  : FontWeight.bold,
                            ),
                          ),
                        ),
                        if (!item.isRead)
                          Container(
                            key: const Key('notification_unread_dot'),
                            width: 8,
                            height: 8,
                            margin: const EdgeInsetsDirectional.only(start: 6),
                            decoration: BoxDecoration(
                              color: c.accent,
                              shape: BoxShape.circle,
                            ),
                          ),
                      ],
                    ),
                    if (text.message.isNotEmpty) ...[
                      const SizedBox(height: 3),
                      Text(
                        text.message,
                        textDirection: TextDirection.rtl,
                        textAlign: TextAlign.start,
                        style: TextStyle(
                          fontSize: 13,
                          height: 1.5,
                          color: c.textSecondary,
                        ),
                      ),
                    ],
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        Icon(Icons.schedule_rounded,
                            size: 13, color: c.textMuted),
                        const SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            relativeTime(item.createdAt),
                            style:
                                TextStyle(fontSize: 11.5, color: c.textMuted),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              PopupMenuButton<String>(
                enabled: actionsEnabled,
                tooltip: 'خيارات',
                icon: Icon(Icons.more_vert_rounded, color: c.textMuted),
                onSelected: (value) {
                  if (value == 'delete') onDelete();
                },
                itemBuilder: (context) => [
                  PopupMenuItem(
                    value: 'delete',
                    child: Row(
                      children: [
                        Icon(
                          Icons.delete_outline,
                          size: 19,
                          color: context.haretna.error,
                        ),
                        const SizedBox(width: 8),
                        const Text('حذف'),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
