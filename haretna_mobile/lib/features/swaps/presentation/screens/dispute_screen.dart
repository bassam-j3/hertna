import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/theme/haretna_colors.dart';

import '../../../../core/utils/display.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/swap.dart';
import '../controllers/dispute_controller.dart';
import '../widgets/swap_ui.dart';
import '../../../../shared/widgets/back_navigation.dart';

/// Participant-facing dispute view.
///
/// The server already filters submissions, decisions, notices and evidence to
/// the requesting party. This screen never renders moderation controls and
/// never keeps evidence or statements outside the open case screen.
class DisputeScreen extends ConsumerStatefulWidget {
  final String caseId;

  const DisputeScreen({super.key, required this.caseId});

  @override
  ConsumerState<DisputeScreen> createState() => _DisputeScreenState();
}

class _DisputeScreenState extends ConsumerState<DisputeScreen> {
  final _summaryController = TextEditingController();
  final _appealController = TextEditingController();
  final _picker = ImagePicker();
  bool _uploading = false;

  @override
  void dispose() {
    _summaryController.dispose();
    _appealController.dispose();
    super.dispose();
  }

  Future<void> _addSubmission() async {
    final text = _summaryController.text.trim();
    if (text.isEmpty) {
      _snack('اكتب إفادة موجزة بصياغة محايدة قبل الإرسال.');
      return;
    }
    final confirmed = await _confirm(
      title: 'إرسال الإفادة',
      message:
          'ستُسجَّل الإفادة في سجل النزاع ويطّلع عليها أطراف الحالة وفريق المراجعة. اكتب ملخصاً محايداً دون بيانات اتصال أو معلومات حساسة غير لازمة.',
      confirmLabel: 'إرسال',
    );
    if (!confirmed || !mounted) return;
    final ok = await ref
        .read(disputeControllerProvider(widget.caseId).notifier)
        .addSubmission(text);
    if (ok) _summaryController.clear();
  }

  Future<void> _uploadEvidence() async {
    if (_uploading) return;
    final picked = await _picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1600,
      imageQuality: 85,
    );
    if (picked == null || !mounted) return;
    final confirmed = await _confirm(
      title: 'رفع دليل',
      message:
          'سيُرفع الملف ككائن خاص ثم يُربط بالنزاع كدليل أحمر/مقيّد. لا يُعرض للعامة ولا يُحفظ نسخة منه على هذا الجهاز.',
      confirmLabel: 'رفع',
    );
    if (!confirmed || !mounted) return;
    setState(() => _uploading = true);
    final ok = await ref
        .read(disputeControllerProvider(widget.caseId).notifier)
        .addEvidence(filePath: picked.path, fileName: picked.name);
    if (!mounted) return;
    setState(() => _uploading = false);
    if (ok) _snack('تم رفع الدليل بعد تأكيد الخادم.');
  }

  Future<void> _submitAppeal() async {
    final reason = _appealController.text.trim();
    if (reason.isEmpty) {
      _snack('اذكر سبب الاستئناف قبل الإرسال.');
      return;
    }
    final confirmed = await _confirm(
      title: 'تقديم استئناف',
      message:
          'يُسمح باستئناف واحد ضمن المدة المعلنة في الإشعار. يراجع الخادم الأهلية والمدة قبل قبول الاستئناف.',
      confirmLabel: 'إرسال الاستئناف',
    );
    if (!confirmed || !mounted) return;
    final ok = await ref
        .read(disputeControllerProvider(widget.caseId).notifier)
        .submitAppeal(reason);
    if (ok) _appealController.clear();
  }

  Future<bool> _confirm({
    required String title,
    required String message,
    required String confirmLabel,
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
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(confirmLabel),
          ),
        ],
      ),
    );
    return result == true;
  }

  void _snack(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final provider = disputeControllerProvider(widget.caseId);
    final state = ref.watch(provider);
    final dispute = state.dispute;
    final user = ref.watch(authControllerProvider).user;

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(),
        title: const Text('نزاع التبادل'),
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
      body: state.isLoading && dispute == null
          ? const Center(child: CircularProgressIndicator())
          : dispute == null
              ? _LoadError(
                  message: state.errorMessage ?? 'تعذر تحميل النزاع.',
                  onRetry: () => ref.read(provider.notifier).load(),
                )
              : RefreshIndicator(
                  color: context.haretna.primary,
                  onRefresh: () => ref.read(provider.notifier).load(),
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
                    children: [
                      if (state.errorMessage != null)
                        _Banner(
                          color: context.haretna.errorContainer,
                          icon: Icons.error_outline,
                          text: state.errorMessage!,
                          textColor: context.haretna.onErrorContainer,
                        ),
                      if (state.noticeMessage != null)
                        _Banner(
                          color: context.haretna.primarySurface,
                          icon: Icons.check_circle_outline,
                          text: state.noticeMessage!,
                        ),
                      _CaseCard(dispute: dispute),
                      if (dispute.held) ...[
                        const SizedBox(height: 10),
                        _Banner(
                          color: context.haretna.urgentHeroBg,
                          icon: Icons.pause_circle_outline,
                          text:
                              'التبادل مجمّد أثناء مراجعة النزاع. لا يمكن تنفيذ إلغاء أو إكمال عادي حتى يصدر قرار نهائي.',
                        ),
                      ],
                      const SizedBox(height: 12),
                      _Section(
                        title: 'الإفادات',
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (dispute.submissions.isEmpty)
                              Text(
                                'لا توجد إفادات مسجّلة بعد.',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  color: context.haretna.textSecondary,
                                ),
                              ),
                            for (final submission in dispute.submissions)
                              _SubmissionTile(
                                submission: submission,
                                isMine:
                                    user == null || submission.isMine(user.id),
                              ),
                            if (!dispute.isClosed) ...[
                              const SizedBox(height: 12),
                              TextField(
                                key: const Key('dispute_summary'),
                                controller: _summaryController,
                                maxLength: 1000,
                                maxLines: 4,
                                textInputAction: TextInputAction.newline,
                                decoration: const InputDecoration(
                                  labelText: 'إفادتك (ملخص محايد)',
                                  hintText:
                                      'اشرح ما حدث دون بيانات اتصال أو معلومات حساسة غير لازمة.',
                                  alignLabelWithHint: true,
                                ),
                              ),
                              const SizedBox(height: 6),
                              SizedBox(
                                width: double.infinity,
                                child: FilledButton.icon(
                                  onPressed: state.isBusy
                                      ? null
                                      : _addSubmission,
                                  icon: const Icon(
                                    Icons.note_add_outlined,
                                    size: 18,
                                  ),
                                  label: const Text('تسجيل الإفادة'),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: 12),
                      _Section(
                        title: 'الأدلة',
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'تُرفع الأدلة كملفات خاصة وتُربط بالنزاع كنسخة مقيّدة. لا تُخزَّن نسخة محلية على الجهاز، وتُعرض مؤقتاً عند الطلب فقط.',
                              style: TextStyle(
                                fontSize: 12,
                                height: 1.5,
                                color: context.haretna.textSecondary,
                              ),
                            ),
                            const SizedBox(height: 10),
                            if (dispute.evidence.isEmpty)
                              Text(
                                'لا توجد أدلة مرفوعة.',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  color: context.haretna.textMuted,
                                ),
                              ),
                            for (final evidence in dispute.evidence)
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                leading: Icon(
                                  Icons.attach_file_rounded,
                                  color: context.haretna.textSecondary,
                                ),
                                title: Text(
                                  evidence.variant == 'REDACTED'
                                      ? 'نسخة مقيّدة'
                                      : 'نسخة أصلية',
                                  style: const TextStyle(fontSize: 13),
                                ),
                                subtitle: Text(
                                  '${evidence.visibility} • ${relativeTime(evidence.submittedAt)}',
                                  style: const TextStyle(fontSize: 11.5),
                                ),
                                trailing: TextButton(
                                  onPressed: state.isBusy
                                      ? null
                                      : () => ref
                                          .read(provider.notifier)
                                          .viewEvidence(evidence),
                                  child: const Text('عرض'),
                                ),
                              ),
                            if (state.evidenceBytes != null &&
                                state.evidenceId != null) ...[
                              const SizedBox(height: 8),
                              _EvidencePreview(
                                bytes: state.evidenceBytes!,
                                mediaType: state.evidenceMediaType,
                                onClose: () => ref
                                    .read(provider.notifier)
                                    .closeEvidence(),
                              ),
                            ],
                            if (!dispute.isClosed) ...[
                              const SizedBox(height: 10),
                              OutlinedButton.icon(
                                onPressed:
                                    state.isBusy || _uploading ? null : _uploadEvidence,
                                icon: _uploading
                                    ? const SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                        ),
                                      )
                                    : const Icon(
                                        Icons.upload_file_outlined,
                                        size: 18,
                                      ),
                                label: const Text('رفع دليل من الصور'),
                              ),
                            ],
                          ],
                        ),
                      ),
                      if (dispute.decisions.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        _Section(
                          title: 'القرارات والإشعارات',
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              for (final decision in dispute.decisions)
                                _DecisionTile(
                                  decision: decision,
                                  userId: user?.id,
                                ),
                            ],
                          ),
                        ),
                      ],
                      if (user != null) ...[
                        Builder(
                          builder: (context) {
                            final notice = dispute.appealNoticeFor(user.id);
                            if (notice == null) return const SizedBox.shrink();
                            return Column(
                              children: [
                                const SizedBox(height: 12),
                                _Section(
                                  title: 'الاستئناف',
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'يمكنك تقديم استئناف واحد قبل ${formatDateTime(notice.deadlineAt)}. يتحقق الخادم من الأهلية والمدة.',
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          height: 1.5,
                                          color: context.haretna.textSecondary,
                                        ),
                                      ),
                                      const SizedBox(height: 10),
                                      TextField(
                                        key: const Key('dispute_appeal'),
                                        controller: _appealController,
                                        maxLength: 1000,
                                        maxLines: 3,
                                        decoration: const InputDecoration(
                                          labelText: 'سبب الاستئناف',
                                          alignLabelWithHint: true,
                                        ),
                                      ),
                                      SizedBox(
                                        width: double.infinity,
                                        child: FilledButton.icon(
                                          onPressed: state.isBusy
                                              ? null
                                              : _submitAppeal,
                                          icon: const Icon(
                                            Icons.gavel_outlined,
                                            size: 18,
                                          ),
                                          label: const Text('تقديم الاستئناف'),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            );
                          },
                        ),
                      ],
                      const SizedBox(height: 12),
                      _Banner(
                        color: context.haretna.surfaceLow,
                        icon: Icons.info_outline,
                        text:
                            'لا يوجد في التطبيق أي إجراء إداري أو تعديل لقرار المراجعة. تُعرض لك بياناتك المشاركة في هذه الحالة فقط.',
                      ),
                    ],
                  ),
                ),
    );
  }
}

class _CaseCard extends StatelessWidget {
  final DisputeCase dispute;

  const _CaseCard({required this.dispute});

  @override
  Widget build(BuildContext context) {
    return SwapSurface(
      child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  margin: const EdgeInsetsDirectional.only(end: 10),
                  decoration: BoxDecoration(
                    color: context.haretna.error.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  alignment: Alignment.center,
                  child: Icon(
                    Icons.gavel_rounded,
                    size: 20,
                    color: context.haretna.error,
                  ),
                ),
                Expanded(
                  child: Text(
                    dispute.phase?.label ?? 'حالة غير معروفة',
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                Text(
                  'النسخة ${dispute.version}',
                  style: TextStyle(
                    fontSize: 11.5,
                    color: context.haretna.textMuted,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'فُتح ${formatDateTime(dispute.openedAt)}',
              style: TextStyle(
                fontSize: 12,
                color: context.haretna.textSecondary,
              ),
            ),
            if (dispute.finalOutcome != null) ...[
              const SizedBox(height: 6),
              Text(
                'النتيجة النهائية: ${dispute.finalOutcome!.label}',
                style: const TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
            if (dispute.isClosed && dispute.finalClosedAt != null)
              Text(
                'أُغلق ${formatDateTime(dispute.finalClosedAt)}',
                style: TextStyle(
                  fontSize: 11.5,
                  color: context.haretna.textMuted,
                ),
              ),
          ],
        ),
    );
  }
}

class _SubmissionTile extends StatelessWidget {
  final DisputeSubmission submission;
  final bool isMine;

  const _SubmissionTile({required this.submission, required this.isMine});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: isMine ? context.haretna.primarySurface : context.haretna.surfaceLow,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  isMine ? 'إفادتك' : 'إفادة الطرف الآخر',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              Text(
                relativeTime(submission.submittedAt),
                style: TextStyle(
                  fontSize: 10.5,
                  color: context.haretna.textMuted,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            submission.redactedSummary?.trim().isNotEmpty == true
                ? submission.redactedSummary!
                : 'لا يوجد ملخص مقيّد متاح.',
            style: const TextStyle(fontSize: 13, height: 1.5),
          ),
        ],
      ),
    );
  }
}

class _DecisionTile extends StatelessWidget {
  final DisputeDecision decision;
  final String? userId;

  const _DecisionTile({required this.decision, this.userId});

  @override
  Widget build(BuildContext context) {
    final notice = userId == null ? null : decision.noticeFor(userId!);
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.haretna.surfaceLow,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  decision.outcome?.label ?? 'قرار',
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              Text(
                'النسخة ${decision.version}',
                style: TextStyle(
                  fontSize: 10.5,
                  color: context.haretna.textMuted,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            decision.reason.trim().isEmpty
                ? 'لا يوجد سبب منشور.'
                : decision.reason,
            style: const TextStyle(fontSize: 12.5, height: 1.5),
          ),
          const SizedBox(height: 4),
          Text(
            formatDateTime(decision.decidedAt),
            style: TextStyle(
              fontSize: 10.5,
              color: context.haretna.textMuted,
            ),
          ),
          if (notice != null) ...[
            const SizedBox(height: 6),
            Text(
              'إشعار لك: ${notice.transport ?? 'داخل التطبيق'} • الموعد النهائي ${formatDateTime(notice.deadlineAt)}',
              style: TextStyle(
                fontSize: 11,
                color: context.haretna.textSecondary,
                height: 1.4,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _EvidencePreview extends StatelessWidget {
  final List<int> bytes;
  final String? mediaType;
  final VoidCallback onClose;

  const _EvidencePreview({
    required this.bytes,
    required this.mediaType,
    required this.onClose,
  });

  @override
  Widget build(BuildContext context) {
    final isImage = mediaType == null || mediaType!.startsWith('image/');
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: context.haretna.surfaceLow,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text(
                  'معاينة مؤقتة — لا تُحفظ محلياً',
                  style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.bold),
                ),
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                onPressed: onClose,
                icon: const Icon(Icons.close_rounded, size: 18),
              ),
            ],
          ),
          if (isImage)
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.memory(
                Uint8List.fromList(bytes),
                fit: BoxFit.contain,
                errorBuilder: (_, __, ___) => const Text(
                  'تعذر عرض الصورة.',
                  style: TextStyle(fontSize: 12),
                ),
              ),
            )
          else
            const Text(
              'نوع الملف غير قابل للمعاينة داخل التطبيق.',
              style: TextStyle(fontSize: 12),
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
    'الإفادات': Icons.record_voice_over_outlined,
    'الأدلة': Icons.attach_file_rounded,
    'القرارات والإشعارات': Icons.gavel_outlined,
    'الاستئناف': Icons.balance_outlined,
  };

  @override
  Widget build(BuildContext context) {
    return SwapSection(
      title: title,
      icon: _icons[title] ?? Icons.info_outline_rounded,
      child: child,
    );
  }
}

class _Banner extends StatelessWidget {
  final Color color;
  final IconData icon;
  final String text;
  final Color? textColor;

  const _Banner({
    required this.color,
    required this.icon,
    required this.text,
    this.textColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: textColor ?? context.haretna.textSecondary),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: TextStyle(fontSize: 12.5, height: 1.5, color: textColor),
            ),
          ),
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
            Icon(Icons.gavel_outlined, color: context.haretna.error, size: 46),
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
