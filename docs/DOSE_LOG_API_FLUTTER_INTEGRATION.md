# MediMate — Dose Log API

**Flutter Integration & Backend Handoff**

- API version: Current development implementation
- Authentication: Firebase ID token
- Transport: HTTP JSON
- Base path: `/api/dose-schedules`
- Scope: Record and retrieve dose outcomes
- Backend test baseline at last workspace verification: 570 passing tests

> This document describes the currently implemented API.
> It is not a claim of production deployment approval.

---

## 1. Overview

The Dose Log API allows an authenticated, synchronized
MediMate user to record medication dose outcomes and
retrieve existing dose history for an owned schedule.

Supported outcomes:

| Status | Meaning |
|---|---|
| `TAKEN` | User reports taking the scheduled dose |
| `MISSED` | User reports missing the scheduled dose |
| `SKIPPED` | User intentionally skips the scheduled dose |

`PENDING` is not accepted from clients.

An outcome is identified by the combination of:

- `dose_schedule_id`
- `scheduled_for`

The same occurrence cannot be recorded twice.

The backend currently treats recorded outcomes as
immutable through this API. It does not expose an
outcome update/delete endpoint.

---

## 2. Authentication

Both Dose Log endpoints require:

```http
Authorization: Bearer <FIREBASE_ID_TOKEN>
```

The token must be:

1. Valid according to the Firebase authentication middleware.
2. Associated with a verified email.
3. Associated with a synchronized PostgreSQL user.

The backend resolves the PostgreSQL user from the
Firebase UID.

**Never send a user ID to establish ownership.**

Ownership is enforced server-side by joining:

`dose_schedules -> medicines -> patient_profiles`

and verifying the authenticated database user's ID.

### Flutter token example

```dart
import 'package:firebase_auth/firebase_auth.dart';

Future<String> requireFirebaseIdToken() async {
  final user = FirebaseAuth.instance.currentUser;

  if (user == null) {
    throw StateError('User is not signed in');
  }

  final token = await user.getIdToken();

  if (token == null || token.isEmpty) {
    throw StateError('Firebase ID token unavailable');
  }

  return token;
}
```

This example assumes Firebase Authentication is already
configured in the Flutter application.

For email verification, ensure the client refreshes
its Firebase identity state as appropriate.

---

## 3. Endpoint Summary

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/dose-schedules/:id/dose-logs` | Record an outcome |
| GET | `/api/dose-schedules/:id/dose-logs` | Retrieve history |

`:id` is the **dose schedule UUID**.

The endpoints do not accept query parameters.

The response includes:

```http
Cache-Control: no-store
```

This helps prevent HTTP caching of dose history.

---

## 4. Record a Dose Outcome

### Request

```http
POST /api/dose-schedules/11111111-1111-4111-8111-111111111111/dose-logs
Authorization: Bearer <FIREBASE_ID_TOKEN>
Content-Type: application/json
```

```json
{
  "scheduled_for": "2030-01-15T02:00:00.000Z",
  "status": "TAKEN"
}
```

The example is a synthetic future schedule occurrence.
The real request must match the user's actual schedule.

### Input validation

- `scheduled_for` must be an ISO 8601 UTC timestamp.
- The format must contain exactly three millisecond digits.
- The timestamp must end in `Z`.
- The occurrence must correspond to the schedule's
  local time, timezone, date range and frequency.
- `status` must be `TAKEN`, `MISSED` or `SKIPPED`.
- Additional JSON fields are rejected.

Do not send:

- `user_id`
- `patient_profile_id`
- `medicine_id`
- `dose_schedule_id` in the request body
- `taken_at`
- `id`

The schedule ID belongs in the URL only.

### Successful response — HTTP 201

```json
{
  "success": true,
  "message": "Dose outcome recorded",
  "data": {
    "id": "22222222-2222-4222-8222-222222222222",
    "dose_schedule_id": "11111111-1111-4111-8111-111111111111",
    "scheduled_for": "2030-01-15T02:00:00.000Z",
    "status": "TAKEN",
    "taken_at": "2030-01-15T02:01:00.000Z",
    "created_at": "2030-01-15T02:01:00.000Z",
    "updated_at": "2030-01-15T02:01:00.000Z"
  }
}
```

The IDs and timestamps above are illustrative.

For `TAKEN`, `taken_at` is assigned by PostgreSQL
using server time.

For `MISSED` and `SKIPPED`, `taken_at` is `null`.

A duplicate occurrence returns HTTP `409`.
The existing record is not overwritten.

---

## 5. Retrieve Dose History

### Request

```http
GET /api/dose-schedules/11111111-1111-4111-8111-111111111111/dose-logs
Authorization: Bearer <FIREBASE_ID_TOKEN>
```

### Successful response — HTTP 200

```json
{
  "success": true,
  "data": [
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "dose_schedule_id": "11111111-1111-4111-8111-111111111111",
      "scheduled_for": "2030-01-15T02:00:00.000Z",
      "status": "TAKEN",
      "taken_at": "2030-01-15T02:01:00.000Z",
      "created_at": "2030-01-15T02:01:00.000Z",
      "updated_at": "2030-01-15T02:01:00.000Z"
    }
  ]
}
```

The `data` property is an array.

An owned schedule with no outcomes returns:

```json
{
  "success": true,
  "data": []
}
```

History is ordered by:

1. `scheduled_for` descending
2. `id` descending

Existing history remains readable after the schedule
has been deactivated.

New outcomes cannot be recorded for an inactive
schedule or a schedule whose medicine is inactive.

A nonexistent or inaccessible schedule returns `404`.

---

## 6. Response Field Contract

| Field | Type | Notes |
|---|---|---|
| `id` | String | Dose log UUID |
| `dose_schedule_id` | String | Parent schedule UUID |
| `scheduled_for` | String | Scheduled UTC occurrence |
| `status` | String | Recorded outcome |
| `taken_at` | String or null | Server-recorded time for TAKEN |
| `created_at` | String | Database creation timestamp |
| `updated_at` | String | Database update timestamp |

Timestamps returned by JSON serialization normally
use ISO 8601 UTC formatting.

The current API does not return the patient's
database user ID or Firebase UID in a dose log record.

---

## 7. HTTP Status Codes

| HTTP | Meaning | Flutter action |
|---|---|---|
| `200` | History retrieved | Display the returned array |
| `201` | Outcome recorded | Refresh history |
| `400` | Invalid UUID or query parameters | Correct request |
| `401` | Missing, invalid or expired authentication | Refresh authentication / sign in |
| `403` | Email is not verified | Complete email verification |
| `404` | Schedule unavailable or not owned | Stop operation; refresh schedules |
| `409` | Duplicate occurrence or unsynced user | Inspect response message |
| `422` | Invalid outcome or occurrence | Correct requested operation |
| `503` | Authentication/database/service failure | Show safe retry message |

### Error format

A typical error response:

```json
{
  "success": false,
  "message": "Dose occurrence already recorded"
}
```

Validation failures can additionally include
an `errors` array with individual field messages.

Do not assume every error has an `errors` array.

Do not rely only on the `409` status to determine
whether the error is a duplicate:

- `Dose occurrence already recorded`
- `Synchronize your account first`

Both currently use HTTP `409`.

### Flutter error-handling recommendation

Use the status code and safe response message,
then map them into user-friendly application states.

Avoid displaying internal exception text to users.

---

## 8. Flutter API Client Example

The following example uses Dart's `http` package.
Add the package to the Flutter application if needed.

Do not install it in the Node.js backend.

```dart
import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;

class DoseLogApiException implements Exception {
  final int statusCode;
  final String message;

  DoseLogApiException(this.statusCode, this.message);

  @override
  String toString() => message;
}

class DoseLogApi {
  final String baseUrl;
  final http.Client client;

  DoseLogApi({
    required this.baseUrl,
    required this.client,
  });

  Future<Map<String, String>> _headers() async {
    final user = FirebaseAuth.instance.currentUser;

    if (user == null) {
      throw StateError('Authentication required');
    }

    final token = await user.getIdToken();

    if (token == null || token.isEmpty) {
      throw StateError('Firebase ID token unavailable');
    }

    return {
      'Authorization': 'Bearer $token',
      'Content-Type': 'application/json',
    };
  }

  Uri _doseLogsUri(String scheduleId) {
    final root = baseUrl.endsWith('/')
        ? baseUrl.substring(0, baseUrl.length - 1)
        : baseUrl;

    return Uri.parse(
      '$root/api/dose-schedules/'
      '${Uri.encodeComponent(scheduleId)}/dose-logs',
    );
  }

  Map<String, dynamic> _decodeResponse(
    http.Response response,
  ) {
    final decoded = jsonDecode(response.body);

    if (decoded is! Map<String, dynamic>) {
      throw const FormatException(
        'Unexpected API response format',
      );
    }

    if (response.statusCode < 200 ||
        response.statusCode >= 300) {
      throw DoseLogApiException(
        response.statusCode,
        decoded['message'] is String
            ? decoded['message'] as String
            : 'Request failed',
      );
    }

    if (decoded['success'] != true) {
      throw const FormatException(
        'Unexpected API success value',
      );
    }

    return decoded;
  }

  Future<Map<String, dynamic>> recordOutcome({
    required String scheduleId,
    required DateTime scheduledFor,
    required String status,
  }) async {
    final utcTimestamp =
        scheduledFor.toUtc().toIso8601String();

    final response = await client.post(
      _doseLogsUri(scheduleId),
      headers: await _headers(),
      body: jsonEncode({
        'scheduled_for': utcTimestamp,
        'status': status,
      }),
    );

    final decoded = _decodeResponse(response);

    if (response.statusCode != 201) {
      throw const FormatException(
        'Unexpected create status',
      );
    }

    final data = decoded['data'];

    if (data is! Map<String, dynamic>) {
      throw const FormatException(
        'Unexpected dose log record',
      );
    }

    return data;
  }

  Future<List<Map<String, dynamic>>> getHistory({
    required String scheduleId,
  }) async {
    final response = await client.get(
      _doseLogsUri(scheduleId),
      headers: await _headers(),
    );

    final decoded = _decodeResponse(response);

    if (response.statusCode != 200) {
      throw const FormatException(
        'Unexpected history status',
      );
    }

    final data = decoded['data'];

    if (data is! List) {
      throw const FormatException(
        'Unexpected dose log history',
      );
    }

    return data.map((item) {
      if (item is! Map<String, dynamic>) {
        throw const FormatException(
          'Invalid dose log item',
        );
      }

      return item;
    }).toList();
  }
}
```

### Basic usage

```dart
final api = DoseLogApi(
  baseUrl: 'http://10.0.2.2:3000',
  client: http.Client(),
);

final history = await api.getHistory(
  scheduleId: scheduleId,
);
```

The address above is a typical Android emulator
development example, not a deployed MediMate URL.

Use the actual backend address appropriate to
the development device.

For production, use HTTPS and a trusted hostname.

Dispose of the HTTP client when it is no longer needed.

### Important UTC precision rule

The backend requires timestamps in this form:

```text
YYYY-MM-DDTHH:mm:ss.SSSZ
```

Dart's `toIso8601String()` can include microsecond
precision for a DateTime containing microseconds.

For a guaranteed exact backend-compatible timestamp,
normalize to millisecond precision first:

```dart
String toDoseOccurrenceUtc(DateTime value) {
  final utc = value.toUtc();

  final milliseconds = DateTime.fromMillisecondsSinceEpoch(
    utc.millisecondsSinceEpoch,
    isUtc: true,
  );

  return milliseconds.toIso8601String();
}
```

Use `toDoseOccurrenceUtc(scheduledFor)` in the
`recordOutcome()` method instead of directly calling
`scheduledFor.toUtc().toIso8601String()`.

**Important:** The timestamp must represent the
scheduled occurrence, not simply `DateTime.now()`.

If the local schedule is 08:00 in `Asia/Dhaka`,
the corresponding UTC occurrence is 02:00 on
the same date under the current UTC+06 offset.

A client must convert the intended schedule
occurrence using the appropriate timezone rules.

---

## 9. Flutter Integration Checklist

- [ ] Firebase Authentication is initialized.
- [ ] User has a verified email.
- [ ] Backend account synchronization succeeded.
- [ ] Each request includes the Firebase ID token.
- [ ] Schedule UUID is supplied in the URL.
- [ ] Outcome is TAKEN, MISSED or SKIPPED.
- [ ] Scheduled occurrence is UTC with three millisecond digits.
- [ ] No ownership fields are sent in the POST body.
- [ ] Duplicate 409 responses are handled gracefully.
- [ ] Unsynchronized account 409 is handled separately.
- [ ] Inactive schedules remain history-readable.
- [ ] Client respects the no-store response contract.
- [ ] No Firebase token is logged in production.
- [ ] API requests have appropriate client-side timeouts.
- [ ] Backend is accessed over HTTPS in production.

---

## 10. Backend Security Guarantees

The current implementation provides:

1. Firebase-authenticated Dose Log routes.
2. Database-user resolution from Firebase UID.
3. Schedule ownership enforcement in SQL.
4. Parameterized PostgreSQL queries.
5. Row locking before occurrence validation.
6. Unique database constraint per occurrence.
7. Immutable outcomes through the current API.
8. Server-assigned `taken_at` for TAKEN outcomes.
9. Database consistency constraints.
10. Generic client-facing service failure messages.
11. Cache-Control: no-store on Dose Log routes.
12. Test-covered concurrency and transaction behavior.

These properties were verified with the existing
automated security, repository, HTTP and PostgreSQL
integration test suites.

The tests do not establish that a live deployed
environment has been validated end to end with
a real Firebase-issued ID token.

---

## 11. Current Limitations

### Historical schedule revisions

Occurrence validation uses the current
dose schedule configuration.

If a user updates the schedule time, timezone,
frequency or date range, an earlier unrecorded
occurrence may no longer validate against the
new configuration.

Existing recorded history remains available.

Historical schedule-version tracking is not
implemented in the current Dose Log feature.

### Pagination

The current GET endpoint returns the complete
recorded history for the owned schedule.

There is no client-facing pagination, limit or
cursor parameter in the current implementation.

For long-running medication histories, consider
adding ownership-preserving pagination in a
future version.

### Outcome correction

The current API does not provide an endpoint
to edit, delete or replace recorded outcomes.

A dedicated correction policy would be needed
before introducing such functionality.

---

## 12. Backend Verification

From the backend repository:

```bash
npm test
```

Verified baseline at documentation creation:

```text
Tests: 570
Passed: 570
Failed: 0
```

Relevant test files include:

- `tests/dose-log-api-contract.test.js`
- `tests/dose-log-http-security.test.js`
- `tests/dose-log-firebase-e2e.test.js`
- `tests/dose-log-production-http.test.js`
- `tests/dose-log-postgres-http.test.js`
- `tests/dose-log-write-concurrency.test.js`
- `tests/dose-log-write-postgres.test.js`
- `tests/dose-log-repository.test.js`
- `tests/dose-log-write-repository.test.js`
- `tests/dose-log-validator.test.js`
- `tests/dose-occurrence.test.js`

This documentation does not change the backend
API implementation or database schema.

---

## 13. Release Handoff Status

**Status:** Development-ready for Flutter integration.

Before real production deployment:

1. Verify a staging environment using actual
   Firebase-issued authentication tokens.
2. Review deployment secrets, HTTPS and CORS.
3. Agree on historical schedule revision behavior.
4. Review long-term dose history pagination.
5. Confirm frontend handling for every status code.

Do not interpret passing automated tests as
proof that a production deployment is complete.
