import 'package:flutter/material.dart';

import '../../../../core/theme/haretna_colors.dart';


class RatingResult {
  final int rating;
  final String? comment;

  const RatingResult({required this.rating, this.comment});
}

class RatingSheet extends StatefulWidget {
  const RatingSheet({super.key});

  static Future<RatingResult?> show(BuildContext context) {
    return showModalBottomSheet<RatingResult>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: context.haretna.surfaceLowest,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => const RatingSheet(),
    );
  }

  @override
  State<RatingSheet> createState() => _RatingSheetState();
}

class _RatingSheetState extends State<RatingSheet> {
  final _comment = TextEditingController();
  int _rating = 0;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, bottom + 20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Container(
              width: 40,
              height: 4,
              margin: const EdgeInsets.only(bottom: 14),
              decoration: BoxDecoration(
                color: context.haretna.border,
                borderRadius: BorderRadius.circular(999),
              ),
            ),
          ),
          const Text(
            'تقييم الطرف الآخر',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          Text(
            'تقييم واحد لكل طرف بعد اكتمال موثّق ثنائياً. لا يمكن تقييم تبادل ملغى أو غير مكتمل.',
            style: TextStyle(
              fontSize: 12.5,
              height: 1.5,
              color: context.haretna.textSecondary,
            ),
          ),
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: List.generate(5, (index) {
              final value = index + 1;
              return IconButton(
                onPressed: () => setState(() => _rating = value),
                icon: Icon(
                  value <= _rating ? Icons.star_rounded : Icons.star_outline,
                  color: context.haretna.brandGold,
                  size: 34,
                ),
              );
            }),
          ),
          TextField(
            controller: _comment,
            maxLines: 3,
            maxLength: 1000,
            decoration: const InputDecoration(
              labelText: 'تعليق اختياري',
              alignLabelWithHint: true,
            ),
          ),
          const SizedBox(height: 8),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: _rating == 0
                  ? null
                  : () => Navigator.of(context).pop(
                        RatingResult(
                          rating: _rating,
                          comment: _comment.text.trim().isEmpty
                              ? null
                              : _comment.text.trim(),
                        ),
                      ),
              child: const Text('إرسال التقييم'),
            ),
          ),
        ],
      ),
    );
  }
}
