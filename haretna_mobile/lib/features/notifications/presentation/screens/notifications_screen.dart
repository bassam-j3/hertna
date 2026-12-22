import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../core/utils/display.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/notification_item.dart';
import '../controllers/notifications_controller.dart';
import '../../../../shared/widgets/back_navigation.dart';

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  IconData _iconFor(String type) {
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

  Color _colorFor(String type) {
    switch (type.toUpperCase()) {
      case 'SWAP_ACCEPTED':
      case 'SWAP_COMPLETED':
        return AppColors.success;
      case 'SWAP_REJECTED':
      case 'SWAP_CANCELLED':
        return AppColors.error;
      case 'DISPUTE':
      case 'CASE':
      case 'DECISION':
        return AppColors.urgent;
      default:
        return AppColors.primary;
    }
  }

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

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(),
        title: Row(
          children: [
            const Text('الإشعارات'),
            if (state.unreadCount > 0) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: AppColors.accent,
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
              itemBuilder: (context) => const [
                PopupMenuItem(
                  value: 'clear_all',
                  child: Row(
                    children: [
                      Icon(
                        Icons.delete_sweep_outlined,
                        color: AppColors.error,
                        size: 20,
                      ),
                      SizedBox(width: 8),
                      Text('مسح الإشعارات القابلة للحذف'),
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
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              color: AppColors.urgentHeroBg,
              child: const Text(
                'وضع غير متصل: لا يمكن تحميل الإشعارات أو تعديلها.',
                style: TextStyle(fontSize: 12),
              ),
            ),
          if (state.errorMessage != null)
            _Banner(
              color: AppColors.errorContainer,
              icon: Icons.error_outline,
              text: state.errorMessage!,
            ),
          if (state.noticeMessage != null)
            _Banner(
              color: AppColors.primarySurface,
              icon: Icons.info_outline,
              text: state.noticeMessage!,
            ),
          Expanded(
            child: state.isLoading && state.isEmpty
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    color: AppColors.primary,
                    onRefresh: controller.refresh,
                    child: state.isEmpty
                        ? const _EmptyView()                        : ListView.separated(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            itemCount: state.notifications.length,
                            separatorBuilder: (_, __) =>
                                const Divider(height: 1, indent: 70),
                            itemBuilder: (context, index) {
                              final item = state.notifications[index];
                              final color = _colorFor(item.type);
                              final text = item.localized;
                              // Explicit RTL so punctuation of server text
                              // lands at the Arabic sentence end.
                              return Directionality(
                                textDirection: TextDirection.rtl,
                                child: ListTile(
                                key: ValueKey(item.id),
                                tileColor: item.isRead
                                    ? null
                                    : AppColors.primarySurface.withValues(
                                        alpha: 0.55,
                                      ),
                                onTap: () => _open(context, ref, item),
                                leading: CircleAvatar(
                                  backgroundColor: color.withValues(alpha: 0.1),
                                  child: Icon(
                                    _iconFor(item.type),
                                    color: color,
                                    size: 21,
                                  ),
                                ),
                                title: Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        text.title,
                                        textDirection: TextDirection.rtl,
                                        textAlign: TextAlign.start,
                                        style: TextStyle(
                                          fontSize: 14,
                                          fontWeight: item.isRead
                                              ? FontWeight.w600
                                              : FontWeight.bold,
                                        ),
                                      ),
                                    ),
                                    if (!item.isRead)
                                      Container(
                                        width: 8,
                                        height: 8,
                                        decoration: const BoxDecoration(
                                          color: AppColors.primary,
                                          shape: BoxShape.circle,
                                        ),
                                      ),
                                  ],
                                ),
                                subtitle: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    if (text.message.isNotEmpty)
                                      Text(
                                        text.message,
                                        textDirection: TextDirection.rtl,
                                        textAlign: TextAlign.start,
                                        style: const TextStyle(
                                          fontSize: 12.5,
                                          height: 1.4,
                                        ),
                                      ),
                                    const SizedBox(height: 3),
                                    Text(
                                      relativeTime(item.createdAt),
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: AppColors.textMuted,
                                      ),
                                    ),
                                  ],
                                ),
                                trailing: PopupMenuButton<String>(
                                  enabled: !state.isActionLoading,
                                  onSelected: (value) {
                                    if (value == 'delete') {
                                      controller.deleteNotification(item.id);
                                    }
                                  },
                                  itemBuilder: (context) => const [
                                    PopupMenuItem(
                                      value: 'delete',
                                      child: Row(
                                        children: [
                                          Icon(
                                            Icons.delete_outline,
                                            size: 19,
                                            color: AppColors.error,
                                          ),
                                          SizedBox(width: 8),
                                          Text('حذف'),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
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
            style: FilledButton.styleFrom(backgroundColor: AppColors.error),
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

class _Banner extends StatelessWidget {
  final Color color;
  final IconData icon;
  final String text;

  const _Banner({
    required this.color,
    required this.icon,
    required this.text,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 17, color: AppColors.textSecondary),
          const SizedBox(width: 7),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(fontSize: 12, height: 1.4),
            ),
          ),
        ],
      ),
    );
  }
}

class _EmptyView extends StatelessWidget {
  const _EmptyView();

  @override
  Widget build(BuildContext context) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      children: const [
        SizedBox(height: 120),
        Icon(
          Icons.notifications_none_rounded,
          size: 60,
          color: AppColors.textMuted,
        ),
        SizedBox(height: 14),
        Text(
          'لا توجد إشعارات',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
        ),
        SizedBox(height: 6),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 40),
          child: Text(
            'تُنشأ الإشعارات فقط من أحداث حقيقية على الخادم. لا يوجد توليد إشعارات محلي.',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 12.5,
              height: 1.5,
              color: AppColors.textMuted,
            ),
          ),
        ),
      ],
    );
  }
}
