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

import { ColumnSeparatorType, DocumentFlavor, DocumentReviewView, SectionType } from '@univerjs/core';
import { FEnum } from '@univerjs/core/facade';
import { DocumentWriteMode } from '@univerjs/docs';

/** @ignore */
export interface IFDocsEnumMixin {
    /** Document layout flavors. */
    DocumentFlavor: typeof DocumentFlavor;
    /** How tracked changes appear in the local editor. */
    DocumentReviewView: typeof DocumentReviewView;
    /** Whether edits are applied directly or proposed as tracked changes. */
    DocumentWriteMode: typeof DocumentWriteMode;
    /** OOXML-compatible section start types. */
    SectionType: typeof SectionType;
    /** Section column separator types. */
    ColumnSeparatorType: typeof ColumnSeparatorType;
}

export class FDocsEnumMixin extends FEnum implements IFDocsEnumMixin {
    override get DocumentFlavor(): typeof DocumentFlavor {
        return DocumentFlavor;
    }

    override get DocumentReviewView(): typeof DocumentReviewView {
        return DocumentReviewView;
    }

    override get DocumentWriteMode(): typeof DocumentWriteMode {
        return DocumentWriteMode;
    }

    override get SectionType(): typeof SectionType {
        return SectionType;
    }

    override get ColumnSeparatorType(): typeof ColumnSeparatorType {
        return ColumnSeparatorType;
    }
}

FEnum.extend(FDocsEnumMixin);

declare module '@univerjs/core/facade' {
    // eslint-disable-next-line ts/naming-convention
    export interface FEnum extends IFDocsEnumMixin {}
}
