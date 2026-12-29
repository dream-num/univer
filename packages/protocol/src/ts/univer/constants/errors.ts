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
    INVALID_ARGUMENT = 7,
    TOO_MANY_REQUESTS = 8,
    /** CHANGESET_REVISION_CONFILICT - changeset codes with 5000 shift */
    CHANGESET_REVISION_CONFILICT = 5001,
    /** SNAPSHOT_INVALID_SNAPSHOT - snapshotError codes with 6000 shift */
    SNAPSHOT_INVALID_SNAPSHOT = 6001,
    SNAPSHOT_HAS_BEEN_REMOVED = 6002,
    ENSURE_SNAPSHOT_EXECUTION = 6003,
    /** APPLY_REJECT - apply service codes with 7000 shift */
    APPLY_REJECT = 7001,
    /** APPLY_REVISION_CONFILICT - save changeset failed because of revision exists */
    APPLY_REVISION_CONFILICT = 7003,
    /** APPLY_PERMISSION_DENIED - apply failed because of the user permission denied */
    APPLY_PERMISSION_DENIED = 7004,
    /** APPLY_DUPLICATED - if the changeset has been applied before, return this code */
    APPLY_DUPLICATED = 7005,
    /** CONNECTOR_DATA_TOO_LARGE - connector codes with 8000 shift */
    CONNECTOR_DATA_TOO_LARGE = 8001,
    LICENSE_EXPORT_SIZE_EXCEEDED = 9004,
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
    UNRECOGNIZED = -1,
}

export interface IError {
    code: ErrorCode;
    message: string;
}
