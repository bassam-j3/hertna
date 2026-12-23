import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../domain/entities/neighborhood.dart';
import '../../domain/neighborhood_groups.dart';
import '../controllers/posts_controller.dart';

/// Searchable neighborhood list grouped by city, with one chip per city, so a
/// long list never has to be scrolled through.
///
/// It reads [source] itself and refreshes it on opening, so it fills in when
/// the list was still loading, recovers from an earlier failure, and shows
/// neighborhoods added since the app started.
class NeighborhoodPickerSheet extends ConsumerStatefulWidget {
  final AutoDisposeFutureProvider<List<Neighborhood>> source;
  final String? selectedId;

  /// Offers this label as a "no neighborhood" choice (returned as '').
  final String? allLabel;

  const NeighborhoodPickerSheet({
    super.key,
    required this.source,
    this.selectedId,
    this.allLabel,
  });

  /// The chosen neighborhood's ID, '' for [allLabel], or null if dismissed.
  static Future<String?> show(
    BuildContext context, {
    AutoDisposeFutureProvider<List<Neighborhood>>? source,
    String? selectedId,
    String? allLabel,
  }) {
    return showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: context.haretna.surfaceLow,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => NeighborhoodPickerSheet(
        source: source ?? neighborhoodsProvider,
        selectedId: selectedId,
        allLabel: allLabel,
      ),
    );
  }

  @override
  ConsumerState<NeighborhoodPickerSheet> createState() =>
      _NeighborhoodPickerSheetState();
}

class _NeighborhoodPickerSheetState
    extends ConsumerState<NeighborhoodPickerSheet> {
  final _search = TextEditingController();
  String? _city;

  @override
  void initState() {
    super.initState();
    final loaded = ref.read(widget.source);
    for (final row in loaded.valueOrNull ?? const <Neighborhood>[]) {
      if (row.id == widget.selectedId) _city = row.city;
    }
    // Rows already shown stay on screen while the list is read again.
    if (!loaded.isLoading) scheduleMicrotask(_reload);
  }

  void _reload() {
    if (mounted) ref.invalidate(widget.source);
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final media = MediaQuery.of(context);
    final list = ref.watch(widget.source);
    final neighborhoods = list.valueOrNull ?? const <Neighborhood>[];
    final cities = citiesOf(neighborhoods);
    final groups = groupNeighborhoods(
      neighborhoods,
      city: _city,
      search: _search.text,
    );
    final rows = <Widget>[
      if (widget.allLabel != null)
        _tile(
          key: const Key('neighborhood_option_all'),
          label: widget.allLabel!,
          selected: widget.selectedId == null || widget.selectedId!.isEmpty,
          value: '',
        ),
      if (neighborhoods.isEmpty && list.isLoading)
        const Padding(
          padding: EdgeInsets.symmetric(vertical: 28),
          child: Center(child: CircularProgressIndicator()),
        )
      else if (neighborhoods.isEmpty)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 20),
          child: Column(
            children: [
              Text(
                'تعذر تحميل قائمة الأحياء. تحقق من الاتصال.',
                textAlign: TextAlign.center,
                style: TextStyle(color: c.textSecondary),
              ),
              TextButton(
                key: const Key('neighborhood_retry'),
                onPressed: _reload,
                child: const Text('إعادة المحاولة'),
              ),
            ],
          ),
        )
      else if (groups.isEmpty)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 28),
          child: Text(
            'لا يوجد حي بهذا الاسم.',
            textAlign: TextAlign.center,
            style: TextStyle(color: c.textSecondary),
          ),
        ),
      for (final group in groups.entries) ...[
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 4),
          child: Text(
            group.key,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.bold,
              color: c.textSecondary,
            ),
          ),
        ),
        for (final row in group.value)
          _tile(
            key: Key('neighborhood_option_${row.id}'),
            label: row.name,
            selected: row.id == widget.selectedId,
            value: row.id,
          ),
      ],
    ];

    return Padding(
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: SizedBox(
        height: (media.size.height - media.viewInsets.bottom) * 0.85,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(20, 10, 8, 4),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'اختر الحي',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            color: c.primary,
                            fontWeight: FontWeight.bold,
                          ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'إغلاق',
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: TextField(
                key: const Key('neighborhood_search'),
                controller: _search,
                textInputAction: TextInputAction.search,
                // Typing looks through every city, not only the open one.
                onChanged: (_) => setState(() => _city = null),
                decoration: InputDecoration(
                  isDense: true,
                  filled: true,
                  fillColor: c.card,
                  hintText: 'ابحث عن حي',
                  prefixIcon:
                      Icon(Icons.search_rounded, color: c.textSecondary),
                ),
              ),
            ),
            if (cities.length > 1)
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(20, 10, 20, 2),
                child: Row(
                  children: [
                    for (final city in [null, ...cities])
                      Padding(
                        padding: const EdgeInsetsDirectional.only(end: 8),
                        child: ChoiceChip(
                          key: Key('neighborhood_city_${city ?? 'all'}'),
                          label: Text(city ?? 'كل المدن'),
                          selected: _city == city,
                          onSelected: (_) => setState(() => _city = city),
                          showCheckmark: false,
                          shape: const StadiumBorder(),
                          labelStyle: TextStyle(
                            fontSize: 13,
                            fontWeight: _city == city
                                ? FontWeight.bold
                                : FontWeight.w500,
                            color:
                                _city == city ? c.onPrimaryFill : c.textPrimary,
                          ),
                          selectedColor: c.primaryFill,
                          backgroundColor: c.card,
                          side: BorderSide(
                            color: _city == city ? c.primaryFill : c.border,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            Expanded(
              child: ListView.builder(
                padding: const EdgeInsets.only(bottom: 20),
                itemCount: rows.length,
                itemBuilder: (_, index) => rows[index],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _tile({
    required Key key,
    required String label,
    required bool selected,
    required String value,
  }) {
    final c = context.haretna;
    return Material(
      key: key,
      color: Colors.transparent,
      child: ListTile(
        dense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 20),
        selected: selected,
        selectedColor: c.primary,
        selectedTileColor: c.primarySurface,
        title: Text(
          label,
          style: TextStyle(
            fontSize: 14.5,
            fontWeight: selected ? FontWeight.bold : FontWeight.w500,
            color: selected ? c.primary : c.textPrimary,
          ),
        ),
        trailing: selected ? const Icon(Icons.check_rounded, size: 20) : null,
        onTap: () => Navigator.pop(context, value),
      ),
    );
  }
}
