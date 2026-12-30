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
    ASC: {
        description: 'Bir karakter dizesindeki tam genişlikli (çift bayt) İngilizce harfleri veya katakana karakterlerini yarı genişlikli (tek bayt) karakterlere dönüştürür.',
        abstract: 'Bir karakter dizesindeki tam genişlikli (çift bayt) İngilizce harfleri veya katakana karakterlerini yarı genişlikli (tek bayt) karakterlere dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/asc-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Değiştirmek istediğiniz metin veya metni içeren hücreye başvuru. metin tam genişlikli harf içermiyorsa değiştirilmez.' },
        },
    },
    ARRAYTOTEXT: {
        description: 'Belirtilen herhangi bir aralıktan metin değerlerinden oluşan bir dizi döndürür.',
        abstract: 'Belirtilen herhangi bir aralıktan metin değerlerinden oluşan bir dizi döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/arraytotext-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Metin olarak döndürülecek dizi.' },
            format: { name: 'biçim', detail: 'Döndürülen verinin biçimi. İki değerden biri olabilir:\n0 Varsayılan. Okunması kolay özlü biçim.\n1 Kaçış karakterleri ve satır sınırlayıcıları içeren katı biçim. Formül çubuğuna girildiğinde ayrıştırılabilen bir dize oluşturur. Boole, sayı ve hatalar dışında döndürülen dizeleri tırnak içine alır.' },
        },
    },
    BAHTTEXT: {
        description: 'Bir sayıyı ß (baht) para birimi biçimini kullanarak Tayca metne dönüştürür.',
        abstract: 'Bir sayıyı ß (baht) para birimi biçimini kullanarak Tayca metne dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/bahttext-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Metne dönüştürmek istediğiniz sayı, sayı içeren hücreye başvuru veya sonucu sayı olan formül.' },
        },
    },
    CHAR: {
        description: 'Kod numarasıyla belirtilen karakteri verir.',
        abstract: 'Kod numarasıyla belirtilen karakteri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/char-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Hangi karakteri istediğinizi belirten 1 ile 255 arasındaki sayı. Karakter, bilgisayarınız tarafından kullanılan karakter kümesinden alınır.' },
        },
    },
    CLEAN: {
        description: 'Metinden yazdırılamayan tüm karakterleri kaldırır.',
        abstract: 'Metinden yazdırılamayan tüm karakterleri kaldırır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/clean-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Yazdırılamayan karakterleri kaldırmak istediğiniz çalışma sayfası bilgisi.' },
        },
    },
    CODE: {
        description: 'Bir metin dizesindeki ilk karakter için sayısal bir kod verir.',
        abstract: 'Bir metin dizesindeki ilk karakter için sayısal bir kod verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/code-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'İlk karakterinin kodunu istediğiniz metin.' },
        },
    },
    CONCAT: {
        description: 'Birden çok aralıktan ve/veya dizeden gelen metni birleştirir ancak sınırlayıcı veya boşları yoksay bağımsız değişkenlerini içermez.',
        abstract: 'Birden çok aralıktan ve/veya dizeden gelen metni birleştirir ancak sınırlayıcı veya boşları yoksay bağımsız değişkenlerini içermez.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/concat-function',
            },
        ],
        functionParameter: {
            text1: { name: 'metin1', detail: 'Birleştirilecek metin öğesi. Bir dize veya hücre aralığı gibi dizelerden oluşan bir dizi.' },
            text2: { name: 'metin2', detail: 'Birleştirilecek ek metin öğeleri. Metin öğeleri için en fazla 253 metin bağımsız değişkeni olabilir. Her biri bir dize veya hücre aralığı gibi dizelerden oluşan bir dizi olabilir.' },
        },
    },
    CONCATENATE: {
        description: 'Birden fazla metin öğesini tek bir metin öğesinde birleştirir.',
        abstract: 'Birden fazla metin öğesini tek bir metin öğesinde birleştirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/concatenate-function',
            },
        ],
        functionParameter: {
            text1: { name: 'metin1', detail: 'Birleştirilecek ilk öğe. Öğe bir metin değeri, sayı veya hücre başvurusu olabilir.' },
            text2: { name: 'metin2', detail: 'Birleştirilecek ek metin öğeleri. Toplamda en fazla 8.192 karaktere kadar 255 öğe ekleyebilirsiniz.' },
        },
    },
    DBCS: {
        description: 'Bir karakter dizesindeki yarı genişlikli (tek bayt) İngilizce harfleri veya katakana karakterlerini tam genişlikli (çift bayt) karakterlere dönüştürür.',
        abstract: 'Bir karakter dizesindeki yarı genişlikli (tek bayt) İngilizce harfleri veya katakana karakterlerini tam genişlikli (çift bayt) karakterlere dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dbcs-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Değiştirmek istediğiniz metin veya metni içeren hücreye başvuru. metin yarı genişlikli İngilizce harf veya katakana içermiyorsa değiştirilmez.' },
        },
    },
    DOLLAR: {
        description: 'Bir sayıyı para biçimi kullanarak metne dönüştürür.',
        abstract: 'Bir sayıyı para biçimi kullanarak metne dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dollar-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Bir sayı, sayı içeren hücreye başvuru veya sonucu sayı olan formül.' },
            decimals: { name: 'onluklar', detail: 'Ondalık ayırıcının sağındaki basamak sayısı. Negatifse sayı ondalık ayırıcının soluna yuvarlanır. onluklar atlanırsa 2 kabul edilir.' },
        },
    },
    EXACT: {
        description: 'İki metin değerinin tamamen aynı olup olmadığını denetler.',
        abstract: 'İki metin değerinin tamamen aynı olup olmadığını denetler.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/exact-function',
            },
        ],
        functionParameter: {
            text1: { name: 'metin1', detail: 'İlk metin dizesi.' },
            text2: { name: 'metin2', detail: 'İkinci metin dizesi.' },
        },
    },
    FIND: {
        description: 'Bir metin değerini başka bir metin değeri içinde bulur (büyük/küçük harfe duyarlıdır).',
        abstract: 'Bir metin değerini başka bir metin değeri içinde bulur (büyük/küçük harfe duyarlıdır).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/this-article-has-been-retired',
            },
        ],
        functionParameter: {
            findText: { name: 'bul_metin', detail: 'Bulmak istediğiniz metin.' },
            withinText: { name: 'metin_içinde', detail: 'Bulmak istediğiniz metni içeren metin.' },
            startNum: { name: 'başlangıç_sayısı', detail: 'Aramanın başlayacağı karakteri belirtir. başlangıç_sayısı atlanırsa 1 kabul edilir.' },
        },
    },
    FINDB: {
        description: 'Bir metin değerini başka bir metin değeri içinde bulur (büyük/küçük harfe duyarlıdır).',
        abstract: 'Bir metin değerini başka bir metin değeri içinde bulur (büyük/küçük harfe duyarlıdır).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/this-article-has-been-retired',
            },
        ],
        functionParameter: {
            findText: { name: 'bul_metin', detail: 'Bulmak istediğiniz metin.' },
            withinText: { name: 'metin_içinde', detail: 'Bulmak istediğiniz metni içeren metin.' },
            startNum: { name: 'başlangıç_sayısı', detail: 'Aramanın başlayacağı karakteri belirtir. başlangıç_sayısı atlanırsa 1 kabul edilir.' },
        },
    },
    FIXED: {
        description: 'Bir sayıyı sabit sayıda ondalık basamakla metin olarak biçimlendirir.',
        abstract: 'Bir sayıyı sabit sayıda ondalık basamakla metin olarak biçimlendirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/fixed-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Yuvarlayıp metne dönüştürmek istediğiniz sayı.' },
            decimals: { name: 'onluklar', detail: 'Ondalık ayırıcının sağındaki basamak sayısı. Negatifse sayı ondalık ayırıcının soluna yuvarlanır. onluklar atlanırsa 2 kabul edilir.' },
            noCommas: { name: 'virgül_yok', detail: 'TRUE ise FIXED işlevinin döndürülen metne virgül (binlik ayırıcı) eklemesini önleyen mantıksal değer.' },
        },
    },
    LEFT: {
        description: 'Bir metin değerinden en soldaki karakterleri verir.',
        abstract: 'Bir metin değerinden en soldaki karakterleri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/left-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Çıkarmak istediğiniz karakterleri içeren metin dizesi.' },
            numChars: { name: 'sayı_karakterler', detail: 'LEFT işlevinin çıkarmasını istediğiniz karakter sayısını belirtir.' },
        },
    },
    LEFTB: {
        description: 'Bir metin değerinden en soldaki karakterleri bayt bazında verir.',
        abstract: 'Bir metin değerinden en soldaki karakterleri bayt bazında verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/left-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Çıkarmak istediğiniz karakterleri içeren metin dizesi.' },
            numBytes: { name: 'sayı_bayt\'lar', detail: 'LEFTB işlevinin bayt temelinde çıkarmasını istediğiniz karakter sayısını belirtir.' },
        },
    },
    LEN: {
        description: 'Bir metin dizesindeki karakter sayısını verir.',
        abstract: 'Bir metin dizesindeki karakter sayısını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/len-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Uzunluğunu bulmak istediğiniz metin. Boşluklar karakter olarak sayılır.' },
        },
    },
    LENB: {
        description: 'Bir metin dizesindeki karakterleri temsil etmek için kullanılan bayt sayısını verir.',
        abstract: 'Bir metin dizesindeki karakterleri temsil etmek için kullanılan bayt sayısını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/len-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Uzunluğunu bulmak istediğiniz metin. Boşluklar karakter olarak sayılır.' },
        },
    },
    LOWER: {
        description: 'Metni küçük harfe çevirir.',
        abstract: 'Metni küçük harfe çevirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/lower-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Küçük harfe çevirmek istediğiniz metin.' },
        },
    },
    MID: {
        description: 'Belirttiğiniz konumdan başlamak üzere bir metin dizesinden belirli sayıda karakter verir.',
        abstract: 'Belirttiğiniz konumdan başlamak üzere bir metin dizesinden belirli sayıda karakter verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mid-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Çıkarmak istediğiniz karakterleri içeren metin dizesi.' },
            startNum: { name: 'başlangıç_sayısı', detail: 'metin içinde çıkarmak istediğiniz ilk karakterin konumu.' },
            numChars: { name: 'sayı_karakterler', detail: 'MID işlevinin çıkarmasını istediğiniz karakter sayısını belirtir.' },
        },
    },
    MIDB: {
        description: 'Belirttiğiniz konumdan başlamak üzere bir metin dizesinden bayt bazında belirli sayıda karakter verir.',
        abstract: 'Belirttiğiniz konumdan başlamak üzere bir metin dizesinden bayt bazında belirli sayıda karakter verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mid-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Çıkarmak istediğiniz karakterleri içeren metin dizesi.' },
            startNum: { name: 'başlangıç_sayısı', detail: 'metin içinde çıkarmak istediğiniz ilk karakterin konumu.' },
            numBytes: { name: 'sayı_bayt\'lar', detail: 'MIDB işlevinin bayt temelinde çıkarmasını istediğiniz karakter sayısını belirtir.' },
        },
    },
    NUMBERSTRING: {
        description: 'Sayıları Çince metin dizelerine dönüştürür.',
        abstract: 'Sayıları Çince metin dizelerine dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://www.wps.cn/learning/course/detail/id/340.html?chan=pc_kdocs_function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Çince metin dizesine dönüştürülecek değer.' },
            type: { name: 'tür', detail: 'Döndürülen sonucun türü.\n1. Çince küçük harfli gösterim\n2. Çince büyük harfli (mali) gösterim\n3. Çince karakterlerle okuma ve yazma' },
        },
    },
    NUMBERVALUE: {
        description: 'Metni yerel ayardan bağımsız bir şekilde sayıya dönüştürür.',
        abstract: 'Metni yerel ayardan bağımsız bir şekilde sayıya dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/numbervalue-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Sayıya dönüştürülecek metin.' },
            decimalSeparator: { name: 'ondalık_ayırıcı', detail: 'Sonucun tamsayı ve kesirli bölümünü ayırmak için kullanılan karakter.' },
            groupSeparator: { name: 'grup_ayırıcı', detail: 'Sayı gruplarını ayırmak için kullanılan karakter.' },
        },
    },
    PHONETIC: {
        description: 'Bir metin dizesindeki fonetik (furigana) karakterleri çıkarır.',
        abstract: 'Bir metin dizesindeki fonetik (furigana) karakterleri çıkarır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/phonetic-function',
            },
        ],
        functionParameter: {
            reference: { name: 'başvuru', detail: 'Gerekli. Furigana metin dizesi içeren tek bir hücreye veya hücre aralığına başvuru ya da metin dizesi.' },
        },
    },
    PROPER: {
        description: 'Bir metin değerindeki her sözcüğün ilk harfini büyük harfe dönüştürür.',
        abstract: 'Bir metin değerindeki her sözcüğün ilk harfini büyük harfe dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/proper-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Tırnak işareti içine alınmış metin, metin döndüren bir formül veya kısmen büyük harfe dönüştürmek istediğiniz metni içeren bir hücreye başvuru.' },
        },
    },
    REGEXEXTRACT: {
        description: 'Düzenli ifadeye göre eşleşen ilk alt dizeleri çıkarır.',
        abstract: 'Düzenli ifadeye göre eşleşen ilk alt dizeleri çıkarır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/3098244?hl=tr',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Giriş metni.' },
            regularExpression: { name: 'düzenli_ifade', detail: 'metin içinde bu ifadeyle eşleşen ilk bölüm döndürülür.' },
        },
    },
    REGEXMATCH: {
        description: 'Bir metnin düzenli ifadeyle eşleşip eşleşmediğini denetler.',
        abstract: 'Bir metnin düzenli ifadeyle eşleşip eşleşmediğini denetler.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/3098292?hl=tr',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Düzenli ifadeye göre sınanacak metin.' },
            regularExpression: { name: 'düzenli_ifade', detail: 'Metnin sınanacağı düzenli ifade.' },
        },
    },
    REGEXREPLACE: {
        description: 'Düzenli ifadeleri kullanarak bir metin dizesinin bir bölümünü başka bir metin dizesiyle değiştirir.',
        abstract: 'Düzenli ifadeleri kullanarak bir metin dizesinin bir bölümünü başka bir metin dizesiyle değiştirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/3098245?hl=tr',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Bir bölümü değiştirilecek metin.' },
            regularExpression: { name: 'düzenli_ifade', detail: 'Düzenli ifade. metin içindeki eşleşen tüm örnekler değiştirilir.' },
            replacement: { name: 'yeni_metin', detail: 'Orijinal metnin içine eklenecek metin.' },
        },
    },
    REPLACE: {
        description: 'Metin içindeki karakterleri değiştirir.',
        abstract: 'Metin içindeki karakterleri değiştirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/replace-function',
            },
        ],
        functionParameter: {
            oldText: { name: 'eski_metin', detail: 'Bazı karakterlerini değiştirmek istediğiniz metin.' },
            startNum: { name: 'başlangıç_sayısı', detail: 'eski_metin içinde yeni_metin ile değiştirmek istediğiniz karakterin konumu.' },
            numChars: { name: 'sayı_karakterler', detail: 'REPLACE işlevinin eski_metin içinde yeni_metin ile değiştirmesini istediğiniz karakter sayısı.' },
            newText: { name: 'yeni_metin', detail: 'eski_metin içindeki karakterlerin yerini alacak metin.' },
        },
    },
    REPLACEB: {
        description: 'Metin içindeki karakterleri bayt bazında değiştirir.',
        abstract: 'Metin içindeki karakterleri bayt bazında değiştirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/replace-function',
            },
        ],
        functionParameter: {
            oldText: { name: 'eski_metin', detail: 'Bazı karakterlerini değiştirmek istediğiniz metin.' },
            startNum: { name: 'başlangıç_sayısı', detail: 'eski_metin içinde yeni_metin ile değiştirmek istediğiniz karakterin konumu.' },
            numBytes: { name: 'sayı_bayt\'lar', detail: 'REPLACEB işlevinin eski_metin içinde yeni_metin ile değiştirmesini istediğiniz bayt sayısı.' },
            newText: { name: 'yeni_metin', detail: 'eski_metin içindeki karakterlerin yerini alacak metin.' },
        },
    },
    REPT: {
        description: 'Bir metni verilen sayıda yineler.',
        abstract: 'Bir metni verilen sayıda yineler.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rept-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Yinelemek istediğiniz metin.' },
            numberTimes: { name: 'sayı_kere', detail: 'metin değerinin kaç kez yineleneceğini belirten pozitif sayı.' },
        },
    },
    RIGHT: {
        description: 'Bir metin değerinden en sağdaki karakterleri verir.',
        abstract: 'Bir metin değerinden en sağdaki karakterleri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/right-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Çıkarmak istediğiniz karakterleri içeren metin dizesi.' },
            numChars: { name: 'sayı_karakterler', detail: 'RIGHT işlevinin çıkarmasını istediğiniz karakter sayısını belirtir.' },
        },
    },
    RIGHTB: {
        description: 'Bir metin değerinden en sağdaki karakterleri bayt bazında verir.',
        abstract: 'Bir metin değerinden en sağdaki karakterleri bayt bazında verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/right-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Çıkarmak istediğiniz karakterleri içeren metin dizesi.' },
            numBytes: { name: 'sayı_bayt\'lar', detail: 'RIGHTB işlevinin bayt temelinde çıkarmasını istediğiniz karakter sayısını belirtir.' },
        },
    },
    SEARCH: {
        description: 'Bir metin değerini başka bir metin değeri içinde bulur (büyük/küçük harfe duyarlı değildir).',
        abstract: 'Bir metin değerini başka bir metin değeri içinde bulur (büyük/küçük harfe duyarlı değildir).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/search-function',
            },
        ],
        functionParameter: {
            findText: { name: 'bul_metin', detail: 'Bulmak istediğiniz metin.' },
            withinText: { name: 'metin_içinde', detail: 'Bulmak istediğiniz metni içeren metin.' },
            startNum: { name: 'başlangıç_sayısı', detail: 'Aramanın başlayacağı karakteri belirtir. başlangıç_sayısı atlanırsa 1 kabul edilir.' },
        },
    },
    SEARCHB: {
        description: 'Bir metin değerini başka bir metin değeri içinde bulur (büyük/küçük harfe duyarlı değildir).',
        abstract: 'Bir metin değerini başka bir metin değeri içinde bulur (büyük/küçük harfe duyarlı değildir).',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/search-function',
            },
        ],
        functionParameter: {
            findText: { name: 'bul_metin', detail: 'Bulmak istediğiniz metin.' },
            withinText: { name: 'metin_içinde', detail: 'Bulmak istediğiniz metni içeren metin.' },
            startNum: { name: 'başlangıç_sayısı', detail: 'Aramanın başlayacağı karakteri belirtir. başlangıç_sayısı atlanırsa 1 kabul edilir.' },
        },
    },
    SUBSTITUTE: {
        description: 'Metin dizesindeki eski bir metni yenisiyle değiştirir.',
        abstract: 'Metin dizesindeki eski bir metni yenisiyle değiştirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/substitute-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Karakterlerini değiştirmek istediğiniz metin veya metni içeren bir hücreye başvuru.' },
            oldText: { name: 'eski_metin', detail: 'Değiştirmek istediğiniz metin.' },
            newText: { name: 'yeni_metin', detail: 'eski_metin ile değiştirmek istediğiniz metin.' },
            instanceNum: { name: 'yineleme_sayısı', detail: 'eski_metin değerinin hangi örneğini yeni_metin ile değiştirmek istediğinizi belirtir. yineleme_sayısı belirtilirse yalnızca o eski_metin örneği değiştirilir; aksi halde metin içindeki her eski_metin örneği yeni_metin ile değiştirilir.' },
        },
    },
    T: {
        description: 'Bağımsız değişkenlerini metne dönüştürür.',
        abstract: 'Bağımsız değişkenlerini metne dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/t-function',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Sınamak istediğiniz değer.' },
        },
    },
    TEXT: {
        description: 'Bir sayıyı biçimlendirir ve metne dönüştürür.',
        abstract: 'Bir sayıyı biçimlendirir ve metne dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/text-function',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Metne dönüştürmek istediğiniz sayısal değer.' },
            formatText: { name: 'biçim_metni', detail: 'Sağlanan değere uygulanmasını istediğiniz biçimlendirmeyi tanımlayan metin dizesi.' },
        },
    },
    TEXTAFTER: {
        description: 'Belirli bir karakter veya dizeden sonra gelen metni döndürür.',
        abstract: 'Belirli bir karakter veya dizeden sonra gelen metni döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/textafter-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'İçinde arama yaptığınız metin. Joker karakterlere izin verilmez.' },
            delimiter: { name: 'sınırlayıcı', detail: 'Sonrasından çıkarma yapmak istediğiniz noktayı işaretleyen metin.' },
            instanceNum: { name: 'yineleme_sayısı', detail: 'Metni sonrasından çıkarmak istediğiniz sınırlayıcı örneği.' },
            matchMode: { name: 'eşleştirme_modu', detail: 'Metin aramasının büyük/küçük harfe duyarlı olup olmadığını belirler. Varsayılan olarak büyük/küçük harfe duyarlıdır.' },
            matchEnd: { name: 'eşleştirme_sonu', detail: 'Metnin sonunu sınırlayıcı olarak değerlendirir. Varsayılan olarak metin tam eşleşir.' },
            ifNotFound: { name: 'bulunamıyorsa', detail: 'Eşleşme bulunamazsa döndürülen değer. Varsayılan olarak #N/A döndürülür.' },
        },
    },
    TEXTBEFORE: {
        description: 'Belirli bir karakter veya dizeden önce gelen metni döndürür.',
        abstract: 'Belirli bir karakter veya dizeden önce gelen metni döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/textbefore-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'İçinde arama yaptığınız metin. Joker karakterlere izin verilmez.' },
            delimiter: { name: 'sınırlayıcı', detail: 'Öncesinden çıkarma yapmak istediğiniz noktayı işaretleyen metin.' },
            instanceNum: { name: 'yineleme_sayısı', detail: 'Metni öncesinden çıkarmak istediğiniz sınırlayıcı örneği.' },
            matchMode: { name: 'eşleştirme_modu', detail: 'Metin aramasının büyük/küçük harfe duyarlı olup olmadığını belirler. Varsayılan olarak büyük/küçük harfe duyarlıdır.' },
            matchEnd: { name: 'eşleştirme_sonu', detail: 'Metnin sonunu sınırlayıcı olarak değerlendirir. Varsayılan olarak metin tam eşleşir.' },
            ifNotFound: { name: 'bulunamıyorsa', detail: 'Eşleşme bulunamazsa döndürülen değer. Varsayılan olarak #N/A döndürülür.' },
        },
    },
    TEXTJOIN: {
        description: 'Birden çok aralıktan ve/veya dizeden gelen metinleri birleştirir.',
        abstract: 'Birden çok aralıktan ve/veya dizeden gelen metinleri birleştirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/textjoin-function',
            },
        ],
        functionParameter: {
            delimiter: { name: 'sınırlayıcı', detail: 'Boş, çift tırnak içine alınmış bir veya daha fazla karakter ya da geçerli bir metin dizesine başvuru.' },
            ignoreEmpty: { name: 'boşları_yoksay', detail: 'TRUE ise boş hücreleri yoksayar.' },
            text1: { name: 'metin1', detail: 'Birleştirilecek metin öğesi. Bir metin dizesi veya hücre aralığı gibi dizelerden oluşan bir dizi.' },
            text2: { name: 'metin2', detail: 'Birleştirilecek ek metin öğeleri. metin1 dahil en fazla 252 metin bağımsız değişkeni olabilir. Her biri bir metin dizesi veya hücre aralığı gibi dizelerden oluşan bir dizi olabilir.' },
        },
    },
    TEXTSPLIT: {
        description: 'Sütun ve satır sınırlayıcılarını kullanarak metin dizelerini böler.',
        abstract: 'Sütun ve satır sınırlayıcılarını kullanarak metin dizelerini böler.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/textsplit-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Bölünecek metin.' },
            colDelimiter: { name: 'sütun_sınırlayıcı', detail: 'Sütunları bölmek için kullanılan karakter veya dize.' },
            rowDelimiter: { name: 'satır_sınırlayıcı', detail: 'Satırları bölmek için kullanılan karakter veya dize.' },
            ignoreEmpty: { name: 'boşları_yoksay', detail: 'Boş hücrelerin yoksayılıp yoksayılmayacağını belirtir. Varsayılan değer FALSE\'tur.' },
            matchMode: { name: 'eşleştirme_modu', detail: 'Metinde sınırlayıcı eşleşmesi arar. Varsayılan olarak büyük/küçük harfe duyarlı eşleşme yapılır.' },
            padWith: { name: 'şununla_doldur', detail: 'Doldurma için kullanılacak değer. Varsayılan olarak #N/A kullanılır.' },
        },
    },
    TRIM: {
        description: 'Bir metin dizesinden sözcükler arasındaki tek boşluklar dışındaki tüm boşlukları kaldırır.',
        abstract: 'Metinden boşlukları kaldırır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/trim-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Boşluklarını kaldırmak istediğiniz metin.' },
        },
    },
    UNICHAR: {
        description: 'Verilen sayısal değer tarafından başvurulan Unicode karakterini verir.',
        abstract: 'Verilen sayısal değer tarafından başvurulan Unicode karakterini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/unichar-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Karakteri temsil eden Unicode numarası.' },
        },
    },
    UNICODE: {
        description: 'Metnin ilk karakterine karşılık gelen sayıyı (kod noktası) döndürür.',
        abstract: 'Metnin ilk karakterine karşılık gelen sayıyı (kod noktası) döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/unicode-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Unicode değerini bulmak istediğiniz karakter.' },
        },
    },
    UPPER: {
        description: 'Metni büyük harfe dönüştürür.',
        abstract: 'Metni büyük harfe dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/upper-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Büyük harfe dönüştürmek istediğiniz metin.' },
        },
    },
    VALUE: {
        description: 'Bir metin bağımsız değişkenini sayıya dönüştürür.',
        abstract: 'Bir metin bağımsız değişkenini sayıya dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/value-function',
            },
        ],
        functionParameter: {
            text: { name: 'metin', detail: 'Tırnak işareti içine alınmış metin veya dönüştürmek istediğiniz metni içeren hücreye başvuru.' },
        },
    },
    VALUETOTEXT: {
        description: 'Belirtilen herhangi bir değerden metin döndürür.',
        abstract: 'Belirtilen herhangi bir değerden metin döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/valuetotext-function',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Metin olarak döndürülecek değer.' },
            format: { name: 'biçim', detail: 'Döndürülen verinin biçimi. İki değerden biri olabilir:\n0 Varsayılan. Okunması kolay özlü biçim.\n1 Kaçış karakterleri ve satır sınırlayıcıları içeren katı biçim. Formül çubuğuna girildiğinde ayrıştırılabilen bir dize oluşturur. Boole, sayı ve hatalar dışında döndürülen dizeleri tırnak içine alır.' },
        },
    },
    CALL: {
        description: 'Dinamik bağlantı kitaplığı veya kod kaynağı içindeki bir yordamı çağırır.',
        abstract: 'Dinamik bağlantı kitaplığı veya kod kaynağı içindeki bir yordamı çağırır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/call-function',
            },
        ],
        functionParameter: {
            moduleText: { name: 'modül_metni', detail: 'Gerekli. Windows için Microsoft Excel\'de yordamı içeren dinamik bağlantı kitaplığının (DLL) adını belirten tırnak içine alınmış metin.' },
            procedure: { name: 'yordam', detail: 'Gerekli. Windows için Microsoft Excel\'de DLL içindeki işlevin adını belirten metin. Modül tanım dosyasındaki (.DEF) EXPORTS deyiminden işlevin sıra değerini de kullanabilirsiniz. Sıra değeri metin biçiminde olmamalıdır.' },
            typeText: { name: 'metin_türü', detail: 'Gerekli. Dönüş değerinin ve DLL veya kod kaynağına giden tüm bağımsız değişkenlerin veri türlerini belirten metin. metin_türü içindeki ilk harf dönüş değerini belirtir. Bağımsız DLL\'ler veya kod kaynakları (XLL) için bu bağımsız değişkeni atlayabilirsiniz.' },
            argument1: { name: 'bağımsız_değişken1,...', detail: 'İsteğe bağlı. Yordama geçirilecek bağımsız değişkenler.' },
        },
    },
    EUROCONVERT: {
        description: 'Bir sayıyı euroya dönüştürür, bir sayıyı eurodan euro üyesi para birimine dönüştürür veya euroyu aracı olarak kullanarak (üçgenleme) bir euro üyesi para biriminden diğerine dönüştürür.',
        abstract: 'Bir sayıyı euroya dönüştürür, bir sayıyı eurodan euro üyesi para birimine dönüştürür veya euroyu aracı olarak kullanarak (üçgenleme) bir euro üyesi para biriminden diğerine dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/euroconvert-function',
            },
        ],
        functionParameter: {
            number: { name: 'sayı', detail: 'Gerekli. Dönüştürmek istediğiniz para birimi değeri veya değeri içeren bir hücreye başvuru.' },
            source: { name: 'kaynak', detail: 'Gerekli. Kaynak para biriminin ISO koduna karşılık gelen üç harfli bir dize veya dizeyi içeren bir hücreye başvuru.' },
            target: { name: 'hedef', detail: 'Gerekli. Sayıyı dönüştürmek istediğiniz para biriminin ISO koduna karşılık gelen üç harfli bir dize veya hücre başvurusu.' },
            fullPrecision: { name: 'tam_duyarlılık', detail: 'Gerekli. Sonucun nasıl görüntüleneceğini belirten mantıksal değer (TRUE veya FALSE) ya da TRUE veya FALSE olarak değerlendirilen ifade.' },
            triangulationPrecision: { name: 'üçgenleme_duyarlılığı', detail: 'İsteğe bağlı. İki euro üyesi para birimi arasında dönüşüm yapılırken ara euro değeri için kullanılacak anlamlı basamak sayısını belirten, 3\'e eşit veya 3\'ten büyük tamsayı. Bu bağımsız değişkeni atlarsanız Excel ara euro değerini yuvarlamaz. Bir euro üyesi para biriminden euroya dönüştürürken bu bağımsız değişkeni eklerseniz Excel, daha sonra bir euro üyesi para birimine dönüştürülebilecek ara euro değerini hesaplar.' },
        },
    },
    REGISTER_ID: {
        description: 'Önceden kaydedilmiş belirtilen dinamik bağlantı kitaplığının (DLL) veya kod kaynağının kayıt kimliğini verir.',
        abstract: 'Önceden kaydedilmiş belirtilen dinamik bağlantı kitaplığının (DLL) veya kod kaynağının kayıt kimliğini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/register-id-function',
            },
        ],
        functionParameter: {
            moduleText: { name: 'modül_metni', detail: 'Gerekli. Windows için Microsoft Excel\'de işlevi içeren DLL adını belirten metin.' },
            procedure: { name: 'yordam', detail: 'Gerekli. Windows için Microsoft Excel\'de DLL içindeki işlevin adını belirten metin. Modül tanım dosyasındaki (.DEF) EXPORTS deyiminden işlevin sıra değerini de kullanabilirsiniz. Sıra değeri veya kaynak kimliği numarası metin biçiminde olmamalıdır.' },
            typeText: { name: 'metin_türü', detail: 'İsteğe bağlı. Dönüş değerinin ve DLL\'ye giden tüm bağımsız değişkenlerin veri türlerini belirten metin. metin_türü içindeki ilk harf dönüş değerini belirtir. İşlev veya kod kaynağı zaten kayıtlıysa bu bağımsız değişkeni atlayabilirsiniz.' },
        },
    },
};

export default locale;
