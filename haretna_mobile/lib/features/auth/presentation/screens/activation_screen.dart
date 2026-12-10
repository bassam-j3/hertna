import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../shared/widgets/app_button.dart';
import '../controllers/auth_controller.dart';
import '../widgets/auth_text_field.dart';

class ActivationScreen extends ConsumerStatefulWidget {
  const ActivationScreen({super.key});

  @override
  ConsumerState<ActivationScreen> createState() => _ActivationScreenState();
}

class _ActivationScreenState extends ConsumerState<ActivationScreen> {
  final _formKey = GlobalKey<FormState>();
  final _tokenController = TextEditingController();
  final _phoneController = TextEditingController();
  final _nameController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();
  bool _obscure = true;

  @override
  void dispose() {
    _tokenController.dispose();
    _phoneController.dispose();
    _nameController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final ok = await ref.read(authControllerProvider.notifier).activate(
          setupToken: _tokenController.text,
          password: _passwordController.text,
          name: _nameController.text,
          phone: _phoneController.text,
        );
    if (!mounted) return;
    if (ok) context.go('/home');
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('تفعيل الحساب')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppColors.primarySurface,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Text(
                    'رمز الإعداد يُسلّم لك حضوريًا أو عبر مسار اللجنة المشرف. لا تشاركه مع أي شخص آخر، ولا توجد رسائل SMS في هذه النسخة.',
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.6,
                      color: AppColors.onPrimaryContainer,
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                if (state.errorMessage != null)
                  _InlineError(text: state.errorMessage!),
                AuthTextField(
                  fieldKey: const Key('activation_token'),
                  controller: _tokenController,
                  label: 'رمز الإعداد',
                  hint: 'الصق الرمز الذي سلّمك إياه المشرف',
                  prefixIcon: Icons.vpn_key_outlined,
                  validator: (value) =>
                      value == null || value.trim().isEmpty ? 'أدخل رمز الإعداد' : null,
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  controller: _nameController,
                  label: 'الاسم (اختياري)',
                  hint: 'إن تُرك فارغًا يُستخدم اسم افتراضي',
                  prefixIcon: Icons.person_outline,
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  controller: _phoneController,
                  label: 'رقم الهاتف (اختياري إذا كان مرتبطًا بالرمز)',
                  hint: '09xxxxxxxx',
                  prefixIcon: Icons.phone_outlined,
                  keyboardType: TextInputType.phone,
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  fieldKey: const Key('activation_password'),
                  controller: _passwordController,
                  label: 'كلمة المرور الجديدة',
                  hint: '6 أحرف على الأقل',
                  prefixIcon: Icons.lock_outline,
                  obscureText: _obscure,
                  suffixIcon: IconButton(
                    onPressed: () => setState(() => _obscure = !_obscure),
                    icon: Icon(
                      _obscure
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined,
                    ),
                  ),
                  validator: (value) {
                    if (value == null || value.length < 6) {
                      return 'كلمة المرور 6 أحرف على الأقل';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  controller: _confirmController,
                  label: 'تأكيد كلمة المرور',
                  hint: 'أعد كتابة كلمة المرور',
                  prefixIcon: Icons.lock_reset_outlined,
                  obscureText: true,
                  validator: (value) => value != _passwordController.text
                      ? 'كلمتا المرور غير متطابقتين'
                      : null,
                ),
                const SizedBox(height: 22),
                AppButton(
                  text: 'تفعيل وتسجيل الدخول',
                  icon: Icons.check_circle_outline,
                  isLoading: state.isSubmitting,
                  onPressed: state.isSubmitting ? null : _submit,
                ),
                const SizedBox(height: 12),
                OutlinedButton(
                  onPressed: state.isSubmitting ? null : () => context.go('/login'),
                  child: const Text('العودة لتسجيل الدخول'),
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: state.isSubmitting
                      ? null
                      : () => context.go('/recovery-setup?mode=setup'),
                  child: const Text('لدي رمز استعادة وأريد تعيين كلمة مرور'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _InlineError extends StatelessWidget {
  final String text;

  const _InlineError({required this.text});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.errorContainer,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(
        text,
        style: const TextStyle(color: AppColors.onErrorContainer, fontSize: 13),
      ),
    );
  }
}
