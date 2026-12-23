import 'package:flutter/material.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/utils/display.dart';
import '../../../../shared/widgets/haretna_pill.dart';
import '../../domain/entities/post.dart';
import 'assistance_type_pill.dart';

/// Stitch v2 request card used by Home and the map list fallback.
///
/// Category chip + urgency + anonymous badge on top, title and (named
/// requests only) a two-line description, then a footer with the requester
/// (or a hidden-identity avatar), neighborhood, coarse distance band and
/// relative time. Urgent requests use the warm urgent card surface.
///
/// Anonymous requests show their title and description but never a name,
/// avatar or photo.
class PostCard extends StatelessWidget {
  final Post post;
  final VoidCallback onTap;

  /// Shows the request's lifecycle pill (مفتوح / تمت المطابقة / مغلق /
  /// مكتمل). Used by the owner's 'طلباتي' list; the public feed only holds
  /// open requests, so the pill would be noise there.
  final bool showAvailability;

  const PostCard({
    super.key,
    required this.post,
    required this.onTap,
    this.showAvailability = false,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final avatar = post.isAnonymous ? null : resolveMediaUrl(post.user?.avatar);
    final photo = post.isAnonymous ? null : resolveMediaUrl(post.image);
    final ownerLabel =
        post.isAnonymous ? 'هوية صاحب الطلب مخفية' : (post.user?.name ?? 'جار');
    final radius = BorderRadius.circular(16);
    final borderColor = post.urgent
        ? c.accent.withValues(alpha: context.isDarkMode ? 0.45 : 0.35)
        : (context.isDarkMode ? c.border : c.border.withValues(alpha: 0.5));

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Material(
        color: post.urgent ? c.urgentCardBg : c.card,
        borderRadius: radius,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Container(
            decoration: BoxDecoration(
              borderRadius: radius,
              border: Border.all(color: borderColor),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (photo != null)
                  SizedBox(
                    height: 150,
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
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          if (showAvailability && post.availability != null)
                            AvailabilityPill(availability: post.availability!),
                          if (post.urgent)
                            const HaretnaPill(
                              label: 'عاجل',
                              icon: Icons.priority_high_rounded,
                              tone: HaretnaTone.urgent,
                            ),
                          if (post.assistanceType != null)
                            AssistanceTypePill(type: post.assistanceType!),
                          HaretnaPill(
                            label: post.categoryLabel,
                            icon: Icons.sell_outlined,
                          ),
                          if (post.isAnonymous)
                            const HaretnaPill(
                              label: 'مجهول',
                              icon: Icons.visibility_off_outlined,
                              tone: HaretnaTone.neutral,
                            ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Text(
                        post.displayTitle,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 16.5,
                          fontWeight: FontWeight.w700,
                          height: 1.4,
                          color: c.textPrimary,
                        ),
                      ),
                      if (post.authoredDescription.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text(
                          post.authoredDescription,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13.5,
                            height: 1.55,
                            color: c.textSecondary,
                          ),
                        ),
                      ],
                      const SizedBox(height: 12),
                      Divider(
                        height: 1,
                        color: c.border.withValues(alpha: 0.6),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          _Avatar(
                            url: avatar,
                            anonymous: post.isAnonymous,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  ownerLabel,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w600,
                                    color: c.textPrimary,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Row(
                                  children: [
                                    Icon(
                                      Icons.location_on_outlined,
                                      size: 13,
                                      color: c.textMuted,
                                    ),
                                    const SizedBox(width: 3),
                                    Flexible(
                                      child: Text(
                                        [
                                          post.neighborhood == null
                                              ? 'حي غير محدد'
                                              : '${post.neighborhood!.name}، ${post.neighborhood!.city}',
                                          post.distanceBand.label,
                                        ].join(' • '),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 11.5,
                                          color: c.textMuted,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            relativeTime(post.createdAt),
                            style: TextStyle(
                              fontSize: 11.5,
                              color: c.textMuted,
                            ),
                          ),
                          const SizedBox(width: 4),
                          Icon(
                            Icons.chevron_left_rounded,
                            size: 20,
                            color: c.textMuted,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Lifecycle pill of a request ([PostAvailability]); unknown server values
/// render a neutral "unknown state" pill instead of failing.
class AvailabilityPill extends StatelessWidget {
  final PostAvailability availability;

  const AvailabilityPill({super.key, required this.availability});

  @override
  Widget build(BuildContext context) {
    final (IconData icon, HaretnaTone tone) = switch (availability) {
      PostAvailability.open => (Icons.lock_open_rounded, HaretnaTone.primary),
      PostAvailability.matched => (Icons.handshake_outlined, HaretnaTone.gold),
      PostAvailability.closed => (
          Icons.lock_outline_rounded,
          HaretnaTone.neutral
        ),
      PostAvailability.fulfilled => (
          Icons.check_circle_outline_rounded,
          HaretnaTone.primary
        ),
      PostAvailability.unknown => (
          Icons.help_outline_rounded,
          HaretnaTone.neutral
        ),
    };
    return HaretnaPill(
      key: Key('availability_${availability.code}'),
      label: availability.label,
      icon: icon,
      tone: tone,
    );
  }
}

class _Avatar extends StatelessWidget {
  final String? url;
  final bool anonymous;

  const _Avatar({required this.url, required this.anonymous});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      width: 34,
      height: 34,
      decoration: BoxDecoration(
        color: anonymous ? c.surfaceHigh : c.primarySurface,
        shape: BoxShape.circle,
        image: url != null
            ? DecorationImage(image: NetworkImage(url!), fit: BoxFit.cover)
            : null,
      ),
      child: url == null
          ? Icon(
              anonymous ? Icons.visibility_off_outlined : Icons.person_outline,
              size: 18,
              color: anonymous ? c.textSecondary : c.primary,
            )
          : null,
    );
  }
}
