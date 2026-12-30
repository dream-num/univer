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
    DAVERAGE: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan değerlerin ortalamasını alır.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan değerlerin ortalamasını alır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/daverage-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DCOUNT: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) sayı içeren hücreleri sayar.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) sayı içeren hücreleri sayar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dcount-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DCOUNTA: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) boş olmayan hücreleri sayar.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) boş olmayan hücreleri sayar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dcounta-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'İsteğe bağlı. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DGET: {
        description: 'Bir liste ya da veritabanındaki bir sütundan belirttiğiniz koşullara uyan tek bir değeri çıkarır.',
        abstract: 'Bir liste ya da veritabanındaki bir sütundan belirttiğiniz koşullara uyan tek bir değeri çıkarır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dget-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DMAX: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) bulunan en büyük sayıyı verir.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) bulunan en büyük sayıyı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dmax-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DMIN: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) bulunan en küçük sayıyı verir.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) bulunan en küçük sayıyı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dmin-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DPRODUCT: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) bulunan değerleri çarpar.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) bulunan değerleri çarpar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dproduct-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DSTDEV: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan sayıları kullanarak, bir örneğe dayanarak popülasyonun standart sapmasını tahmin eder.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan sayıları kullanarak, bir örneğe dayanarak popülasyonun standart sapmasını tahmin eder.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dstdev-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DSTDEVP: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan sayıları kullanarak, tüm popülasyona dayanarak standart sapmayı hesaplar.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan sayıları kullanarak, tüm popülasyona dayanarak standart sapmayı hesaplar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dstdevp-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DSUM: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan alanlarındaki (sütunlarındaki) sayıları toplar.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan alanlarındaki (sütunlarındaki) sayıları toplar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dsum-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: örneğin ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DVAR: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan sayıları kullanarak, bir örneğe dayanarak popülasyonun varyansını tahmin eder.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan sayıları kullanarak, bir örneğe dayanarak popülasyonun varyansını tahmin eder.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dvar-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
    DVARP: {
        description: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan sayıları kullanarak, tüm popülasyona dayanarak varyansı hesaplar.',
        abstract: 'Bir liste ya da veritabanındaki kayıtların belirttiğiniz koşullara uyan bir alanında (sütununda) yer alan sayıları kullanarak, tüm popülasyona dayanarak varyansı hesaplar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dvarp-function',
            },
        ],
        functionParameter: {
            database: { name: 'veritabanı', detail: 'Gerekli. Liste veya veritabanını oluşturan hücre aralığı. Veritabanı, ilgili bilgi satırlarının kayıt, veri sütunlarının alan olduğu ilgili veriler listesidir. Listenin ilk satırı her sütun için etiketleri içerir.' },
            field: { name: 'alan', detail: 'Gerekli. İşlevde hangi sütunun kullanıldığını belirtir. "Yaş" veya "Verim" gibi çift tırnak işareti içindeki sütun etiketini ya da sütunun liste içindeki konumunu gösteren bir sayıyı (tırnak işareti olmadan) girin: ilk sütun için 1, ikinci sütun için 2 vb.' },
            criteria: { name: 'ölçüt', detail: 'Gerekli. Belirttiğiniz koşulları içeren hücre aralığı. En az bir sütun etiketi ve bu sütun etiketinin altında sütun için bir koşul belirttiğiniz en az bir hücre içerdiği sürece ölçüt bağımsız değişkeni için herhangi bir aralığı kullanabilirsiniz.' },
        },
    },
};

export default locale;
