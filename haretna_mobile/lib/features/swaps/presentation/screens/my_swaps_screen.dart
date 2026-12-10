import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../core/utils/display.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/swap.dart';
import '../controllers/swaps_controller.dart';
import '../controllers/swaps_state.dart';
import '../widgets/swap_card.dart';

class MySwapsScreen extends ConsumerWidget {
  const MySwapsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(swapsControllerProvider);
    final auth = ref.watch(authControllerProvider);
    final user = auth.user;

    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('التبادلات'),
          actions: [
            IconButton(
              tooltip: 'الإشعارات',
              onPressed: () => context.push('/notifications'),
              icon: const Icon(Icons.notifications_none_rounded),
            ),
          ],
          bottom: const TabBar(
            tabs: [
              Tab(text: 'طلباتي'),
              Tab(text: 'ما أساعد به'),
            ],
          ),
        ),
        body: RefreshIndicator(
          color: AppColors.primary,
          onRefresh: () =>
              ref.read(swapsControllerProvider.notifier).refresh(),
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(top: 12, bottom: 32),
            children: [
              if (auth.isOffline)
                Container(
                  margin: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.urgentHeroBg,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Text(
                    'وضع غير متصل: لا يمكن تنفيذ إجراءات على التبادلات. لا تُعرض بيانات اتصال أو نقاط لقاء محفوظة.',
                    style: TextStyle(fontSize: 12.5),
                  ),
                ),
              _SummaryHeader(
                name: user?.name ?? 'جار',
                neighborhood: user?.neighborhood ?? 'حي غير محدد',
                ratingAverage: user?.ratingAverage,
                ratingCount: user?.ratingCount ?? 0,
                completedHelpCount: user?.completedHelpCount ?? 0,
                phoneVerified: user?.hasVerifiedPhone ?? false,
              ),
              const SizedBox(height: 8),
              if (state.isLoading)
                const Padding(
                  padding: EdgeInsets.all(32),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (state.status == SwapsStatus.error && state.isEmpty)
                _ErrorView(
                  message: state.errorMessage ?? 'تعذر تحميل التبادلات.',
                  onRetry: () => ref
                      .read(swapsControllerProvider.notifier)
                      .loadMySwaps(),
                )
              else ...[
                if (state.errorMessage != null)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Text(
                      state.errorMessage!,
                      style: const TextStyle(
                        color: AppColors.error,
                        fontSize: 12.5,
                      ),
                    ),
                  ),
                SizedBox(
                  height: 400,
                  child: TabBarView(
                    children: [
                      _SwapList(
                        swaps: state.asRequester,
                        emptyText:
                            'لا توجد طلبات مساعدة لك بعد. أنشئ طلباً من الرئيسية ثم تابع من يقدم المساعدة.',
                      ),
                      _SwapList(
                        swaps: state.asHelper,
                        emptyText:
                            'لم تتقدم لمساعدة أي طلب بعد. افتح طلباً من الرئيسية وقدّم مساعدتك.',
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _SwapList extends StatelessWidget {
  final List<SwapSnapshot> swaps;
  final String emptyText;

  const _SwapList({required this.swaps, required this.emptyText});

  @override
  Widget build(BuildContext context) {
    if (swaps.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(32),
        children: [
          const Icon(
            Icons.handshake_outlined,
            size: 56,
            color: AppColors.textMuted,
          ),
          const SizedBox(height: 12),
          Text(
            emptyText,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 13,
              height: 1.6,
              color: AppColors.textSecondary,
            ),
          ),
        ],
      );
    }
    return ListView.builder(
      physics: const AlwaysScrollableScrollPhysics(),
      itemCount: swaps.length,
      itemBuilder: (context, index) {
        final swap = swaps[index];
        return SwapCard(
          swap: swap,
          onTap: () => context.push('/exchanges/${swap.id}'),
        );
      },
    );
  }
}

class _SummaryHeader extends StatelessWidget {
  final String name;
  final String neighborhood;
  final double? ratingAverage;
  final int ratingCount;
  final int completedHelpCount;
  final bool phoneVerified;

  const _SummaryHeader({
    required this.name,
    required this.neighborhood,
    required this.ratingAverage,
    required this.ratingCount,
    required this.completedHelpCount,
    required this.phoneVerified,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const CircleAvatar(
                  radius: 22,
                  backgroundColor: AppColors.primarySurface,
                  child: Icon(Icons.person_outline, color: AppColors.primary),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        name,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        neighborhood,
                        style: const TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                if (phoneVerified)
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: AppColors.primarySurface,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: const Text(
                      'هاتف موثّق',
                      style: TextStyle(
                        fontSize: 10.5,
                        color: AppColors.primaryDeep,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: _Metric(
                    value: ratingText(ratingAverage, ratingCount),
                    label: 'التقييم الموثّق',
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _Metric(
                    value: '$completedHelpCount',
                    label: 'مساعدات مكتملة موثّقة',
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _Metric extends StatelessWidget {
  final String value;
  final String label;

  const _Metric({required this.value, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: AppColors.surfaceLow,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            value,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.bold,
              color: AppColors.primaryDeep,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            style: const TextStyle(
              fontSize: 10.5,
              color: AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}

class _ErrorView extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const _ErrorView({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(32),
      child: Column(
        children: [
          const Icon(Icons.error_outline, color: AppColors.error, size: 42),
          const SizedBox(height: 10),
          Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13, height: 1.5),
          ),
          const SizedBox(height: 12),
          OutlinedButton(onPressed: onRetry, child: const Text('إعادة المحاولة')),
        ],
      ),
    );
  }
}
