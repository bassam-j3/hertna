import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';


import '../../../../shared/widgets/app_button.dart';
import '../../../../shared/widgets/back_navigation.dart';
import '../controllers/auth_controller.dart';
import '../widgets/auth_text_field.dart';
import '../widgets/auth_ui.dart';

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

  /// Pushed so Back returns here; that screen's messages must not follow.
  Future<void> _open(String location) async {
    final controller = ref.read(authControllerProvider.notifier);
    controller.clearMessages();
    await context.push(location);
    if (mounted) controller.clearMessages();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);
    final scaffold = Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(fallback: '/login'),
        title: const Text('تفعيل الحساب'),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const AuthHeader(
                  icon: Icons.vpn_key_outlined,
                  title: 'أهلاً بك في حارتنا',
                  subtitle: 'أدخل رمز الإعداد الذي سلّمك إياه مشرف لجنة الحي لتفعيل حسابك، ثم اختر كلمة مرور جديدة (6 أحرف على الأقل).',
                  note: 'الاسم ورقم الهاتف اختياريان إذا كان المشرف قد ربطهما بالرمز مسبقاً. لا تشارك الرمز مع أحد، ولن يصلك برسالة SMS.',
                ),
                if (state.errorMessage != null)
                  AuthNotice(text: state.errorMessage!, tone: AuthTone.error),
                AuthTextField(
                  fieldKey: const Key('activation_token'),
                  controller: _tokenController,
                  label: 'رمز الإعداد',
                  isRequired: true,
                  hint: 'الصق الرمز الذي سلّمك إياه المشرف',
                  prefixIcon: Icons.vpn_key_outlined,
                  validator: (value) =>
                      value == null || value.trim().isEmpty ? 'أدخل رمز الإعداد' : null,
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  controller: _nameController,
                  label: 'الاسم',
                  isRequired: false,
                  hint: 'الاسم الذي يراه جيرانك',
                  helper: 'إن تُرك فارغًا يُستخدم اسم افتراضي.',
                  prefixIcon: Icons.person_outline,
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  fieldKey: const Key('activation_phone'),
                  controller: _phoneController,
                  label: 'رقم الهاتف',
                  isRequired: false,
                  hint: '09xxxxxxxx',
                  helper: 'اتركه فارغًا إذا كان مرتبطًا بالرمز.',
                  prefixIcon: Icons.phone_outlined,
                  keyboardType: TextInputType.phone,
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  fieldKey: const Key('activation_password'),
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
                  validator: (value) {
                    if (value == null || value.length < 6) {
                      return 'كلمة المرور 6 أحرف على الأقل';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  fieldKey: const Key('activation_confirm'),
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
                      : () => _open('/recovery-setup?mode=setup'),
                  child: const Text('لدي رمز استعادة وأريد تعيين كلمة مرور'),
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
