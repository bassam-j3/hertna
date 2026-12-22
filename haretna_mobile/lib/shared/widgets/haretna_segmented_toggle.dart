import 'package:flutter/material.dart';

import '../../core/theme/haretna_colors.dart';

/// One option of a [HaretnaSegmentedToggle].
class HaretnaSegment<T> {
  final T value;
  final String label;
  final IconData? icon;
  final Key? key;

  const HaretnaSegment({
    required this.value,
    required this.label,
    this.icon,
    this.key,
  });
}

/// Stitch v2 two-or-more segment switch: a fully rounded `surfaceLow` track
/// with the selected segment as a filled green pill (same language as the
/// active bottom-nav tab). Equal-width segments, 44px min touch height.
class HaretnaSegmentedToggle<T> extends StatelessWidget {
  final List<HaretnaSegment<T>> segments;
  final T selected;
  final ValueChanged<T> onChanged;

  const HaretnaSegmentedToggle({
    super.key,
    required this.segments,
    required this.selected,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: c.surfaceLow,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: c.border.withValues(alpha: 0.6)),
      ),
      child: Row(
        children: [
          for (final segment in segments)
            Expanded(
              child: _Segment<T>(
                segment: segment,
                selected: segment.value == selected,
                onTap: () {
                  if (segment.value != selected) onChanged(segment.value);
                },
              ),
            ),
        ],
      ),
    );
  }
}

class _Segment<T> extends StatelessWidget {
  final HaretnaSegment<T> segment;
  final bool selected;
  final VoidCallback onTap;

  const _Segment({
    required this.segment,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final foreground = selected ? c.onPrimaryFill : c.textSecondary;
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        key: segment.key,
        color: selected ? c.primaryFill : Colors.transparent,
        shape: const StadiumBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 36),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (segment.icon != null) ...[
                    Icon(segment.icon, size: 18, color: foreground),
                    const SizedBox(width: 6),
                  ],
                  Flexible(
                    child: Text(
                      segment.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 13.5,
                        height: 1.3,
                        fontWeight:
                            selected ? FontWeight.w700 : FontWeight.w600,
                        color: foreground,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
