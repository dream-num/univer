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
    CUBEKPIMEMBER: {
        description: 'Bir önemli performans göstergesi (KPI) özelliği döndürür ve KPI adını hücrede görüntüler. KPI, bir kuruluşun performansını izlemek için kullanılan aylık brüt kâr veya üç aylık çalışan devir oranı gibi ölçülebilir bir değerdir.',
        abstract: 'Bir önemli performans göstergesi (KPI) özelliği döndürür ve KPI adını hücrede görüntüler. KPI, bir kuruluşun performansını izlemek için kullanılan aylık brüt kâr veya üç aylık çalışan devir oranı gibi ölçülebilir bir değerdir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cubekpimember-function',
            },
        ],
        functionParameter: {
            connection: { name: 'bağlantı', detail: 'Gerekli. Küp bağlantısının adını belirten bir metin dizesi.' },
            kpiName: { name: 'kpi_adı', detail: 'Gerekli. Küpteki KPI adını belirten bir metin dizesi.' },
            kpiProperty: { name: 'kpi_özelliği', detail: 'Gerekli. Döndürülen KPI bileşeni.' },
            caption: { name: 'başlık', detail: 'İsteğe bağlı. Hücrede kpi_adı ve kpi_özelliği yerine görüntülenecek alternatif bir metin dizesi.' },
        },
    },
    CUBEMEMBER: {
        description: 'Küpten bir üye veya bölüt döndürür. Üyenin veya bölütün küpte var olduğunu doğrulamak için kullanılır.',
        abstract: 'Küpten bir üye veya bölüt döndürür. Üyenin veya bölütün küpte var olduğunu doğrulamak için kullanılır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cubemember-function',
            },
        ],
        functionParameter: {
            connection: { name: 'bağlantı', detail: 'Gerekli. Küp bağlantısının adını belirten bir metin dizesi.' },
            memberExpression: { name: 'üye_ifadesi', detail: 'Gerekli. Küpte benzersiz bir üyeye karşılık gelen çok boyutlu ifade (MDX) metin dizesi. Alternatif olarak üye_ifadesi, hücre aralığı veya dizi sabiti olarak belirtilen bir bölüt olabilir.' },
            caption: { name: 'başlık', detail: 'İsteğe bağlı. Tanımlanmışsa küpteki başlık yerine hücrede görüntülenecek bir metin dizesi. Bir bölüt döndürüldüğünde, bölütteki son üyenin başlığı kullanılır.' },
        },
    },
    CUBEMEMBERPROPERTY: {
        description: "Excel'deki Küp işlevlerinden biri olan CUBEMEMBERPROPERTY işlevi, küpten bir üye özelliğinin değerini döndürür. Küpte bir üye adının var olduğunu doğrulamak ve bu üye için belirtilen özelliği döndürmek amacıyla kullanılır.",
        abstract: "Excel'deki Küp işlevlerinden biri olan CUBEMEMBERPROPERTY işlevi, küpten bir üye özelliğinin değerini döndürür. Küpte bir üye adının var olduğunu doğrulamak ve bu üye için belirtilen özelliği döndürmek amacıyla kullanılır.",
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cubememberproperty-function',
            },
        ],
        functionParameter: {
            connection: { name: 'bağlantı', detail: 'Gerekli. Küp bağlantısının adını belirten bir metin dizesi.' },
            memberExpression: { name: 'üye_ifadesi', detail: 'Gerekli. Küp içindeki bir üyenin çok boyutlu ifadesini (MDX) içeren bir metin dizesi.' },
            property: { name: 'özellik', detail: 'Gerekli. Döndürülen özelliğin adını belirten bir metin dizesi veya özelliğin adını içeren bir hücre başvurusu.' },
        },
    },
    CUBERANKEDMEMBER: {
        description: "Bir kümedeki n'inci veya dereceli üyeyi döndürür. En başarılı satış temsilcisi veya en iyi 10 öğrenci gibi bir kümedeki bir veya daha fazla öğeyi döndürmek için kullanılır.",
        abstract: "Bir kümedeki n'inci veya dereceli üyeyi döndürür. En başarılı satış temsilcisi veya en iyi 10 öğrenci gibi bir kümedeki bir veya daha fazla öğeyi döndürmek için kullanılır.",
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cuberankedmember-function',
            },
        ],
        functionParameter: {
            connection: { name: 'bağlantı', detail: 'Gerekli. Küp bağlantısının adını belirten bir metin dizesi.' },
            setExpression: { name: 'küme_ifadesi', detail: 'Gerekli. "{[Item1].children}" gibi bir küme ifadesi metin dizesi. küme_ifadesi ayrıca CUBESET işlevi veya CUBESET işlevini içeren bir hücre başvurusu olabilir.' },
            rank: { name: 'derece', detail: "Gerekli. Döndürülecek en üst değeri belirten bir tam sayı değeri. derece 1 ise en üst değeri, derece 2 ise ikinci en üst değeri döndürür ve bu şekilde devam eder. İlk 5 değeri döndürmek için CUBERANKEDMEMBER işlevini her seferinde 1'den 5'e kadar farklı bir derece belirterek beş kez kullanın." },
            caption: { name: 'başlık', detail: 'İsteğe bağlı. Tanımlanmışsa küpteki başlık yerine hücrede görüntülenecek bir metin dizesi.' },
        },
    },
    CUBESET: {
        description: "Sunucudaki küpe bir küme ifadesi göndererek hesaplanmış bir üye veya bölüt kümesi tanımlar; sunucu kümeyi oluşturur ve ardından bu kümeyi Microsoft Excel'e döndürür.",
        abstract: "Sunucudaki küpe bir küme ifadesi göndererek hesaplanmış bir üye veya bölüt kümesi tanımlar; sunucu kümeyi oluşturur ve ardından bu kümeyi Microsoft Excel'e döndürür.",
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cubeset-function',
            },
        ],
        functionParameter: {
            connection: { name: 'bağlantı', detail: 'Gerekli. Küp bağlantısının adını belirten bir metin dizesi.' },
            setExpression: { name: 'küme_ifadesi', detail: 'Gerekli. Bir üye veya bölüt kümesi oluşturan küme ifadesi metin dizesi. küme_ifadesi ayrıca kümeye dahil edilen bir veya daha fazla üye, bölüt ya da küme içeren bir Excel aralığına yapılan hücre başvurusu olabilir.' },
            caption: { name: 'başlık', detail: 'İsteğe bağlı. Tanımlanmışsa küpteki başlık yerine hücrede görüntülenecek bir metin dizesi.' },
            sortOrder: { name: 'sıralama_düzeni', detail: 'İsteğe bağlı. Uygulanacaksa gerçekleştirilecek sıralama türü.' },
            sortBy: { name: 'sıralama_ölçütü', detail: 'İsteğe bağlı. Sıralamanın yapılacağı değeri belirten bir metin dizesi. Örneğin en yüksek satışa sahip şehri almak için küme_ifadesi bir şehir kümesi, sıralama_ölçütü ise satış ölçüsü olur. Veya en yüksek nüfusa sahip şehri almak için küme_ifadesi bir şehir kümesi, sıralama_ölçütü ise nüfus ölçüsü olur. sıralama_düzeni bir sıralama_ölçütü gerektiriyorsa ve sıralama_ölçütü atlanmışsa CUBESET işlevi #VALUE! hata değerini döndürür.' },
        },
    },
    CUBESETCOUNT: {
        description: 'Kümedeki öğelerin sayısını döndürür.',
        abstract: 'Kümedeki öğelerin sayısını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cubesetcount-function',
            },
        ],
        functionParameter: {
            set: { name: 'küme', detail: 'Gerekli. CUBESET işlevi tarafından tanımlanan bir kümeye karşılık gelen Microsoft Excel ifadesi metin dizesi. küme ayrıca CUBESET işlevi veya CUBESET işlevini içeren bir hücre başvurusu olabilir.' },
        },
    },
    CUBEVALUE: {
        description: 'Küpten derlenmiş bir değer döndürür.',
        abstract: 'Küpten derlenmiş bir değer döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cubevalue-function',
            },
        ],
        functionParameter: {
            connection: { name: 'bağlantı', detail: 'Gerekli. Küp bağlantısının adını belirten bir metin dizesi.' },
            memberExpression: { name: 'üye_ifadesi', detail: 'İsteğe bağlı. Küp içindeki bir üye veya bölüte karşılık gelen çok boyutlu ifade (MDX) metin dizesi. Alternatif olarak üye_ifadesi, CUBESET işleviyle tanımlanmış bir küme olabilir. Derlenmiş değerin döndürüleceği küp bölümünü tanımlamak için üye_ifadesi bağımsız değişkenini bir dilimleyici olarak kullanın. üye_ifadesi içinde herhangi bir ölçü belirtilmezse o küp için varsayılan ölçü kullanılır.' },
        },
    },
};

export default locale;
