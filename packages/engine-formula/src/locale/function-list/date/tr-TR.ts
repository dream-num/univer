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
    DATE: {
        description: 'Belirli bir tarihin seri numarasını döndürür.',
        abstract: 'Belirli bir tarihin seri numarasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/date-function',
            },
        ],
        functionParameter: {
            year: { name: 'yıl', detail: 'yıl bağımsız değişkeninin değeri bir ila dört basamak içerebilir. Excel, yıl bağımsız değişkenini bilgisayarınızın kullandığı tarih sistemine göre yorumlar. Varsayılan olarak Univer 1900 tarih sistemini kullanır; bu da ilk tarihin 1 Ocak 1900 olduğu anlamına gelir.' },
            month: { name: 'ay', detail: 'Yılın 1 ile 12 (Ocak ile Aralık) arasındaki ayını gösteren pozitif veya negatif bir tam sayı.' },
            day: { name: 'gün', detail: 'Ayın 1 ile 31 arasındaki gününü gösteren pozitif veya negatif bir tam sayı.' },
        },
    },
    DATEDIF: {
        description: 'İki tarih arasındaki gün, ay veya yıl sayısını hesaplar. Bu işlev, yaş hesaplamanız gereken formüllerde kullanışlıdır.',
        abstract: 'İki tarih arasındaki gün, ay veya yıl sayısını hesaplar. Bu işlev, yaş hesaplamanız gereken formüllerde kullanışlıdır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/datedif-function',
            },
        ],
        functionParameter: {
            startDate: { name: 'başlangıç_tarihi', detail: 'Belirli bir dönemin ilk veya başlangıç tarihini gösteren tarih. Tarihler tırnak işareti içinde metin dizeleri (örneğin "2001/1/30"), seri numaraları (örneğin 1900 tarih sistemini kullanıyorsanız 30 Ocak 2001\'i gösteren 36921) veya diğer formüllerin ya da işlevlerin sonuçları (örneğin DATEVALUE("2001/1/30")) olarak girilebilir.' },
            endDate: { name: 'bitiş_tarihi', detail: 'Dönemin son veya bitiş tarihini gösteren tarih.' },
            unit: { name: 'birim', detail: 'Döndürülecek bilginin türü. "Y": dönemdeki tam yıl sayısı. "M": dönemdeki tam ay sayısı. "D": dönemdeki gün sayısı. "MD": başlangıç_tarihi ve bitiş_tarihi değerlerindeki günler arasındaki fark (aylar ve yıllar yok sayılır; bilinen sınırlamalar nedeniyle önerilmez). "YM": başlangıç_tarihi ve bitiş_tarihi değerlerindeki aylar arasındaki fark (günler ve yıllar yok sayılır). "YD": başlangıç_tarihi ve bitiş_tarihi değerlerinin günleri arasındaki fark (yıllar yok sayılır).' },
        },
    },
    DATEVALUE: {
        description: 'Metin biçimindeki bir tarihi Microsoft Excel tarih-saat kodunu gösteren bir seri numarasına dönüştürür.',
        abstract: 'Metin biçimindeki bir tarihi seri numarasına dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/datevalue-function',
            },
        ],
        functionParameter: {
            dateText: { name: 'tarih_metni', detail: 'Bir tarihi Excel tarih biçiminde gösteren metin veya böyle bir metin içeren bir hücreye başvuru. Örneğin "1/30/2008" veya "30-Jan-2008", tarihleri gösteren tırnak içindeki metin dizeleridir.\nWindows için Microsoft Excel\'de varsayılan tarih sistemi kullanılırken tarih_metni bağımsız değişkeni 1 Ocak 1900 ile 31 Aralık 9999 arasında bir tarihi göstermelidir. tarih_metni bağımsız değişkeninin değeri bu aralığın dışındaysa DATEVALUE işlevi #VALUE! hata değerini döndürür.\ntarih_metni bağımsız değişkeninin yıl bölümü atlanırsa DATEVALUE işlevi bilgisayarınızın yerleşik saatindeki geçerli yılı kullanır. tarih_metni bağımsız değişkenindeki saat bilgileri yok sayılır.' },
        },
    },
    DAY: {
        description: 'Seri numarasıyla gösterilen bir tarihin ayın 1 ile 31 arasındaki gününü döndürür.',
        abstract: 'Bir seri numarasını ayın gününe dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/day-function',
            },
        ],
        functionParameter: {
            serialNumber: { name: 'seri_no', detail: 'Bulmaya çalıştığınız günün tarihi. Tarihler DATE işlevi kullanılarak veya diğer formüllerin ya da işlevlerin sonucu olarak girilmelidir. Örneğin 23 Mayıs 2008 için DATE(2008,5,23) kullanın.' },
        },
    },
    DAYS: {
        description: 'İki tarih arasındaki gün sayısını döndürür.',
        abstract: 'İki tarih arasındaki gün sayısını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/days-function',
            },
        ],
        functionParameter: {
            endDate: { name: 'bitiş_tarihi', detail: 'Gerekli. başlangıç_tarihi ve bitiş_tarihi, aralarındaki gün sayısını bulmak istediğiniz iki tarihtir.' },
            startDate: { name: 'başlangıç_tarihi', detail: 'Gerekli. başlangıç_tarihi ve bitiş_tarihi, aralarındaki gün sayısını bulmak istediğiniz iki tarihtir.' },
        },
    },
    DAYS360: {
        description: 'İki tarih arasındaki gün sayısını 360 günlük yılı (on iki 30 günlük ay) kullanarak hesaplar.',
        abstract: 'İki tarih arasındaki gün sayısını 360 günlük yılı kullanarak hesaplar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/days360-function',
            },
        ],
        functionParameter: {
            startDate: { name: 'başlangıç_tarihi', detail: 'başlangıç_tarihi ve bitiş_tarihi, aralarındaki gün sayısını bulmak istediğiniz iki tarihtir.' },
            endDate: { name: 'bitiş_tarihi', detail: 'başlangıç_tarihi ve bitiş_tarihi, aralarındaki gün sayısını bulmak istediğiniz iki tarihtir.' },
            method: { name: 'yöntem', detail: 'Hesaplamada ABD veya Avrupa yönteminin kullanılacağını belirten mantıksal değer (ABD (NASD) = YANLIŞ veya atlanmış; Avrupa = DOĞRU).' },
        },
    },
    EDATE: {
        description: 'Başlangıç tarihinden (başlangıç_tarihi) belirtilen sayıda ay önce veya sonraki tarihin seri numarasını döndürür. Verildiği tarihle ayın aynı gününe denk gelen vade tarihlerini hesaplamak için EDATE işlevini kullanın.',
        abstract: 'Başlangıç tarihinden belirtilen sayıda ay önce veya sonraki tarihin seri numarasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/edate-function',
            },
        ],
        functionParameter: {
            startDate: { name: 'başlangıç_tarihi', detail: 'Başlangıç tarihini gösteren tarih seri numarası. Tarihler DATE işlevi kullanılarak veya diğer formüllerin ya da işlevlerin sonucu olarak girilmelidir. Örneğin 23 Mayıs 2008 için DATE(2008,5,23) kullanın. Tarihler metin olarak girilirse sorunlar oluşabilir.' },
            months: { name: 'ay_sayısı', detail: 'başlangıç_tarihi değerinden önceki veya sonraki ay sayısı. Pozitif bir değer gelecekteki bir tarihi, negatif bir değer geçmişteki bir tarihi verir.' },
        },
    },
    EOMONTH: {
        description: 'Belirtilen sayıda ay önce veya sonraki ayın son gününü belirten seri numarasını döndürür.',
        abstract: 'Belirtilen sayıda ay önce veya sonraki ayın son gününün seri numarasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/eomonth-function',
            },
        ],
        functionParameter: {
            startDate: { name: 'başlangıç_tarihi', detail: 'Başlangıç tarihini gösteren tarih seri numarası.' },
            months: { name: 'ay_sayısı', detail: 'başlangıç_tarihi değerinden önceki veya sonraki ay sayısı.' },
        },
    },
    EPOCHTODATE: {
        description: 'Saniye, milisaniye veya mikrosaniye cinsinden bir Unix epoch zaman damgasını Eşgüdümlü Evrensel Saat (UTC) cinsinden tarih-saat değerine dönüştürür.',
        abstract: 'Saniye, milisaniye veya mikrosaniye cinsinden bir Unix epoch zaman damgasını Eşgüdümlü Evrensel Saat (UTC) cinsinden tarih-saat değerine dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/13193461?hl=tr',
            },
        ],
        functionParameter: {
            timestamp: { name: 'zaman_damgası', detail: 'Saniye, milisaniye veya mikrosaniye cinsinden bir Unix epoch zaman damgası.' },
            unit: { name: 'birim', detail: '[İSTEĞE BAĞLI - varsayılan 1]: Zaman damgasının ifade edildiği zaman birimi.' },
        },
    },
    HOUR: {
        description: 'Bir seri numarasını 0 (00:00) ile 23 (23:00) arasında bir saate dönüştürür.',
        abstract: 'Bir seri numarasını saate dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/hour-function',
            },
        ],
        functionParameter: {
            serialNumber: { name: 'seri_no', detail: 'Microsoft Excel tarafından kullanılan tarih-saat kodundaki sayı veya saat biçiminde metin, örneğin 16:48:00 ya da 4:48:00 PM.' },
        },
    },
    ISOWEEKNUM: {
        description: 'Verilen tarih için yıl içindeki ISO hafta numarasını döndürür.',
        abstract: 'Verilen tarih için yıl içindeki ISO hafta numarasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/isoweeknum-function',
            },
        ],
        functionParameter: {
            date: { name: 'tarih', detail: 'Tarih ve saat hesaplamaları için Excel tarafından kullanılan tarih-saat kodu.' },
        },
    },
    MINUTE: {
        description: 'Bir saat değerinin dakikasını döndürür. Dakika 0 ile 59 arasında bir tam sayı olarak verilir.',
        abstract: 'Bir saat değerinin dakikasını döndürür. Dakika 0 ile 59 arasında bir tam sayı olarak verilir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/minute-function',
            },
        ],
        functionParameter: {
            serialNumber: { name: 'seri_no', detail: 'Gerekli. Bulmak istediğiniz dakikayı içeren saat. Saatler tırnak içinde metin dizeleri (örneğin "6:45 PM"), ondalık sayılar (örneğin 6:45 PM\'i gösteren 0.78125) veya diğer formüllerin ya da işlevlerin sonuçları (örneğin TIMEVALUE("6:45 PM")) olarak girilebilir.' },
        },
    },
    MONTH: {
        description: 'Seri numarasıyla gösterilen bir tarihin ayını döndürür. Ay, 1 (Ocak) ile 12 (Aralık) arasında bir tam sayı olarak verilir.',
        abstract: 'Seri numarasıyla gösterilen bir tarihin ayını döndürür. Ay, 1 (Ocak) ile 12 (Aralık) arasında bir tam sayı olarak verilir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/month-function',
            },
        ],
        functionParameter: {
            serialNumber: { name: 'seri_no', detail: 'Gerekli. Bulmaya çalıştığınız ayın tarihi. Tarihler DATE işlevi kullanılarak veya diğer formüllerin ya da işlevlerin sonucu olarak girilmelidir. Örneğin 23 Mayıs 2008 için DATE(2008,5,23) kullanın. Tarihler metin olarak girilirse sorunlar oluşabilir.' },
        },
    },
    NETWORKDAYS: {
        description: 'başlangıç_tarihi ve bitiş_tarihi arasındaki tam iş günlerinin sayısını döndürür. İş günleri, hafta sonlarını ve tatiller içinde belirtilen tarihleri içermez. NETWORKDAYS işlevini, belirli bir dönemde çalışılan gün sayısına göre biriken çalışan hak edişlerini hesaplamak için kullanın.',
        abstract: 'İki tarih arasındaki tam iş günlerinin sayısını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/networkdays-function',
            },
        ],
        functionParameter: {
            startDate: { name: 'başlangıç_tarihi', detail: 'Gerekli. Başlangıç tarihini gösteren tarih seri numarası.' },
            endDate: { name: 'bitiş_tarihi', detail: 'Gerekli. Bitiş tarihini gösteren tarih seri numarası.' },
            holidays: { name: 'tatiller', detail: 'İsteğe bağlı. Resmi tatiller ve değişken tatiller gibi çalışma takviminden çıkarılacak bir veya daha fazla tarihten oluşan isteğe bağlı aralık. Liste, tarihleri içeren bir hücre aralığı veya tarihleri gösteren seri numaralarından oluşan bir dizi sabiti olabilir.' },
        },
    },
    NETWORKDAYS_INTL: {
        description: 'İki tarih arasındaki tam iş günlerinin sayısını, hafta sonunun hangi ve kaç gün olduğunu belirten parametrelerle döndürür.',
        abstract: 'İki tarih arasındaki tam iş günlerinin sayısını özel hafta sonu parametreleriyle döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/networkdays-intl-function',
            },
        ],
        functionParameter: {
            startDate: { name: 'başlangıç_tarihi', detail: 'Başlangıç tarihini gösteren tarih seri numarası.' },
            endDate: { name: 'bitiş_tarihi', detail: 'Bitiş tarihini gösteren tarih seri numarası.' },
            weekend: { name: 'hafta_sonu', detail: 'Hafta sonunun ne zaman olduğunu belirten sayı veya metin dizesi.' },
            holidays: { name: 'tatiller', detail: 'Resmi tatiller ve değişken tatiller gibi çalışma takviminden çıkarılacak bir veya daha fazla tarihten oluşan isteğe bağlı aralık.' },
        },
    },
    NOW: {
        description: 'Geçerli tarih ve saatin seri numarasını döndürür. İşlev girilmeden önce hücre biçimi Genel ise Excel, hücre biçimini bölgesel ayarlarınızın tarih ve saat biçimiyle eşleşecek şekilde değiştirir. Hücrenin tarih ve saat biçimini Şerit\'teki Giriş sekmesinin Sayı grubundaki komutları kullanarak değiştirebilirsiniz.',
        abstract: 'Geçerli tarih ve saatin seri numarasını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/now-function',
            },
        ],
        functionParameter: {
        },
    },
    SECOND: {
        description: 'Bir saat değerinin saniyesini döndürür. Saniye 0 (sıfır) ile 59 arasında bir tam sayı olarak verilir.',
        abstract: 'Bir saat değerinin saniyesini döndürür. Saniye 0 (sıfır) ile 59 arasında bir tam sayı olarak verilir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/second-function',
            },
        ],
        functionParameter: {
            serialNumber: { name: 'seri_no', detail: 'Gerekli. Bulmak istediğiniz saniyeyi içeren saat. Saatler tırnak içinde metin dizeleri (örneğin "6:45 PM"), ondalık sayılar (örneğin 6:45 PM\'i gösteren 0.78125) veya diğer formüllerin ya da işlevlerin sonuçları (örneğin TIMEVALUE("6:45 PM")) olarak girilebilir.' },
        },
    },
    TIME: {
        description: 'Belirli bir saatin ondalık sayısını döndürür. İşlev girilmeden önce hücre biçimi Genel ise sonuç tarih olarak biçimlendirilir.',
        abstract: 'Belirli bir saatin ondalık sayısını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/time-function',
            },
        ],
        functionParameter: {
            hour: { name: 'saat', detail: 'Gerekli. Saati gösteren 0 (sıfır) ile 32767 arasında bir sayı. 23\'ten büyük değerler 24\'e bölünür ve kalan değer saat olarak kabul edilir. Örneğin TIME(27,0,0) = TIME(3,0,0) = 0.125 veya 3:00 AM.' },
            minute: { name: 'dakika', detail: 'Gerekli. Dakikayı gösteren 0 ile 32767 arasında bir sayı. 59\'dan büyük değerler saat ve dakikaya dönüştürülür. Örneğin TIME(0,750,0) = TIME(12,30,0) = 0.520833 veya 12:30 PM.' },
            second: { name: 'saniye', detail: 'Gerekli. Saniyeyi gösteren 0 ile 32767 arasında bir sayı. 59\'dan büyük değerler saat, dakika ve saniyeye dönüştürülür. Örneğin TIME(0,0,2000) = TIME(0,33,22) = 0.023148 veya 12:33:20 AM.' },
        },
    },
    TIMEVALUE: {
        description: 'Metin biçimindeki bir saati seri numarasına dönüştürür.',
        abstract: 'Metin biçimindeki bir saati seri numarasına dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/timevalue-function',
            },
        ],
        functionParameter: {
            timeText: { name: 'saat_metni', detail: 'Saati Microsoft Excel saat biçimlerinden herhangi biriyle gösteren metin dizesi; örneğin tırnak içinde "6:45 PM" ve "18:45" metin dizeleri.' },
        },
    },
    TO_DATE: {
        description: 'Verilen bir sayıyı tarihe dönüştürür.',
        abstract: 'Verilen bir sayıyı tarihe dönüştürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/3094239?hl=tr',
            },
        ],
        functionParameter: {
            value: { name: 'değer', detail: 'Tarihe dönüştürülecek bağımsız değişken veya hücre başvurusu. değer bir sayıysa veya sayısal değer içeren bir hücreye başvuruysa TO_DATE, değer öğesini 30 Aralık 1899\'dan bu yana geçen gün sayısı olarak yorumlayarak tarihe dönüştürüp döndürür. Negatif değerler bu tarihten önceki günler olarak yorumlanır ve kesirli değerler gece yarısından sonraki gün saatini gösterir. değer bir sayı değilse veya sayısal değer içeren bir hücreye başvuru değilse TO_DATE, değer öğesini değiştirmeden döndürür.' },
        },
    },
    TODAY: {
        description: 'Bugünün tarihinin seri numarasını döndürür.',
        abstract: 'Bugünün tarihinin seri numarasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/today-function',
            },
        ],
        functionParameter: {
        },
    },
    WEEKDAY: {
        description: 'Bir seri numarasını haftanın gününe dönüştürür.',
        abstract: 'Bir seri numarasını haftanın gününe dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/weekday-function',
            },
        ],
        functionParameter: {
            serialNumber: { name: 'seri_no', detail: 'Bulmaya çalıştığınız günün tarihini gösteren sıralı sayı.' },
            returnType: { name: 'döndür_tür', detail: 'Döndürülen değerin türünü belirleyen sayı.' },
        },
    },
    WEEKNUM: {
        description: 'Bir seri numarasını, haftanın yıl içinde sayısal olarak kaçıncı haftaya denk geldiğini gösteren sayıya dönüştürür.',
        abstract: 'Bir seri numarasını yıl içindeki hafta numarasına dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/weeknum-function',
            },
        ],
        functionParameter: {
            serialNumber: { name: 'seri_no', detail: 'Hafta içindeki bir tarih.' },
            returnType: { name: 'döndür_tür', detail: 'Haftanın hangi günde başladığını belirleyen sayı. Varsayılan değer 1\'dir.' },
        },
    },
    WORKDAY: {
        description: 'Belirtilen sayıda iş günü önce veya sonraki bir tarihin seri numarasını döndürür.',
        abstract: 'Belirtilen sayıda iş günü önce veya sonraki bir tarihin seri numarasını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/workday-function',
            },
        ],
        functionParameter: {
            startDate: { name: 'başlangıç_tarihi', detail: 'Başlangıç tarihini gösteren tarih seri numarası.' },
            days: { name: 'gün_sayısı', detail: 'başlangıç_tarihi değerinden önceki veya sonraki hafta sonu ve tatil olmayan gün sayısı. Pozitif bir değer gelecekteki bir tarihi, negatif bir değer geçmişteki bir tarihi verir.' },
            holidays: { name: 'tatiller', detail: 'Resmi tatiller ve değişken tatiller gibi çalışma takviminden çıkarılacak bir veya daha fazla tarihten oluşan isteğe bağlı aralık.' },
        },
    },
    WORKDAY_INTL: {
        description: 'Belirtilen sayıda iş günü önce veya sonraki bir tarihin seri numarasını, hafta sonunun hangi ve kaç gün olduğunu belirten parametrelerle döndürür.',
        abstract: 'Belirtilen sayıda iş günü önce veya sonraki bir tarihin seri numarasını özel hafta sonu parametreleriyle döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/workday-intl-function',
            },
        ],
        functionParameter: {
            startDate: { name: 'başlangıç_tarihi', detail: 'Başlangıç tarihini gösteren tarih seri numarası.' },
            days: { name: 'gün_sayısı', detail: 'başlangıç_tarihi değerinden önceki veya sonraki hafta sonu ve tatil olmayan gün sayısı. Pozitif bir değer gelecekteki bir tarihi, negatif bir değer geçmişteki bir tarihi verir.' },
            weekend: { name: 'hafta_sonu', detail: 'Hafta sonlarının ne zaman olduğunu belirten sayı veya metin dizesi.' },
            holidays: { name: 'tatiller', detail: 'Resmi tatiller ve değişken tatiller gibi çalışma takviminden çıkarılacak bir veya daha fazla tarihten oluşan isteğe bağlı aralık.' },
        },
    },
    YEAR: {
        description: 'Bir tarihe karşılık gelen yılı döndürür. Yıl 1900-9999 aralığında bir tam sayı olarak döndürülür.',
        abstract: 'Bir seri numarasını yıla dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/year-function',
            },
        ],
        functionParameter: {
            serialNumber: { name: 'seri_no', detail: 'Bulmak istediğiniz yılın tarihi. Tarihler DATE işlevi kullanılarak veya diğer formüllerin ya da işlevlerin sonucu olarak girilmelidir. Örneğin 23 Mayıs 2008 için DATE(2008,5,23) kullanın. Tarihler metin olarak girilirse sorunlar oluşabilir.' },
        },
    },
    YEARFRAC: {
        description: 'başlangıç_tarihi ve bitiş_tarihi arasındaki tam gün sayısını gösteren yıl oranını döndürür.',
        abstract: 'başlangıç_tarihi ve bitiş_tarihi arasındaki tam gün sayısını gösteren yıl oranını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/yearfrac-function',
            },
        ],
        functionParameter: {
            startDate: { name: 'başlangıç_tarihi', detail: 'Başlangıç tarihini gösteren tarih seri numarası.' },
            endDate: { name: 'bitiş_tarihi', detail: 'Bitiş tarihini gösteren tarih seri numarası.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı sayım temeli türü.' },
        },
    },
};

export default locale;
