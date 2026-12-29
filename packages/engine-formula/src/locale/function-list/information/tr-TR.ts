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
    CELL: {
        description: 'Bir hücrenin biçimlendirmesi, konumu veya içeriği hakkında bilgi döndürür.',
        abstract: 'Bir hücrenin biçimlendirmesi, konumu veya içeriği hakkında bilgi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cell-function',
            },
        ],
        functionParameter: {
            infoType: { name: 'bilgi_türü', detail: 'Hangi tür hücre bilgisi döndürülmek istendiğini belirten metin değeri.' },
            reference: { name: 'başvuru', detail: 'Hakkında bilgi edinmek istediğiniz hücre.' },
        },
    },
    ERROR_TYPE: {
        description: 'Bir hata türüne karşılık gelen sayıyı döndürür.',
        abstract: 'Bir hata türüne karşılık gelen sayıyı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/error-type-function',
            },
        ],
        functionParameter: {
            errorVal: { name: 'hata_değer', detail: 'Tanımlayıcı numarasını bulmak istediğiniz hata değeri.' },
        },
    },
    INFO: {
        description: 'Geçerli işletim ortamı hakkında bilgi verir.',
        abstract: 'Geçerli işletim ortamı hakkında bilgi verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/info-function',
            },
        ],
        functionParameter: {
            typeText: { name: 'metin_türü', detail: 'Gerekli. Almak istediğiniz bilginin türünü belirten metin.' },
        },
    },
    ISBETWEEN: {
        description: 'Verilen bir sayının, sınır değerler dahil veya hariç olmak üzere diğer iki sayı arasında olup olmadığını denetler.',
        abstract: 'Verilen bir sayının, sınır değerler dahil veya hariç olmak üzere diğer iki sayı arasında olup olmadığını denetler.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/10538337?hl=tr',
            },
        ],
        functionParameter: {
            valueToCompare: { name: 'karşılaştırılacak_değer', detail: '`alt_değer` ile `üst_değer` arasında olup olmadığı sınanacak değer.' },
            lowerValue: { name: 'alt_değer', detail: '`karşılaştırılacak_değer` değerinin düşebileceği aralığın alt sınırı.' },
            upperValue: { name: 'üst_değer', detail: '`karşılaştırılacak_değer` değerinin düşebileceği aralığın üst sınırı.' },
            lowerValueIsInclusive: { name: 'alt_değer_dahil_mi', detail: 'Değer aralığının `alt_değer` öğesini içerip içermediğini belirtir. Varsayılan olarak DOĞRU değerindedir.' },
            upperValueIsInclusive: { name: 'üst_değer_dahil_mi', detail: 'Değer aralığının `üst_değer` öğesini içerip içermediğini belirtir. Varsayılan olarak DOĞRU değerindedir.' },
        },
    },
    ISBLANK: {
        description: 'Değer boşsa DOĞRU döndürür.',
        abstract: 'Değer boşsa DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer. değer bağımsız değişkeni boş (boş hücre), hata, mantıksal değer, metin, sayı, başvuru değeri veya bunlardan herhangi birine başvuran bir ad olabilir.' },
        },
    },
    ISDATE: {
        description: 'ISDATE işlevi bir değerin tarih olup olmadığını döndürür.',
        abstract: 'ISDATE işlevi bir değerin tarih olup olmadığını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/9061381?hl=tr',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Tarih olarak doğrulanacak değer.' },
        },
    },
    ISEMAIL: {
        description: 'Bir değerin geçerli bir e-posta adresi olup olmadığını denetlemek için ISEMAIL işlevini kullanın. Bu işlev, değerin e-posta adresleri için yaygın olarak kabul edilen biçime uyup uymadığını denetler ancak adresin varlığını doğrulamaz.',
        abstract: 'Bir değerin geçerli bir e-posta adresi olup olmadığını denetler.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/3256503?hl=tr',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'E-posta adresi olarak doğrulanacak değer.' },
        },
    },
    ISERR: {
        description: 'Değer #N/A dışında herhangi bir hata değeriyse DOĞRU döndürür.',
        abstract: 'Değer #N/A dışında herhangi bir hata değeriyse DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer. değer bağımsız değişkeni boş (boş hücre), hata, mantıksal değer, metin, sayı, başvuru değeri veya bunlardan herhangi birine başvuran bir ad olabilir.' },
        },
    },
    ISERROR: {
        description: 'Değer herhangi bir hata değeriyse DOĞRU döndürür.',
        abstract: 'Değer herhangi bir hata değeriyse DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer. değer bağımsız değişkeni boş (boş hücre), hata, mantıksal değer, metin, sayı, başvuru değeri veya bunlardan herhangi birine başvuran bir ad olabilir.' },
        },
    },
    ISEVEN: {
        description: 'Sayı çiftse DOĞRU, tekse YANLIŞ döndürür.',
        abstract: 'Sayı çiftse DOĞRU, tekse YANLIŞ döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/iseven-function',
            },
        ],
        functionParameter: {
            value: { name: 'sayı', detail: 'Gerekli. Sınanacak değer. sayı bir tam sayı değilse kesirli kısmı atılır.' },
        },
    },
    ISFORMULA: {
        description: 'Formül içeren bir hücreye başvuru varsa DOĞRU döndürür.',
        abstract: 'Formül içeren bir hücreye başvuru varsa DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/isformula-function',
            },
        ],
        functionParameter: {
            reference: { name: 'başvuru', detail: 'Sınamak istediğiniz hücreye yapılan başvuru.' },
        },
    },
    ISLOGICAL: {
        description: 'Bir değerin mantıksal bir değer (DOĞRU veya YANLIŞ) olup olmadığını denetler ve DOĞRU döndürür.',
        abstract: 'Değer mantıksal bir değerse DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer. değer bağımsız değişkeni boş (boş hücre), hata, mantıksal değer, metin, sayı, başvuru değeri veya bunlardan herhangi birine başvuran bir ad olabilir.' },
        },
    },
    ISNA: {
        description: 'Değer #N/A hata değeriyse DOĞRU döndürür.',
        abstract: 'Değer #N/A hata değeriyse DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer. değer bağımsız değişkeni boş (boş hücre), hata, mantıksal değer, metin, sayı, başvuru değeri veya bunlardan herhangi birine başvuran bir ad olabilir.' },
        },
    },
    ISNONTEXT: {
        description: 'Değer metin değilse DOĞRU döndürür.',
        abstract: 'Değer metin değilse DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer. değer bağımsız değişkeni boş (boş hücre), hata, mantıksal değer, metin, sayı, başvuru değeri veya bunlardan herhangi birine başvuran bir ad olabilir.' },
        },
    },
    ISNUMBER: {
        description: 'Değer bir sayıysa DOĞRU döndürür.',
        abstract: 'Değer bir sayıysa DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer. değer bağımsız değişkeni boş (boş hücre), hata, mantıksal değer, metin, sayı, başvuru değeri veya bunlardan herhangi birine başvuran bir ad olabilir.' },
        },
    },
    ISODD: {
        description: 'Sayı bir tek sayıysa DOĞRU döndürür.',
        abstract: 'Sayı bir tek sayıysa DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/isodd-function',
            },
        ],
        functionParameter: {
            value: { name: 'sayı', detail: 'Sınanacak değer. sayı bir tam sayı değilse kesirli kısmı atılır.' },
        },
    },
    ISOMITTED: {
        description: 'Bir LAMBDA içindeki değerin eksik olup olmadığını denetler ve DOĞRU veya YANLIŞ döndürür.',
        abstract: 'Bir LAMBDA içindeki değerin eksik olup olmadığını denetler ve DOĞRU veya YANLIŞ döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/isomitted-function',
            },
        ],
        functionParameter: {
            argument: { name: 'bağımsız_değişken', detail: 'LAMBDA parametresi gibi sınamak istediğiniz değer.' },
        },
    },
    ISREF: {
        description: 'Değer bir başvuruysa DOĞRU döndürür.',
        abstract: 'Değer bir başvuruysa DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer. değer bağımsız değişkeni boş (boş hücre), hata, mantıksal değer, metin, sayı, başvuru değeri veya bunlardan herhangi birine başvuran bir ad olabilir.' },
        },
    },
    ISTEXT: {
        description: 'Değer metinse DOĞRU döndürür.',
        abstract: 'Değer metinse DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer. değer bağımsız değişkeni boş (boş hücre), hata, mantıksal değer, metin, sayı, başvuru değeri veya bunlardan herhangi birine başvuran bir ad olabilir.' },
        },
    },
    ISURL: {
        description: 'Bir değerin geçerli bir URL olup olmadığını denetler.',
        abstract: 'Bir değerin geçerli bir URL olup olmadığını denetler.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/3256501?hl=tr',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'URL olarak doğrulanacak değer.' },
        },
    },
    N: {
        description: 'Sayıya dönüştürülmüş bir değer döndürür.',
        abstract: 'Sayıya dönüştürülmüş bir değer döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/n-function',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Dönüştürmek istediğiniz değer.' },
        },
    },
    NA: {
        description: '#N/A hata değerini döndürür.',
        abstract: '#N/A hata değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/na-function',
            },
        ],
        functionParameter: {
        },
    },
    SHEET: {
        description: 'Başvurulan sayfanın sayfa numarasını döndürür.',
        abstract: 'Başvurulan sayfanın sayfa numarasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sheet-function',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'değer, sayfa numarasını bulmak istediğiniz bir sayfanın adı veya bir başvurudur. değer atlanırsa SHEET, işlevi içeren sayfanın numarasını döndürür.' },
        },
    },
    SHEETS: {
        description: 'Bir çalışma kitabındaki sayfa sayısını döndürür.',
        abstract: 'Bir çalışma kitabındaki sayfa sayısını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sheets-function',
            },
        ],
        functionParameter: {
        },
    },
    TYPE: {
        description: 'Bir değerin veri türünü gösteren sayıyı döndürür.',
        abstract: 'Bir değerin veri türünü gösteren sayıyı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/type-function',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sayı, metin, mantıksal değer gibi herhangi bir değer olabilir.' },
        },
    },
};

export default locale;
