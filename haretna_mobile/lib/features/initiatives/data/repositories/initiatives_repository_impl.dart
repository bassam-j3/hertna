import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/network/api_failure.dart';
import '../../domain/entities/initiative.dart';
import '../../domain/repositories/initiatives_repository.dart';
import '../datasources/initiatives_remote_data_source.dart';

final initiativesRepositoryProvider = Provider<InitiativesRepository>((ref) {
  return InitiativesRepositoryImpl(
    ref.watch(initiativesRemoteDataSourceProvider),
  );
});

class InitiativesRepositoryImpl implements InitiativesRepository {
  final InitiativesRemoteDataSource _remote;

  InitiativesRepositoryImpl(this._remote);

  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (error) {
      if (error.response?.statusCode == 404) {
        throw const ServerFailure('لم تعد هذه المبادرة متاحة.');
      }
      throw mapDioException(error);
    }
  }

  @override
  Future<List<Initiative>> getInitiatives() => _guard(_remote.fetchAll);

  @override
  Future<Initiative> getInitiative(String id) =>
      _guard(() => _remote.fetchOne(id));

  @override
  Future<void> join(String id) => _guard(() => _remote.join(id));

  @override
  Future<void> leave(String id) => _guard(() => _remote.leave(id));

  @override
  Future<String?> getVenue(String id) async {
    try {
      return await _remote.fetchVenue(id);
    } on DioException catch (error) {
      // The server answered: 403 means the organizer has not published a
      // place, 404 that the initiative has ended. Neither is an error here.
      final status = error.response?.statusCode;
      if (status == 403 || status == 404) return null;
      throw mapDioException(error);
    }
  }
}
