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
    ABS: {
        description: 'Bir sayının mutlak değerini verir. Bir sayının mutlak değeri, sayının işaretsiz halidir.',
        abstract: 'Bir sayının mutlak değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/abs-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Mutlak değerini istediğiniz gerçek sayı.' },
        },
    },
    ACOS: {
        description: 'Bir sayının arkkosinüsünü veya ters kosinüsünü verir. Arkkosinüs, kosinüsü sayı olan açıdır. Döndürülen açı 0 (sıfır) ile pi aralığında radyan cinsinden verilir.',
        abstract: 'Bir sayının arkkosinüsünü verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/acos-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'İstediğiniz açının kosinüs değeri; -1 ile 1 arasında olmalıdır.' },
        },
    },
    ACOSH: {
        description: "Bir sayının ters hiperbolik kosinüsünü verir. sayı 1'e eşit veya 1'den büyük olmalıdır. Ters hiperbolik kosinüs, hiperbolik kosinüsü sayı olan değerdir; dolayısıyla ACOSH(COSH(sayı)) sayı değerine eşittir.",
        abstract: 'Bir sayının ters hiperbolik kosinüsünü verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/acosh-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: "1'e eşit veya 1'den büyük herhangi bir gerçek sayı." },
        },
    },
    ACOT: {
        description: 'Bir sayının arkkotanjantının veya ters kotanjantının temel değerini verir.',
        abstract: 'Bir sayının arkkotanjantını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/acot-function',
            },
        ],
        functionParameter: {
            number: {
                name: 'sayı',
                detail: 'sayı, istediğiniz açının kotanjantıdır. Bu bir gerçek sayı olmalıdır.',
            },
        },
    },
    ACOTH: {
        description: 'Bir sayının ters hiperbolik kotanjant değerini verir',
        abstract: 'Bir sayının ters hiperbolik kotanjant değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/acoth-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: "sayı bağımsız değişkeninin mutlak değeri 1'den büyük olmalıdır." },
        },
    },
    AGGREGATE: {
        description: 'Bir liste veya veritabanından bir toplam verir',
        abstract: 'Bir liste veya veritabanından bir toplam verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/aggregate-function',
            },
        ],
        functionParameter: {
            functionNum: { name: 'işlev_num', detail: 'Hangi işlevin kullanılacağını belirten 1 ile 19 arasında bir sayı.' },
            options: { name: 'seçenekler', detail: 'İşlevin değerlendirme aralığında hangi değerlerin yoksayılacağını belirleyen sayısal bir değer.' },
            ref1: { name: 'başv1', detail: 'Toplam değerini istediğiniz, birden çok sayısal bağımsız değişken alan işlevler için ilk sayısal bağımsız değişken.' },
            ref2: { name: 'başv2', detail: 'Toplam değerini istediğiniz 2 ile 252 arasındaki sayısal bağımsız değişkenler.' },
        },
    },
    ARABIC: {
        description: 'Bir Roma rakamını Arap rakamına dönüştürür.',
        abstract: 'Bir Roma rakamını Arap rakamına dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/arabic-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Gerekli. Tırnak içine alınmış bir dize, boş dize ("") veya metin içeren bir hücreye başvuru.' },
        },
    },
    ASIN: {
        description: 'Bir sayının arksinüsünü veya ters sinüsünü verir. Arksinüs, sinüsü sayı olan açıdır. Döndürülen açı -pi/2 ile pi/2 aralığında radyan cinsinden verilir.',
        abstract: 'Bir sayının arksinüsünü veya ters sinüsünü verir. Arksinüs, sinüsü sayı olan açıdır. Döndürülen açı -pi/2 ile pi/2 aralığında radyan cinsinden verilir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/asin-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Gerekli. İstediğiniz açının sinüs değeri; -1 ile 1 arasında olmalıdır.' },
        },
    },
    ASINH: {
        description: 'Bir sayının ters hiperbolik sinüsünü verir. Ters hiperbolik sinüs, hiperbolik sinüsü sayı olan değerdir; dolayısıyla ASINH(SINH(sayı)) sayı değerine eşittir.',
        abstract: 'Bir sayının ters hiperbolik sinüsünü verir. Ters hiperbolik sinüs, hiperbolik sinüsü sayı olan değerdir; dolayısıyla ASINH(SINH(sayı)) sayı değerine eşittir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/asinh-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Gerekli. Herhangi bir gerçek sayı.' },
        },
    },
    ATAN: {
        description: 'Bir sayının arktanjantını verir.',
        abstract: 'Bir sayının arktanjantını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/atan-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'İstediğiniz açının tanjantı.' },
        },
    },
    ATAN2: {
        description: 'x- ve y-koordinatlarının arktanjantını verir.',
        abstract: 'x- ve y-koordinatlarının arktanjantını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/atan2-function',
            },
        ],
        functionParameter: {
            xNum: { name: 'x_sayısı', detail: 'Noktanın x-koordinatı.' },
            yNum: { name: 'y_sayısı', detail: 'Noktanın y-koordinatı.' },
        },
    },
    ATANH: {
        description: 'Bir sayının ters hiperbolik tanjantını verir. sayı -1 ile 1 arasında olmalıdır (-1 ve 1 hariç). Ters hiperbolik tanjant, hiperbolik tanjantı sayı olan değerdir; dolayısıyla ATANH(TANH(sayı)) sayı değerine eşittir.',
        abstract: 'Bir sayının ters hiperbolik tanjantını verir. sayı -1 ile 1 arasında olmalıdır (-1 ve 1 hariç). Ters hiperbolik tanjant, hiperbolik tanjantı sayı olan değerdir; dolayısıyla ATANH(TANH(sayı)) sayı değerine eşittir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/atanh-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Gerekli. -1 ile 1 arasında herhangi bir gerçek sayı.' },
        },
    },
    BASE: {
        description: 'Bir sayıyı verilen sayı tabanı (temel) ile bir metin gösterimine dönüştürür.',
        abstract: 'Bir sayıyı verilen sayı tabanı (temel) ile bir metin gösterimine dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/base-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: "Gerekli. Dönüştürmek istediğiniz sayı. 0'a eşit veya 0'dan büyük ve 2^53'ten küçük bir tam sayı olmalıdır." },
            radix: { name: 'sayıtabanı', detail: "Gerekli. Sayıyı dönüştürmek istediğiniz temel sayı tabanı. 2'ye eşit veya 2'den büyük ve 36'ya eşit veya 36'dan küçük bir tam sayı olmalıdır." },
            minLength: { name: 'min_uzunluk', detail: "İsteğe bağlı. Döndürülen dizenin minimum uzunluğu. 0'a eşit veya 0'dan büyük bir tam sayı olmalıdır." },
        },
    },
    CEILING: {
        description: 'Bir sayıyı en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar',
        abstract: 'Bir sayıyı en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ceiling-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz değer.' },
            significance: { name: 'anlam', detail: 'Yuvarlamak istediğiniz kat.' },
        },
    },
    CEILING_MATH: {
        description: 'Bir sayıyı yukarı doğru en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar',
        abstract: 'Bir sayıyı yukarı doğru en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ceiling-math-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz değer.' },
            significance: { name: 'anlam', detail: 'Yuvarlamak istediğiniz kat.' },
            mode: { name: 'mod', detail: 'Negatif sayılar için sayının sıfıra doğru mu yoksa sıfırdan ıraksayarak mı yuvarlanacağını denetler.' },
        },
    },
    CEILING_PRECISE: {
        description: 'Bir sayıyı en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar. Sayının işaretinden bağımsız olarak sayı yukarı yuvarlanır.',
        abstract: 'Bir sayıyı en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar. Sayının işaretinden bağımsız olarak sayı yukarı yuvarlanır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ceiling-precise-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz değer.' },
            significance: { name: 'anlam', detail: 'Yuvarlamak istediğiniz kat.' },
        },
    },
    COMBIN: {
        description: 'Verilen öğelerin sayısı için kombinasyon sayısını verir',
        abstract: 'Verilen öğelerin sayısı için kombinasyon sayısını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/combin-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Toplam öğe sayısı.' },
            numberChosen: { name: 'sayı_seçilen', detail: 'Her kombinasyondaki öğe sayısı.' },
        },
    },
    COMBINA: {
        description: 'Verilen sayıda öğe için yinelemelerle birleşimlerin sayısını verir',
        abstract: 'Verilen sayıda öğe için yinelemelerle birleşimlerin sayısını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/combina-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Toplam öğe sayısı.' },
            numberChosen: { name: 'sayı_seçilen', detail: 'Her birleşimdeki öğe sayısı.' },
        },
    },
    COS: {
        description: 'Bir sayının kosinüsünü verir.',
        abstract: 'Bir sayının kosinüsünü verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cos-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Kosinüsünü almak istediğiniz radyan cinsinden açı.' },
        },
    },
    COSH: {
        description: 'Bir sayının hiperbolik kosinüsünü verir',
        abstract: 'Bir sayının hiperbolik kosinüsünü verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cosh-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Hiperbolik kosinüsünü bulmak istediğiniz herhangi bir gerçek sayı.' },
        },
    },
    COT: {
        description: 'Bir açının kotanjant değerini verir',
        abstract: 'Bir açının kotanjant değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cot-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Kotanjantı istenen radyan cinsinden açı.' },
        },
    },
    COTH: {
        description: 'Bir sayının hiperbolik kotanjant değerini verir',
        abstract: 'Bir sayının hiperbolik kotanjant değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/coth-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Hiperbolik kotanjantını bulmak istediğiniz herhangi bir gerçek sayı.' },
        },
    },
    CSC: {
        description: 'Bir açının kosekant değerini verir',
        abstract: 'Bir açının kosekant değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/csc-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Kosekantı istenen radyan cinsinden açı.' },
        },
    },
    CSCH: {
        description: 'Bir açının hiperbolik kosekant değerini verir',
        abstract: 'Bir açının hiperbolik kosekant değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/csch-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Hiperbolik kosekantı istenen radyan cinsinden açı.' },
        },
    },
    DECIMAL: {
        description: 'Verilen temeldeki bir sayının metin gösterimini ondalık bir sayıya dönüştürür',
        abstract: 'Verilen temeldeki bir sayının metin gösterimini ondalık bir sayıya dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/decimal-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'metin dizesinin uzunluğu 255 karaktere eşit veya 255 karakterden küçük olmalıdır.' },
            radix: { name: 'sayıtabanı', detail: "Sayıyı dönüştürmek istediğiniz temel sayı tabanı. 2'ye eşit veya 2'den büyük ve 36'ya eşit veya 36'dan küçük bir tam sayı olmalıdır." },
        },
    },
    DEGREES: {
        description: 'Radyanı dereceye çevirir',
        abstract: 'Radyanı dereceye çevirir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/degrees-function',
            },
        ],
        functionParameter: {
            angle: { name: 'açı', detail: 'Dönüştürmek istediğiniz radyan cinsinden açı.' },
        },
    },
    EVEN: {
        description: 'Bir sayıyı en yakın çift tam sayıya yukarı yuvarlar',
        abstract: 'Bir sayıyı en yakın çift tam sayıya yukarı yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/even-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlanacak değer.' },
        },
    },
    EXP: {
        description: 'Verilen bir sayının üssünün e sayısının üssü olarak kullanılması ile oluşan sonucu verir',
        abstract: 'Verilen bir sayının üssünün e sayısının üssü olarak kullanılması ile oluşan sonucu verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/exp-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'e tabanına uygulanan üs.' },
        },
    },
    FACT: {
        description: 'Bir sayının faktöriyelini verir',
        abstract: 'Bir sayının faktöriyelini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/fact-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Faktöriyelini almak istediğiniz negatif olmayan sayı. sayı tam sayı değilse ondalık kısmı kesilir.' },
        },
    },
    FACTDOUBLE: {
        description: 'Bir sayının çift faktöriyelini verir',
        abstract: 'Bir sayının çift faktöriyelini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/factdouble-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Çift faktöriyelini almak istediğiniz negatif olmayan sayı. sayı tam sayı değilse ondalık kısmı kesilir.' },
        },
    },
    FLOOR: {
        description: 'Bir sayıyı sıfıra doğru aşağı yuvarlar',
        abstract: 'Bir sayıyı sıfıra doğru aşağı yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/floor-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz değer.' },
            significance: { name: 'anlam', detail: 'Yuvarlamak istediğiniz kat.' },
        },
    },
    FLOOR_MATH: {
        description: 'Bir sayıyı aşağı doğru en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar',
        abstract: 'Bir sayıyı aşağı doğru en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/floor-math-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz değer.' },
            significance: { name: 'anlam', detail: 'Yuvarlamak istediğiniz kat.' },
            mode: { name: 'mod', detail: 'Negatif sayılar için sayının sıfıra doğru mu yoksa sıfırdan ıraksayarak mı yuvarlanacağını denetler.' },
        },
    },
    FLOOR_PRECISE: {
        description: 'Bir sayıyı aşağı doğru en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar. Sayının işaretinden bağımsız olarak sayı aşağı yuvarlanır.',
        abstract: 'Bir sayıyı aşağı doğru en yakın tam sayıya veya en yakın anlamlı sayı katına yuvarlar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/floor-precise-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz değer.' },
            significance: { name: 'anlam', detail: 'Yuvarlamak istediğiniz kat.' },
        },
    },
    GCD: {
        description: 'En büyük ortak böleni döndürür',
        abstract: 'En büyük ortak böleni döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gcd-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'En büyük ortak böleni bulunacak ilk sayı; virgülle ayrılmış parametreler yerine tek bir dizi veya bir dizi başvurusu da kullanabilirsiniz.' },
            number2: { name: 'sayı2', detail: 'En büyük ortak böleni bulunacak ikinci sayı. Bu şekilde 255 adede kadar sayı belirtilebilir.' },
        },
    },
    INT: {
        description: 'Bir sayıyı en yakın tam sayıya aşağı yuvarlar',
        abstract: 'Bir sayıyı en yakın tam sayıya aşağı yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/int-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Bir tam sayıya aşağı yuvarlamak istediğiniz gerçek sayı.' },
        },
    },
    ISO_CEILING: {
        description: 'En yakın tam sayıya veya en yakın anlamlı sayı katına yukarı yuvarlanmış bir sayı döndürür',
        abstract: 'En yakın tam sayıya veya en yakın anlamlı sayı katına yukarı yuvarlanmış bir sayı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/iso-ceiling-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz değer.' },
            significance: { name: 'anlam', detail: 'Yuvarlamak istediğiniz kat.' },
        },
    },
    LCM: {
        description: 'En küçük ortak katı döndürür',
        abstract: 'En küçük ortak katı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/lcm-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'En küçük ortak katı bulunacak ilk sayı; virgülle ayrılmış parametreler yerine tek bir dizi veya bir dizi başvurusu da kullanabilirsiniz.' },
            number2: { name: 'sayı2', detail: 'En küçük ortak katı bulunacak ikinci sayı. Bu şekilde 255 adede kadar sayı belirtilebilir.' },
        },
    },
    LN: {
        description: 'Bir sayının doğal logaritmasını verir',
        abstract: 'Bir sayının doğal logaritmasını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ln-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Doğal logaritmasını almak istediğiniz pozitif gerçek sayı.' },
        },
    },
    LOG: {
        description: 'Bir sayının belirttiğiniz tabandaki logaritmasını verir',
        abstract: 'Bir sayının belirttiğiniz tabandaki logaritmasını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/log-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Logaritmasını almak istediğiniz pozitif gerçek sayı.' },
            base: { name: 'taban', detail: 'Logaritma tabanı. taban atlanırsa 10 olduğu varsayılır.' },
        },
    },
    LOG10: {
        description: 'Bir sayının 10 tabanında logaritmasını verir',
        abstract: 'Bir sayının 10 tabanında logaritmasını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/log10-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: '10 tabanında logaritmasını almak istediğiniz pozitif gerçek sayı.' },
        },
    },
    MDETERM: {
        description: 'Bir dizinin matris determinantını verir',
        abstract: 'Bir dizinin matris determinantını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mdeterm-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Eşit sayıda satır ve sütuna sahip sayısal bir dizi.' },
        },
    },
    MINVERSE: {
        description: 'Bir dizinin ters matrisini verir',
        abstract: 'Bir dizinin ters matrisini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/minverse-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Eşit sayıda satır ve sütuna sahip sayısal bir dizi.' },
        },
    },
    MMULT: {
        description: 'İki dizinin matris çarpımını verir',
        abstract: 'İki dizinin matris çarpımını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mmult-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'Çarpmak istediğiniz diziler.' },
            array2: { name: 'dizi2', detail: 'Çarpmak istediğiniz diziler.' },
        },
    },
    MOD: {
        description: 'sayı değerinin bölen değerine bölünmesinden kalanı verir. Sonuç, bölen ile aynı işarete sahiptir.',
        abstract: 'Bölme işleminden kalanı verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mod-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Kalanını bulmak istediğiniz sayı.' },
            divisor: { name: 'bölen', detail: 'sayı değerini bölmek istediğiniz sayı.' },
        },
    },
    MROUND: {
        description: 'İstenen katsayıya yuvarlanmış bir sayı döndürür',
        abstract: 'İstenen katsayıya yuvarlanmış bir sayı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mround-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlanacak değer.' },
            multiple: { name: 'katsayı', detail: 'sayı değerini yuvarlamak istediğiniz katsayı.' },
        },
    },
    MULTINOMIAL: {
        description: 'Bir sayı kümesinin çok terimli değerini döndürür',
        abstract: 'Bir sayı kümesinin çok terimli değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/multinomial-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Hesaplamada kullanılacak ilk değer veya aralık.' },
            number2: { name: 'sayı2', detail: 'Hesaplamalarda kullanılacak ek değerler veya aralıklar.' },
        },
    },
    MUNIT: {
        description: 'Belirtilen boyut için birim matris döndürür',
        abstract: 'Belirtilen boyut için birim matris döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/munit-function',
            },
        ],
        functionParameter: {
            dimension: { name: 'boyut', detail: 'boyut, döndürmek istediğiniz birim matrisin boyutunu belirten bir tam sayıdır. Bir dizi döndürür. Boyut sıfırdan büyük olmalıdır.' },
        },
    },
    ODD: {
        description: 'Bir sayıyı en yakın tek tam sayıya yukarı yuvarlar',
        abstract: 'Bir sayıyı en yakın tek tam sayıya yukarı yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/odd-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlanacak değer.' },
        },
    },
    PI: {
        description: 'Pi değerini verir',
        abstract: 'Pi değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/pi-function',
            },
        ],
        functionParameter: {
        },
    },
    POWER: {
        description: 'Üssü alınmış sayının sonucunu verir.',
        abstract: 'Üssü alınmış sayının sonucunu verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/power-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Taban sayısı. Herhangi bir gerçek sayı olabilir.' },
            power: { name: 'üs', detail: 'Taban sayının yükseltildiği üs.' },
        },
    },
    PRODUCT: {
        description: 'Bağımsız değişken olarak verilen tüm sayıları çarpar ve çarpımı döndürür.',
        abstract: 'Bağımsız değişkenlerini çarpar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/product-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Çarpmak istediğiniz ilk sayı veya aralık.' },
            number2: { name: 'sayı2', detail: 'Çarpmak istediğiniz ek sayılar veya aralıklar; en fazla 255 bağımsız değişken olabilir.' },
        },
    },
    QUOTIENT: {
        description: 'Bir bölmenin tam sayı kısmını döndürür',
        abstract: 'Bir bölmenin tam sayı kısmını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/quotient-function',
            },
        ],
        functionParameter: {
            numerator: { name: 'pay', detail: 'Bölünen.' },
            denominator: { name: 'payda', detail: 'Bölen.' },
        },
    },
    RADIANS: {
        description: 'Dereceyi radyana dönüştürür',
        abstract: 'Dereceyi radyana dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/radians-function',
            },
        ],
        functionParameter: {
            angle: { name: 'açı', detail: 'Dönüştürmek istediğiniz derece cinsinden açı.' },
        },
    },
    RAND: {
        description: '0 ile 1 arasında rastgele bir sayı verir',
        abstract: '0 ile 1 arasında rastgele bir sayı verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rand-function',
            },
        ],
        functionParameter: {
        },
    },
    RANDARRAY: {
        description: '0 ile 1 arasında rastgele sayılardan oluşan bir dizi döndürür. Ancak doldurulacak satır ve sütun sayısını, en küçük ve en büyük değerleri ve tam sayı mı yoksa ondalık değer mi döndürüleceğini belirtebilirsiniz.',
        abstract: '0 ile 1 arasında rastgele sayılardan oluşan bir dizi döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/randarray-function',
            },
        ],
        functionParameter: {
            rows: { name: 'satırlar', detail: 'Döndürülecek satır sayısı.' },
            columns: { name: 'sütunlar', detail: 'Döndürülecek sütun sayısı.' },
            min: { name: 'min', detail: 'Döndürmek istediğiniz en küçük sayı.' },
            max: { name: 'maks', detail: 'Döndürmek istediğiniz en büyük sayı.' },
            wholeNumber: { name: 'tamsayı', detail: 'Tam sayı veya ondalık değer döndürür.' },
        },
    },
    RANDBETWEEN: {
        description: 'Belirttiğiniz sayılar arasında rastgele bir sayı döndürür',
        abstract: 'Belirttiğiniz sayılar arasında rastgele bir sayı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/randbetween-function',
            },
        ],
        functionParameter: {
            bottom: { name: 'alt', detail: 'RANDBETWEEN işlevinin döndüreceği en küçük tam sayı.' },
            top: { name: 'üst', detail: 'RANDBETWEEN işlevinin döndüreceği en büyük tam sayı.' },
        },
    },
    ROMAN: {
        description: 'Arap rakamlarını metin biçimiyle Roma rakamlarına dönüştürür',
        abstract: 'Arap rakamlarını metin biçimiyle Roma rakamlarına dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/roman-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz Arap rakamı.' },
            form: { name: 'form', detail: 'İstediğiniz Roma rakamı türünü belirten bir sayı. Roma rakamı stili Klasik stilden Basitleştirilmiş stile doğru değişir ve form değeri arttıkça daha kısa hale gelir.' },
        },
    },
    ROUND: {
        description: 'Sayıyı belirli sayıdaki rakama yuvarlar',
        abstract: 'Sayıyı belirli sayıdaki rakama yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/round-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz sayı.' },
            numDigits: { name: 'sayı_rakamlar', detail: 'sayı bağımsız değişkenini yuvarlamak istediğiniz rakam sayısı.' },
        },
    },
    ROUNDBANK: {
        description: 'Bir sayıyı bankacı yuvarlaması yöntemine göre yuvarlar',
        abstract: 'Bir sayıyı bankacı yuvarlaması yöntemine göre yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: '',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Bankacı yuvarlaması ile yuvarlamak istediğiniz sayı.' },
            numDigits: { name: 'sayı_rakamlar', detail: 'Bankacı yuvarlaması ile yuvarlamak istediğiniz rakam sayısı.' },
        },
    },
    ROUNDDOWN: {
        description: 'Bir sayıyı sıfıra doğru aşağı yuvarlar',
        abstract: 'Bir sayıyı sıfıra doğru aşağı yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rounddown-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz sayı.' },
            numDigits: { name: 'sayı_rakamlar', detail: 'sayı bağımsız değişkenini yuvarlamak istediğiniz rakam sayısı.' },
        },
    },
    ROUNDUP: {
        description: 'Bir sayıyı sıfırdan ıraksayarak yukarı yuvarlar',
        abstract: 'Bir sayıyı sıfırdan ıraksayarak yukarı yuvarlar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/roundup-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlamak istediğiniz sayı.' },
            numDigits: { name: 'sayı_rakamlar', detail: 'sayı bağımsız değişkenini yuvarlamak istediğiniz rakam sayısı.' },
        },
    },
    SEC: {
        description: 'Bir açının sekant değerini verir',
        abstract: 'Bir açının sekant değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sec-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'sayı, sekantı istenen radyan cinsinden açıdır.' },
        },
    },
    SECH: {
        description: 'Bir açının hiperbolik sekant değerini verir',
        abstract: 'Bir açının hiperbolik sekant değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sech-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'sayı, hiperbolik sekantı istenen radyan cinsinden açıdır.' },
        },
    },
    SERIESSUM: {
        description: 'Formüle dayalı kuvvet serisinin toplamını döndürür',
        abstract: 'Formüle dayalı kuvvet serisinin toplamını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/seriessum-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'Kuvvet serisi için giriş değeri.' },
            n: { name: 'n', detail: 'x değerini yükseltmek istediğiniz başlangıç kuvveti.' },
            m: { name: 'm', detail: 'Serideki her terim için n değerinin artırılacağı adım.' },
            coefficients: { name: 'katsayılar', detail: "x'in her ardışık kuvvetinin çarpıldığı katsayılar kümesi." },
        },
    },
    SEQUENCE: {
        description: 'Bir dizide 1, 2, 3, 4 gibi ardışık sayılardan oluşan bir liste oluşturur',
        abstract: 'Bir dizide 1, 2, 3, 4 gibi ardışık sayılardan oluşan bir liste oluşturur',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sequence-function',
            },
        ],
        functionParameter: {
            rows: { name: 'satırlar', detail: 'Döndürülecek satır sayısı.' },
            columns: { name: 'sütunlar', detail: 'Döndürülecek sütun sayısı.' },
            start: { name: 'başlangıç', detail: 'Dizideki ilk sayı.' },
            step: { name: 'artış', detail: 'Dizide bir sonraki değerde yapılacak artış miktarı.' },
        },
    },
    SIGN: {
        description: 'Bir sayının işaretini verir',
        abstract: 'Bir sayının işaretini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sign-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Herhangi bir gerçek sayı.' },
        },
    },
    SIN: {
        description: 'Verilen açının sinüsünü verir',
        abstract: 'Verilen açının sinüsünü verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sin-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Sinüsünü almak istediğiniz radyan cinsinden açı.' },
        },
    },
    SINH: {
        description: 'Bir sayının hiperbolik sinüsünü verir',
        abstract: 'Bir sayının hiperbolik sinüsünü verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sinh-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Herhangi bir gerçek sayı.' },
        },
    },
    SQRT: {
        description: 'Pozitif bir karekök verir',
        abstract: 'Pozitif bir karekök verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sqrt-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Karekökünü almak istediğiniz sayı.' },
        },
    },
    SQRTPI: {
        description: '(sayı * pi) ifadesinin karekökünü döndürür',
        abstract: '(sayı * pi) ifadesinin karekökünü döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sqrtpi-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'pi sayısıyla çarpılacak sayı.' },
        },
    },
    SUBTOTAL: {
        description: 'Bir liste veya veritabanından bir alt toplam verir.',
        abstract: 'Bir liste veya veritabanından bir alt toplam verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/subtotal-function',
            },
        ],
        functionParameter: {
            functionNum: { name: 'işlev_sayısı', detail: 'Alt toplam için hangi işlevin kullanılacağını belirten 1-11 veya 101-111 arasındaki sayı. 1-11 el ile gizlenmiş satırları içerir, 101-111 ise bunları hariç tutar; filtrelenmiş hücreler her zaman hariç tutulur.' },
            ref1: { name: 'başv1', detail: 'Alt toplamını almak istediğiniz ilk adlandırılmış aralık veya başvuru.' },
            ref2: { name: 'başv2', detail: 'Alt toplamını almak istediğiniz 2 ile 254 arasındaki adlandırılmış aralıklar veya başvurular.' },
        },
    },
    SUM: {
        description: 'Tek tek değerleri, hücre başvurularını, aralıkları veya üçünün bir karışımını toplayabilirsiniz.',
        abstract: 'Bağımsız değişkenlerini toplar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sum-function',
            },
        ],
        functionParameter: {
            number1: {
                name: 'sayı1',
                detail: 'Toplamak istediğiniz ilk sayı. Sayı; 4 gibi bir değer, B6 gibi bir hücre başvurusu veya B2:B8 gibi bir hücre aralığı olabilir.',
            },
            number2: {
                name: 'sayı2',
                detail: 'Bu, toplamak istediğiniz ikinci sayıdır. Bu şekilde 255 adede kadar sayı belirtebilirsiniz.',
            },
        },
    },
    SUMIF: {
        description: 'Bir aralıktaki, belirttiğiniz ölçütü karşılayan değerleri toplar.',
        abstract: 'Belirli bir ölçütle belirtilen hücreleri toplar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sumif-function',
            },
        ],
        functionParameter: {
            range: {
                name: 'aralık',
                detail: 'Ölçüte göre değerlendirilmesini istediğiniz hücre aralığı.',
            },
            criteria: {
                name: 'ölçüt',
                detail: 'Hangi hücrelerin toplanacağını tanımlayan sayı, ifade, hücre başvurusu, metin veya işlev biçimindeki ölçüt. Joker karakterler eklenebilir: herhangi bir tek karakteri eşleştirmek için soru işareti (?), herhangi bir karakter dizisini eşleştirmek için yıldız (*). Gerçek bir soru işareti veya yıldız işareti bulmak istiyorsanız karakterin önüne yaklaşık işareti (~) yazın.',
            },
            sumRange: {
                name: 'toplam_aralığı',
                detail: 'aralık bağımsız değişkeninde belirtilenlerden farklı hücreleri toplamak istiyorsanız toplanacak gerçek hücreler. toplam_aralığı bağımsız değişkeni atlanırsa, Excel aralık bağımsız değişkeninde belirtilen hücreleri (ölçütün uygulandığı aynı hücreleri) toplar.',
            },
        },
    },
    SUMIFS: {
        description: 'Birden çok ölçütü karşılayan tüm bağımsız değişkenlerini toplar.',
        abstract: 'Birden çok ölçütü karşılayan tüm bağımsız değişkenlerini toplar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sumifs-function',
            },
        ],
        functionParameter: {
            sumRange: { name: 'toplam_aralığı', detail: 'Toplanacak hücre aralığı.' },
            criteriaRange1: { name: 'ölçüt_aralığı1', detail: 'ölçüt1 kullanılarak test edilen aralık. ölçüt_aralığı1 ve ölçüt1, bir aralığın belirli bir ölçüte göre arandığı bir arama çifti oluşturur. Aralıktaki öğeler bulunduğunda, toplam_aralığı içindeki karşılık gelen değerleri toplanır.' },
            criteria1: { name: 'ölçüt1', detail: 'ölçüt_aralığı1 içindeki hangi hücrelerin toplanacağını tanımlayan ölçüt. Örneğin ölçüt 32, ">32", B4, "elma" veya "32" olarak girilebilir.' },
            criteriaRange2: { name: 'ölçüt_aralığı2', detail: 'Ek aralıklar. En fazla 127 aralık çifti girebilirsiniz.' },
            criteria2: { name: 'ölçüt2', detail: 'Ek ilişkili ölçütler. En fazla 127 ölçüt çifti girebilirsiniz.' },
        },
    },
    SUMPRODUCT: {
        description: 'Karşılık gelen dizi bileşenlerinin çarpımlarının toplamını verir',
        abstract: 'Karşılık gelen dizi bileşenlerinin çarpımlarının toplamını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sumproduct-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi1', detail: 'Bileşenlerini önce çarpıp sonra toplamak istediğiniz ilk dizi bağımsız değişkeni.' },
            array2: { name: 'dizi2', detail: 'Bileşenlerini önce çarpıp sonra toplamak istediğiniz 2 ile 255 arasındaki dizi bağımsız değişkenleri.' },
        },
    },
    SUMSQ: {
        description: 'Bağımsız değişkenlerin karelerinin toplamını verir',
        abstract: 'Bağımsız değişkenlerin karelerinin toplamını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sumsq-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Karesi alınacak ilk sayı; virgülle ayrılmış parametreler yerine tek bir dizi veya bir dizi başvurusu da kullanabilirsiniz.' },
            number2: { name: 'sayı2', detail: 'Karesi alınıp toplanacak ikinci sayı. Bu şekilde 255 adede kadar sayı belirtilebilir.' },
        },
    },
    SUMX2MY2: {
        description: 'İki dizide karşılık gelen değerlerin kareleri arasındaki farkların toplamını verir',
        abstract: 'İki dizide karşılık gelen değerlerin kareleri arasındaki farkların toplamını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sumx2my2-function',
            },
        ],
        functionParameter: {
            arrayX: { name: 'dizi_x', detail: 'İlk değerler dizisi veya aralığı.' },
            arrayY: { name: 'dizi_y', detail: 'İkinci değerler dizisi veya aralığı.' },
        },
    },
    SUMX2PY2: {
        description: 'İki dizide karşılık gelen değerlerin karelerinin toplamlarının toplamını verir',
        abstract: 'İki dizide karşılık gelen değerlerin karelerinin toplamlarının toplamını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sumx2py2-function',
            },
        ],
        functionParameter: {
            arrayX: { name: 'dizi_x', detail: 'İlk değerler dizisi veya aralığı.' },
            arrayY: { name: 'dizi_y', detail: 'İkinci değerler dizisi veya aralığı.' },
        },
    },
    SUMXMY2: {
        description: 'İki dizide karşılık gelen değerlerin farklarının kareleri toplamını verir',
        abstract: 'İki dizide karşılık gelen değerlerin farklarının kareleri toplamını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sumxmy2-function',
            },
        ],
        functionParameter: {
            arrayX: { name: 'dizi_x', detail: 'İlk değerler dizisi veya aralığı.' },
            arrayY: { name: 'dizi_y', detail: 'İkinci değerler dizisi veya aralığı.' },
        },
    },
    TAN: {
        description: 'Bir sayının tanjantını verir.',
        abstract: 'Bir sayının tanjantını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/tan-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Tanjantını almak istediğiniz radyan cinsinden açı.' },
        },
    },
    TANH: {
        description: 'Bir sayının hiperbolik tanjantını verir.',
        abstract: 'Bir sayının hiperbolik tanjantını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/tanh-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Herhangi bir gerçek sayı.' },
        },
    },
    TRUNC: {
        description: 'Bir sayıyı ondalık kısmını kaldırarak tam sayıya keser',
        abstract: 'Bir sayıyı ondalık kısmını kaldırarak tam sayıya keser',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/trunc-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Kesmek istediğiniz sayı.' },
            numDigits: { name: 'sayı_rakamlar', detail: 'Kesme duyarlılığını belirten bir sayı. sayı_rakamlar için varsayılan değer 0 (sıfır) olur.' },
        },
    },
};

export default locale;
