import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/utils/phone.dart';
import '../../../../shared/widgets/app_button.dart';
import '../../../../shared/widgets/back_navigation.dart';
import '../../../posts/presentation/widgets/neighborhood_picker.dart';
import '../controllers/auth_controller.dart';
import '../widgets/auth_text_field.dart';
import '../widgets/auth_ui.dart';

/// Open self-registration. The new account is signed in at once and may only
/// browse until the committee of the chosen neighborhood verifies it.
class SignupScreen extends ConsumerStatefulWidget {
  const SignupScreen({super.key});

  @override
  ConsumerState<SignupScreen> createState() => _SignupScreenState();
}

class _SignupScreenState extends ConsumerState<SignupScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();
  String? _neighborhoodId;
  bool _obscure = true;

  @override
  void dispose() {
    _nameController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final ok = await ref.read(authControllerProvider.notifier).signup(
          name: _nameController.text,
          phone: _phoneController.text,
          neighborhoodId: _neighborhoodId!,
          password: _passwordController.text,
        );
    if (!mounted) return;
    if (ok) context.go('/home');
  }

  String? _validatePhone(String? value) {
    final phone = normalizeSyrianPhone(value ?? '');
    if (phone.isEmpty) return 'أدخل رقم الهاتف';
    final valid = phone.startsWith('+963')
        ? RegExp(r'^\+9639\d{8}$').hasMatch(phone)
        : RegExp(r'^\+?\d{8,15}$').hasMatch(phone);
    return valid ? null : 'رقم الهاتف غير صالح. مثال: 09xxxxxxxx';
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);
    final scaffold = Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(fallback: '/login'),
        title: const Text('إنشاء حساب جديد'),
      ),
      body: AuthBody(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const AuthHeader(
                  icon: Icons.person_add_alt_1_rounded,
                  title: 'أهلاً بك في حارتنا',
                  subtitle:
                      'أنشئ حسابك بنفسك باسمك الحقيقي ورقمك وحيّك، من دون رمز دعوة.',
                  note:
                      'بعد إنشاء الحساب، ستتمكن من تصفح الطلبات فوراً، وستُفتح لك صلاحية النشر والمساعدة بعد موافقة لجنة الحي.',
                ),
                AuthTextField(
                  fieldKey: const Key('signup_name'),
                  controller: _nameController,
                  label: 'الاسم الكامل',
                  isRequired: true,
                  hint: 'الاسم الذي يعرفك به جيرانك',
                  prefixIcon: Icons.person_outline,
                  validator: (value) {
                    final length = (value ?? '').trim().length;
                    if (length < 2) return 'أدخل اسمك الكامل';
                    return length > 80 ? 'الاسم أطول من 80 حرفاً' : null;
                  },
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  fieldKey: const Key('signup_phone'),
                  controller: _phoneController,
                  label: 'رقم الهاتف',
                  isRequired: true,
                  hint: '09xxxxxxxx',
                  prefixIcon: Icons.phone_outlined,
                  keyboardType: TextInputType.phone,
                  validator: _validatePhone,
                ),
                const SizedBox(height: 16),
                _NeighborhoodField(
                  enabled: !state.isSubmitting,
                  onChanged: (id) => _neighborhoodId = id,
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  fieldKey: const Key('signup_password'),
                  controller: _passwordController,
                  label: 'كلمة المرور',
                  isRequired: true,
                  hint: '6 أحرف على الأقل',
                  prefixIcon: Icons.lock_outline,
                  obscureText: _obscure,
                  suffixIcon: IconButton(
                    tooltip:
                        _obscure ? 'إظهار كلمة المرور' : 'إخفاء كلمة المرور',
                    onPressed: () => setState(() => _obscure = !_obscure),
                    icon: Icon(
                      _obscure
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined,
                    ),
                  ),
                  validator: (value) => (value ?? '').length < 6
                      ? 'كلمة المرور 6 أحرف على الأقل'
                      : null,
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  fieldKey: const Key('signup_confirm'),
                  controller: _confirmController,
                  label: 'تأكيد كلمة المرور',
                  isRequired: true,
                  hint: 'أعد كتابة كلمة المرور',
                  prefixIcon: Icons.lock_reset_outlined,
                  obscureText: true,
                  validator: (value) => value != _passwordController.text
                      ? 'كلمتا المرور غير متطابقتين'
                      : null,
                ),
                const SizedBox(height: 22),
                // Next to the button, so a refusal is seen without scrolling.
                if (state.errorMessage != null)
                  AuthNotice(text: state.errorMessage!, tone: AuthTone.error),
                AppButton(
                  text: 'إنشاء الحساب',
                  icon: Icons.check_circle_outline,
                  isLoading: state.isSubmitting,
                  onPressed: state.isSubmitting ? null : _submit,
                ),
              ],
            ),
          ),
        ),
      ),
    );
    return SecondaryRouteScope(fallback: '/login', child: scaffold);
  }
}

/// City and neighborhood, chosen from the shared searchable picker.
class _NeighborhoodField extends ConsumerWidget {
  final bool enabled;
  final ValueChanged<String> onChanged;

  const _NeighborhoodField({required this.enabled, required this.onChanged});

  Future<void> _pick(
    BuildContext context,
    FormFieldState<String> field,
  ) async {
    final picked = await NeighborhoodPickerSheet.show(
      context,
      source: signupNeighborhoodsProvider,
      selectedId: field.value,
    );
    if (picked == null || !field.mounted) return;
    field.didChange(picked);
    onChanged(picked);
  }

  OutlineInputBorder _border(Color color) => OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: color),
      );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.haretna;
    final neighborhoods = ref.watch(signupNeighborhoodsProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'المدينة والحي',
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: c.textPrimary,
          ),
        ),
        const SizedBox(height: 8),
        neighborhoods.when(
          // A failed refresh must not discard the form's choice.
          skipError: true,
          loading: () => const Padding(
            padding: EdgeInsets.symmetric(vertical: 16),
            child: LinearProgressIndicator(),
          ),
          error: (_, __) => AuthNotice(
            text: 'تعذر تحميل قائمة الأحياء. تحقق من الاتصال.',
            tone: AuthTone.error,
            margin: EdgeInsets.zero,
            action: TextButton(
              onPressed: () => ref.invalidate(signupNeighborhoodsProvider),
              child: const Text('إعادة المحاولة'),
            ),
          ),
          data: (rows) => FormField<String>(
            validator: (value) => value == null ? 'اختر المدينة والحي' : null,
            builder: (field) {
              String? selected;
              for (final row in rows) {
                if (row.id == field.value) selected = row.displayName;
              }
              return InkWell(
                key: const Key('signup_neighborhood'),
                borderRadius: BorderRadius.circular(12),
                onTap: enabled ? () => _pick(context, field) : null,
                child: InputDecorator(
                  decoration: InputDecoration(
                    prefixIcon: Icon(
                      Icons.location_on_outlined,
                      color: c.primary,
                      size: 22,
                    ),
                    suffixIcon: const Icon(Icons.expand_more_rounded),
                    errorText: field.errorText,
                    filled: true,
                    fillColor: c.surfaceLow,
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 14,
                    ),
                    border: _border(c.border),
                    enabledBorder: _border(c.border),
                  ),
                  child: Text(
                    selected ?? 'اختر المدينة والحي',
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 15,
                      color: selected == null ? c.textMuted : c.textPrimary,
                    ),
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}
