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

import type { MONTH_KEYS } from '../models/date-group';

const monthNames: Record<(typeof MONTH_KEYS)[number], string> = {
    1: 'January',
    2: 'February',
    3: 'March',
    4: 'April',
    5: 'May',
    6: 'June',
    7: 'July',
    8: 'August',
    9: 'September',
    10: 'October',
    11: 'November',
    12: 'December',
};

const locale = {
    'sheets-filter-ui': {
        toolbar: {
            'smart-toggle-filter-tooltip': 'Toggle filter',
            'clear-filter-criteria': 'Clear filter conditions',
            're-calc-filter-conditions': 'Re-calc filter conditions',
        },
        shortcut: {
            'smart-toggle-filter': 'Toggle Filter',
        },
        permission: {
            filterErr: 'The range is protected, and you do not have permission to filter. To filter, please contact the creator.',
        },
        panel: {
            'clear-filter': 'Clear Filter',
            cancel: 'Cancel',
            confirm: 'Confirm',
            mobile: {
                resize: 'Resize filter panel',
                back: 'Back',
                column: 'Column {0}',
                'previous-column': 'Previous column',
                'next-column': 'Next column',
            },
            'by-values': 'By values',
            'by-colors': 'By colors',
            'filter-by-cell-fill-color': 'Filter by cell fill color',
            'filter-by-cell-text-color': 'Filter by cell text color',
            'filter-by-color-none': 'The column contains only one color',
            'by-conditions': 'By conditions',
            'filter-only': 'Filter Only',
            'search-placeholder': 'Use space to separate keywords',
            'select-all': 'Select All',
            'clear-selection': 'Clear Selection',
            'selection-count': '{0} of {1} selected',
            'date-hour': 'Hour {0}',
            'date-minute': 'Minute {0}',
            'date-second': 'Second {0}',
            'unsupported-calendar': 'This calendar is preserved but cannot be edited. Clear the filter to select again.',
            'search-replace-description': 'Replace changes all selections in this column. Append keeps other selections.',
            'replace-search-selection': 'Replace with selected results',
            'append-search-selection': 'Append selected results',
            'input-values-placeholder': 'Input Values',
            and: 'AND',
            or: 'OR',
            empty: '(empty)',
            '?': 'Use “?” to represent a single character.',
            '*': 'Use “*” to represent multiple characters.',
        },
        conditions: {
            none: 'None',
            empty: 'Is empty',
            'not-empty': 'Is not empty',
            'text-contains': 'Text contains',
            'does-not-contain': 'Text does not contain',
            'starts-with': 'Text starts with',
            'ends-with': 'Text ends with',
            equals: 'Text equals',
            'greater-than': 'Greater than',
            'greater-than-or-equal': 'Greater than or equal to',
            'less-than': 'Less than',
            'less-than-or-equal': 'Less than or equal to',
            equal: 'Equal',
            'not-equal': 'Not equal',
            between: 'Between',
            'not-between': 'Not between',
            custom: 'Custom',
        },
        date: monthNames,
        sync: {
            title: 'Filter is visible to everyone',
            statusTips: {
                on: 'Once on, all collaborators will see the filter results',
                off: 'Once off, only you will see the filter results',
            },
            switchTips: {
                on: '"Filter is visible to everyone" is turned on, all collaborators will see the filter results',
                off: '"Filter is visible to everyone" is turned off, only you will see the filter results',
            },
        },
    },
};

export default locale;
