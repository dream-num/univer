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
    ACCRINT: {
        description: 'Düzenli faiz ödenen bir menkul kıymetin birikmiş faizini döndürür',
        abstract: 'Düzenli faiz ödenen bir menkul kıymetin birikmiş faizini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/accrint-function',
            },
        ],
        functionParameter: {
            issue: { name: 'çıkış', detail: 'Menkul kıymetin çıkış tarihi.' },
            firstInterest: { name: 'ilk_faiz', detail: 'Menkul kıymetin ilk faiz tarihi.' },
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin yıllık kupon oranı.' },
            par: { name: 'nominal', detail: 'Menkul kıymetin nominal değeri.' },
            frequency: { name: 'sıklık', detail: 'Yıl başına düşen kupon ödemesi sayısı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
            calcMethod: { name: 'hesapl_yöntemi', detail: 'Mantıksal bir değerdir: faiz çıkış tarihinden itibaren birikir = DOĞRU veya yoksayılır; faiz son kupon ödeme tarihinden itibaren birikir = YANLIŞ.' },
        },
    },
    ACCRINTM: {
        description: 'Vadesinde faiz ödeyen bir menkul kıymet için birikmiş faizi döndürür',
        abstract: 'Vadesinde faiz ödeyen bir menkul kıymet için birikmiş faizi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/accrintm-function',
            },
        ],
        functionParameter: {
            issue: { name: 'çıkış', detail: 'Menkul kıymetin çıkış tarihi.' },
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin vade tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin yıllık kupon oranı.' },
            par: { name: 'nominal', detail: 'Menkul kıymetin nominal değeri.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    AMORDEGRC: {
        description: 'Bir amortisman katsayısı kullanarak her hesap dönemi için amortismanı döndürür',
        abstract: 'Bir amortisman katsayısı kullanarak her hesap dönemi için amortismanı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/amordegrc-function',
            },
        ],
        functionParameter: {
            cost: { name: 'maliyet', detail: 'Varlığın maliyeti.' },
            datePurchased: { name: 'alış_tarihi', detail: 'Varlığın satın alındığı tarih.' },
            firstPeriod: { name: 'ilk_dönem', detail: 'İlk dönemin son günü.' },
            salvage: { name: 'hurda', detail: 'Varlığın ömrü sonundaki hurda değeri.' },
            period: { name: 'dönem', detail: 'Dönem.' },
            rate: { name: 'oran', detail: 'Amortisman oranı.' },
            basis: { name: 'temel', detail: 'Temel alınacak yıl.' },
        },
    },
    AMORLINC: {
        description: 'Her hesap dönemi için amortismanı döndürür',
        abstract: 'Her hesap dönemi için amortismanı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/amorlinc-function',
            },
        ],
        functionParameter: {
            cost: { name: 'maliyet', detail: 'Varlığın maliyeti.' },
            datePurchased: { name: 'alış_tarihi', detail: 'Varlığın satın alındığı tarih.' },
            firstPeriod: { name: 'ilk_dönem', detail: 'İlk dönemin son günü.' },
            salvage: { name: 'hurda', detail: 'Varlığın ömrü sonundaki hurda değeri.' },
            period: { name: 'dönem', detail: 'Dönem.' },
            rate: { name: 'oran', detail: 'Amortisman oranı.' },
            basis: { name: 'temel', detail: 'Temel alınacak yıl.' },
        },
    },
    COUPDAYBS: {
        description: 'Kupon döneminin başlangıcından mutabakat tarihine kadar olan gün sayısını döndürür',
        abstract: 'Kupon döneminin başlangıcından mutabakat tarihine kadar olan gün sayısını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/coupdaybs-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    COUPDAYS: {
        description: 'Mutabakat tarihini içeren kupon dönemindeki gün sayısını döndürür',
        abstract: 'Mutabakat tarihini içeren kupon dönemindeki gün sayısını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/coupdays-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    COUPDAYSNC: {
        description: 'Mutabakat tarihinden bir sonraki kupon tarihine kadar olan gün sayısını döndürür',
        abstract: 'Mutabakat tarihinden bir sonraki kupon tarihine kadar olan gün sayısını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/coupdaysnc-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    COUPNCD: {
        description: 'Mutabakat tarihinden sonraki kupon tarihini döndürür',
        abstract: 'Mutabakat tarihinden sonraki kupon tarihini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/coupncd-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    COUPNUM: {
        description: 'Mutabakat ve vade tarihleri arasındaki ödenebilir kupon sayısını döndürür',
        abstract: 'Mutabakat ve vade tarihleri arasındaki ödenebilir kupon sayısını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/coupnum-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    COUPPCD: {
        description: 'Mutabakat tarihinden önceki kupon tarihini döndürür',
        abstract: 'Mutabakat tarihinden önceki kupon tarihini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/couppcd-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    CUMIPMT: {
        description: 'İki dönem arasında ödenen bileşik faizi döndürür',
        abstract: 'İki dönem arasında ödenen bileşik faizi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cumipmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Faiz oranı.' },
            nper: { name: 'dönem_sayısı', detail: 'Toplam ödeme dönemi sayısı.' },
            pv: { name: 'bd', detail: 'Bugünkü değer.' },
            startPeriod: { name: 'başlangıç_dönemi', detail: "Hesaplamadaki ilk dönem. Ödeme dönemleri 1'den başlayarak numaralandırılır." },
            endPeriod: { name: 'bitiş_dönemi', detail: 'Hesaplamadaki son dönem.' },
            type: { name: 'tür', detail: 'Ödeme zamanı.' },
        },
    },
    CUMPRINC: {
        description: 'İki dönem arasında borç için ödenen bileşik anaparayı döndürür',
        abstract: 'İki dönem arasında borç için ödenen bileşik anaparayı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/cumprinc-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Faiz oranı.' },
            nper: { name: 'dönem_sayısı', detail: 'Toplam ödeme dönemi sayısı.' },
            pv: { name: 'bd', detail: 'Bugünkü değer.' },
            startPeriod: { name: 'başlangıç_dönemi', detail: "Hesaplamadaki ilk dönem. Ödeme dönemleri 1'den başlayarak numaralandırılır." },
            endPeriod: { name: 'bitiş_dönemi', detail: 'Hesaplamadaki son dönem.' },
            type: { name: 'tür', detail: 'Ödeme zamanı.' },
        },
    },
    DB: {
        description: 'Sabit azalan bakiye yöntemi kullanarak bir varlığın belirtilen dönem içindeki yıpranmasını verir',
        abstract: 'Sabit azalan bakiye yöntemi kullanarak bir varlığın belirtilen dönem içindeki yıpranmasını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/db-function',
            },
        ],
        functionParameter: {
            cost: { name: 'maliyet', detail: 'Varlığın ilk maliyeti.' },
            salvage: { name: 'hurda', detail: 'Amortisman sonundaki değer (bazen varlığın hurda değeri olarak da adlandırılır).' },
            life: { name: 'ömür', detail: 'Varlığın amortismana tabi tutulduğu dönem sayısı (bazen varlığın kullanım ömrü olarak da adlandırılır).' },
            period: { name: 'dönem', detail: 'Yıpranmayı hesaplamak istediğiniz dönem.' },
            month: { name: 'ay', detail: 'İlk yılda bulunan ay sayısı. ay atlanırsa 12 olduğu varsayılır.' },
        },
    },
    DDB: {
        description: 'Çift azalan bakiye yöntemi veya belirttiğiniz diğer bir yöntemle, bir varlığın belirtilen dönem içindeki yıpranmasını verir',
        abstract: 'Çift azalan bakiye yöntemi veya belirttiğiniz diğer bir yöntemle, bir varlığın belirtilen dönem içindeki yıpranmasını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ddb-function',
            },
        ],
        functionParameter: {
            cost: { name: 'maliyet', detail: 'Varlığın ilk maliyeti.' },
            salvage: { name: 'hurda', detail: 'Amortisman sonundaki değer (bazen varlığın hurda değeri olarak da adlandırılır).' },
            life: { name: 'ömür', detail: 'Varlığın amortismana tabi tutulduğu dönem sayısı (bazen varlığın kullanım ömrü olarak da adlandırılır).' },
            period: { name: 'dönem', detail: 'Yıpranmayı hesaplamak istediğiniz dönem.' },
            factor: { name: 'faktör', detail: 'Bakiyenin azalma oranı. faktör atlanırsa 2 (çift azalan bakiye yöntemi) olduğu varsayılır.' },
        },
    },
    DISC: {
        description: 'Menkul kıymet için indirim oranını döndürür',
        abstract: 'Menkul kıymet için indirim oranını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/disc-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            pr: { name: 'fiyat', detail: 'Menkul kıymetin $100 nominal değer başına fiyatı.' },
            redemption: { name: 'itfa', detail: 'Menkul kıymetin $100 nominal değer başına itfa değeri.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    DOLLARDE: {
        description: 'Kesirli olarak gösterilen bir dolar fiyatını, ondalık sayı olarak gösterilen bir dolar fiyatına dönüştürür',
        abstract: 'Kesirli olarak gösterilen bir dolar fiyatını, ondalık sayı olarak gösterilen bir dolar fiyatına dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dollarde-function',
            },
        ],
        functionParameter: {
            fractionalDollar: { name: 'kesirli_para', detail: 'Ondalık simgesiyle ayrılmış bir tam sayı kısmı ve bir kesir kısmı olarak ifade edilen sayı.' },
            fraction: { name: 'payda', detail: 'Kesrin paydasında kullanılacak tam sayı.' },
        },
    },
    DOLLARFR: {
        description: 'Ondalık sayı olarak gösterilen bir dolar fiyatını, kesirli olarak gösterilen bir dolar fiyatına dönüştürür',
        abstract: 'Ondalık sayı olarak gösterilen bir dolar fiyatını, kesirli olarak gösterilen bir dolar fiyatına dönüştürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/dollarfr-function',
            },
        ],
        functionParameter: {
            decimalDollar: { name: 'ondalık_para', detail: 'Ondalık sayı.' },
            fraction: { name: 'payda', detail: 'Kesrin paydasında kullanılacak tam sayı.' },
        },
    },
    DURATION: {
        description: 'Dönemsel faiz ödemeli bir menkul kıymet için yıllık süreyi döndürür',
        abstract: 'Dönemsel faiz ödemeli bir menkul kıymet için yıllık süreyi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/duration-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            coupon: { name: 'kupon', detail: 'Menkul kıymetin yıllık kupon oranı.' },
            yld: { name: 'getiri', detail: 'Menkul kıymetin yıllık getirisi.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    EFFECT: {
        description: 'Nominal yıllık faiz oranı ve yıl başına bileşim dönemi sayısı verildiğinde etkin yıllık faiz oranını döndürür.',
        abstract: 'Nominal yıllık faiz oranı ve yıl başına bileşim dönemi sayısı verildiğinde etkin yıllık faiz oranını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/effect-function',
            },
        ],
        functionParameter: {
            nominalRate: { name: 'nominal_oran', detail: 'Gerekli. Nominal faiz oranı.' },
            npery: { name: 'dönem_sayısı', detail: 'Gerekli. Yıl başına bileşim dönemi sayısı.' },
        },
    },
    FV: {
        description: 'Bir yatırımın gelecek değerini verir',
        abstract: 'Bir yatırımın gelecek değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/fv-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Dönem başına faiz oranı.' },
            nper: { name: 'dönem_sayısı', detail: 'Bir yıllık gelirdeki (anüite) toplam ödeme dönemi sayısı.' },
            pmt: { name: 'dönemsel_ödeme', detail: 'Her dönem yapılan ödeme; yıllık gelir süresi boyunca değişemez.' },
            pv: { name: 'bd', detail: 'Bugünkü değer veya gelecekte yapılacak bir dizi ödemenin bugünkü toplam değeri.' },
            type: { name: 'tür', detail: 'Ödemelerin vadesinin ne zaman geleceğini gösteren 0 veya 1 sayısı.' },
        },
    },
    FVSCHEDULE: {
        description: 'Başlangıç anaparasının bir dizi bileşik faiz oranı uygulandıktan sonraki gelecek değerini verir',
        abstract: 'Başlangıç anaparasının bir dizi bileşik faiz oranı uygulandıktan sonraki gelecek değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/fvschedule-function',
            },
        ],
        functionParameter: {
            principal: { name: 'anapara', detail: 'Bugünkü değer.' },
            schedule: { name: 'program', detail: 'Uygulanacak faiz oranları dizisi.' },
        },
    },
    INTRATE: {
        description: 'Tam olarak yatırım yapılan bir menkul kıymetin faiz oranını döndürür.',
        abstract: 'Tam olarak yatırım yapılan bir menkul kıymetin faiz oranını döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/intrate-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Gerekli. Menkul kıymetin mutabakat tarihi. Menkul kıymet mutabakat tarihi, menkul kıymetin çıkış tarihinden sonra alıcıya teslim edildiği tarihtir.' },
            maturity: { name: 'vade', detail: 'Gerekli. Menkul kıymetin vade tarihi. Vade tarihi, menkul kıymetin süresinin dolduğu tarihtir.' },
            investment: { name: 'yatırım', detail: 'Gerekli. Menkul kıymete yatırılan miktar.' },
            redemption: { name: 'itfa', detail: 'Gerekli. Vadesinde alınacak miktar.' },
            basis: { name: 'temel', detail: 'İsteğe bağlı. Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    IPMT: {
        description: 'Dönemsel sabit ödemeli ve sabit faiz oranlı bir yatırımın verilen dönem için faiz ödemesini verir.',
        abstract: 'Dönemsel sabit ödemeli ve sabit faiz oranlı bir yatırımın verilen dönem için faiz ödemesini verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ipmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Gerekli. Dönem başına düşen faiz oranı.' },
            per: { name: 'dönem', detail: 'Gerekli. Faiz tutarını bulmak istediğiniz ve 1 ile dönem_sayısı arasında olması gereken dönem.' },
            nper: { name: 'dönem_sayısı', detail: 'Gerekli. Bir yıllık gelirdeki (anüite) toplam ödeme dönemi sayısı.' },
            pv: { name: 'bd', detail: 'Gerekli. Bugünkü değer veya gelecekte yapılacak bir dizi ödemenin bugünkü toplam değeri.' },
            fv: { name: 'gd', detail: 'İsteğe bağlı. Gelecek değer veya son ödeme yapıldıktan sonra elde etmek istediğiniz nakit bakiyesi. gd atlanırsa 0 olduğu varsayılır (örneğin bir kredinin gelecek değeri 0 olur).' },
            type: { name: 'tür', detail: 'İsteğe bağlı. Ödemelerin vadesinin ne zaman geleceğini gösteren 0 veya 1 sayısı. tür atlanırsa 0 olduğu varsayılır.' },
        },
    },
    IRR: {
        description: 'Bir dizi nakit akışı için iç verim oranını verir',
        abstract: 'Bir dizi nakit akışı için iç verim oranını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/irr-function',
            },
        ],
        functionParameter: {
            values: { name: 'değerler', detail: 'İç verim oranını hesaplamak istediğiniz sayıları içeren bir dizi veya hücre başvurusu.\n1. İç verim oranını hesaplamak için değerler en az bir pozitif değer ve bir negatif değer içermelidir.\n2. IRR, nakit akışlarının sırasını yorumlamak için değerler sırasını kullanır. Ödeme ve gelir değerlerinizi istediğiniz sırayla girdiğinizden emin olun.\n3. Bir dizi veya başvuru bağımsız değişkeni metin, mantıksal değerler veya boş hücreler içeriyorsa bu değerler yoksayılır.' },
            guess: { name: 'tahmin', detail: 'IRR sonucuna yakın olduğunu tahmin ettiğiniz bir sayı.' },
        },
    },
    ISPMT: {
        description: 'Yatırımın belirli bir döneminde ödenen faizi hesaplar',
        abstract: 'Yatırımın belirli bir döneminde ödenen faizi hesaplar',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ispmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Yatırımın faiz oranı.' },
            per: { name: 'dönem', detail: 'Faizini bulmak istediğiniz dönem; 1 ile dönem_sayısı arasında olmalıdır.' },
            nper: { name: 'dönem_sayısı', detail: 'Yatırımın toplam ödeme dönemi sayısı.' },
            pv: { name: 'bd', detail: 'Yatırımın bugünkü değeri. Bir borç için bd, borç tutarıdır.' },
        },
    },
    MDURATION: {
        description: 'Nominal değeri $100 kabul edilen bir menkul kıymet için Macauley farklılaştırılmış süresini döndürür',
        abstract: 'Nominal değeri $100 kabul edilen bir menkul kıymet için Macauley farklılaştırılmış süresini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mduration-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            coupon: { name: 'kupon', detail: 'Menkul kıymetin yıllık kupon oranı.' },
            yld: { name: 'getiri', detail: 'Menkul kıymetin yıllık getirisi.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    MIRR: {
        description: 'Pozitif ve negatif nakit akışlarının farklı oranlarda finanse edildiği durumlarda iç verim oranını verir',
        abstract: 'Pozitif ve negatif nakit akışlarının farklı oranlarda finanse edildiği durumlarda iç verim oranını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/mirr-function',
            },
        ],
        functionParameter: {
            values: { name: 'değerler', detail: 'Sayıları içeren bir dizi veya hücre başvurusu. Bu sayılar, düzenli dönemlerde gerçekleşen bir dizi ödemeyi (negatif değerler) ve geliri (pozitif değerler) temsil eder.\n1. Değiştirilmiş iç verim oranını hesaplamak için değerler en az bir pozitif değer ve bir negatif değer içermelidir. Aksi takdirde MIRR işlevi #DIV/0! hata değerini verir.\n2. Bir dizi veya başvuru bağımsız değişkeni metin, mantıksal değerler veya boş hücreler içeriyorsa bu değerler yoksayılır; ancak sıfır değerine sahip hücreler dahil edilir.' },
            financeRate: { name: 'finansman_faiz_oranı', detail: 'Nakit akışlarında kullanılan paraya ödediğiniz faiz oranı.' },
            reinvestRate: { name: 'tekrar_yatırım_oranı', detail: 'Nakit akışlarını yeniden yatırdığınızda elde edeceğiniz faiz oranı.' },
        },
    },
    NOMINAL: {
        description: 'Yıllık nominal faiz oranını döndürür',
        abstract: 'Yıllık nominal faiz oranını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/nominal-function',
            },
        ],
        functionParameter: {
            effectRate: { name: 'etkin_oran', detail: 'Etkin faiz oranı.' },
            npery: { name: 'dönem_sayısı', detail: 'Yıl başına bileşim dönemi sayısı.' },
        },
    },
    NPER: {
        description: 'Bir yatırımın dönem sayısını verir',
        abstract: 'Bir yatırımın dönem sayısını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/nper-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Dönem başına faiz oranı.' },
            pmt: { name: 'dönemsel_ödeme', detail: 'Her dönem yapılan ödeme; yıllık gelir süresi boyunca değişemez.' },
            pv: { name: 'bd', detail: 'Bugünkü değer veya gelecekte yapılacak bir dizi ödemenin bugünkü toplam değeri.' },
            fv: { name: 'gd', detail: 'Gelecek değer veya son ödeme yapıldıktan sonra elde etmek istediğiniz nakit bakiyesi.' },
            type: { name: 'tür', detail: 'Ödemelerin vadesinin ne zaman geleceğini gösteren 0 veya 1 sayısı.' },
        },
    },
    NPV: {
        description: 'Bir dizi dönemsel nakit akışı ve bir indirim oranına göre bir yatırımın bugünkü net değerini verir',
        abstract: 'Bir dizi dönemsel nakit akışı ve bir indirim oranına göre bir yatırımın bugünkü net değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/npv-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Bir dönem uzunluğu boyunca uygulanan indirim oranı.' },
            value1: { name: 'değer1', detail: 'Ödemeleri ve gelirleri temsil eden 1 ile 254 arasındaki bağımsız değişkenler.' },
            value2: { name: 'değer2', detail: 'Ödemeleri ve gelirleri temsil eden 1 ile 254 arasındaki bağımsız değişkenler.' },
        },
    },
    ODDFPRICE: {
        description: 'Tek ilk dönemli bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        abstract: 'Tek ilk dönemli bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/oddfprice-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            issue: { name: 'çıkış', detail: 'Menkul kıymetin çıkış tarihi.' },
            firstCoupon: { name: 'ilk_kupon', detail: 'Menkul kıymetin ilk kupon tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin faiz oranı.' },
            yld: { name: 'getiri', detail: 'Menkul kıymetin yıllık getirisi.' },
            redemption: { name: 'itfa', detail: 'Menkul kıymetin $100 nominal değer başına itfa değeri.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı. Yıllık ödemeler için sıklık = 1; altı aylık için sıklık = 2; üç aylık için sıklık = 4.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    ODDFYIELD: {
        description: 'Tek ilk dönemli bir menkul kıymet için getiriyi döndürür',
        abstract: 'Tek ilk dönemli bir menkul kıymet için getiriyi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/oddfyield-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            issue: { name: 'çıkış', detail: 'Menkul kıymetin çıkış tarihi.' },
            firstCoupon: { name: 'ilk_kupon', detail: 'Menkul kıymetin ilk kupon tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin faiz oranı.' },
            pr: { name: 'fiyat', detail: 'Menkul kıymetin fiyatı.' },
            redemption: { name: 'itfa', detail: 'Menkul kıymetin $100 nominal değer başına itfa değeri.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı. Yıllık ödemeler için sıklık = 1; altı aylık için sıklık = 2; üç aylık için sıklık = 4.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    ODDLPRICE: {
        description: 'Tek son dönemli bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        abstract: 'Tek son dönemli bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/oddlprice-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            lastInterest: { name: 'son_faiz', detail: 'Menkul kıymetin son kupon tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin faiz oranı.' },
            yld: { name: 'getiri', detail: 'Menkul kıymetin yıllık getirisi.' },
            redemption: { name: 'itfa', detail: 'Menkul kıymetin $100 nominal değer başına itfa değeri.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı. Yıllık ödemeler için sıklık = 1; altı aylık için sıklık = 2; üç aylık için sıklık = 4.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    ODDLYIELD: {
        description: 'Tek son dönemli bir menkul kıymetin getirisini döndürür',
        abstract: 'Tek son dönemli bir menkul kıymetin getirisini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/oddlyield-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            lastInterest: { name: 'son_faiz', detail: 'Menkul kıymetin son kupon tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin faiz oranı.' },
            pr: { name: 'fiyat', detail: 'Menkul kıymetin fiyatı.' },
            redemption: { name: 'itfa', detail: 'Menkul kıymetin $100 nominal değer başına itfa değeri.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı. Yıllık ödemeler için sıklık = 1; altı aylık için sıklık = 2; üç aylık için sıklık = 4.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    PDURATION: {
        description: 'Bir yatırımın belirtilen bir değere ulaşması için gereken dönem sayısını döndürür',
        abstract: 'Bir yatırımın belirtilen bir değere ulaşması için gereken dönem sayısını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/pduration-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'oran, dönem başına düşen faiz oranıdır.' },
            pv: { name: 'bd', detail: 'bd, yatırımın bugünkü değeridir.' },
            fv: { name: 'gd', detail: 'gd, yatırımın gelecekteki istenen değeridir.' },
        },
    },
    PMT: {
        description: 'Bir yıllık gelir için dönemsel ödemeyi döndürür',
        abstract: 'Bir yıllık gelir için dönemsel ödemeyi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/pmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Dönem başına faiz oranı.' },
            nper: { name: 'dönem_sayısı', detail: 'Bir yıllık gelirdeki (anüite) toplam ödeme dönemi sayısı.' },
            pv: { name: 'bd', detail: 'Bugünkü değer veya gelecekte yapılacak bir dizi ödemenin bugünkü toplam değeri.' },
            fv: { name: 'gd', detail: 'Gelecek değer veya son ödeme yapıldıktan sonra elde etmek istediğiniz nakit bakiyesi.' },
            type: { name: 'tür', detail: 'Ödemelerin vadesinin ne zaman geleceğini gösteren 0 veya 1 sayısı.' },
        },
    },
    PPMT: {
        description: 'Bir yatırımın belirli bir dönemi için anapara ödemesini verir',
        abstract: 'Bir yatırımın belirli bir dönemi için anapara ödemesini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/ppmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Dönem başına faiz oranı.' },
            per: { name: 'dönem', detail: 'Anapara ödemesini bulmak istediğiniz ve 1 ile dönem_sayısı arasında olması gereken dönem.' },
            nper: { name: 'dönem_sayısı', detail: 'Bir yıllık gelirdeki (anüite) toplam ödeme dönemi sayısı.' },
            pv: { name: 'bd', detail: 'Bugünkü değer veya gelecekte yapılacak bir dizi ödemenin bugünkü toplam değeri.' },
            fv: { name: 'gd', detail: 'Gelecek değer veya son ödeme yapıldıktan sonra elde etmek istediğiniz nakit bakiyesi.' },
            type: { name: 'tür', detail: 'Ödemelerin vadesinin ne zaman geleceğini gösteren 0 veya 1 sayısı.' },
        },
    },
    PRICE: {
        description: 'Dönemsel faiz ödeyen bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        abstract: 'Dönemsel faiz ödeyen bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/price-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin faiz oranı.' },
            yld: { name: 'getiri', detail: 'Menkul kıymetin yıllık getirisi.' },
            redemption: { name: 'itfa', detail: 'Menkul kıymetin $100 nominal değer başına itfa değeri.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı. Yıllık ödemeler için sıklık = 1; altı aylık için sıklık = 2; üç aylık için sıklık = 4.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    PRICEDISC: {
        description: 'İndirimli bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        abstract: 'İndirimli bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/pricedisc-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            discount: { name: 'indirim', detail: 'Menkul kıymetin indirim oranı.' },
            redemption: { name: 'itfa', detail: 'Menkul kıymetin $100 nominal değer başına itfa değeri.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    PRICEMAT: {
        description: 'Vadesinde faiz ödeyen bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        abstract: 'Vadesinde faiz ödeyen bir menkul kıymet için $100 nominal değer başına fiyatı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/pricemat-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            issue: { name: 'çıkış', detail: 'Menkul kıymetin çıkış tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin faiz oranı.' },
            yld: { name: 'getiri', detail: 'Menkul kıymetin yıllık getirisi.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    PV: {
        description: 'Bir yatırımın bugünkü değerini verir',
        abstract: 'Bir yatırımın bugünkü değerini verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/pv-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Dönem başına faiz oranı.' },
            nper: { name: 'dönem_sayısı', detail: 'Bir yıllık gelirdeki (anüite) toplam ödeme dönemi sayısı.' },
            pmt: { name: 'dönemsel_ödeme', detail: 'Her dönem yapılan ödeme; yıllık gelir süresi boyunca değişemez.' },
            fv: { name: 'gd', detail: 'Gelecek değer veya son ödeme yapıldıktan sonra elde etmek istediğiniz nakit bakiyesi.' },
            type: { name: 'tür', detail: 'Ödemelerin vadesinin ne zaman geleceğini gösteren 0 veya 1 sayısı.' },
        },
    },
    RATE: {
        description: 'Bir yıllık gelirin dönem başına faiz oranını verir',
        abstract: 'Bir yıllık gelirin dönem başına faiz oranını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rate-function',
            },
        ],
        functionParameter: {
            nper: { name: 'dönem_sayısı', detail: 'Bir yıllık gelirdeki (anüite) toplam ödeme dönemi sayısı.' },
            pmt: { name: 'dönemsel_ödeme', detail: 'Her dönem yapılan ödeme; yıllık gelir süresi boyunca değişemez.' },
            pv: { name: 'bd', detail: 'Bugünkü değer veya gelecekte yapılacak bir dizi ödemenin bugünkü toplam değeri.' },
            fv: { name: 'gd', detail: 'Gelecek değer veya son ödeme yapıldıktan sonra elde etmek istediğiniz nakit bakiyesi.' },
            type: { name: 'tür', detail: 'Ödemelerin vadesinin ne zaman geleceğini gösteren 0 veya 1 sayısı.' },
            guess: { name: 'tahmin', detail: 'Oranın ne olacağına ilişkin tahmininiz.' },
        },
    },
    RECEIVED: {
        description: 'Tam olarak yatırım yapılan bir menkul kıymetin vadesinde alınan tutarı döndürür',
        abstract: 'Tam olarak yatırım yapılan bir menkul kıymetin vadesinde alınan tutarı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/received-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            investment: { name: 'yatırım', detail: 'Menkul kıymete yatırılan miktar.' },
            discount: { name: 'indirim', detail: 'Menkul kıymetin indirim oranı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    RRI: {
        description: 'Bir yatırımın büyümesi için eşdeğer bir faiz oranı verir',
        abstract: 'Bir yatırımın büyümesi için eşdeğer bir faiz oranı verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rri-function',
            },
        ],
        functionParameter: {
            nper: { name: 'dönem_sayısı', detail: 'dönem_sayısı, yatırım dönemlerinin sayısıdır.' },
            pv: { name: 'bd', detail: 'bd, yatırımın bugünkü değeridir.' },
            fv: { name: 'gd', detail: 'gd, yatırımın gelecekteki değeridir.' },
        },
    },
    SLN: {
        description: 'Bir varlığın bir dönem için doğrusal amortismanını verir',
        abstract: 'Bir varlığın bir dönem için doğrusal amortismanını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sln-function',
            },
        ],
        functionParameter: {
            cost: { name: 'maliyet', detail: 'Varlığın ilk maliyeti.' },
            salvage: { name: 'hurda', detail: 'Amortisman sonundaki değer (bazen varlığın hurda değeri olarak da adlandırılır).' },
            life: { name: 'ömür', detail: 'Varlığın amortismana tabi tutulduğu dönem sayısı (bazen varlığın kullanım ömrü olarak da adlandırılır).' },
        },
    },
    SYD: {
        description: 'Bir varlığın belirtilen dönem için yılların toplamı yöntemiyle amortismanını verir',
        abstract: 'Bir varlığın belirtilen dönem için yılların toplamı yöntemiyle amortismanını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/syd-function',
            },
        ],
        functionParameter: {
            cost: { name: 'maliyet', detail: 'Varlığın ilk maliyeti.' },
            salvage: { name: 'hurda', detail: 'Amortisman sonundaki değer (bazen varlığın hurda değeri olarak da adlandırılır).' },
            life: { name: 'ömür', detail: 'Varlığın amortismana tabi tutulduğu dönem sayısı (bazen varlığın kullanım ömrü olarak da adlandırılır).' },
            per: { name: 'dönem', detail: 'ömür ile aynı birimi kullanması gereken dönem.' },
        },
    },
    TBILLEQ: {
        description: 'Hazine bonosu için tahvil eşdeğeri getiriyi döndürür',
        abstract: 'Hazine bonosu için tahvil eşdeğeri getiriyi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/tbilleq-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'düzenleme', detail: 'Hazine bonosunun düzenleme tarihi.' },
            maturity: { name: 'vade', detail: 'Hazine bonosunun vade tarihi.' },
            discount: { name: 'indirim', detail: 'Hazine bonosunun indirim oranı.' },
        },
    },
    TBILLPRICE: {
        description: 'Hazine bonosu için $100 nominal değer başına fiyatı döndürür',
        abstract: 'Hazine bonosu için $100 nominal değer başına fiyatı döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/tbillprice-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'düzenleme', detail: 'Hazine bonosunun düzenleme tarihi.' },
            maturity: { name: 'vade', detail: 'Hazine bonosunun vade tarihi.' },
            discount: { name: 'indirim', detail: 'Hazine bonosunun indirim oranı.' },
        },
    },
    TBILLYIELD: {
        description: 'Hazine bonosu için getiriyi döndürür',
        abstract: 'Hazine bonosu için getiriyi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/tbillyield-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'düzenleme', detail: 'Hazine bonosunun düzenleme tarihi.' },
            maturity: { name: 'vade', detail: 'Hazine bonosunun vade tarihi.' },
            pr: { name: 'fiyat', detail: 'Hazine bonosunun $100 nominal değer başına fiyatı.' },
        },
    },
    VDB: {
        description: 'Azalan bakiye yöntemi kullanarak belirli veya kısmi bir dönem için bir varlığın amortismanını verir',
        abstract: 'Azalan bakiye yöntemi kullanarak belirli veya kısmi bir dönem için bir varlığın amortismanını verir',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/vdb-function',
            },
        ],
        functionParameter: {
            cost: { name: 'maliyet', detail: 'Varlığın ilk maliyeti.' },
            salvage: { name: 'hurda', detail: 'Amortisman sonundaki değer (bazen varlığın hurda değeri olarak da adlandırılır).' },
            life: { name: 'ömür', detail: 'Varlığın amortismana tabi tutulduğu dönem sayısı (bazen varlığın kullanım ömrü olarak da adlandırılır).' },
            startPeriod: { name: 'başlangıç_dönemi', detail: 'Amortismanı hesaplamak istediğiniz başlangıç dönemi.' },
            endPeriod: { name: 'son_dönem', detail: 'Amortismanı hesaplamak istediğiniz son dönem.' },
            factor: { name: 'faktör', detail: 'Bakiyenin azalma oranı. faktör atlanırsa 2 (çift azalan bakiye yöntemi) olduğu varsayılır.' },
            noSwitch: { name: 'değiştirme', detail: 'Amortisman azalan bakiye hesaplamasından büyük olduğunda doğrusal amortismana geçilip geçilmeyeceğini belirten mantıksal değer.' },
        },
    },
    XIRR: {
        description: 'Dönemsel olması gerekmeyen bir nakit akışı planı için iç verim oranını döndürür',
        abstract: 'Dönemsel olması gerekmeyen bir nakit akışı planı için iç verim oranını döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/xirr-function',
            },
        ],
        functionParameter: {
            values: { name: 'değerler', detail: 'tarihler içindeki ödeme planına karşılık gelen nakit akışı serisi. İlk ödeme isteğe bağlıdır ve yatırımın başlangıcında gerçekleşen bir maliyete veya ödemeye karşılık gelir. İlk değer bir maliyet veya ödeme ise negatif bir değer olmalıdır. Sonraki tüm ödemeler 365 günlük yıl esasına göre indirgenir. değerler serisi en az bir pozitif ve bir negatif değer içermelidir.' },
            dates: { name: 'tarihler', detail: 'Nakit akışı ödemelerine karşılık gelen ödeme tarihleri planı. Tarihler herhangi bir sırada olabilir.' },
            guess: { name: 'tahmin', detail: 'XIRR sonucuna yakın olduğunu tahmin ettiğiniz bir sayı.' },
        },
    },
    XNPV: {
        description: 'Dönemsel olması gerekmeyen bir nakit akışı planı için bugünkü net değeri döndürür',
        abstract: 'Dönemsel olması gerekmeyen bir nakit akışı planı için bugünkü net değeri döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/xnpv-function',
            },
        ],
        functionParameter: {
            rate: { name: 'oran', detail: 'Nakit akışına uygulanacak indirim oranı.' },
            values: { name: 'değerler', detail: 'tarihler içindeki ödeme planına karşılık gelen nakit akışı serisi. İlk ödeme isteğe bağlıdır ve yatırımın başlangıcında gerçekleşen bir maliyete veya ödemeye karşılık gelir. İlk değer bir maliyet veya ödeme ise negatif bir değer olmalıdır. Sonraki tüm ödemeler 365 günlük yıl esasına göre indirgenir. değerler serisi en az bir pozitif ve bir negatif değer içermelidir.' },
            dates: { name: 'tarihler', detail: 'Nakit akışı ödemelerine karşılık gelen ödeme tarihleri planı. Tarihler herhangi bir sırada olabilir.' },
        },
    },
    YIELD: {
        description: 'Dönemsel faiz ödeyen bir menkul kıymetin getirisini döndürür',
        abstract: 'Dönemsel faiz ödeyen bir menkul kıymetin getirisini döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/yield-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin faiz oranı.' },
            pr: { name: 'fiyat', detail: 'Menkul kıymetin $100 nominal değer başına fiyatı.' },
            redemption: { name: 'itfa', detail: 'Menkul kıymetin $100 nominal değer başına itfa değeri.' },
            frequency: { name: 'sıklık', detail: 'Yıllık kupon ödemesi sayısı. Yıllık ödemeler için sıklık = 1; altı aylık için sıklık = 2; üç aylık için sıklık = 4.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    YIELDDISC: {
        description: 'İndirimli bir menkul kıymet (örneğin hazine bonosu) için yıllık getiriyi döndürür',
        abstract: 'İndirimli bir menkul kıymet (örneğin hazine bonosu) için yıllık getiriyi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/yielddisc-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            pr: { name: 'fiyat', detail: 'Menkul kıymetin $100 nominal değer başına fiyatı.' },
            redemption: { name: 'itfa', detail: 'Menkul kıymetin $100 nominal değer başına itfa değeri.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
    YIELDMAT: {
        description: 'Vadesinde faiz ödeyen bir menkul kıymet için yıllık getiriyi döndürür',
        abstract: 'Vadesinde faiz ödeyen bir menkul kıymet için yıllık getiriyi döndürür',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/yieldmat-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'mutabakat', detail: 'Menkul kıymetin mutabakat tarihi.' },
            maturity: { name: 'vade', detail: 'Menkul kıymetin vade tarihi.' },
            issue: { name: 'çıkış', detail: 'Menkul kıymetin çıkış tarihi.' },
            rate: { name: 'oran', detail: 'Menkul kıymetin faiz oranı.' },
            pr: { name: 'fiyat', detail: 'Menkul kıymetin $100 nominal değer başına fiyatı.' },
            basis: { name: 'temel', detail: 'Kullanılacak gün sayısı temelinin türü.' },
        },
    },
};

export default locale;
