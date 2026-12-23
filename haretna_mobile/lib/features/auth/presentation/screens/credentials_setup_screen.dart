import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';


import '../../../../shared/widgets/app_button.dart';
import '../../../../shared/widgets/back_navigation.dart';
import '../controllers/auth_controller.dart';
import '../widgets/auth_text_field.dart';
import '../widgets/auth_ui.dart';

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
      // The server ended every session of this account; a signed-in user
      // (opened from Profile) is signed out here and lands on login, which
      // shows the same success notice.
      final notice = ref.read(authControllerProvider).noticeMessage;
      if (notice != null) {
        await controller.endSessionAfterCredentialChange(notice);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);
    final signedIn = state.isAuthenticated;
    final fallback = signedIn ? '/home' : '/login';
    final scaffold = Scaffold(
      appBar: AppBar(
        leading: AppBackButton(fallback: fallback),
        title: Text(
          widget.phoneChange ? 'إكمال تغيير الهاتف' : 'تعيين كلمة المرور',
        ),
      ),
      body: AuthBody(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AuthHeader(
                  icon: widget.phoneChange ? Icons.phone_iphone_rounded : Icons.password_rounded,
                  title: widget.phoneChange ? 'رمز تغيير الهاتف' : 'رمز الإعداد من المشرف',
                  subtitle: widget.phoneChange
                        ? 'أدخل رمز تغيير الهاتف الذي سلّمه المشرف بعد التحقق من الرقم الجديد. لا يتم تغيير الهاتف من الملف الشخصي مباشرة.'
                        : 'أدخل رمز الإعداد الذي سلّمه المشرف ثم اختر كلمة مرور. بعد النجاح سجّل الدخول بالهاتف المرتبط وكلمة المرور الجديدة.',
                ),
                if (state.errorMessage != null)
                  AuthNotice(
                    text: state.errorMessage!,
                    tone: AuthTone.error,
                  ),
                if (state.noticeMessage != null)
                  AuthNotice(
                    text: state.noticeMessage!,
                    tone: AuthTone.success,
                  ),
                AuthTextField(
                  controller: _tokenController,
                  label: 'رمز الإعداد',
                  isRequired: true,
                  hint: 'الصق الرمز الذي سلّمك إياه المشرف',
                  prefixIcon: Icons.vpn_key_outlined,
                  validator: (value) =>
                      value == null || value.trim().isEmpty ? 'أدخل الرمز' : null,
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  controller: _passwordController,
                  label: 'كلمة المرور الجديدة',
                  isRequired: true,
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
                  isRequired: true,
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
                  onPressed: () => signedIn
                      ? leaveSecondaryScreen(context)
                      : context.go('/recover'),
                  child: Text(
                    signedIn ? 'رجوع' : 'العودة لطلب الاستعادة',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    return SecondaryRouteScope(fallback: fallback, child: scaffold);
  }
}
