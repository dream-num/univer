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

import type { IEventBase } from '@univerjs/core/facade';
import type { IThreadCommentReactionTarget } from '@univerjs/thread-comment';
import { FEventName } from '@univerjs/core/facade';

export type ICommentReactionsChangedEvent = IEventBase & IThreadCommentReactionTarget;

export interface IFThreadCommentEventNameMixin {
    /**
     * A saved comment's reactions changed locally or on the server. Query the summary as the current viewer.
     * @example
     * ```ts
     * const subscription = univerAPI.addEvent(univerAPI.Event.CommentReactionsChanged, async (target) => {
     *     const result = await univerAPI.getCommentReactionsAsync(target);
     *     if (result.supported) console.log(result.reactions);
     * });
     * subscription.dispose();
     * ```
     */
    readonly CommentReactionsChanged: 'CommentReactionsChanged';
}

export class FThreadCommentEventNameMixin extends FEventName implements IFThreadCommentEventNameMixin {
    override get CommentReactionsChanged(): 'CommentReactionsChanged' {
        return 'CommentReactionsChanged';
    }
}

FEventName.extend(FThreadCommentEventNameMixin);
declare module '@univerjs/core/facade' {
    // eslint-disable-next-line ts/naming-convention
    interface FEventName extends IFThreadCommentEventNameMixin {}
    interface IEventParamConfig {
        CommentReactionsChanged: ICommentReactionsChangedEvent;
    }
}
