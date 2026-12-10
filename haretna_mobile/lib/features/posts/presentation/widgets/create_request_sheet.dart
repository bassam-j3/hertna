import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../shared/widgets/app_button.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/post.dart';
import '../controllers/posts_controller.dart';

class CreateRequestSheet extends ConsumerStatefulWidget {
  const CreateRequestSheet({super.key});

  static Future<void> show(BuildContext context) async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AppColors.surfaceLowest,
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

  bool _anonymous = false;
  bool _urgent = false;
  bool _submitting = false;
  String? _error;
  String _categoryLabel = NeedCategory.tools.label;
  NeedCategory _anonymousCategory = NeedCategory.food;
  NeedKind _anonymousNeed = NeedKind.item;
  String? _neighborhoodId;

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
    final error = await ref.read(postsControllerProvider.notifier).createRequest(
          isAnonymous: _anonymous,
          urgent: _urgent,
          neighborhoodId: _neighborhoodId,
          title: _anonymous ? null : _titleController.text,
          description: _anonymous ? null : _descriptionController.text,
          category: _anonymous ? null : _categoryLabel,
          anonymousCategory: _anonymous ? _anonymousCategory : null,
          anonymousNeed: _anonymous ? _anonymousNeed : null,
          anonymousQuantity: _anonymous ? quantity : null,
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

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 24),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 44,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppColors.border,
                    borderRadius: BorderRadius.circular(999),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Text('طلب مساعدة جديد', style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 4),
              const Text(
                'كل منشور هنا طلب مساعدة (REQUEST). لا توجد أنواع إعارة أو هدية عند الإنشاء؛ تُحدَّد طبيعة المساعدة في شروط التبادل لاحقًا.',
                style: TextStyle(fontSize: 12, height: 1.6, color: AppColors.textSecondary),
              ),
              const SizedBox(height: 14),
              if (auth.isOffline)
                const _Notice(
                  text: 'أنت غير متصل. إنشاء الطلبات معطّل حتى تعود الشبكة.',
                  color: AppColors.secondary,
                  background: AppColors.urgentCardBg,
                ),
              if (_error != null)
                _Notice(
                  text: _error!,
                  color: AppColors.error,
                  background: AppColors.errorContainer,
                ),
              SwitchListTile(
                key: const Key('anonymous_switch'),
                contentPadding: EdgeInsets.zero,
                value: _anonymous,
                onChanged: _submitting
                    ? null
                    : (value) => setState(() => _anonymous = value),
                title: const Text('طلب مجهول الهوية'),
                subtitle: const Text(
                  'يُبنى العنوان والوصف من تصنيفات مضبوطة فقط، دون نص حر أو صورة أو وسوم.',
                ),
              ),
              const SizedBox(height: 6),
              if (!_anonymous) ...[
                TextFormField(
                  key: const Key('request_title'),
                  controller: _titleController,
                  maxLength: 120,
                  decoration: const InputDecoration(
                    labelText: 'عنوان الطلب',
                    hintText: 'ماذا تحتاج؟',
                  ),
                  validator: (value) =>
                      value == null || value.trim().isEmpty ? 'أدخل عنوان الطلب' : null,
                ),
                const SizedBox(height: 10),
                TextFormField(
                  key: const Key('request_description'),
                  controller: _descriptionController,
                  maxLines: 4,
                  maxLength: 2000,
                  decoration: const InputDecoration(
                    labelText: 'تفاصيل الطلب (اختياري)',
                    hintText: 'اذكر التفاصيل دون معلومات اتصال أو موقع دقيق.',
                  ),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: _categoryLabel,
                  decoration: const InputDecoration(labelText: 'الفئة'),
                  items: NeedCategory.values
                      .map(
                        (category) => DropdownMenuItem(
                          value: category.label,
                          child: Text(category.label),
                        ),
                      )
                      .toList(),
                  onChanged: _submitting
                      ? null
                      : (value) {
                          if (value != null) {
                            setState(() => _categoryLabel = value);
                          }
                        },
                ),
              ] else ...[
                DropdownButtonFormField<NeedCategory>(
                  key: const Key('anonymous_category'),
                  initialValue: _anonymousCategory,
                  decoration: const InputDecoration(labelText: 'تصنيف الحاجة'),
                  items: NeedCategory.values
                      .map(
                        (category) => DropdownMenuItem(
                          value: category,
                          child: Text(category.label),
                        ),
                      )
                      .toList(),
                  onChanged: _submitting
                      ? null
                      : (value) {
                          if (value != null) {
                            setState(() => _anonymousCategory = value);
                          }
                        },
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<NeedKind>(
                  key: const Key('anonymous_need'),
                  initialValue: _anonymousNeed,
                  decoration: const InputDecoration(labelText: 'نوع الحاجة'),
                  items: NeedKind.values
                      .map(
                        (need) => DropdownMenuItem(
                          value: need,
                          child: Text(need.label),
                        ),
                      )
                      .toList(),
                  onChanged: _submitting
                      ? null
                      : (value) {
                          if (value != null) {
                            setState(() => _anonymousNeed = value);
                          }
                        },
                ),
                const SizedBox(height: 12),
                TextFormField(
                  key: const Key('anonymous_quantity'),
                  controller: _quantityController,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: const InputDecoration(
                    labelText: 'الكمية (1–100)',
                  ),
                  validator: (value) {
                    final parsed = int.tryParse(value?.trim() ?? '');
                    if (parsed == null || parsed < 1 || parsed > 100) {
                      return 'الكمية بين 1 و100';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceLow,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Text(
                    'المعاينة: ${_anonymousCategory.label} • ${_anonymousNeed.label} • الكمية ${_quantityController.text}',
                    style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                  ),
                ),
              ],
              const SizedBox(height: 14),
              neighborhoods.when(
                loading: () => const LinearProgressIndicator(),
                error: (_, __) => const _Notice(
                  text: 'تعذر تحميل الأحياء المفعّلة. أعد المحاولة لاحقًا.',
                  color: AppColors.error,
                  background: AppColors.errorContainer,
                ),
                data: (rows) {
                  final hasSelected = rows.any((row) => row.id == _neighborhoodId);
                  return DropdownButtonFormField<String>(
                    key: const Key('request_neighborhood'),
                    initialValue: hasSelected ? _neighborhoodId : null,
                    decoration: const InputDecoration(labelText: 'الحي'),
                    hint: const Text('اختر الحي'),
                    items: rows
                        .map(
                          (row) => DropdownMenuItem(
                            value: row.id,
                            child: Text(row.displayName),
                          ),
                        )
                        .toList(),
                    onChanged: _submitting
                        ? null
                        : (value) => setState(() => _neighborhoodId = value),
                    validator: (value) =>
                        value == null || value.isEmpty ? 'اختر الحي' : null,
                  );
                },
              ),
              const SizedBox(height: 10),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                value: _urgent,
                onChanged: _submitting
                    ? null
                    : (value) => setState(() => _urgent = value ?? false),
                title: const Text('طلب عاجل'),
                subtitle: const Text('تظهر علامة عاجل للجيران، ولا تغيّر شروط التبادل.'),
              ),
              const SizedBox(height: 12),
              AppButton(
                text: 'نشر الطلب',
                icon: Icons.send_rounded,
                isLoading: _submitting,
                onPressed: _submitting || auth.isOffline ? null : _submit,
              ),
              const SizedBox(height: 6),
              TextButton(
                onPressed: _submitting ? null : () => Navigator.pop(context),
                child: const Text('إلغاء'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  final String text;
  final Color color;
  final Color background;

  const _Notice({
    required this.text,
    required this.color,
    required this.background,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(text, style: TextStyle(color: color, fontSize: 13, height: 1.5)),
    );
  }
}
