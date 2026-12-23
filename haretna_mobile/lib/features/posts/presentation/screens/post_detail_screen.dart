import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/utils/display.dart';
import '../../../../shared/widgets/back_navigation.dart';
import '../../../../shared/widgets/haretna_notice.dart';
import '../../../../shared/widgets/haretna_pill.dart';
import '../../../../shared/widgets/haretna_section_card.dart';
import '../../../../shared/widgets/haretna_state_view.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../auth/presentation/widgets/verification_gate.dart';
import '../../../map/presentation/widgets/neighborhood_preview_map.dart';
import '../../../swaps/data/repositories/swaps_repository_impl.dart';
import '../../domain/entities/post.dart';
import '../controllers/posts_controller.dart';
import '../widgets/assistance_type_pill.dart';

/// Whether the signed-in viewer owns [post].
///
/// The server's `viewerIsOwner` flag is authoritative and is the only owner
/// signal for anonymous requests (which never carry a requester identity);
/// the author-id comparison covers older payloads without the flag.
bool isPostOwner(Post post, String? viewerId) {
  if (post.viewerIsOwner) return true;
  final authorId = post.user?.id;
  return !post.isAnonymous &&
      authorId != null &&
      authorId.isNotEmpty &&
      authorId == viewerId;
}

/// Browse-only request detail.
///
/// The mobile contract deliberately exposes no phone number, coordinates, or
/// requester identity for anonymous requests. Helpers may apply to anonymous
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
    if (!ensureVerified(context, ref)) return;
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
      // The exchange may have been withdrawn, accepted or cancelled there.
      if (mounted) _refreshPost();
    } on Failure catch (failure) {
      if (!mounted) return;
      if (failure is ConflictFailure) _refreshPost();
      _showMessage(
        failure.message,
        openExchanges: failure is ConflictFailure &&
            failure.detail == 'APPLICATION_ALREADY_ACTIVE',
      );
    } catch (_) {
      if (!mounted) return;
      _showMessage('تعذر تأكيد إنشاء العرض. لم يتم افتراض نجاح العملية.');
    } finally {
      if (mounted) setState(() => _applying = false);
    }
  }

  void _refreshPost() {
    ref.invalidate(
      postDetailProvider((
        id: widget.postId,
        originNeighborhoodId:
            ref.read(postsControllerProvider).originNeighborhoodId,
      )),
    );
  }

  void _showMessage(String message, {bool openExchanges = false}) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          action: openExchanges
              ? SnackBarAction(
                  label: 'مبادلاتي',
                  onPressed: () {
                    if (mounted) context.go('/swaps');
                  },
                )
              : null,
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authControllerProvider).user;
    // The same origin as the feed, so the band matches the card just tapped.
    final origin = ref.watch(
      postsControllerProvider.select((state) => state.originNeighborhoodId),
    );
    final provider = postDetailProvider((
      id: widget.postId,
      originNeighborhoodId: origin,
    ));
    final asyncPost = ref.watch(provider);
    final c = context.haretna;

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
        error: (error, _) => HaretnaStateView(
          icon: Icons.inbox_outlined,
          isError: true,
          title: 'تعذر عرض الطلب',
          message: error is Failure
              ? error.message
              : 'تعذر تحميل الطلب أو لم يعد متاحاً.',
          actionLabel: 'إعادة المحاولة',
          onAction: () => ref.invalidate(provider),
        ),
        data: (post) {
          final isOwner = isPostOwner(post, user?.id);
          final photo = post.isAnonymous ? null : resolveMediaUrl(post.image);
          return RefreshIndicator(
            color: c.primary,
            onRefresh: () async => ref.invalidate(provider),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 32),
              children: [
                if (photo != null) ...[
                  ClipRRect(
                    borderRadius: BorderRadius.circular(16),
                    child: AspectRatio(
                      aspectRatio: 16 / 9,
                      child: Image.network(
                        photo,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => ColoredBox(
                          color: c.surfaceLow,
                          child: Icon(
                            Icons.image_not_supported_outlined,
                            color: c.textMuted,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
                _HeaderCard(post: post, isOwner: isOwner),
                const SizedBox(height: 12),
                HaretnaSectionCard(
                  title: 'التفاصيل',
                  icon: Icons.notes_rounded,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      SelectableText(
                        post.authoredDescription.isEmpty
                            ? 'لم يضف صاحب الطلب وصفاً.'
                            : post.authoredDescription,
                        style: TextStyle(
                          fontSize: 14,
                          height: 1.7,
                          color: c.textPrimary,
                        ),
                      ),
                      if (post.isAnonymous) ...[
                        const SizedBox(height: 12),
                        const HaretnaNotice(
                          icon: Icons.shield_outlined,
                          text:
                              'طلب مجهول: لا يُعرض اسم صاحب الطلب أو هاتفه أو صورته أو عنوانه.',
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                HaretnaSectionCard(
                  title: 'المسافة والحي',
                  icon: Icons.near_me_outlined,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          HaretnaPill(
                            label: post.distanceBand.label,
                            icon: Icons.social_distance_outlined,
                          ),
                          HaretnaPill(
                            label: post.neighborhood == null
                                ? 'الحي غير معروض لهذا الطلب.'
                                : '${post.neighborhood!.name}، ${post.neighborhood!.city}',
                            icon: Icons.location_on_outlined,
                            tone: HaretnaTone.neutral,
                          ),
                        ],
                      ),
                      NeighborhoodPreviewMap(
                        neighborhoodId: post.neighborhood?.id,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'المسافة تقريبية ضمن أربع فئات فقط. لا يستخدم التطبيق GPS ولا يعرض موقعاً مباشراً.',
                        style: TextStyle(
                          fontSize: 12,
                          height: 1.5,
                          color: c.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                if (isOwner) ...[
                  const HaretnaNotice(
                    key: Key('owner_note'),
                    icon: Icons.person_outline,
                    tone: HaretnaTone.primary,
                    text:
                        'هذا طلبك أنت. تابع العروض من "مبادلاتي"، ويمكن إعادة فتح الطلب الملغى من تفاصيل التبادل عندما يسمح الخادم بذلك.',
                  ),
                  if (GoRouter.maybeOf(context) != null) ...[
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      key: const Key('owner_open_swaps'),
                      onPressed: () => context.go('/swaps'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(50),
                      ),
                      icon: const Icon(Icons.swap_horiz_rounded),
                      label: const Text('عرض مبادلاتي'),
                    ),
                  ],
                ] else if (post.availability != null &&
                    post.availability != PostAvailability.open)
                  const HaretnaNotice(
                    key: Key('request_not_open'),
                    icon: Icons.lock_outline_rounded,
                    text:
                        'هذا الطلب غير مفتوح لعروض جديدة حالياً. إذا أُلغي تبادل سابق عليه، يمكن لصاحب الطلب إعادة فتحه.',
                  )
                else
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: _applying ? null : () => _apply(post),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(52),
                        backgroundColor: c.primaryFill,
                        foregroundColor: c.onPrimaryFill,
                      ),
                      icon: _applying
                          ? SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: c.onPrimaryFill,
                              ),
                            )
                          : const Icon(Icons.handshake_outlined),
                      label: Text(
                        _applying ? 'جارٍ إرسال العرض…' : 'تقديم عرض مساعدة',
                      ),
                    ),
                  ),
                if (post.isAnonymous &&
                    !isOwner &&
                    (post.availability == null ||
                        post.availability == PostAvailability.open)) ...[
                  const SizedBox(height: 10),
                  const HaretnaNotice(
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
  final bool isOwner;

  const _HeaderCard({required this.post, required this.isOwner});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return HaretnaSectionCard(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (post.assistanceType != null)
                AssistanceTypePill(type: post.assistanceType!),
              HaretnaPill(label: post.categoryLabel, icon: Icons.sell_outlined),
              if (post.urgent)
                const HaretnaPill(
                  label: 'عاجل',
                  icon: Icons.priority_high_rounded,
                  tone: HaretnaTone.urgent,
                ),
              if (post.isAnonymous)
                const HaretnaPill(
                  label: 'مجهول',
                  icon: Icons.visibility_off_outlined,
                  tone: HaretnaTone.neutral,
                ),
              if (isOwner)
                const HaretnaPill(
                  label: 'طلبك',
                  icon: Icons.person_rounded,
                  tone: HaretnaTone.gold,
                ),
            ],
          ),
          const SizedBox(height: 14),
          Text(
            post.displayTitle,
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.bold,
              height: 1.4,
              color: c.textPrimary,
            ),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 16,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              _Meta(
                icon: Icons.schedule_rounded,
                text: relativeTime(post.createdAt),
              ),
              if (!post.isAnonymous && post.user != null)
                _Meta(
                  icon: Icons.person_outline_rounded,
                  text: post.user!.name,
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Meta extends StatelessWidget {
  final IconData icon;
  final String text;

  const _Meta({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 15, color: c.textMuted),
        const SizedBox(width: 5),
        Flexible(
          child: Text(
            text,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 12, color: c.textMuted),
          ),
        ),
      ],
    );
  }
}
