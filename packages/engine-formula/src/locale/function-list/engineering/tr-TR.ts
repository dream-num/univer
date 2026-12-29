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
    BESSELI: {
        description: 'In(x) değiştirilmiş Bessel işlevini döndürür.',
        abstract: 'In(x) değiştirilmiş Bessel işlevini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/besseli-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'İşlevin hesaplanacağı değer.' },
            n: { name: 'n', detail: 'Bessel işlevinin derecesi. n bir tam sayı değilse kesirli kısmı atılır.' },
        },
    },
    BESSELJ: {
        description: 'Jn(x) Bessel işlevini döndürür.',
        abstract: 'Jn(x) Bessel işlevini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/besselj-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'İşlevin hesaplanacağı değer.' },
            n: { name: 'n', detail: 'Bessel işlevinin derecesi. n bir tam sayı değilse kesirli kısmı atılır.' },
        },
    },
    BESSELK: {
        description: 'Kn(x) değiştirilmiş Bessel işlevini döndürür.',
        abstract: 'Kn(x) değiştirilmiş Bessel işlevini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/besselk-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'İşlevin hesaplanacağı değer.' },
            n: { name: 'n', detail: 'Bessel işlevinin derecesi. n bir tam sayı değilse kesirli kısmı atılır.' },
        },
    },
    BESSELY: {
        description: 'Yn(x) Bessel işlevini döndürür.',
        abstract: 'Yn(x) Bessel işlevini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bessely-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'İşlevin hesaplanacağı değer.' },
            n: { name: 'n', detail: 'Bessel işlevinin derecesi. n bir tam sayı değilse kesirli kısmı atılır.' },
        },
    },
    BIN2DEC: {
        description: 'İkilik düzendeki bir sayıyı onluk düzene dönüştürür.',
        abstract: 'İkilik düzendeki bir sayıyı onluk düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bin2dec-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz ikilik düzendeki sayı.' },
        },
    },
    BIN2HEX: {
        description: 'İkilik düzendeki bir sayıyı onaltılık düzene dönüştürür.',
        abstract: 'İkilik düzendeki bir sayıyı onaltılık düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bin2hex-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz ikilik düzendeki sayı.' },
            places: { name: 'basamak', detail: 'Kullanılacak karakter sayısı.' },
        },
    },
    BIN2OCT: {
        description: 'İkilik düzendeki bir sayıyı sekizlik düzene dönüştürür.',
        abstract: 'İkilik düzendeki bir sayıyı sekizlik düzene dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bin2oct-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Gerekli. Dönüştürmek istediğiniz ikilik düzendeki sayı. sayı en fazla 10 karakter (10 bit) içerebilir. En anlamlı bit işaret bitidir; kalan 9 bit büyüklük bitleridir. Negatif sayılar ikiye tümleme gösterimiyle temsil edilir.' },
            places: { name: 'basamak', detail: 'İsteğe bağlı. Kullanılacak karakter sayısı. basamak atlanırsa BIN2OCT gereken en az karakter sayısını kullanır. basamak, döndürülen değerin başına 0 (sıfır) eklemek için kullanışlıdır.' },
        },
    },
    BITAND: {
        description: 'İki sayının bit tabanlı bir \'Ve\' değerini döndürür.',
        abstract: 'İki sayının bit tabanlı bir \'Ve\' değerini döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bitand-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Gerekli. Ondalık biçimde olmalı ve 0\'dan büyük veya 0\'a eşit olmalıdır.' },
            number2: { name: 'sayı2', detail: 'Gerekli. Ondalık biçimde olmalı ve 0\'dan büyük veya 0\'a eşit olmalıdır.' },
        },
    },
    BITLSHIFT: {
        description: 'Bir sayıyı kaydırma_miktarı bit kadar sola kaydırılmış olarak döndürür.',
        abstract: 'Bir sayıyı kaydırma_miktarı bit kadar sola kaydırılmış olarak döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bitlshift-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'sayı, 0\'dan büyük veya 0\'a eşit bir tam sayı olmalıdır.' },
            shiftAmount: { name: 'kaydırma_miktarı', detail: 'kaydırma_miktarı bir tam sayı olmalıdır.' },
        },
    },
    BITOR: {
        description: 'İki sayının bit tabanlı bir \'Veya\' değerini döndürür.',
        abstract: 'İki sayının bit tabanlı bir \'Veya\' değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bitor-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Ondalık biçimde olmalı ve 0\'dan büyük veya 0\'a eşit olmalıdır.' },
            number2: { name: 'sayı2', detail: 'Ondalık biçimde olmalı ve 0\'dan büyük veya 0\'a eşit olmalıdır.' },
        },
    },
    BITRSHIFT: {
        description: 'Bir sayıyı kaydırma_miktarı bit kadar sağa kaydırılmış olarak döndürür.',
        abstract: 'Bir sayıyı kaydırma_miktarı bit kadar sağa kaydırılmış olarak döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bitrshift-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'sayı, 0\'dan büyük veya 0\'a eşit bir tam sayı olmalıdır.' },
            shiftAmount: { name: 'kaydırma_miktarı', detail: 'kaydırma_miktarı bir tam sayı olmalıdır.' },
        },
    },
    BITXOR: {
        description: 'İki sayının bit tabanlı bir \'Özel Veya\' değerini döndürür.',
        abstract: 'İki sayının bit tabanlı bir \'Özel Veya\' değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bitxor-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'Ondalık biçimde olmalı ve 0\'dan büyük veya 0\'a eşit olmalıdır.' },
            number2: { name: 'sayı2', detail: 'Ondalık biçimde olmalı ve 0\'dan büyük veya 0\'a eşit olmalıdır.' },
        },
    },
    COMPLEX: {
        description: 'Gerçel ve sanal katsayıları bir karmaşık sayıya dönüştürür.',
        abstract: 'Gerçel ve sanal katsayıları bir karmaşık sayıya dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/complex-function',
            },
        ],
        functionParameter: {
            realNum: { name: 'gerçel_sayı', detail: 'Karmaşık sayının gerçel katsayısı.' },
            iNum: { name: 'karm_sayı', detail: 'Karmaşık sayının sanal katsayısı.' },
            suffix: { name: 'sonek', detail: 'Karmaşık sayının sanal kısmı için sonek. Atlanırsa sonek "i" olarak kabul edilir.' },
        },
    },
    CONVERT: {
        description: 'Bir sayıyı bir ölçü sisteminden diğerine dönüştürür.',
        abstract: 'Bir sayıyı bir ölçü sisteminden diğerine dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/convert-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'ilk_birim cinsinden dönüştürülecek değer.' },
            fromUnit: { name: 'ilk_birim', detail: 'sayı için birim.' },
            toUnit: { name: 'son_birim', detail: 'Sonuç için birim.' },
        },
    },
    DEC2BIN: {
        description: 'Onluk düzendeki bir sayıyı ikilik düzene dönüştürür.',
        abstract: 'Onluk düzendeki bir sayıyı ikilik düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dec2bin-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz onlu tam sayı.' },
            places: { name: 'basamak', detail: 'Kullanılacak karakter sayısı.' },
        },
    },
    DEC2HEX: {
        description: 'Onluk düzendeki bir sayıyı onaltılık düzene dönüştürür.',
        abstract: 'Onluk düzendeki bir sayıyı onaltılık düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dec2hex-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz onlu tam sayı.' },
            places: { name: 'basamak', detail: 'Kullanılacak karakter sayısı.' },
        },
    },
    DEC2OCT: {
        description: 'Onluk düzendeki bir sayıyı sekizlik düzene dönüştürür.',
        abstract: 'Onluk düzendeki bir sayıyı sekizlik düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dec2oct-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz onlu tam sayı.' },
            places: { name: 'basamak', detail: 'Kullanılacak karakter sayısı.' },
        },
    },
    DELTA: {
        description: 'İki değerin eşit olup olmadığını sınar.',
        abstract: 'İki değerin eşit olup olmadığını sınar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/delta-function',
            },
        ],
        functionParameter: {
            number1: { name: 'sayı1', detail: 'İlk sayı.' },
            number2: { name: 'sayı2', detail: 'İkinci sayı. Atlanırsa sayı2 sıfır olarak kabul edilir.' },
        },
    },
    ERF: {
        description: 'Hata işlevini döndürür.',
        abstract: 'Hata işlevini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/erf-function',
            },
        ],
        functionParameter: {
            lowerLimit: { name: 'alt_sınır', detail: 'ERF işlevini tümleştirmek için alt sınır.' },
            upperLimit: { name: 'üst_sınır', detail: 'ERF işlevini tümleştirmek için üst sınır. Atlanırsa ERF sıfır ile alt_sınır arasında tümleştirme yapar.' },
        },
    },
    ERF_PRECISE: {
        description: 'Hata işlevini döndürür.',
        abstract: 'Hata işlevini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/erf-precise-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ERF.PRECISE işlevini tümleştirmek için alt sınır.' },
        },
    },
    ERFC: {
        description: 'Tümleyici hata işlevini döndürür.',
        abstract: 'Tümleyici hata işlevini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/erfc-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ERFC işlevini tümleştirmek için alt sınır.' },
        },
    },
    ERFC_PRECISE: {
        description: 'x ile sonsuz arasında tümleştirilmiş tamamlayıcı ERF işlevini döndürür.',
        abstract: 'x ile sonsuz arasında tümleştirilmiş tamamlayıcı ERF işlevini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/erfc-precise-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ERFC.PRECISE işlevini tümleştirmek için alt sınır.' },
        },
    },
    GESTEP: {
        description: 'Bir sayının sınır değerden büyük veya ona eşit olup olmadığını sınar.',
        abstract: 'Bir sayının sınır değerden büyük olup olmadığını sınar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/gestep-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'sınır_değer ile sınanacak değer.' },
            step: { name: 'sınır_değer', detail: 'Sınır değer. sınır_değer belirtilmezse GESTEP sıfır kullanır.' },
        },
    },
    HEX2BIN: {
        description: 'Onaltılık düzendeki bir sayıyı ikilik düzene dönüştürür.',
        abstract: 'Onaltılık düzendeki bir sayıyı ikilik düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/hex2bin-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz onaltılık düzendeki sayı.' },
            places: { name: 'basamak', detail: 'Kullanılacak karakter sayısı.' },
        },
    },
    HEX2DEC: {
        description: 'Onaltılık düzendeki bir sayıyı onluk düzene dönüştürür.',
        abstract: 'Onaltılık düzendeki bir sayıyı onluk düzene çevirir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/hex2dec-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz onaltılık düzendeki sayı.' },
        },
    },
    HEX2OCT: {
        description: 'Onaltılık düzendeki bir sayıyı sekizlik düzene dönüştürür.',
        abstract: 'Onaltılık düzendeki bir sayıyı sekizlik düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/hex2oct-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz onaltılık düzendeki sayı.' },
            places: { name: 'basamak', detail: 'Kullanılacak karakter sayısı.' },
        },
    },
    IMABS: {
        description: 'Bir karmaşık sayının mutlak değerini (modülünü) döndürür.',
        abstract: 'Bir karmaşık sayının mutlak değerini (modülünü) döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imabs-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Mutlak değeri istenen karmaşık sayı.' },
        },
    },
    IMAGINARY: {
        description: 'Bir karmaşık sayının sanal katsayısını döndürür.',
        abstract: 'Bir karmaşık sayının sanal katsayısını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imaginary-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Sanal katsayısı istenen karmaşık sayı.' },
        },
    },
    IMARGUMENT: {
        description: 'Bir karmaşık sayının radyan cinsinden ifade edilen theta (θ) argüman açısını döndürür.',
        abstract: 'Radyan cinsinden ifade edilen theta (θ) argümanını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imargument-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'theta (θ) argümanı istenen karmaşık sayı.' },
        },
    },
    IMCONJUGATE: {
        description: 'Bir karmaşık sayının karmaşık eşleniğini döndürür.',
        abstract: 'Bir karmaşık sayının eşleniğini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imconjugate-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Eşleneği istenen karmaşık sayı.' },
        },
    },
    IMCOS: {
        description: 'Bir karmaşık sayının kosinüsünü döndürür.',
        abstract: 'Bir karmaşık sayının kosinüs değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imcos-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Kosinüsü istenen karmaşık sayı.' },
        },
    },
    IMCOSH: {
        description: 'Bir karmaşık sayının hiperbolik kosinüsünü döndürür.',
        abstract: 'Bir karmaşık sayının hiperbolik kosinüs değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imcosh-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Hiperbolik kosinüsü istenen karmaşık sayı.' },
        },
    },
    IMCOT: {
        description: 'Bir karmaşık sayının kotanjantını döndürür.',
        abstract: 'Bir karmaşık sayının kotanjant değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imcot-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Kotanjantı istenen karmaşık sayı.' },
        },
    },
    IMCOTH: {
        description: 'IMCOTH işlevi, verilen karmaşık sayının hiperbolik kotanjantını döndürür. Örneğin "x+yi" karmaşık sayısı için "coth(x+yi)" döndürür.',
        abstract: 'IMCOTH işlevi, verilen karmaşık sayının hiperbolik kotanjantını döndürür. Örneğin "x+yi" karmaşık sayısı için "coth(x+yi)" döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/9366256?hl=tr',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Hiperbolik kotanjantı istenen karmaşık sayı. COMPLEX işlevinin sonucu, sanal kısmı 0 olarak yorumlanan bir gerçel sayı veya x ve y değerlerinin sayısal olduğu "x+yi" biçiminde bir metin dizesi olabilir.' },
        },
    },
    IMCSC: {
        description: 'Bir karmaşık sayının kosekantını döndürür.',
        abstract: 'Bir karmaşık sayının kosekant değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imcsc-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Kosekantı istenen karmaşık sayı.' },
        },
    },
    IMCSCH: {
        description: 'Bir karmaşık sayının hiperbolik kosekantını döndürür.',
        abstract: 'Bir karmaşık sayının hiperbolik kosekant değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imcsch-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Hiperbolik kosekantı istenen karmaşık sayı.' },
        },
    },
    IMDIV: {
        description: 'x + yi veya x + yj metin biçimindeki iki karmaşık sayının bölümünü döndürür.',
        abstract: 'x + yi veya x + yj metin biçimindeki iki karmaşık sayının bölümünü döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imdiv-function',
            },
        ],
        functionParameter: {
            inumber1: { name: 'karmsayı1', detail: 'Gerekli. Karmaşık pay veya bölünen.' },
            inumber2: { name: 'karmsayı2', detail: 'Gerekli. Karmaşık payda veya bölen.' },
        },
    },
    IMEXP: {
        description: 'x + yi veya x + yj metin biçimindeki bir karmaşık sayının üssel değerini döndürür.',
        abstract: 'x + yi veya x + yj metin biçimindeki bir karmaşık sayının üssel değerini döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imexp-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Gerekli. Üssel değeri bulunacak karmaşık sayı.' },
        },
    },
    IMLN: {
        description: 'Bir karmaşık sayının doğal logaritmasını döndürür.',
        abstract: 'Bir karmaşık sayının doğal logaritmasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imln-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Doğal logaritması alınacak karmaşık sayı.' },
        },
    },
    IMLOG: {
        description: 'IMLOG işlevi, bir karmaşık sayının belirtilen tabandaki logaritmasını döndürür.',
        abstract: 'IMLOG işlevi, bir karmaşık sayının belirtilen tabandaki logaritmasını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/9366486?hl=tr',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Logaritma işlevinin giriş değeri. Gerçel sayı olarak yorumlanmak üzere düz sayı (örneğin 1) olarak veya hem gerçel hem de sanal katsayıları belirtmek için tırnak içinde metin olarak yazılabilir.' },
            base: { name: 'taban', detail: 'Logaritma hesaplanırken kullanılacak taban. Pozitif bir gerçel sayı olmalıdır.' },
        },
    },
    IMLOG10: {
        description: 'Bir karmaşık sayının 10 tabanında logaritmasını döndürür.',
        abstract: 'Bir karmaşık sayının 10 tabanında logaritmasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imlog10-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: '10 tabanında logaritması alınacak karmaşık sayı.' },
        },
    },
    IMLOG2: {
        description: 'Bir karmaşık sayının 2 tabanında logaritmasını döndürür.',
        abstract: 'Bir karmaşık sayının 2 tabanında logaritmasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imlog2-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: '2 tabanında logaritması alınacak karmaşık sayı.' },
        },
    },
    IMPOWER: {
        description: 'Bir karmaşık sayının tam sayı bir kuvvetini döndürür.',
        abstract: 'Bir karmaşık sayının tam sayı bir kuvvetini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/impower-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Kuvveti alınacak karmaşık sayı.' },
            number: { name: 'sayı', detail: 'Karmaşık sayının yükseltileceği kuvvet.' },
        },
    },
    IMPRODUCT: {
        description: '1 ile 255 arasındaki karmaşık sayının çarpımını döndürür.',
        abstract: '1 ile 255 arasındaki karmaşık sayının çarpımını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/improduct-function',
            },
        ],
        functionParameter: {
            inumber1: { name: 'karmsayı1', detail: 'Çarpımı yapılacak 1 ile 255 arasındaki karmaşık sayı.' },
            inumber2: { name: 'karmsayı2', detail: 'Çarpımı yapılacak 1 ile 255 arasındaki karmaşık sayı.' },
        },
    },
    IMREAL: {
        description: 'Bir karmaşık sayının gerçel katsayısını döndürür.',
        abstract: 'Bir karmaşık sayının gerçel katsayısını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imreal-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Gerçel katsayısı istenen karmaşık sayı.' },
        },
    },
    IMSEC: {
        description: 'Bir karmaşık sayının sekantını döndürür.',
        abstract: 'Bir karmaşık sayının sekant değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imsec-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Sekantı istenen karmaşık sayı.' },
        },
    },
    IMSECH: {
        description: 'Bir karmaşık sayının hiperbolik sekantını döndürür.',
        abstract: 'Bir karmaşık sayının hiperbolik sekant değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imsech-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Hiperbolik sekantı istenen karmaşık sayı.' },
        },
    },
    IMSIN: {
        description: 'Bir karmaşık sayının sinüsünü döndürür.',
        abstract: 'Bir karmaşık sayının sinüs değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imsin-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Sinüsü istenen karmaşık sayı.' },
        },
    },
    IMSINH: {
        description: 'Bir karmaşık sayının hiperbolik sinüsünü döndürür.',
        abstract: 'Bir karmaşık sayının hiperbolik sinüs değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imsinh-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Hiperbolik sinüsü istenen karmaşık sayı.' },
        },
    },
    IMSQRT: {
        description: 'Bir karmaşık sayının karekökünü döndürür.',
        abstract: 'Bir karmaşık sayının karekökünü döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imsqrt-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Karekökü istenen karmaşık sayı.' },
        },
    },
    IMSUB: {
        description: 'İki karmaşık sayının farkını döndürür.',
        abstract: 'İki karmaşık sayının farkını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imsub-function',
            },
        ],
        functionParameter: {
            inumber1: { name: 'karmsayı1', detail: 'karmsayı2 değerinin çıkarılacağı karmaşık sayı.' },
            inumber2: { name: 'karmsayı2', detail: 'karmsayı1 değerinden çıkarılacak karmaşık sayı.' },
        },
    },
    IMSUM: {
        description: 'Karmaşık sayıların toplamını döndürür.',
        abstract: 'Karmaşık sayıların toplamını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imsum-function',
            },
        ],
        functionParameter: {
            inumber1: { name: 'karmsayı1', detail: 'Toplanacak 1 ile 255 arasındaki karmaşık sayı.' },
            inumber2: { name: 'karmsayı2', detail: 'Toplanacak 1 ile 255 arasındaki karmaşık sayı.' },
        },
    },
    IMTAN: {
        description: 'Bir karmaşık sayının tanjantını döndürür.',
        abstract: 'Bir karmaşık sayının tanjant değerini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/imtan-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Tanjantı istenen karmaşık sayı.' },
        },
    },
    IMTANH: {
        description: 'IMTANH işlevi, verilen karmaşık sayının hiperbolik tanjantını döndürür. Örneğin "x+yi" karmaşık sayısı için "tanh(x+yi)" döndürür.',
        abstract: 'IMTANH işlevi, verilen karmaşık sayının hiperbolik tanjantını döndürür. Örneğin "x+yi" karmaşık sayısı için "tanh(x+yi)" döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/9366655?hl=tr',
            },
        ],
        functionParameter: {
            inumber: { name: 'karmsayı', detail: 'Hiperbolik tanjantı istenen karmaşık sayı. COMPLEX işlevinin sonucu, sanal kısmı 0 olarak yorumlanan bir gerçel sayı veya x ve y değerlerinin sayısal olduğu "x+yi" biçiminde bir metin dizesi olabilir.' },
        },
    },
    OCT2BIN: {
        description: 'Sekizlik düzendeki bir sayıyı ikilik düzene dönüştürür.',
        abstract: 'Sekizlik düzendeki bir sayıyı ikilik düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/oct2bin-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz sekizlik düzendeki sayı.' },
            places: { name: 'basamak', detail: 'Kullanılacak karakter sayısı.' },
        },
    },
    OCT2DEC: {
        description: 'Sekizlik düzendeki bir sayıyı onluk düzene dönüştürür.',
        abstract: 'Sekizlik düzendeki bir sayıyı onluk düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/oct2dec-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz sekizlik düzendeki sayı.' },
        },
    },
    OCT2HEX: {
        description: 'Sekizlik düzendeki bir sayıyı onaltılık düzene dönüştürür.',
        abstract: 'Sekizlik düzendeki bir sayıyı onaltılık düzene dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/oct2hex-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Dönüştürmek istediğiniz sekizlik düzendeki sayı.' },
            places: { name: 'basamak', detail: 'Kullanılacak karakter sayısı.' },
        },
    },
};

export default locale;
