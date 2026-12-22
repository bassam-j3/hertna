import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';


import '../../../../shared/widgets/app_button.dart';
import '../../../../shared/widgets/back_navigation.dart';
import '../controllers/auth_controller.dart';
import '../widgets/auth_text_field.dart';
import '../widgets/auth_ui.dart';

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
  final _scrollController = ScrollController();
  String _mode = 'REGISTERED_PHONE';

  @override
  void initState() {
    super.initState();
    // Opened from Profile by a signed-in user: their current phone is known.
    final phone = ref.read(authControllerProvider).user?.phone;
    if (phone != null && phone.trim().isNotEmpty) {
      _phoneController.text = phone.trim();
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(authControllerProvider.notifier).clearMessages();
    });
  }

  @override
  void dispose() {
    _phoneController.dispose();
    _newPhoneController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final controller = ref.read(authControllerProvider.notifier);
    final newPhone = _mode == 'PHONE_CHANGE' ? _newPhoneController.text : null;
    final signedIn = ref.read(authControllerProvider).isAuthenticated;
    final ok = signedIn
        ? await controller.requestOwnRecovery(mode: _mode, newPhone: newPhone)
        : await controller.requestRecovery(
            phone: _phoneController.text,
            mode: _mode,
            newPhone: newPhone,
          );
    if (!mounted) return;
    if (ok) _newPhoneController.clear();
    // The outcome is shown above the form; the button is far below it.
    FocusScope.of(context).unfocus();
    if (_scrollController.hasClients) {
      await _scrollController.animateTo(
        0,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
      );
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
    final signedIn = state.isAuthenticated;
    final fallback = signedIn ? '/home' : '/login';
    final scaffold = Scaffold(
      appBar: AppBar(
        leading: AppBackButton(fallback: fallback),
        title: const Text('استعادة الوصول'),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          controller: _scrollController,
          padding: const EdgeInsets.all(20),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AuthHeader(
                  icon: Icons.support_agent_rounded,
                  title: 'طلب مراجعة من لجنة الحي',
                  subtitle: signedIn
                      ? 'اختر نوع الطلب وأرسله. تتحقق لجنة الحي منه وتعتمده الإدارة، ثم يسلّمك المشرف رمز إعداد.'
                      : 'أدخل رقم هاتفك وأرسل الطلب. تتحقق لجنة الحي منه وتعتمده الإدارة، ثم يسلّمك المشرف رمز إعداد لتعيين كلمة مرور جديدة.',
                  note: signedIn
                      ? 'لن تصلك رسالة SMS. احتفظ بمرجع الطلب الذي يظهر بعد الإرسال.'
                      : 'لن تصلك رسالة SMS. تظهر عبارة «تم إرسال الطلب» دائمًا، ولا تعني أن الرقم مسجّل.',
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
                DropdownButtonFormField<String>(
                  initialValue: _mode,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'نوع الطلب'),
                  items: _modes.entries
                      .map(
                        (entry) => DropdownMenuItem(
                          value: entry.key,
                          child: Text(
                            entry.value,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: (value) {
                    if (value != null) setState(() => _mode = value);
                  },
                ),
                const SizedBox(height: 16),
                AuthTextField(
                  fieldKey: const Key('recovery_phone'),
                  controller: _phoneController,
                  label: 'رقم الهاتف الحالي',
                  readOnly: signedIn,
                  isRequired: true,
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
                    isRequired: true,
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
                  key: const Key('recovery_open_setup'),
                  onPressed: () => _open('/recovery-setup?mode=setup'),
                  child: const Text('تعيين كلمة مرور برمز الاستعادة'),
                ),
                const SizedBox(height: 8),
                OutlinedButton(
                  key: const Key('recovery_open_phone_change'),
                  onPressed: () => _open('/recovery-setup?mode=phone-change'),
                  child: const Text('إكمال تغيير الهاتف برمز مشرف'),
                ),
                if (!signedIn) ...[
                  const SizedBox(height: 8),
                  TextButton(
                    onPressed: () => context.go('/login'),
                    child: const Text('العودة لتسجيل الدخول'),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
    return SecondaryRouteScope(fallback: fallback, child: scaffold);
  }
}
