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

import type enUS from './en-US';

const locale: typeof enUS = {
    'action-recorder': {
        panel: {
            recording: 'Đang ghi...',
            startRecording: 'Bắt đầu ghi',
            cancel: 'Hủy',
            close: 'Đóng',
            save: 'Lưu',
            start: 'Bắt đầu',
            startWithId: 'Bắt đầu (N)',
        },
        menu: {
            title: 'Ghi hành động',
            record: 'Ghi hành động...',
            'replay-local': 'Phát lại bản ghi cục bộ...',
            'replay-local-name': 'Phát lại bản ghi cục bộ theo bộ phận...',
            'replay-local-active': 'Phát lại bản ghi cục bộ theo bộ phận hiện tại...',
        },
    },
};

export default locale;
