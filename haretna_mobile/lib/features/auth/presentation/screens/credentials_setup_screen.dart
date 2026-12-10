import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../shared/widgets/app_button.dart';
import '../controllers/auth_controller.dart';
import '../widgets/auth_text_field.dart';

class CredentialsSetupScreen extends ConsumerStatefulWidget {
  final bool phoneChange;

  const CredentialsSetupScreen({super.key, this.phoneChange = false});

  @override
  ConsumerState<CredentialsSetupScreen> createState() =>
      _CredentialsSetupScreenState();
}

class _CredentialsSetupScreenState extends ConsumerState<CredentialsSetupScreen> {
  final _formKey = GlobalKey<FormState>();
  final _tokenController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();
  bool _obscure = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(authControllerProvider.notifier).clearMessages();
    });
  }

  @override
  void dispose() {
    _tokenController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final controller = ref.read(authControllerProvider.notifier);
    final ok = widget.phoneChange
        ? await controller.completePhoneChange(
            setupToken: _tokenController.text,
            password: _passwordController.text,
          )
        : await controller.completeSetup(
            setupToken: _tokenController.text,
            password: _passwordController.text,
          );
    if (!mounted) return;
    if (ok) {
      _passwordController.clear();
      _confirmController.clear();
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.phoneChange ? 'إكمال تغيير الهاتف' : 'تعيين كلمة المرور',
        ),
      ),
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
                    color: AppColors.surfaceLow,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Text(
                    widget.phoneChange
                        ? 'أدخل رمز تغيير الهاتف الذي سلّمه المشرف بعد التحقق من الرقم الجديد. لا يتم تغيير الهاتف من الملف الشخصي مباشرة.'
                        : 'أدخل رمز الإعداد الذي سلّمه المشرف ثم اختر كلمة مرور. بعد النجاح سجّل الدخول بالهاتف المرتبط وكلمة المرور الجديدة.',
                    style: const TextStyle(
                      fontSize: 13,
                      height: 1.6,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                if (state.errorMessage != null)
                  _Banner(
                    text: state.errorMessage!,
                    color: AppColors.error,
                    background: AppColors.errorContainer,
                  ),
                if (state.noticeMessage != null)
                  _Banner(
                    text: state.noticeMessage!,
                    color: AppColors.primary,
                    background: AppColors.primarySurface,
                  ),
                AuthTextField(
                  controller: _tokenController,
                  label: 'رمز الإعداد',
                  hint: 'الصق الرمز المشرف',
                  prefixIcon: Icons.vpn_key_outlined,
                  validator: (value) =>
                      value == null || value.trim().isEmpty ? 'أدخل الرمز' : null,
                ),
                const SizedBox(height: 16),
                AuthTextField(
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
                  validator: (value) => value == null || value.length < 6
                      ? 'كلمة المرور 6 أحرف على الأقل'
                      : null,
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
                const SizedBox(height: 20),
                AppButton(
                  text: widget.phoneChange ? 'إكمال تغيير الهاتف' : 'تعيين كلمة المرور',
                  icon: Icons.check_circle_outline,
                  isLoading: state.isSubmitting,
                  onPressed: state.isSubmitting ? null : _submit,
                ),
                const SizedBox(height: 10),
                if (state.noticeMessage != null)
                  OutlinedButton(
                    onPressed: () => context.go('/login'),
                    child: const Text('الانتقال لتسجيل الدخول'),
                  ),
                TextButton(
                  onPressed: () => context.go('/recover'),
                  child: const Text('العودة لطلب الاستعادة'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Banner extends StatelessWidget {
  final String text;
  final Color color;
  final Color background;
  const _Banner({
    required this.text,
    required this.color,
    required this.background,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(text, style: TextStyle(color: color, fontSize: 13, height: 1.5)),
    );
  }
}
