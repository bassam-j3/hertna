import 'package:flutter/material.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../core/utils/display.dart';
import '../../domain/entities/swap.dart';

class TermsProposalResult {
  final AssistanceKind assistanceKind;
  final DateTime? plannedStartAt;
  final DateTime? dueAt;
  final String conditions;

  const TermsProposalResult({
    required this.assistanceKind,
    required this.plannedStartAt,
    required this.dueAt,
    required this.conditions,
  });
}

class TermsProposalSheet extends StatefulWidget {
  final SwapTerms? previous;

  const TermsProposalSheet({super.key, this.previous});

  static Future<TermsProposalResult?> show(
    BuildContext context, {
    SwapTerms? previous,
  }) {
    return showModalBottomSheet<TermsProposalResult>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AppColors.surfaceLowest,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => TermsProposalSheet(previous: previous),
    );
  }

  @override
  State<TermsProposalSheet> createState() => _TermsProposalSheetState();
}

class _TermsProposalSheetState extends State<TermsProposalSheet> {
  final _formKey = GlobalKey<FormState>();
  final _conditions = TextEditingController();
  AssistanceKind _kind = AssistanceKind.donation;
  DateTime? _plannedStartAt;
  DateTime? _dueAt;
  String? _error;

  @override
  void initState() {
    super.initState();
    final previous = widget.previous;
    if (previous != null) {
      _kind = previous.assistanceKind ?? AssistanceKind.donation;
      _plannedStartAt = previous.plannedStartAt;
      _dueAt = previous.dueAt;
      _conditions.text = previous.conditions;
    }
  }

  @override
  void dispose() {
    _conditions.dispose();
    super.dispose();
  }

  Future<DateTime?> _pickDate(DateTime? initial) async {
    final now = DateTime.now();
    return showDatePicker(
      context: context,
      initialDate: initial ?? now.add(const Duration(days: 1)),
      firstDate: now.subtract(const Duration(days: 1)),
      lastDate: now.add(const Duration(days: 365)),
    );
  }

  void _submit() {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    if (_kind == AssistanceKind.loan && _dueAt == null) {
      setState(() => _error = 'الإعارة تتطلب تاريخ إرجاع.');
      return;
    }
    if (_kind != AssistanceKind.loan && _dueAt != null) {
      setState(() => _error = 'التبرع والخدمة لا يتضمنان تاريخ إرجاع.');
      return;
    }
    if (_kind == AssistanceKind.loan &&
        _plannedStartAt != null &&
        _dueAt != null &&
        !_dueAt!.isAfter(_plannedStartAt!)) {
      setState(() => _error = 'تاريخ الإرجاع يجب أن يكون بعد تاريخ البدء.');
      return;
    }
    Navigator.of(context).pop(
      TermsProposalResult(
        assistanceKind: _kind,
        plannedStartAt: _plannedStartAt,
        dueAt: _dueAt,
        conditions: _conditions.text.trim(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, bottom + 20),
      child: Form(
        key: _formKey,
        child: ListView(
          shrinkWrap: true,
          children: [
            const Text(
              'تقديم شروط التبادل',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 6),
            const Text(
              'تُحفظ الشروط كنسخة مرقّمة. تصبح ملزمة فقط بعد قبول صاحب الطلب أو إقرار الطرفين على التعديل.',
              style: TextStyle(
                fontSize: 12.5,
                height: 1.5,
                color: AppColors.textSecondary,
              ),
            ),
            const SizedBox(height: 16),
            SegmentedButton<AssistanceKind>(
              segments: const [
                ButtonSegment(
                  value: AssistanceKind.donation,
                  label: Text('تبرع'),
                ),
                ButtonSegment(
                  value: AssistanceKind.loan,
                  label: Text('إعارة'),
                ),
                ButtonSegment(
                  value: AssistanceKind.service,
                  label: Text('خدمة'),
                ),
              ],
              selected: {_kind},
              onSelectionChanged: (value) {
                setState(() {
                  _kind = value.first;
                  if (_kind != AssistanceKind.loan) _dueAt = null;
                });
              },
            ),
            const SizedBox(height: 12),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('تاريخ البدء المخطط (اختياري)'),
              subtitle: Text(formatDate(_plannedStartAt)),
              trailing: const Icon(Icons.calendar_today_outlined, size: 18),
              onTap: () async {
                final picked = await _pickDate(_plannedStartAt);
                if (picked != null) setState(() => _plannedStartAt = picked);
              },
            ),
            if (_kind == AssistanceKind.loan)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('تاريخ الإرجاع المطلوب'),
                subtitle: Text(formatDate(_dueAt)),
                trailing: const Icon(Icons.event_available_outlined, size: 18),
                onTap: () async {
                  final picked = await _pickDate(_dueAt);
                  if (picked != null) setState(() => _dueAt = picked);
                },
              ),
            const SizedBox(height: 8),
            TextFormField(
              key: const Key('terms_conditions'),
              controller: _conditions,
              maxLines: 4,
              maxLength: 4000,
              decoration: const InputDecoration(
                labelText: 'الشروط والوصف (اختياري)',
                hintText: 'مثال: الإعارة لمدة أسبوع، التسليم في مدخل البناء، الإرجاع بحالة سليمة.',
                alignLabelWithHint: true,
              ),
              // Optional: empty terms are sent as `conditions: ''`.
              validator: (value) {
                final text = value?.trim() ?? '';
                if (text.length > 4000) return 'الشروط طويلة جداً.';
                return null;
              },
            ),
            if (_error != null) ...[
              const SizedBox(height: 6),
              Text(
                _error!,
                style: const TextStyle(color: AppColors.error, fontSize: 12.5),
              ),
            ],
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _submit,
              child: const Text('إرسال الشروط'),
            ),
          ],
        ),
      ),
    );
  }
}
