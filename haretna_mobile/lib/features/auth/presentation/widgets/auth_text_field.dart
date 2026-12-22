import 'package:flutter/material.dart';

import '../../../../core/theme/haretna_colors.dart';

class AuthTextField extends StatelessWidget {
  final TextEditingController controller;
  final String label;
  final String hint;
  final IconData prefixIcon;
  final bool obscureText;
  final Widget? suffixIcon;
  final TextInputType keyboardType;
  final String? Function(String?)? validator;

  /// Shows 'مطلوب' or 'اختياري' next to the label; null shows neither.
  final bool? isRequired;

  /// Short guidance kept visible under the field.
  final String? helper;

  final bool readOnly;

  const AuthTextField({
    super.key,
    required this.controller,
    required this.label,
    required this.hint,
    required this.prefixIcon,
    this.obscureText = false,
    this.suffixIcon,
    this.keyboardType = TextInputType.text,
    this.validator,
    this.fieldKey,
    this.isRequired,
    this.helper,
    this.readOnly = false,
  });

  final Key? fieldKey;

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              label,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: c.textPrimary,
              ),
            ),
            if (isRequired != null)
              Text(
                isRequired! ? '* مطلوب' : '(اختياري)',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: isRequired! ? c.error : c.textSecondary,
                ),
              ),
          ],
        ),
        const SizedBox(height: 8),
        TextFormField(
          key: fieldKey,
          controller: controller,
          readOnly: readOnly,
          obscureText: obscureText,
          keyboardType: keyboardType,
          textDirection: TextDirection.rtl,
          validator: validator,
          decoration: InputDecoration(
            hintText: hint,
            helperText: helper,
            helperMaxLines: 2,
            helperStyle: TextStyle(fontSize: 12, color: c.textSecondary),
            prefixIcon: Icon(prefixIcon, color: context.haretna.primary, size: 22),
            suffixIcon: suffixIcon,
            filled: true,
            fillColor: context.haretna.surfaceLow,
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: BorderSide(color: context.haretna.border),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: BorderSide(color: context.haretna.border),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: BorderSide(color: context.haretna.primary, width: 2),
            ),
          ),
        ),
      ],
    );
  }
}
