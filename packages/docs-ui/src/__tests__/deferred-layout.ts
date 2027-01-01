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

import type { DocLayoutExecutorService } from '@univerjs/docs';
import { DocLayoutExecutorType } from '@univerjs/docs';
import { vi } from 'vitest';

// Register a Worker boundary before creating the render. The skeleton stays unpublished
// until the test releases the registration and requests real foreground layout.
export function deferInitialLayout(service: DocLayoutExecutorService) {
    return service.register({
        type: DocLayoutExecutorType.WORKER,
        initialize: async () => {},
        recover: vi.fn(),
        createSession: async () => {},
        startLayout: vi.fn(),
        stepLayout: vi.fn(),
        publishBacklog: vi.fn(),
        getLayoutPage: vi.fn(),
        cancelLayout: vi.fn(),
        getPerformanceMetrics: vi.fn(),
        resetPerformanceMetrics: vi.fn(),
        disposeLayoutMount: async () => {},
        disposeSession: async () => {},
    });
}
