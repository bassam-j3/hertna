import '../../domain/entities/swap.dart';

enum SwapsStatus { initial, loading, loaded, error }

class SwapsState {
  final SwapsStatus status;
  final List<SwapSnapshot> asRequester;
  final List<SwapSnapshot> asHelper;
  final bool isRefreshing;
  final String? errorMessage;

  const SwapsState({
    this.status = SwapsStatus.initial,
    this.asRequester = const [],
    this.asHelper = const [],
    this.isRefreshing = false,
    this.errorMessage,
  });

  bool get isLoading => status == SwapsStatus.loading && !isRefreshing;

  bool get isEmpty => asRequester.isEmpty && asHelper.isEmpty;

  SwapsState copyWith({
    SwapsStatus? status,
    List<SwapSnapshot>? asRequester,
    List<SwapSnapshot>? asHelper,
    bool? isRefreshing,
    String? errorMessage,
    bool clearError = false,
  }) {
    return SwapsState(
      status: status ?? this.status,
      asRequester: asRequester ?? this.asRequester,
      asHelper: asHelper ?? this.asHelper,
      isRefreshing: isRefreshing ?? this.isRefreshing,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}
