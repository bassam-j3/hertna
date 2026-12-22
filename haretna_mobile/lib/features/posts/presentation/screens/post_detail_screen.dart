import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../core/errors/failures.dart';
import '../../../../core/utils/display.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../swaps/data/repositories/swaps_repository_impl.dart';
import '../../../map/presentation/widgets/neighborhood_preview_map.dart';
import '../../domain/entities/post.dart';
import '../controllers/posts_controller.dart';
import '../../../../shared/widgets/back_navigation.dart';

/// Browse-only request detail.
///
/// The mobile contract deliberately exposes no phone number, coordinates, or
/// owner controls for anonymous requests. Helpers may apply to anonymous
/// requests through the normal exchange endpoint; the requester stays
/// anonymous (alias-only counterpart, identity/contact only through explicit
/// consent grants), so no requester identity is ever rendered here.
class PostDetailScreen extends ConsumerStatefulWidget {
  final String postId;

  const PostDetailScreen({super.key, required this.postId});

  @override
  ConsumerState<PostDetailScreen> createState() => _PostDetailScreenState();
}

class _PostDetailScreenState extends ConsumerState<PostDetailScreen> {
  bool _applying = false;

  Future<void> _apply(Post post) async {
    if (_applying) return;
    final auth = ref.read(authControllerProvider);
    if (auth.isOffline) {
      _showMessage('لا يمكن تقديم عرض دون اتصال بالخادم.');
      return;
    }
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('تقديم عرض مساعدة'),
        content: const Text(
          'سيُنشأ تبادل جديد بحالة "بانتظار قرار صاحب الطلب". لا يبدأ أي التزام قبل قبول صاحب الطلب للشروط. يمكنك سحبه قبل القبول.',
          style: TextStyle(height: 1.5),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('تقديم العرض'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() => _applying = true);
    try {
      final swap = await ref.read(swapsRepositoryProvider).createApplication(
            postId: post.id,
            idempotencyKey:
                'mobile-${DateTime.now().microsecondsSinceEpoch}-${post.id}',
          );
      if (!mounted) return;
      await context.push('/exchanges/${swap.id}');
      ref.invalidate(
        postDetailProvider((
          id: widget.postId,
          originNeighborhoodId:
              ref.read(authControllerProvider).user?.neighborhoodId,
        )),
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      _showMessage(failure.message);
    } catch (_) {
      if (!mounted) return;
      _showMessage('تعذر تأكيد إنشاء العرض. لم يتم افتراض نجاح العملية.');
    } finally {
      if (mounted) setState(() => _applying = false);
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authControllerProvider).user;
    final origin = user?.neighborhoodId;
    final provider = postDetailProvider((
      id: widget.postId,
      originNeighborhoodId: origin,
    ));
    final asyncPost = ref.watch(provider);

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackButton(),
        title: const Text('تفاصيل الطلب'),
        actions: [
          IconButton(
            tooltip: 'تحديث',
            onPressed: () => ref.invalidate(provider),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: asyncPost.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) => _LoadError(
          message: error is Failure
              ? error.message
              : 'تعذر تحميل الطلب أو لم يعد متاحاً.',
          onRetry: () => ref.invalidate(provider),
        ),
        data: (post) {
          final isOwner =
              !post.isAnonymous && post.user?.id != null && post.user!.id == user?.id;
          return RefreshIndicator(
            color: AppColors.primary,
            onRefresh: () async => ref.invalidate(provider),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 32),
              children: [
                _HeaderCard(post: post),
                const SizedBox(height: 12),
                _Section(
                  title: 'التفاصيل',
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      SelectableText(
                        post.isAnonymous
                            ? 'الطلبات المجهولة تعرض فقط التصنيف ونوع الحاجة والكمية؛ لا يوجد وصف حر.'
                            : (post.description.isEmpty
                                ? 'لم يضف صاحب الطلب وصفاً.'
                                : post.description),
                        style: const TextStyle(fontSize: 13.5, height: 1.6),
                      ),
                      if (post.isAnonymous) ...[
                        const SizedBox(height: 10),
                        const _Notice(
                          icon: Icons.shield_outlined,
                          text:
                              'طلب مجهول: يعرض التطبيق التصنيف والكمية فقط. لا يُرسل أو يُعرض اسم أو هاتف أو صور أو إحداثيات.',
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                _Section(
                  title: 'المسافة والحي',
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(
                            Icons.near_me_outlined,
                            size: 18,
                            color: AppColors.textMuted,
                          ),
                          const SizedBox(width: 8),
                          Text(
                            post.distanceBand.label,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        post.neighborhood == null
                            ? 'الحي غير معروض لهذا الطلب.'
                            : '${post.neighborhood!.name}، ${post.neighborhood!.city}',
                        style: const TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textSecondary,
                        ),
                      ),
                      NeighborhoodPreviewMap(
                        neighborhoodId: post.neighborhood?.id,
                      ),
                      const SizedBox(height: 6),
                      const Text(
                        'المسافة تقريبية ضمن أربع فئات فقط. لا يستخدم التطبيق GPS ولا يعرض موقعاً مباشراً.',
                        style: TextStyle(
                          fontSize: 11.5,
                          height: 1.5,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                if (isOwner)
                  const _Notice(
                    icon: Icons.person_outline,
                    text:
                        'هذا طلبك أنت. تابع العروض من "مبادلاتي"، ويمكن إعادة فتح الطلب الملغى من تفاصيل التبادل عندما يسمح الخادم بذلك.',
                  )
                else
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: _applying ? null : () => _apply(post),
                      icon: _applying
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.handshake_outlined),
                      label: Text(
                        _applying ? 'جارٍ إرسال العرض…' : 'تقديم عرض مساعدة',
                      ),
                    ),
                  ),
                if (post.isAnonymous && !isOwner) ...[
                  const SizedBox(height: 10),
                  const _Notice(
                    key: Key('anonymous_apply_note'),
                    icon: Icons.visibility_off_outlined,
                    text:
                        'هذا طلب مجهول: يمكنك التقدّم للمساعدة كالمعتاد، وتبقى هوية صاحب الطلب مخفية. لا تظهر بيانات التواصل إلا بإذن صريح منه داخل التبادل.',
                  ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }
}

class _HeaderCard extends StatelessWidget {
  final Post post;

  const _HeaderCard({required this.post});

  @override
  Widget build(BuildContext context) {
    final displayTitle = post.isAnonymous
        ? (post.structuredSummary.isEmpty
            ? 'طلب مساعدة مجهول'
            : post.structuredSummary)
        : post.title;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                _Pill(
                  label: post.categoryLabel,
                  color: AppColors.primarySurface,
                  textColor: AppColors.primary,
                ),
                if (post.urgent)
                  const _Pill(
                    label: 'عاجل',
                    color: AppColors.urgentHeroBg,
                    textColor: AppColors.urgent,
                  ),
                if (post.isAnonymous)
                  const _Pill(
                    label: 'مجهول',
                    color: AppColors.surfaceHigh,
                    textColor: AppColors.textSecondary,
                  ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              displayTitle,
              style: const TextStyle(
                fontSize: 19,
                fontWeight: FontWeight.bold,
                height: 1.4,
              ),
            ),
            if (post.isAnonymous && post.structuredSummary.isNotEmpty) ...[
              const SizedBox(height: 6),
              const Text(
                'تصنيف منظم فقط — لا عنوان أو وصف حر.',
                style: TextStyle(
                  fontSize: 13,
                  color: AppColors.textSecondary,
                ),
              ),
            ],
            const SizedBox(height: 10),
            Row(
              children: [
                const Icon(
                  Icons.schedule_rounded,
                  size: 15,
                  color: AppColors.textMuted,
                ),
                const SizedBox(width: 5),
                Text(
                  relativeTime(post.createdAt),
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: AppColors.textMuted,
                  ),
                ),
                if (!post.isAnonymous && post.user != null) ...[
                  const SizedBox(width: 14),
                  const Icon(
                    Icons.person_outline_rounded,
                    size: 15,
                    color: AppColors.textMuted,
                  ),
                  const SizedBox(width: 5),
                  Flexible(
                    child: Text(
                      post.user!.name,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _Pill extends StatelessWidget {
  final String label;
  final Color color;
  final Color textColor;

  const _Pill({
    required this.label,
    required this.color,
    required this.textColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11.5,
          fontWeight: FontWeight.w600,
          color: textColor,
        ),
      ),
    );
  }
}

class _Section extends StatelessWidget {
  final String title;
  final Widget child;

  const _Section({required this.title, required this.child});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 10),
            child,
          ],
        ),
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  final IconData icon;
  final String text;

  const _Notice({super.key, required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.surfaceLow,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: AppColors.textSecondary),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.55,
                color: AppColors.textSecondary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _LoadError extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const _LoadError({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.inbox_outlined, size: 48, color: AppColors.textMuted),
            const SizedBox(height: 10),
            Text(message, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: onRetry,
              child: const Text('إعادة المحاولة'),
            ),
          ],
        ),
      ),
    );
  }
}
