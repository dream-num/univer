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

import { Disposable, Inject } from '@univerjs/core';
import {
    AddImageIcon,
    AlignTextBothIcon,
    BoldIcon,
    CloseIcon,
    ColumnIcon,
    CopyDoubleIcon,
    CutIcon,
    DeleteColumnDoubleIcon,
    DeleteIcon,
    DeleteRowDoubleIcon,
    DeleteTableDoubleIcon,
    DocPasteOptionsIcon,
    DocSettingIcon,
    FontColorDoubleIcon,
    GridIcon,
    H1Icon,
    H2Icon,
    H3Icon,
    H4Icon,
    H5Icon,
    HeaderFooterIcon,
    HorizontallyIcon,
    InsertBelowDoubleIcon,
    InsertDoubleIcon,
    InsertRowAboveDoubleIcon,
    InsertRowBelowDoubleIcon,
    ItalicIcon,
    KeyboardIcon,
    LeftInsertColumnDoubleIcon,
    LeftJustifyingIcon,
    LineIndentDecreaseIcon,
    LineIndentIncreaseIcon,
    MenuIcon,
    MoreLeftIcon,
    MoreRightIcon,
    NoColorDoubleIcon,
    OrderIcon,
    PaintBucketDoubleIcon,
    ParagraphSettingIcon,
    PasteSpecialDoubleIcon,
    ReduceDoubleIcon,
    ReduceIcon,
    RightInsertColumnDoubleIcon,
    RightJustifyingIcon,
    SectionSettingIcon,
    ShapeIcon,
    SmileIcon,
    StrikethroughIcon,
    SubscriptIcon,
    SubtitleTypeIcon,
    SuperscriptIcon,
    SymbolsIcon,
    TextTypeIcon,
    TitleTypeIcon,
    TodoListDoubleIcon,
    UnderlineIcon,
    UnorderIcon,
    ZoomInIcon,
} from '@univerjs/icons';
import { ComponentManager, IconManager } from '@univerjs/ui';
import { DOC_REVIEW_PANEL } from '../commands/operations/doc-review.operation';
import { DOC_LAYOUT_RECOVERY_COMPONENT, DocLayoutRecovery } from '../views/DocLayoutRecovery';
import { DOC_PASTE_OPTIONS_COMPONENT, DocPasteOptions } from '../views/DocPasteOptions';
import { DocReviewSidebar } from '../views/DocReviewSidebar';
import { EditorColorPicker } from '../views/EditorColorPicker';
import { FLOAT_MENU_COMPONENT_KEY, FloatToolbar } from '../views/float-toolbar/FloatToolbar';
import {
    COMPONENT_DOC_HEADER_FOOTER_PANEL,
    DOC_HEADER_FOOTER_RIBBON_CONTROL,
} from '../views/header-footer/panel/component-name';
import { DocHeaderFooterPanel } from '../views/header-footer/panel/DocHeaderFooterPanel';
import { DocHeaderFooterRibbonControl } from '../views/header-footer/panel/DocHeaderFooterRibbonControl';
import {
    DefaultTextColorIcon,
    DocParagraphBackgroundColorSwatchIcon0,
    DocParagraphBackgroundColorSwatchIcon1,
    DocParagraphBackgroundColorSwatchIcon10,
    DocParagraphBackgroundColorSwatchIcon11,
    DocParagraphBackgroundColorSwatchIcon12,
    DocParagraphBackgroundColorSwatchIcon13,
    DocParagraphBackgroundColorSwatchIcon14,
    DocParagraphBackgroundColorSwatchIcon15,
    DocParagraphBackgroundColorSwatchIcon2,
    DocParagraphBackgroundColorSwatchIcon3,
    DocParagraphBackgroundColorSwatchIcon4,
    DocParagraphBackgroundColorSwatchIcon5,
    DocParagraphBackgroundColorSwatchIcon6,
    DocParagraphBackgroundColorSwatchIcon7,
    DocParagraphBackgroundColorSwatchIcon8,
    DocParagraphBackgroundColorSwatchIcon9,
    DocParagraphTextColorSwatchIcon0,
    DocParagraphTextColorSwatchIcon1,
    DocParagraphTextColorSwatchIcon2,
    DocParagraphTextColorSwatchIcon3,
    DocParagraphTextColorSwatchIcon4,
    DocParagraphTextColorSwatchIcon5,
    DocParagraphTextColorSwatchIcon6,
    HeaderTextColorIcon,
} from '../views/Icon';
import {
    BULLET_LIST_TYPE_COMPONENT,
    ORDER_LIST_TYPE_COMPONENT,
} from '../views/list-type-picker/index';
import { BulletListTypePicker, OrderListTypePicker } from '../views/list-type-picker/Picker';
import { PAGE_SETTING_COMPONENT_ID, PageSettings } from '../views/PageSettings';
import {
    DOC_PARAGRAPH_MENU_COMPONENT_KEY,
    DOC_TABLE_BLOCK_MENU_COMPONENT_KEY,
} from '../views/paragraph-menu/component-keys';
import { ParagraphSettingIndex } from '../views/paragraph-setting/index';
import { ParagraphMenu, TableBlockMenu } from '../views/ParagraphMenu';
import { DOC_SECTION_SETTING_COMPONENT } from '../views/section-setting/component-name';
import { SectionSettingIndex } from '../views/section-setting/index';
import { COMPONENT_DOC_CREATE_TABLE_CONFIRM } from '../views/table/create/component-name';
import { DocCreateTableConfirm } from '../views/table/create/TableCreate';
import { UnderlineStylePicker } from '../views/UnderlineStylePicker';

const paragraphSettingIndexKey = 'doc_ui_paragraph-setting-panel';

export class ComponentsController extends Disposable {
    constructor(
        @Inject(ComponentManager) private readonly _componentManager: ComponentManager,
        @Inject(IconManager) private readonly _iconManager: IconManager
    ) {
        super();

        this._registerComponents();
        this._registerIcons();
    }

    private _registerIcons(): void {
        this.disposeWithMe(this._iconManager.register({
            AlignTextBothIcon,
            AddImageIcon,
            BoldIcon,
            CopyDoubleIcon,
            ColumnIcon,
            CloseIcon,
            CutIcon,
            DeleteColumnDoubleIcon,
            DeleteIcon,
            DeleteRowDoubleIcon,
            DeleteTableDoubleIcon,
            DocSettingIcon,
            FontColorDoubleIcon,
            GridIcon,
            H1Icon,
            H2Icon,
            H3Icon,
            H4Icon,
            H5Icon,
            HeaderFooterIcon,
            HorizontallyIcon,
            InsertBelowDoubleIcon,
            InsertDoubleIcon,
            InsertRowAboveDoubleIcon,
            InsertRowBelowDoubleIcon,
            ItalicIcon,
            KeyboardIcon,
            LeftInsertColumnDoubleIcon,
            LeftJustifyingIcon,
            LineIndentDecreaseIcon,
            LineIndentIncreaseIcon,
            MenuIcon,
            TextTypeIcon,
            NoColorDoubleIcon,
            OrderIcon,
            PaintBucketDoubleIcon,
            ParagraphSettingIcon,
            PasteSpecialDoubleIcon,
            DocPasteOptionsIcon,
            ReduceDoubleIcon,
            ReduceIcon,
            RightInsertColumnDoubleIcon,
            RightJustifyingIcon,
            SectionSettingIcon,
            ShapeIcon,
            SmileIcon,
            StrikethroughIcon,
            SubscriptIcon,
            SuperscriptIcon,
            SymbolsIcon,
            TitleTypeIcon,
            SubtitleTypeIcon,
            TodoListDoubleIcon,
            UnderlineIcon,
            UnorderIcon,
            ZoomInIcon,
            DefaultTextColorIcon,
            HeaderTextColorIcon,
            MoreRightIcon,
            MoreLeftIcon,
            'DocParagraphTextColorSwatchIcon.0': DocParagraphTextColorSwatchIcon0,
            'DocParagraphTextColorSwatchIcon.1': DocParagraphTextColorSwatchIcon1,
            'DocParagraphTextColorSwatchIcon.2': DocParagraphTextColorSwatchIcon2,
            'DocParagraphTextColorSwatchIcon.3': DocParagraphTextColorSwatchIcon3,
            'DocParagraphTextColorSwatchIcon.4': DocParagraphTextColorSwatchIcon4,
            'DocParagraphTextColorSwatchIcon.5': DocParagraphTextColorSwatchIcon5,
            'DocParagraphTextColorSwatchIcon.6': DocParagraphTextColorSwatchIcon6,
            'DocParagraphBackgroundColorSwatchIcon.0': DocParagraphBackgroundColorSwatchIcon0,
            'DocParagraphBackgroundColorSwatchIcon.1': DocParagraphBackgroundColorSwatchIcon1,
            'DocParagraphBackgroundColorSwatchIcon.2': DocParagraphBackgroundColorSwatchIcon2,
            'DocParagraphBackgroundColorSwatchIcon.3': DocParagraphBackgroundColorSwatchIcon3,
            'DocParagraphBackgroundColorSwatchIcon.4': DocParagraphBackgroundColorSwatchIcon4,
            'DocParagraphBackgroundColorSwatchIcon.5': DocParagraphBackgroundColorSwatchIcon5,
            'DocParagraphBackgroundColorSwatchIcon.6': DocParagraphBackgroundColorSwatchIcon6,
            'DocParagraphBackgroundColorSwatchIcon.7': DocParagraphBackgroundColorSwatchIcon7,
            'DocParagraphBackgroundColorSwatchIcon.8': DocParagraphBackgroundColorSwatchIcon8,
            'DocParagraphBackgroundColorSwatchIcon.9': DocParagraphBackgroundColorSwatchIcon9,
            'DocParagraphBackgroundColorSwatchIcon.10': DocParagraphBackgroundColorSwatchIcon10,
            'DocParagraphBackgroundColorSwatchIcon.11': DocParagraphBackgroundColorSwatchIcon11,
            'DocParagraphBackgroundColorSwatchIcon.12': DocParagraphBackgroundColorSwatchIcon12,
            'DocParagraphBackgroundColorSwatchIcon.13': DocParagraphBackgroundColorSwatchIcon13,
            'DocParagraphBackgroundColorSwatchIcon.14': DocParagraphBackgroundColorSwatchIcon14,
            'DocParagraphBackgroundColorSwatchIcon.15': DocParagraphBackgroundColorSwatchIcon15,
        }));
    }

    private _registerComponents(): void {
        this.disposeWithMe(this._componentManager.register(DOC_HEADER_FOOTER_RIBBON_CONTROL, DocHeaderFooterRibbonControl));
        if (!this._componentManager.hasDefault(COMPONENT_DOC_HEADER_FOOTER_PANEL)) {
            this.disposeWithMe(this._componentManager.register(COMPONENT_DOC_HEADER_FOOTER_PANEL, DocHeaderFooterPanel));
        }

        this.disposeWithMe(this._componentManager.register(paragraphSettingIndexKey, ParagraphSettingIndex));
        this.disposeWithMe(this._componentManager.register(DOC_SECTION_SETTING_COMPONENT, SectionSettingIndex));
        ([
            [BULLET_LIST_TYPE_COMPONENT, BulletListTypePicker],
            [ORDER_LIST_TYPE_COMPONENT, OrderListTypePicker],
            [UnderlineStylePicker.componentKey, UnderlineStylePicker],
            [DOC_PARAGRAPH_MENU_COMPONENT_KEY, ParagraphMenu],
            [DOC_TABLE_BLOCK_MENU_COMPONENT_KEY, TableBlockMenu],
            [FLOAT_MENU_COMPONENT_KEY, FloatToolbar],
            [DOC_REVIEW_PANEL, DocReviewSidebar],
            [EditorColorPicker.componentKey, EditorColorPicker],
            [PAGE_SETTING_COMPONENT_ID, PageSettings],
            [DOC_LAYOUT_RECOVERY_COMPONENT, DocLayoutRecovery],
        ] as const).forEach(([key, comp]) => {
            this.disposeWithMe(
                this._componentManager.register(key, comp)
            );
        });

        const componentManager = this._componentManager;
        this.disposeWithMe(componentManager.register(DOC_PASTE_OPTIONS_COMPONENT, DocPasteOptions));
        this.disposeWithMe(componentManager.register(COMPONENT_DOC_CREATE_TABLE_CONFIRM, DocCreateTableConfirm));
    }
}
