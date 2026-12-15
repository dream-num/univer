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

/** Published identifiers are permanent, including after an error is retired. */
export const UniverErrorCode = {
    PLUGIN_ALREADY_REGISTERED: 1001,
    PLUGIN_VERSION_MISMATCH: 1002,
    INVALID_PLUGIN_TYPE: 1003,
    MISSING_PLUGIN_NAME: 1004,
    MISSING_UNIT_CONSTRUCTOR: 1005,
    DUPLICATE_UNIT_ID: 1006,
    INCOMPATIBLE_PLUGIN_DEPENDENCY: 1007,
    UNIT_NOT_FOUND: 1008,
    COMMAND_NOT_REGISTERED: 2001,
    COMMAND_ALREADY_REGISTERED: 2002,
    DUPLICATE_COMMAND_LISTENER: 2003,
    COMMAND_REGISTRATION_CONFLICT: 2004,
    ASYNC_COMMAND_EXECUTED_SYNC: 2005,
    COMMAND_SERVICE_DISPOSED: 2006,
    PLUGIN_OPTION_REQUIRED: 1009,
    INVALID_PLUGIN_OPTION: 1010,
    MISSING_REGISTRATION: 1011,
    DUPLICATE_REGISTRATION: 1012,
    UNSUPPORTED_UNIT_TYPE: 1013,
    UNIT_UNAVAILABLE: 1014,
    INVALID_LIFECYCLE: 1015,
    DISPOSED: 1016,
    MISSING_LOCALE: 1017,
    UNSUPPORTED_OPERATION: 1018,
    INVALID_OBSERVABLE: 1019,
    INTERCEPTOR_REENTRY: 1020,
    CAPACITY_EXCEEDED: 1021,
    INVALID_ARGUMENT: 1022,
    OBJECT_NOT_FOUND: 1023,
    INVALID_UI_OPTION: 1024,
    MISSING_UI_PROVIDER: 1025,
    STORAGE_UNAVAILABLE: 1026,
    CLIPBOARD_UNAVAILABLE: 1027,
    FULLSCREEN_UNAVAILABLE: 1028,
    SECURE_ID: 1029,
    COMMAND_REJECTED: 2007,
    INVALID_UNDO_GROUP: 2008,
    COMMAND_UNAVAILABLE: 2009,
    SELECTION_REQUIRED: 2010,
    INVALID_PERMISSION: 2011,
    PERMISSION_DENIED: 2012,
    PERMISSION_CONFLICT: 2013,
    INVALID_COMMENT: 2014,
    WORKSHEET_NOT_FOUND: 3001,
    INVALID_RANGE: 3002,
    RANGE_CONFLICT: 3003,
    SHEET_VISIBILITY: 3004,
    DEFINED_NAME_INVALID: 3005,
    INVALID_STYLE: 3006,
    INVALID_NUMBER_FORMAT: 3007,
    INVALID_FILTER: 3008,
    INVALID_FILTER_VIEW: 3009,
    INVALID_VALIDATION: 3010,
    INVALID_OUTLINE: 3011,
    INVALID_RECORD: 3012,
    INVALID_PATTERN: 3013,
    INVALID_XML: 3014,
    INVALID_XPATH: 3015,
    FORMULA_REFERENCE: 3016,
    FUNCTION_NOT_REGISTERED: 3017,
    FORMULA_CALCULATION: 3018,
    CALCULATION_TIMEOUT: 3019,
    PIVOT_FILTER: 3020,
    PIVOT_SOURCE: 3021,
    STALE_PIVOT_CHART: 3022,
    SLICER_WINDOW: 3023,
    SLICER_FILTER: 3024,
    SLICER_TRANSACTION: 3025,
    SLICER_SOURCE: 3026,
    INVALID_TEXT: 3027,
    INVALID_TEXT_EDIT: 4001,
    STALE_TEXT_HANDLE: 4002,
    INVALID_TEXT_OPERATION: 4003,
    DOCUMENT_COLUMNS: 4004,
    DOCUMENT_TABLE: 4005,
    DOCUMENT_SECTION: 4006,
    INVALID_REFERENCE: 4007,
    LAYOUT_WORKER: 4008,
    LAYOUT_FAILED: 4009,
    RENDERER_NOT_READY: 4010,
    CANVAS_UNAVAILABLE: 4011,
    WEBGL_UNAVAILABLE: 4012,
    INVALID_DRAWING: 4013,
    SHAPE_MERGE: 4014,
    SHAPE_PATH: 4015,
    SMART_ART: 4016,
    TEXT_OUTLINE: 4017,
    BOARD_CAPTURE: 4018,
    SLIDE_EDIT: 4019,
    INVALID_IMAGE: 4020,
    BLOB_READ_FAILED: 4021,
    ATTACHMENT_INVALID: 4022,
    OLE_ATTACHMENT: 4023,
    OLE_LINK: 4024,
    CONNECTION_FAILED: 5001,
    INVALID_RESPONSE: 5002,
    RPC_FAILURE: 5003,
    INVALID_SNAPSHOT_CHUNK: 5004,
    INVALID_SNAPSHOT: 5005,
    SNAPSHOT_LOAD_FAILED: 5006,
    SNAPSHOT_SAVE_FAILED: 5007,
    REVISION_MISMATCH: 5008,
    CHANGESET_INVALID: 5009,
    CHANGESET_CONFLICT: 5010,
    TRANSFORM_FAILED: 5011,
    COLLABORATION_UNAVAILABLE: 5012,
    COLLABORATION_STATE: 5013,
    CHANGESET_APPLY_FAILED: 5014,
    HISTORY_UNAVAILABLE: 5015,
    EXPORT_FAILED: 5016,
    UPLOAD_FAILED: 5017,
    EXCHANGE_TASK: 5018,
    RESOURCE_REFERENCE: 5019,
    EMBED_ANCHOR: 5020,
    EMBED_MOUNT: 5021,
    REFERENCED_UNIT: 5022,
    CHART_NOT_FOUND: 6001,
    CHART_SOURCE: 6002,
    CHART_LAYOUT: 6003,
    CHART_EDIT: 6004,
    CHART_RENDER: 6005,
    CHART_OPTIONS: 6006,
    CHART_BUILDER: 6007,
    CHART_SERIES: 6008,
    BASE_EDIT: 7001,
    BASE_OBJECT: 7002,
    BASE_LINK: 7003,
    BASE_FIELD: 7004,
    BASE_VIEW: 7005,
    DASHBOARD: 7006,
    PDF_APPEND: 8001,
    PDF_TABLE: 8002,
    PDF_EDIT: 8003,
    PDF_RESOURCE: 8004,
    PDF_TEXT: 8005,
    PDF_TARGET: 8006,
    PDF_MODEL: 8007,
    PDF_BLOCK: 8008,
} as const;

export type UniverErrorCode = typeof UniverErrorCode[keyof typeof UniverErrorCode];

// The documentation sync reads this catalog without loading the SDK.
export const univerErrorMessages: Record<UniverErrorCode, string> = {
    [UniverErrorCode.PLUGIN_ALREADY_REGISTERED]:
        '[PluginService]: duplicated plugin name for "{0}". Check presets, dependencies and explicit registrations.',
    [UniverErrorCode.PLUGIN_VERSION_MISMATCH]: [
        'Plugin version mismatch.',
        '  plugin: "{0}"',
        '  package: "{1}"',
        '  plugin version: "{2}"',
        '  core version: "{3}"',
        '  registration will continue, but please make sure all @univerjs packages use the same version.',
    ].join('\n'),
    [UniverErrorCode.INVALID_PLUGIN_TYPE]:
        '[PluginService]: invalid plugin type for {0}. Please assign a "type" to your plugin.',
    [UniverErrorCode.MISSING_PLUGIN_NAME]:
        '[PluginService]: no plugin name for {0}. Please assign a "pluginName" to your plugin.',
    [UniverErrorCode.MISSING_UNIT_CONSTRUCTOR]: '[Univer]: No constructor registered for unit type {0}.',
    [UniverErrorCode.DUPLICATE_UNIT_ID]: '[UniverInstanceService]: cannot create a unit with the same unit id: {0}.',
    [UniverErrorCode.INCOMPATIBLE_PLUGIN_DEPENDENCY]:
        '[PluginService]: cannot register a plugin with Univer type that depends on a plugin with other type. '
        + 'The dependent is {0} and the dependency is {1}.',
    [UniverErrorCode.UNIT_NOT_FOUND]: '[UniverInstanceService]: no document with unitId {0}!',
    [UniverErrorCode.COMMAND_NOT_REGISTERED]: '[CommandService]: command "{0}" is not registered.',
    [UniverErrorCode.COMMAND_ALREADY_REGISTERED]: '[CommandRegistry]: command "{0}" has been registered before.',
    [UniverErrorCode.DUPLICATE_COMMAND_LISTENER]: '[CommandService]: could not add a {0} twice.',
    [UniverErrorCode.COMMAND_REGISTRATION_CONFLICT]:
        'Command has registered as a single command.\nUse a separate ID for multiple implementations of "{0}".',
    [UniverErrorCode.ASYNC_COMMAND_EXECUTED_SYNC]:
        '[CommandService]: Command handler should not return a promise.\nUse executeCommand for "{0}".',
    [UniverErrorCode.COMMAND_SERVICE_DISPOSED]: 'command "{0}" skipped because CommandService is disposed.',
    [UniverErrorCode.PLUGIN_OPTION_REQUIRED]: 'A required plugin option is missing.',
    [UniverErrorCode.INVALID_PLUGIN_OPTION]: 'A plugin setting is outside its supported range.',
    [UniverErrorCode.MISSING_REGISTRATION]: 'A required implementation has not been registered.',
    [UniverErrorCode.DUPLICATE_REGISTRATION]: 'A provider or handler already owns this registration.',
    [UniverErrorCode.UNSUPPORTED_UNIT_TYPE]: 'The operation does not support this unit type.',
    [UniverErrorCode.UNIT_UNAVAILABLE]: 'The target unit is missing or has no focus.',
    [UniverErrorCode.INVALID_LIFECYCLE]: 'The lifecycle cannot enter the requested stage.',
    [UniverErrorCode.DISPOSED]: 'The operation used an object that has already been closed or disposed.',
    [UniverErrorCode.MISSING_LOCALE]: 'The locale is missing or its language tag is invalid.',
    [UniverErrorCode.UNSUPPORTED_OPERATION]: 'The selected implementation does not provide this operation.',
    [UniverErrorCode.INVALID_OBSERVABLE]: 'A subscription is missing its dependencies or an initial value.',
    [UniverErrorCode.INTERCEPTOR_REENTRY]: 'An interceptor called the next handler more than once.',
    [UniverErrorCode.CAPACITY_EXCEEDED]: 'The operation exceeded the capacity of a queue or cache.',
    [UniverErrorCode.INVALID_ARGUMENT]: 'An argument has the wrong type, size or order.',
    [UniverErrorCode.OBJECT_NOT_FOUND]: 'The requested object is no longer available.',
    [UniverErrorCode.INVALID_UI_OPTION]: 'A component received an incomplete or unsupported option.',
    [UniverErrorCode.MISSING_UI_PROVIDER]: 'A component was rendered outside its required provider.',
    [UniverErrorCode.STORAGE_UNAVAILABLE]: 'The browser could not complete an atomic storage update.',
    [UniverErrorCode.CLIPBOARD_UNAVAILABLE]: 'The clipboard format, selection or browser capability is unavailable.',
    [UniverErrorCode.FULLSCREEN_UNAVAILABLE]: 'The current container cannot change fullscreen mode.',
    [UniverErrorCode.SECURE_ID]: 'The runtime could not allocate a secure unique identifier.',
    [UniverErrorCode.COMMAND_REJECTED]: 'The requested command was rejected or canceled.',
    [UniverErrorCode.INVALID_UNDO_GROUP]: 'An undo group or batch is already open.',
    [UniverErrorCode.COMMAND_UNAVAILABLE]: 'The selected command is unavailable in this editing context.',
    [UniverErrorCode.SELECTION_REQUIRED]: 'The operation needs a current selection or a completed search.',
    [UniverErrorCode.INVALID_PERMISSION]: 'The permission target, rule or requested action is invalid.',
    [UniverErrorCode.PERMISSION_DENIED]: 'The current user lacks permission for this action.',
    [UniverErrorCode.PERMISSION_CONFLICT]: 'A permission binding changed or could not be saved.',
    [UniverErrorCode.INVALID_COMMENT]: 'The comment has invalid content, an invalid anchor or an incomplete thread.',
    [UniverErrorCode.WORKSHEET_NOT_FOUND]: 'The workbook does not contain the requested worksheet or has no active sheet.',
    [UniverErrorCode.INVALID_RANGE]: 'The range or index does not fit the current sheet.',
    [UniverErrorCode.RANGE_CONFLICT]: 'The source and target ranges cannot be combined in this operation.',
    [UniverErrorCode.SHEET_VISIBILITY]: 'A sheet visibility change would leave an invalid workbook state.',
    [UniverErrorCode.DEFINED_NAME_INVALID]: 'A defined name is missing, conflicts with an existing name or has no range.',
    [UniverErrorCode.INVALID_STYLE]: 'The requested style, color or theme token is invalid.',
    [UniverErrorCode.INVALID_NUMBER_FORMAT]: 'The number format, date value or format section cannot be interpreted.',
    [UniverErrorCode.INVALID_FILTER]: 'The filter or sort criteria cannot be applied to this source.',
    [UniverErrorCode.INVALID_FILTER_VIEW]: 'The filter view is stale or incompatible with its source.',
    [UniverErrorCode.INVALID_VALIDATION]: 'A validation rule has invalid options, criteria or target ranges.',
    [UniverErrorCode.INVALID_OUTLINE]: 'The requested outline violates range or nesting constraints.',
    [UniverErrorCode.INVALID_RECORD]: 'A cell or record contains an invalid typed value or identifier.',
    [UniverErrorCode.INVALID_PATTERN]: 'The regular expression has invalid syntax or uses an unsupported feature.',
    [UniverErrorCode.INVALID_XML]: 'The supplied text is not a supported XML document.',
    [UniverErrorCode.INVALID_XPATH]: 'The XPath expression is invalid or exceeds evaluation limits.',
    [UniverErrorCode.FORMULA_REFERENCE]: 'An external formula reference could not be resolved within its limits.',
    [UniverErrorCode.FUNCTION_NOT_REGISTERED]: 'The formula function or its factory is unavailable in this runtime.',
    [UniverErrorCode.FORMULA_CALCULATION]: 'The calculation graph did not produce a stable result.',
    [UniverErrorCode.CALCULATION_TIMEOUT]: 'Calculation did not finish before its deadline.',
    [UniverErrorCode.PIVOT_FILTER]: 'The pivot filter contains invalid operands or incompatible conditions.',
    [UniverErrorCode.PIVOT_SOURCE]: 'The pivot source, field or output location is unavailable.',
    [UniverErrorCode.STALE_PIVOT_CHART]: 'The pivot chart disappeared or changed while an edit was pending.',
    [UniverErrorCode.SLICER_WINDOW]: 'The slicer window, style or layout has invalid bounds.',
    [UniverErrorCode.SLICER_FILTER]: 'The selection or timeline contains incompatible filter values.',
    [UniverErrorCode.SLICER_TRANSACTION]: 'The slicer change could not be applied or rolled back consistently.',
    [UniverErrorCode.SLICER_SOURCE]: 'The slicer target or the required source capability is unavailable.',
    [UniverErrorCode.INVALID_TEXT]: 'The text encoding, character or language pattern is invalid.',
    [UniverErrorCode.INVALID_TEXT_EDIT]: 'The edit would cross a document boundary or use an invalid offset.',
    [UniverErrorCode.STALE_TEXT_HANDLE]: 'The referenced text run, paragraph or document segment has changed.',
    [UniverErrorCode.INVALID_TEXT_OPERATION]: 'A text mutation lacks a valid range, body or inversion data.',
    [UniverErrorCode.DOCUMENT_COLUMNS]: 'The requested column group or column position is invalid.',
    [UniverErrorCode.DOCUMENT_TABLE]: 'The requested table operation is incompatible with the cell grid.',
    [UniverErrorCode.DOCUMENT_SECTION]: 'The document flavor or page settings do not support this section change.',
    [UniverErrorCode.INVALID_REFERENCE]: 'The bibliography contains an invalid source record.',
    [UniverErrorCode.LAYOUT_WORKER]: 'The document layout worker cannot start or returned an unusable result.',
    [UniverErrorCode.LAYOUT_FAILED]: 'Layout could not produce a complete page from the current document.',
    [UniverErrorCode.RENDERER_NOT_READY]: 'The expected render unit, view or host container is unavailable.',
    [UniverErrorCode.CANVAS_UNAVAILABLE]: 'A required canvas or drawing context is unavailable.',
    [UniverErrorCode.WEBGL_UNAVAILABLE]: 'The chart renderer could not initialize a WebGL resource.',
    [UniverErrorCode.INVALID_DRAWING]: 'Drawing geometry, placement or the target anchor is invalid.',
    [UniverErrorCode.SHAPE_MERGE]: 'The shape geometry cannot be merged within the supported limits.',
    [UniverErrorCode.SHAPE_PATH]: 'The path contains an invalid command, parameter or coordinate.',
    [UniverErrorCode.SMART_ART]: 'The SmartArt layout cannot represent this node or hierarchy.',
    [UniverErrorCode.TEXT_OUTLINE]: 'Text cannot be converted to a matching outline with the available fonts.',
    [UniverErrorCode.BOARD_CAPTURE]: 'Board output could not capture a stable frame.',
    [UniverErrorCode.SLIDE_EDIT]: 'A slide or element could not be inserted, edited or grouped.',
    [UniverErrorCode.INVALID_IMAGE]: 'The image source cannot be decoded or exceeds its format or size limits.',
    [UniverErrorCode.BLOB_READ_FAILED]: 'The runtime could not read the supplied binary data.',
    [UniverErrorCode.ATTACHMENT_INVALID]: 'The attachment has invalid metadata or could not be read or transferred.',
    [UniverErrorCode.OLE_ATTACHMENT]: 'The embedded file is missing, oversized or inconsistent with its record.',
    [UniverErrorCode.OLE_LINK]: 'The linked Office file cannot be converted, previewed or saved.',
    [UniverErrorCode.CONNECTION_FAILED]: 'The configured socket connection could not be established.',
    [UniverErrorCode.INVALID_RESPONSE]: 'The service returned an unsupported response format.',
    [UniverErrorCode.RPC_FAILURE]: 'The remote channel, method or response is unavailable.',
    [UniverErrorCode.INVALID_SNAPSHOT_CHUNK]: 'The transferred snapshot blocks cannot be reassembled consistently.',
    [UniverErrorCode.INVALID_SNAPSHOT]: 'Unit data is missing required structures or contains inconsistent identifiers.',
    [UniverErrorCode.SNAPSHOT_LOAD_FAILED]: 'The requested snapshot or a required data block could not be loaded.',
    [UniverErrorCode.SNAPSHOT_SAVE_FAILED]: 'The snapshot or its backing blocks could not be persisted.',
    [UniverErrorCode.REVISION_MISMATCH]: 'The operation and its base snapshot refer to different revisions.',
    [UniverErrorCode.CHANGESET_INVALID]: 'The changeset contains incompatible mutations or an invalid target.',
    [UniverErrorCode.CHANGESET_CONFLICT]: 'Concurrent edits cannot be combined without resolving a conflict.',
    [UniverErrorCode.TRANSFORM_FAILED]: 'Mutation transformation could not compute a valid result.',
    [UniverErrorCode.COLLABORATION_UNAVAILABLE]: 'The collaboration session is not ready to synchronize this unit.',
    [UniverErrorCode.COLLABORATION_STATE]: 'A collaboration event arrived in an incompatible session state.',
    [UniverErrorCode.CHANGESET_APPLY_FAILED]: 'The remote changeset could not be applied or committed.',
    [UniverErrorCode.HISTORY_UNAVAILABLE]: 'The selected history version cannot be loaded, compared or restored.',
    [UniverErrorCode.EXPORT_FAILED]: 'The document could not be serialized for export.',
    [UniverErrorCode.UPLOAD_FAILED]: 'The upload or its resource authorization request failed.',
    [UniverErrorCode.EXCHANGE_TASK]: 'The conversion task timed out or returned an invalid response.',
    [UniverErrorCode.RESOURCE_REFERENCE]: 'The resource locator, owner or provider cannot be resolved.',
    [UniverErrorCode.EMBED_ANCHOR]: 'The embedded unit descriptor or its anchor is incompatible with the host.',
    [UniverErrorCode.EMBED_MOUNT]: 'The embedded view cannot attach to its child, host or layout.',
    [UniverErrorCode.REFERENCED_UNIT]: 'The referenced unit is unavailable to this resolver or viewer.',
    [UniverErrorCode.CHART_NOT_FOUND]: 'The target chart or its drawing is missing.',
    [UniverErrorCode.CHART_SOURCE]: 'The chart cannot resolve or update its data source.',
    [UniverErrorCode.CHART_LAYOUT]: 'The chart frame or chart sheet has invalid dimensions or ownership.',
    [UniverErrorCode.CHART_EDIT]: 'The chart creation, update or arrangement command failed.',
    [UniverErrorCode.CHART_RENDER]: 'The chart renderer could not produce the requested frame or image.',
    [UniverErrorCode.CHART_OPTIONS]: 'The chart options do not match the selected chart type or field schema.',
    [UniverErrorCode.CHART_BUILDER]: 'The builder cannot change a fixed chart type, binding or source.',
    [UniverErrorCode.CHART_SERIES]: 'A series or data point is missing or ambiguous.',
    [UniverErrorCode.BASE_EDIT]: 'The Base schema or editing permissions prevent this change.',
    [UniverErrorCode.BASE_OBJECT]: 'The target Base table, record, view or field does not exist.',
    [UniverErrorCode.BASE_LINK]: 'A record link or hierarchy cannot be resolved against its target table.',
    [UniverErrorCode.BASE_FIELD]: 'The field type or configuration does not accept this value.',
    [UniverErrorCode.BASE_VIEW]: 'The view projection or conditional color rule is invalid.',
    [UniverErrorCode.DASHBOARD]: 'The dashboard widget or pivot view cannot access a valid source or result.',
    [UniverErrorCode.PDF_APPEND]: 'The PDF append plan contains missing or conflicting page and block identifiers.',
    [UniverErrorCode.PDF_TABLE]: 'The PDF table grid, cell content or dimensions are invalid.',
    [UniverErrorCode.PDF_EDIT]: 'The PDF edit has invalid properties or could not be committed.',
    [UniverErrorCode.PDF_RESOURCE]: 'The managed PDF asset is missing or conflicts with its descriptor.',
    [UniverErrorCode.PDF_TEXT]: 'The PDF text or list cannot be edited at this location.',
    [UniverErrorCode.PDF_TARGET]: 'The PDF page, element or editing session is no longer current.',
    [UniverErrorCode.PDF_MODEL]: 'The input does not describe a readable PDF model or unit.',
    [UniverErrorCode.PDF_BLOCK]: 'The PDF page block failed to load or did not pass integrity checks.',
};

export function formatUniverError(code: UniverErrorCode, ...args: Array<string | number | undefined>) {
    const docsUrl = `https://docs.univer.ai/errors/${code}`;
    const template = univerErrorMessages[code];
    // Parameterized diagnostics own their text. Other entries accept context from the originating plugin.
    const detail = template.includes('{0}')
        ? template.replace(/\{(\d+)\}/g, (_, index) => String(args[Number(index)]))
        : String(args[0] ?? template);
    return { code, docsUrl, detail, message: `[U${code}] ${detail}\n${docsUrl}` };
}

export function createUniverError(
    ErrorType: ErrorConstructor,
    code: UniverErrorCode,
    ...args: Array<string | number | undefined>
) {
    const { message, docsUrl, detail } = formatUniverError(code, ...args);
    return Object.assign(new ErrorType(message), { code, univerErrorCode: code, docsUrl, detail });
}

/** Domain errors keep their existing code, including string-valued protocol codes. */
export class UniverErrorBase extends Error {
    readonly docsUrl: string;
    readonly detail: string;
    readonly univerErrorCode: UniverErrorCode;

    constructor(univerErrorCode: UniverErrorCode, ...args: Array<string | number | undefined>) {
        const { message, docsUrl, detail } = formatUniverError(univerErrorCode, ...args);
        super(message);
        this.univerErrorCode = univerErrorCode;
        this.docsUrl = docsUrl;
        this.detail = detail;
    }
}

export class UniverError extends UniverErrorBase {
    readonly code: UniverErrorCode;

    constructor(code: UniverErrorCode, ...args: Array<string | number | undefined>) {
        super(code, ...args);
        this.name = 'UniverError';
        this.code = code;
    }
}
