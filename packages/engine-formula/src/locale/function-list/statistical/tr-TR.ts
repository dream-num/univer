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
    AVEDEV: {
        description: 'Veri noktalarının kendi ortalamalarından olan mutlak sapmalarının ortalamasını verir.',
        abstract: 'Veri noktalarının kendi ortalamalarından olan mutlak sapmalarının ortalamasını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/avedev-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Ortalamasını bulmak istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Ortalamasını bulmak istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    AVERAGE: {
        description: 'Bağımsız değişkenlerin ortalamasını (aritmetik ortalama) verir.',
        abstract: 'Bağımsız değişkenlerinin ortalamasını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/average-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Ortalamasını bulmak istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Ortalamasını bulmak istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    AVERAGE_WEIGHTED: {
        description: 'AVERAGE.WEIGHTED işlevi, değerler ve karşılık gelen ağırlıklar verildiğinde bir değerler kümesinin ağırlıklı ortalamasını bulur.',
        abstract: 'AVERAGE.WEIGHTED işlevi, değerler ve karşılık gelen ağırlıklar verildiğinde bir değerler kümesinin ağırlıklı ortalamasını bulur.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/9084098?hl=tr',
            },
        ],
        functionParameter: {
            values: { name: 'değerler', detail: 'Ortalaması alınacak değerler. Bir hücre aralığına başvurabilir veya doğrudan değerlerin kendisini içerebilir.' },
            weights: { name: 'ağırlıklar', detail: 'Uygulanacak karşılık gelen ağırlıklar listesi. Bir hücre aralığına başvurabilir veya doğrudan ağırlıkların kendisini içerebilir. Ağırlıklar negatif olamaz, ancak sıfır olabilir. Ağırlıklardan en az biri pozitif olmalıdır. Hücre aralığı kullanılıyorsa bu aralık, değerler aralığıyla aynı satır ve sütun sayısına sahip olmalıdır.' },
            additionalValues: { name: 'ek_değerler', detail: 'Ortalaması alınacak ek değerler. Ek değerler isteğe bağlıdır.' },
            additionalWeights: { name: 'ek_ağırlıklar', detail: 'Uygulanacak ek ağırlıklar. Ek ağırlıklar isteğe bağlıdır, ancak her ek_değerler bağımsız değişkeninden hemen sonra tam olarak bir ek_ağırlıklar gelmelidir.' },
        },
    },
    AVERAGEA: {
        description: 'Bağımsız değişkenlerinin ortalamasını verir (sayılar, metin ve mantıksal değerler dahil).',
        abstract: 'Bağımsız değişkenlerinin ortalamasını verir (sayılar, metin ve mantıksal değerler dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/averagea-function',
            },
        ],
        functionParameter: {
            value1: { name: 'değer1', detail: 'Ortalamasını bulmak istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            value2: { name: 'değer2', detail: 'Ortalamasını bulmak istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    AVERAGEIF: {
        description: 'Bir aralıktaki belirli bir ölçütü karşılayan tüm hücrelerin ortalamasını (aritmetik ortalama) verir.',
        abstract: 'Bir aralıktaki belirli bir ölçütü karşılayan tüm hücrelerin ortalamasını (aritmetik ortalama) verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/averageif-function',
            },
        ],
        functionParameter: {
            range: { name: 'aralık', detail: 'Ortalaması alınacak bir veya daha fazla hücre (sayılar veya sayı içeren adlar, diziler ya da başvurular dahil).' },
            criteria: { name: 'ölçüt', detail: 'Hangi hücrelerin ortalamasının alınacağını tanımlayan sayı, ifade, hücre başvurusu veya metin biçimindeki ölçüt. Örneğin ölçüt 32, "32", ">32", "elma" veya B4 şeklinde ifade edilebilir.' },
            averageRange: { name: 'aralık_ortalaması', detail: 'Ortalaması alınacak asıl hücre kümesi. Atlanırsa aralık kullanılır.' },
        },
    },
    AVERAGEIFS: {
        description: 'Birden çok ölçütü karşılayan tüm hücrelerin ortalamasını (aritmetik ortalama) verir.',
        abstract: 'Birden çok ölçütü karşılayan tüm hücrelerin ortalamasını (aritmetik ortalama) verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/averageifs-function',
            },
        ],
        functionParameter: {
            averageRange: { name: 'aralık_ortalaması', detail: 'Ortalaması alınacak bir veya daha fazla hücre (sayılar veya sayı içeren adlar, diziler ya da başvurular dahil).' },
            criteriaRange1: { name: 'ölçüt_aralığı1', detail: 'Ölçütle değerlendirilecek hücre kümesidir.' },
            criteria1: { name: 'ölçüt1', detail: 'Ortalaması hesaplanacak hücreleri tanımlamak için kullanılır. Örneğin ölçüt 32, "32", ">32", "elma" veya B4 şeklinde ifade edilebilir.' },
            criteriaRange2: { name: 'ölçüt_aralığı2', detail: 'Ek aralıklar. En fazla 127 aralık girebilirsiniz.' },
            criteria2: { name: 'ölçüt2', detail: 'İlişkili ek ölçütler. En fazla 127 ölçüt girebilirsiniz.' },
        },
    },
    BETA_DIST: {
        description: 'Beta kümülatif dağılım işlevini verir.',
        abstract: 'Beta kümülatif dağılım işlevini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/beta-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'İşlevin değerlendirileceği A ile B arasındaki değer.' },
            alpha: { name: 'alfa', detail: 'Dağılımın bir parametresi.' },
            beta: { name: 'beta', detail: 'Dağılımın bir parametresi.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise BETA.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
            A: { name: 'A', detail: 'x aralığının alt sınırı.' },
            B: { name: 'B', detail: 'x aralığının üst sınırı.' },
        },
    },
    BETA_INV: {
        description: 'Belirtilen bir beta dağılımı için kümülatif dağılım işlevinin tersini verir.',
        abstract: 'Belirtilen bir beta dağılımı için kümülatif dağılım işlevinin tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/beta-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Beta dağılımıyla ilişkili bir olasılık.' },
            alpha: { name: 'alfa', detail: 'Dağılımın bir parametresi.' },
            beta: { name: 'beta', detail: 'Dağılımın bir parametresi.' },
            A: { name: 'A', detail: 'x aralığının alt sınırı.' },
            B: { name: 'B', detail: 'x aralığının üst sınırı.' },
        },
    },
    BINOM_DIST: {
        description: 'Tek terimli binom dağılımı olasılığını verir.',
        abstract: 'Tek terimli binom dağılımı olasılığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/binom-dist-function',
            },
        ],
        functionParameter: {
            numberS: { name: 'başarı_sayısı', detail: 'Denemelerdeki başarı sayısı.' },
            trials: { name: 'denemeler', detail: 'Bağımsız denemelerin sayısı.' },
            probabilityS: { name: 'başarı_olasılığı', detail: 'Her denemedeki başarı olasılığı.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise BINOM.DIST kümülatif dağılım işlevini; FALSE ise olasılık kütle işlevini verir.' },
        },
    },
    BINOM_DIST_RANGE: {
        description: 'Binom dağılımını kullanarak bir deneme sonucunun olasılığını döndürür.',
        abstract: 'Binom dağılımını kullanarak bir deneme sonucunun olasılığını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/binom-dist-range-function',
            },
        ],
        functionParameter: {
            trials: { name: 'denemeler', detail: 'Bağımsız denemelerin sayısı.' },
            probabilityS: { name: 'başarı_olasılığı', detail: 'Her denemedeki başarı olasılığı.' },
            numberS: { name: 'başarı_sayısı', detail: 'Denemelerdeki başarı sayısı.' },
            numberS2: { name: 'başarı_sayısı2', detail: 'Sağlanırsa, başarılı denemelerin sayısının başarı_sayısı ile başarı_sayısı2 arasında olma olasılığını döndürür.' },
        },
    },
    BINOM_INV: {
        description: 'Kümülatif binom dağılımının bir ölçüt değerinden büyük veya ona eşit olduğu en küçük değeri verir.',
        abstract: 'Kümülatif binom dağılımının bir ölçüt değerinden büyük veya ona eşit olduğu en küçük değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/binom-inv-function',
            },
        ],
        functionParameter: {
            trials: { name: 'denemeler', detail: 'Bernoulli denemelerinin sayısı.' },
            probabilityS: { name: 'başarı_olasılığı', detail: 'Her denemedeki başarı olasılığı.' },
            alpha: { name: 'alfa', detail: 'Ölçüt değeri.' },
        },
    },
    CHISQ_DIST: {
        description: 'Kikare dağılımının sol kuyruklu olasılığını verir.',
        abstract: 'Kikare dağılımının sol kuyruklu olasılığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/chisq-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımı değerlendirmek istediğiniz değer.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Serbestlik derecesi sayısı.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise CHISQ.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    CHISQ_DIST_RT: {
        description: 'Kikare dağılımının sağ kuyruklu olasılığını verir.',
        abstract: 'Kikare dağılımının sağ kuyruklu olasılığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/chisq-dist-rt-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımı değerlendirmek istediğiniz değer.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Serbestlik derecesi sayısı.' },
        },
    },
    CHISQ_INV: {
        description: 'Kikare dağılımının sol kuyruklu olasılığının tersini verir.',
        abstract: 'Kikare dağılımının sol kuyruklu olasılığının tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/chisq-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Kikare dağılımıyla ilişkili bir olasılık.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Serbestlik derecesi sayısı.' },
        },
    },
    CHISQ_INV_RT: {
        description: 'Kikare dağılımının sağ kuyruklu olasılığının tersini verir.',
        abstract: 'Kikare dağılımının sağ kuyruklu olasılığının tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/chisq-inv-rt-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Kikare dağılımıyla ilişkili bir olasılık.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Serbestlik derecesi sayısı.' },
        },
    },
    CHISQ_TEST: {
        description: 'Bağımsızlık sınamasını verir.',
        abstract: 'Bağımsızlık sınamasını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/chisq-test-function',
            },
        ],
        functionParameter: {
            actualRange: { name: 'gerçek_aralık', detail: 'Beklenen değerlere karşı sınanacak gözlemleri içeren veri aralığı.' },
            expectedRange: { name: 'beklenen_aralık', detail: 'Satır toplamları ile sütun toplamları çarpımının genel toplama oranını içeren veri aralığı.' },
        },
    },
    CONFIDENCE_NORM: {
        description: 'Normal dağılım kullanarak bir popülasyon ortalaması için güven aralığını verir.',
        abstract: 'Normal dağılım kullanarak bir popülasyon ortalaması için güven aralığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/confidence-norm-function',
            },
        ],
        functionParameter: {
            alpha: { name: 'alfa', detail: 'Güven düzeyini hesaplamak için kullanılan anlamlılık düzeyi. Güven düzeyi 100*(1 - alfa)% değerine eşittir; yani 0,05 değerindeki bir alfa %95 güven düzeyini gösterir.' },
            standardDev: { name: 'standart_sapma', detail: 'Veri aralığının bilindiği varsayılan popülasyon standart sapması.' },
            size: { name: 'boyut', detail: 'Örnek boyutu.' },
        },
    },
    CONFIDENCE_T: {
        description: 'Student t dağılımı kullanarak bir popülasyon ortalaması için güven aralığını verir.',
        abstract: 'Student t dağılımı kullanarak bir popülasyon ortalaması için güven aralığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/confidence-t-function',
            },
        ],
        functionParameter: {
            alpha: { name: 'alfa', detail: 'Güven düzeyini hesaplamak için kullanılan anlamlılık düzeyi. Güven düzeyi 100*(1 - alfa)% değerine eşittir; yani 0,05 değerindeki bir alfa %95 güven düzeyini gösterir.' },
            standardDev: { name: 'standart_sapma', detail: 'Veri aralığının bilindiği varsayılan popülasyon standart sapması.' },
            size: { name: 'boyut', detail: 'Örnek boyutu.' },
        },
    },
    CORREL: {
        description: 'İki veri kümesi arasındaki korelasyon katsayısını verir.',
        abstract: 'İki veri kümesi arasındaki korelasyon katsayısını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/correl-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'İlk hücre değerleri aralığı.' },
            array2: { name: 'dizi2', detail: 'İkinci hücre değerleri aralığı.' },
        },
    },
    COUNT: {
        description: 'Sayı içeren hücrelerin sayısını ve bağımsız değişkenler listesindeki sayıları sayar.',
        abstract: 'Bağımsız değişkenler listesinde kaç tane sayı olduğunu sayar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/count-function',
            },
        ],
        functionParameter: {
            value1: { name: 'değer1', detail: 'İçindeki sayıları saymak istediğiniz ilk öğe, hücre başvurusu veya aralık.' },
            value2: { name: 'değer2', detail: 'İçindeki sayıları saymak istediğiniz en fazla 255 ek öğe, hücre başvurusu veya aralık.' },
        },
    },
    COUNTA: {
        description: 'Hata değerleri ve boş metin ("") dahil her türlü bilgiyi içeren hücreleri sayar. Mantıksal değerleri, metni veya hata değerlerini saymanız gerekmiyorsa COUNT işlevini kullanın.',
        abstract: 'Bağımsız değişkenler listesinde kaç tane değer olduğunu sayar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/counta-function',
            },
        ],
        functionParameter: {
            value1: { name: 'değer1', detail: 'Boş olmayan değerleri saymak istediğiniz ilk bağımsız değişken, hücre başvurusu veya aralık.' },
            value2: { name: 'değer2', detail: 'Boş olmayan değerleri saymak istediğiniz en fazla 255 ek bağımsız değişken, hücre başvurusu veya aralık.' },
        },
    },
    COUNTBLANK: {
        description: 'Bir aralıktaki boş hücrelerin sayısını sayar.',
        abstract: 'Bir aralıktaki boş hücrelerin sayısını sayar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/countblank-function',
            },
        ],
        functionParameter: {
            range: { name: 'aralık', detail: 'Boş hücreleri saymak istediğiniz aralık.' },
        },
    },
    COUNTIF: {
        description: 'Bir aralıktaki belirli bir ölçütü karşılayan hücrelerin sayısını sayar.',
        abstract: 'Bir aralıktaki belirli bir ölçütü karşılayan hücrelerin sayısını sayar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/use-the-countif-function-in-microsoft-excel',
            },
        ],
        functionParameter: {
            range: { name: 'aralık', detail: 'Saymak istediğiniz hücre grubu. aralık; sayıları, dizileri, adlandırılmış bir aralığı veya sayı içeren başvuruları barındırabilir. Boş ve metin değerleri yoksayılır.' },
            criteria: { name: 'ölçüt', detail: 'Hangi hücrelerin sayılacağını belirleyen sayı, ifade, hücre başvurusu veya metin dizesi.\nÖrneğin 32 gibi bir sayı, ">32" gibi bir karşılaştırma, B4 gibi bir hücre veya "elma" gibi bir sözcük kullanabilirsiniz.\nCOUNTIF yalnızca tek bir ölçüt kullanır. Birden çok ölçüt kullanmak istiyorsanız COUNTIFS işlevini kullanın.' },
        },
    },
    COUNTIFS: {
        description: 'Bir aralıktaki birden çok ölçütü karşılayan hücrelerin sayısını sayar.',
        abstract: 'Bir aralıktaki birden çok ölçütü karşılayan hücrelerin sayısını sayar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/countifs-function',
            },
        ],
        functionParameter: {
            criteriaRange1: { name: 'ölçüt_aralığı1', detail: 'İlişkili ölçütün değerlendirileceği ilk aralık.' },
            criteria1: { name: 'ölçüt1', detail: 'Hangi hücrelerin sayılacağını tanımlayan sayı, ifade, hücre başvurusu veya metin biçimindeki ölçüt. Örneğin ölçüt 32, ">32", B4, "elma" veya "32" şeklinde ifade edilebilir.' },
            criteriaRange2: { name: 'ölçüt_aralığı2', detail: 'Ek aralıklar. En fazla 127 aralık girebilirsiniz.' },
            criteria2: { name: 'ölçüt2', detail: 'İlişkili ek ölçütler. En fazla 127 ölçüt girebilirsiniz.' },
        },
    },
    COVARIANCE_P: {
        description: 'İki veri kümesindeki her veri noktası çifti için sapmaların çarpımlarının ortalaması olan popülasyon kovaryansını verir.',
        abstract: 'Popülasyon kovaryansını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/covariance-p-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'İlk hücre değerleri aralığı.' },
            array2: { name: 'dizi2', detail: 'İkinci hücre değerleri aralığı.' },
        },
    },
    COVARIANCE_S: {
        description: 'İki veri kümesindeki her veri noktası çifti için sapmaların çarpımlarının ortalaması olan örnek kovaryansını verir.',
        abstract: 'Örnek kovaryansını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/covariance-s-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'İlk hücre değerleri aralığı.' },
            array2: { name: 'dizi2', detail: 'İkinci hücre değerleri aralığı.' },
        },
    },
    DEVSQ: {
        description: 'Sapmaların karelerinin toplamını verir.',
        abstract: 'Sapmaların karelerinin toplamını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/devsq-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Sapmaların kareleri toplamını hesaplamak istediğiniz ilk bağımsız değişken.' },
            number2: { name: 'sayı2', detail: 'Sapmaların kareleri toplamını hesaplamak istediğiniz 2 ile 255 arasındaki bağımsız değişkenler.' },
        },
    },
    EXPON_DIST: {
        description: 'Üstel dağılımı verir.',
        abstract: 'Üstel dağılımı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/expon-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımı değerlendirmek istediğiniz değer.' },
            lambda: { name: 'lambda', detail: 'Parametre değeri.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise EXPON.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    F_DIST: {
        description: 'F olasılık dağılımını verir.',
        abstract: 'F olasılık dağılımını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/f-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'İşlevin değerlendirileceği değer.' },
            degFreedom1: { name: 'serb_derecesi1', detail: 'Pay serbestlik derecesi.' },
            degFreedom2: { name: 'serb_derecesi2', detail: 'Payda serbestlik derecesi.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise F.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    F_DIST_RT: {
        description: '(Sağ kuyruklu) F olasılık dağılımını verir.',
        abstract: '(Sağ kuyruklu) F olasılık dağılımını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/f-dist-rt-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'İşlevin değerlendirileceği değer.' },
            degFreedom1: { name: 'serb_derecesi1', detail: 'Pay serbestlik derecesi.' },
            degFreedom2: { name: 'serb_derecesi2', detail: 'Payda serbestlik derecesi.' },
        },
    },
    F_INV: {
        description: 'F olasılık dağılımının tersini verir.',
        abstract: 'F olasılık dağılımının tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/f-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'F kümülatif dağılımıyla ilişkili bir olasılık.' },
            degFreedom1: { name: 'serb_derecesi1', detail: 'Pay serbestlik derecesi.' },
            degFreedom2: { name: 'serb_derecesi2', detail: 'Payda serbestlik derecesi.' },
        },
    },
    F_INV_RT: {
        description: '(Sağ kuyruklu) F olasılık dağılımının tersini verir.',
        abstract: '(Sağ kuyruklu) F olasılık dağılımının tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/f-inv-rt-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'F kümülatif dağılımıyla ilişkili bir olasılık.' },
            degFreedom1: { name: 'serb_derecesi1', detail: 'Pay serbestlik derecesi.' },
            degFreedom2: { name: 'serb_derecesi2', detail: 'Payda serbestlik derecesi.' },
        },
    },
    F_TEST: {
        description: 'Bir F-testi sonucunu verir.',
        abstract: 'Bir F-testi sonucunu verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/f-test-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'İlk veri dizisi veya aralığı.' },
            array2: { name: 'dizi2', detail: 'İkinci veri dizisi veya aralığı.' },
        },
    },
    FISHER: {
        description: 'Fisher dönüşümünü verir.',
        abstract: 'Fisher dönüşümünü verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/fisher-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dönüşümünü istediğiniz sayısal değer.' },
        },
    },
    FISHERINV: {
        description: 'Fisher dönüşümünün tersini verir.',
        abstract: 'Fisher dönüşümünün tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/fisherinv-function',
            },
        ],
        functionParameter: {
            y: { name: 'y', detail: 'Dönüşümün tersini gerçekleştirmek istediğiniz değer.' },
        },
    },
    FORECAST: {
        description: 'Doğrusal bir eğilim boyunca bir değer verir.',
        abstract: 'Doğrusal bir eğilim boyunca bir değer verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/forecast-and-forecast-linear-functions',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Değer tahmin etmek istediğiniz veri noktası.' },
            knownYs: { name: "bilinen_y'ler", detail: 'Bağımlı veri dizisi veya aralığı.' },
            knownXs: { name: "bilinen_x'ler", detail: 'Bağımsız veri dizisi veya aralığı.' },
        },
    },
    FORECAST_ETS: {
        description: 'Üstel Düzeltme (ETS) algoritmasının AAA sürümünü kullanarak mevcut (geçmiş) değerlere dayalı gelecekteki bir değeri verir.',
        abstract: 'Üstel Düzeltme (ETS) algoritmasının AAA sürümünü kullanarak mevcut (geçmiş) değerlere dayalı gelecekteki bir değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/forecast-ets-function',
            },
        ],
        functionParameter: {
            targetDate: { name: 'hedef_tarih', detail: 'Değer tahmin etmek istediğiniz veri noktası.' },
            values: { name: 'değerler', detail: 'Sonraki noktalarını tahmin etmek istediğiniz geçmiş değerler.' },
            timeline: { name: 'zaman_çizelgesi', detail: 'Sabit adımlı sayısal tarih veya saatlerden oluşan bağımsız aralık veya dizi.' },
            seasonality: { name: 'mevsimsellik', detail: 'İsteğe bağlı. Mevsimsel uzunluk. Otomatik algılama için 1 (varsayılan) veya mevsimsellik olmaması için 0 kullanın.' },
            dataCompletion: { name: 'veri_tamamlama', detail: 'İsteğe bağlı. Eksik noktaların nasıl işleneceğini belirtir. Enterpolasyon için 1 (varsayılan) veya sıfır olarak değerlendirmek için 0 kullanın.' },
            aggregation: { name: 'toplama', detail: 'İsteğe bağlı. Yinelenen zaman damgalarının nasıl toplanacağını belirten 1 ile 7 arasında bir değer.' },
        },
    },
    FORECAST_ETS_CONFINT: {
        description: 'Belirtilen hedef tarihteki tahmin değeri için bir güven aralığını verir.',
        abstract: 'Belirtilen hedef tarihteki tahmin değeri için bir güven aralığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/forecast-ets-confint-function',
            },
        ],
        functionParameter: {
            targetDate: { name: 'hedef_tarih', detail: 'Güven aralığı istediğiniz veri noktası.' },
            values: { name: 'değerler', detail: 'Tahmin için kullanılan geçmiş değerler.' },
            timeline: { name: 'zaman_çizelgesi', detail: 'Sabit adımlı sayısal tarih veya saatlerden oluşan bağımsız aralık veya dizi.' },
            confidenceLevel: { name: 'güven_düzeyi', detail: "İsteğe bağlı. Güven düzeyi için 0 ile 1 arasında bir sayı. Varsayılan değer 0,95'tir." },
            seasonality: { name: 'mevsimsellik', detail: 'İsteğe bağlı. Mevsimsel uzunluk. Otomatik algılama için 1 (varsayılan) veya mevsimsellik olmaması için 0 kullanın.' },
            dataCompletion: { name: 'veri_tamamlama', detail: 'İsteğe bağlı. Eksik noktaların nasıl işleneceğini belirtir. Enterpolasyon için 1 (varsayılan) veya sıfır olarak değerlendirmek için 0 kullanın.' },
            aggregation: { name: 'toplama', detail: 'İsteğe bağlı. Yinelenen zaman damgalarının nasıl toplanacağını belirten 1 ile 7 arasında bir değer.' },
        },
    },
    FORECAST_ETS_SEASONALITY: {
        description: 'Belirtilen zaman serisi için Excel tarafından algılanan yinelenen desenin uzunluğunu verir.',
        abstract: 'Belirtilen zaman serisi için Excel tarafından algılanan yinelenen desenin uzunluğunu verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/forecast-ets-seasonality-function',
            },
        ],
        functionParameter: {
            values: { name: 'değerler', detail: 'Mevsimselliğini algılamak istediğiniz geçmiş değerler.' },
            timeline: { name: 'zaman_çizelgesi', detail: 'Sabit adımlı sayısal tarih veya saatlerden oluşan bağımsız aralık veya dizi.' },
            dataCompletion: { name: 'veri_tamamlama', detail: 'İsteğe bağlı. Eksik noktaların nasıl işleneceğini belirtir. Enterpolasyon için 1 (varsayılan) veya sıfır olarak değerlendirmek için 0 kullanın.' },
            aggregation: { name: 'toplama', detail: 'İsteğe bağlı. Yinelenen zaman damgalarının nasıl toplanacağını belirten 1 ile 7 arasında bir değer.' },
        },
    },
    FORECAST_ETS_STAT: {
        description: 'Zaman serisi tahmininin sonucu olarak istatistiksel bir değer verir.',
        abstract: 'Zaman serisi tahmininin sonucu olarak istatistiksel bir değer verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/forecast-ets-stat-function',
            },
        ],
        functionParameter: {
            values: { name: 'değerler', detail: 'Tahmin için kullanılan geçmiş değerler.' },
            timeline: { name: 'zaman_çizelgesi', detail: 'Sabit adımlı sayısal tarih veya saatlerden oluşan bağımsız aralık veya dizi.' },
            statisticType: { name: 'istatistik_türü', detail: 'Hangi tahmin istatistiğinin döndürüleceğini belirten 1 ile 8 arasında bir değer.' },
            seasonality: { name: 'mevsimsellik', detail: 'İsteğe bağlı. Mevsimsel uzunluk. Otomatik algılama için 1 (varsayılan) veya mevsimsellik olmaması için 0 kullanın.' },
            dataCompletion: { name: 'veri_tamamlama', detail: 'İsteğe bağlı. Eksik noktaların nasıl işleneceğini belirtir. Enterpolasyon için 1 (varsayılan) veya sıfır olarak değerlendirmek için 0 kullanın.' },
            aggregation: { name: 'toplama', detail: 'İsteğe bağlı. Yinelenen zaman damgalarının nasıl toplanacağını belirten 1 ile 7 arasında bir değer.' },
        },
    },
    FORECAST_LINEAR: {
        description: 'Mevcut değerlere dayalı gelecekteki bir değeri verir.',
        abstract: 'Mevcut değerlere dayalı gelecekteki bir değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/forecast-and-forecast-linear-functions',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Değer tahmin etmek istediğiniz veri noktası.' },
            knownYs: { name: "bilinen_y'ler", detail: 'Bağımlı veri dizisi veya aralığı.' },
            knownXs: { name: "bilinen_x'ler", detail: 'Bağımsız veri dizisi veya aralığı.' },
        },
    },
    FREQUENCY: {
        description: 'Bir sıklık dağılımını dikey dizi olarak verir.',
        abstract: 'Bir sıklık dağılımını dikey dizi olarak verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/frequency-function',
            },
        ],
        functionParameter: {
            dataArray: { name: 'veri_dizisi', detail: 'Sıklıklarını saymak istediğiniz bir değerler kümesi dizisi veya başvurusu. veri_dizisi hiçbir değer içermiyorsa FREQUENCY sıfırlardan oluşan bir dizi verir.' },
            binsArray: { name: 'bölme_dizisi', detail: 'veri_dizisi içindeki değerleri gruplamak istediğiniz aralıklar dizisi veya başvurusu. bölme_dizisi hiçbir değer içermiyorsa FREQUENCY, veri_dizisi içindeki öğelerin sayısını verir.' },
        },
    },
    GAMMA: {
        description: 'Gama işlevi değerini verir.',
        abstract: 'Gama işlevi değerini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gamma-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Gama işlevinin giriş değeri.' },
        },
    },
    GAMMA_DIST: {
        description: 'Gama dağılımını verir.',
        abstract: 'Gama dağılımını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gamma-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımını istediğiniz değer.' },
            alpha: { name: 'alfa', detail: 'Dağılımın bir parametresi.' },
            beta: { name: 'beta', detail: 'Dağılımın bir parametresi.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise GAMMA.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    GAMMA_INV: {
        description: 'Gama kümülatif dağılımının tersini verir.',
        abstract: 'Gama kümülatif dağılımının tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gamma-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Gama dağılımıyla ilişkili bir olasılık.' },
            alpha: { name: 'alfa', detail: 'Dağılımın bir parametresi.' },
            beta: { name: 'beta', detail: 'Dağılımın bir parametresi.' },
        },
    },
    GAMMALN: {
        description: 'Gama işlevinin doğal logaritmasını verir, Γ(x).',
        abstract: 'Gama işlevinin doğal logaritmasını verir, Γ(x).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gammaln-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'GAMMALN işlevini hesaplamak istediğiniz değer.' },
        },
    },
    GAMMALN_PRECISE: {
        description: 'Gama işlevinin doğal logaritmasını verir, Γ(x).',
        abstract: 'Gama işlevinin doğal logaritmasını verir, Γ(x).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gammaln-precise-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'GAMMALN.PRECISE işlevini hesaplamak istediğiniz değer.' },
        },
    },
    GAUSS: {
        description: 'Standart normal kümülatif dağılımdan 0,5 daha azını verir.',
        abstract: 'Standart normal kümülatif dağılımdan 0,5 daha azını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gauss-function',
            },
        ],
        functionParameter: {
            z: { name: 'z', detail: 'Dağılımını istediğiniz değer.' },
        },
    },
    GEOMEAN: {
        description: 'Geometrik ortalamayı verir.',
        abstract: 'Geometrik ortalamayı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/geomean-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Geometrik ortalamasını istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Geometrik ortalamasını istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    GROWTH: {
        description: 'Üstel bir eğilim boyunca değerleri verir.',
        abstract: 'Üstel bir eğilim boyunca değerleri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/growth-function',
            },
        ],
        functionParameter: {
            knownYs: { name: "bilinen_y'ler", detail: 'y = b*m^x ilişkisinde zaten bildiğiniz y değerleri kümesi.' },
            knownXs: { name: "bilinen_x'ler", detail: 'y = b*m^x ilişkisinde zaten bildiğiniz x değerleri kümesi.' },
            newXs: { name: "yeni_x'ler", detail: 'GROWTH işlevinin karşılık gelen y değerlerini döndürmesini istediğiniz yeni x değerleridir.' },
            constb: { name: 'sabit', detail: "b sabitinin 1'e eşitlenip eşitlenmeyeceğini belirten mantıksal değer." },
        },
    },
    HARMEAN: {
        description: 'Harmonik ortalamayı verir.',
        abstract: 'Harmonik ortalamayı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/harmean-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Harmonik ortalamasını istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Harmonik ortalamasını istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    HYPGEOM_DIST: {
        description: 'Hipergeometrik dağılımı verir.',
        abstract: 'Hipergeometrik dağılımı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/hypgeom-dist-function',
            },
        ],
        functionParameter: {
            sampleS: { name: 'başarı_örnek', detail: 'Örnek içindeki başarı sayısı.' },
            numberSample: { name: 'örnek_sayısı', detail: 'Örnek boyutu.' },
            populationS: { name: 'başarı_popülasyon', detail: 'Popülasyondaki başarı sayısı.' },
            numberPop: { name: 'pop_sayısı', detail: 'Popülasyon boyutu.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise HYPGEOM.DIST kümülatif dağılım işlevini; FALSE ise olasılık kütle işlevini verir.' },
        },
    },
    INTERCEPT: {
        description: 'Doğrusal regresyon çizgisinin y-eksenini kestiği noktayı verir.',
        abstract: 'Doğrusal regresyon çizgisinin y-eksenini kestiği noktayı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/intercept-function',
            },
        ],
        functionParameter: {
            knownYs: { name: "bilinen_y'ler", detail: 'Bağımlı veri dizisi veya aralığı.' },
            knownXs: { name: "bilinen_x'ler", detail: 'Bağımsız veri dizisi veya aralığı.' },
        },
    },
    KURT: {
        description: 'Bir veri kümesinin basıklığını verir.',
        abstract: 'Bir veri kümesinin basıklığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/kurt-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Basıklığını istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Basıklığını istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    LARGE: {
        description: 'Bir veri kümesindeki k. en büyük değeri verir.',
        abstract: 'Bir veri kümesindeki k. en büyük değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/large-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'k. en büyük değerini belirlemek istediğiniz veri dizisi veya aralığı.' },
            k: { name: 'k', detail: 'Döndürülecek değerin veri dizisi veya hücre aralığındaki (en büyükten başlayarak) konumu.' },
        },
    },
    LINEST: {
        description: 'Doğrusal bir eğilimin parametrelerini verir.',
        abstract: 'Doğrusal bir eğilimin parametrelerini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/linest-function',
            },
        ],
        functionParameter: {
            knownYs: { name: "bilinen_y'ler", detail: 'y = m*x+b ilişkisinde zaten bildiğiniz y değerleri kümesi.' },
            knownXs: { name: "bilinen_x'ler", detail: 'y = m*x+b ilişkisinde zaten bildiğiniz x değerleri kümesi.' },
            constb: { name: 'sabit', detail: "b sabitinin 0'a eşitlenip eşitlenmeyeceğini belirten mantıksal değer." },
            stats: { name: 'istatistik', detail: 'Ek regresyon istatistiklerinin döndürülüp döndürülmeyeceğini belirten mantıksal değer.' },
        },
    },
    LOGEST: {
        description: 'Üstel bir eğilimin parametrelerini verir.',
        abstract: 'Üstel bir eğilimin parametrelerini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/logest-function',
            },
        ],
        functionParameter: {
            knownYs: { name: "bilinen_y'ler", detail: 'y = b*m^x ilişkisinde zaten bildiğiniz y değerleri kümesi.' },
            knownXs: { name: "bilinen_x'ler", detail: 'y = b*m^x ilişkisinde zaten bildiğiniz x değerleri kümesi.' },
            constb: { name: 'sabit', detail: "b sabitinin 1'e eşitlenip eşitlenmeyeceğini belirten mantıksal değer." },
            stats: { name: 'istatistik', detail: 'Ek regresyon istatistiklerinin döndürülüp döndürülmeyeceğini belirten mantıksal değer.' },
        },
    },
    LOGNORM_DIST: {
        description: 'Kümülatif lognormal dağılımı verir.',
        abstract: 'Kümülatif lognormal dağılımı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/lognorm-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımını istediğiniz değer.' },
            mean: { name: 'ortalama', detail: 'Dağılımın aritmetik ortalaması.' },
            standardDev: { name: 'standart_sapma', detail: 'Dağılımın standart sapması.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise LOGNORM.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    LOGNORM_INV: {
        description: 'Lognormal kümülatif dağılımın tersini verir.',
        abstract: 'Lognormal kümülatif dağılımın tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/lognorm-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Lognormal dağılıma karşılık gelen bir olasılık.' },
            mean: { name: 'ortalama', detail: 'Dağılımın aritmetik ortalaması.' },
            standardDev: { name: 'standart_sapma', detail: 'Dağılımın standart sapması.' },
        },
    },
    MARGINOFERROR: {
        description: 'Bu işlev, bir değer aralığından ve bir güven düzeyinden hata payını hesaplar.',
        abstract: 'Bu işlev, bir değer aralığından ve bir güven düzeyinden hata payını hesaplar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/12487850?hl=tr',
            },
        ],
        functionParameter: {
            range: { name: 'aralık', detail: 'Hata payını hesaplamak için kullanılan değer aralığı.' },
            confidence: { name: 'güven_düzeyi', detail: '(0, 1) arasındaki istenen güven düzeyi.' },
        },
    },
    MAX: {
        description: 'Bir değerler kümesindeki en büyük değeri verir.',
        abstract: 'Bağımsız değişkenler listesindeki en büyük değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/max-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'En büyük değerini hesaplamak için ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'En büyük değerini hesaplamak için en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    MAXA: {
        description: 'Bağımsız değişkenler listesindeki en büyük değeri verir (sayılar, metin ve mantıksal değerler dahil).',
        abstract: 'Bağımsız değişkenler listesindeki en büyük değeri verir (sayılar, metin ve mantıksal değerler dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/maxa-function',
            },
        ],
        functionParameter: {
            value1: { name: 'değer1', detail: 'En büyük değerini bulmak istediğiniz ilk bağımsız değişken.' },
            value2: { name: 'değer2', detail: 'En büyük değerini bulmak istediğiniz 2 ile 255 arasındaki bağımsız değişkenler.' },
        },
    },
    MAXIFS: {
        description: 'Belirli bir koşul veya ölçüt kümesi tarafından belirtilen hücreler arasındaki en büyük değeri verir.',
        abstract: 'Belirli bir koşul veya ölçüt kümesi tarafından belirtilen hücreler arasındaki en büyük değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/maxifs-function',
            },
        ],
        functionParameter: {
            maxRange: { name: 'en_büyük_aralık', detail: 'En büyük değerin belirleneceği hücre aralığı.' },
            criteriaRange1: { name: 'ölçüt_aralığı1', detail: 'Ölçütle değerlendirilecek hücre kümesidir.' },
            criteria1: { name: 'ölçüt1', detail: 'Hangi hücrelerin en büyük değer olarak değerlendirileceğini tanımlayan sayı, ifade veya metin biçimindeki ölçüttür.' },
            criteriaRange2: { name: 'ölçüt_aralığı2', detail: 'Ek aralıklar. En fazla 127 aralık girebilirsiniz.' },
            criteria2: { name: 'ölçüt2', detail: 'İlişkili ek ölçütler. En fazla 127 ölçüt girebilirsiniz.' },
        },
    },
    MEDIAN: {
        description: 'Verilen sayıların ortancasını (medyanını) verir.',
        abstract: 'Verilen sayıların ortancasını (medyanını) verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/median-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Ortancasını istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Ortancasını istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    MIN: {
        description: 'Bir değerler kümesindeki en küçük sayıyı verir.',
        abstract: 'Bağımsız değişkenler listesindeki en küçük değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/min-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'En küçük değerini hesaplamak için ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'En küçük değerini hesaplamak için en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    MINA: {
        description: 'Bağımsız değişkenler listesindeki en küçük değeri verir (sayılar, metin ve mantıksal değerler dahil).',
        abstract: 'Bağımsız değişkenler listesindeki en küçük değeri verir (sayılar, metin ve mantıksal değerler dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mina-function',
            },
        ],
        functionParameter: {
            value1: { name: 'değer1', detail: 'En küçük değerini hesaplamak için ilk sayı, hücre başvurusu veya aralık.' },
            value2: { name: 'değer2', detail: 'En küçük değerini hesaplamak için en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    MINIFS: {
        description: 'Belirli bir koşul veya ölçüt kümesi tarafından belirtilen hücreler arasındaki en küçük değeri verir.',
        abstract: 'Belirli bir koşul veya ölçüt kümesi tarafından belirtilen hücreler arasındaki en küçük değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/minifs-function',
            },
        ],
        functionParameter: {
            minRange: { name: 'en_küçük_aralık', detail: 'En küçük değerin belirleneceği asıl hücre aralığı.' },
            criteriaRange1: { name: 'ölçüt_aralığı1', detail: 'Ölçütle değerlendirilecek hücre kümesidir.' },
            criteria1: { name: 'ölçüt1', detail: 'Hangi hücrelerin en küçük değer olarak değerlendirileceğini tanımlayan sayı, ifade veya metin biçimindeki ölçüttür. Aynı ölçüt kümesi MAXIFS, SUMIFS ve AVERAGEIFS işlevleri için de geçerlidir.' },
            criteriaRange2: { name: 'ölçüt_aralığı2', detail: 'Ek aralıklar. En fazla 127 aralık girebilirsiniz.' },
            criteria2: { name: 'ölçüt2', detail: 'İlişkili ek ölçütler. En fazla 127 ölçüt girebilirsiniz.' },
        },
    },
    MODE_MULT: {
        description: 'Bir veri dizisi veya aralığında en sık karşılaşılan veya yinelenen değerlerin dikey dizisini verir.',
        abstract: 'Bir veri dizisi veya aralığında en sık karşılaşılan veya yinelenen değerlerin dikey dizisini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mode-mult-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Modunu hesaplamak istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Modunu hesaplamak istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    MODE_SNGL: {
        description: 'Bir veri kümesinde en sık görülen değeri verir.',
        abstract: 'Bir veri kümesinde en sık görülen değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mode-sngl-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Modunu hesaplamak istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Modunu hesaplamak istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    NEGBINOM_DIST: {
        description: 'Negatif binom dağılımını verir.',
        abstract: 'Negatif binom dağılımını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/negbinom-dist-function',
            },
        ],
        functionParameter: {
            numberF: { name: 'başarısızlık_sayısı', detail: 'Başarısızlık sayısı.' },
            numberS: { name: 'başarı_sayısı', detail: 'Başarı eşik sayısı.' },
            probabilityS: { name: 'başarı_olasılığı', detail: 'Bir başarının olasılığı.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise NEGBINOM.DIST kümülatif dağılım işlevini; FALSE ise olasılık kütle işlevini verir.' },
        },
    },
    NORM_DIST: {
        description: 'Normal kümülatif dağılımı verir.',
        abstract: 'Normal kümülatif dağılımı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/norm-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımını istediğiniz değer.' },
            mean: { name: 'ortalama', detail: 'Dağılımın aritmetik ortalaması.' },
            standardDev: { name: 'standart_sapma', detail: 'Dağılımın standart sapması.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise NORM.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    NORM_INV: {
        description: 'Normal kümülatif dağılımın tersini verir.',
        abstract: 'Normal kümülatif dağılımın tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/norm-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Normal dağılıma karşılık gelen bir olasılık.' },
            mean: { name: 'ortalama', detail: 'Dağılımın aritmetik ortalaması.' },
            standardDev: { name: 'standart_sapma', detail: 'Dağılımın standart sapması.' },
        },
    },
    NORM_S_DIST: {
        description: 'Standart normal kümülatif dağılımı verir.',
        abstract: 'Standart normal kümülatif dağılımı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/norm-s-dist-function',
            },
        ],
        functionParameter: {
            z: { name: 'z', detail: 'Dağılımını istediğiniz değer.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise NORM.S.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    NORM_S_INV: {
        description: 'Standart normal kümülatif dağılımın tersini verir.',
        abstract: 'Standart normal kümülatif dağılımın tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/norm-s-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Normal dağılıma karşılık gelen bir olasılık.' },
        },
    },
    PEARSON: {
        description: 'Pearson çarpım moment korelasyon katsayısını verir.',
        abstract: 'Pearson çarpım moment korelasyon katsayısını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/pearson-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'Bağımlı veri dizisi veya aralığı.' },
            array2: { name: 'dizi2', detail: 'Bağımsız veri dizisi veya aralığı.' },
        },
    },
    PERCENTILE_EXC: {
        description: 'Bir veri kümesindeki değerlerin k. yüzdebirliğini verir (0 ve 1 hariç).',
        abstract: 'Bir veri kümesindeki değerlerin k. yüzdebirliğini verir (0 ve 1 hariç).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/percentile-exc-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Göreli konumu tanımlayan veri dizisi veya aralığı.' },
            k: { name: 'k', detail: '0 ile 1 aralığındaki yüzdebirlik değeri (0 ve 1 hariç).' },
        },
    },
    PERCENTILE_INC: {
        description: 'Bir veri kümesindeki değerlerin k. yüzdebirliğini verir (0 ve 1 dahil).',
        abstract: 'Bir veri kümesindeki değerlerin k. yüzdebirliğini verir (0 ve 1 dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/percentile-inc-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Göreli konumu tanımlayan veri dizisi veya aralığı.' },
            k: { name: 'k', detail: '0 ile 1 aralığındaki yüzdebirlik değeri (0 ve 1 dahil).' },
        },
    },
    PERCENTRANK_EXC: {
        description: 'Bir veri kümesindeki bir değerin yüzde sırasını verir (0 ve 1 hariç).',
        abstract: 'Bir veri kümesindeki bir değerin yüzde sırasını verir (0 ve 1 hariç).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/percentrank-exc-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Göreli konumu tanımlayan veri dizisi veya aralığı.' },
            x: { name: 'x', detail: 'Sırasını öğrenmek istediğiniz değer.' },
            significance: { name: 'anlamlılık', detail: 'Döndürülen yüzde değerinin anlamlı basamak sayısını belirten değer. Atlanırsa PERCENTRANK.EXC üç basamak (0.xxx) kullanır.' },
        },
    },
    PERCENTRANK_INC: {
        description: 'Bir veri kümesindeki bir değerin yüzde sırasını verir (0 ve 1 dahil).',
        abstract: 'Bir veri kümesindeki bir değerin yüzde sırasını verir (0 ve 1 dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/percentrank-inc-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Göreli konumu tanımlayan veri dizisi veya aralığı.' },
            x: { name: 'x', detail: 'Sırasını öğrenmek istediğiniz değer.' },
            significance: { name: 'anlamlılık', detail: 'Döndürülen yüzde değerinin anlamlı basamak sayısını belirten değer. Atlanırsa PERCENTRANK.INC üç basamak (0.xxx) kullanır.' },
        },
    },
    PERMUT: {
        description: 'Belirli sayıda nesne için permütasyon sayısını verir.',
        abstract: 'Belirli sayıda nesne için permütasyon sayısını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/permut-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Öğe sayısı.' },
            numberChosen: { name: 'sayı_seçilen', detail: 'Her permütasyondaki öğe sayısı.' },
        },
    },
    PERMUTATIONA: {
        description: 'Toplam nesnelerden seçilebilecek belirli sayıda nesne için (yinelemeli) permütasyon sayısını verir.',
        abstract: 'Toplam nesnelerden seçilebilecek belirli sayıda nesne için (yinelemeli) permütasyon sayısını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/permutationa-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Öğe sayısı.' },
            numberChosen: { name: 'sayı_seçilen', detail: 'Her permütasyondaki öğe sayısı.' },
        },
    },
    PHI: {
        description: 'Standart normal dağılım için yoğunluk işlevinin değerini verir.',
        abstract: 'Standart normal dağılım için yoğunluk işlevinin değerini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/phi-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Standart normal dağılım yoğunluğunu istediğiniz sayı.' },
        },
    },
    POISSON_DIST: {
        description: 'Poisson dağılımını verir.',
        abstract: 'Poisson dağılımını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/poisson-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımını istediğiniz değer.' },
            mean: { name: 'ortalama', detail: 'Dağılımın aritmetik ortalaması.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise POISSON.DIST kümülatif dağılım işlevini; FALSE ise olasılık kütle işlevini verir.' },
        },
    },
    PROB: {
        description: 'Bir aralıktaki değerlerin iki sınır arasında olma olasılığını verir.',
        abstract: 'Bir aralıktaki değerlerin iki sınır arasında olma olasılığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/prob-function',
            },
        ],
        functionParameter: {
            xRange: { name: 'x_aralığı', detail: 'İlişkili olasılıkları bulunan sayısal x değerleri aralığı.' },
            probRange: { name: 'olasılık_aralığı', detail: 'x_aralığı içindeki değerlerle ilişkili olasılıklar kümesi.' },
            lowerLimit: { name: 'alt_sınır', detail: 'Olasılığını istediğiniz değerin alt sınırı.' },
            upperLimit: { name: 'üst_sınır', detail: 'Olasılığını istediğiniz değerin üst sınırı.' },
        },
    },
    QUARTILE_EXC: {
        description: 'Bir veri kümesinin dörttebirliğini verir (0 ve 1 hariç).',
        abstract: 'Bir veri kümesinin dörttebirliğini verir (0 ve 1 hariç).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/quartile-exc-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Dörttebir değerlerini istediğiniz veri dizisi veya aralığı.' },
            quart: { name: 'dörttebir', detail: 'Döndürülecek dörttebir değeri.' },
        },
    },
    QUARTILE_INC: {
        description: 'Bir veri kümesinin dörttebirliğini verir (0 ve 1 dahil).',
        abstract: 'Bir veri kümesinin dörttebirliğini verir (0 ve 1 dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/quartile-inc-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Dörttebir değerlerini istediğiniz veri dizisi veya aralığı.' },
            quart: { name: 'dörttebir', detail: 'Döndürülecek dörttebir değeri.' },
        },
    },
    RANK_AVG: {
        description: 'Bir sayı listesindeki bir sayının derecesini verir.',
        abstract: 'Bir sayı listesindeki bir sayının derecesini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rank-avg-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Derecesini bulmak istediğiniz sayı.' },
            ref: { name: 'başv', detail: 'Bir sayı listesine yapılan başvuru. başv içindeki sayısal olmayan değerler yoksayılır.' },
            order: { name: 'sıra', detail: 'sayı değerinin nasıl sıralanacağını belirten sayı. sıra 0 (sıfır) ise veya atlanırsa Microsoft Excel, sayı değerini başv azalan düzende sıralanmış bir listeymiş gibi derecelendirir. sıra sıfır olmayan bir değerse Microsoft Excel, sayı değerini başv artan düzende sıralanmış bir listeymiş gibi derecelendirir.' },
        },
    },
    RANK_EQ: {
        description: 'Bir sayı listesindeki bir sayının derecesini verir.',
        abstract: 'Bir sayı listesindeki bir sayının derecesini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rank-eq-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Derecesini bulmak istediğiniz sayı.' },
            ref: { name: 'başv', detail: 'Bir sayı listesine yapılan başvuru. başv içindeki sayısal olmayan değerler yoksayılır.' },
            order: { name: 'sıra', detail: 'sayı değerinin nasıl sıralanacağını belirten sayı. sıra 0 (sıfır) ise veya atlanırsa Microsoft Excel, sayı değerini başv azalan düzende sıralanmış bir listeymiş gibi derecelendirir. sıra sıfır olmayan bir değerse Microsoft Excel, sayı değerini başv artan düzende sıralanmış bir listeymiş gibi derecelendirir.' },
        },
    },
    RSQ: {
        description: 'Pearson çarpım moment korelasyon katsayısının karesini verir.',
        abstract: 'Pearson çarpım moment korelasyon katsayısının karesini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rsq-function',
            },
        ],
        functionParameter: {
            knownYs: { name: "bilinen_y'ler", detail: 'Bağımlı veri dizisi veya aralığı.' },
            knownXs: { name: "bilinen_x'ler", detail: 'Bağımsız veri dizisi veya aralığı.' },
        },
    },
    SKEW: {
        description: 'Bir dağılımın eğriliğini (çarpıklığını) verir.',
        abstract: 'Bir dağılımın eğriliğini (çarpıklığını) verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/skew-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Eğriliğini istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Eğriliğini istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    SKEW_P: {
        description: 'Bir popülasyona dayalı olarak dağılımın eğriliğini (çarpıklığını) verir.',
        abstract: 'Bir popülasyona dayalı olarak dağılımın eğriliğini (çarpıklığını) verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/skew-p-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Eğriliğini istediğiniz ilk sayı, hücre başvurusu veya aralık.' },
            number2: { name: 'sayı2', detail: 'Eğriliğini istediğiniz en fazla 255 ek sayı, hücre başvurusu veya aralık.' },
        },
    },
    SLOPE: {
        description: 'Doğrusal regresyon çizgisinin eğimini verir.',
        abstract: 'Doğrusal regresyon çizgisinin eğimini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/slope-function',
            },
        ],
        functionParameter: {
            knownYs: { name: "bilinen_y'ler", detail: 'Bağımlı veri dizisi veya aralığı.' },
            knownXs: { name: "bilinen_x'ler", detail: 'Bağımsız veri dizisi veya aralığı.' },
        },
    },
    SMALL: {
        description: 'Bir veri kümesindeki k. en küçük değeri verir.',
        abstract: 'Bir veri kümesindeki k. en küçük değeri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/small-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'k. en küçük değerini belirlemek istediğiniz veri dizisi veya aralığı.' },
            k: { name: 'k', detail: 'Döndürülecek değerin veri dizisi veya hücre aralığındaki (en küçükten başlayarak) konumu.' },
        },
    },
    STANDARDIZE: {
        description: 'Normalleştirilmiş bir değer verir.',
        abstract: 'Normalleştirilmiş bir değer verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/standardize-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Normalleştirmek istediğiniz değer.' },
            mean: { name: 'ortalama', detail: 'Dağılımın aritmetik ortalaması.' },
            standardDev: { name: 'standart_sapma', detail: 'Dağılımın standart sapması.' },
        },
    },
    STDEV_P: {
        description: 'Bağımsız değişkenler olarak verilen tüm popülasyona dayalı standart sapmayı hesaplar (mantıksal değerleri ve metni yoksayar).',
        abstract: 'Tüm popülasyona dayalı standart sapmayı hesaplar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/stdev-p-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Bir popülasyona karşılık gelen ilk sayı bağımsız değişkeni.' },
            number2: { name: 'sayı2', detail: 'Bir popülasyona karşılık gelen 2 ile 254 arasındaki sayı bağımsız değişkenleri. Virgülle ayrılmış bağımsız değişkenler yerine tek bir dizi veya dizi başvurusu da kullanabilirsiniz.' },
        },
    },
    STDEV_S: {
        description: 'Bir örneğe dayanarak standart sapmayı tahmin eder (örnekteki mantıksal değerleri ve metni yoksayar).',
        abstract: 'Bir örneğe dayanarak standart sapmayı tahmin eder.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/stdev-s-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Bir popülasyonun örneğine karşılık gelen ilk sayı bağımsız değişkeni. Virgülle ayrılmış bağımsız değişkenler yerine tek bir dizi veya dizi başvurusu da kullanabilirsiniz.' },
            number2: { name: 'sayı2', detail: 'Bir popülasyonun örneğine karşılık gelen 2 ile 254 arasındaki sayı bağımsız değişkenleri. Virgülle ayrılmış bağımsız değişkenler yerine tek bir dizi veya dizi başvurusu da kullanabilirsiniz.' },
        },
    },
    STDEVA: {
        description: 'Bir örneğe dayanarak standart sapmayı tahmin eder (sayılar, metin ve mantıksal değerler dahil).',
        abstract: 'Bir örneğe dayanarak standart sapmayı tahmin eder (sayılar, metin ve mantıksal değerler dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/stdeva-function',
            },
        ],
        functionParameter: {
            value1: { name: 'değer1', detail: 'Bir popülasyonun örneğine karşılık gelen ilk değer bağımsız değişkeni. Virgülle ayrılmış bağımsız değişkenler yerine tek bir dizi veya dizi başvurusu da kullanabilirsiniz.' },
            value2: { name: 'değer2', detail: 'Bir popülasyonun örneğine karşılık gelen 2 ile 254 arasındaki değer bağımsız değişkenleri. Virgülle ayrılmış bağımsız değişkenler yerine tek bir dizi veya dizi başvurusu da kullanabilirsiniz.' },
        },
    },
    STDEVPA: {
        description: 'Bağımsız değişkenler olarak verilen tüm popülasyona dayalı standart sapmayı hesaplar (sayılar, metin ve mantıksal değerler dahil).',
        abstract: 'Tüm popülasyona dayalı standart sapmayı hesaplar (sayılar, metin ve mantıksal değerler dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/stdevpa-function',
            },
        ],
        functionParameter: {
            value1: { name: 'değer1', detail: 'Bir popülasyona karşılık gelen ilk değer bağımsız değişkeni.' },
            value2: { name: 'değer2', detail: 'Bir popülasyona karşılık gelen 2 ile 254 arasındaki değer bağımsız değişkenleri. Virgülle ayrılmış bağımsız değişkenler yerine tek bir dizi veya dizi başvurusu da kullanabilirsiniz.' },
        },
    },
    STEYX: {
        description: 'Regresyondaki her x değeri için tahmin edilen y değerinin standart hatasını verir.',
        abstract: 'Regresyondaki her x değeri için tahmin edilen y değerinin standart hatasını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/steyx-function',
            },
        ],
        functionParameter: {
            knownYs: { name: "bilinen_y'ler", detail: 'Bağımlı veri dizisi veya aralığı.' },
            knownXs: { name: "bilinen_x'ler", detail: 'Bağımsız veri dizisi veya aralığı.' },
        },
    },
    T_DIST: {
        description: 'Student t dağılımının olasılığını verir.',
        abstract: 'Student t dağılımının olasılığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/t-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımın değerlendirileceği sayısal değer.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Serbestlik derecesi sayısını gösteren bir tamsayı.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise T.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    T_DIST_2T: {
        description: 'Student t dağılımının olasılığını verir (iki kuyruklu).',
        abstract: 'Student t dağılımının olasılığını verir (iki kuyruklu).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/t-dist-2t-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımın değerlendirileceği sayısal değer.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Serbestlik derecesi sayısını gösteren bir tamsayı.' },
        },
    },
    T_DIST_RT: {
        description: 'Student t dağılımının olasılığını verir (sağ kuyruklu).',
        abstract: 'Student t dağılımının olasılığını verir (sağ kuyruklu).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/t-dist-rt-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımın değerlendirileceği sayısal değer.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Serbestlik derecesi sayısını gösteren bir tamsayı.' },
        },
    },
    T_INV: {
        description: 'Student t dağılımı olasılığının tersini verir.',
        abstract: 'Student t dağılımı olasılığının tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/t-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Student t dağılımıyla ilişkili olasılık.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Serbestlik derecesi sayısını gösteren bir tamsayı.' },
        },
    },
    T_INV_2T: {
        description: 'Student t dağılımı olasılığının tersini verir (iki kuyruklu).',
        abstract: 'Student t dağılımı olasılığının tersini verir (iki kuyruklu).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/t-inv-2t-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Student t dağılımıyla ilişkili olasılık.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Serbestlik derecesi sayısını gösteren bir tamsayı.' },
        },
    },
    T_TEST: {
        description: 'Student t-testi ile ilişkili olasılığı verir.',
        abstract: 'Student t-testi ile ilişkili olasılığı verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/t-test-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'İlk veri dizisi veya aralığı.' },
            array2: { name: 'dizi2', detail: 'İkinci veri dizisi veya aralığı.' },
            tails: { name: 'kuyruk', detail: 'Dağılım kuyruklarının sayısını belirtir. kuyruk = 1 ise T.TEST tek kuyruklu dağılımı kullanır. kuyruk = 2 ise T.TEST iki kuyruklu dağılımı kullanır.' },
            type: { name: 'tür', detail: 'Gerçekleştirilecek t-testi türü.' },
        },
    },
    TREND: {
        description: 'Doğrusal bir eğilim boyunca değerleri verir.',
        abstract: 'Doğrusal bir eğilim boyunca değerleri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/trend-function',
            },
        ],
        functionParameter: {
            knownYs: { name: "bilinen_y'ler", detail: 'y = m*x+b ilişkisinde zaten bildiğiniz y değerleri kümesi.' },
            knownXs: { name: "bilinen_x'ler", detail: 'y = m*x+b ilişkisinde zaten bildiğiniz x değerleri kümesi.' },
            newXs: { name: "yeni_x'ler", detail: 'TREND işlevinin karşılık gelen y değerlerini döndürmesini istediğiniz yeni x değerleridir.' },
            constb: { name: 'sabit', detail: "b sabitinin 0'a eşitlenip eşitlenmeyeceğini belirten mantıksal değer." },
        },
    },
    TRIMMEAN: {
        description: 'Bir veri kümesinin iç kısmının ortalamasını verir.',
        abstract: 'Bir veri kümesinin iç kısmının ortalamasını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/trimmean-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Kırpılıp ortalaması alınacak değerler dizisi veya aralığı.' },
            percent: { name: 'yüzde', detail: 'Hesaplama dışı bırakılacak veri noktalarının kesirli sayısı.' },
        },
    },
    VAR_P: {
        description: 'Tüm popülasyona dayalı varyansı hesaplar (popülasyondaki mantıksal değerleri ve metni yoksayar).',
        abstract: 'Tüm popülasyona dayalı varyansı hesaplar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/var-p-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Bir popülasyona karşılık gelen ilk sayı bağımsız değişkeni.' },
            number2: { name: 'sayı2', detail: 'Bir popülasyona karşılık gelen 2 ile 254 arasındaki sayı bağımsız değişkenleri.' },
        },
    },
    VAR_S: {
        description: 'Bir örneğe dayanarak varyansı tahmin eder (örnekteki mantıksal değerleri ve metni yoksayar).',
        abstract: 'Bir örneğe dayanarak varyansı tahmin eder.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/var-s-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Bir popülasyonun örneğine karşılık gelen ilk sayı bağımsız değişkeni.' },
            number2: { name: 'sayı2', detail: 'Bir popülasyonun örneğine karşılık gelen 2 ile 254 arasındaki sayı bağımsız değişkenleri.' },
        },
    },
    VARA: {
        description: 'Bir örneğe dayanarak varyansı tahmin eder (sayılar, metin ve mantıksal değerler dahil).',
        abstract: 'Bir örneğe dayanarak varyansı tahmin eder (sayılar, metin ve mantıksal değerler dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/vara-function',
            },
        ],
        functionParameter: {
            value1: { name: 'değer1', detail: 'Bir popülasyonun örneğine karşılık gelen ilk değer bağımsız değişkeni.' },
            value2: { name: 'değer2', detail: 'Bir popülasyonun örneğine karşılık gelen 2 ile 254 arasındaki değer bağımsız değişkenleri.' },
        },
    },
    VARPA: {
        description: 'Tüm popülasyona dayalı varyansı hesaplar (sayılar, metin ve mantıksal değerler dahil).',
        abstract: 'Tüm popülasyona dayalı varyansı hesaplar (sayılar, metin ve mantıksal değerler dahil).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/varpa-function',
            },
        ],
        functionParameter: {
            value1: { name: 'değer1', detail: 'Bir popülasyona karşılık gelen ilk değer bağımsız değişkeni.' },
            value2: { name: 'değer2', detail: 'Bir popülasyona karşılık gelen 2 ile 254 arasındaki değer bağımsız değişkenleri.' },
        },
    },
    WEIBULL_DIST: {
        description: 'Weibull dağılımını verir.',
        abstract: 'Weibull dağılımını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/weibull-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Dağılımını istediğiniz değer.' },
            alpha: { name: 'alfa', detail: 'Dağılımın bir parametresi.' },
            beta: { name: 'beta', detail: 'Dağılımın bir parametresi.' },
            cumulative: { name: 'kümülatif', detail: 'İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise WEIBULL.DIST kümülatif dağılım işlevini; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    Z_TEST: {
        description: 'Bir z-testinin tek kuyruklu olasılık değerini verir.',
        abstract: 'Bir z-testinin tek kuyruklu olasılık değerini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/z-test-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'x değerinin sınanacağı veri dizisi veya aralığı.' },
            x: { name: 'x', detail: 'Sınanacak değer.' },
            sigma: { name: 'sigma', detail: 'Popülasyonun (bilinen) standart sapması. Atlanırsa örnek standart sapması kullanılır.' },
        },
    },
};

export default locale;
