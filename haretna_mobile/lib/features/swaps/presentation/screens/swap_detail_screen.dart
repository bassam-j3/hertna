import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/network/api_failure.dart' show swapFrozenMessage;
import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/utils/display.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/swap.dart';
import '../controllers/swap_detail_controller.dart';
import '../widgets/rating_sheet.dart';
import '../widgets/swap_ui.dart';
import '../widgets/terms_proposal_sheet.dart';
import '../../../../shared/widgets/back_navigation.dart';

class SwapDetailScreen extends ConsumerWidget {
  final String swapId;

  const SwapDetailScreen({super.key, required this.swapId});

  Future<bool> _confirm(
    BuildContext context, {
    required String title,
    required String message,
    String confirmLabel = 'تأكيد',
    bool destructive = false,
  }) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(title),
        content: Text(message, style: const TextStyle(height: 1.5)),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: destructive
                ? FilledButton.styleFrom(
                    backgroundColor: context.haretna.error,
                    foregroundColor: context.isDarkMode
                        ? context.haretna.errorContainer
                        : Colors.white,
                  )
                : null,
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(confirmLabel),
          ),
        ],
      ),
    );
    return result == true;
  }

  Future<void> _proposeTerms(
    BuildContext context,
    WidgetRef ref,
    SwapSnapshot swap,
  ) async {
    final result = await TermsProposalSheet.show(
      context,
      previous: swap.proposedTerms ?? swap.terms,
      requestType: swap.assistanceType,
    );
    if (result == null || !context.mounted) return;
    await ref
        .read(swapDetailControllerProvider(swapId).notifier)
        .proposeTerms(
          assistanceKind: result.assistanceKind,
          plannedStartAt: result.plannedStartAt,
          dueAt: result.dueAt,
          conditions: result.conditions,
        );
  }

  Future<void> _shareScope(
    BuildContext context,
    WidgetRef ref,
    DisclosureScope scope,
  ) async {
    final controller =
        ref.read(swapDetailControllerProvider(swapId).notifier);
    if (scope == DisclosureScope.meetingPoint) {
      final text = await showDialog<String>(
        context: context,
        builder: (dialogContext) {
          final controller = TextEditingController();
          return AlertDialog(
            title: const Text('نقطة اللقاء'),
            content: TextField(
              controller: controller,
              maxLength: 300,
              maxLines: 2,
              decoration: const InputDecoration(
                hintText: 'مثال: مدخل البناء الرئيسي قرب البقالة',
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(dialogContext).pop(),
                child: const Text('إلغاء'),
              ),
              FilledButton(
                onPressed: () {
                  final value = controller.text.trim();
                  if (value.isEmpty) return;
                  Navigator.of(dialogContext).pop(value);
                },
                child: const Text('مشاركة'),
              ),
            ],
          );
        },
      );
      if (text == null || !context.mounted) return;
      final confirmed = await _confirm(
        context,
        title: 'مشاركة نقطة اللقاء',
        message:
            'سيتم إنشاء لقطة من نقطة اللقاء المكتوبة ومنح الطرف الآخر فقط إذناً بعرضها. لا يوجد تتبع موقع مباشر، ويمكنك سحب الإذن لاحقاً.',
        confirmLabel: 'مشاركة اللقطة',
      );
      if (!confirmed || !context.mounted) return;
      await controller.shareDisclosure(scope, meetingPoint: text);
      return;
    }

    final confirmed = await _confirm(
      context,
      title: 'مشاركة ${scope.label}',
      message:
          'سيتم إنشاء لقطة حالية من ${scope.label} ومنح الطرف الآخر فقط إذناً بعرضها. لا يتم تضمين أي بيانات أخرى من ملفك.',
      confirmLabel: 'مشاركة',
    );
    if (!confirmed || !context.mounted) return;
    await controller.shareDisclosure(scope);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = swapDetailControllerProvider(swapId);
    // Results of an action also appear as a SnackBar: the banners sit at the
    // top of a long page, out of view of the section the user acted in.
    ref.listen<SwapDetailState>(provider, (previous, next) {
      final messenger = ScaffoldMessenger.maybeOf(context);
      if (messenger == null) return;
      final error = next.errorMessage;
      final notice = next.noticeMessage;
      if (error != null && error != previous?.errorMessage) {
        messenger
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(
            key: const Key('swap_error_snackbar'),
            backgroundColor: context.haretna.error,
            content: Text(error),
          ));
      } else if (notice != null && notice != previous?.noticeMessage) {
        messenger
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(
            key: const Key('swap_notice_snackbar'),
            content: Text(notice),
          ));
      }
    });
    final state = ref.watch(provider);
    final auth = ref.watch(authControllerProvider);
    final swap = state.swap;

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(),
        title: Text(swap?.displayTitle ?? 'تفاصيل التبادل'),
        actions: [
          IconButton(
            tooltip: 'تحديث',
            onPressed: state.isBusy
                ? null
                : () => ref.read(provider.notifier).load(),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: state.isLoading && swap == null
          ? const Center(child: CircularProgressIndicator())
          : swap == null
              ? _LoadError(
                  message: state.errorMessage ?? 'تعذر تحميل التبادل.',
                  onRetry: () => ref.read(provider.notifier).load(),
                )
              : RefreshIndicator(
                  color: context.haretna.primary,
                  onRefresh: () => ref.read(provider.notifier).load(),
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
                    children: [
                      if (auth.isOffline)
                        const _Banner(
                          tone: SwapBannerTone.warning,
                          icon: Icons.wifi_off_rounded,
                          text:
                              'وضع غير متصل: لا يمكن تنفيذ أوامر التبادل ولا تُعرض بيانات اتصال محفوظة.',
                        ),
                      if (state.errorMessage != null)
                        _Banner(
                          tone: SwapBannerTone.error,
                          icon: Icons.error_outline,
                          text: state.errorMessage!,
                        ),
                      if (state.noticeMessage != null)
                        _Banner(
                          tone: SwapBannerTone.success,
                          icon: Icons.check_circle_outline,
                          text: state.noticeMessage!,
                        ),
                      if (swap.caseHold) ...[
                        const _Banner(
                          key: Key('swap_frozen_banner'),
                          tone: SwapBannerTone.error,
                          icon: Icons.pause_circle_outline,
                          text: swapFrozenMessage,
                        ),
                        const SizedBox(height: 10),
                      ],
                      _StatusCard(swap: swap),
                      const SizedBox(height: 12),
                      _Section(
                        title: 'الشروط',
                        child: _TermsSection(
                          swap: swap,
                          busy: state.isBusy,
                          onAcknowledge: () async {
                            final confirmed = await _confirm(
                              context,
                              title: 'إقرار تعديل الشروط',
                              message:
                                  'سيُسجَّل إقرارك على النسخة ${swap.proposedTerms?.version ?? ''} من الشروط. تصبح النسخة المعدّلة نافذة بعد إقرار الطرفين.',
                              confirmLabel: 'أقرّ التعديل',
                            );
                            if (!confirmed || !context.mounted) return;
                            await ref
                                .read(provider.notifier)
                                .acknowledgeLatestTerms();
                          },
                        ),
                      ),
                      ..._stageSections(
                        swap: swap,
                        confirmation: _Section(
                          title: 'التسليم',
                          child: _ConfirmationSection(
                            swap: swap,
                            busy: state.isBusy,
                            onAction: (action) => _handleAction(
                              context,
                              ref,
                              swap,
                              action,
                            ),
                          ),
                        ),
                        actions: _Section(
                          title: 'الإجراءات المتاحة',
                          child: _ActionsSection(
                            swap: swap,
                            busy: state.isBusy,
                            reopenAvailable: state.reopenPostId != null,
                            onAction: (action) => _handleAction(
                              context,
                              ref,
                              swap,
                              action,
                            ),
                          ),
                        ),
                      ),
                      if (swap.hasAnyDisclosureAction) ...[
                        const SizedBox(height: 12),
                        _Section(
                          title: 'مشاركة مستقلة وإذونات',
                          child: _DisclosureSection(
                            swap: swap,
                            state: state,
                            onShare: (scope) =>
                                _shareScope(context, ref, scope),
                            onRevoke: (scope) async {
                              final confirmed = await _confirm(
                                context,
                                title: 'سحب إذن ${scope.label}',
                                message:
                                    'سيرى الطرف الآخر بيانات ${scope.label} فقط إذا منحت إذناً جديداً. اللقطات السابقة تبقى جزءاً من سجل التبادل.',
                                confirmLabel: 'سحب الإذن',
                                destructive: true,
                              );
                              if (!confirmed || !context.mounted) return;
                              await ref
                                  .read(provider.notifier)
                                  .revokeDisclosure(scope);
                            },
                            onReadCounterpart: () => ref
                                .read(provider.notifier)
                                .loadCounterpartDisclosures(),
                            onHideCounterpart: () => ref
                                .read(provider.notifier)
                                .hideCounterpartDisclosures(),
                          ),
                        ),
                      ],
                      if (swap.status == SwapStatus.completed) ...[
                        const SizedBox(height: 12),
                        _Section(
                          title: 'التقييم',
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              if (swap.receivedRating != null) ...[
                                _RatingTile(
                                  key: const Key('rating_received'),
                                  title: 'تقييم الطرف الآخر لك',
                                  rating: swap.receivedRating!,
                                ),
                                const SizedBox(height: 10),
                              ],
                              if (swap.givenRating != null)
                                _RatingTile(
                                  key: const Key('rating_given'),
                                  title: 'تقييمك للطرف الآخر',
                                  rating: swap.givenRating!,
                                )
                              else ...[
                                Text(
                                  'يمكنك تقييم الطرف الآخر مرة واحدة على هذا التبادل المكتمل. يتحقق الخادم من الاكتمال الثنائي قبل قبول التقييم.',
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    height: 1.5,
                                    color: context.haretna.textSecondary,
                                  ),
                                ),
                                const SizedBox(height: 10),
                                FilledButton.icon(
                                  onPressed: state.isBusy
                                      ? null
                                      : () async {
                                          final result =
                                              await RatingSheet.show(context);
                                          if (result == null ||
                                              !context.mounted) {
                                            return;
                                          }
                                          await ref
                                              .read(provider.notifier)
                                              .submitRating(
                                                rating: result.rating,
                                                comment: result.comment,
                                              );
                                        },
                                  icon: const Icon(Icons.star_outline_rounded),
                                  label: const Text('تقييم الطرف الآخر'),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ],
                      if (swap.status != SwapStatus.pending) ...[
                        const SizedBox(height: 12),
                        _Section(
                          title: 'النزاعات',
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'فتح النزاع يجمّد التبادل ويحفظ سجله. يقدّم كل طرف إفادته وأدلته بشكل منفصل، ويُبلغ بالقرار ضمن مدة سبعة أيام مع حق استئناف واحد.',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  height: 1.5,
                                  color: context.haretna.textSecondary,
                                ),
                              ),
                              const SizedBox(height: 10),
                              if (swap.openCaseId != null)
                                OutlinedButton.icon(
                                  key: const Key('view_open_dispute'),
                                  onPressed: () => context
                                      .push('/disputes/${swap.openCaseId}'),
                                  icon: const Icon(Icons.gavel_outlined),
                                  label: const Text('عرض النزاع المفتوح'),
                                )
                              else if (!swap.caseHold)
                                OutlinedButton.icon(
                                  onPressed: state.isBusy
                                      ? null
                                      : () async {
                                          final confirmed = await _confirm(
                                            context,
                                            title: 'فتح نزاع',
                                            message:
                                                'سيتم تجميد هذا التبادل وفتح حالة مراجعة. لا يمكن التراجع عن فتح النزاع من التطبيق.',
                                            confirmLabel: 'فتح النزاع',
                                            destructive: true,
                                          );
                                          if (!confirmed ||
                                              !context.mounted) {
                                            return;
                                          }
                                          final dispute = await ref
                                              .read(provider.notifier)
                                              .openDispute();
                                          if (dispute != null &&
                                              context.mounted) {
                                            context
                                                .push('/disputes/${dispute.id}');
                                          }
                                        },
                                  icon: const Icon(Icons.gavel_outlined),
                                  label: const Text('فتح نزاع'),
                                ),
                            ],
                          ),
                        ),
                      ],
                      const SizedBox(height: 12),
                      _Section(
                        title: 'المحادثة',
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(Icons.forum_outlined, color: context.haretna.textMuted),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                'المحادثة داخل التطبيق قادمة لاحقاً. لا توجد محادثة محاكاة أو رسائل وهمية. استخدم رقم الهاتف بعد منح إذن مستقل عند الحاجة للتنسيق.',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  height: 1.5,
                                  color: context.haretna.textSecondary,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
    );
  }

  /// While terms are not accepted yet the primary CTA ('تقديم شروط التبادل' /
  /// accept) lives in the actions card, so it comes first; afterwards the
  /// handover card leads.
  List<Widget> _stageSections({
    required SwapSnapshot swap,
    required Widget confirmation,
    required Widget actions,
  }) {
    final termsPending = swap.status == SwapStatus.pending;
    return [
      const SizedBox(height: 12),
      termsPending ? actions : confirmation,
      const SizedBox(height: 12),
      termsPending ? confirmation : actions,
    ];
  }

  Future<void> _handleAction(
    BuildContext context,
    WidgetRef ref,
    SwapSnapshot swap,
    SwapAction action,
  ) async {
    final provider = swapDetailControllerProvider(swapId);
    final controller = ref.read(provider.notifier);
    switch (action) {
      case SwapAction.proposeTerms:
        await _proposeTerms(context, ref, swap);
        return;
      case SwapAction.accept:
        final confirmed = await _confirm(
          context,
          title: 'قبول الشروط',
          message:
              'سيتم قبول النسخة ${swap.proposedTerms?.version ?? ''} من الشروط، وإغلاق الطلبات الأخرى على هذا الطلب، وإنشاء التزام الإرجاع إن كانت إعارة.',
          confirmLabel: 'قبول ملزم',
        );
        if (!confirmed || !context.mounted) return;
        await controller.acceptTerms();
        return;
      case SwapAction.decline:
        final confirmed = await _confirm(
          context,
          title: 'رفض الطلب',
          message: 'سيُغلق هذا الطلب كملغى. لا يمكن إعادة فتحه إلا كطلب جديد.',
          confirmLabel: 'رفض',
          destructive: true,
        );
        if (!confirmed || !context.mounted) return;
        await controller.decline();
        return;
      case SwapAction.acknowledgeTerms:
        final confirmed = await _confirm(
          context,
          title: 'إقرار التعديل',
          message:
              'سيُسجَّل إقرارك على النسخة ${swap.proposedTerms?.version ?? ''} من الشروط.',
          confirmLabel: 'إقرار',
        );
        if (!confirmed || !context.mounted) return;
        await controller.acknowledgeLatestTerms();
        return;
      case SwapAction.withdraw:
        final confirmed = await _confirm(
          context,
          title: 'سحب الطلب',
          message: 'سيُسحب طلبك من هذه الحاجة قبل قبوله.',
          confirmLabel: 'سحب',
          destructive: true,
        );
        if (!confirmed || !context.mounted) return;
        await controller.withdraw();
        return;
      case SwapAction.handover:
        final confirmed = await _confirm(
          context,
          title: 'تأكيد التسليم',
          message:
              'هذا إقرار واقعي بأن التسليم تم فعلاً. أول إقرار يمنع الإلغاء العادي. ${swap.needsReturn ? 'بعد تأكيد الطرفين تبقى الإعارة مفتوحة حتى تأكيد الإرجاع.' : 'يكتمل التبادل تلقائياً بمجرد تأكيد التسليم من الطرفين.'} لا يمكن حذف الإقرار.',
          confirmLabel: 'أؤكد التسليم',
        );
        if (!confirmed || !context.mounted) return;
        await controller.confirmHandover();
        return;
      case SwapAction.fulfillment:
        final confirmed = await _confirm(
          context,
          title: 'تأكيد الإرجاع',
          message:
              'هذا إقرار واقعي بأن الغرض المُعار أُعيد إلى صاحبه. يكتمل التبادل بعد تأكيد الطرفين، ثم يصبح التقييم متاحاً.',
          confirmLabel: 'أؤكد الإرجاع',
        );
        if (!confirmed || !context.mounted) return;
        await controller.confirmFulfillment();
        return;
      case SwapAction.cancel:
        final confirmed = await _confirm(
          context,
          title: 'إلغاء التبادل',
          message:
              'يمكن الإلغاء فقط قبل أي إقرار تسليم. بعد الإلغاء لا يعود التبادل قابلاً للاستئناف.',
          confirmLabel: 'إلغاء التبادل',
          destructive: true,
        );
        if (!confirmed || !context.mounted) return;
        await controller.cancel();
        return;
      case SwapAction.reopen:
        if (ref.read(provider).reopenPostId == null) return;
        final confirmed = await _confirm(
          context,
          title: 'إعادة فتح الطلب',
          message:
              'سيُفتح طلبك الأصلي من جديد كطلب مستقل. لا يُستأنف التبادل الملغى ولا تُعاد الإذونات السابقة.',
          confirmLabel: 'إعادة الفتح',
        );
        if (!confirmed || !context.mounted) return;
        await controller.reopenRequest();
        return;
      case SwapAction.disclose:
      case SwapAction.grantConsent:
      case SwapAction.revokeConsent:
      case SwapAction.readCounterpartDisclosures:
        // Handled only by the independent disclosure section.
        return;
    }
  }
}

class _StatusCard extends StatelessWidget {
  final SwapSnapshot swap;

  const _StatusCard({required this.swap});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final color = swapStatusColor(context, swap.status);
    return SwapSurface(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
            decoration: BoxDecoration(
              color: color.withValues(alpha: context.isDarkMode ? 0.12 : 0.06),
              borderRadius:
                  const BorderRadius.vertical(top: Radius.circular(19)),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: c.card,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: color.withValues(alpha: 0.35)),
                  ),
                  alignment: Alignment.center,
                  child: Icon(swapStatusIcon(swap.status), color: color),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        swap.status.label,
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                          color: c.textPrimary,
                        ),
                      ),
                      if (swap.partialConfirmationLabel != null) ...[
                        const SizedBox(height: 6),
                        Row(
                          key: const Key('swap_partial_confirmation'),
                          children: [
                            Icon(
                              swap.awaitingCounterpartConfirmation
                                  ? Icons.check_circle_rounded
                                  : Icons.hourglass_top_rounded,
                              size: 16,
                              color: swap.awaitingCounterpartConfirmation
                                  ? c.success
                                  : c.warning,
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                swap.partialConfirmationLabel!,
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w600,
                                  color: c.textPrimary,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                      const SizedBox(height: 4),
                      Text(
                        'دورك: ${swap.myRole.label} • الطرف الآخر: ${swap.counterpartRole?.label ?? ''}',
                        style: TextStyle(
                          fontSize: 12.5,
                          height: 1.4,
                          color: c.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 14, 12, 12),
            child: SwapStageProgress(
              status: swap.status,
              needsReturn: swap.needsReturn,
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
            child: Wrap(
              spacing: 12,
              runSpacing: 4,
              children: [
                _Meta(
                  icon: Icons.history_rounded,
                  text: 'النسخة ${swap.version}',
                ),
                _Meta(
                  icon: Icons.event_outlined,
                  text: 'أُنشئ ${formatDateTime(swap.createdAt)}',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Meta extends StatelessWidget {
  final IconData icon;
  final String text;

  const _Meta({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: c.textMuted),
        const SizedBox(width: 4),
        Text(text, style: TextStyle(fontSize: 11.5, color: c.textMuted)),
      ],
    );
  }
}

class _TermsSection extends StatelessWidget {
  final SwapSnapshot swap;
  final bool busy;
  final VoidCallback onAcknowledge;

  const _TermsSection({
    required this.swap,
    required this.busy,
    required this.onAcknowledge,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (swap.terms == null)
          Text(
            'لم تُقبل شروط بعد. يقترح المساعد الشروط أولاً، ثم يقبلها صاحب الطلب.',
            style: TextStyle(fontSize: 12.5, color: context.haretna.textSecondary),
          )
        else
          _TermsTile(
            title: 'الشروط النافذة',
            terms: swap.terms!,
          ),
        if (swap.hasPendingProposal) ...[
          const SizedBox(height: 10),
          _TermsTile(
            title: 'تعديل مقترح بانتظار الإقرار',
            terms: swap.proposedTerms!,
            highlight: true,
          ),
          const SizedBox(height: 8),
          if (swap.can(SwapAction.acknowledgeTerms))
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: busy ? null : onAcknowledge,
                child: const Text('إقرار تعديل الشروط'),
              ),
            ),
        ],
        if (swap.termsHistory.length > 1) ...[
          const SizedBox(height: 8),
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            childrenPadding: EdgeInsets.zero,
            title: Text(
              'سجل الشروط (${swap.termsHistory.length} نسخة)',
              style: TextStyle(fontSize: 12.5, color: context.haretna.textSecondary),
            ),
            children: swap.termsHistory
                .map(
                  (terms) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: _TermsTile(
                      title: 'النسخة ${terms.version}',
                      terms: terms,
                      compact: true,
                    ),
                  ),
                )
                .toList(),
          ),
        ],
      ],
    );
  }
}

class _TermsTile extends StatelessWidget {
  final String title;
  final SwapTerms terms;
  final bool highlight;
  final bool compact;

  const _TermsTile({
    required this.title,
    required this.terms,
    this.highlight = false,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) {
    final acknowledged = terms.acknowledgedBy
        .map((alias) => alias == 'requester' ? 'صاحب الطلب' : 'المساعد')
        .join('، ');
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: highlight ? context.haretna.urgentHeroBg : context.haretna.surfaceLow,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: highlight
              ? context.haretna.secondary.withValues(alpha: 0.3)
              : context.haretna.border.withValues(alpha: 0.35),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              if (terms.proposerAlias != null)
                Text(
                  terms.proposerAlias == 'helper' ? 'من المساعد' : 'من صاحب الطلب',
                  style: TextStyle(
                    fontSize: 10.5,
                    color: context.haretna.textMuted,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '${terms.assistanceKind?.label ?? 'نوع غير معروف'}'
            '${terms.returnRequired ? ' • يتطلب إرجاعاً' : ' • دون إرجاع'}',
            style: const TextStyle(fontSize: 12.5),
          ),
          if (terms.plannedStartAt != null)
            Text(
              'البدء: ${formatDate(terms.plannedStartAt)}',
              style: const TextStyle(fontSize: 12.5),
            ),
          if (terms.dueAt != null)
            Text(
              'الإرجاع: ${formatDate(terms.dueAt)}',
              style: const TextStyle(fontSize: 12.5),
            ),
          if (!compact) ...[
            const SizedBox(height: 6),
            Text(
              terms.conditions.trim().isEmpty
                  ? 'لا توجد شروط إضافية'
                  : terms.conditions,
              style: TextStyle(
                fontSize: 12.5,
                height: 1.5,
                color: terms.conditions.trim().isEmpty
                    ? context.haretna.textMuted
                    : null,
              ),
            ),
          ],
          if (acknowledged.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              'أقرّ بها: $acknowledged',
              style: TextStyle(
                fontSize: 11,
                color: context.haretna.textMuted,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// State of one handover/return step in the read-only timeline.
enum _StepState { done, waiting, locked }

class _ConfirmationSection extends StatelessWidget {
  final SwapSnapshot swap;
  final bool busy;
  final void Function(SwapAction action) onAction;

  const _ConfirmationSection({
    required this.swap,
    required this.busy,
    required this.onAction,
  });

  _StepState _stepState({required bool done, required bool stageOpen}) {
    if (done) return _StepState.done;
    return stageOpen ? _StepState.waiting : _StepState.locked;
  }

  @override
  Widget build(BuildContext context) {
    final confirmations = swap.confirmationState;
    final status = swap.status;
    // A frozen step waits for the committee, not for a confirmation.
    final handoverOpen = status == SwapStatus.accepted && !swap.caseHold;
    final returnOpen = status == SwapStatus.active && !swap.caseHold;
    final termsPending = status == SwapStatus.pending;

    final steps = <({String label, _StepState state})>[
      (
        label: 'التسليم — صاحب الطلب',
        state: _stepState(
          done: confirmations.handoverBy('requester'),
          stageOpen: handoverOpen,
        ),
      ),
      (
        label: 'التسليم — المساعد',
        state: _stepState(
          done: confirmations.handoverBy('helper'),
          stageOpen: handoverOpen,
        ),
      ),
      if (swap.needsReturn) ...[
        (
          label: 'الإرجاع — صاحب الطلب',
          state: _stepState(
            done: confirmations.fulfillmentBy('requester'),
            stageOpen: returnOpen,
          ),
        ),
        (
          label: 'الإرجاع — المساعد',
          state: _stepState(
            done: confirmations.fulfillmentBy('helper'),
            stageOpen: returnOpen,
          ),
        ),
      ],
    ];

    final myAlias = swap.myRole.wire;
    Widget? cta;
    if (swap.can(SwapAction.handover)) {
      cta = _StageButton(
        key: const Key('confirm_handover'),
        label: 'تأكيد التسليم',
        icon: Icons.handshake_outlined,
        onPressed: busy ? null : () => onAction(SwapAction.handover),
      );
    } else if (swap.can(SwapAction.fulfillment)) {
      cta = _StageButton(
        key: const Key('confirm_return'),
        label: 'تأكيد الإرجاع',
        icon: Icons.assignment_return_outlined,
        onPressed: busy ? null : () => onAction(SwapAction.fulfillment),
      );
    }
    String? waitingForOther;
    if (cta == null) {
      if (handoverOpen && confirmations.handoverBy(myAlias)) {
        waitingForOther = 'سجّلت تأكيد التسليم. بانتظار تأكيد الطرف الآخر.';
      } else if (returnOpen && confirmations.fulfillmentBy(myAlias)) {
        waitingForOther = 'سجّلت تأكيد الإرجاع. بانتظار تأكيد الطرف الآخر.';
      }
    }

    return Column(
      key: const Key('handover_timeline'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (termsPending) ...[
          const _TimelineHint(
            key: Key('handover_locked_hint'),
            text:
                'تُفعّل خطوة التسليم تلقائياً بعد تقديم الشروط وقبولها من صاحب الطلب',
          ),
          const SizedBox(height: 10),
        ],
        for (var i = 0; i < steps.length; i++)
          _TimelineStep(
            label: steps[i].label,
            state: steps[i].state,
            isLast: i == steps.length - 1,
          ),
        if (cta != null) ...[
          const SizedBox(height: 10),
          cta,
        ] else if (waitingForOther != null) ...[
          const SizedBox(height: 8),
          Text(
            waitingForOther,
            style: TextStyle(
              fontSize: 12.5,
              height: 1.5,
              color: context.haretna.textSecondary,
            ),
          ),
        ],
        const SizedBox(height: 8),
        Text(
          swap.needsReturn
              ? 'بعد تأكيد التسليم من الطرفين تبقى الإعارة مفتوحة، وتكتمل عند تأكيد الإرجاع من الطرفين.'
              : 'يكتمل التبادل تلقائياً بمجرد تأكيد التسليم من الطرفين.',
          style: TextStyle(
            fontSize: 11.5,
            height: 1.5,
            color: context.haretna.textMuted,
          ),
        ),
        if (swap.status.isLive) ...[
          const SizedBox(height: 10),
          OutlinedButton.icon(
            key: const Key('return_reminder'),
            onPressed: () {
              final due = swap.terms?.dueAt;
              showDialog<void>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: const Text('تذكير ودّي'),
                  content: Text(
                    due == null
                        ? 'لا يوجد موعد إرجاع محدد في الشروط النافذة. هذا التذكير للعرض فقط ولا يغيّر حالة التبادل ولا يرسل إشعاراً.'
                        : 'موعد الإرجاع المسجل: ${formatDate(due)}. هذا التذكير للعرض فقط ولا يغيّر حالة التبادل ولا يرسل إشعاراً.',
                    style: const TextStyle(height: 1.6),
                  ),
                  actions: [
                    FilledButton(
                      onPressed: () => Navigator.of(dialogContext).pop(),
                      child: const Text('حسناً'),
                    ),
                  ],
                ),
              );
            },
            icon: const Icon(Icons.notifications_active_outlined, size: 18),
            label: const Text('تذكير ودّي غير معدّل للحالة'),
          ),
        ],
      ],
    );
  }
}

class _StageButton extends StatelessWidget {
  final String label;
  final IconData icon;
  final VoidCallback? onPressed;

  const _StageButton({
    super.key,
    required this.label,
    required this.icon,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      child: FilledButton.icon(
        onPressed: onPressed,
        icon: Icon(icon, size: 18),
        label: Text(label),
      ),
    );
  }
}

class _TimelineHint extends StatelessWidget {
  final String text;

  const _TimelineHint({super.key, required this.text});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: context.haretna.surfaceLow,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            Icons.info_outline_rounded,
            size: 18,
            color: context.haretna.textSecondary,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: TextStyle(
                fontSize: 12.5,
                height: 1.5,
                color: context.haretna.textSecondary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One read-only row of the handover/return timeline. Deliberately not
/// tappable and not radio-like: a status icon (lock / clock / check), a
/// connector line and a label.
class _TimelineStep extends StatelessWidget {
  final String label;
  final _StepState state;
  final bool isLast;

  const _TimelineStep({
    required this.label,
    required this.state,
    required this.isLast,
  });

  @override
  Widget build(BuildContext context) {
    final (IconData icon, Color color, String status) = switch (state) {
      _StepState.done => (
          Icons.check_circle_rounded,
          context.haretna.success,
          'مؤكد',
        ),
      _StepState.waiting => (
          Icons.schedule_rounded,
          context.haretna.secondary,
          'بانتظار التأكيد',
        ),
      _StepState.locked => (
          Icons.lock_outline_rounded,
          context.haretna.textMuted,
          'مقفل',
        ),
    };
    return Semantics(
      label: '$label: $status',
      readOnly: true,
      excludeSemantics: true,
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              width: 30,
              child: Column(
                children: [
                  Container(
                    width: 30,
                    height: 30,
                    decoration: BoxDecoration(
                      color: color.withValues(alpha: 0.12),
                      shape: BoxShape.circle,
                    ),
                    alignment: Alignment.center,
                    child: Icon(icon, size: 18, color: color),
                  ),
                  if (!isLast)
                    Expanded(
                      child: Container(
                        width: 2,
                        margin: const EdgeInsets.symmetric(vertical: 2),
                        color: state == _StepState.done
                            ? context.haretna.success.withValues(alpha: 0.5)
                            : context.haretna.border,
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Padding(
                padding: EdgeInsets.only(bottom: isLast ? 0 : 14, top: 5),
                child: Text(
                  label,
                  style: TextStyle(
                    fontSize: 13,
                    color: state == _StepState.locked
                        ? context.haretna.textMuted
                        : context.haretna.textPrimary,
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                status,
                style: TextStyle(fontSize: 11.5, color: color),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ActionsSection extends StatelessWidget {
  final SwapSnapshot swap;
  final bool busy;
  final bool reopenAvailable;
  final void Function(SwapAction action) onAction;

  const _ActionsSection({
    required this.swap,
    required this.busy,
    required this.reopenAvailable,
    required this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    final actions = <Widget>[];

    void addPrimary(String label, SwapAction action, {IconData? icon}) {
      actions.add(
        SizedBox(
          width: double.infinity,
          child: FilledButton.icon(
            onPressed: busy ? null : () => onAction(action),
            icon: Icon(icon ?? Icons.arrow_forward_rounded, size: 18),
            label: Text(label),
          ),
        ),
      );
    }

    void addSecondary(
      String label,
      SwapAction action, {
      bool destructive = false,
      IconData? icon,
    }) {
      actions.add(
        SizedBox(
          width: double.infinity,
          child: OutlinedButton.icon(
            style: destructive
                ? OutlinedButton.styleFrom(foregroundColor: context.haretna.error)
                : null,
            onPressed: busy ? null : () => onAction(action),
            icon: Icon(icon ?? Icons.remove_circle_outline, size: 18),
            label: Text(label),
          ),
        ),
      );
    }

    if (swap.can(SwapAction.proposeTerms)) {
      addPrimary(
        swap.terms == null ? 'تقديم شروط التبادل' : 'تقديم تعديل على الشروط',
        SwapAction.proposeTerms,
        icon: Icons.description_outlined,
      );
    }
    if (swap.can(SwapAction.accept) && swap.proposedTerms != null) {
      addPrimary(
        'قبول الشروط المقترحة',
        SwapAction.accept,
        icon: Icons.check_rounded,
      );
    }
    if (swap.can(SwapAction.acknowledgeTerms)) {
      addPrimary(
        'إقرار النسخة المعدّلة',
        SwapAction.acknowledgeTerms,
        icon: Icons.done_all_rounded,
      );
    }
    // Handover/return confirmations are the primary CTA of the
    // 'التسليم' card (see _ConfirmationSection).
    if (swap.can(SwapAction.reopen)) {
      if (reopenAvailable) {
        addPrimary(
          'إعادة فتح الطلب الأصلي',
          SwapAction.reopen,
          icon: Icons.lock_open_rounded,
        );
      } else {
        actions.add(
          Text(
            'تعذر تحديد الطلب الأصلي لهذا التبادل. أعد تحميل الصفحة ثم حاول مجدداً.',
            style: TextStyle(
              fontSize: 12,
              height: 1.5,
              color: context.haretna.textSecondary,
            ),
          ),
        );
      }
    }
    if (swap.can(SwapAction.decline)) {
      addSecondary(
        'رفض الطلب',
        SwapAction.decline,
        destructive: true,
        icon: Icons.close_rounded,
      );
    }
    if (swap.can(SwapAction.withdraw)) {
      addSecondary(
        'سحب طلبي',
        SwapAction.withdraw,
        destructive: true,
        icon: Icons.undo_rounded,
      );
    }
    if (swap.can(SwapAction.cancel)) {
      addSecondary(
        'إلغاء التبادل قبل التسليم',
        SwapAction.cancel,
        destructive: true,
        icon: Icons.cancel_outlined,
      );
    }

    if (actions.isEmpty) {
      if (swap.can(SwapAction.handover) || swap.can(SwapAction.fulfillment)) {
        return Text(
          'الإجراء التالي متاح في بطاقة "التسليم".',
          style: TextStyle(
            fontSize: 12.5,
            height: 1.5,
            color: context.haretna.textSecondary,
          ),
        );
      }
      return Text(
        swap.status.isTerminal
            ? 'لا توجد إجراءات على تبادل منتهٍ.'
            : swap.caseHold
                ? 'لا إجراءات متاحة حتى صدور قرار اللجنة في النزاع.'
                : 'لا توجد إجراءات متاحة لك في الحالة الحالية. أعد التحميل بعد تحديث الطرف الآخر.',
        style: TextStyle(
          fontSize: 12.5,
          height: 1.5,
          color: context.haretna.textSecondary,
        ),
      );
    }

    return Column(
      children: [
        for (var i = 0; i < actions.length; i++) ...[
          if (i > 0) const SizedBox(height: 8),
          actions[i],
        ],
      ],
    );
  }
}

class _DisclosureSection extends StatelessWidget {
  final SwapSnapshot swap;
  final SwapDetailState state;
  final void Function(DisclosureScope scope) onShare;
  final void Function(DisclosureScope scope) onRevoke;
  final VoidCallback onReadCounterpart;
  final VoidCallback onHideCounterpart;

  const _DisclosureSection({
    required this.swap,
    required this.state,
    required this.onShare,
    required this.onRevoke,
    required this.onReadCounterpart,
    required this.onHideCounterpart,
  });

  @override
  Widget build(BuildContext context) {
    final disclosures = state.counterpartDisclosures;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'كل نطاق يُشارك بإذن منفصل. المشاركة تنشئ لقطة حالية؛ تغيير بياناتك يلغي الأذونات السابقة. لا تُحفظ بيانات الطرف الآخر على هذا الجهاز.',
          style: TextStyle(
            fontSize: 12,
            height: 1.5,
            color: context.haretna.textSecondary,
          ),
        ),
        const SizedBox(height: 10),
        for (final scope in DisclosureScope.values) ...[
          Container(
            key: Key('disclosure_card_${scope.code}'),
            padding: const EdgeInsets.all(10),
            margin: const EdgeInsets.only(bottom: 8),
            decoration: BoxDecoration(
              color: state.ownDisclosures.isShared(scope)
                  ? context.haretna.success.withValues(alpha: 0.08)
                  : context.haretna.surfaceLow,
              borderRadius: BorderRadius.circular(10),
              border: state.ownDisclosures.isShared(scope)
                  ? Border.all(
                      color: context.haretna.success.withValues(alpha: 0.5),
                    )
                  : null,
            ),
            child: _DisclosureScopeCard(
              scope: scope,
              swap: swap,
              state: state,
              onShare: () => onShare(scope),
              onRevoke: () => onRevoke(scope),
            ),
          ),
        ],
        if (swap.can(SwapAction.readCounterpartDisclosures)) ...[
          const SizedBox(height: 2),
          if (disclosures == null)
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed:
                    state.disclosuresLoading ? null : onReadCounterpart,
                icon: state.disclosuresLoading
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.visibility_outlined, size: 18),
                label: const Text('عرض ما شاركه الطرف الآخر'),
              ),
            )
          else
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: context.haretna.primarySurface,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Expanded(
                        child: Text(
                          'شاركه الطرف الآخر الآن',
                          style: TextStyle(fontWeight: FontWeight.bold),
                        ),
                      ),
                      TextButton(
                        key: const Key('counterpart_refresh'),
                        onPressed:
                            state.disclosuresLoading ? null : onReadCounterpart,
                        child: const Text('تحديث'),
                      ),
                      TextButton(
                        onPressed: onHideCounterpart,
                        child: const Text('إخفاء'),
                      ),
                    ],
                  ),
                  if (!disclosures.hasAny)
                    const Text(
                      'لم يشارك الطرف الآخر أي بيانات معك بعد. تظهر هنا فقط البيانات التي يمنحك إذناً بعرضها.',
                      key: Key('counterpart_empty'),
                      style: TextStyle(fontSize: 12.5, height: 1.5),
                    ),
                  if (disclosures.identity?.name != null)
                    _DisclosureRow(
                      icon: Icons.person_outline,
                      label: 'الاسم',
                      value: disclosures.identity!.name!,
                    ),
                  if (disclosures.identity?.avatar != null)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(8),
                        child: Image.network(
                          resolveMediaUrl(disclosures.identity!.avatar) ?? '',
                          height: 90,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => const Text(
                            'تعذر عرض الصورة.',
                            style: TextStyle(fontSize: 11.5),
                          ),
                        ),
                      ),
                    ),
                  if (disclosures.phone != null)
                    _DisclosureRow(
                      icon: Icons.phone_outlined,
                      label: 'الهاتف',
                      value: disclosures.phone!,
                      onCopy: () {
                        Clipboard.setData(
                          ClipboardData(text: disclosures.phone!),
                        );
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('تم نسخ الرقم.')),
                        );
                      },
                    ),
                  if (disclosures.meetingPoint != null)
                    _DisclosureRow(
                      icon: Icons.place_outlined,
                      label: 'نقطة اللقاء',
                      value: disclosures.meetingPoint!,
                    ),
                  const SizedBox(height: 6),
                  Text(
                    'هذه البيانات معروضة مؤقتاً فقط ولا تُخزَّن محلياً.',
                    style: TextStyle(fontSize: 10.5, color: context.haretna.textMuted),
                  ),
                ],
              ),
            ),
        ],
      ],
    );
  }
}

/// One scope's card: its current sharing state and the share/revoke actions.
class _DisclosureScopeCard extends StatelessWidget {
  final DisclosureScope scope;
  final SwapSnapshot swap;
  final SwapDetailState state;
  final VoidCallback onShare;
  final VoidCallback onRevoke;

  const _DisclosureScopeCard({
    required this.scope,
    required this.swap,
    required this.state,
    required this.onShare,
    required this.onRevoke,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final shared = state.ownDisclosures.isShared(scope);
    final summary = state.ownDisclosures.shared[scope];
    final working = state.busyScope == scope;
    final canShare =
        swap.can(SwapAction.disclose) || swap.can(SwapAction.grantConsent);
    // Revoke is offered when a grant exists, or when the server's state is
    // unknown (an older API) and an earlier grant may exist.
    final canRevoke = swap.can(SwapAction.revokeConsent) &&
        (shared || !state.ownDisclosuresKnown);
    final shareLabel = scope == DisclosureScope.meetingPoint
        ? 'مشاركة نقطة لقاء'
        : 'مشاركة لقطة';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                scope.label,
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            if (shared)
              Container(
                key: Key('disclosure_shared_${scope.code}'),
                padding:
                    const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: c.success,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  'تمت المشاركة ✓',
                  style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.bold,
                    color: context.isDarkMode ? c.card : Colors.white,
                  ),
                ),
              )
            else if (state.ownDisclosuresKnown)
              Text(
                'غير مُشارَك',
                key: Key('disclosure_unshared_${scope.code}'),
                style: TextStyle(fontSize: 11.5, color: c.textMuted),
              ),
          ],
        ),
        if (shared && summary != null) ...[
          const SizedBox(height: 4),
          Text(
            summary,
            style: TextStyle(fontSize: 12, color: c.textSecondary),
          ),
        ],
        const SizedBox(height: 6),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            if (canShare)
              OutlinedButton.icon(
                key: Key('disclosure_share_${scope.code}'),
                onPressed: state.isBusy || shared ? null : onShare,
                icon: working
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Icon(
                        shared ? Icons.check_rounded : Icons.share_outlined,
                        size: 16,
                      ),
                label: Text(shared ? 'تمت المشاركة' : shareLabel),
              ),
            if (canRevoke)
              TextButton(
                key: Key('disclosure_revoke_${scope.code}'),
                onPressed: state.isBusy ? null : onRevoke,
                style: TextButton.styleFrom(foregroundColor: c.error),
                child: const Text('سحب الإذن'),
              ),
          ],
        ),
      ],
    );
  }
}

class _DisclosureRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final VoidCallback? onCopy;

  const _DisclosureRow({
    required this.icon,
    required this.label,
    required this.value,
    this.onCopy,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Icon(icon, size: 16, color: context.haretna.textSecondary),
          const SizedBox(width: 6),
          Text('$label: ', style: const TextStyle(fontSize: 12.5)),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          if (onCopy != null)
            IconButton(
              visualDensity: VisualDensity.compact,
              onPressed: onCopy,
              icon: const Icon(Icons.copy_rounded, size: 16),
            ),
        ],
      ),
    );
  }
}

class _Section extends StatelessWidget {
  final String title;
  final Widget child;

  const _Section({required this.title, required this.child});

  static const Map<String, IconData> _icons = {
    'الشروط': Icons.description_outlined,
    'التسليم': Icons.handshake_outlined,
    'الإجراءات المتاحة': Icons.touch_app_outlined,
    'مشاركة مستقلة وإذونات': Icons.privacy_tip_outlined,
    'التقييم': Icons.star_rate_rounded,
    'النزاعات': Icons.gavel_outlined,
    'المحادثة': Icons.forum_outlined,
  };

  @override
  Widget build(BuildContext context) {
    return SwapSection(
      title: title,
      icon: _icons[title] ?? Icons.info_outline_rounded,
      accent: title == 'النزاعات' ? context.haretna.error : null,
      child: child,
    );
  }
}

class _Banner extends StatelessWidget {
  final SwapBannerTone tone;
  final IconData icon;
  final String text;

  const _Banner({
    super.key,
    required this.tone,
    required this.icon,
    required this.text,
  });

  @override
  Widget build(BuildContext context) {
    return SwapBanner(tone: tone, icon: icon, text: text);
  }
}

/// A rating on this exchange: stars, score and the written comment.
class _RatingTile extends StatelessWidget {
  final String title;
  final SwapRating rating;

  const _RatingTile({super.key, required this.title, required this.rating});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: c.surfaceLow,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              for (var i = 1; i <= 5; i++)
                Icon(
                  i <= rating.rating
                      ? Icons.star_rounded
                      : Icons.star_border_rounded,
                  size: 20,
                  color: c.brandGold,
                ),
              const SizedBox(width: 8),
              Text(
                '${rating.rating} من 5',
                style: TextStyle(fontSize: 12.5, color: c.textSecondary),
              ),
            ],
          ),
          if (rating.comment != null) ...[
            const SizedBox(height: 6),
            Text(
              rating.comment!,
              style: const TextStyle(fontSize: 13, height: 1.5),
            ),
          ],
        ],
      ),
    );
  }
}

class _LoadError extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const _LoadError({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.error_outline, color: context.haretna.error, size: 42),
            const SizedBox(height: 10),
            Text(message, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: onRetry, child: const Text('إعادة المحاولة')),
          ],
        ),
      ),
    );
  }
}
