import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/theme/theme_mode_controller.dart';
import '../../../../core/utils/display.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../auth/presentation/controllers/auth_state.dart';
import '../../../auth/domain/entities/user.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  Future<void> _editProfile(
    BuildContext context,
    WidgetRef ref,
    AuthState auth,
  ) async {
    final user = auth.user;
    if (user == null) return;
    final nameController = TextEditingController(text: user.name);
    final bioController = TextEditingController(text: user.bio ?? '');
    final formKey = GlobalKey<FormState>();

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AppColors.surfaceLowest,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.only(
          left: 20,
          right: 20,
          top: 20,
          bottom: MediaQuery.of(sheetContext).viewInsets.bottom + 20,
        ),
        child: SingleChildScrollView(
          child: Form(
            key: formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'تعديل الملف الشخصي',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 6),
                const Text(
                  'لا يمكن تغيير رقم الهاتف من هنا. تغيير الهاتف يحتاج مساراً مشرفاً عبر لجنة الحي.',
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.5,
                    color: AppColors.textSecondary,
                  ),
                ),
                const SizedBox(height: 16),
                TextFormField(
                  key: const Key('profile_name'),
                  controller: nameController,
                  maxLength: 80,
                  decoration: const InputDecoration(
                    labelText: 'الاسم',
                    prefixIcon: Icon(Icons.person_outline),
                  ),
                  validator: (value) {
                    final clean = value?.trim() ?? '';
                    if (clean.isEmpty) return 'أدخل اسماً صالحاً.';
                    return null;
                  },
                ),
                const SizedBox(height: 8),
                TextFormField(
                  key: const Key('profile_bio'),
                  controller: bioController,
                  maxLength: 300,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'نبذة (اختياري)',
                    alignLabelWithHint: true,
                  ),
                ),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: () async {
                    if (!(formKey.currentState?.validate() ?? false)) return;
                    Navigator.of(sheetContext).pop();
                    final ok = await ref
                        .read(authControllerProvider.notifier)
                        .updateProfile(
                          name: nameController.text.trim(),
                          bio: bioController.text.trim(),
                        );
                    if (!context.mounted) return;
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          ok
                              ? 'تم تحديث الملف بعد تأكيد الخادم.'
                              : 'تعذر تحديث الملف. لم يتم افتراض نجاح العملية.',
                        ),
                      ),
                    );
                  },
                  child: const Text('حفظ'),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    nameController.dispose();
    bioController.dispose();
  }

  Future<void> _pickAvatar(
    BuildContext sheetContext,
    WidgetRef ref,
    ImageSource source,
  ) async {
    Navigator.of(sheetContext).pop();
    await ref.read(authControllerProvider.notifier).pickAndUploadAvatar(source);
  }

  void _showAvatarSheet(BuildContext context, WidgetRef ref) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: AppColors.surfaceLowest,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (sheetContext) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 14),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Padding(
                padding: EdgeInsets.only(bottom: 8),
                child: Text(
                  'صورة الملف الشخصي',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
              ),
              ListTile(
                leading: const Icon(
                  Icons.photo_library_rounded,
                  color: AppColors.primary,
                ),
                title: const Text('المعرض'),
                onTap: () => _pickAvatar(
                  sheetContext,
                  ref,
                  ImageSource.gallery,
                ),
              ),
              ListTile(
                leading: const Icon(
                  Icons.camera_alt_rounded,
                  color: AppColors.primary,
                ),
                title: const Text('الكاميرا'),
                onTap: () => _pickAvatar(
                  sheetContext,
                  ref,
                  ImageSource.camera,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final user = auth.user;

    return Scaffold(
      appBar: AppBar(
        title: const Text('حسابي'),
        actions: [
          if (!auth.isOffline && user != null)
            IconButton(
              tooltip: 'تعديل الملف',
              onPressed: () => _editProfile(context, ref, auth),
              icon: const Icon(Icons.edit_outlined),
            ),
          IconButton(
            tooltip: 'تحديث',
            onPressed: auth.isOffline
                ? null
                : () => ref.read(authControllerProvider.notifier).refreshUser(),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: user == null
          ? const Center(child: Text('لا توجد جلسة نشطة.'))
          : RefreshIndicator(
              color: AppColors.primary,
              onRefresh: () =>
                  ref.read(authControllerProvider.notifier).refreshUser(),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
                children: [
                  if (auth.isOffline)
                    const _Banner(
                      color: AppColors.urgentHeroBg,
                      icon: Icons.wifi_off_rounded,
                      text:
                          'وضع غير متصل: هذه نسخة محفوظة من ملفك. لا يمكن تعديل الملف أو الصورة أو فتح الجلسات.',
                    ),
                  if (auth.errorMessage != null)
                    _Banner(
                      color: AppColors.errorContainer,
                      icon: Icons.error_outline,
                      text: auth.errorMessage!,
                    ),
                  if (auth.noticeMessage != null)
                    _Banner(
                      color: AppColors.primarySurface,
                      icon: Icons.info_outline,
                      text: auth.noticeMessage!,
                    ),
                  _HeaderCard(
                    auth: auth,
                    onAvatarTap:
                        auth.isOffline ? null : () => _showAvatarSheet(context, ref),
                  ),
                  const SizedBox(height: 12),
                  _ReputationCard(auth: auth),
                  const SizedBox(height: 12),
                  _InfoCard(user: user),
                  const SizedBox(height: 12),
                  const _AppearanceCard(),
                  const SizedBox(height: 12),
                  Card(
                    margin: EdgeInsets.zero,
                    child: Column(
                      children: [
                        ListTile(
                          leading: const Icon(
                            Icons.devices_rounded,
                            color: AppColors.primary,
                          ),
                          title: const Text('الجلسات والأجهزة'),
                          subtitle: const Text(
                            'راجع الجلسات النشطة وألغِ الأخرى.',
                          ),
                          trailing: const Icon(Icons.chevron_left_rounded),
                          onTap: auth.isOffline
                              ? null
                              : () => context.push('/sessions'),
                        ),
                        const Divider(height: 1),
                        ListTile(
                          leading: const Icon(
                            Icons.lock_reset_rounded,
                            color: AppColors.primary,
                          ),
                          title: const Text('استعادة الحساب أو تغيير الهاتف'),
                          subtitle: const Text(
                            'يُصدر الرمز عبر لجنة الحي فقط. لا يوجد إرسال SMS في هذا الإصدار.',
                          ),
                          trailing: const Icon(Icons.chevron_left_rounded),
                          onTap: auth.isOffline
                              ? null
                              : () => context.push('/recover'),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),
                  OutlinedButton.icon(
                    onPressed: auth.isSubmitting
                        ? null
                        : () => ref
                            .read(authControllerProvider.notifier)
                            .logout(),
                    icon: const Icon(Icons.logout_rounded),
                    label: const Text('تسجيل الخروج'),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'تسجيل الخروج يمسح رموز الجلسة والملف المحفوظ وخريطة التبادلات من هذا الجهاز.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 11,
                      height: 1.5,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}

class _HeaderCard extends StatelessWidget {
  final AuthState auth;
  final VoidCallback? onAvatarTap;

  const _HeaderCard({required this.auth, this.onAvatarTap});

  @override
  Widget build(BuildContext context) {
    final user = auth.user!;
    final avatar = resolveMediaUrl(user.avatar);
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            Stack(
              children: [
                CircleAvatar(
                  radius: 44,
                  backgroundColor: AppColors.primarySurface,
                  backgroundImage: avatar == null ? null : NetworkImage(avatar),
                  child: avatar == null
                      ? Text(
                          user.name.trim().isEmpty
                              ? 'ح'
                              : user.name.trim().substring(0, 1),
                          style: const TextStyle(
                            fontSize: 30,
                            fontWeight: FontWeight.bold,
                            color: AppColors.primary,
                          ),
                        )
                      : null,
                ),
                if (onAvatarTap != null)
                  PositionedDirectional(
                    bottom: 0,
                    end: 0,
                    child: GestureDetector(
                      onTap: onAvatarTap,
                      child: Container(
                        padding: const EdgeInsets.all(7),
                        decoration: const BoxDecoration(
                          color: AppColors.primary,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          Icons.camera_alt_rounded,
                          size: 16,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              user.name,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              alignment: WrapAlignment.center,
              children: [
                if (user.phoneVerified)
                  const _Badge(
                    icon: Icons.phone_android_rounded,
                    label: 'هاتف موثّق',
                    color: AppColors.primary,
                  ),
                if (user.admission == 'ADMITTED')
                  const _Badge(
                    icon: Icons.verified_user_outlined,
                    label: 'عضوية معتمدة',
                    color: AppColors.success,
                  ),
                _Badge(
                  icon: Icons.badge_outlined,
                  label: user.userType == 'user'
                      ? 'مستخدم عادي'
                      : user.userType,
                  color: AppColors.textSecondary,
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              user.neighborhood?.trim().isNotEmpty == true
                  ? '${user.neighborhood}${user.city?.trim().isNotEmpty == true ? '، ${user.city}' : ''}'
                  : 'الحي غير محدد',
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 12.5,
                color: AppColors.textSecondary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Badge extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;

  const _Badge({
    required this.icon,
    required this.label,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: color),
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _ReputationCard extends StatelessWidget {
  final AuthState auth;

  const _ReputationCard({required this.auth});

  @override
  Widget build(BuildContext context) {
    final user = auth.user!;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'السمعة الموثّقة',
              style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 4),
            const Text(
              'تأتي التقييمات من تبادلات مكتملة بتحقق ثنائي فقط.',
              style: TextStyle(
                fontSize: 11.5,
                color: AppColors.textMuted,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _Metric(
                    value: user.ratingAverage == null
                        ? '—'
                        : user.ratingAverage!.toStringAsFixed(1),
                    label: 'متوسط التقييم',
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _Metric(
                    value: '${user.ratingCount}',
                    label: 'تقييمات موثّقة',
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _Metric(
                    value: '${user.completedHelpCount}',
                    label: 'مساعدة مكتملة',
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _Metric extends StatelessWidget {
  final String value;
  final String label;

  const _Metric({required this.value, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
      decoration: BoxDecoration(
        color: AppColors.surfaceLow,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(
        children: [
          Text(
            value,
            style: const TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.bold,
              color: AppColors.primaryDeep,
            ),
          ),
          const SizedBox(height: 3),
          Text(
            label,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 10.5,
              color: AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}

class _InfoCard extends StatelessWidget {
  final User user;

  const _InfoCard({required this.user});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: EdgeInsets.zero,
      child: Column(
        children: [
          ListTile(
            leading: const Icon(Icons.place_outlined, color: AppColors.primary),
            title: const Text('الحي'),
            subtitle: Text(
              user.neighborhood?.trim().isNotEmpty == true
                  ? user.neighborhood!
                  : 'غير محدد',
            ),
          ),
          const Divider(height: 1),
          ListTile(
            leading: const Icon(
              Icons.location_city_outlined,
              color: AppColors.primary,
            ),
            title: const Text('المدينة'),
            subtitle: Text(
              user.city?.trim().isNotEmpty == true ? user.city! : 'غير محددة',
            ),
          ),
          const Divider(height: 1),
          ListTile(
            leading: const Icon(
              Icons.calendar_today_outlined,
              color: AppColors.primary,
            ),
            title: const Text('تاريخ الانضمام'),
            subtitle: Text(formatDate(user.joinedDate)),
          ),
        ],
      ),
    );
  }
}

class _Banner extends StatelessWidget {
  final Color color;
  final IconData icon;
  final String text;

  const _Banner({
    required this.color,
    required this.icon,
    required this.text,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(11),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 17, color: AppColors.textSecondary),
          const SizedBox(width: 7),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(fontSize: 12, height: 1.45),
            ),
          ),
        ],
      ),
    );
  }
}

/// 'المظهر' setting: follow the system, or force light/dark. Persisted.
class _AppearanceCard extends ConsumerWidget {
  const _AppearanceCard();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.haretna;
    final mode = ref.watch(themeModeProvider);

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Icon(Icons.palette_outlined, color: c.primary),
                const SizedBox(width: 12),
                Text(
                  'المظهر',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                    color: c.textPrimary,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            SegmentedButton<ThemeMode>(
              showSelectedIcon: false,
              segments: const [
                ButtonSegment(
                  value: ThemeMode.system,
                  label: Text('النظام'),
                  icon: Icon(Icons.brightness_auto_outlined),
                ),
                ButtonSegment(
                  value: ThemeMode.light,
                  label: Text('فاتح'),
                  icon: Icon(Icons.light_mode_outlined),
                ),
                ButtonSegment(
                  value: ThemeMode.dark,
                  label: Text('داكن'),
                  icon: Icon(Icons.dark_mode_outlined),
                ),
              ],
              selected: {mode},
              onSelectionChanged: (selection) => ref
                  .read(themeModeProvider.notifier)
                  .setMode(selection.first),
            ),
          ],
        ),
      ),
    );
  }
}
