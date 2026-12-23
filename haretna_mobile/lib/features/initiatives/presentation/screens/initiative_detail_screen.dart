import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/utils/display.dart';
import '../../../../shared/widgets/back_navigation.dart';
import '../../../../shared/widgets/haretna_notice.dart';
import '../../../../shared/widgets/haretna_pill.dart';
import '../../../../shared/widgets/haretna_section_card.dart';
import '../../../../shared/widgets/haretna_state_view.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../auth/presentation/widgets/verification_gate.dart';
import '../../data/repositories/initiatives_repository_impl.dart';
import '../../domain/entities/initiative.dart';
import '../controllers/initiatives_controller.dart';
import '../widgets/initiative_widgets.dart';

/// Initiative detail with the two actions residents have: join and leave.
class InitiativeDetailScreen extends ConsumerStatefulWidget {
  final String initiativeId;

  const InitiativeDetailScreen({super.key, required this.initiativeId});

  @override
  ConsumerState<InitiativeDetailScreen> createState() =>
      _InitiativeDetailScreenState();
}

class _InitiativeDetailScreenState
    extends ConsumerState<InitiativeDetailScreen> {
  bool _busy = false;

  String get _id => widget.initiativeId;

  Future<void> _reload() async {
    ref
      ..invalidate(initiativeVenueProvider(_id))
      ..invalidate(initiativeDetailProvider(_id));
    try {
      await ref.read(initiativeDetailProvider(_id).future);
    } catch (_) {
      // The error is shown by the screen itself.
    }
  }

  Future<void> _change({required bool join}) async {
    if (_busy) return;
    if (ref.read(authControllerProvider).isOffline) {
      _showMessage('لا يمكن تنفيذ الإجراء دون اتصال بالخادم.');
      return;
    }
    if (!ensureVerified(context, ref)) return;
    if (!join) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('الانسحاب من المبادرة'),
          content: const Text(
            'سيُتاح مكانك لجار آخر. يمكنك الانضمام مجدداً قبل البدء إن بقي مكان.',
            style: TextStyle(height: 1.5),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('تأكيد الانسحاب'),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
    }

    setState(() => _busy = true);
    try {
      final repository = ref.read(initiativesRepositoryProvider);
      await (join ? repository.join(_id) : repository.leave(_id));
      if (!mounted) return;
      _showMessage(join ? 'انضممت إلى المبادرة.' : 'انسحبت من المبادرة.');
      await _reload();
    } on Failure catch (failure) {
      if (!mounted) return;
      _showMessage(failure.message);
      // Refused because the state changed: show the current one.
      if (failure is ConflictFailure) await _reload();
    } catch (_) {
      if (mounted) _showMessage('تعذر تأكيد الإجراء. حاول مجدداً.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(initiativeDetailProvider(_id));
    return Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(fallback: '/initiatives'),
        title: const Text('تفاصيل المبادرة'),
      ),
      body: RefreshIndicator(
        color: context.haretna.primary,
        onRefresh: _reload,
        child: async.when(
          skipLoadingOnRefresh: true,
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, _) => HaretnaStateView(
            icon: Icons.volunteer_activism_outlined,
            isError: true,
            title: 'تعذر عرض المبادرة',
            message: error is Failure ? error.message : null,
            actionLabel: 'إعادة المحاولة',
            onAction: () => ref.invalidate(initiativeDetailProvider(_id)),
          ),
          data: _content,
        ),
      ),
    );
  }

  Widget _content(Initiative item) {
    final c = context.haretna;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 32),
      children: [
        HaretnaSectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  InitiativeStatusPill(item.status),
                  HaretnaPill(
                    label: item.categoryLabel,
                    tone: HaretnaTone.neutral,
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                item.title,
                style: TextStyle(
                  fontSize: 20,
                  height: 1.4,
                  fontWeight: FontWeight.bold,
                  color: c.textPrimary,
                ),
              ),
              if (item.description.isNotEmpty) ...[
                const SizedBox(height: 8),
                SelectableText(
                  item.description,
                  style: TextStyle(
                    fontSize: 14,
                    height: 1.7,
                    color: c.textPrimary,
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 12),
        HaretnaSectionCard(
          title: 'الموعد والمشاركة',
          icon: Icons.event_outlined,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (item.startsAt != null) ...[
                InitiativeFact(
                  icon: Icons.schedule_rounded,
                  text: 'البداية: ${formatDateTime(item.startsAt)}',
                ),
                const SizedBox(height: 8),
              ],
              if (item.endsAt != null) ...[
                InitiativeFact(
                  icon: Icons.flag_outlined,
                  text: 'النهاية: ${formatDateTime(item.endsAt)}',
                ),
                const SizedBox(height: 8),
              ],
              if (item.neighborhoodLabel != null) ...[
                InitiativeFact(
                  icon: Icons.location_on_outlined,
                  text: item.neighborhoodLabel!,
                ),
                const SizedBox(height: 8),
              ],
              InitiativeParticipants(item),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (item.status.isOpen)
          item.isJoined
              ? _VenueCard(initiativeId: _id)
              : const HaretnaNotice(
                  icon: Icons.lock_outline_rounded,
                  text: 'يظهر مكان اللقاء للمشاركين فقط بعد الانضمام.',
                ),
        if (item.status == InitiativeStatus.cancelled)
          HaretnaNotice(
            icon: Icons.cancel_outlined,
            tone: HaretnaTone.error,
            text: item.cancelReason == null
                ? 'أُلغيت هذه المبادرة.'
                : 'أُلغيت هذه المبادرة. السبب: ${item.cancelReason}',
          ),
        const SizedBox(height: 20),
        _action(item),
      ],
    );
  }

  Widget _action(Initiative item) {
    if (!item.canChangeMembership) {
      if (!item.isJoined || item.status == InitiativeStatus.cancelled) {
        return const SizedBox.shrink();
      }
      return HaretnaNotice(
        icon: Icons.check_circle_outline_rounded,
        tone: HaretnaTone.primary,
        text: item.status == InitiativeStatus.active
            ? 'أنت مشارك في هذه المبادرة. لا يمكن الانسحاب بعد بدئها.'
            : 'شاركت في هذه المبادرة.',
      );
    }
    final spinner = _busy
        ? const SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(strokeWidth: 2),
          )
        : null;
    if (item.isJoined) {
      return OutlinedButton.icon(
        key: const Key('initiative_leave'),
        onPressed: _busy ? null : () => _change(join: false),
        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
        icon: spinner ?? const Icon(Icons.logout_rounded),
        label: const Text('الانسحاب من المبادرة'),
      );
    }
    final c = context.haretna;
    return FilledButton.icon(
      key: const Key('initiative_join'),
      onPressed: _busy || item.isFull ? null : () => _change(join: true),
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(52),
        backgroundColor: c.primaryFill,
        foregroundColor: c.onPrimaryFill,
      ),
      icon: spinner ?? const Icon(Icons.volunteer_activism_outlined),
      label: Text(item.isFull ? 'اكتمل عدد المشاركين' : 'الانضمام إلى المبادرة'),
    );
  }
}

class _VenueCard extends ConsumerWidget {
  final String initiativeId;

  const _VenueCard({required this.initiativeId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final venue = ref.watch(initiativeVenueProvider(initiativeId));
    return HaretnaSectionCard(
      title: 'مكان اللقاء',
      icon: Icons.place_outlined,
      child: venue.when(
        loading: () => const InitiativeFact(
          icon: Icons.hourglass_empty_rounded,
          text: 'جارٍ تحميل المكان…',
        ),
        error: (_, __) => const InitiativeFact(
          icon: Icons.error_outline_rounded,
          text: 'تعذر الاتصال لتحميل المكان. اسحب للأسفل للمحاولة مجدداً.',
        ),
        data: (location) => InitiativeFact(
          icon: Icons.location_on_outlined,
          text: location ?? 'لم يُحدَّد مكان اللقاء بعد',
        ),
      ),
    );
  }
}
