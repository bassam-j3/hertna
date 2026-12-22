import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/constants/app_colors.dart';
import '../../domain/entities/category_filter.dart';
import '../../domain/entities/neighborhood.dart';
import '../../domain/entities/post.dart';
import '../controllers/posts_controller.dart';
import '../controllers/posts_state.dart';

/// Label of the "no distance filter" chip; the band chips use
/// [DistanceBand.label] so Home, the map and post cards share one wording.
const String allDistancesLabel = 'كل المسافات';
const String allCategoriesLabel = 'الكل';
const String allNeighborhoodsLabel = 'كل الأحياء';
const String resetFiltersLabel = 'مسح الفلاتر';

/// Search, neighborhood, category and distance filters shared by Home and the
/// neighborhood map. Every control drives [postsControllerProvider], so both
/// screens always show the same filtered set.
///
/// Laid out as a plain column of intrinsic-height rows (no fixed-height chip
/// strips): a chip strip shorter than a Material chip used to let the chips
/// overflow into the feed below and hide the top of the first card.
class FeedFiltersBar extends ConsumerStatefulWidget {
  final Key searchFieldKey;
  final Key neighborhoodFieldKey;

  const FeedFiltersBar({
    super.key,
    this.searchFieldKey = const Key('feed_search'),
    this.neighborhoodFieldKey = const Key('feed_neighborhood'),
  });

  @override
  ConsumerState<FeedFiltersBar> createState() => _FeedFiltersBarState();
}

class _FeedFiltersBarState extends ConsumerState<FeedFiltersBar> {
  late final TextEditingController _search;

  @override
  void initState() {
    super.initState();
    _search = TextEditingController(
      text: ref.read(postsControllerProvider).searchQuery,
    );
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  PostsController get _controller => ref.read(postsControllerProvider.notifier);

  @override
  Widget build(BuildContext context) {
    ref.listen<String>(
      postsControllerProvider.select((state) => state.searchQuery),
      (_, next) {
        if (_search.text.trim() != next) {
          _search.text = next;
          setState(() {});
        }
      },
    );
    final state = ref.watch(postsControllerProvider);
    final neighborhoods =
        ref.watch(neighborhoodsProvider).valueOrNull ?? const <Neighborhood>[];

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
          child: TextField(
            key: widget.searchFieldKey,
            controller: _search,
            textInputAction: TextInputAction.search,
            onSubmitted: _controller.search,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              isDense: true,
              hintText: 'ابحث في طلبات الجيران',
              prefixIcon: const Icon(Icons.search_rounded),
              suffixIcon: _search.text.isEmpty
                  ? null
                  : IconButton(
                      tooltip: 'مسح البحث',
                      onPressed: () {
                        _search.clear();
                        _controller.search('');
                        setState(() {});
                      },
                      icon: const Icon(Icons.close_rounded),
                    ),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 8, 0),
          child: Row(
            children: [
              const Icon(
                Icons.location_on_outlined,
                size: 18,
                color: AppColors.textMuted,
              ),
              const SizedBox(width: 6),
              Expanded(
                child: DropdownButtonHideUnderline(
                  child: DropdownButton<String>(
                    key: widget.neighborhoodFieldKey,
                    value: _neighborhoodValue(state, neighborhoods),
                    isExpanded: true,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.textPrimary,
                    ),
                    items: [
                      const DropdownMenuItem(
                        value: '',
                        child: Text(allNeighborhoodsLabel),
                      ),
                      for (final row in neighborhoods)
                        DropdownMenuItem(
                          value: row.id,
                          child: Text(
                            row.displayName,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: (value) => _controller.setNeighborhood(
                      value == null || value.isEmpty ? null : value,
                    ),
                  ),
                ),
              ),
              if (state.hasActiveFilters)
                TextButton.icon(
                  key: const Key('reset_filters'),
                  onPressed: () {
                    _search.clear();
                    _controller.resetFilters();
                    setState(() {});
                  },
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    foregroundColor: AppColors.error,
                  ),
                  icon: const Icon(Icons.filter_alt_off_outlined, size: 18),
                  label: const Text(resetFiltersLabel),
                ),
            ],
          ),
        ),
        _ChipStrip(
          key: const Key('category_chips'),
          children: [
            _FilterChoice(
              label: allCategoriesLabel,
              selected: state.selectedCategory == null,
              onTap: () => _controller.setCategory(null),
            ),
            for (final category in CategoryFilter.values)
              _FilterChoice(
                label: category.label,
                selected: state.selectedCategory == category,
                onTap: () => _controller.setCategory(
                  state.selectedCategory == category ? null : category,
                ),
              ),
          ],
        ),
        _ChipStrip(
          key: const Key('band_chips'),
          children: [
            _FilterChoice(
              label: allDistancesLabel,
              selected: state.selectedBand == null,
              onTap: () => _controller.setBand(null),
            ),
            for (final band in DistanceBand.values)
              _FilterChoice(
                label: band.label,
                selected: state.selectedBand == band,
                onTap: () => _controller.setBand(
                  state.selectedBand == band ? null : band,
                ),
              ),
          ],
        ),
        const SizedBox(height: 4),
      ],
    );
  }

  String _neighborhoodValue(PostsState state, List<Neighborhood> rows) {
    final selected = state.selectedNeighborhoodId;
    if (selected != null && rows.any((row) => row.id == selected)) {
      return selected;
    }
    return '';
  }
}

class _ChipStrip extends StatelessWidget {
  final List<Widget> children;

  const _ChipStrip({super.key, required this.children});

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
      child: Row(children: children),
    );
  }
}

class _FilterChoice extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _FilterChoice({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsetsDirectional.only(end: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: selected,
        onSelected: (_) => onTap(),
        showCheckmark: false,
        materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
        visualDensity: VisualDensity.compact,
        labelStyle: TextStyle(
          fontSize: 12,
          color:
              selected ? AppColors.onPrimaryContainer : AppColors.textSecondary,
          fontWeight: selected ? FontWeight.bold : FontWeight.w500,
        ),
        selectedColor: AppColors.primaryContainer,
        backgroundColor: AppColors.surfaceLowest,
        side: BorderSide(
          color: selected ? AppColors.primary : AppColors.border,
        ),
      ),
    );
  }
}
