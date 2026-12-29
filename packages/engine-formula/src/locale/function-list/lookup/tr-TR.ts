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
    ADDRESS: {
        description: 'Belirtilen satır ve sütun numaralarına göre bir çalışma sayfasındaki hücrenin adresini elde eder. Örneğin ADDRESS(2,3), $C$2 değerini döndürür. Başka bir örnek olarak ADDRESS(77,300), $KN$77 değerini döndürür. ADDRESS işlevi için satır ve sütun numarası bağımsız değişkenlerini sağlamak üzere ROW ve COLUMN gibi diğer işlevleri kullanabilirsiniz.',
        abstract: 'Bir çalışma sayfasındaki tek bir hücreye metin olarak başvuru döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/address-function',
            },
        ],
        functionParameter: {
            row_num: {
                name: 'satır_num',
                detail: 'Hücre başvurusunda kullanılacak satır numarasını belirten sayısal değer.',
            },
            column_num: {
                name: 'sütun_num',
                detail: 'Hücre başvurusunda kullanılacak sütun numarasını belirten sayısal değer.',
            },
            abs_num: {
                name: 'mutlak_num',
                detail: 'Döndürülecek başvuru türünü belirten sayısal değer.',
            },
            a1: {
                name: 'a1',
                detail: 'A1 veya R1C1 başvuru stilini belirten mantıksal değer. A1 stilinde sütunlar alfabetik olarak, satırlar ise sayısal olarak etiketlenir. R1C1 başvuru stilinde hem sütunlar hem de satırlar sayısal olarak etiketlenir. a1 bağımsız değişkeni TRUE ise veya atlanırsa ADDRESS işlevi A1 stili başvuru döndürür; FALSE ise R1C1 stili başvuru döndürür.',
            },
            sheet_text: {
                name: 'sayfa_metni',
                detail: 'Dış başvuru olarak kullanılacak çalışma sayfasının adını belirten metin değeri. Örneğin =ADDRESS(1,1,,,"Sayfa2") formülü Sayfa2!$A$1 sonucunu döndürür. sayfa_metni bağımsız değişkeni atlanırsa sayfa adı kullanılmaz ve işlevin döndürdüğü adres geçerli sayfadaki bir hücreye başvurur.',
            },
        },
    },
    AREAS: {
        description: 'Bir başvurudaki alanların sayısını verir.',
        abstract: 'Bir başvurudaki alanların sayısını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/areas-function',
            },
        ],
        functionParameter: {
            reference: { name: 'başvuru', detail: 'Bir hücreye veya hücreler aralığına başvurudur ve birden fazla alana işaret edebilir.' },
        },
    },
    CHOOSE: {
        description: 'Bir değerler listesinden bir değer seçer.',
        abstract: 'Bir değerler listesinden bir değer seçer.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/choose-function',
            },
        ],
        functionParameter: {
            indexNum: { name: 'dizin_sayısı', detail: 'Hangi değer bağımsız değişkeninin seçildiğini belirtir. dizin_sayısı, 1 ile 254 arasında bir sayı ya da 1 ile 254 arasında bir sayı içeren bir formül veya hücre başvurusu olmalıdır.\ndizin_sayısı 1 ise CHOOSE işlevi değer1 bağımsız değişkenini döndürür; 2 ise değer2 bağımsız değişkenini döndürür ve bu şekilde devam eder.\ndizin_sayısı 1\'den küçükse veya listedeki son değerin sayısından büyükse CHOOSE, #VALUE! hata değerini döndürür.\ndizin_sayısı kesirli bir sayıysa kullanılmadan önce en düşük tamsayıya kesilir.' },
            value1: { name: 'değer1', detail: 'CHOOSE, dizin_sayısı değerine bağlı olarak bir değer veya gerçekleştirilecek bir eylem seçer. Bağımsız değişkenler sayılar, hücre başvuruları, tanımlanmış adlar, formüller, işlevler veya metin olabilir.' },
            value2: { name: 'değer2', detail: '1 ile 254 arasındaki değer bağımsız değişkenleri.' },
        },
    },
    CHOOSECOLS: {
        description: 'Bir diziden belirtilen sütunları döndürür.',
        abstract: 'Bir diziden belirtilen sütunları döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/choosecols-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Yeni dizide döndürülecek sütunları içeren dizi.' },
            colNum1: { name: 'süt_say1', detail: 'Döndürülecek ilk sütun.' },
            colNum2: { name: 'süt_say2', detail: 'Döndürülecek ek sütunlar.' },
        },
    },
    CHOOSEROWS: {
        description: 'Bir diziden belirtilen satırları döndürür.',
        abstract: 'Bir diziden belirtilen satırları döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/chooserows-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Yeni dizide döndürülecek satırları içeren dizi.' },
            rowNum1: { name: 'satır_num1', detail: 'Döndürülecek ilk satır numarası.' },
            rowNum2: { name: 'satır_num2', detail: 'Döndürülecek ek satır numaraları.' },
        },
    },
    COLUMN: {
        description: 'Verilen hücre başvurusunun sütun numarasını verir.',
        abstract: 'Bir başvurunun sütun numarasını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/column-function',
            },
        ],
        functionParameter: {
            reference: { name: 'başvuru', detail: 'Sütun numarasını öğrenmek istediğiniz hücre veya hücre aralığı.' },
        },
    },
    COLUMNS: {
        description: 'Bir dizideki ya da başvurudaki sütun sayısını verir.',
        abstract: 'Bir başvurudaki sütun sayısını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/columns-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Sütun sayısını öğrenmek istediğiniz dizi, dizi formülü veya hücre aralığı başvurusu.' },
        },
    },
    DROP: {
        description: 'Bir dizinin başlangıcından veya sonundan belirtilen sayıda satır veya sütunu hariç tutar.',
        abstract: 'Bir dizinin başlangıcından veya sonundan belirtilen sayıda satır veya sütunu hariç tutar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/drop-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Satır veya sütunların çıkarılacağı dizi.' },
            rows: { name: 'satırlar', detail: 'Çıkarılacak satır sayısı. Negatif bir değer dizinin sonundan çıkarır.' },
            columns: { name: 'sütunlar', detail: 'Hariç tutulacak sütun sayısı. Negatif bir değer dizinin sonundan çıkarır.' },
        },
    },
    EXPAND: {
        description: 'Bir diziyi belirtilen satır ve sütun boyutlarına genişletir veya doldurur.',
        abstract: 'Bir diziyi belirtilen satır ve sütun boyutlarına genişletir veya doldurur.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/expand-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Genişletilecek dizi.' },
            rows: { name: 'satırlar', detail: 'Genişletilmiş dizideki satır sayısı. Eksikse satırlar genişletilmez.' },
            columns: { name: 'sütunlar', detail: 'Genişletilmiş dizideki sütun sayısı. Eksikse sütunlar genişletilmez.' },
            padWith: { name: 'şununla_doldur', detail: 'Doldurulacak değer. Varsayılan değer #N/A\'dır.' },
        },
    },
    FILTER: {
        description: 'FILTER işlevi, tanımladığınız ölçütlere göre bir veri aralığını filtrelemenizi sağlar.',
        abstract: 'FILTER işlevi, tanımladığınız ölçütlere göre bir veri aralığını filtrelemenizi sağlar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/filter-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Filtrelenecek aralık veya dizi.' },
            include: { name: 'ekle', detail: 'TRUE değerinin bir satır veya sütunun korunacağını belirttiği boole değerleri dizisi.' },
            ifEmpty: { name: 'boşsa', detail: 'Korunan öğe yoksa döndürülecek değer.' },
        },
    },
    FORMULATEXT: {
        description: 'Verilen başvurudaki formülü metin olarak verir.',
        abstract: 'Verilen başvurudaki formülü metin olarak verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/formulatext-function',
            },
        ],
        functionParameter: {
            reference: { name: 'başvuru', detail: 'Bir hücreye veya hücre aralığına başvuru.' },
        },
    },
    GETPIVOTDATA: {
        description: 'Bir PivotTable raporunda depolanmış verileri verir.',
        abstract: 'Bir PivotTable raporunda depolanmış verileri verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/getpivotdata-function',
            },
        ],
        functionParameter: {
            dataField: { name: 'veri_alanı', detail: 'Almak istediğiniz verileri içeren PivotTable alanının adı. Tırnak içine alınmalıdır. Örnek: =GETPIVOTDATA("Satış", A3). Burada "Satış" almak istediğimiz Değerler alanıdır. Başka bir alan belirtilmediği için GETPIVOTDATA toplam satış tutarını döndürür.' },
            pivotTable: { name: 'pivot_table', detail: 'Bir PivotTable\'daki herhangi bir hücreye, hücre aralığına veya adlandırılmış hücre aralığına başvuru. Bu bilgi, almak istediğiniz verilerin hangi PivotTable\'da bulunduğunu belirlemek için kullanılır. Örnek: =GETPIVOTDATA("Satış", A3). Burada A3, PivotTable içindeki bir başvurudur ve formüle hangi PivotTable\'ın kullanılacağını bildirir.' },
            field1: { name: 'alan1', detail: 'Almak istediğiniz verileri açıklayan 1 ile 126 arasında alan adı ve öğe adı çifti. Çiftler herhangi bir sırada olabilir. Tarih ve sayılar dışındaki alan adları ve öğe adları tırnak işareti içine alınmalıdır. Örnek: =GETPIVOTDATA("Satış", A3, "Ay", "Mar"). Burada "Ay" alan, "Mar" ise öğedir. Bir alan için birden fazla öğe belirtmek üzere bunları küme parantezleri içine alın (örneğin: {"Mar", "Nis"}). OLAP PivotTable\'lar için öğeler boyutun kaynak adını ve öğenin kaynak adını da içerebilir. Bir OLAP PivotTable için alan ve öğe çifti şöyle görünebilir: "[Product]","[Product].[All Products].[Foods].[Baked Goods]".' },
            item1: { name: 'öğe1', detail: 'Almak istediğiniz verileri açıklayan 1 ile 126 arasında alan adı ve öğe adı çifti. Çiftler herhangi bir sırada olabilir. Tarih ve sayılar dışındaki alan adları ve öğe adları tırnak işareti içine alınmalıdır. Örnek: =GETPIVOTDATA("Satış", A3, "Ay", "Mar"). Burada "Ay" alan, "Mar" ise öğedir. Bir alan için birden fazla öğe belirtmek üzere bunları küme parantezleri içine alın (örneğin: {"Mar", "Nis"}). OLAP PivotTable\'lar için öğeler boyutun kaynak adını ve öğenin kaynak adını da içerebilir. Bir OLAP PivotTable için alan ve öğe çifti şöyle görünebilir: "[Product]","[Product].[All Products].[Foods].[Baked Goods]".' },
        },
    },
    HLOOKUP: {
        description: 'Bir tablonun veya değerler dizisinin üst satırında bir değer arar ve ardından aynı sütunda, tabloda veya dizide belirttiğiniz satırdan bir değer verir. Karşılaştırma değerleriniz bir veri tablosunun üst kısmındaki bir satırda yer alıyorsa ve belirtilen sayıda satır aşağıya bakmak istiyorsanız HLOOKUP kullanın. Karşılaştırma değerleriniz bulmak istediğiniz verilerin solundaki bir sütunda yer alıyorsa VLOOKUP kullanın.',
        abstract: 'Bir tablonun veya değerler dizisinin üst satırında bir değer arar ve ardından aynı sütunda, tabloda veya dizide belirttiğiniz satırdan bir değer verir. Karşılaştırma değerleriniz bir veri tablosunun üst kısmındaki bir satırda yer alıyorsa ve belirtilen sayıda satır aşağıya bakmak istiyorsanız HLOOKUP kullanın. Karşılaştırma değerleriniz bulmak istediğiniz verilerin solundaki bir sütunda yer alıyorsa VLOOKUP kullanın.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/hlookup-function',
            },
        ],
        functionParameter: {
            lookupValue: { name: 'aranan_değer', detail: 'Gerekli. Tablonun ilk satırında bulunacak değer. aranan_değer bir değer, başvuru veya metin dizesi olabilir.' },
            tableArray: { name: 'tablo_dizisi', detail: 'Gerekli. Verilerin arandığı bilgi tablosu. Bir aralık başvurusu veya aralık adı kullanın. tablo_dizisi\'nin ilk satırındaki değerler metin, sayı veya mantıksal değer olabilir. aralık_bak TRUE ise tablo_dizisi\'nin ilk satırındaki değerler artan düzende sıralanmalıdır: ...-2, -1, 0, 1, 2, ..., A-Z, FALSE, TRUE; aksi halde HLOOKUP doğru değeri vermeyebilir. aralık_bak FALSE ise tablo_dizisi\'nin sıralanması gerekmez. Büyük ve küçük harfli metin eşdeğerdir. Değerleri soldan sağa artan sırada sıralayın.' },
            rowIndexNum: { name: 'satır_indis_sayısı', detail: 'Gerekli. Eşleşen değerin döndürüleceği tablo_dizisi içindeki satır numarası. satır_indis_sayısı 1 ise tablo_dizisi\'nin ilk satır değerini, 2 ise ikinci satır değerini verir ve bu şekilde devam eder. satır_indis_sayısı 1\'den küçükse HLOOKUP #VALUE! hata değerini döndürür; tablo_dizisi\'ndeki satır sayısından büyükse #REF! hata değerini döndürür.' },
            rangeLookup: { name: 'aralık_bak', detail: 'İsteğe bağlı. HLOOKUP işlevinin tam eşleşme mi yoksa yaklaşık eşleşme mi bulmasını istediğinizi belirten mantıksal değer. TRUE ise veya atlanırsa yaklaşık eşleşme döndürülür; başka bir deyişle tam eşleşme bulunamazsa aranan_değer\'den küçük olan en büyük değer döndürülür. FALSE ise HLOOKUP tam eşleşme arar; bulunamazsa #N/A hata değeri döndürülür.' },
        },
    },
    HSTACK: {
        description: 'Daha büyük bir dizi döndürmek için dizileri yatay olarak ve sırayla yığınlar.',
        abstract: 'Daha büyük bir dizi döndürmek için dizileri yatay olarak ve sırayla yığınlar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/hstack-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi', detail: 'Yığınlanacak diziler.' },
            array2: { name: 'dizi', detail: 'Yığınlanacak diziler.' },
        },
    },
    HYPERLINK: {
        description: 'Bir hücre içinde köprü oluşturur.',
        abstract: 'Bir hücre içinde köprü oluşturur.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/3093313?hl=tr',
            },
        ],
        functionParameter: {
            url: { name: 'url', detail: 'Bağlantı konumunun tırnak içine alınmış tam URL\'si veya böyle bir URL içeren bir hücreye başvuru. Yalnızca belirli bağlantı türlerine izin verilir: http://, https://, mailto:, aim:, ftp://, gopher://, telnet:// ve news:// kullanılabilir; diğerleri açıkça yasaktır. Başka bir protokol belirtilirse hücrede bağlantı_etiketi görüntülenir ancak köprü oluşturulmaz. Herhangi bir protokol belirtilmezse http:// varsayılır ve url önüne eklenir.' },
            linkLabel: { name: 'bağlantı_etiketi', detail: 'İsteğe bağlı (varsayılan olarak url). Hücrede bağlantı olarak görüntülenecek tırnak içine alınmış metin veya böyle bir etiket içeren hücreye başvuru. bağlantı_etiketi boş bir hücreye başvuruysa geçerli olduğunda url bağlantı olarak, aksi halde düz metin olarak görüntülenir. bağlantı_etiketi boş dize ("") ise hücre boş görünür ancak bağlantıya tıklayarak veya hücreye giderek erişilebilir.' },
        },
    },
    IMAGE: {
        description: 'Alternatif metinle birlikte bir kaynak konumdan hücrelere resim ekler.',
        abstract: 'Belirli bir kaynaktan bir resim döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/image-function',
            },
        ],
        functionParameter: {
            source: { name: 'kaynak', detail: 'Resim dosyasının "https" protokolünü kullanan URL yolu.' },
            altText: { name: 'alternatif_metin', detail: 'Erişilebilirlik için resmi açıklayan alternatif metin.' },
            sizing: { name: 'boyut', detail: 'Resmin boyutlarını belirler.' },
            height: { name: 'yükseklik', detail: 'Resmin piksel cinsinden özel yüksekliği.' },
            width: { name: 'genişlik', detail: 'Resmin piksel cinsinden özel genişliği.' },
        },
    },
    INDEX: {
        description: 'INDEX işlevi, bir tablo veya aralık içindeki bir değeri veya değere yapılan başvuruyu verir.',
        abstract: 'INDEX işlevi, bir tablo veya aralık içindeki bir değeri veya değere yapılan başvuruyu verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/index-function',
            },
        ],
        functionParameter: {
            reference: { name: 'başv', detail: 'Bir veya daha fazla hücre aralığına başvuru.' },
            rowNum: { name: 'satır_sayısı', detail: 'başv içinde başvuru döndürülecek satırın numarası.' },
            columnNum: { name: 'sütun_sayısı', detail: 'başv içinde başvuru döndürülecek sütunun numarası.' },
            areaNum: { name: 'alan_sayısı', detail: 'satır_sayısı ve sütun_sayısı kesişiminin döndürüleceği başv içindeki bir aralığı seçer.' },
        },
    },
    INDIRECT: {
        description: 'Bir metin dizesiyle belirtilmiş başvuruyu verir. Başvurular, içeriklerini görüntülemek için hemen değerlendirilir.',
        abstract: 'Metin değeriyle belirtilen bir başvuruyu verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/indirect-function',
            },
        ],
        functionParameter: {
            refText: { name: 'başv_metni', detail: 'A1 stili başvuru, R1C1 stili başvuru, başvuru olarak tanımlanmış ad veya metin dizesi olarak hücre başvurusu içeren bir hücreye başvuru.' },
            a1: { name: 'a1', detail: 'başv_metni hücresinde bulunan başvuru türünü belirten mantıksal değer.' },
        },
    },
    LOOKUP: {
        description: 'Tek bir satır veya sütuna bakıp ikinci bir satır veya sütundaki aynı konumdan değer bulmanız gerektiğinde kullanılır.',
        abstract: 'Bir vektör veya dizideki değerleri arar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/lookup-function',
            },
        ],
        functionParameter: {
            lookupValue: {
                name: 'aranan_değer',
                detail: 'LOOKUP işlevinin ilk vektörde aradığı değer. aranan_değer bir sayı, metin, mantıksal değer veya bir değere başvuran ad ya da başvuru olabilir.',
            },
            lookupVectorOrArray: {
                name: 'aranan_vektör',
                detail: 'Yalnızca tek bir satır veya tek bir sütun içeren aralık.',
            },
            resultVector: {
                name: 'sonuç_vektör',
                detail: 'Yalnızca tek bir satır veya sütun içeren aralık. sonuç_vektör bağımsız değişkeni aranan_vektör ile aynı boyutta olmalıdır.',
            },
        },
    },
    MATCH: {
        description: 'MATCH işlevi, bir hücre aralığında belirtilen öğeyi arar ve ardından bu öğenin aralıktaki göreli konumunu döndürür.',
        abstract: 'Bir başvuru veya dizideki değerleri arar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/match-function',
            },
        ],
        functionParameter: {
            lookupValue: { name: 'aranan_değer', detail: 'arama_dizisi içinde eşleştirmek istediğiniz değer.' },
            lookupArray: { name: 'arama_dizisi', detail: 'Arama yapılan hücre aralığı.' },
            matchType: { name: 'eşleştir_tür', detail: '-1, 0 veya 1 sayısı.' },
        },
    },
    OFFSET: {
        description: 'Verilen bir başvurudan kaydırılmış bir başvuru döndürür.',
        abstract: 'Verilen bir başvurudan kaydırılmış bir başvuru döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/offset-function',
            },
        ],
        functionParameter: {
            reference: { name: 'başv', detail: 'Kaydırmaya temel oluşturmak istediğiniz başvuru.' },
            rows: { name: 'satırlar', detail: 'Sol üst hücrenin başvurmasını istediğiniz yukarı veya aşağı satır sayısı.' },
            cols: { name: 'sütunlar', detail: 'Sonucun sol üst hücresinin başvurmasını istediğiniz sola veya sağa sütun sayısı.' },
            height: { name: 'yükseklik', detail: 'Döndürülen başvurunun satır sayısı cinsinden yüksekliği. yükseklik pozitif bir sayı olmalıdır.' },
            width: { name: 'genişlik', detail: 'Döndürülen başvurunun sütun sayısı cinsinden genişliği. genişlik pozitif bir sayı olmalıdır.' },
        },
    },
    ROW: {
        description: 'Bir başvurunun satır numarasını verir.',
        abstract: 'Bir başvurunun satır numarasını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/row-function',
            },
        ],
        functionParameter: {
            reference: { name: 'başvuru', detail: 'Satır numarasını öğrenmek istediğiniz hücre veya hücre aralığı.' },
        },
    },
    ROWS: {
        description: 'Bir başvuru ya da dizideki satır sayısını verir.',
        abstract: 'Bir başvurudaki satır sayısını verir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rows-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Satır sayısını öğrenmek istediğiniz dizi, dizi formülü veya hücre aralığı başvurusu.' },
        },
    },
    RTD: {
        description: 'COM otomasyonunu destekleyen bir programdan gerçek zamanlı veri alır.',
        abstract: 'COM otomasyonunu destekleyen bir programdan gerçek zamanlı veri alır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/rtd-function',
            },
        ],
        functionParameter: {
            progId: { name: 'progID', detail: 'Gerekli. Yerel bilgisayarda yüklü kayıtlı bir COM otomasyon eklentisinin ProgID adı. Adı tırnak içine alın.' },
            server: { name: 'sunucu', detail: 'Gerekli. Eklentinin çalışması gereken sunucunun adı. Sunucu yoksa ve program yerel olarak çalıştırılıyorsa bağımsız değişkeni boş bırakın; aksi halde sunucu adını tırnak içine alın (""). RTD işlevini Visual Basic for Applications (VBA) içinde kullanırken sunucu yerel çalışıyor olsa bile çift tırnak veya VBA NullString özelliği gereklidir.' },
            topic1: { name: 'konu1', detail: 'konu1 gereklidir, sonraki konular isteğe bağlıdır. Birlikte benzersiz bir gerçek zamanlı veriyi temsil eden 1 ile 253 arasındaki parametreler.' },
            topic2: { name: 'konu2', detail: 'konu1 gereklidir, sonraki konular isteğe bağlıdır. Birlikte benzersiz bir gerçek zamanlı veriyi temsil eden 1 ile 253 arasındaki parametreler.' },
        },
    },
    SORT: {
        description: 'Bir aralığın veya dizinin içeriğini sıralar.',
        abstract: 'Bir aralığın veya dizinin içeriğini sıralar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sort-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Sıralanacak aralık veya dizi.' },
            sortIndex: { name: 'sıralama_dizini', detail: 'Sıralama ölçütünü (satıra veya sütuna göre) belirten sayı.' },
            sortOrder: { name: 'sıralama_düzeni', detail: 'İstenen sıralama düzenini belirten sayı; artan düzen (varsayılan) için 1, azalan düzen için -1.' },
            byCol: { name: 'sütuna_göre', detail: 'İstenen sıralama yönünü belirten mantıksal değer; FALSE satırlara göre (varsayılan), TRUE sütunlara göre sıralar.' },
        },
    },
    SORTBY: {
        description: 'Bir aralığın veya dizinin içeriğini karşılık gelen aralık veya dizideki değerlere göre sıralar.',
        abstract: 'Bir aralığın veya dizinin içeriğini karşılık gelen aralık veya dizideki değerlere göre sıralar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/sortby-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Sıralanacak aralık veya dizi.' },
            byArray1: { name: 'diziye_göre1', detail: 'Sıralama yaparken temel alınacak aralık veya dizi.' },
            sortOrder1: { name: 'sıralama_düzeni1', detail: 'İstenen sıralama düzenini belirten sayı; artan düzen (varsayılan) için 1, azalan düzen için -1.' },
            byArray2: { name: 'diziye_göre2', detail: 'Sıralama yaparken temel alınacak aralık veya dizi.' },
            sortOrder2: { name: 'sıralama_düzeni2', detail: 'İstenen sıralama düzenini belirten sayı; artan düzen (varsayılan) için 1, azalan düzen için -1.' },
        },
    },
    TAKE: {
        description: 'Bir dizinin başlangıcından veya sonundan belirtilen sayıda bitişik satır veya sütun döndürür.',
        abstract: 'Bir dizinin başlangıcından veya sonundan belirtilen sayıda bitişik satır veya sütun döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/take-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Satır veya sütunların alınacağı dizi.' },
            rows: { name: 'satırlar', detail: 'Alınacak satır sayısı. Negatif bir değer dizinin sonundan alır.' },
            columns: { name: 'sütunlar', detail: 'Alınacak sütun sayısı. Negatif bir değer dizinin sonundan alır.' },
        },
    },
    TOCOL: {
        description: 'Diziyi tek bir sütun olarak döndürür.',
        abstract: 'Diziyi tek bir sütun olarak döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/tocol-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Sütun olarak döndürülecek dizi veya başvuru.' },
            ignore: { name: 'yoksay', detail: 'Belirli değer türlerinin yoksayılıp yoksayılmayacağını belirtir. Varsayılan olarak hiçbir değer yoksayılmaz. Şunlardan birini belirtin:\n0 Tüm değerleri koru (varsayılan)\n1 Boşlukları yoksay\n2 Hataları yoksay\n3 Boşlukları ve hataları yoksay' },
            scanByColumn: { name: 'sütuna_göre_tara', detail: 'Diziyi sütuna göre tarar. Varsayılan olarak dizi satıra göre taranır. Tarama, değerlerin satıra göre mi yoksa sütuna göre mi sıralanacağını belirler.' },
        },
    },
    TOROW: {
        description: 'Diziyi tek bir satır olarak döndürür.',
        abstract: 'Diziyi tek bir satır olarak döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/torow-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Satır olarak döndürülecek dizi veya başvuru.' },
            ignore: { name: 'yoksay', detail: 'Belirli değer türlerinin yoksayılıp yoksayılmayacağını belirtir. Varsayılan olarak hiçbir değer yoksayılmaz. Şunlardan birini belirtin:\n0 Tüm değerleri koru (varsayılan)\n1 Boşlukları yoksay\n2 Hataları yoksay\n3 Boşlukları ve hataları yoksay' },
            scanByColumn: { name: 'sütuna_göre_tara', detail: 'Diziyi sütuna göre tarar. Varsayılan olarak dizi satıra göre taranır. Tarama, değerlerin satıra göre mi yoksa sütuna göre mi sıralanacağını belirler.' },
        },
    },
    TRANSPOSE: {
        description: 'Bir dizinin devriğini döndürür (düşey hücre aralığını yataya veya yatayı düşeye dönüştürür).',
        abstract: 'Bir dizinin devriğini döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/transpose-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Devriğini almak istediğiniz çalışma sayfasındaki hücre aralığı veya değerler dizisi.' },
        },
    },
    UNIQUE: {
        description: 'Bir liste veya aralıktaki benzersiz değerlerin listesini döndürür.',
        abstract: 'Bir liste veya aralıktaki benzersiz değerlerin listesini döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/unique-function',
            },
        ],
        functionParameter: {
            array: { name: 'dizi', detail: 'Benzersiz satır veya sütunların döndürüleceği aralık veya dizi.' },
            byCol: { name: 'sütuna_göre', detail: 'Mantıksal değerdir: FALSE ise veya atlanırsa satırları birbiriyle karşılaştırır ve benzersiz satırları döndürür; TRUE ise sütunları birbiriyle karşılaştırır ve benzersiz sütunları döndürür.' },
            exactlyOnce: { name: 'tek_sefer', detail: 'Mantıksal değerdir: TRUE ise dizide yalnızca bir kez geçen satırları veya sütunları döndürür; FALSE ise veya atlanırsa dizideki tüm farklı satırları veya sütunları döndürür.' },
        },
    },
    VLOOKUP: {
        description: 'Bir tabloda veya aralıkta satıra göre değer bulmanız gerektiğinde VLOOKUP kullanın. Örneğin, bir otomobil parçasının fiyatını parça numarasına göre arayın veya bir çalışanın adını çalışan kimliğine göre bulun.',
        abstract: 'Bir dizinin ilk sütununda arar ve satır boyunca ilerleyerek bir hücrenin değerini döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/vlookup-function',
            },
        ],
        functionParameter: {
            lookupValue: {
                name: 'aranan_değer',
                detail: 'Aramak istediğiniz değer. Aramak istediğiniz değer, tablo_dizisi bağımsız değişkeninde belirttiğiniz hücre aralığının ilk sütununda bulunmalıdır.',
            },
            tableArray: {
                name: 'tablo_dizisi',
                detail: 'VLOOKUP işlevinin aranan_değer ve dönüş değerini arayacağı hücre aralığı. Adlandırılmış bir aralık veya tablo kullanabilir ve bağımsız değişkende hücre başvuruları yerine adları kullanabilirsiniz.',
            },
            colIndexNum: {
                name: 'sütun_indis_sayısı',
                detail: 'Dönüş değerini içeren sütun numarası (tablo_dizisi\'nin en solundaki sütun için 1\'den başlar).',
            },
            rangeLookup: {
                name: 'aralık_bak',
                detail: 'VLOOKUP işlevinin yaklaşık mı yoksa tam eşleşme mi bulmasını istediğinizi belirten mantıksal değer: Yaklaşık eşleşme - 1/TRUE, Tam eşleşme - 0/FALSE.',
            },
        },
    },
    VSTACK: {
        description: 'Daha büyük bir dizi döndürmek için dizileri dikey olarak ve sırayla yığınlar.',
        abstract: 'Daha büyük bir dizi döndürmek için dizileri dikey olarak ve sırayla yığınlar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/vstack-function',
            },
        ],
        functionParameter: {
            array1: { name: 'dizi', detail: 'Yığınlanacak diziler.' },
            array2: { name: 'dizi', detail: 'Yığınlanacak diziler.' },
        },
    },
    WRAPCOLS: {
        description: 'Belirtilen sayıda öğeden sonra sağlanan satır veya sütun değerlerini sütunlara göre sarar.',
        abstract: 'Belirtilen sayıda öğeden sonra sağlanan satır veya sütun değerlerini sütunlara göre sarar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/wrapcols-function',
            },
        ],
        functionParameter: {
            vector: { name: 'vektör', detail: 'Sarılacak vektör veya başvuru.' },
            wrapCount: { name: 'sarma_sayısı', detail: 'Sütun başına maksimum değer sayısı.' },
            padWith: { name: 'şununla_doldur', detail: 'Doldurulacak değer. Varsayılan değer #N/A\'dır.' },
        },
    },
    WRAPROWS: {
        description: 'Belirtilen sayıda öğeden sonra sağlanan satır veya sütun değerlerini satırlara göre sarar.',
        abstract: 'Belirtilen sayıda öğeden sonra sağlanan satır veya sütun değerlerini satırlara göre sarar.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/wraprows-function',
            },
        ],
        functionParameter: {
            vector: { name: 'vektör', detail: 'Sarılacak vektör veya başvuru.' },
            wrapCount: { name: 'sarma_sayısı', detail: 'Satır başına maksimum değer sayısı.' },
            padWith: { name: 'şununla_doldur', detail: 'Doldurulacak değer. Varsayılan değer #N/A\'dır.' },
        },
    },
    XLOOKUP: {
        description: 'Bir aralıkta veya dizide arama yapar ve bulduğu ilk eşleşmeye karşılık gelen öğeyi döndürür. Eşleşme yoksa XLOOKUP en yakın (yaklaşık) eşleşmeyi döndürebilir.',
        abstract: 'Bir aralıkta veya dizide arama yapar ve bulduğu ilk eşleşmeye karşılık gelen öğeyi döndürür. Eşleşme yoksa XLOOKUP en yakın (yaklaşık) eşleşmeyi döndürebilir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/xlookup-function',
            },
        ],
        functionParameter: {
            lookupValue: {
                name: 'aranan_değer',
                detail: 'Aranacak değer. Atlanırsa XLOOKUP, arama_dizisi içinde bulduğu boş hücreleri döndürür.',
            },
            lookupArray: { name: 'arama_dizisi', detail: 'Arama yapılacak dizi veya aralık.' },
            returnArray: { name: 'döndürülen_dizi', detail: 'Döndürülecek dizi veya aralık.' },
            ifNotFound: {
                name: 'bulunamıyorsa',
                detail: 'Geçerli bir eşleşme bulunamadığında döndürülecek metin veya değer. Geçerli bir eşleşme bulunamazsa ve bulunamıyorsa eksikse #N/A döndürülür.',
            },
            matchMode: {
                name: 'eşleştirme_modu',
                detail: 'Eşleştirme türünü belirtin: 0 - Tam eşleşme. Bulunamazsa #N/A döndürülür (varsayılan). -1 - Tam eşleşme. Bulunamazsa bir sonraki küçük öğe döndürülür. 1 - Tam eşleşme. Bulunamazsa bir sonraki büyük öğe döndürülür. 2 - *, ? ve ~ karakterlerinin özel anlam taşıdığı joker karakter eşleşmesi.',
            },
            searchMode: {
                name: 'arama_modu',
                detail: 'Kullanılacak arama modunu belirtin: 1 - İlk öğeden başlayarak arama yap (varsayılan). -1 - Son öğeden başlayarak ters arama yap. 2 - arama_dizisi\'nin artan sırada sıralanmış olmasına dayanan ikili arama yap (sıralı değilse geçersiz sonuç döndürülür). -2 - arama_dizisi\'nin azalan sırada sıralanmış olmasına dayanan ikili arama yap (sıralı değilse geçersiz sonuç döndürülür).',
            },
        },
    },
    XMATCH: {
        description: 'Bir dizide veya hücre aralığında belirtilen bir öğeyi arar ve ardından öğenin göreli konumunu döndürür.',
        abstract: 'Bir dizideki veya hücre aralığındaki öğenin göreli konumunu döndürür.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.microsoft.com/tr-tr/excel/functions/xmatch-function',
            },
        ],
        functionParameter: {
            lookupValue: { name: 'aranan_değer', detail: 'Aranacak değer.' },
            lookupArray: { name: 'arama_dizisi', detail: 'Arama yapılacak dizi veya aralık.' },
            matchMode: { name: 'eşleştirme_modu', detail: 'Eşleştirme türünü belirtin:\n0 - Tam eşleşme (varsayılan)\n-1 - Tam eşleşme veya bir sonraki küçük öğe\n1 - Tam eşleşme veya bir sonraki büyük öğe\n2 - *, ? ve ~ karakterlerinin özel anlam taşıdığı joker karakter eşleşmesi.' },
            searchMode: { name: 'arama_modu', detail: 'Arama türünü belirtin:\n1 - Baştan sona arama (varsayılan)\n-1 - Sondan başa arama (ters arama).\n2 - arama_dizisi\'nin artan sırada sıralanmış olmasına dayanan ikili arama yap. Sıralı değilse geçersiz sonuç döndürülür.\n-2 - arama_dizisi\'nin azalan sırada sıralanmış olmasına dayanan ikili arama yap. Sıralı değilse geçersiz sonuç döndürülür.' },
        },
    },
};

export default locale;
