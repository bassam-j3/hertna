import 'entities/neighborhood.dart';

/// Pilot governorates first, in the product's order; other cities follow.
const _cityOrder = ['دمشق', 'حمص', 'حلب', 'حماة'];

/// Folds spelling variants people type interchangeably (أ/ا، ة/ه، ى/ي).
String _fold(String value) => value
    .replaceAll(RegExp('[\u064B-\u065F\u0670\u0640]'), '')
    .replaceAll(RegExp('[أإآ]'), 'ا')
    .replaceAll('ة', 'ه')
    .replaceAll('ى', 'ي')
    .toLowerCase()
    .trim();

List<String> citiesOf(Iterable<Neighborhood> rows) {
  int rank(String city) {
    final index = _cityOrder.indexOf(city);
    return index < 0 ? _cityOrder.length : index;
  }

  return rows.map((row) => row.city).toSet().toList()
    ..sort((a, b) {
      final order = rank(a).compareTo(rank(b));
      return order != 0 ? order : a.compareTo(b);
    });
}

/// Rows matching [city] and the typed [search], grouped by city.
Map<String, List<Neighborhood>> groupNeighborhoods(
  List<Neighborhood> rows, {
  String? city,
  String search = '',
}) {
  final needle = _fold(search);
  final matching = rows
      .where((row) =>
          (city == null || row.city == city) &&
          (needle.isEmpty || _fold('${row.name} ${row.city}').contains(needle)))
      .toList();
  return {
    for (final name in citiesOf(matching))
      name: matching.where((row) => row.city == name).toList()
        ..sort((a, b) => a.name.compareTo(b.name)),
  };
}
