import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../shared/widgets/app_button.dart';
import '../../../../shared/widgets/haretna_logo.dart';
import '../controllers/auth_controller.dart';
import '../widgets/auth_text_field.dart';
import '../widgets/auth_ui.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscure = true;

  @override
  void dispose() {
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final ok = await ref.read(authControllerProvider.notifier).login(
          phone: _phoneController.text,
          password: _passwordController.text,
        );
    if (!mounted) return;
    if (ok) {
      context.go('/home');
    }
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
    final c = context.haretna;
    // On a short phone a smaller logo keeps the sign-up button in sight.
    final compact = MediaQuery.sizeOf(context).height < 700;

    return Scaffold(
      backgroundColor: c.background,
      body: Stack(
        children: [
          // Soft branded band behind the logo.
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: 260,
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    c.primarySurface.withValues(
                      alpha: context.isDarkMode ? 0.8 : 0.55,
                    ),
                    c.background,
                  ],
                ),
              ),
            ),
          ),
          SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 460),
                  child: Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // The official logo already carries the حارتنا wordmark.
                        Center(
                          child: Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: context.isDarkMode
                                  ? Colors.transparent
                                  : Colors.white,
                              borderRadius:
                                  BorderRadius.circular(compact ? 26 : 36),
                              boxShadow: context.isDarkMode
                                  ? null
                                  : [
                                      BoxShadow(
                                        color: c.primary.withValues(alpha: 0.1),
                                        blurRadius: 24,
                                        offset: const Offset(0, 8),
                                      ),
                                    ],
                            ),
                            child: HaretnaLogo.full(size: compact ? 96 : 148),
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          'تطبيق الجيران للطلبات والمساعدة',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: c.textSecondary,
                          ),
                        ),
                        const SizedBox(height: 22),
                        if (state.errorMessage != null)
                          AuthNotice(
                            text: state.errorMessage!,
                            tone: AuthTone.error,
                          ),
                        if (state.noticeMessage != null)
                          AuthNotice(
                            text: state.noticeMessage!,
                            tone: AuthTone.info,
                          ),
                        AuthCard(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(
                                'أهلاً بك من جديد',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.w800,
                                  color: c.textPrimary,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'ادخل برقم هاتفك وكلمة المرور.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 12.5,
                                  color: c.textSecondary,
                                ),
                              ),
                              const SizedBox(height: 16),
                              AuthTextField(
                                fieldKey: const Key('login_phone'),
                                controller: _phoneController,
                                label: 'رقم الهاتف',
                                hint: 'مثال: 09xxxxxxxx',
                                prefixIcon: Icons.phone_outlined,
                                keyboardType: TextInputType.phone,
                                validator: (value) {
                                  if (value == null || value.trim().isEmpty) {
                                    return 'أدخل رقم الهاتف';
                                  }
                                  return null;
                                },
                              ),
                              const SizedBox(height: 14),
                              AuthTextField(
                                fieldKey: const Key('login_password'),
                                controller: _passwordController,
                                label: 'كلمة المرور',
                                hint: 'كلمة المرور الخاصة بحسابك',
                                prefixIcon: Icons.lock_outline,
                                obscureText: _obscure,
                                suffixIcon: IconButton(
                                  tooltip: _obscure
                                      ? 'إظهار كلمة المرور'
                                      : 'إخفاء كلمة المرور',
                                  onPressed: () =>
                                      setState(() => _obscure = !_obscure),
                                  icon: Icon(
                                    _obscure
                                        ? Icons.visibility_outlined
                                        : Icons.visibility_off_outlined,
                                  ),
                                ),
                                validator: (value) {
                                  if (value == null || value.isEmpty) {
                                    return 'أدخل كلمة المرور';
                                  }
                                  if (value.length < 6) {
                                    return 'كلمة المرور 6 أحرف على الأقل';
                                  }
                                  return null;
                                },
                              ),
                              const SizedBox(height: 20),
                              AppButton(
                                text: 'تسجيل الدخول',
                                icon: Icons.login_rounded,
                                isLoading: state.isSubmitting,
                                onPressed: state.isSubmitting ? null : _submit,
                              ),
                            ],
                          ),
                        ),
                        const AuthDivider(label: 'أو'),
                        OutlinedButton.icon(
                          key: const Key('login_signup'),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(50),
                            backgroundColor: c.primarySurface,
                            side: BorderSide(color: c.primary, width: 1.4),
                          ),
                          onPressed: state.isSubmitting
                              ? null
                              : () => _open('/signup'),
                          icon: const Icon(Icons.person_add_alt_1_rounded),
                          label: const _ButtonLabel('إنشاء حساب جديد'),
                        ),
                        const SizedBox(height: 10),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(48),
                            backgroundColor: c.card,
                          ),
                          onPressed: state.isSubmitting
                              ? null
                              : () => _open('/activate'),
                          icon: const Icon(Icons.vpn_key_outlined),
                          label: const _ButtonLabel('تفعيل حساب برمز إعداد'),
                        ),
                        const SizedBox(height: 8),
                        TextButton.icon(
                          onPressed: state.isSubmitting
                              ? null
                              : () => _open('/recover'),
                          icon: const Icon(Icons.support_agent_rounded),
                          label: const _ButtonLabel(
                              'استعادة الوصول أو تغيير الهاتف'),
                        ),
                        const SizedBox(height: 16),
                        const AuthNotice(
                          icon: Icons.shield_outlined,
                          margin: EdgeInsets.zero,
                          text:
                              'توثّق لجنة الحي الحسابات الجديدة قبل فتح النشر والمساعدة. وتُسلَّم رموز التفعيل والاستعادة عبر اللجنة، ولا تُرسل رسائل SMS في هذه النسخة التجريبية.',
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Stays centred when large system text wraps it onto a second line.
class _ButtonLabel extends StatelessWidget {
  final String text;

  const _ButtonLabel(this.text);

  @override
  Widget build(BuildContext context) => Text(text, textAlign: TextAlign.center);
}
