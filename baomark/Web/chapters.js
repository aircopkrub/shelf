// Chapter words, in every language we know. To teach Baomark a new one, add it to WORDS and run tools/test_chapters.mjs.
//   n     words that go with a number, before or after it: "Chapter 1", "1. Kapitel", "บทที่ ๑"
//   pre   the same, but only before the number: "Day 3" (because "3 day" is ordinary text)
//   alone titles that stand by themselves: "Prologue", "คำนำ"
//   num   numbers written as words, including "first", "second"
// Capitals, accents, zero-width spaces, brackets and decorations around a title are ignored when matching.
// Digits of every script (1 ๑ ១ १ ١), Roman numerals and 一二三 work everywhere.
export const WORDS = {
  th: {
    n: 'บทที่ บท ตอนที่ ตอน ภาคที่ ภาค เล่มที่ เล่ม องก์ที่ องก์ ฉากที่ ฉาก ส่วนที่ บรรพที่ บรรพ ปักษ์ที่ กัณฑ์ที่ ตอนพิเศษ ตอนพิเศษที่ บทพิเศษ บทพิเศษที่ อีพี',
    pre: 'คืนที่ จดหมายฉบับที่',
    alone: 'บทนำ คำนำ บทเกริ่นนำ บทเกริ่น เกริ่นนำ เกริ่น อารัมภบท ปฐมบท ปัจฉิมบท บทส่งท้าย ส่งท้าย บทส่งท้ายพิเศษ บทคั่น บทสุดท้าย บทจบ บทสรุป ตอนจบ ตอนสุดท้าย ตอนอวสาน อวสาน ตอนพิเศษ บทพิเศษ คำนำผู้เขียน คำนำผู้แปล คำนำสำนักพิมพ์ คำนิยม คำอุทิศ กิตติกรรมประกาศ จากใจผู้เขียน จากใจนักเขียน จากผู้เขียน ภาคผนวก เชิงอรรถ แนะนำตัวละคร ประวัติผู้เขียน',
    num: 'ศูนย์ หนึ่ง สอง สาม สี่ ห้า หก เจ็ด แปด เก้า สิบ เอ็ด ยี่สิบ ร้อย แรก',
  },
  lo: { n: 'ບົດທີ່ ບົດທີ ບົດ ຕອນທີ່ ຕອນທີ ຕອນ ພາກທີ່ ພາກທີ ພາກ ເຫຼັ້ມທີ', alone: 'ບົດນຳ ຄຳນຳ ບົດສົ່ງທ້າຍ', num: 'ໜຶ່ງ ໜຶ່ງ ສອງ ສາມ ສີ່ ຫ້າ ຫົກ ເຈັດ ແປດ ເກົ້າ ສິບ' },
  km: { n: 'ជំពូកទី ជំពូក ភាគទី ភាគ មេរៀនទី វគ្គទី វគ្គ', alone: 'អារម្ភកថា បុព្វកថា សេចក្តីផ្តើម សេចក្ដីផ្ដើម', num: 'មួយ ពីរ បី បួន ប្រាំ ដប់' },
  my: { n: 'အခန်း အပိုင်း', alone: 'နိဒါန်း နိဂုံး အမှာစာ', num: 'တစ် နှစ် သုံး လေး ငါး ခြောက် ခုနစ် ရှစ် ကိုး ဆယ်' },
  en: {
    n: 'chapter chap ch part pt book volume vol episode ep section',
    pre: 'act scene canto stave letter lesson unit appendix day night season arc special extra bonus side~story week year',
    alone: 'prologue prolog epilogue epilog interlude intermission foreword preface introduction intro afterword postscript preamble prelude overture coda conclusion finale acknowledgements acknowledgments acknowledgement dedication epigraph appendix glossary author’s~note author\'s~note authors~note translator’s~note translator\'s~note editor’s~note about~the~author final~chapter last~chapter the~final~chapter the~last~chapter side~story bonus~chapter special~chapter extra~chapter',
    num: 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth thirtieth last final',
  },
  vi: { n: 'chương phần hồi quyển tập', pre: 'ngoại~truyện phiên~ngoại', alone: 'lời~mở~đầu mở~đầu lời~nói~đầu lời~giới~thiệu lời~tựa lời~kết vĩ~thanh ngoại~truyện phiên~ngoại chương~cuối đoạn~kết lời~cảm~ơn lời~bạt', num: 'một hai ba bốn năm sáu bảy tám chín mười mươi mốt lăm nhất nhì tư' },
  id: { n: 'bab bagian bahagian buku jilid episode episod', alone: 'prolog epilog pendahuluan pengantar kata~pengantar prakata prawacana penutup ucapan~terima~kasih tentang~penulis', num: 'satu dua tiga empat lima enam tujuh delapan lapan sembilan sepuluh sebelas belas puluh pertama kedua ketiga keempat kelima' },
  tl: { n: 'kabanata bahagi aklat', alone: 'paunang~salita panimula simula wakas prologo epilogo', num: 'isa dalawa tatlo apat lima anim pito walo siyam sampu una ikalawa ikatlo' },
  es: {
    n: 'capítulo cap parte libro tomo volumen episodio sección', pre: 'acto escena canto carta lección jornada',
    alone: 'prólogo epílogo prefacio introducción interludio intermedio posfacio preámbulo conclusión agradecimientos dedicatoria apéndice nota~del~autor nota~de~la~autora sobre~el~autor capítulo~final último~capítulo',
    num: 'uno una dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco treinta cuarenta cincuenta primero primera primer segundo segunda tercero tercera tercer cuarto cuarta quinto quinta sexto sexta séptimo séptima octavo octava noveno novena décimo décima undécimo duodécimo último última',
  },
  pt: {
    n: 'capítulo cap parte livro tomo volume episódio seção secção', pre: 'ato acto cena canto carta lição',
    alone: 'prólogo epílogo prefácio introdução interlúdio posfácio preâmbulo conclusão agradecimentos dedicatória apêndice nota~do~autor nota~da~autora sobre~o~autor capítulo~final último~capítulo',
    num: 'um uma dois duas três quatro cinco seis sete oito nove dez onze doze treze catorze quatorze quinze dezesseis dezasseis dezessete dezassete dezoito dezenove dezanove vinte trinta quarenta cinquenta primeiro primeira segundo segunda terceiro terceira quarto quarta quinto quinta sexto sexta sétimo sétima oitavo oitava nono nona décimo décima último última',
  },
  fr: {
    n: 'chapitre chap partie livre tome volume épisode section', pre: 'acte scène chant lettre leçon jour nuit',
    alone: 'prologue épilogue préface avant-propos introduction interlude postface préambule conclusion remerciements dédicace annexe note~de~l’auteur note~de~l\'auteur à~propos~de~l’auteur dernier~chapitre',
    num: 'un une deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize vingt trente quarante cinquante soixante cent premier première deuxième second seconde troisième quatrième cinquième sixième septième huitième neuvième dixième onzième douzième dernier dernière',
  },
  it: {
    n: 'capitolo cap parte libro tomo volume episodio sezione', pre: 'atto scena canto lettera lezione giorno',
    alone: 'prologo epilogo prefazione introduzione interludio intermezzo postfazione premessa conclusione ringraziamenti dedica appendice nota~dell’autore nota~dell\'autore ultimo~capitolo',
    num: 'uno una due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove venti ventuno ventidue trenta quaranta cinquanta primo prima secondo seconda terzo terza quarto quarta quinto quinta sesto sesta settimo settima ottavo ottava nono nona decimo decima undicesimo dodicesimo ultimo ultima',
  },
  ca: { n: 'capítol part llibre volum', alone: 'pròleg epíleg prefaci introducció interludi agraïments', num: 'u un dos tres quatre cinc sis set vuit nou deu primer primera segon segona tercer tercera' },
  gl: { n: 'capítulo parte libro', alone: 'prólogo epílogo limiar introdución' },
  eu: { n: 'kapitulua atala liburua', alone: 'hitzaurrea epilogoa sarrera', num: 'lehen bigarren hirugarren laugarren bosgarren' },
  de: {
    n: 'kapitel kap teil buch band folge abschnitt', pre: 'akt szene brief lektion tag nacht',
    alone: 'prolog epilog vorwort nachwort einleitung einführung zwischenspiel intermezzo vorspiel nachspiel danksagung widmung anhang glossar schluss letztes~kapitel über~den~autor über~die~autorin',
    num: 'eins ein eine zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn zwanzig dreißig dreissig vierzig fünfzig erstes erster erste zweites zweiter zweite drittes dritter dritte viertes vierter vierte fünftes fünfter fünfte sechstes sechster sechste siebtes siebter siebte siebentes achtes achter achte neuntes neunter neunte zehntes zehnter zehnte elftes elfte zwölftes zwölfte letztes letzter letzte',
  },
  nl: { n: 'hoofdstuk deel boek aflevering', pre: 'akte scène brief les dag', alone: 'proloog epiloog voorwoord nawoord inleiding introductie intermezzo dankwoord opdracht bijlage slot laatste~hoofdstuk', num: 'een één twee drie vier vijf zes zeven acht negen tien elf twaalf dertien veertien vijftien zestien zeventien achttien negentien twintig dertig eerste tweede derde vierde vijfde zesde zevende achtste negende tiende laatste' },
  af: { n: 'hoofstuk deel boek', alone: 'proloog epiloog voorwoord inleiding', num: 'een twee drie vier vyf ses sewe agt nege tien eerste tweede derde' },
  sv: { n: 'kapitel kapitlet kap del delen bok avsnitt', pre: 'akt scen brev dag', alone: 'prolog epilog förord efterord inledning mellanspel tack', num: 'ett en två tre fyra fem sex sju åtta nio tio elva tolv tretton fjorton femton tjugo första andra tredje fjärde femte sjätte sjunde åttonde nionde tionde sista' },
  da: { n: 'kapitel kap del bog afsnit', pre: 'akt scene brev dag', alone: 'prolog epilog forord efterord indledning mellemspil', num: 'en et to tre fire fem seks syv otte ni ti elleve tolv tretten fjorten femten tyve første andet anden tredje fjerde femte sjette syvende ottende niende tiende sidste' },
  no: { n: 'kapittel kap del bok episode', pre: 'akt scene brev dag', alone: 'prolog epilog forord etterord innledning mellomspill', num: 'en ett to tre fire fem seks sju syv åtte ni ti elleve tolv tretten fjorten femten tjue første andre tredje fjerde femte sjette sjuende åttende niende tiende siste' },
  is: { n: 'kafli hluti bók', alone: 'formáli eftirmáli inngangur', num: 'einn tveir þrír fjórir fimm fyrsti annar þriðji fjórði fimmti' },
  fi: { n: 'luku osa kirja jakso', alone: 'prologi epilogi esipuhe jälkisanat johdanto alkusanat välisoitto kiitokset', num: 'yksi kaksi kolme neljä viisi kuusi seitsemän kahdeksan yhdeksän kymmenen ensimmäinen toinen kolmas neljäs viides kuudes seitsemäs kahdeksas yhdeksäs kymmenes viimeinen' },
  et: { n: 'peatükk osa raamat', alone: 'proloog epiloog eessõna sissejuhatus järelsõna', num: 'üks kaks kolm neli viis kuus seitse kaheksa üheksa kümme esimene teine kolmas neljas viies kuues' },
  lv: { n: 'nodaļa daļa grāmata', alone: 'prologs epilogs priekšvārds ievads pēcvārds', num: 'pirmā otrā trešā ceturtā piektā sestā' },
  lt: { n: 'skyrius dalis knyga', alone: 'prologas epilogas pratarmė įvadas įžanga', num: 'pirmas pirma antras antra trečias trečia ketvirtas penktas' },
  ru: {
    n: 'глава гл часть книга том эпизод серия раздел выпуск', pre: 'акт действие сцена письмо песнь урок день ночь',
    alone: 'пролог эпилог предисловие послесловие введение вступление интерлюдия интермедия заключение благодарности посвящение приложение экстра последняя~глава от~автора об~авторе',
    num: 'один одна два две три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать двадцать тридцать сорок пятьдесят первая первый вторая второй третья третий четвертая четвертый пятая пятый шестая шестой седьмая седьмой восьмая восьмой девятая девятый десятая десятый одиннадцатая двенадцатая тринадцатая четырнадцатая пятнадцатая шестнадцатая семнадцатая восемнадцатая девятнадцатая двадцатая тридцатая последняя',
  },
  uk: { n: 'розділ глава частина книга том епізод', pre: 'дія акт сцена лист день', alone: 'пролог епілог передмова післямова вступ інтерлюдія подяки', num: 'один два три чотири п’ять п\'ять шість сім вісім дев’ять десять перший перша другий друга третій третя четвертий четверта п’ятий п’ята шостий шоста сьомий восьмий дев’ятий десятий' },
  be: { n: 'раздзел глава частка кніга', alone: 'пралог эпілог прадмова уступ', num: 'першы першая другі другая трэці трэцяя' },
  bg: { n: 'глава част книга том епизод', alone: 'пролог епилог предговор послеслов въведение увод', num: 'едно две три четири пет първа първи втора втори трета трети четвърта пета шеста седма осма девета десета' },
  sr: { n: 'поглавље глава део књига poglavlje glava deo knjiga', alone: 'пролог епилог предговор увод поговор prolog epilog predgovor uvod pogovor', num: 'прво прва први друго друга други треће трећа трећи prvo prva prvi drugo druga drugi treće treća treći' },
  hr: { n: 'poglavlje dio knjiga', alone: 'prolog epilog predgovor uvod pogovor zahvale', num: 'jedan dva tri četiri pet prvo prvi prva drugo drugi druga treće treći treća četvrto peto' },
  sl: { n: 'poglavje del knjiga', alone: 'prolog epilog predgovor uvod spremna~beseda', num: 'prvo prvi prva drugo drugi druga tretje tretji tretja četrto peto' },
  mk: { n: 'глава поглавје дел книга', alone: 'пролог епилог предговор вовед', num: 'прва прв втора втор трета трет' },
  pl: { n: 'rozdział część księga tom epizod odcinek', pre: 'akt scena list dzień', alone: 'prolog epilog przedmowa posłowie wstęp wprowadzenie interludium podziękowania dedykacja od~autora zakończenie', num: 'jeden dwa trzy cztery pięć sześć siedem osiem dziewięć dziesięć jedenaście dwanaście pierwszy pierwsza drugi druga trzeci trzecia czwarty czwarta piąty piąta szósty szósta siódmy siódma ósmy ósma dziewiąty dziewiąta dziesiąty dziesiąta jedenasty dwunasty trzynasty czternasty piętnasty dwudziesty ostatni' },
  cs: { n: 'kapitola část díl kniha svazek', pre: 'dějství scéna dopis den', alone: 'prolog epilog předmluva doslov úvod mezihra poděkování závěr', num: 'jedna dva tři čtyři pět šest sedm osm devět deset první druhá druhý třetí čtvrtá čtvrtý pátá pátý šestá sedmá osmá devátá desátá poslední' },
  sk: { n: 'kapitola časť diel kniha zväzok', alone: 'prológ epilóg predslov doslov úvod poďakovanie', num: 'jeden dva tri štyri päť šesť sedem osem deväť desať prvá prvý druhá druhý tretia tretí štvrtá piata šiesta siedma ôsma deviata desiata' },
  hu: { n: 'fejezet rész könyv kötet', pre: 'felvonás jelenet', alone: 'prológus epilógus előszó utószó bevezetés bevezető közjáték köszönetnyilvánítás', num: 'egy kettő három négy öt hat hét nyolc kilenc tíz első második harmadik negyedik ötödik hatodik hetedik nyolcadik kilencedik tizedik utolsó' },
  ro: { n: 'capitolul capitol partea cartea volumul', pre: 'actul scena ziua', alone: 'prolog epilog prefață introducere postfață interludiu mulțumiri cuvânt~înainte', num: 'unu doi trei patru cinci șase șapte opt nouă zece întâi întâia i-a a~doua al~doilea a~treia al~treilea prima primul' },
  sq: { n: 'kapitulli pjesa libri', alone: 'prologu epilogu parathënie hyrje', num: 'parë dytë tretë katërt pestë' },
  el: { n: 'κεφάλαιο μέρος βιβλίο τόμος επεισόδιο', pre: 'πράξη σκηνή', alone: 'πρόλογος επίλογος εισαγωγή ιντερλούδιο επίμετρο ευχαριστίες', num: 'ένα δύο τρία τέσσερα πέντε έξι επτά εφτά οκτώ οχτώ εννέα δέκα πρώτο πρώτος δεύτερο δεύτερος τρίτο τρίτος τέταρτο πέμπτο έκτο έβδομο όγδοο ένατο δέκατο α β γ δ ε στ ζ η θ ι' },
  tr: { n: 'bölüm kısım cilt kitap', pre: 'perde sahne gün', alone: 'önsöz sonsöz giriş prolog epilog sunuş ara~söz teşekkür son~bölüm', num: 'bir iki üç dört beş altı yedi sekiz dokuz on yirmi otuz birinci ikinci üçüncü dördüncü beşinci altıncı yedinci sekizinci dokuzuncu onuncu son' },
  az: { n: 'fəsil bölmə hissə kitab', alone: 'proloq epiloq ön~söz giriş', num: 'bir iki üç dörd beş birinci ikinci üçüncü dördüncü beşinci' },
  kk: { n: 'тарау бөлім кітап', alone: 'пролог эпилог алғысөз кіріспе', num: 'бірінші екінші үшінші төртінші бесінші' },
  uz: { n: 'bob qism bo‘lim bo\'lim kitob', alone: 'muqaddima so‘zboshi xotima', num: 'birinchi ikkinchi uchinchi' },
  mn: { n: 'бүлэг хэсэг дэвтэр', alone: 'удиртгал оршил төгсгөл', num: 'нэгдүгээр хоёрдугаар гуравдугаар дөрөвдүгээр тавдугаар' },
  ka: { n: 'თავი ნაწილი წიგნი', alone: 'პროლოგი ეპილოგი წინასიტყვაობა შესავალი', num: 'პირველი მეორე მესამე მეოთხე მეხუთე' },
  hy: { n: 'գլուխ մաս գիրք', alone: 'նախաբան վերջաբան ներածություն', num: 'առաջին երկրորդ երրորդ չորրորդ հինգերորդ' },
  ar: { n: 'الفصل فصل الباب الجزء الحلقة البارت بارت القسم الكتاب المجلد', pre: 'المشهد اليوم الليلة الرسالة', alone: 'المقدمة مقدمة تمهيد التمهيد توطئة استهلال خاتمة الخاتمة إهداء الإهداء شكر~وتقدير الفصل~الأخير', num: 'الأول الاول الأولى الثاني الثانية الثالث الثالثة الرابع الرابعة الخامس الخامسة السادس السادسة السابع السابعة الثامن الثامنة التاسع التاسعة العاشر العاشرة الحادي عشر العشرون والعشرون الثلاثون الأخير' },
  fa: { n: 'فصل بخش قسمت پارت جلد کتاب', alone: 'مقدمه پیشگفتار پیش‌گفتار دیباچه درآمد مؤخره سخن~پایانی فصل~آخر', num: 'یک دو سه چهار پنج شش هفت هشت نه ده اول یکم دوم سوم چهارم پنجم ششم هفتم هشتم نهم دهم یازدهم دوازدهم آخر' },
  ur: { n: 'باب حصہ قسط جلد', alone: 'پیش~لفظ دیباچہ تعارف اختتامیہ', num: 'پہلا پہلی دوسرا دوسری تیسرا تیسری چوتھا پانچواں چھٹا ساتواں آٹھواں نواں دسواں اول دوم سوم' },
  he: { n: 'פרק חלק ספר כרך', pre: 'מערכה תמונה', alone: 'פרולוג אפילוג הקדמה מבוא אחרית~דבר פתח~דבר סוף~דבר תודות', num: 'אחד שניים שלושה ארבעה חמישה ראשון ראשונה שני שנייה שלישי שלישית רביעי רביעית חמישי שישי שביעי שמיני תשיעי עשירי אחרון' },
  hi: { n: 'अध्याय भाग खंड खण्ड परिच्छेद प्रकरण सर्ग', alone: 'प्रस्तावना भूमिका उपसंहार आमुख प्राक्कथन', num: 'एक दो तीन चार पाँच पांच छह छः सात आठ नौ दस ग्यारह बारह पहला पहली दूसरा दूसरी तीसरा तीसरी चौथा पाँचवाँ पांचवां छठा सातवाँ प्रथम द्वितीय तृतीय चतुर्थ पंचम' },
  mr: { n: 'प्रकरण भाग अध्याय खंड', alone: 'प्रस्तावना उपसंहार मनोगत', num: 'एक दोन तीन चार पाच सहा सात आठ नऊ दहा पहिले पहिला दुसरे दुसरा तिसरे तिसरा' },
  ne: { n: 'अध्याय भाग परिच्छेद खण्ड', alone: 'भूमिका प्रस्तावना उपसंहार', num: 'एक दुई तीन चार पाँच' },
  bn: { n: 'অধ্যায় পর্ব পরিচ্ছেদ খণ্ড ভাগ', alone: 'ভূমিকা প্রস্তাবনা উপসংহার মুখবন্ধ', num: 'এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ প্রথম দ্বিতীয় তৃতীয় চতুর্থ পঞ্চম ষষ্ঠ সপ্তম অষ্টম নবম দশম' },
  pa: { n: 'ਅਧਿਆਇ ਭਾਗ ਕਾਂਡ', alone: 'ਭੂਮਿਕਾ', num: 'ਇੱਕ ਦੋ ਤਿੰਨ ਚਾਰ ਪੰਜ ਪਹਿਲਾ ਦੂਜਾ ਤੀਜਾ' },
  gu: { n: 'પ્રકરણ ભાગ અધ્યાય ખંડ', alone: 'પ્રસ્તાવના ઉપસંહાર', num: 'એક બે ત્રણ ચાર પાંચ પહેલું બીજું ત્રીજું' },
  ta: { n: 'அத்தியாயம் பாகம் பகுதி', alone: 'முன்னுரை முடிவுரை', num: 'ஒன்று இரண்டு மூன்று நான்கு ஐந்து முதல்' },
  te: { n: 'అధ్యాయం భాగం', alone: 'ముందుమాట పరిచయం ఉపసంహారం', num: 'ఒకటి రెండు మూడు నాలుగు ఐదు మొదటి రెండవ మూడవ' },
  kn: { n: 'ಅಧ್ಯಾಯ ಭಾಗ', alone: 'ಮುನ್ನುಡಿ', num: 'ಒಂದು ಎರಡು ಮೂರು ನಾಲ್ಕು ಐದು' },
  ml: { n: 'അധ്യായം അദ്ധ്യായം ഭാഗം', alone: 'ആമുഖം അവതാരിക', num: 'ഒന്ന് രണ്ട് മൂന്ന് നാല് അഞ്ച്' },
  si: { n: 'පරිච්ඡේදය පරිච්ඡේදය කොටස', alone: 'පෙරවදන හැඳින්වීම' },
  sw: { n: 'sura sehemu kitabu', alone: 'dibaji utangulizi hitimisho', num: 'moja mbili tatu nne tano kwanza pili' },
  la: { n: 'caput liber pars', alone: 'prologus epilogus praefatio', num: 'primus prima primum secundus secunda tertius tertia' },
  eo: { n: 'ĉapitro parto libro', alone: 'prologo epilogo antaŭparolo enkonduko', num: 'unu du tri kvar kvin unua dua tria' },
  // Chinese, Japanese and Korean number their chapters in their own way: see CJK below. These are the unnumbered titles.
  zh: { n: '', alone: '序章 序 序言 序幕 前言 楔子 引子 引言 导言 導言 自序 终章 終章 尾声 尾聲 后记 後記 跋 番外 番外篇 附录 附錄 大结局 大結局 完结感言 作者的话 致谢 致謝 间章 間章 最终章 最終章' },
  ja: { n: '', alone: 'プロローグ エピローグ はじめに おわりに まえがき あとがき 序章 終章 最終章 最終話 幕間 間章 インタールード 前書き 後書き 解説 番外編 序文' },
  ko: { n: '챕터 에피소드 외전', alone: '프롤로그 에필로그 서문 서장 종장 머리말 맺음말 작가의~말 작가~후기 후기 외전 번외 막간 들어가며 들어가는~말 나가며 마치며 옮긴이의~말 최종장 마지막~화' },
};

/* ---------- matching ---------- */
// One spelling for look-alikes: accents off, ม้ำ/ํา the same, no zero-width characters, ı → i.
const fold = s => s.replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '').replace(/ı/g, 'i').normalize('NFKD').replace(/[\u0300-\u036F]/g, '').normalize('NFC')
  .replace(/ς/g, 'σ').replace(/[’ʼ‘`´]/g, "'").replace(/[\s_]+/g, ' ').trim();
const rx = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/ /g, '[ -]?');
const list = s => [...new Set((s || '').split(' ').filter(Boolean).map(w => fold(w.replace(/~/g, ' '))))].sort((a, b) => b.length - a.length).map(rx).join('|') || '(?!)';

const EDGE = '(?![\\p{L}\\p{M}\\p{N}])';
const ROMAN = `(?=[ivxlc])(?:c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})${EDGE}`;
const HAN = '[〇零○一二三四五六七八九十百千两兩廿卅壹贰貳叁參肆伍陆陸柒捌玖拾]+';
const DIGITS = '\\p{Nd}{1,4}(?:[.\\-–]\\p{Nd}{1,3})?(?!\\p{Nd})';
const JOIN = "[ .:#№°º\\-–—(\\[]*(?:(?:no|nr|n|num|numero|thu|the|la|le)[.º°]? ?)?";
const L = Object.entries(WORDS).map(([lang, w]) => {
  const one = `(?:${list(w.num)})`, spelled = `${one}(?:(?:[ -]+(?:and |y |e |et |i |și )?|und)?${one}){0,3}${EDGE}`;
  const extra = lang === 'he' ? "|[א-ת]['׳]|[א-ת]{1,2}[\"״][א-ת]|[א-ת]{1,2}(?![\\p{L}'\"׳״])" : lang === 'uk' || lang === 'ru' ? '|[а-я](?![\\p{L}])\\)?' : '';
  const n = `(?:${list(w.n)})`;
  return {
    before: new RegExp(`^(?:${n}|${list(w.pre)})${JOIN}(?:(?<d>${DIGITS})|(?<w>${ROMAN}|${HAN}|${spelled}${extra}))`, 'iu'),
    after: w.n && new RegExp(`^(?:(?:${DIGITS})(?:\\.|º|ª|°|st|nd|rd|th|er|e|ème|de|ste|-?[а-я]{1,2})?|${ROMAN}\\.?|${spelled})[ \\-]*${n}${EDGE}`, 'iu'),
    alone: new RegExp(`^(?:${list(w.alone)})${EDGE}`, 'iu'),
  };
});
// 第1章 第十二回 第3話 卷一 三章 上巻 / 제1장 1화
const CJK = new RegExp(`^(?:第? ?(?:${DIGITS}|${HAN}) ?[章回话話节節](?!の|的|で|に|を|は|が)|第 ?(?:${DIGITS}|${HAN}) ?(?:卷|巻|部|集|幕|折|篇|编|編|夜|場|场|季|册|冊)(?![\\p{L}])|[卷巻] ?(?:${DIGITS}|${HAN})(?![\\p{L}])|[上中下][卷巻部篇]$|番外 ?(?:${DIGITS}|${HAN})|제 ?(?:${DIGITS}|[일이삼사오육칠팔구십백]+) ?(?:장|화|부|편|권|회|막|절|막)(?![\\p{L}])|${DIGITS} ?(?:장|화|회)(?![\\p{L}]))`, 'u');
const FRAME = /^[\s~\-–—_*#•·.:：|\[\]【】「」『』()（）<>《》〈〉"“”'‘’=+◆◇■□★☆●○✦❖♥♡]+(?=.)/u;
const SEP = /^ ?[.:：\-–—|~、,\])）】」』》〉"'”’*=/•·]/u;

// Is this line a chapter title? Ordinary sentences that begin with a chapter word ("Part of me…",
// "ตอนที่เธอมาถึง…", "Chapter 3 was hard to write.") are not.
export function isHeading(line) {
  if (!line || line.length > 120) return false;
  const s = fold(line).replace(FRAME, '');
  if (!s || s.length > 90) return false;
  const ends = /[.,;。，]["'”’」』]?$/.test(s);
  if (CJK.test(s)) return !/[。，,]$|다\.$/.test(s);
  const titled = (rest, sure) => { // what follows the number or the word
    if (!rest || !/[\p{L}\p{N}]/u.test(rest) || SEP.test(rest)) return true;
    if (/^ ?\p{Ll}/u.test(rest)) return sure && !ends && rest.length <= 60;
    return sure || (/^ /.test(rest) && !ends);
  };
  for (const l of L) {
    let m = l.before.exec(s);
    if (m) { if (titled(s.slice(m[0].length), !!m.groups.d)) return true; continue; }
    m = l.after && l.after.exec(s);
    if (m) { if (titled(s.slice(m[0].length), false)) return true; continue; }
    m = l.alone.exec(s);
    if (m) {
      const rest = s.slice(m[0].length);
      if (new RegExp(`^ ?(?:${DIGITS}|${ROMAN}|[A-Z]${EDGE})`, 'iu').test(rest) || titled(rest, false)) return true;
    }
  }
  return false;
}

/* ---------- books that only number their chapters ---------- */
const DIGIT_ZERO = /\p{Nd}/gu;
const digitValue = c => { let p = c.codePointAt(0), z = p; while (z > 0 && /\p{Nd}/u.test(String.fromCodePoint(z - 1)) && p - z < 9) z--; return p - z; };
const ROMAN_V = { i: 1, v: 5, x: 10, l: 50, c: 100 };
function plainNumber(line) { // "12", "๑๒.", "XII", "3. The Letter", "一" → its value
  const s = fold(line).replace(FRAME, '');
  let m = /^(\p{Nd}{1,3})(?:[.)\]、:\-–—*~ ]+(.{0,60}))?$/u.exec(s);
  if (m) { if (m[2] && /[.,;。]$/.test(m[2])) return null; return { v: +m[1].replace(DIGIT_ZERO, digitValue), bare: !/[\p{L}\p{N}]/u.test(m[2] || '') }; }
  m = new RegExp(`^(${ROMAN})[.)\\- ~*]*$`, 'iu').exec(s);
  if (m && m[1] && m[1] === m[1].toUpperCase()) return { v: [...m[1].toLowerCase()].reduce((t, c, i, a) => t + (ROMAN_V[a[i + 1]] > ROMAN_V[c] ? -1 : 1) * ROMAN_V[c], 0), bare: true };
  m = /^([一二三四五六七八九]?十?[一二三四五六七八九]?)[、.]?$/u.exec(s);
  if (m && m[1]) { const d = '一二三四五六七八九', [a, b] = m[1].split('十'); return { v: b === undefined ? d.indexOf(a) + 1 : (a ? d.indexOf(a) + 1 : 1) * 10 + (b ? d.indexOf(b) + 1 : 0), bare: true }; }
  return null;
}

// Which of these lines (in order) are chapter titles? Returns a Set of indexes.
export function findHeadings(lines) {
  const hits = new Set();
  lines.forEach((t, i) => { if (isHeading(t) || /^#{1,3} \S/.test(t.trim())) hits.add(i); });

  // A printed contents page: three or more titles in a row that all come again later. Keep the later ones.
  const key = t => fold(t).toLowerCase().replace(/[\s.·…_\-–—]*\p{Nd}*\s*$/u, m => (/[.·…_]{2,}|\s{2,}/.test(m) ? '' : m)).replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  const last = new Map();
  for (const i of hits) last.set(key(lines[i]), i);
  const at = [...hits];
  for (let a = 0; a < at.length;) {
    let b = a;
    while (b + 1 < at.length && lines.slice(at[b] + 1, at[b + 1]).every(t => !t.trim())) b++;
    const run = at.slice(a, b + 1);
    if (run.length >= 3 && run.filter(i => last.get(key(lines[i])) > run[run.length - 1]).length >= run.length * 0.6) run.forEach(i => hits.delete(i));
    a = b + 1;
  }
  if (hits.size >= 2) return hits;

  // No chapter words: look for 1, 2, 3 … on lines of their own with real text between them.
  const nums = lines.map((t, i) => ({ i, n: t.length <= 80 ? plainNumber(t) : null })).filter(x => x.n);
  for (const pool of [nums.filter(x => x.n.bare), nums]) {
    const run = [];
    for (const x of pool) {
      const p = run[run.length - 1];
      const gap = p ? lines.slice(p.i + 1, x.i).reduce((s, t) => s + t.length, 0) : 999;
      if (!p ? x.n.v <= 1 : x.n.v === p.n.v + 1 && gap >= 300) run.push(x);
      else if (run.length === 1 && x.n.v <= 1) run[0] = x;
    }
    if (run.length >= 3) { run.forEach(x => hits.add(x.i)); break; }
  }
  return hits;
}
