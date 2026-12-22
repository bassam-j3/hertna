import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../core/utils/display.dart';
import '../../domain/entities/auth_session.dart';
import '../controllers/auth_controller.dart';
import '../../../../shared/widgets/back_navigation.dart';

class SessionsScreen extends ConsumerStatefulWidget {
  const SessionsScreen({super.key});

  @override
  ConsumerState<SessionsScreen> createState() => _SessionsScreenState();
}

class _SessionsScreenState extends ConsumerState<SessionsScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(authControllerProvider.notifier).loadSessions();
    });
  }

  Future<void> _logoutCurrent() async {
    await ref.read(authControllerProvider.notifier).logout();
    if (mounted) context.go('/login');
  }

  Future<void> _logoutAll() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('إنهاء كل الجلسات'),
        content: const Text(
          'سيتم إلغاء جلسات تطبيق الجوال والحاسوب المرتبطة بحسابك، ثم مسح جلسة هذا الجهاز. هل تريد المتابعة؟',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('إنهاء الكل'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await ref.read(authControllerProvider.notifier).logoutAll();
    if (mounted) context.go('/login');
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);
    return Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(),
        title: const Text('الجلسات والأمان'),
        actions: [
          IconButton(
            tooltip: 'تحديث الجلسات',
            onPressed: state.sessionsLoading
                ? null
                : () =>
                    ref.read(authControllerProvider.notifier).loadSessions(),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () =>
            ref.read(authControllerProvider.notifier).loadSessions(),
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: AppColors.surfaceLow,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.border),
              ),
              child: const Text(
                'الجلسات محمية برموز وصول قصيرة العمر ويُجدَّد الرمز مرة واحدة فقط. عند تسجيل الخروج أو رفض الخادم للجلسة تُمسح كل البيانات المحلية المرتبطة بالحساب.',
                style: TextStyle(fontSize: 13, height: 1.6, color: AppColors.textSecondary),
              ),
            ),
            const SizedBox(height: 12),
            if (state.isOffline)
              const _OfflineNotice()
            else if (state.sessionsError != null)
              _ErrorNotice(
                text: state.sessionsError!,
                onRetry: () =>
                    ref.read(authControllerProvider.notifier).loadSessions(),
              ),
            if (state.sessionsLoading)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (state.sessions.isEmpty && state.sessionsError == null)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(
                  child: Text('لا توجد جلسات معروضة من الخادم.'),
                ),
              )
            else
              ...state.sessions.map(_sessionCard),
            const SizedBox(height: 18),
            OutlinedButton.icon(
              onPressed: state.isSubmitting ? null : _logoutCurrent,
              icon: const Icon(Icons.logout_rounded),
              label: const Text('تسجيل الخروج من هذا الجهاز'),
            ),
            const SizedBox(height: 10),
            ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.error,
                foregroundColor: Colors.white,
              ),
              onPressed: state.isSubmitting ? null : _logoutAll,
              icon: const Icon(Icons.gpp_bad_outlined),
              label: const Text('إنهاء جميع الجلسات'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _sessionCard(SessionInfo session) {
    final status = session.revokedAt != null
        ? 'ملغاة'
        : session.active
            ? 'نشطة'
            : 'منتهية';
    final color = session.revokedAt != null
        ? AppColors.error
        : session.active
            ? AppColors.success
            : AppColors.textMuted;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  session.clientClass == 'mobile'
                      ? Icons.phone_android_rounded
                      : Icons.devices_other_rounded,
                  color: AppColors.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    session.clientClass == 'mobile'
                        ? 'تطبيق الجوال'
                        : session.clientClass == 'web'
                            ? 'متصفح الويب'
                            : 'عميل غير معروف',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
                if (session.current)
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: AppColors.primarySurface,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: const Text(
                      'هذه الجلسة',
                      style: TextStyle(fontSize: 11, color: AppColors.primary),
                    ),
                  ),
                const SizedBox(width: 6),
                Text(
                  status,
                  style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.bold),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'بدء: ${formatDateTime(session.authenticatedAt)}',
              style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
            ),
            Text(
              'آخر نشاط: ${formatDateTime(session.lastSeenAt)}',
              style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
            ),
            Text(
              'انتهاء أقصى: ${formatDateTime(session.absoluteExpiresAt)}',
              style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
            ),
            if (session.revocationReason != null)
              Text(
                'سبب الإلغاء: ${session.revocationReason}',
                style: const TextStyle(fontSize: 11, color: AppColors.textMuted),
              ),
          ],
        ),
      ),
    );
  }
}

class _OfflineNotice extends StatelessWidget {
  const _OfflineNotice();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.urgentCardBg,
        borderRadius: BorderRadius.circular(10),
      ),
      child: const Text(
        'لا يمكن عرض الجلسات أو إدارتها دون اتصال. البيانات المعروضة لا تُخزَّن محليًا.',
        style: TextStyle(color: AppColors.secondary, fontSize: 13),
      ),
    );
  }
}

class _ErrorNotice extends StatelessWidget {
  final String text;
  final VoidCallback onRetry;

  const _ErrorNotice({required this.text, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.errorContainer,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(text, style: const TextStyle(color: AppColors.onErrorContainer)),
          TextButton(onPressed: onRetry, child: const Text('إعادة المحاولة')),
        ],
      ),
    );
  }
}
