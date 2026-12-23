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

export { DeleteTextCommand, InsertTextCommand, UpdateTextCommand } from './commands/commands/core-editing.command';
export type {
    IDeleteTextCommandParams,
    IInsertTextCommandParams,
    IUpdateTextCommandParams,
} from './commands/commands/core-editing.command';
export { CreateHeaderFooterCommand, HeaderFooterType } from './commands/commands/create-header-footer.command';
export type {
    HeaderFooterCreateMode,
    ICreateHeaderFooterCommandParams,
    IHeaderFooterProps,
} from './commands/commands/create-header-footer.command';
export { SetDocumentDefaultParagraphStyleCommand } from './commands/commands/set-document-default-paragraph-style.command';
export type {
    IDocumentDefaultParagraphStylePatch,
    ISetDocumentDefaultParagraphStyleCommandParams,
} from './commands/commands/set-document-default-paragraph-style.command';
export { SetDocumentNameCommand } from './commands/commands/set-document-name.command';
export type { ISetDocumentNameCommandParams } from './commands/commands/set-document-name.command';
export { SetDocumentPermissionCommand } from './commands/commands/set-document-permission.command';
export type { ISetDocumentPermissionCommandParams } from './commands/commands/set-document-permission.command';
export { SetDocumentPermissionsCommand } from './commands/commands/set-document-permissions.command';
export { SetHeadingCollapsedCommand } from './commands/commands/set-heading-collapsed.command';
export { SetSectionHeaderFooterLinkCommand } from './commands/commands/set-section-header-footer-link.command';
export type { ISetSectionHeaderFooterLinkCommandParams } from './commands/commands/set-section-header-footer-link.command';
export { UpdateDocumentParagraphStyleCommand } from './commands/commands/update-document-paragraph-style.command';
export { DeleteDocumentSectionBreakCommand, InsertDocumentColumnBreakCommand, InsertDocumentSectionBreakCommand, UpdateDocumentSectionCommand } from './commands/commands/update-document-section.command';
export type { IDeleteDocumentSectionBreakCommandParams, IDocumentSectionConfig, IDocumentSectionUpdate, IInsertDocumentColumnBreakCommandParams, IInsertDocumentSectionBreakCommandParams, IUpdateDocumentSectionCommandParams } from './commands/commands/update-document-section.command';
export { DocHistoryAction, RichTextEditingMutation, transformDocumentTextRanges } from './commands/mutations/core-editing.mutation';
export type { IRichTextEditingMutationParams } from './commands/mutations/core-editing.mutation';
export { SetDocumentPermissionRuleMutation } from './commands/mutations/set-document-permission-rule.mutation';
export { SetDocumentPermissionRulesMutation } from './commands/mutations/set-document-permission-rules.mutation';
export { SetTextSelectionsOperation } from './commands/operations/text-selection.operation';
export type { ISetTextSelectionsOperationParams } from './commands/operations/text-selection.operation';
export { DocLayoutExecutorState, DocLayoutExecutorType, DocLayoutSessionStatus } from './common/doc-layout-executor';
export type {
    IDocLayoutCancelRequest,
    IDocLayoutCreateSessionRequest,
    IDocLayoutCustomRangePresentation,
    IDocLayoutCustomRangePresentationContext,
    IDocLayoutCustomRangePresentationEntry,
    IDocLayoutCustomRangePresentationPatch,
    IDocLayoutDisposeMountRequest,
    IDocLayoutDisposeSessionRequest,
    IDocLayoutExecutor,
    IDocLayoutExecutorStatus,
    IDocLayoutMountIdentity,
    IDocLayoutMutationProjection,
    IDocLayoutPageRequest,
    IDocLayoutPageResult,
    IDocLayoutPerformanceMetrics,
    IDocLayoutRecordPatch,
    IDocLayoutStartRequest,
    IDocLayoutStartResult,
    IDocLayoutStepRequest,
    IDocLayoutStepResult,
} from './common/doc-layout-executor';
export type { IUniverDocsConfig } from './config/config';
export {
    createDocsCustomBlockDrawing,
    createDocsCustomBlockInsertMutation,
    createDocsCustomBlockRemoveMutation,
    createEmbedDocsCustomBlockData,
    createInsertCustomBlockActions,
    createRemoveCustomBlockActions,
    EMBED_DOCS_CUSTOM_BLOCK_DEFAULT_COMPONENT_KEY,
    isEmbedDocsCustomBlockData,
    isSheetLikeDocsCustomBlockChildType,
    resolveDocsCustomBlockSize,
    shouldUseInlineTextSelectionForDocsCustomBlockDrawing,
} from './embed-host-anchor';
export type {
    EmbedDocsCustomBlockInteractionMode,
    IDocsCustomBlockMutationParams,
    IEmbedDocsCustomBlockData,
} from './embed-host-anchor';
export { UniverDocsLayoutWorkerPlugin } from './layout-worker';
export { DocsLayoutWorkerCapabilityError, DocsLayoutWorkerClientService } from './layout-worker/client';
export type { IUniverDocsLayoutWorkerConfig } from './layout-worker/config/config';
export type {
    IDocsLayoutWorkerCapabilities,
    IDocsLayoutWorkerFontProbe,
    IDocsLayoutWorkerRuntime,
} from './layout-worker/protocol';
export { UniverDocsPlugin } from './plugin';
export { DocBlockMoveValidatorService } from './services/doc-block-move-validator.service';
export type {
    DocBlockMoveTransformer,
    DocBlockMoveValidator,
    IDocBlockMoveResult,
    IDocBlockMoveTransformContext,
    IDocBlockMoveValidationContext,
} from './services/doc-block-move-validator.service';
export { DocContentInsertService } from './services/doc-content-insert.service';
export type { IDocContentInsertRange } from './services/doc-content-insert.service';
export { DocInterceptorService } from './services/doc-interceptor/doc-interceptor.service';
export { DOC_INTERCEPTOR_POINT } from './services/doc-interceptor/interceptor-const';
export { DocLayoutExecutorService } from './services/doc-layout-executor.service';
export type { IDocLayoutStartOptions } from './services/doc-layout-executor.service';
export {
    DOC_SELECTION_OPTION_PRESERVE_CARET,
    DocSelectionManagerService,
} from './services/doc-selection-manager.service';
export { DocSkeletonManagerService } from './services/doc-skeleton-manager.service';
export {
    DocStateChangeManagerService,
    IDocStateChangeInterceptorService,
} from './services/doc-state-change-manager.service';
export type { IDocStateChangeInfo, IDocStateChangeParams } from './services/doc-state-emit.service';
export { DocStateEmitService } from './services/doc-state-emit.service';
export { DocTextResolverService } from './services/doc-text-resolver.service';
export type {
    IDocTextReplacement,
    IDocTextResolver,
    IResolvedDocText,
    IResolvedDocTextCharacter,
} from './services/doc-text-resolver.service';
export { isDocCommentDecorationMutation } from './services/permission/doc-comment-decoration';
export type { IDocCommentDecorationMutationOptions } from './services/permission/doc-comment-decoration';
export {
    canEditDocumentTargets,
    createDocumentPermissionPoint,
    DOCUMENT_UNIT_PERMISSION_ACTIONS,
    getDocumentCommentPermission,
    getDocumentEntityPermissionObjectId,
    getDocumentParagraphPermissionObjectId,
    getDocumentPermissionValue,
    getDocumentSectionPermissionObjectId,
    setDocumentPermissionValue,
} from './services/permission/document-permission';
export type { DocumentUnitPermissionAction } from './services/permission/document-permission';
export {
    getDocumentDrawingSegmentId,
    getDocumentEditTargetObjectIds,
    getDocumentEntityParentPermissionObjectIds,
    getDocumentParagraphParentPermissionObjectIds,
} from './services/permission/document-permission-resolver';
export {
    addCustomRangeBySelectionFactory,
    addCustomRangeFactory,
    deleteCustomRangeFactory,
} from './utils/custom-range-factory';
export { generateParagraphs } from './utils/paragraphs';
export { replaceSelectionFactory } from './utils/replace-selection-factory';
export { createSectionColumnProperties, getEffectiveSectionPageSetup, getSectionContentWidth } from './utils/section-columns';
export type { IEffectiveSectionPageSetup } from './utils/section-columns';
export { getTopLevelSectionBreaks } from './utils/sections';
export {
    getDocPageSectionContext,
    resolveHeaderFooterTarget,
    resolveHeaderFooterTargetFromConfig,
    resolveHeaderFooterVariant,
} from './utils/segment/header-footer';
export type { IDocHeaderFooterTarget, IDocPageSectionContext } from './utils/segment/header-footer';
export { resolveDocSegmentContext } from './utils/segment/resolve-segment';
export type { IDocSegmentContext, IDocSegmentTarget, IResolvedDocSegment } from './utils/segment/resolve-segment';
export {
    DOC_BODY_SEGMENT_STATE,
    DocSegmentKind,
    hasDocSegment,
} from './utils/segment/segment';
export type { IDocSegmentState } from './utils/segment/segment';
export { planSelectionRanges } from './utils/selection/plan-selection-ranges';
export type { IPlannedSelectionRanges } from './utils/selection/plan-selection-ranges';
export { findActiveDocRangeIndex } from './utils/selection/range-ownership';
export { buildDocTransform, docDrawingPositionToTransform, transformToDocDrawingPosition } from './utils/transform-position';
export { consumeContentInsertRange, getContentInsertRange, isHeaderFooterSelection, normalizeTextRange } from './utils/util';
