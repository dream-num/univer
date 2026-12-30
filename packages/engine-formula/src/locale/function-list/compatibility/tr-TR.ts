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
    BETADIST: {
        description: 'Kümülatif beta olasılık yoğunluk işlevini verir. Beta dağılımı, insanların günün kaçta kaçını televizyon izleyerek geçirdiği gibi bir şeyin yüzdesindeki örnekler arası değişimi incelemek için yaygın olarak kullanılır.',
        abstract: 'Kümülatif beta olasılık yoğunluk işlevini verir. Beta dağılımı, insanların günün kaçta kaçını televizyon izleyerek geçirdiği gibi bir şeyin yüzdesindeki örnekler arası değişimi incelemek için yaygın olarak kullanılır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/betadist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. İşlevin değerini bulurken kullanılan A ile B arasındaki değer.' },
            alpha: { name: 'alfa', detail: 'Gerekli. Dağılım parametresi.' },
            beta: { name: 'beta', detail: 'Gerekli. Dağılım parametresi.' },
            A: { name: 'A', detail: 'İsteğe bağlı. x aralığı için alt sınır.' },
            B: { name: 'B', detail: 'İsteğe bağlı. x aralığı için üst sınır.' },
        },
    },
    BETAINV: {
        description: 'Belirtilen bir beta dağılımı için kümülatif beta olasılık yoğunluk işlevinin tersini verir. Başka bir deyişle, olasılık = BETADIST(x,...) ise BETAINV(olasılık,...) = x olur. Beta dağılımı, beklenen tamamlanma süresi ve değişkenlik verildiğinde olası tamamlanma sürelerini modellemek için proje planlamasında kullanılabilir.',
        abstract: 'Belirtilen bir beta dağılımı için kümülatif beta olasılık yoğunluk işlevinin tersini verir. Başka bir deyişle, olasılık = BETADIST(x,...) ise BETAINV(olasılık,...) = x olur. Beta dağılımı, beklenen tamamlanma süresi ve değişkenlik verildiğinde olası tamamlanma sürelerini modellemek için proje planlamasında kullanılabilir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/betainv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Gerekli. Beta dağılımıyla ilgili olasılık.' },
            alpha: { name: 'alfa', detail: 'Gerekli. Dağılım parametresi.' },
            beta: { name: 'beta', detail: 'Gerekli. Dağılım parametresi.' },
            A: { name: 'A', detail: 'İsteğe bağlı. x aralığı için alt sınır.' },
            B: { name: 'B', detail: 'İsteğe bağlı. x aralığı için üst sınır.' },
        },
    },
    BINOMDIST: {
        description: 'Tek terimli binom dağılımı olasılığını verir. BINOMDIST işlevini sabit sayıda test veya deneme içeren, herhangi bir denemenin sonucunun yalnızca başarı veya başarısızlık olduğu, denemelerin bağımsız olduğu ve başarı olasılığının deney boyunca sabit kaldığı problemlerde kullanın. Örneğin, BINOMDIST doğacak sonraki üç bebekten ikisinin erkek olma olasılığını hesaplayabilir.',
        abstract: 'Tek terimli binom dağılımı olasılığını verir. BINOMDIST işlevini sabit sayıda test veya deneme içeren, herhangi bir denemenin sonucunun yalnızca başarı veya başarısızlık olduğu, denemelerin bağımsız olduğu ve başarı olasılığının deney boyunca sabit kaldığı problemlerde kullanın. Örneğin, BINOMDIST doğacak sonraki üç bebekten ikisinin erkek olma olasılığını hesaplayabilir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/binomdist-function',
            },
        ],
        functionParameter: {
            numberS: { name: 'başarı_sayısı', detail: 'Gerekli. Denemelerdeki başarı sayısı.' },
            trials: { name: 'denemeler', detail: 'Gerekli. Bağımsız denemeler sayısı.' },
            probabilityS: { name: 'başarı_olasılığı', detail: 'Gerekli. Her denemedeki başarı olasılığı.' },
            cumulative: { name: 'kümülatif', detail: 'Gerekli. İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise BINOMDIST, en fazla başarı_sayısı kadar başarı olması olasılığı olan kümülatif dağılım işlevini verir; FALSE ise tam olarak başarı_sayısı kadar başarı olması olasılığı olan olasılık kütle işlevini verir.' },
        },
    },
    CHIDIST: {
        description: 'Kikare dağılımının sağ kuyruklu olasılığını verir. χ2 dağılımı, bir χ2 testiyle ilişkilidir. Gözlemlenen ve beklenen değerleri karşılaştırmak için χ2 testini kullanın. Örneğin, bir genetik deney sonraki bitki neslinin belirli bir renk kümesi sergileyeceği hipotezini kurabilir. Gözlemlenen sonuçları beklenenlerle karşılaştırarak ilk hipotezinizin geçerli olup olmadığına karar verebilirsiniz.',
        abstract: 'Kikare dağılımının sağ kuyruklu olasılığını verir. χ2 dağılımı, bir χ2 testiyle ilişkilidir. Gözlemlenen ve beklenen değerleri karşılaştırmak için χ2 testini kullanın. Örneğin, bir genetik deney sonraki bitki neslinin belirli bir renk kümesi sergileyeceği hipotezini kurabilir. Gözlemlenen sonuçları beklenenlerle karşılaştırarak ilk hipotezinizin geçerli olup olmadığına karar verebilirsiniz.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/chidist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. Dağılımı hesaplamak istediğiniz değer.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Gerekli. Serbestlik derecesi sayısı.' },
        },
    },
    CHIINV: {
        description: 'Kikare dağılımının sağ kuyruklu olasılığının tersini verir. olasılık = CHIDIST(x,...) ise CHIINV(olasılık,...) = x olur. İlk hipotezinizin geçerli olup olmadığına karar vermek için gözlemlenen sonuçları beklenen sonuçlarla karşılaştırmada bu işlevi kullanın.',
        abstract: 'Kikare dağılımının sağ kuyruklu olasılığının tersini verir. olasılık = CHIDIST(x,...) ise CHIINV(olasılık,...) = x olur. İlk hipotezinizin geçerli olup olmadığına karar vermek için gözlemlenen sonuçları beklenen sonuçlarla karşılaştırmada bu işlevi kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/chiinv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Gerekli. Kikare dağılımı ile ilgili olasılık.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Gerekli. Serbestlik derecesi sayısı.' },
        },
    },
    CHITEST: {
        description: 'Bağımsızlık sınaması sonucunu verir. CHITEST, istatistik ve uygun serbestlik derecesi için kikare (χ2) dağılımından alınan değeri döndürür. Hipotez edilen sonuçların bir deneyle doğrulanıp doğrulanmadığını belirlemek için χ2 testlerini kullanabilirsiniz.',
        abstract: 'Bağımsızlık sınaması sonucunu verir. CHITEST, istatistik ve uygun serbestlik derecesi için kikare (χ2) dağılımından alınan değeri döndürür. Hipotez edilen sonuçların bir deneyle doğrulanıp doğrulanmadığını belirlemek için χ2 testlerini kullanabilirsiniz.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/chitest-function',
            },
        ],
        functionParameter: {
            actualRange: { name: 'etkin_erim', detail: 'Gerekli. Beklenen değerler karşısında sınanacak gözlemleri içeren veri aralığı.' },
            expectedRange: { name: 'beklenen_erim', detail: 'Gerekli. Satır toplamları ile sütun toplamları çarpımının genel toplama oranını içeren veri aralığı.' },
        },
    },
    CONFIDENCE: {
        description: 'Popülasyon ortalaması için normal bir dağılım kullanarak güvenilirlik aralığını verir.',
        abstract: 'Popülasyon ortalaması için normal bir dağılım kullanarak güvenilirlik aralığını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/confidence-function',
            },
        ],
        functionParameter: {
            alpha: { name: 'alfa', detail: 'Gerekli. Güvenilirlik düzeyini hesaplamak için kullanılan anlamlılık düzeyi. Güvenilirlik düzeyi 100*(1 - alfa)% değerine eşittir; başka bir deyişle 0.05 değerindeki alfa %95 güvenilirlik düzeyini belirtir.' },
            standardDev: { name: 'standart_sapma', detail: 'Gerekli. Veri aralığının bilindiği varsayılan popülasyon standart sapması.' },
            size: { name: 'boyut', detail: 'Gerekli. Örnek boyutu.' },
        },
    },
    COVAR: {
        description: 'Kovaryansı, yani iki veri kümesindeki her veri noktası çifti için sapmaların çarpımlarının ortalamasını verir.',
        abstract: 'Kovaryansı, yani iki veri kümesindeki her veri noktası çifti için sapmaların çarpımlarının ortalamasını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/covar-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'Gerekli. İlk tamsayı hücre aralığı.' },
            array2: { name: 'dizi2', detail: 'Gerekli. İkinci tamsayı hücre aralığı.' },
        },
    },
    CRITBINOM: {
        description: 'Kümülatif binom dağılımının ölçüt değerinden büyük veya ona eşit olduğu en küçük değeri verir. Bu işlevi kalite güvencesi uygulamaları için kullanın. Örneğin, tüm partiyi reddetmeden bir montaj hattından çıkmasına izin verilen en yüksek kusurlu parça sayısını belirlemek için CRITBINOM kullanın.',
        abstract: 'Kümülatif binom dağılımının ölçüt değerinden büyük veya ona eşit olduğu en küçük değeri verir. Bu işlevi kalite güvencesi uygulamaları için kullanın. Örneğin, tüm partiyi reddetmeden bir montaj hattından çıkmasına izin verilen en yüksek kusurlu parça sayısını belirlemek için CRITBINOM kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/critbinom-function',
            },
        ],
        functionParameter: {
            trials: { name: 'denemeler', detail: 'Gerekli. Bernoulli denemeleri sayısı.' },
            probabilityS: { name: 'başarı_olasılığı', detail: 'Gerekli. Her denemedeki başarı olasılığı.' },
            alpha: { name: 'alfa', detail: 'Gerekli. Ölçüt değeri.' },
        },
    },
    EXPONDIST: {
        description: 'Üstel dağılımı verir. EXPONDIST işlevini bir banka ATM\'sinin nakit vermesinin ne kadar sürdüğü gibi olaylar arasındaki süreyi modellemek için kullanın. Örneğin, işlemin en fazla 1 dakika sürme olasılığını belirlemek için EXPONDIST kullanabilirsiniz.',
        abstract: 'Üstel dağılımı verir. EXPONDIST işlevini bir banka ATM\'sinin nakit vermesinin ne kadar sürdüğü gibi olaylar arasındaki süreyi modellemek için kullanın. Örneğin, işlemin en fazla 1 dakika sürme olasılığını belirlemek için EXPONDIST kullanabilirsiniz.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/expondist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. İşlevin değeri.' },
            lambda: { name: 'lambda', detail: 'Gerekli. Parametre değeri.' },
            cumulative: { name: 'kümülatif', detail: 'Gerekli. Üstel işlevin hangi biçiminin verileceğini belirten mantıksal değer. kümülatif TRUE ise EXPONDIST kümülatif dağılım işlevini verir; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    FDIST: {
        description: 'İki veri kümesi için (sağ kuyruklu) F olasılık dağılımını (çeşitlilik derecesi) verir. İki veri kümesinin farklı çeşitlilik derecelerine sahip olup olmadığını belirlemek için bu işlevi kullanabilirsiniz. Örneğin, liseye başlayan kız ve erkek öğrencilerin sınav puanlarını inceleyerek kızlardaki değişkenliğin erkeklerdekinden farklı olup olmadığını belirleyebilirsiniz.',
        abstract: 'İki veri kümesi için (sağ kuyruklu) F olasılık dağılımını (çeşitlilik derecesi) verir. İki veri kümesinin farklı çeşitlilik derecelerine sahip olup olmadığını belirlemek için bu işlevi kullanabilirsiniz. Örneğin, liseye başlayan kız ve erkek öğrencilerin sınav puanlarını inceleyerek kızlardaki değişkenliğin erkeklerdekinden farklı olup olmadığını belirleyebilirsiniz.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/fdist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. İşlevin hesaplanacağı değer.' },
            degFreedom1: { name: 'serb_derecesi1', detail: 'Gerekli. Pay serbestlik derecesi.' },
            degFreedom2: { name: 'serb_derecesi2', detail: 'Gerekli. Payda serbestlik derecesi.' },
        },
    },
    FINV: {
        description: '(Sağ kuyruklu) F olasılık dağılımının tersini verir. p = FDIST(x,...) ise FINV(p,...) = x olur.',
        abstract: '(Sağ kuyruklu) F olasılık dağılımının tersini verir. p = FDIST(x,...) ise FINV(p,...) = x olur.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/finv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Gerekli. F kümülatif dağılımı ile ilgili olasılık.' },
            degFreedom1: { name: 'serb_derecesi1', detail: 'Gerekli. Pay serbestlik derecesi.' },
            degFreedom2: { name: 'serb_derecesi2', detail: 'Gerekli. Payda serbestlik derecesi.' },
        },
    },
    FTEST: {
        description: 'Bir F-test sonucunu verir. F-test, dizi1 ve dizi2 varyanslarının anlamlı ölçüde farklı olmamasının iki kuyruklu olasılığını döndürür. İki örneğin farklı varyanslara sahip olup olmadığını belirlemek için bu işlevi kullanın. Örneğin, devlet okulları ve özel okulların sınav puanları verildiğinde bu okulların farklı puan çeşitliliği düzeylerine sahip olup olmadığını sınayabilirsiniz.',
        abstract: 'Bir F-test sonucunu verir. F-test, dizi1 ve dizi2 varyanslarının anlamlı ölçüde farklı olmamasının iki kuyruklu olasılığını döndürür. İki örneğin farklı varyanslara sahip olup olmadığını belirlemek için bu işlevi kullanın. Örneğin, devlet okulları ve özel okulların sınav puanları verildiğinde bu okulların farklı puan çeşitliliği düzeylerine sahip olup olmadığını sınayabilirsiniz.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ftest-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'Gerekli. İlk veri aralığı veya dizisi.' },
            array2: { name: 'dizi2', detail: 'Gerekli. İkinci veri aralığı veya dizisi.' },
        },
    },
    GAMMADIST: {
        description: 'Gama dağılımını verir. Çarpık dağılıma sahip olabilecek değişkenleri incelemek için bu işlevi kullanabilirsiniz. Gama dağılımı kuyruk analizinde yaygın olarak kullanılır.',
        abstract: 'Gama dağılımını verir. Çarpık dağılıma sahip olabilecek değişkenleri incelemek için bu işlevi kullanabilirsiniz. Gama dağılımı kuyruk analizinde yaygın olarak kullanılır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gammadist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. Dağılımı hesaplamak istediğiniz değer.' },
            alpha: { name: 'alfa', detail: 'Gerekli. Dağılım parametresi.' },
            beta: { name: 'beta', detail: 'Gerekli. Dağılım parametresi. beta = 1 ise GAMMADIST standart gama dağılımını verir.' },
            cumulative: { name: 'kümülatif', detail: 'Gerekli. İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise GAMMADIST kümülatif dağılım işlevini verir; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    GAMMAINV: {
        description: 'Gama kümülatif dağılımının tersini verir. p = GAMMADIST(x,...) ise GAMMAINV(p,...) = x olur. Dağılımı çarpık olabilecek bir değişkeni incelemek için bu işlevi kullanabilirsiniz.',
        abstract: 'Gama kümülatif dağılımının tersini verir. p = GAMMADIST(x,...) ise GAMMAINV(p,...) = x olur. Dağılımı çarpık olabilecek bir değişkeni incelemek için bu işlevi kullanabilirsiniz.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gammainv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Gerekli. Gama dağılımıyla ilgili olasılık.' },
            alpha: { name: 'alfa', detail: 'Gerekli. Dağılım parametresi.' },
            beta: { name: 'beta', detail: 'Gerekli. Dağılım parametresi. beta = 1 ise GAMMAINV standart gama dağılımının tersini verir.' },
        },
    },
    HYPGEOMDIST: {
        description: 'Hipergeometrik dağılımı verir. HYPGEOMDIST, örnek boyutu, popülasyondaki başarı sayısı ve popülasyon boyutu verildiğinde belirli sayıda örnek başarısının olasılığını döndürür. Her gözlemin başarı ya da başarısızlık olduğu ve belirli boyuttaki her alt kümenin eşit olasılıkla seçildiği sonlu popülasyon problemleri için HYPGEOMDIST kullanın.',
        abstract: 'Hipergeometrik dağılımı verir. HYPGEOMDIST, örnek boyutu, popülasyondaki başarı sayısı ve popülasyon boyutu verildiğinde belirli sayıda örnek başarısının olasılığını döndürür. Her gözlemin başarı ya da başarısızlık olduğu ve belirli boyuttaki her alt kümenin eşit olasılıkla seçildiği sonlu popülasyon problemleri için HYPGEOMDIST kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/hypgeomdist-function',
            },
        ],
        functionParameter: {
            sampleS: { name: 'başarı_örnek', detail: 'Gerekli. Örnek içindeki başarı sayısı.' },
            numberSample: { name: 'sayı_örnek', detail: 'Gerekli. Örnek boyutu.' },
            populationS: { name: 'başarı_popülasyon', detail: 'Gerekli. Popülasyondaki başarı sayısı.' },
            numberPop: { name: 'sayı_pop', detail: 'Gerekli. Popülasyon boyutu.' },
        },
    },
    LOGINV: {
        description: 'ln(x)\'in ortalama ve standart_sapma parametreleriyle normal dağıldığı durumlarda x\'in kümülatif lognormal dağılım işlevinin tersini verir. p = LOGNORMDIST(x,...) ise LOGINV(p,...) = x olur.',
        abstract: 'ln(x)\'in ortalama ve standart_sapma parametreleriyle normal dağıldığı durumlarda x\'in kümülatif lognormal dağılım işlevinin tersini verir. p = LOGNORMDIST(x,...) ise LOGINV(p,...) = x olur.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/loginv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Gerekli. Lognormal dağılımı ile ilgili olasılık.' },
            mean: { name: 'ortalama', detail: 'Gerekli. ln(x)\'in ortalaması.' },
            standardDev: { name: 'standart_sapma', detail: 'Gerekli. ln(x)\'in standart sapması.' },
        },
    },
    LOGNORMDIST: {
        description: 'ln(x)\'in ortalama ve standart_sapma parametreleriyle normal dağıldığı durumlarda x\'in kümülatif lognormal dağılımını verir. Logaritmik olarak dönüştürülmüş verileri analiz etmek için bu işlevi kullanın.',
        abstract: 'ln(x)\'in ortalama ve standart_sapma parametreleriyle normal dağıldığı durumlarda x\'in kümülatif lognormal dağılımını verir. Logaritmik olarak dönüştürülmüş verileri analiz etmek için bu işlevi kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/lognormdist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. İşlevin hesaplanacağı değer.' },
            mean: { name: 'ortalama', detail: 'Gerekli. ln(x)\'in ortalaması.' },
            standardDev: { name: 'standart_sapma', detail: 'Gerekli. ln(x)\'in standart sapması.' },
        },
    },
    MODE: {
        description: 'Diyelim ki kritik bir sulak alanda 30 yıllık bir süre boyunca yapılan kuş sayımlarında en sık görülen kuş türü sayısını veya yoğun olmayan saatlerde bir telefon destek merkezine gelen en yaygın çağrı sayısını bulmak istiyorsunuz. Bir sayı grubunun modunu hesaplamak için MODE işlevini kullanın.',
        abstract: 'Diyelim ki kritik bir sulak alanda 30 yıllık bir süre boyunca yapılan kuş sayımlarında en sık görülen kuş türü sayısını veya yoğun olmayan saatlerde bir telefon destek merkezine gelen en yaygın çağrı sayısını bulmak istiyorsunuz. Bir sayı grubunun modunu hesaplamak için MODE işlevini kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mode-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Gerekli. Modunu hesaplamak istediğiniz ilk sayı bağımsız değişkeni.' },
            number2: { name: 'sayı2', detail: 'İsteğe bağlı. Modunu hesaplamak istediğiniz 2 ile 255 arasındaki sayı bağımsız değişkenleri. Virgülle ayrılmış bağımsız değişkenler yerine tek bir dizi veya bir dizi başvurusu da kullanabilirsiniz.' },
        },
    },
    NEGBINOMDIST: {
        description: 'Negatif binom dağılımını verir. NEGBINOMDIST, sabit başarı olasılığı başarı_olasılığı olduğunda başarı_sayısı kadar başarıdan önce başarısızlık_s kadar başarısızlık olması olasılığını döndürür. Başarı sayısının sabit ve deneme sayısının değişken olması dışında binom dağılımına benzer. Binom dağılımında olduğu gibi denemelerin bağımsız olduğu varsayılır.',
        abstract: 'Negatif binom dağılımını verir. NEGBINOMDIST, sabit başarı olasılığı başarı_olasılığı olduğunda başarı_sayısı kadar başarıdan önce başarısızlık_s kadar başarısızlık olması olasılığını döndürür. Başarı sayısının sabit ve deneme sayısının değişken olması dışında binom dağılımına benzer. Binom dağılımında olduğu gibi denemelerin bağımsız olduğu varsayılır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/negbinomdist-function',
            },
        ],
        functionParameter: {
            numberF: { name: 'başarısızlık_s', detail: 'Gerekli. Başarısızlık sayısı.' },
            numberS: { name: 'başarı_sayısı', detail: 'Gerekli. Eşik başarı sayısı.' },
            probabilityS: { name: 'başarı_olasılığı', detail: 'Gerekli. Başarı olasılığı.' },
        },
    },
    NORMDIST: {
        description: 'NORMDIST işlevi belirtilen ortalama ve standart sapma için normal dağılımı verir. Bu işlevin hipotez testi dahil istatistikte geniş bir uygulama alanı vardır.',
        abstract: 'NORMDIST işlevi belirtilen ortalama ve standart sapma için normal dağılımı verir. Bu işlevin hipotez testi dahil istatistikte geniş bir uygulama alanı vardır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/normdist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. Dağılımını bulmak istediğiniz değer.' },
            mean: { name: 'ortalama', detail: 'Gerekli. Dağılımın aritmetik ortalaması.' },
            standardDev: { name: 'standart_sapma', detail: 'Gerekli. Dağılımın standart sapması.' },
            cumulative: { name: 'kümülatif', detail: 'Gerekli. İşlevin biçimini belirleyen mantıksal değer. kümülatif TRUE ise NORMDIST kümülatif dağılım işlevini verir; FALSE ise olasılık yoğunluk işlevini verir.' },
        },
    },
    NORMINV: {
        description: 'Belirtilen ortalama ve standart sapma için normal kümülatif dağılımın tersini verir.',
        abstract: 'Belirtilen ortalama ve standart sapma için normal kümülatif dağılımın tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/norminv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Gerekli. Normal dağılıma karşılık gelen olasılık.' },
            mean: { name: 'ortalama', detail: 'Gerekli. Dağılımın aritmetik ortalaması.' },
            standardDev: { name: 'standart_sapma', detail: 'Gerekli. Dağılımın standart sapması.' },
        },
    },
    NORMSDIST: {
        description: 'Standart normal kümülatif dağılım işlevini verir. Dağılımın ortalaması 0 (sıfır) ve standart sapması 1\'dir. Standart normal eğri alanları tablosu yerine bu işlevi kullanın.',
        abstract: 'Standart normal kümülatif dağılım işlevini verir. Dağılımın ortalaması 0 (sıfır) ve standart sapması 1\'dir. Standart normal eğri alanları tablosu yerine bu işlevi kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/normsdist-function',
            },
        ],
        functionParameter: {
            z: { name: 'z', detail: 'Gerekli. Dağılımını bulmak istediğiniz değer.' },
        },
    },
    NORMSINV: {
        description: 'Standart normal kümülatif dağılımın tersini verir. Dağılımın ortalaması sıfır ve standart sapması birdir.',
        abstract: 'Standart normal kümülatif dağılımın tersini verir. Dağılımın ortalaması sıfır ve standart sapması birdir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/normsinv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Gerekli. Normal dağılıma karşılık gelen olasılık.' },
        },
    },
    PERCENTILE: {
        description: 'Bir aralıktaki değerlerin k. yüzdebirlik değerini verir. Bir kabul eşiği belirlemek için bu işlevi kullanabilirsiniz. Örneğin, 90. yüzdebirlik değerin üzerinde puan alan adayları incelemeye karar verebilirsiniz.',
        abstract: 'Bir aralıktaki değerlerin k. yüzdebirlik değerini verir. Bir kabul eşiği belirlemek için bu işlevi kullanabilirsiniz. Örneğin, 90. yüzdebirlik değerin üzerinde puan alan adayları incelemeye karar verebilirsiniz.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/percentile-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Gerekli. Göreceli durumu tanımlayan veri dizisi ya da aralığı.' },
            k: { name: 'k', detail: 'Gerekli. 0 ile 1 arasındaki (bunlar dahil) yüzdebirlik değeri.' },
        },
    },
    PERCENTRANK: {
        description: 'PERCENTRANK işlevi, bir veri kümesindeki bir değerin sırasını veri kümesinin yüzdesi olarak (temelde bir değerin tüm veri kümesi içindeki göreceli konumu) döndürür. Örneğin, bir kişinin sınav puanının aynı sınavdaki tüm puanlar arasındaki yerini belirlemek için PERCENTRANK kullanabilirsiniz.',
        abstract: 'PERCENTRANK işlevi, bir veri kümesindeki bir değerin sırasını veri kümesinin yüzdesi olarak (temelde bir değerin tüm veri kümesi içindeki göreceli konumu) döndürür. Örneğin, bir kişinin sınav puanının aynı sınavdaki tüm puanlar arasındaki yerini belirlemek için PERCENTRANK kullanabilirsiniz.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/percentrank-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Gerekli. Yüzde sırasının belirlendiği sayısal değerlere sahip veri aralığı (veya önceden tanımlanmış dizi).' },
            x: { name: 'x', detail: 'Gerekli. Dizi içindeki sırasını öğrenmek istediğiniz değer.' },
            significance: { name: 'anlam', detail: 'İsteğe bağlı. Dönen yüzde değeri için anlamlı basamak sayısını belirten değer. Atlanırsa PERCENTRANK üç basamak kullanır (0.xxx).' },
        },
    },
    POISSON: {
        description: 'Poisson dağılımını verir. Poisson dağılımının yaygın bir uygulaması, 1 dakika içinde bir gişeye gelen araç sayısı gibi belirli bir süre içindeki olay sayısını tahmin etmektir.',
        abstract: 'Poisson dağılımını verir. Poisson dağılımının yaygın bir uygulaması, 1 dakika içinde bir gişeye gelen araç sayısı gibi belirli bir süre içindeki olay sayısını tahmin etmektir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/poisson-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. Olay sayısı.' },
            mean: { name: 'ortalama', detail: 'Gerekli. Beklenen sayısal değer.' },
            cumulative: { name: 'kümülatif', detail: 'Gerekli. Döndürülen olasılık dağılımının biçimini belirleyen mantıksal değer. kümülatif TRUE ise POISSON, gerçekleşen rastgele olay sayısının 0 ile x (dahil) arasında olmasının kümülatif Poisson olasılığını verir; FALSE ise olay sayısının tam olarak x olmasının Poisson olasılık kütle işlevini verir.' },
        },
    },
    QUARTILE: {
        description: 'Bir veri kümesinin dörttebirliğini verir. Dörttebirlikler genellikle satış ve anket verilerinde popülasyonları gruplara ayırmak için kullanılır. Örneğin, bir popülasyondaki en yüksek %25\'lik gelir dilimini bulmak için QUARTILE kullanabilirsiniz.',
        abstract: 'Bir veri kümesinin dörttebirliğini verir. Dörttebirlikler genellikle satış ve anket verilerinde popülasyonları gruplara ayırmak için kullanılır. Örneğin, bir popülasyondaki en yüksek %25\'lik gelir dilimini bulmak için QUARTILE kullanabilirsiniz.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/quartile-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Gerekli. Dörttebir değerini istediğiniz sayısal değerler dizisi veya hücre aralığı.' },
            quart: { name: 'dörttebir', detail: 'Gerekli. Hangi değerin döndürüleceğini belirtir.' },
        },
    },
    RANK: {
        description: 'Bir sayı listesindeki bir sayının derecesini verir. Bir sayının derecesi, listedeki diğer değerlere göre büyüklüğüdür. (Listeyi sıralarsanız, sayının derecesi listedeki konumu olur.)',
        abstract: 'Bir sayı listesindeki bir sayının derecesini verir. Bir sayının derecesi, listedeki diğer değerlere göre büyüklüğüdür. (Listeyi sıralarsanız, sayının derecesi listedeki konumu olur.)',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rank-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Gerekli. Derecesini bulmak istediğiniz sayı.' },
            ref: { name: 'başv', detail: 'Gerekli. Bir sayı listesi başvurusu. başv içindeki sayısal olmayan değerler yoksayılır.' },
            order: { name: 'sıra', detail: 'İsteğe bağlı. sayı değerinin nasıl derecelendirileceğini belirten sayı. sıra 0 (sıfır) ise veya atlanırsa Microsoft Excel, sayı değerini başv azalan sırada sıralanmış bir listeymiş gibi derecelendirir. sıra sıfırdan farklı herhangi bir değerse, Microsoft Excel, sayı değerini başv artan sırada sıralanmış bir listeymiş gibi derecelendirir.' },
        },
    },
    STDEV: {
        description: 'Bir örneğe dayanarak standart sapmayı tahmin eder. Standart sapma, değerlerin ortalama değerden ne kadar geniş bir alana yayıldığının ölçüsüdür.',
        abstract: 'Bir örneğe dayanarak standart sapmayı tahmin eder. Standart sapma, değerlerin ortalama değerden ne kadar geniş bir alana yayıldığının ölçüsüdür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/stdev-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Gerekli. Popülasyondan alınmış bir örneğe karşılık gelen ilk sayı bağımsız değişkeni.' },
            number2: { name: 'sayı2', detail: 'İsteğe bağlı. Popülasyondan alınmış bir örneğe karşılık gelen 2 ile 255 arasındaki sayı bağımsız değişkenleri. Virgülle ayrılmış bağımsız değişkenler yerine tek bir dizi veya bir dizi başvurusu da kullanabilirsiniz.' },
        },
    },
    STDEVP: {
        description: 'Bağımsız değişkenler olarak verilen tüm popülasyonu temel alarak standart sapmayı hesaplar. Standart sapma, değerlerin ortalama değerden ne kadar geniş bir alana yayıldığının ölçüsüdür.',
        abstract: 'Bağımsız değişkenler olarak verilen tüm popülasyonu temel alarak standart sapmayı hesaplar. Standart sapma, değerlerin ortalama değerden ne kadar geniş bir alana yayıldığının ölçüsüdür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/stdevp-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Gerekli. Bir popülasyona karşılık gelen ilk sayı bağımsız değişkeni.' },
            number2: { name: 'sayı2', detail: 'İsteğe bağlı. Bir popülasyona karşılık gelen 2 ile 255 arasındaki sayı bağımsız değişkenleri. Virgülle ayrılmış bağımsız değişkenler yerine tek bir dizi veya bir dizi başvurusu da kullanabilirsiniz.' },
        },
    },
    TDIST: {
        description: 'Sayısal değer (x), yüzde noktalarının hesaplanacağı hesaplanmış bir t değeri olduğunda Student t-dağılımı için yüzde noktalarını (olasılık) verir. t-dağılımı küçük örnek veri kümelerinin hipotez testinde kullanılır. t-dağılımı kritik değerler tablosu yerine bu işlevi kullanın.',
        abstract: 'Sayısal değer (x), yüzde noktalarının hesaplanacağı hesaplanmış bir t değeri olduğunda Student t-dağılımı için yüzde noktalarını (olasılık) verir. t-dağılımı küçük örnek veri kümelerinin hipotez testinde kullanılır. t-dağılımı kritik değerler tablosu yerine bu işlevi kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/tdist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. Dağılımı hesaplamak istediğiniz sayısal değer.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Gerekli. Serbestlik derecesi sayısını belirten tamsayı.' },
            tails: { name: 'kuyruklar', detail: 'Gerekli. Döndürülecek dağılım kuyruğu sayısını belirtir. kuyruklar = 1 ise TDIST tek kuyruklu dağılımı verir. kuyruklar = 2 ise TDIST iki kuyruklu dağılımı verir.' },
        },
    },
    TINV: {
        description: 'Student t-dağılımının iki kuyruklu tersini verir.',
        abstract: 'Student t-dağılımının iki kuyruklu tersini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/tinv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'olasılık', detail: 'Gerekli. İki kuyruklu Student t-dağılımının olasılığı.' },
            degFreedom: { name: 'serb_derecesi', detail: 'Gerekli. Dağılımı karakterize eden serbestlik derecesi sayısı.' },
        },
    },
    TTEST: {
        description: 'Student t-testi ile ilişkili olasılığı verir. İki örneğin aynı ortalamaya sahip aynı iki temel popülasyondan gelme olasılığını belirlemek için TTEST işlevini kullanın.',
        abstract: 'Student t-testi ile ilişkili olasılığı verir. İki örneğin aynı ortalamaya sahip aynı iki temel popülasyondan gelme olasılığını belirlemek için TTEST işlevini kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ttest-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'Gerekli. İlk veri kümesi.' },
            array2: { name: 'dizi2', detail: 'Gerekli. İkinci veri kümesi.' },
            tails: { name: 'kuyruklar', detail: 'Gerekli. Dağılım kuyruğu sayısını belirtir. kuyruklar = 1 ise TTEST tek kuyruklu dağılımı kullanır. kuyruklar = 2 ise TTEST iki kuyruklu dağılımı kullanır.' },
            type: { name: 'tür', detail: 'Gerekli. Uygulanacak t-testi türü.' },
        },
    },
    VAR: {
        description: 'Bir örneğe dayanarak varyansı tahmin eder.',
        abstract: 'Bir örneğe dayanarak varyansı tahmin eder.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/var-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Gerekli. Popülasyondan alınmış bir örneğe karşılık gelen ilk sayı bağımsız değişkeni.' },
            number2: { name: 'sayı2', detail: 'İsteğe bağlı. Popülasyondan alınmış bir örneğe karşılık gelen 2 ile 255 arasındaki sayı bağımsız değişkenleri.' },
        },
    },
    VARP: {
        description: 'Tüm popülasyonu temel alarak varyansı hesaplar.',
        abstract: 'Tüm popülasyonu temel alarak varyansı hesaplar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/varp-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Gerekli. Bir popülasyona karşılık gelen ilk sayı bağımsız değişkeni.' },
            number2: { name: 'sayı2', detail: 'İsteğe bağlı. Bir popülasyona karşılık gelen 2 ile 255 arasındaki sayı bağımsız değişkenleri.' },
        },
    },
    WEIBULL: {
        description: 'Weibull dağılımını verir. Bu dağılımı bir cihazın arızaya kadar geçen ortalama süresini hesaplamak gibi güvenilirlik analizlerinde kullanın.',
        abstract: 'Weibull dağılımını verir. Bu dağılımı bir cihazın arızaya kadar geçen ortalama süresini hesaplamak gibi güvenilirlik analizlerinde kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/weibull-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Gerekli. İşlevin hesaplanacağı değer.' },
            alpha: { name: 'alfa', detail: 'Gerekli. Dağılım parametresi.' },
            beta: { name: 'beta', detail: 'Gerekli. Dağılım parametresi.' },
            cumulative: { name: 'kümülatif', detail: 'Gerekli. İşlevin biçimini belirler.' },
        },
    },
    ZTEST: {
        description: 'Bir z-testinin tek kuyruklu olasılık değerini verir. Belirli bir varsayılan popülasyon ortalaması μ0 için ZTEST, örnek ortalamasının veri kümesindeki (dizi) gözlemlerin ortalamasından (yani gözlemlenen örnek ortalamasından) büyük olma olasılığını döndürür.',
        abstract: 'Bir z-testinin tek kuyruklu olasılık değerini verir. Belirli bir varsayılan popülasyon ortalaması μ0 için ZTEST, örnek ortalamasının veri kümesindeki (dizi) gözlemlerin ortalamasından (yani gözlemlenen örnek ortalamasından) büyük olma olasılığını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ztest-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Gerekli. x değerinin sınanacağı veri dizisi veya aralığı.' },
            x: { name: 'x', detail: 'Gerekli. Sınanacak değer.' },
            sigma: { name: 'sigma', detail: 'İsteğe bağlı. Popülasyonun (bilinen) standart sapması. Atlanırsa örnek standart sapması kullanılır.' },
        },
    },
};

export default locale;
