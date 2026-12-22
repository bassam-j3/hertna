import 'post.dart';

/// Feed category filter.
///
/// The backend stores `Post.category` as free text and filters it by exact
/// match, while live rows mix several spellings for the same category:
/// anonymous rows carry the controlled code (`FOOD`), the web client writes
/// its own Arabic labels (`طبية`, `صيانة`), the mobile client writes
/// [NeedCategory] labels (`طبي`) and seed data uses lowercase codes
/// (`tools`). A server-side exact match would silently drop most of them, so
/// category filtering is done on the client by normalising every known
/// spelling to one canonical option.
enum CategoryFilter {
  food('FOOD', 'طعام', {'food', 'طعام', 'غذاء', 'مواد غذائية'}),
  clothing('CLOTHING', 'ملابس', {'clothing', 'clothes', 'ملابس', 'ألبسة'}),
  household(
    'HOUSEHOLD',
    'مستلزمات منزلية',
    {'household', 'مستلزمات منزلية', 'أدوات منزلية', 'منزلية'},
  ),
  furniture('FURNITURE', 'أثاث', {'furniture', 'أثاث', 'اثاث'}),
  tools('TOOLS', 'أدوات',
      {'tools', 'tool', 'أدوات', 'ادوات', 'عدد', 'إعارة أداة'}),
  maintenance(
    'MAINTENANCE',
    'صيانة',
    {'maintenance', 'repair', 'صيانة', 'إصلاح', 'اصلاح'},
  ),
  transport('TRANSPORT', 'نقل', {'transport', 'delivery', 'نقل', 'توصيل'}),
  medical('MEDICAL', 'طبي', {'medical', 'طبي', 'طبية', 'صحي', 'صحة', 'أدوية'}),
  other('OTHER', 'أخرى', {'other', 'أخرى', 'اخرى', 'متفرقات'});

  final String code;
  final String label;
  final Set<String> aliases;

  const CategoryFilter(this.code, this.label, this.aliases);

  /// Canonical option for a raw backend category value, or null when the
  /// value is empty or unknown.
  static CategoryFilter? fromRaw(String? raw) {
    final value = raw?.trim().toLowerCase() ?? '';
    if (value.isEmpty) return null;
    for (final option in CategoryFilter.values) {
      if (option.code.toLowerCase() == value ||
          option.aliases.contains(value)) {
        return option;
      }
    }
    return null;
  }

  /// Canonical option for a post. Older structured anonymous posts are
  /// classified by their controlled category code.
  static CategoryFilter? of(Post post) {
    if (post.isAnonymous) {
      return fromRaw(post.anonymousCategory?.code ?? post.category);
    }
    return fromRaw(post.category);
  }

  bool matches(Post post) => of(post) == this;
}
