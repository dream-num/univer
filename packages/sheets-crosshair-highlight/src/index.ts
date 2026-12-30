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

import './global.css';
import './error/diagnostics';

export {
    DisableCrosshairHighlightOperation,
    EnableCrosshairHighlightOperation,
    SetCrosshairHighlightColorOperation,
    ToggleCrosshairHighlightOperation,
} from './commands/operations/operation';
export type { ISetCrosshairHighlightColorOperationParams } from './commands/operations/operation';
export type { IUniverSheetsCrosshairHighlightConfig } from './config/config';
export { menuSchema as SheetsCrosshairHighlightMenuSchema } from './menu/schema';
export { UniverSheetsCrosshairHighlightMobileUIPlugin } from './mobile-plugin';
export { UniverSheetsCrosshairHighlightPlugin } from './plugin';
export { SheetsCrosshairHighlightService } from './services/crosshair.service';
