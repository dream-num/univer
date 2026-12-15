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

import { Disposable, Inject, LocaleService } from '@univerjs/core';
import { Button } from '@univerjs/design';
import { SheetsDataValidationValidatorService } from '@univerjs/sheets-data-validation';
import { IDialogService } from '@univerjs/ui';
import { createElement } from 'react';
import type { LocaleKey } from '../locale/types';

export class DataValidationRejectInputController extends Disposable {
    constructor(
        @IDialogService private readonly _dialogService: IDialogService,
        @Inject(LocaleService) private readonly _localeService: LocaleService,
        @Inject(SheetsDataValidationValidatorService) validatorService: SheetsDataValidationValidatorService
    ) {
        super();
        this.disposeWithMe(validatorService.inputRejected$.subscribe((message) => this.showReject(message)));
    }

    showReject(title: string) {
        this._dialogService.open({
            width: 368,
            title: {
                title: this._localeService.t<LocaleKey>('sheets-data-validation-ui.alert.title'),
            },
            id: 'reject-input-dialog',
            children: {
                title,
            },
            footer: {
                title: createElement(
                    Button,
                    {
                        variant: 'primary',
                        onClick: () => this._dialogService.close('reject-input-dialog'),
                    },
                    this._localeService.t<LocaleKey>('sheets-data-validation-ui.alert.ok')
                ),
            },
            onClose: () => {
                this._dialogService.close('reject-input-dialog');
            },
        });
    }
}
