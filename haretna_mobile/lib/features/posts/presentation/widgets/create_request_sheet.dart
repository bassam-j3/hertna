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
import '../../../swaps/domain/entities/swap.dart' show AssistanceKind;
import '../../domain/entities/neighborhood.dart';
import '../../domain/entities/post.dart';
import '../controllers/posts_controller.dart';
import 'assistance_type_pill.dart';
import 'neighborhood_picker.dart';

/// The structured REQUEST sheet opened by the shell's "إضافة" button
/// (Stitch v2 "Add Request" bottom sheet).
///
/// Every post is a REQUEST. Named and anonymous requests use the same form: a
/// title, optional details, a category, a neighborhood and a priority. Only the
/// photo is unavailable for anonymous requests, because it can identify them.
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
  final _picker = ImagePicker();

  bool _anonymous = false;
  bool _urgent = false;
  bool _submitting = false;
  String? _error;
  String _categoryLabel = NeedCategory.tools.label;
  String? _neighborhoodId;

  /// No default: the requester states what they need.
  AssistanceKind? _assistanceType;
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

  Future<void> _pickNeighborhood(List<Neighborhood> rows) async {
    final picked = await NeighborhoodPickerSheet.show(
      context,
      neighborhoods: rows,
      selectedId: _neighborhoodId,
    );
    if (picked == null || !mounted) return;
    setState(() => _neighborhoodId = picked);
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final auth = ref.read(authControllerProvider);
    if (auth.isOffline) {
      setState(() => _error = 'لا يمكن إنشاء طلب دون اتصال بالخادم.');
      return;
    }
    final assistanceType = _assistanceType;
    if (assistanceType == null) {
      setState(() => _error = 'اختر نوع المساعدة المطلوبة.');
      return;
    }
    if (_neighborhoodId == null || _neighborhoodId!.isEmpty) {
      setState(() => _error = 'اختر الحي من قائمة الأحياء المفعّلة.');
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
              assistanceType: assistanceType,
              urgent: _urgent,
              neighborhoodId: _neighborhoodId,
              title: _titleController.text,
              description: _descriptionController.text,
              category: _categoryLabel,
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
      // The refused neighborhood may be gone; offer the current list.
      ref.invalidate(neighborhoodsProvider);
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
                      'كل منشور هنا طلب مساعدة (REQUEST). اختر النوع الذي تحتاجه؛ يلتزم به من يعرض المساعدة.',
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
                    const _FieldLabel('نوع المساعدة المطلوبة'),
                    Row(
                      key: const Key('request_assistance_type'),
                      children: [
                        for (final kind in AssistanceKind.values) ...[
                          if (kind != AssistanceKind.values.first)
                            const SizedBox(width: 8),
                          Expanded(
                            child: _OptionTile(
                              key: Key('assistance_type_${kind.code}'),
                              icon: assistanceIcon(kind),
                              label: kind.label,
                              selected: _assistanceType == kind,
                              onTap: _submitting
                                  ? null
                                  : () => setState(() {
                                        _assistanceType = kind;
                                        _error = null;
                                      }),
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'التبرع لا يُعاد، والإعارة تُعاد في موعد يُتفق عليه، والخدمة عمل يقدمه الجار.',
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.5,
                        color: c.textMuted,
                      ),
                    ),
                    const SizedBox(height: 20),
                    ..._contentFields(context),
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
                        String? selected;
                        for (final row in rows) {
                          if (row.id == _neighborhoodId) {
                            selected = row.displayName;
                          }
                        }
                        return InkWell(
                          key: const Key('request_neighborhood'),
                          borderRadius: BorderRadius.circular(12),
                          onTap: _submitting
                              ? null
                              : () => _pickNeighborhood(rows),
                          child: InputDecorator(
                            decoration: _inputDecoration(
                              context,
                              icon: Icons.location_on_outlined,
                            ).copyWith(
                              suffixIcon: Icon(
                                Icons.expand_more_rounded,
                                color: c.textSecondary,
                              ),
                            ),
                            child: Text(
                              selected ?? 'اختر الحي',
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 15,
                                color: selected == null
                                    ? c.textMuted
                                    : c.textPrimary,
                              ),
                            ),
                          ),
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

  List<Widget> _contentFields(BuildContext context) {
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
      if (_anonymous)
        const HaretnaNotice(
          key: Key('anonymous_photo_note'),
          icon: Icons.no_photography_outlined,
          text: 'لا يمكن إرفاق صورة بطلب مجهول، لأن الصورة قد تكشف هويتك.',
        )
      else if (_photo == null)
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

/// Request-identity toggle card (named vs. anonymous request).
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
          'يُخفي اسمك ورقم هاتفك وصورتك الشخصية عن الجيران. العنوان والوصف يظهران لهم، فلا تكتب فيهما ما يدل عليك.',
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
