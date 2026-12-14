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

import { ComponentManager, IconManager, RediContext } from '@univerjs/ui';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, onTestFinished } from 'vitest';
import type { IDocReviewCommentsPanelProps } from '../../commands/operations/doc-review.operation';
import { createCommandTestBed } from '../../commands/commands/__tests__/create-command-test-bed';
import { DOC_REVIEW_COMMENTS, DOC_REVIEW_LIST, DOC_REVIEW_PANEL } from '../../commands/operations/doc-review.operation';
import { ComponentsController } from '../../controllers/components.controller';
import { MobileComponentsController } from '../../controllers/mobile/components.controller';

function Comments({ RevisionList }: IDocReviewCommentsPanelProps) {
    return (
        <section>
            Comments
            {RevisionList && <RevisionList />}
        </section>
    );
}

const Revisions = () => <article>Revisions</article>;
const HostPanel = () => <aside>Custom panel</aside>;

it.each(['desktop', 'mobile'])('composes the installed views behind a host-overridable sidebar (%s)', (mode) => {
    const { univer, get } = createCommandTestBed(undefined, [
        [ComponentManager],
        [IconManager],
        [ComponentsController],
        [MobileComponentsController],
    ]);
    onTestFinished(() => univer.dispose());
    const components = get(ComponentManager);
    const earlyHost = components.register(DOC_REVIEW_PANEL, HostPanel, { override: true });
    if (mode === 'mobile') get(MobileComponentsController);
    else get(ComponentsController);
    const render = () => {
        const Panel = components.get(DOC_REVIEW_PANEL);
        return renderToStaticMarkup(<RediContext.Provider value={{ injector: univer.__getInjector() }}><Panel /></RediContext.Provider>);
    };

    expect(render()).toBe('<aside>Custom panel</aside>');
    earlyHost.dispose();
    expect(render()).toBe('');
    const revisions = components.register(DOC_REVIEW_LIST, Revisions);
    expect(render()).toBe('<article>Revisions</article>');
    components.register(DOC_REVIEW_COMMENTS, Comments);
    expect(render()).toBe('<section>Comments<article>Revisions</article></section>');
    const lateHost = components.register(DOC_REVIEW_PANEL, HostPanel, { override: true });
    expect(render()).toBe('<aside>Custom panel</aside>');
    lateHost.dispose();
    expect(render()).toBe('<section>Comments<article>Revisions</article></section>');
    const customList = components.register(DOC_REVIEW_LIST, HostPanel, { override: true });
    expect(render()).toBe('<section>Comments<aside>Custom panel</aside></section>');
    customList.dispose();
    expect(render()).toBe('<section>Comments<article>Revisions</article></section>');
    revisions.dispose();
    expect(render()).toBe('<section>Comments</section>');
});
