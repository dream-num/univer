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

const locale = {
    'find-replace': {
        toolbar: 'Find & replace',
        mobile: {
            settings: 'Find and replace settings',
            'settings-title': 'Find and Replace Settings',
            'previous-match': 'Previous match',
            'next-match': 'Next match',
            close: 'Close find and replace',
        },
        shortcut: {
            'open-find-dialog': 'Open Find Dialog',
            'open-replace-dialog': 'Open Replace Dialog',
            'go-to-next-match': 'Go to Next Match',
            'go-to-previous-match': 'Go to Previous Match',
            'focus-selection': 'Focus Selection',
            panel: 'Find & Replace',
        },
        dialog: {
            title: 'Find',
            find: 'Find',
            replace: 'Replace',
            'replace-all': 'Replace All',
            'case-sensitive': 'Case Sensitive',
            'find-placeholder': 'Find',
            'advanced-finding': 'Advanced Searching & Replace',
            'replace-placeholder': 'Input Replace String',
            'match-the-whole-cell': 'Match the Whole Cell',
            'match-the-whole-word': 'Match Whole Word',
            'find-direction': {
                title: 'Find Direction',
                row: 'Search by row',
                column: 'Search by column',
            },
            'find-scope': {
                title: 'Find Range',
                'current-sheet': 'Current sheet',
                selection: 'Current selection',
                workbook: 'Workbook',
            },
            'find-by': {
                title: 'Find By',
                value: 'Find by value',
                formula: 'Find formula',
            },
            'no-match': 'Finding completed but no match found.',
            'no-result': 'No Result',
        },
        replace: {
            'all-success': 'Replaced all {0} matches',
            'partial-success': 'Replaced {0} matches, failed to replace {1}',
            'all-failure': 'Replace failed',
            confirm: {
                title: 'Are you sure to replace all matches?',
            },
        },
        button: {
            confirm: 'OK',
            cancel: 'Cancel',
        },
    },
};

export default locale;
