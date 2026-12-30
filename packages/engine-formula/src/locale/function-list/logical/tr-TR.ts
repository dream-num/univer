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
    AND: {
        description: 'Tüm bağımsız değişkenleri DOĞRU ise DOĞRU döndürür.',
        abstract: 'Tüm bağımsız değişkenleri DOĞRU ise DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/and-function',
            },
        ],
        functionParameter: {
            logical1: { name: 'mantıksal1', detail: 'DOĞRU veya YANLIŞ olarak değerlendirilebilen ve sınamak istediğiniz ilk koşul.' },
            logical2: { name: 'mantıksal2', detail: 'DOĞRU veya YANLIŞ olarak değerlendirilebilen ve sınamak istediğiniz ek koşullar (en fazla 255 koşul).' },
        },
    },
    BYCOL: {
        description: 'Her sütuna bir LAMBDA işlevi uygular ve sonuçlardan oluşan bir dizi döndürür.',
        abstract: 'Her sütuna bir LAMBDA işlevi uygular ve sonuçlardan oluşan bir dizi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bycol-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Sütunlara göre ayrılacak bir dizi.' },
            lambda: { name: 'lambda', detail: 'Bir sütunu tek parametre olarak alan ve tek bir sonuç hesaplayan LAMBDA işlevi. LAMBDA tek bir parametre alır: diziden bir sütun.' },
        },
    },
    BYROW: {
        description: 'Her satıra bir LAMBDA işlevi uygular ve sonuçlardan oluşan bir dizi döndürür.',
        abstract: 'Her satıra bir LAMBDA işlevi uygular ve sonuçlardan oluşan bir dizi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/byrow-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Satırlara göre ayrılacak bir dizi.' },
            lambda: { name: 'lambda', detail: 'Bir satırı tek parametre olarak alan ve tek bir sonuç hesaplayan LAMBDA işlevi. LAMBDA tek bir parametre alır: diziden bir satır.' },
        },
    },
    FALSE: {
        description: 'YANLIŞ mantıksal değerini verir.',
        abstract: 'YANLIŞ mantıksal değerini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/false-function',
            },
        ],
        functionParameter: {},
    },
    IF: {
        description: 'Gerçekleştirilecek bir mantıksal sınama belirtir.',
        abstract: 'Gerçekleştirilecek bir mantıksal sınama belirtir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/if-function',
            },
        ],
        functionParameter: {
            logicalTest: { name: 'mantıksal_sınama', detail: 'Sınamak istediğiniz koşul.' },
            valueIfTrue: {
                name: 'eğer_doğruysa_değer',
                detail: 'mantıksal_sınama sonucu DOĞRU olduğunda döndürülmesini istediğiniz değer.',
            },
            valueIfFalse: {
                name: 'eğer_yanlışsa_değer',
                detail: 'mantıksal_sınama sonucu YANLIŞ olduğunda döndürülmesini istediğiniz değer.',
            },
        },
    },
    IFERROR: {
        description: 'Bir formül hata olarak değerlendirilirse belirttiğiniz değeri, aksi takdirde formülün sonucunu döndürür.',
        abstract: 'Bir formül hata olarak değerlendirilirse belirttiğiniz değeri, aksi takdirde formülün sonucunu döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/iferror-function',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Hata olup olmadığı denetlenen bağımsız değişken.' },
            valueIfError: { name: 'eğer_hatalıysa_değer', detail: 'Formül hata olarak değerlendirilirse döndürülecek değer. Değerlendirilen hata türleri şunlardır: #N/A, #VALUE!, #REF!, #DIV/0!, #NUM!, #NAME? veya #NULL!.' },
        },
    },
    IFNA: {
        description: 'İfade #N/A olarak çözümlenirse belirttiğiniz değeri döndürür, aksi durumda ifadenin sonucunu döndürür.',
        abstract: 'İfade #N/A olarak çözümlenirse belirttiğiniz değeri döndürür, aksi durumda ifadenin sonucunu döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ifna-function',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: '#N/A hata değeri açısından denetlenen bağımsız değişken.' },
            valueIfNa: { name: 'değer_eğer_yok', detail: 'Formül #N/A hata değerine çözümlenirse döndürülecek değer.' },
        },
    },
    IFS: {
        description: 'Bir veya birden fazla koşulun karşılanıp karşılanmadığını denetler ve ilk DOĞRU koşula karşılık gelen değeri döndürür.',
        abstract: 'Bir veya birden fazla koşulun karşılanıp karşılanmadığını denetler ve ilk DOĞRU koşula karşılık gelen değeri döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ifs-function',
            },
        ],
        functionParameter: {
            logicalTest1: { name: 'mantıksal_sınama1', detail: 'DOĞRU veya YANLIŞ olarak değerlendirilen koşul.' },
            valueIfTrue1: { name: 'eğer_doğruysa_değer1', detail: 'mantıksal_sınama1 DOĞRU olarak değerlendirildiğinde döndürülecek sonuç. Boş olabilir.' },
            logicalTest2: { name: 'mantıksal_sınama2', detail: 'DOĞRU veya YANLIŞ olarak değerlendirilen koşul.' },
            valueIfTrue2: { name: 'eğer_doğruysa_değer2', detail: 'mantıksal_sınamaN DOĞRU olarak değerlendirildiğinde döndürülecek sonuç. Her eğer_doğruysa_değerN bir mantıksal_sınamaN koşuluna karşılık gelir. Boş olabilir.' },
        },
    },
    LAMBDA: {
        description: 'Özel, yeniden kullanılabilir işlevler oluşturmak ve bunları anlaşılır bir adla çağırmak için LAMBDA işlevini kullanın. Yeni işlev çalışma kitabının tamamında kullanılabilir ve yerleşik Excel işlevleri gibi çağrılır.',
        abstract: 'Özel, yeniden kullanılabilir işlevler oluşturun ve bunları anlaşılır bir adla çağırın',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/lambda-function',
            },
        ],
        functionParameter: {
            parameter: {
                name: 'parametre',
                detail: 'İşleve geçirmek istediğiniz bir değer (hücre başvurusu, metin dizesi veya sayı gibi). En fazla 253 parametre girebilirsiniz. Bu bağımsız değişken isteğe bağlıdır.',
            },
            calculation: {
                name: 'hesaplama',
                detail: 'Yürütmek ve işlevin sonucu olarak döndürmek istediğiniz formül. Son bağımsız değişken olmalı ve bir sonuç döndürmelidir. Bu bağımsız değişken gereklidir.',
            },
        },
    },
    LET: {
        description: 'Hesaplama sonuçlarını adlara atar.',
        abstract: 'Hesaplama sonuçlarını adlara atar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/let-function',
            },
        ],
        functionParameter: {
            name1: { name: 'ad1', detail: 'Atanacak ilk ad. Bir harfle başlamalıdır. Bir formülün çıktısı olamaz veya aralık söz dizimiyle çakışamaz.' },
            nameValue1: { name: 'ad_değeri1', detail: 'ad1 öğesine atanan değer.' },
            calculationOrName2: { name: 'hesaplama_veya_ad2', detail: 'Aşağıdakilerden biri:\n1. LET işlevi içindeki tüm adları kullanan bir hesaplama. Bu, LET işlevindeki son bağımsız değişken olmalıdır.\n2. İkinci bir ad_değeri öğesine atanacak ikinci ad. Bir ad belirtilirse ad_değeri2 ve hesaplama_veya_ad3 gerekli hale gelir.' },
            nameValue2: { name: 'ad_değeri2', detail: 'hesaplama_veya_ad2 öğesine atanan değer.' },
            calculationOrName3: { name: 'hesaplama_veya_ad3', detail: 'Aşağıdakilerden biri:\n1. LET işlevi içindeki tüm adları kullanan bir hesaplama. LET işlevindeki son bağımsız değişken bir hesaplama olmalıdır.\n2. Üçüncü bir ad_değeri öğesine atanacak üçüncü ad. Bir ad belirtilirse ad_değeri3 ve hesaplama_veya_ad4 gerekli hale gelir.' },
        },
    },
    MAKEARRAY: {
        description: 'Bir LAMBDA işlevi uygulayarak belirtilen satır ve sütun boyutunda hesaplanan bir dizi döndürür.',
        abstract: 'Bir LAMBDA işlevi uygulayarak belirtilen satır ve sütun boyutunda hesaplanan bir dizi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/makearray-function',
            },
        ],
        functionParameter: {
            number1: { name: 'satırlar', detail: 'Dizideki satır sayısı. Sıfırdan büyük olmalıdır.' },
            number2: { name: 'sütunlar', detail: 'Dizideki sütun sayısı. Sıfırdan büyük olmalıdır.' },
            value3: {
                name: 'lambda',
                detail: 'Diziyi oluşturmak için çağrılan bir LAMBDA işlevi. LAMBDA iki parametre alır: row (dizinin satır dizini) ve col (dizinin sütun dizini).',
            },
        },
    },
    MAP: {
        description: 'Yeni bir değer oluşturmak üzere bir LAMBDA işlevi uygulayarak dizideki (veya dizilerdeki) her değeri yeni bir değerle eşleyerek oluşturulan bir dizi döndürür.',
        abstract: 'Bir LAMBDA işlevi uygulayarak dizilerdeki her değeri yeni bir değerle eşleyip bir dizi döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/map-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'Eşlenecek birinci dizi (dizi1).' },
            array2: { name: 'dizi2', detail: 'Eşlenecek ikinci dizi (dizi2).' },
            lambda: { name: 'lambda', detail: 'Son bağımsız değişken olması ve geçirilen her dizi için bir parametreye sahip olması gereken bir LAMBDA işlevi.' },
        },
    },
    NOT: {
        description: 'Bağımsız değişkeninin mantığını tersine çevirir.',
        abstract: 'Bağımsız değişkeninin mantığını tersine çevirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/not-function',
            },
        ],
        functionParameter: {
            logical: { name: 'mantıksal', detail: 'DOĞRU veya YANLIŞ olarak değerlendirilebilecek ve mantığını tersine çevirmek istediğiniz koşul.' },
        },
    },
    OR: {
        description: 'Bağımsız değişkenlerinden herhangi biri DOĞRU olarak değerlendirilirse DOĞRU, tümü YANLIŞ olarak değerlendirilirse YANLIŞ döndürür.',
        abstract: 'Bağımsız değişkenlerden herhangi biri DOĞRU ise DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/or-function',
            },
        ],
        functionParameter: {
            logical1: { name: 'mantıksal1', detail: 'DOĞRU veya YANLIŞ olarak değerlendirilebilen ve sınamak istediğiniz ilk koşul.' },
            logical2: { name: 'mantıksal2', detail: 'DOĞRU veya YANLIŞ olarak değerlendirilebilen ve sınamak istediğiniz ek koşullar (en fazla 255 koşul).' },
        },
    },
    REDUCE: {
        description: 'Her değere bir LAMBDA işlevi uygulayarak ve biriktiricideki toplam değeri döndürerek bir diziyi birikmiş bir değere indirger.',
        abstract: 'Her değere bir LAMBDA işlevi uygulayarak bir diziyi birikmiş bir değere indirger.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/reduce-function',
            },
        ],
        functionParameter: {
            initialValue: { name: 'ilk_değer', detail: 'Biriktirici için başlangıç değerini ayarlar.' },
            array: { name: 'dizi', detail: 'İndirgenecek dizi.' },
            lambda: { name: 'lambda', detail: 'Diziyi indirgemek için çağrılan LAMBDA işlevi. LAMBDA üç bileşenle çalışır: 1. Son sonuç olarak toplanıp döndürülen değer (biriktirici). 2. Dizideki geçerli değer. 3. Dizideki her öğeye uygulanan hesaplama.' },
        },
    },
    SCAN: {
        description: 'Her değere bir LAMBDA işlevi uygulayarak bir diziyi tarar ve her ara değeri içeren bir dizi döndürür.',
        abstract: 'Her değere bir LAMBDA işlevi uygulayarak bir diziyi tarar ve her ara değeri içeren bir dizi döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/scan-function',
            },
        ],
        functionParameter: {
            initialValue: { name: 'ilk_değer', detail: 'Biriktirici için başlangıç değerini ayarlar.' },
            array: { name: 'dizi', detail: 'Taranacak dizi.' },
            lambda: { name: 'lambda', detail: 'Diziyi taramak için çağrılan LAMBDA işlevi. LAMBDA üç bileşenle çalışır: 1. Son sonuç olarak toplanıp döndürülen değer (biriktirici). 2. Dizideki geçerli değer. 3. Dizideki her öğeye uygulanan hesaplama.' },
        },
    },
    SWITCH: {
        description: 'Bir ifadeyi bir değer listesine göre değerlendirir ve ilk eşleşen değere karşılık gelen sonucu döndürür. Eşleşme yoksa isteğe bağlı varsayılan bir değer döndürülebilir.',
        abstract: 'Bir ifadeyi bir değer listesine göre değerlendirir ve ilk eşleşen değere karşılık gelen sonucu döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/switch-function',
            },
        ],
        functionParameter: {
            expression: { name: 'ifade', detail: 'değer1...değer126 ile karşılaştırılacak değer (sayı, tarih veya metin gibi).' },
            value1: { name: 'değer1', detail: 'ifade ile karşılaştırılacak değer.' },
            result1: { name: 'sonuç1', detail: 'Karşılık gelen değerN bağımsız değişkeni ifade ile eşleştiğinde döndürülecek değer. Her karşılık gelen değerN bağımsız değişkeni için bir sonuçN belirtilmelidir.' },
            defaultOrValue2: { name: 'varsayılan_veya_değer2', detail: 'Varsayılan, değerN ifadelerinde eşleşme bulunamadığında döndürülecek değerdir. Varsayılan bağımsız değişkeni, karşılık gelen bir sonuçN ifadesinin olmamasıyla belirlenir. Varsayılan, işlevdeki son bağımsız değişken olmalıdır.' },
            result2: { name: 'sonuç2', detail: 'Karşılık gelen değerN bağımsız değişkeni ifade ile eşleştiğinde döndürülecek değer. Her karşılık gelen değerN bağımsız değişkeni için bir sonuçN belirtilmelidir.' },
        },
    },
    TRUE: {
        description: 'DOĞRU mantıksal değerini verir.',
        abstract: 'DOĞRU mantıksal değerini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/true-function',
            },
        ],
        functionParameter: {},
    },
    XOR: {
        description: 'Bağımsız değişkenlerinden tek sayıda olanı DOĞRU ise DOĞRU, çift sayıda olanı DOĞRU ise YANLIŞ döndürür.',
        abstract: 'Tek sayıda bağımsız değişken DOĞRU ise DOĞRU döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/xor-function',
            },
        ],
        functionParameter: {
            logical1: { name: 'mantıksal1', detail: 'DOĞRU veya YANLIŞ olarak değerlendirilebilen ve sınamak istediğiniz ilk koşul.' },
            logical2: { name: 'mantıksal2', detail: 'DOĞRU veya YANLIŞ olarak değerlendirilebilen ve sınamak istediğiniz ek koşullar (en fazla 255 koşul).' },
        },
    },
};

export default locale;
