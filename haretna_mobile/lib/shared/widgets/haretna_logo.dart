import 'package:flutter/material.dart';

import '../../core/theme/haretna_colors.dart';

/// The official Haretna logo.
///
/// * [HaretnaLogo.full] — emblem + "Haretna / حارتنا" wordmark (splash, login).
///   The artwork is drawn for a white background, so in dark mode it sits on a
///   white rounded tile to stay legible.
/// * [HaretnaLogo.emblem] — the circular pin emblem only (app bars, small
///   badges); on a white disc in dark mode for the same reason.
class HaretnaLogo extends StatelessWidget {
  const HaretnaLogo.full({super.key, this.size = 160})
      : _variant = _LogoVariant.full;

  const HaretnaLogo.emblem({super.key, this.size = 32})
      : _variant = _LogoVariant.emblem;

  static const String fullAsset = 'assets/images/haretna_logo.jpeg';
  static const String emblemAsset = 'assets/images/haretna_emblem.png';

  /// Width and height of the (square) logo.
  final double size;
  final _LogoVariant _variant;

  @override
  Widget build(BuildContext context) {
    if (_variant == _LogoVariant.emblem) {
      final emblem = Image.asset(
        emblemAsset,
        width: size,
        height: size,
        fit: BoxFit.contain,
        filterQuality: FilterQuality.medium,
        excludeFromSemantics: true,
      );
      return Semantics(
        label: 'حارتنا',
        image: true,
        child: context.isDarkMode
            ? ClipOval(child: ColoredBox(color: Colors.white, child: emblem))
            : emblem,
      );
    }

    final image = Image.asset(
      fullAsset,
      width: size,
      height: size,
      fit: BoxFit.contain,
      filterQuality: FilterQuality.medium,
      excludeFromSemantics: true,
    );

    return Semantics(
      label: 'شعار حارتنا',
      image: true,
      child: context.isDarkMode
          ? ClipRRect(
              borderRadius: BorderRadius.circular(size * 0.16),
              child: ColoredBox(color: Colors.white, child: image),
            )
          : image,
    );
  }
}

enum _LogoVariant { full, emblem }
