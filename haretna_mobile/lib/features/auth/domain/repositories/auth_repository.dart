import '../entities/auth_session.dart';
import '../entities/user.dart';
import '../../../posts/domain/entities/neighborhood.dart';

abstract class AuthRepository {
  Future<AuthSession> login({
    required String phone,
    required String password,
  });

  Future<AuthSession> activate({
    required String setupToken,
    required String password,
    String? name,
    String? phone,
  });

  /// Creates an account that may browse until the committee verifies it.
  Future<AuthSession> signup({
    required String name,
    required String phone,
    required String neighborhoodId,
    required String password,
  });

  /// The enabled neighborhoods, readable without a session.
  Future<List<Neighborhood>> getSignupNeighborhoods();

  /// Files a review request for the signed-in account.
  Future<RecoveryReceipt> requestOwnRecovery({
    required String mode,
    String? newPhone,
  });

  /// Signed-out request; the server never tells if the phone is registered.
  Future<void> requestRecovery({
    required String phone,
    required String mode,
    String? newPhone,
  });

  Future<void> completeSetup({
    required String setupToken,
    required String password,
  });

  Future<void> completePhoneChange({
    required String setupToken,
    required String password,
  });

  Future<User> getCurrentUser();

  Future<User?> readCachedUser();

  Future<List<SessionInfo>> getSessions();

  Future<void> logout();

  Future<int> logoutAll();

  Future<void> clearLocalSession();

  Future<User> updateProfile({
    String? name,
    String? city,
    String? neighborhood,
    String? bio,
  });

  Future<User> uploadAvatar(String filePath);
}

/// Outcome of a signed-in recovery request. [reference] is what the review
/// dashboard shows for the same case.
typedef RecoveryReceipt = ({String reference, bool alreadyOpen});
