import 'package:flutter/material.dart';

import '../../../../core/constants/app_colors.dart';
import '../../domain/entities/post.dart';

class CategorySelector extends StatelessWidget {
  final String? selectedCategory;
  final ValueChanged<String?> onSelected;

  const CategorySelector({
    super.key,
    required this.selectedCategory,
    required this.onSelected,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 38,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        children: [
          _chip(context, 'الكل', selectedCategory == null, () => onSelected(null)),
          for (final category in NeedCategory.values)
            _chip(
              context,
              category.label,
              selectedCategory == category.label,
              () => onSelected(category.label),
            ),
        ],
      ),
    );
  }

  Widget _chip(
    BuildContext context,
    String label,
    bool selected,
    VoidCallback onTap,
  ) {
    return Padding(
      padding: const EdgeInsetsDirectional.only(end: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: selected,
        onSelected: (_) => onTap(),
        showCheckmark: false,
        labelStyle: TextStyle(
          fontSize: 12,
          color: selected ? AppColors.onPrimaryContainer : AppColors.textSecondary,
          fontWeight: selected ? FontWeight.bold : FontWeight.w500,
        ),
        selectedColor: AppColors.primaryContainer,
        backgroundColor: AppColors.surfaceLowest,
        side: BorderSide(color: selected ? AppColors.primary : AppColors.border),
      ),
    );
  }
}
