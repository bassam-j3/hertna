import '../entities/initiative.dart';

abstract class InitiativesRepository {
  Future<List<Initiative>> getInitiatives();
  Future<Initiative> getInitiative(String id);
  Future<void> join(String id);
  Future<void> leave(String id);

  /// Meeting place, shared by the server with current participants only.
  /// Null when it has not been published.
  Future<String?> getVenue(String id);
}
