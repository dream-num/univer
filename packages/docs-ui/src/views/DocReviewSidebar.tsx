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

import type { DocumentDataModel } from '@univerjs/core';
import type { ComponentType } from 'react';
import { isInternalEditorID, IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import { ComponentManager, useDependency } from '@univerjs/ui';
import type { IDocReviewCommentsPanelProps, IDocReviewListProps } from '../commands/operations/doc-review.operation';
import { DOC_REVIEW_COMMENTS, DOC_REVIEW_LIST } from '../commands/operations/doc-review.operation';

export function DocReviewSidebar({ value }: { value?: string }) {
    const units = useDependency(IUniverInstanceService);
    const initialDocument = value && !isInternalEditorID(value)
        ? units.getUnit<DocumentDataModel>(value, UniverInstanceType.UNIVER_DOC) ?? undefined
        : undefined;
    const components = useDependency(ComponentManager);
    const Comments: ComponentType<IDocReviewCommentsPanelProps> | undefined = components.get(DOC_REVIEW_COMMENTS);
    const RevisionList: ComponentType<IDocReviewListProps> | undefined = components.get(DOC_REVIEW_LIST);
    if (Comments) {
        return <Comments RevisionList={RevisionList} initialDocument={initialDocument} />;
    }
    return RevisionList ? <RevisionList initialDocument={initialDocument} /> : null;
}
