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
    ENCODEURL: {
        description: 'ENCODEURL işlevi, belirli alfasayısal olmayan karakterleri yüzde sembolü (%) ve onaltılık bir sayıyla değiştirerek URL kodlu bir dize döndürür.',
        abstract: 'ENCODEURL işlevi, belirli alfasayısal olmayan karakterleri yüzde sembolü (%) ve onaltılık bir sayıyla değiştirerek URL kodlu bir dize döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/encodeurl-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'URL kodlu hâle getirilecek dize.' },
        },
    },
    FILTERXML: {
        description: 'FILTERXML işlevi, belirtilen XPath ifadesini kullanarak XML içeriğinden belirli verileri döndürür.',
        abstract: 'FILTERXML işlevi, belirtilen XPath ifadesini kullanarak XML içeriğinden belirli verileri döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/filterxml-function',
            },
        ],
        functionParameter: {
            xml: { name: 'xml', detail: 'Geçerli XML biçimindeki bir dize.' },
            xpath: { name: 'xpath', detail: 'Standart XPath biçimindeki bir dize.' },
        },
    },
    WEBSERVICE: {
        description: 'WEBSERVICE işlevi, İnternet veya İntranet üzerindeki bir web hizmetinden veri döndürür.',
        abstract: 'WEBSERVICE işlevi, İnternet veya İntranet üzerindeki bir web hizmetinden veri döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/webservice-function',
            },
        ],
        functionParameter: {
            url: { name: 'url', detail: "Web hizmetinin URL'si." },
        },
    },
};

export default locale;
