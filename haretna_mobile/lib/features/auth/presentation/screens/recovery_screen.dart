import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../shared/widgets/app_button.dart';
import '../controllers/auth_controller.dart';
import '../widgets/auth_text_field.dart';

class RecoveryScreen extends ConsumerStatefulWidget {
  const RecoveryScreen({super.key});

  @override
  ConsumerState<RecoveryScreen> createState() => _RecoveryScreenState();
}

class _RecoveryScreenState extends ConsumerState<RecoveryScreen> {
  static const _modes = <String, String>{
    'REGISTERED_PHONE': 'استعادة بكلمة مرور على الهاتف المسجل',
    'LOST_PHONE': 'فقدت الهاتف المسجل',
    'PHONE_CHANGE': 'تغيير رقم الهاتف',
  };

  final _formKey = GlobalKey<FormState>();
  final _phoneController = TextEditingController();
  final _newPhoneController = TextEditingController();
  String _mode = 'REGISTERED_PHONE';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(authControllerProvider.notifier).clearMessages();
    });
  }

  @override
  void dispose() {
    _phoneController.dispose();
    _newPhoneController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final ok = await ref.read(authControllerProvider.notifier).requestRecovery(
          phone: _phoneController.text,
          mode: _mode,
          newPhone: _mode == 'PHONE_CHANGE' ? _newPhoneController.text : null,
        );
    if (!mounted) return;
    if (ok) _formKey.currentState?.reset();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('استعادة الوصول')),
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
                  child: const Text(
                    'هذا طلب مراجعة وليس تسجيل دخول فوريًا. لا يوجد إرسال رسائل SMS؛ يراجع فريق اللجنة الطلب ويُصدر رمز إعداد عبر مسار مشرف. تعرض الواجهة دائمًا «تم استلام الطلب» ولا تؤكد وجود الحساب من عدمه.',
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.65,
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
                DropdownButtonFormField<String>(
                  initialValue: _mode,
                  decoration: const InputDecoration(labelText: 'نوع الطلب'),
                  items: _modes.entries
                      .map(
                        (entry) => DropdownMenuItem(
                          value: entry.key,
                          child: Text(entry.value),
                        ),
                      )
                      .toList(),
                  onChanged: (value) {
                    if (value != null) setState(() => _mode = value);
                  },
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  controller: _phoneController,
                  label: 'رقم الهاتف الحالي',
                  hint: '09xxxxxxxx',
                  prefixIcon: Icons.phone_outlined,
                  keyboardType: TextInputType.phone,
                  validator: (value) =>
                      value == null || value.trim().isEmpty ? 'أدخل رقم الهاتف' : null,
                ),
                if (_mode == 'PHONE_CHANGE') ...[
                  const SizedBox(height: 16),
                  AuthTextField(
                    controller: _newPhoneController,
                    label: 'رقم الهاتف الجديد',
                    hint: '09xxxxxxxx',
                    prefixIcon: Icons.phone_iphone_rounded,
                    keyboardType: TextInputType.phone,
                    validator: (value) =>
                        value == null || value.trim().isEmpty
                            ? 'أدخل الرقم الجديد'
                            : null,
                  ),
                ],
                const SizedBox(height: 20),
                AppButton(
                  text: 'إرسال طلب المراجعة',
                  icon: Icons.send_outlined,
                  isLoading: state.isSubmitting,
                  onPressed: state.isSubmitting ? null : _submit,
                ),
                const SizedBox(height: 18),
                const Divider(),
                const SizedBox(height: 10),
                const Text(
                  'إذا سلّمك المشرف رمز إعداد:',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                OutlinedButton(
                  onPressed: () => context.go('/recovery-setup?mode=setup'),
                  child: const Text('تعيين كلمة مرور برمز الاستعادة'),
                ),
                const SizedBox(height: 8),
                OutlinedButton(
                  onPressed: () => context.go('/recovery-setup?mode=phone-change'),
                  child: const Text('إكمال تغيير الهاتف برمز مشرف'),
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: () => context.go('/login'),
                  child: const Text('العودة لتسجيل الدخول'),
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
