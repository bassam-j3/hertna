import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/haretna_colors.dart';

import '../../../../core/utils/display.dart';
import '../../domain/entities/auth_session.dart';
import '../controllers/auth_controller.dart';
import '../widgets/auth_ui.dart';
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
            const AuthNotice(
              icon: Icons.shield_outlined,
              margin: EdgeInsets.zero,
              text:
                  'الجلسات محمية برموز وصول قصيرة العمر ويُجدَّد الرمز مرة واحدة فقط. عند تسجيل الخروج أو رفض الخادم للجلسة تُمسح كل البيانات المحلية المرتبطة بالحساب.',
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
                backgroundColor: context.haretna.error,
                foregroundColor: context.isDarkMode
                    ? context.haretna.errorContainer
                    : Colors.white,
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
        ? context.haretna.error
        : session.active
            ? context.haretna.success
            : context.haretna.textMuted;
    final c = context.haretna;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: session.current
              ? c.primary.withValues(alpha: 0.6)
              : (context.isDarkMode ? c.border : c.border.withValues(alpha: 0.45)),
          width: session.current ? 1.5 : 1,
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: c.primarySurface,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  alignment: Alignment.center,
                  child: Icon(
                    session.clientClass == 'mobile'
                        ? Icons.phone_android_rounded
                        : Icons.devices_other_rounded,
                    color: c.primary,
                    size: 20,
                  ),
                ),
                const SizedBox(width: 10),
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
                      color: context.haretna.primarySurface,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      'هذه الجلسة',
                      style: TextStyle(fontSize: 11, color: context.haretna.primary),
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
              style: TextStyle(fontSize: 12, color: context.haretna.textSecondary),
            ),
            Text(
              'آخر نشاط: ${formatDateTime(session.lastSeenAt)}',
              style: TextStyle(fontSize: 12, color: context.haretna.textSecondary),
            ),
            Text(
              'انتهاء أقصى: ${formatDateTime(session.absoluteExpiresAt)}',
              style: TextStyle(fontSize: 12, color: context.haretna.textSecondary),
            ),
            if (session.revocationReason != null)
              Text(
                'سبب الإلغاء: ${session.revocationReason}',
                style: TextStyle(fontSize: 11, color: context.haretna.textMuted),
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
    return const AuthNotice(
      tone: AuthTone.warning,
      margin: EdgeInsets.only(bottom: 12),
      text:
          'لا يمكن عرض الجلسات أو إدارتها دون اتصال. البيانات المعروضة لا تُخزَّن محليًا.',
    );
  }
}

class _ErrorNotice extends StatelessWidget {
  final String text;
  final VoidCallback onRetry;

  const _ErrorNotice({required this.text, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return AuthNotice(
      tone: AuthTone.error,
      margin: const EdgeInsets.only(bottom: 12),
      text: text,
      action: Align(
        alignment: AlignmentDirectional.centerEnd,
        child: TextButton(
          onPressed: onRetry,
          child: const Text('إعادة المحاولة'),
        ),
      ),
    );
  }
}
