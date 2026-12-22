import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/utils/display.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/swap.dart';
import '../controllers/swaps_controller.dart';
import '../controllers/swaps_state.dart';
import '../widgets/swap_card.dart';
import '../widgets/swap_ui.dart';

/// Exchanges dashboard (Stitch v2): a profile summary, role tabs
/// ('طلباتي' / 'ما أساعد به') and status segments (الكل / نشطة / بانتظار /
/// منتهية) over timeline-style exchange cards.
class MySwapsScreen extends ConsumerStatefulWidget {
  const MySwapsScreen({super.key});

  @override
  ConsumerState<MySwapsScreen> createState() => _MySwapsScreenState();
}

class _MySwapsScreenState extends ConsumerState<MySwapsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  SwapBucket _bucket = SwapBucket.all;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _tabs.addListener(() {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final state = ref.watch(swapsControllerProvider);
    final auth = ref.watch(authControllerProvider);
    final user = auth.user;

    final asHelper = _tabs.index == 1;
    final roleSwaps = asHelper ? state.asHelper : state.asRequester;
    final visible = roleSwaps.where(_bucket.contains).toList(growable: false);

    return Scaffold(
      appBar: AppBar(
        title: const Text('التبادلات'),
        actions: [
          IconButton(
            tooltip: 'الإشعارات',
            onPressed: () => context.push('/notifications'),
            icon: const Icon(Icons.notifications_none_rounded),
          ),
        ],
      ),
      body: RefreshIndicator(
        color: c.primary,
        onRefresh: () => ref.read(swapsControllerProvider.notifier).refresh(),
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              sliver: SliverList.list(
                children: [
                  if (auth.isOffline)
                    const SwapBanner(
                      tone: SwapBannerTone.warning,
                      icon: Icons.wifi_off_rounded,
                      text:
                          'وضع غير متصل: لا يمكن تنفيذ إجراءات على التبادلات. لا تُعرض بيانات اتصال أو نقاط لقاء محفوظة.',
                      margin: EdgeInsets.only(bottom: 12),
                    ),
                  _SummaryHeader(
                    name: user?.name ?? 'جار',
                    neighborhood: user?.neighborhood ?? 'حي غير محدد',
                    ratingAverage: user?.ratingAverage,
                    ratingCount: user?.ratingCount ?? 0,
                    completedHelpCount: user?.completedHelpCount ?? 0,
                    phoneVerified: user?.hasVerifiedPhone ?? false,
                  ),
                  const SizedBox(height: 16),
                  _RoleTabs(
                    controller: _tabs,
                    requesterCount: state.asRequester.length,
                    helperCount: state.asHelper.length,
                  ),
                  const SizedBox(height: 10),
                  _BucketChips(
                    selected: _bucket,
                    swaps: roleSwaps,
                    onSelected: (bucket) => setState(() => _bucket = bucket),
                  ),
                  const SizedBox(height: 6),
                ],
              ),
            ),
            if (state.isLoading)
              const SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.all(32),
                  child: Center(child: CircularProgressIndicator()),
                ),
              )
            else if (state.status == SwapsStatus.error && state.isEmpty)
              SliverToBoxAdapter(
                child: _ErrorView(
                  message: state.errorMessage ?? 'تعذر تحميل التبادلات.',
                  onRetry: () =>
                      ref.read(swapsControllerProvider.notifier).loadMySwaps(),
                ),
              )
            else ...[
              if (state.errorMessage != null)
                SliverPadding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  sliver: SliverToBoxAdapter(
                    child: SwapBanner(
                      tone: SwapBannerTone.error,
                      icon: Icons.error_outline,
                      text: state.errorMessage!,
                    ),
                  ),
                ),
              if (visible.isEmpty)
                SliverToBoxAdapter(
                  child: _EmptyView(
                    text: roleSwaps.isEmpty
                        ? (asHelper
                            ? 'لم تتقدم لمساعدة أي طلب بعد. افتح طلباً من الرئيسية وقدّم مساعدتك.'
                            : 'لا توجد طلبات مساعدة لك بعد. أنشئ طلباً من الرئيسية ثم تابع من يقدم المساعدة.')
                        : 'لا توجد تبادلات في تصنيف «${_bucket.label}».',
                  ),
                )
              else
                SliverList.builder(
                  itemCount: visible.length,
                  itemBuilder: (context, index) {
                    final swap = visible[index];
                    return SwapCard(
                      swap: swap,
                      onTap: () => context.push('/exchanges/${swap.id}'),
                    );
                  },
                ),
            ],
            const SliverToBoxAdapter(child: SizedBox(height: 32)),
          ],
        ),
      ),
    );
  }
}

/// Pill-style role switcher.
class _RoleTabs extends StatelessWidget {
  final TabController controller;
  final int requesterCount;
  final int helperCount;

  const _RoleTabs({
    required this.controller,
    required this.requesterCount,
    required this.helperCount,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: c.surfaceLow,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: context.isDarkMode ? c.border : c.border.withValues(alpha: 0.4),
        ),
      ),
      child: TabBar(
        controller: controller,
        indicatorSize: TabBarIndicatorSize.tab,
        indicator: BoxDecoration(
          color: c.primaryFill,
          borderRadius: BorderRadius.circular(12),
        ),
        labelColor: c.onPrimaryFill,
        unselectedLabelColor: c.textSecondary,
        dividerColor: Colors.transparent,
        splashBorderRadius: BorderRadius.circular(12),
        labelPadding: const EdgeInsets.symmetric(horizontal: 6),
        tabs: [
          _RoleTab(
            icon: Icons.inbox_outlined,
            label: 'طلباتي',
            count: requesterCount,
          ),
          _RoleTab(
            icon: Icons.volunteer_activism_outlined,
            label: 'ما أساعد به',
            count: helperCount,
          ),
        ],
      ),
    );
  }
}

class _RoleTab extends StatelessWidget {
  final IconData icon;
  final String label;
  final int count;

  const _RoleTab({
    required this.icon,
    required this.label,
    required this.count,
  });

  @override
  Widget build(BuildContext context) {
    return Tab(
      height: 44,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 18),
          const SizedBox(width: 6),
          Flexible(
            child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
          if (count > 0) ...[
            const SizedBox(width: 6),
            Semantics(
              label: '$count',
              child: Text(
                '($count)',
                textScaler: TextScaler.noScaling,
                style: const TextStyle(fontSize: 12),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _BucketChips extends StatelessWidget {
  final SwapBucket selected;
  final List<SwapSnapshot> swaps;
  final ValueChanged<SwapBucket> onSelected;

  const _BucketChips({
    required this.selected,
    required this.swaps,
    required this.onSelected,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return SingleChildScrollView(
      key: const Key('swap_buckets'),
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (final bucket in SwapBucket.values) ...[
            ChoiceChip(
              label: Text(
                '${bucket.label} ${swaps.where(bucket.contains).length}',
              ),
              selected: bucket == selected,
              showCheckmark: false,
              onSelected: (_) => onSelected(bucket),
              labelStyle: TextStyle(
                fontSize: 12.5,
                fontWeight:
                    bucket == selected ? FontWeight.w700 : FontWeight.w500,
                color: bucket == selected ? c.onPrimaryFill : c.textSecondary,
              ),
              selectedColor: c.primaryFill,
              backgroundColor: c.card,
              side: BorderSide(
                color: bucket == selected ? c.primaryFill : c.border,
              ),
              shape: const StadiumBorder(),
            ),
            const SizedBox(width: 8),
          ],
        ],
      ),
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
    final c = context.haretna;
    return SwapSurface(
      padding: EdgeInsets.zero,
      child: Stack(
        children: [
          // Decorative tinted band, as in the Stitch user header.
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: 56,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.primary.withValues(
                  alpha: context.isDarkMode ? 0.12 : 0.06,
                ),
                borderRadius:
                    const BorderRadius.vertical(top: Radius.circular(19)),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Stack(
                      clipBehavior: Clip.none,
                      children: [
                        CircleAvatar(
                          radius: 26,
                          backgroundColor: c.primarySurface,
                          child: Icon(
                            Icons.person_outline_rounded,
                            color: c.primary,
                            size: 28,
                          ),
                        ),
                        if (phoneVerified)
                          PositionedDirectional(
                            bottom: -2,
                            end: -2,
                            child: Container(
                              padding: const EdgeInsets.all(3),
                              decoration: BoxDecoration(
                                color: c.primaryFill,
                                shape: BoxShape.circle,
                                border: Border.all(color: c.card, width: 2),
                              ),
                              child: Icon(
                                Icons.verified_rounded,
                                size: 12,
                                color: c.onPrimaryFill,
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.bold,
                              color: c.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Row(
                            children: [
                              Icon(
                                Icons.place_outlined,
                                size: 14,
                                color: c.textSecondary,
                              ),
                              const SizedBox(width: 3),
                              Expanded(
                                child: Text(
                                  neighborhood,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    color: c.textSecondary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (phoneVerified) ...[
                  const SizedBox(height: 10),
                  SwapPill(
                    label: 'هاتف موثّق',
                    color: c.primary,
                    icon: Icons.phone_android_rounded,
                  ),
                ],
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: _Metric(
                        value: ratingText(ratingAverage, ratingCount),
                        label: 'التقييم الموثّق',
                        icon: Icons.star_rounded,
                        color: c.brandGold,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _Metric(
                        value: '$completedHelpCount',
                        label: 'مساعدات مكتملة موثّقة',
                        icon: Icons.task_alt_rounded,
                        color: c.primary,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Metric extends StatelessWidget {
  final String value;
  final String label;
  final IconData icon;
  final Color color;

  const _Metric({
    required this.value,
    required this.label,
    required this.icon,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: c.surfaceLow,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: context.isDarkMode ? c.border : c.border.withValues(alpha: 0.35),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 16, color: color),
              const SizedBox(width: 4),
              Expanded(
                child: Text(
                  value,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.bold,
                    color: c.primaryDeep,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Text(
            label,
            style: TextStyle(fontSize: 11, color: c.textSecondary),
          ),
        ],
      ),
    );
  }
}

class _EmptyView extends StatelessWidget {
  final String text;

  const _EmptyView({required this.text});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Padding(
      padding: const EdgeInsets.fromLTRB(32, 28, 32, 16),
      child: Column(
        children: [
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(
              color: c.primarySurface.withValues(
                alpha: context.isDarkMode ? 0.7 : 0.6,
              ),
              shape: BoxShape.circle,
            ),
            alignment: Alignment.center,
            child: Icon(Icons.handshake_outlined, size: 36, color: c.primary),
          ),
          const SizedBox(height: 14),
          Text(
            text,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13,
              height: 1.6,
              color: c.textSecondary,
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
    final c = context.haretna;
    return Padding(
      padding: const EdgeInsets.all(32),
      child: Column(
        children: [
          Icon(Icons.error_outline, color: c.error, size: 42),
          const SizedBox(height: 10),
          Text(
            message,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, height: 1.5, color: c.textPrimary),
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: onRetry,
            child: const Text('إعادة المحاولة'),
          ),
        ],
      ),
    );
  }
}
