import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../shared/widgets/haretna_segmented_toggle.dart';
import '../../domain/entities/category_filter.dart';
import '../../domain/entities/neighborhood.dart';
import '../../domain/entities/post.dart';
import '../controllers/posts_controller.dart';
import '../controllers/posts_state.dart';
import 'neighborhood_picker.dart';

/// Label of the "no distance filter" chip; the band chips use
/// [DistanceBand.label] so Home, the map and post cards share one wording.
const String allDistancesLabel = 'كل المسافات';
const String allCategoriesLabel = 'الكل';
const String allNeighborhoodsLabel = 'كل الأحياء';
const String resetFiltersLabel = 'مسح الفلاتر';
const String allRequestsLabel = 'كل الطلبات';
const String myRequestsLabel = 'طلباتي';

/// Search, neighborhood, category and distance filters shared by Home and the
/// neighborhood map. Every control drives [postsControllerProvider], so both
/// screens always show the same filtered set.
///
/// Laid out as a plain column of intrinsic-height rows (no fixed-height chip
/// strips): a chip strip shorter than a Material chip used to let the chips
/// overflow into the feed below and hide the top of the first card.
///
/// With [showScopeToggle] (Home) a 'كل الطلبات' / 'طلباتي' switch sits on
/// top. In 'طلباتي' the neighborhood and distance filters are hidden (they
/// describe other people's requests); search and category keep working.
class FeedFiltersBar extends ConsumerStatefulWidget {
  final Key searchFieldKey;
  final Key neighborhoodFieldKey;
  final bool showScopeToggle;

  const FeedFiltersBar({
    super.key,
    this.searchFieldKey = const Key('feed_search'),
    this.neighborhoodFieldKey = const Key('feed_neighborhood'),
    this.showScopeToggle = false,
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
    final c = context.haretna;
    final mine = state.isMine;
    final resetButton = TextButton.icon(
      key: const Key('reset_filters'),
      onPressed: () {
        _search.clear();
        _controller.resetFilters();
        setState(() {});
      },
      style: TextButton.styleFrom(
        visualDensity: VisualDensity.compact,
        foregroundColor: c.error,
      ),
      icon: const Icon(Icons.filter_alt_off_outlined, size: 18),
      label: const Text(resetFiltersLabel),
    );

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.showScopeToggle)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: HaretnaSegmentedToggle<FeedScope>(
              key: const Key('feed_scope_toggle'),
              selected: state.scope,
              onChanged: _controller.setScope,
              segments: const [
                HaretnaSegment(
                  key: Key('feed_scope_all'),
                  value: FeedScope.all,
                  label: allRequestsLabel,
                  icon: Icons.groups_outlined,
                ),
                HaretnaSegment(
                  key: Key('feed_scope_mine'),
                  value: FeedScope.mine,
                  label: myRequestsLabel,
                  icon: Icons.person_outline_rounded,
                ),
              ],
            ),
          ),
        Padding(
          padding:
              EdgeInsets.fromLTRB(16, widget.showScopeToggle ? 10 : 12, 16, 0),
          child: TextField(
            key: widget.searchFieldKey,
            controller: _search,
            textInputAction: TextInputAction.search,
            onSubmitted: _controller.search,
            onChanged: (_) => setState(() {}),
            style: TextStyle(fontSize: 14, color: c.textPrimary),
            decoration: InputDecoration(
              isDense: true,
              filled: true,
              fillColor: c.surfaceLow,
              hintText: mine ? 'ابحث في طلباتي' : 'ابحث في طلبات الجيران',
              contentPadding:
                  const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              prefixIcon: Icon(Icons.search_rounded, color: c.textSecondary),
              border: _pillBorder(Colors.transparent),
              enabledBorder: _pillBorder(c.border.withValues(alpha: 0.6)),
              focusedBorder: _pillBorder(c.primary, width: 1.5),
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
        if (mine)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
            child: Align(
              alignment: AlignmentDirectional.centerEnd,
              child: resetButton,
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Row(
              children: [
                Expanded(
                  child: Container(
                    padding:
                        const EdgeInsetsDirectional.only(start: 12, end: 8),
                    decoration: BoxDecoration(
                      color: c.surfaceLow,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          Icons.location_on_outlined,
                          size: 18,
                          color: c.primary,
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: InkWell(
                            key: widget.neighborhoodFieldKey,
                            onTap: () => _pickNeighborhood(
                              state,
                              neighborhoods,
                            ),
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(minHeight: 48),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      _neighborhoodLabel(state, neighborhoods),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w600,
                                        color: c.textPrimary,
                                      ),
                                    ),
                                  ),
                                  Icon(
                                    Icons.expand_more_rounded,
                                    color: c.textSecondary,
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                if (state.hasActiveFilters) ...[
                  const SizedBox(width: 4),
                  resetButton,
                ],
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
        if (!mine)
          _ChipStrip(
            key: const Key('band_chips'),
            leading: 'المسافة:',
            children: [
              _FilterChoice(
                label: allDistancesLabel,
                selected: state.selectedBand == null,
                outlined: true,
                onTap: () => _controller.setBand(null),
              ),
              for (final band in DistanceBand.values)
                _FilterChoice(
                  label: band.label,
                  selected: state.selectedBand == band,
                  outlined: true,
                  onTap: () => _controller.setBand(
                    state.selectedBand == band ? null : band,
                  ),
                ),
            ],
          ),
        const SizedBox(height: 10),
      ],
    );
  }

  OutlineInputBorder _pillBorder(Color color, {double width = 1}) {
    return OutlineInputBorder(
      borderRadius: BorderRadius.circular(999),
      borderSide: BorderSide(color: color, width: width),
    );
  }

  String _neighborhoodLabel(PostsState state, List<Neighborhood> rows) {
    for (final row in rows) {
      if (row.id == state.selectedNeighborhoodId) return row.displayName;
    }
    return allNeighborhoodsLabel;
  }

  Future<void> _pickNeighborhood(
    PostsState state,
    List<Neighborhood> rows,
  ) async {
    final picked = await NeighborhoodPickerSheet.show(
      context,
      neighborhoods: rows,
      selectedId: state.selectedNeighborhoodId,
      allLabel: allNeighborhoodsLabel,
    );
    if (picked == null || !mounted) return;
    _controller.setNeighborhood(picked.isEmpty ? null : picked);
  }
}

class _ChipStrip extends StatelessWidget {
  final List<Widget> children;

  /// Optional muted caption before the chips (e.g. "المسافة:").
  final String? leading;

  const _ChipStrip({super.key, required this.children, this.leading});

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
      child: Row(
        children: [
          if (leading != null)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 8),
              child: Text(
                leading!,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: context.haretna.textSecondary,
                ),
              ),
            ),
          ...children,
        ],
      ),
    );
  }
}

/// Stitch v2 filter pill. Category pills are solid (selected = secondary
/// brown/orange, like the mock's "الكل"); distance pills are outlined
/// (selected = green container, like the mock's radius control).
class _FilterChoice extends StatelessWidget {
  final String label;
  final bool selected;
  final bool outlined;
  final VoidCallback onTap;

  const _FilterChoice({
    required this.label,
    required this.selected,
    required this.onTap,
    this.outlined = false,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final scheme = Theme.of(context).colorScheme;
    final Color background;
    final Color selectedBackground;
    final Color foreground;
    final Color border;
    if (outlined) {
      background = c.card;
      selectedBackground = c.primaryContainer;
      foreground = selected ? c.onPrimaryContainer : c.textSecondary;
      border = selected ? c.primaryContainer : c.border;
    } else {
      background = c.surfaceContainer;
      selectedBackground = scheme.secondary;
      foreground = selected ? scheme.onSecondary : c.textPrimary;
      border = selected ? scheme.secondary : Colors.transparent;
    }
    return Padding(
      padding: const EdgeInsetsDirectional.only(end: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: selected,
        onSelected: (_) => onTap(),
        showCheckmark: false,
        materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
        visualDensity: VisualDensity.compact,
        shape: const StadiumBorder(),
        padding: const EdgeInsets.symmetric(horizontal: 6),
        labelStyle: TextStyle(
          fontSize: 12.5,
          color: foreground,
          fontWeight: selected ? FontWeight.bold : FontWeight.w500,
        ),
        selectedColor: selectedBackground,
        backgroundColor: background,
        side: BorderSide(color: border),
      ),
    );
  }
}
