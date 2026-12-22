import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../shared/widgets/app_button.dart';
import '../../../../shared/widgets/haretna_notice.dart';
import '../../../../shared/widgets/haretna_pill.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/post.dart';
import '../controllers/posts_controller.dart';

/// The structured REQUEST sheet opened by the shell's "إضافة" button
/// (Stitch v2 "Add Request" bottom sheet).
///
/// Every post is a REQUEST. Ordinary requests have a title, optional details,
/// a category and an optional photo. Anonymous requests are built from the
/// controlled template only (category, need kind, quantity): no free text,
/// photo or tags ever leave the device for them.
class CreateRequestSheet extends ConsumerStatefulWidget {
  const CreateRequestSheet({super.key});

  static Future<void> show(BuildContext context) async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: context.haretna.surfaceLow,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => const CreateRequestSheet(),
    );
    if (created == true && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم نشر الطلب بعد تأكيد الخادم.')),
      );
    }
  }

  @override
  ConsumerState<CreateRequestSheet> createState() => _CreateRequestSheetState();
}

class _CreateRequestSheetState extends ConsumerState<CreateRequestSheet> {
  final _formKey = GlobalKey<FormState>();
  final _titleController = TextEditingController();
  final _descriptionController = TextEditingController();
  final _quantityController = TextEditingController(text: '1');
  final _picker = ImagePicker();

  bool _anonymous = false;
  bool _urgent = false;
  bool _submitting = false;
  String? _error;
  String _categoryLabel = NeedCategory.tools.label;
  NeedCategory _anonymousCategory = NeedCategory.food;
  NeedKind _anonymousNeed = NeedKind.item;
  String? _neighborhoodId;
  XFile? _photo;

  @override
  void initState() {
    super.initState();
    final user = ref.read(authControllerProvider).user;
    _neighborhoodId = user?.neighborhoodId;
  }

  @override
  void dispose() {
    _titleController.dispose();
    _descriptionController.dispose();
    _quantityController.dispose();
    super.dispose();
  }

  Future<void> _pickPhoto() async {
    if (_submitting || _anonymous) return;
    try {
      final picked = await _picker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 1600,
        imageQuality: 85,
      );
      if (picked == null || !mounted) return;
      setState(() => _photo = picked);
    } on PlatformException {
      if (!mounted) return;
      setState(() => _error = 'تعذر فتح معرض الصور على هذا الجهاز.');
    }
  }

  void _stepQuantity(int delta) {
    final current = int.tryParse(_quantityController.text.trim()) ?? 1;
    final next = (current + delta).clamp(1, 100);
    setState(() => _quantityController.text = '$next');
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final auth = ref.read(authControllerProvider);
    if (auth.isOffline) {
      setState(() => _error = 'لا يمكن إنشاء طلب دون اتصال بالخادم.');
      return;
    }
    if (_neighborhoodId == null || _neighborhoodId!.isEmpty) {
      setState(() => _error = 'اختر الحي من قائمة الأحياء المفعّلة.');
      return;
    }
    final quantity = int.tryParse(_quantityController.text.trim());
    if (_anonymous && (quantity == null || quantity < 1 || quantity > 100)) {
      setState(() => _error = 'أدخل كمية صحيحة بين 1 و100.');
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });
    final photo = _anonymous ? null : _photo;
    final error =
        await ref.read(postsControllerProvider.notifier).createRequest(
              isAnonymous: _anonymous,
              urgent: _urgent,
              neighborhoodId: _neighborhoodId,
              title: _anonymous ? null : _titleController.text,
              description: _anonymous ? null : _descriptionController.text,
              category: _anonymous ? null : _categoryLabel,
              anonymousCategory: _anonymous ? _anonymousCategory : null,
              anonymousNeed: _anonymous ? _anonymousNeed : null,
              anonymousQuantity: _anonymous ? quantity : null,
              imageFilePath: photo?.path,
              imageFileName: photo?.name,
            );
    if (!mounted) return;
    if (error == null) {
      Navigator.pop(context, true);
    } else {
      setState(() {
        _submitting = false;
        _error = error;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final neighborhoods = ref.watch(neighborhoodsProvider);
    final auth = ref.watch(authControllerProvider);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    final c = context.haretna;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const SizedBox(height: 12),
          Center(
            child: Container(
              width: 48,
              height: 5,
              decoration: BoxDecoration(
                color: c.borderStrong.withValues(alpha: 0.5),
                borderRadius: BorderRadius.circular(999),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(20, 8, 8, 8),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'طلب مساعدة جديد',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          color: c.primary,
                          fontWeight: FontWeight.bold,
                        ),
                  ),
                ),
                IconButton(
                  key: const Key('request_close'),
                  tooltip: 'إغلاق',
                  onPressed: _submitting ? null : () => Navigator.pop(context),
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: c.border),
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'كل منشور هنا طلب مساعدة (REQUEST). لا توجد أنواع إعارة أو هدية عند الإنشاء؛ تُحدَّد طبيعة المساعدة في شروط التبادل لاحقًا.',
                      style: TextStyle(
                        fontSize: 12.5,
                        height: 1.6,
                        color: c.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 14),
                    if (auth.isOffline)
                      const HaretnaNotice(
                        icon: Icons.wifi_off_rounded,
                        tone: HaretnaTone.urgent,
                        margin: EdgeInsets.only(bottom: 14),
                        text:
                            'أنت غير متصل. إنشاء الطلبات معطّل حتى تعود الشبكة.',
                      ),
                    _AnonymousToggle(
                      value: _anonymous,
                      onChanged: _submitting
                          ? null
                          : (value) => setState(() {
                                _anonymous = value;
                                // Anonymous requests never carry a photo.
                                if (value) _photo = null;
                              }),
                    ),
                    const SizedBox(height: 20),
                    if (!_anonymous)
                      ..._ordinaryFields(context)
                    else
                      ..._anonymousFields(context),
                    const SizedBox(height: 20),
                    const _FieldLabel('الحي'),
                    neighborhoods.when(
                      loading: () => const Padding(
                        padding: EdgeInsets.symmetric(vertical: 12),
                        child: LinearProgressIndicator(),
                      ),
                      error: (_, __) => const HaretnaNotice(
                        icon: Icons.error_outline_rounded,
                        tone: HaretnaTone.error,
                        text:
                            'تعذر تحميل الأحياء المفعّلة. أعد المحاولة لاحقًا.',
                      ),
                      data: (rows) {
                        final hasSelected =
                            rows.any((row) => row.id == _neighborhoodId);
                        return DropdownButtonFormField<String>(
                          key: const Key('request_neighborhood'),
                          initialValue: hasSelected ? _neighborhoodId : null,
                          isExpanded: true,
                          decoration: _inputDecoration(
                            context,
                            icon: Icons.location_on_outlined,
                          ),
                          hint: const Text('اختر الحي'),
                          items: rows
                              .map(
                                (row) => DropdownMenuItem(
                                  value: row.id,
                                  child: Text(
                                    row.displayName,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              )
                              .toList(),
                          onChanged: _submitting
                              ? null
                              : (value) =>
                                  setState(() => _neighborhoodId = value),
                          validator: (value) => value == null || value.isEmpty
                              ? 'اختر الحي'
                              : null,
                        );
                      },
                    ),
                    const SizedBox(height: 20),
                    const _FieldLabel('الأولوية'),
                    Row(
                      children: [
                        Expanded(
                          child: _OptionTile(
                            key: const Key('urgency_normal'),
                            icon: Icons.schedule_rounded,
                            label: 'عادي',
                            selected: !_urgent,
                            onTap: _submitting
                                ? null
                                : () => setState(() => _urgent = false),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _OptionTile(
                            key: const Key('urgency_urgent'),
                            icon: Icons.priority_high_rounded,
                            label: 'طلب عاجل',
                            selected: _urgent,
                            urgent: true,
                            onTap: _submitting
                                ? null
                                : () => setState(() => _urgent = true),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'تظهر علامة عاجل للجيران، ولا تغيّر شروط التبادل.',
                      style: TextStyle(fontSize: 12, color: c.textMuted),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Container(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
            decoration: BoxDecoration(
              color: c.card,
              border: Border(top: BorderSide(color: c.border)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_error != null)
                  HaretnaNotice(
                    key: const Key('request_error'),
                    icon: Icons.error_outline_rounded,
                    tone: HaretnaTone.error,
                    margin: const EdgeInsets.only(bottom: 10),
                    text: _error!,
                  ),
                AppButton(
                  key: const Key('request_submit'),
                  text: 'نشر الطلب',
                  icon: Icons.send_rounded,
                  isLoading: _submitting,
                  onPressed: _submitting || auth.isOffline ? null : _submit,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _ordinaryFields(BuildContext context) {
    final c = context.haretna;
    return [
      const _FieldLabel('عنوان الطلب'),
      TextFormField(
        key: const Key('request_title'),
        controller: _titleController,
        maxLength: 120,
        enabled: !_submitting,
        decoration: _inputDecoration(context, hint: 'ماذا تحتاج؟'),
        validator: (value) =>
            value == null || value.trim().isEmpty ? 'أدخل عنوان الطلب' : null,
      ),
      const SizedBox(height: 8),
      const _FieldLabel('الفئة'),
      Wrap(
        key: const Key('request_category'),
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final category in NeedCategory.values)
            _CategoryChip(
              label: category.label,
              selected: _categoryLabel == category.label,
              onTap: _submitting
                  ? null
                  : () => setState(() => _categoryLabel = category.label),
            ),
        ],
      ),
      const SizedBox(height: 20),
      const _FieldLabel('تفاصيل الطلب (اختياري)'),
      TextFormField(
        key: const Key('request_description'),
        controller: _descriptionController,
        maxLines: 4,
        maxLength: 2000,
        enabled: !_submitting,
        decoration: _inputDecoration(
          context,
          hint: 'اذكر التفاصيل دون معلومات اتصال أو موقع دقيق.',
        ),
      ),
      const SizedBox(height: 8),
      const _FieldLabel('صورة (اختياري)'),
      if (_photo == null)
        InkWell(
          key: const Key('request_photo'),
          onTap: _submitting ? null : _pickPhoto,
          borderRadius: BorderRadius.circular(14),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 16),
            decoration: BoxDecoration(
              color: c.card,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: c.borderStrong.withValues(alpha: 0.6)),
            ),
            child: Column(
              children: [
                Icon(Icons.add_photo_alternate_outlined,
                    size: 34, color: c.primary),
                const SizedBox(height: 6),
                Text(
                  'اضغط لإضافة صورة',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14, color: c.textPrimary),
                ),
                const SizedBox(height: 2),
                Text(
                  'صورة واحدة (JPG أو PNG أو WEBP). لا تُتاح للطلبات المجهولة.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 11.5, color: c.textMuted),
                ),
              ],
            ),
          ),
        )
      else
        ClipRRect(
          key: const Key('request_photo_preview'),
          borderRadius: BorderRadius.circular(14),
          child: Stack(
            children: [
              Image.file(
                File(_photo!.path),
                height: 160,
                width: double.infinity,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => Container(
                  height: 160,
                  color: c.surfaceHigh,
                  alignment: Alignment.center,
                  child: Icon(Icons.image_outlined, color: c.textMuted),
                ),
              ),
              PositionedDirectional(
                top: 8,
                end: 8,
                child: IconButton.filledTonal(
                  key: const Key('request_photo_remove'),
                  tooltip: 'إزالة الصورة',
                  onPressed:
                      _submitting ? null : () => setState(() => _photo = null),
                  icon: const Icon(Icons.close_rounded),
                ),
              ),
            ],
          ),
        ),
    ];
  }

  List<Widget> _anonymousFields(BuildContext context) {
    final c = context.haretna;
    return [
      const _FieldLabel('تصنيف الحاجة'),
      Wrap(
        key: const Key('anonymous_category'),
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final category in NeedCategory.values)
            _CategoryChip(
              label: category.label,
              selected: _anonymousCategory == category,
              onTap: _submitting
                  ? null
                  : () => setState(() => _anonymousCategory = category),
            ),
        ],
      ),
      const SizedBox(height: 20),
      const _FieldLabel('نوع الحاجة'),
      Wrap(
        key: const Key('anonymous_need'),
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final need in NeedKind.values)
            _CategoryChip(
              label: need.label,
              selected: _anonymousNeed == need,
              onTap: _submitting
                  ? null
                  : () => setState(() => _anonymousNeed = need),
            ),
        ],
      ),
      const SizedBox(height: 20),
      const _FieldLabel('الكمية (1–100)'),
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _StepButton(
            key: const Key('quantity_increase'),
            icon: Icons.add_rounded,
            tooltip: 'زيادة',
            onPressed: _submitting ? null : () => _stepQuantity(1),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: TextFormField(
              key: const Key('anonymous_quantity'),
              controller: _quantityController,
              enabled: !_submitting,
              keyboardType: TextInputType.number,
              textAlign: TextAlign.center,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              onChanged: (_) => setState(() {}),
              decoration: _inputDecoration(context),
              validator: (value) {
                final parsed = int.tryParse(value?.trim() ?? '');
                if (parsed == null || parsed < 1 || parsed > 100) {
                  return 'الكمية بين 1 و100';
                }
                return null;
              },
            ),
          ),
          const SizedBox(width: 8),
          _StepButton(
            key: const Key('quantity_decrease'),
            icon: Icons.remove_rounded,
            tooltip: 'إنقاص',
            onPressed: _submitting ? null : () => _stepQuantity(-1),
          ),
        ],
      ),
      const SizedBox(height: 14),
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: c.primarySurface,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.visibility_outlined, size: 18, color: c.primary),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'المعاينة: ${_anonymousCategory.label} • ${_anonymousNeed.label} • الكمية ${_quantityController.text}',
                style: TextStyle(
                  fontSize: 13,
                  height: 1.5,
                  fontWeight: FontWeight.w600,
                  color: c.textPrimary,
                ),
              ),
            ),
          ],
        ),
      ),
    ];
  }

  InputDecoration _inputDecoration(
    BuildContext context, {
    String? hint,
    IconData? icon,
  }) {
    final c = context.haretna;
    return InputDecoration(
      hintText: hint,
      filled: true,
      fillColor: c.card,
      prefixIcon: icon == null ? null : Icon(icon, color: c.textSecondary),
    );
  }
}

class _FieldLabel extends StatelessWidget {
  final String text;

  const _FieldLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 13.5,
          fontWeight: FontWeight.w600,
          color: context.haretna.textSecondary,
        ),
      ),
    );
  }
}

/// Request-identity toggle card (named vs. anonymous structured request).
class _AnonymousToggle extends StatelessWidget {
  final bool value;
  final ValueChanged<bool>? onChanged;

  const _AnonymousToggle({required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Material(
      color: value ? c.primarySurface : c.card,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: value ? c.primary : c.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: SwitchListTile(
        key: const Key('anonymous_switch'),
        contentPadding: const EdgeInsetsDirectional.only(start: 14, end: 8),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        value: value,
        onChanged: onChanged,
        secondary: Icon(
          value ? Icons.visibility_off_rounded : Icons.visibility_off_outlined,
          color: value ? c.primary : c.textSecondary,
        ),
        title: Text(
          'طلب مجهول الهوية',
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.bold,
            color: c.textPrimary,
          ),
        ),
        subtitle: Text(
          'يُبنى العنوان والوصف من تصنيفات مضبوطة فقط، دون نص حر أو صورة أو وسوم.',
          style: TextStyle(fontSize: 12, height: 1.5, color: c.textSecondary),
        ),
      ),
    );
  }
}

class _CategoryChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback? onTap;

  const _CategoryChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return ChoiceChip(
      label: Text(label),
      selected: selected,
      onSelected: onTap == null ? null : (_) => onTap!(),
      showCheckmark: false,
      shape: const StadiumBorder(),
      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
      labelStyle: TextStyle(
        fontSize: 13,
        fontWeight: selected ? FontWeight.bold : FontWeight.w500,
        color: selected ? c.onPrimaryFill : c.textPrimary,
      ),
      selectedColor: c.primaryFill,
      backgroundColor: c.card,
      side: BorderSide(color: selected ? c.primaryFill : c.border),
    );
  }
}

class _OptionTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final bool urgent;
  final VoidCallback? onTap;

  const _OptionTile({
    super.key,
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
    this.urgent = false,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final accent = urgent ? c.accent : c.primary;
    final background =
        !selected ? c.card : (urgent ? c.urgentHeroBg : c.primarySurface);
    return Semantics(
      selected: selected,
      button: true,
      child: Material(
        color: background,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color: selected ? accent : c.border,
            width: selected ? 1.5 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(icon,
                    size: 18, color: selected ? accent : c.textSecondary),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: selected ? FontWeight.bold : FontWeight.w500,
                      color: selected ? c.textPrimary : c.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _StepButton extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback? onPressed;

  const _StepButton({
    super.key,
    required this.icon,
    required this.tooltip,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return SizedBox(
      width: 52,
      height: 52,
      child: IconButton.outlined(
        tooltip: tooltip,
        onPressed: onPressed,
        style: IconButton.styleFrom(
          foregroundColor: c.primary,
          side: BorderSide(color: c.border),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(8),
          ),
        ),
        icon: Icon(icon),
      ),
    );
  }
}
