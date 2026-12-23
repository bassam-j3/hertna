import 'package:flutter/material.dart';

import '../../../../core/theme/haretna_colors.dart';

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

  /// The type the requester chose; the terms inherit it. Null only for a
  /// request that never stated one, where the helper still picks.
  final AssistanceKind? requestType;

  const TermsProposalSheet({super.key, this.previous, this.requestType});

  static Future<TermsProposalResult?> show(
    BuildContext context, {
    SwapTerms? previous,
    AssistanceKind? requestType,
  }) {
    return showModalBottomSheet<TermsProposalResult>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: context.haretna.surfaceLowest,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => TermsProposalSheet(
        previous: previous,
        requestType: requestType,
      ),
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
    _kind = widget.requestType ?? _kind;
    if (_kind != AssistanceKind.loan) _dueAt = null;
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
            const _SheetHeader(
              icon: Icons.description_outlined,
              title: 'تقديم شروط التبادل',
            ),
            const SizedBox(height: 6),
            Text(
              'تُحفظ الشروط كنسخة مرقّمة. تصبح ملزمة فقط بعد قبول صاحب الطلب أو إقرار الطرفين على التعديل.',
              style: TextStyle(
                fontSize: 12.5,
                height: 1.5,
                color: context.haretna.textSecondary,
              ),
            ),
            const SizedBox(height: 16),
            if (widget.requestType != null)
              _LockedType(kind: widget.requestType!)
            else
              SegmentedButton<AssistanceKind>(
                segments: [
                  for (final kind in AssistanceKind.values)
                    ButtonSegment(value: kind, label: Text(kind.label)),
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
                style: TextStyle(color: context.haretna.error, fontSize: 12.5),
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

/// The request's own type, shown but not editable.
class _LockedType extends StatelessWidget {
  final AssistanceKind kind;

  const _LockedType({required this.kind});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      key: const Key('terms_locked_type'),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: c.surfaceLow,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: c.border),
      ),
      child: Row(
        children: [
          Icon(Icons.lock_outline_rounded, size: 20, color: c.textSecondary),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'نوع المساعدة: ${kind.label}',
                  style: TextStyle(
                    fontSize: 14.5,
                    fontWeight: FontWeight.bold,
                    color: c.textPrimary,
                  ),
                ),
                Text(
                  'حدده صاحب الطلب، ولا يمكن تغييره.',
                  style: TextStyle(fontSize: 12, color: c.textSecondary),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Grab handle + tinted icon + title, shared look of the swap sheets.
class _SheetHeader extends StatelessWidget {
  final IconData icon;
  final String title;

  const _SheetHeader({required this.icon, required this.title});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Center(
          child: Container(
            width: 40,
            height: 4,
            margin: const EdgeInsets.only(bottom: 14),
            decoration: BoxDecoration(
              color: context.haretna.border,
              borderRadius: BorderRadius.circular(999),
            ),
          ),
        ),
        Row(
          children: [
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: context.haretna.primarySurface,
                borderRadius: BorderRadius.circular(12),
              ),
              alignment: Alignment.center,
              child: Icon(icon, size: 20, color: context.haretna.primary),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                title,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
