/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

export enum ErrorCode {
    /** UNDEFINED - general codes */
    UNDEFINED = 0,
    OK = 1,
    INTERNAL_ERROR = 2,
    PERMISSION_DENIED = 3,
    NOT_FOUND = 4,
    UNAUTHENTICATED = 5,
    ALREADY_EXISTS = 6,
    INVALID_ARGUMENT = 7,
    TOO_MANY_REQUESTS = 8,
    COMPLETION_FINISHED = 9,
    /** LOGIN_FAILED - login */
    LOGIN_FAILED = 10,
    MOBILE_VERIFY_CODE_MISMATCH = 11,
    MOBILE_VERIFY_CODE_NOT_FOUND_OR_EXPIRED = 12,
    EMAIL_VERIFY_CODE_MISMATCH = 13,
    EMAIL_VERIFY_CODE_NOT_FOUND_OR_EXPIRED = 14,
    AUTHORIZE_CODE_ILLEGAL = 15,
    LOGIN_TOKEN_PROCESSING_FAILED = 16,
    /** CURRENT_STATUS_CANNOT_OPERATE - biz cmn codes with 100 shift */
    CURRENT_STATUS_CANNOT_OPERATE = 100,
    ERROR_AGAIN = 101,
    /** USER_NOT_FOUND - user codes with 200 shift */
    USER_NOT_FOUND = 201,
    USER_IS_ANONYMOUS = 202,
    /** CHANGESET_REVISION_CONFILICT - changeset codes with 5000 shift */
    CHANGESET_REVISION_CONFILICT = 5001,
    /** SNAPSHOT_INVALID_SNAPSHOT - snapshotError codes with 6000 shift */
    SNAPSHOT_INVALID_SNAPSHOT = 6001,
    SNAPSHOT_HAS_BEEN_REMOVED = 6002,
    ENSURE_SNAPSHOT_EXECUTION = 6003,
    /** APPLY_REJECT - apply service codes with 7000 shift */
    APPLY_REJECT = 7001,
    /** APPLY_NON_SEQUENTIAL_REVISION - apply service expects sequential revisions, otherwise return this code */
    APPLY_NON_SEQUENTIAL_REVISION = 7002,
    /** APPLY_REVISION_CONFILICT - save changeset failed because of revision exists */
    APPLY_REVISION_CONFILICT = 7003,
    /** APPLY_PERMISSION_DENIED - apply failed because of the user permission denied */
    APPLY_PERMISSION_DENIED = 7004,
    /** APPLY_DUPLICATED - if the changeset has been applied before, return this code */
    APPLY_DUPLICATED = 7005,
    /** CONNECTOR_DATA_TOO_LARGE - connector codes with 8000 shift */
    CONNECTOR_DATA_TOO_LARGE = 8001,
    /** LICENSE_MAX_UNITS_EXCEEDED - license code with 9000 shift */
    LICENSE_MAX_UNITS_EXCEEDED = 9001,
    LICENSE_MAX_MEMBERS_PER_UNIT_EXCEEDED = 9002,
    LICENSE_IMPORT_SIZE_EXCEEDED = 9003,
    LICENSE_EXPORT_SIZE_EXCEEDED = 9004,
    /** LICENSE_DISTRO_REJECTED - the feature not allowed for the distro */
    LICENSE_DISTRO_REJECTED = 9005,
    LICENSE_EXPORT_QUOTA_EXCEEDED = 9006,
    LICENSE_POLICY_INVALID = 9007,
    LICENSE_USAGE_STATE_INVALID = 9008,
    LICENSE_USAGE_STORAGE_ERROR = 9009,
    LICENSE_CONCURRENCY_TIMEOUT = 9010,
    LICENSE_VERSION_NOT_ALLOWED = 9012,
    LICENSE_NOT_YET_EFFECTIVE = 9013,
    LICENSE_UNIT_TYPE_REJECTED = 9014,
    LICENSE_INVALID = 9015,
    LICENSE_EDITING_CONNECTIONS_EXCEEDED = 9016,
    LICENSE_NODES_EXCEEDED = 9017,
    LICENSE_DOMAIN_REJECTED = 9018,
    /** PY_RUNTIME_SCRIPT_ERROR - py-runtime */
    PY_RUNTIME_SCRIPT_ERROR = 11001,
    /** DATA_SOURCE_TOO_LARGE - data source errors */
    DATA_SOURCE_TOO_LARGE = 16001,
    UNRECOGNIZED = -1,
}

export interface IError {
    code: ErrorCode;
    message: string;
}
