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

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import type { RenderUnit } from '@univerjs/engine-render';
import {
    DocumentFlavor,
    FOCUSING_DOC,
    FOCUSING_UNIVER_EDITOR,
    IContextService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DocLayoutExecutorService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
} from '@univerjs/docs';
import {
    CanvasColorService,
    DocumentEditArea,
    Documents,
    ICanvasColorService,
    IRenderManagerService,
    RenderManagerService,
} from '@univerjs/engine-render';
import {
    ComponentManager,
    ContextMenuHostService,
    DesktopLayoutService,
    DesktopSidebarService,
    IconManager,
    IContextMenuHostService,
    ILayoutService,
    IPlatformService,
    IShortcutService,
    ISidebarService,
    IUIRuntimeScopeService,
    KeyCode,
    MetaKeys,
    PlatformService,
    RediContext,
    ShortcutService,
    Sidebar,
    UIRuntimeScopeService,
} from '@univerjs/ui';
import enUS from '@univerjs/ui/locale/en-US';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { BreakLineCommand } from '../../commands/commands/break-line.command';
import { CloseHeaderFooterCommand } from '../../commands/commands/doc-header-footer.command';
import { DocSelectionRenderService } from '../../services/selection/doc-selection-render.service';
import { createCloseHeaderFooterShortcut, SoftBreakLineShortcut } from '../core-editing.shortcut';

describe('docs core editing shortcuts', () => {
    it('registers Shift+Enter as a soft line break', () => {
        expect(SoftBreakLineShortcut).toMatchObject({
            id: BreakLineCommand.id,
            binding: KeyCode.ENTER | MetaKeys.SHIFT,
        });
    });

    it('lets Escape dismiss a contextual sidebar from the body while reserving it for active or pending header/footer editing', () => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
        injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
        injector.add([DocLayoutExecutorService]);
        injector.add([DocSelectionManagerService]);
        injector.add([ComponentManager]);
        injector.add([IconManager]);
        injector.add([IPlatformService, { useClass: PlatformService }]);
        injector.add([IUIRuntimeScopeService, { useClass: UIRuntimeScopeService }]);
        injector.add([IShortcutService, { useClass: ShortcutService }]);
        injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
        injector.add([ISidebarService, { useClass: DesktopSidebarService }]);

        const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: 'shortcut-doc',
            body: { dataStream: 'Body\r\n', paragraphs: [{ paragraphId: 'bp', startIndex: 4 }] },
            headers: {
                'header-1': { headerId: 'header-1', body: { dataStream: 'H\r\n', paragraphs: [{ paragraphId: 'hp', startIndex: 1 }] } },
            },
            footers: {
                'footer-1': { footerId: 'footer-1', body: { dataStream: 'F\r\n', paragraphs: [{ paragraphId: 'fp', startIndex: 1 }] } },
            },
            notes: {
                'note-1': { noteId: 'note-1', type: 'footnote', body: { dataStream: 'N\r\n', paragraphs: [{ paragraphId: 'np', startIndex: 1 }] } },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                defaultHeaderId: 'header-1',
                defaultFooterId: 'footer-1',
                pageSize: { width: 300, height: 400 },
                marginTop: 40,
            },
        });
        injector.get(IUniverInstanceService).focusUnit(model.getUnitId());
        const render = injector.get(IRenderManagerService).createRender(model.getUnitId()) as RenderUnit;
        render.deactivate();
        render.addRenderDependencies([[DocSkeletonManagerService]]);
        const skeletonManager = render.with(DocSkeletonManagerService);
        const skeleton = skeletonManager.getSkeleton();
        const documents = new Documents(model.getUnitId(), skeleton);
        render.mainComponent = documents;
        render.scene.addObject(documents);
        render.addRenderDependencies([[DocSelectionRenderService]]);
        skeleton.calculate();
        const selectionRenderService = render.with(DocSelectionRenderService);

        const container = document.createElement('div');
        document.body.appendChild(container);
        const containerDisposable = injector.get(ILayoutService).registerContainerElement(container);
        const root = createRoot(container);
        try {
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: enUS });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            const context = injector.get(IContextService);
            context.setContextValue(FOCUSING_DOC, true);
            context.setContextValue(FOCUSING_UNIVER_EDITOR, true);
            const shortcuts = injector.get(IShortcutService);
            shortcuts.registerShortcut(createCloseHeaderFooterShortcut(injector));
            const sidebar = injector.get(ISidebarService);
            const viewModel = skeletonManager.getViewModel();
            const escape = (isComposing = false, target?: EventTarget) => {
                const event = injector.createInstance(KeyboardEvent, 'keydown', {
                    key: 'Escape',
                    keyCode: KeyCode.ESC,
                    bubbles: true,
                    cancelable: true,
                    isComposing,
                });
                if (target) {
                    Object.defineProperty(event, 'target', { value: target });
                }
                return event;
            };

            const editorElement = createElement('div', { contentEditable: true, 'data-u-comp': 'editor' });
            act(() => {
                root.render(createElement(RediContext.Provider, { value: { injector } }, editorElement, createElement(Sidebar)));
            });
            const editor = container.querySelector<HTMLElement>('[contenteditable]')!;
            editor.focus();
            act(() => {
                sidebar.open({ autoFocus: false, header: { title: 'Comments' } });
            });
            expect(document.activeElement).toBe(editor);
            act(() => {
                editor.dispatchEvent(escape(true));
            });
            expect(sidebar.visible).toBe(true);

            act(() => {
                editor.dispatchEvent(escape());
            });
            expect(sidebar.visible).toBe(false);
            expect(document.activeElement).toBe(editor);

            for (const area of [DocumentEditArea.HEADER, DocumentEditArea.FOOTER]) {
                viewModel.setEditArea(area);
                expect(shortcuts.dispatch(escape(false, editor))?.id).toBe(CloseHeaderFooterCommand.id);
                expect(shortcuts.dispatch(escape(true, editor))).toBeUndefined();
            }

            // Pending header/footer during async layout reserves Escape for CloseHeaderFooterCommand even while viewModel is still BODY.
            viewModel.setEditArea(DocumentEditArea.BODY);
            const posSpy = vi.spyOn(skeleton, 'findNodePositionByCharIndex').mockReturnValue(null);
            for (const pendingId of ['header-1', 'footer-1']) {
                expect(selectionRenderService.replaceDocRanges([{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: pendingId }])).toBe(false);
                expect(selectionRenderService.getPendingSegmentId()).toBe(pendingId);
                expect(shortcuts.dispatch(escape(false, editor))?.id).toBe(CloseHeaderFooterCommand.id);
                expect(shortcuts.dispatch(escape(true, editor))).toBeUndefined();
            }

            // Pending body or footnote selection leaves Escape available to the sidebar.
            for (const nonHeaderFooterId of ['', 'note-1']) {
                expect(selectionRenderService.replaceDocRanges([{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: nonHeaderFooterId }])).toBe(false);
                expect(selectionRenderService.getPendingSegmentId()).toBe(nonHeaderFooterId);
                expect(shortcuts.dispatch(escape(false, editor))).toBeUndefined();
            }
            posSpy.mockRestore();
        } finally {
            containerDisposable.dispose();
            act(() => root.unmount());
            container.remove();
            univer.dispose();
        }
    });
});
