import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/theme/haretna_colors.dart';
import '../../../../shared/widgets/back_navigation.dart';
import '../../../../shared/widgets/haretna_state_view.dart';
import '../../domain/entities/initiative.dart';
import '../controllers/initiatives_controller.dart';
import '../widgets/initiative_widgets.dart';

/// Neighborhood initiatives: running and upcoming first, then past ones.
class InitiativesScreen extends ConsumerWidget {
  const InitiativesScreen({super.key});

  Future<void> _open(BuildContext context, WidgetRef ref, String id) async {
    await context.push('/initiatives/$id');
    // The viewer may have joined or left there.
    if (context.mounted) ref.invalidate(initiativesProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.haretna;
    final rows = ref.watch(initiativesProvider);
    Future<void> refresh() async {
      ref.invalidate(initiativesProvider);
      try {
        await ref.read(initiativesProvider.future);
      } catch (_) {
        // The error is shown by the screen itself.
      }
    }

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(),
        title: const Text('مبادرات الحي'),
      ),
      body: RefreshIndicator(
        color: c.primary,
        onRefresh: refresh,
        child: rows.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, _) => HaretnaStateView(
            icon: Icons.wifi_off_rounded,
            isError: true,
            title: 'تعذر تحميل المبادرات',
            message: error is Failure ? error.message : null,
            actionLabel: 'إعادة المحاولة',
            onAction: () => ref.invalidate(initiativesProvider),
          ),
          data: (items) => items.isEmpty
              ? const HaretnaStateView(
                  key: Key('initiatives_empty'),
                  icon: Icons.volunteer_activism_outlined,
                  title: 'لا توجد مبادرات حالياً',
                  message:
                      'تظهر هنا مبادرات الأحياء بعد أن تعتمدها اللجنة. اسحب للأسفل للتحديث.',
                )
              : _list(context, ref, items),
        ),
      ),
    );
  }

  Widget _list(BuildContext context, WidgetRef ref, List<Initiative> items) {
    final open = items.where((item) => item.status.isOpen).toList();
    final past = items.where((item) => !item.status.isOpen).toList();
    Widget card(Initiative item) => InitiativeCard(
          key: Key('initiative_${item.id}'),
          initiative: item,
          onTap: () => _open(context, ref, item.id),
        );
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.only(top: 10, bottom: 28),
      children: [
        if (open.isNotEmpty) const _SectionTitle('الجارية والقادمة'),
        ...open.map(card),
        if (past.isNotEmpty) const _SectionTitle('مبادرات سابقة'),
        ...past.map(card),
      ],
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String text;

  const _SectionTitle(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 4),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.bold,
          color: context.haretna.textPrimary,
        ),
      ),
    );
  }
}
