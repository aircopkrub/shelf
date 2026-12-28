// node tools/test_chapters.mjs
import { isHeading, findHeadings, WORDS } from '../Web/chapters.js';
const yes = `Chapter 1|CHAPTER ONE|Chapter Twenty-One: The Sea|Chapter 1 the beginning|Ch. 12|ch12|Chap 3|CHAPTER I. Down the Rabbit-Hole.|Chapter XIV|Chapter the First|Part Two|PART II|Book One|Vol. 3|EP.1|Ep 12 - Rain|Episode 4|Prologue|EPILOGUE|Prologue: Ash|Interlude 2|Author’s Note|Appendix A|Act III|*** Chapter 5 ***|[Chapter 7]|First Chapter|1st Chapter|Special 1|Day 3
บทที่ 1|บทที่ ๑|บทที่1|บทที่1รักแรก|บทที่ 12 หัวใจบนกระจก|บทที่หนึ่ง|บทที่ ยี่สิบเอ็ด|ตอนที่ 5|ตอนที่ ๕ คืนฝนตก|ตอน 3|ตอน๓|ภาคที่ 2|ภาค 1|เล่ม 2|บทนำ|คำนำ|คำนำผู้เขียน|ตอนพิเศษ|ตอนพิเศษ 2|ตอนพิเศษ: วันหยุด|บทส่งท้าย|【ตอนที่ 9】|“บทที่ 3”|EP 3 เธอกลับมา|Chapter 4 รักแรก|บท\u200Bที่ 4|บทสุดท้าย|~ บทที่ 8 ~|อารัมภบท
第一章|第1章 开始|第十二回 林黛玉|第一章陨落的天才|第３話|第2节|卷一|楔子|番外 1|序章|第二部|第一話 出会い|プロローグ|あとがき|제1장|제 3 화|1화|12화 시작|프롤로그|외전 1|第百二十章
Chương 1|CHƯƠNG MỘT|Chương 5: Mưa|Hồi thứ nhất|Bab 1|BAB SATU|Bagian Kedua|Prolog|Kabanata 2|ບົດທີ 1|ជំពូកទី១|ជំពូកទី ១|အခန်း (၁)|အခန်း ၁
Capítulo 1|CAPITULO 1|Capítulo primero|Primera parte|Capítulo Dos|Prólogo|Epílogo|Chapitre 1|Chapitre premier|Deuxième partie|Première Partie|Capitolo 3|Parte seconda|Capítulo Três|Capitol 1|Capitolul 4|Capitolul I
Kapitel 1|1. Kapitel|Erstes Kapitel|Zweiter Teil|Kapitel Einundzwanzig|Vorwort|Hoofdstuk 3|Eerste deel|Första kapitlet|Kapittel 2|Kapitel to|Luku 1|1. luku|Ensimmäinen luku|1. peatükk|1. nodaļa|1 skyrius
Глава 1|ГЛАВА ПЕРВАЯ|Глава третья. Письмо|Часть вторая|Пролог|Розділ 2|Перша частина|Rozdział 1|Rozdział pierwszy|Część druga|1. kapitola|Kapitola první|1. fejezet|Első fejezet|I. fejezet|Bölüm 1|1. Bölüm|Birinci Bölüm|BİRİNCİ BÖLÜM|1. KISIM|Κεφάλαιο 1|ΚΕΦΑΛΑΙΟ ΠΡΩΤΟ|Κεφάλαιο Α΄|ΠΡΟΛΟΓΟΣ|1-тарау|1-р бүлэг|თავი 1|Գլուխ 1
الفصل الأول|الفصل ١|الفصل 12: المطر|الباب الثاني|مقدمة|فصل اول|فصل ۱|باب 1|פרק 1|פרק א|פרק א'|פרק ראשון|חלק שני|हिन्दी`.split(/[|\n]/).filter(x => x !== 'हिन्दी');
yes.push('अध्याय 1', 'अध्याय १', 'पहला अध्याय', 'अध्याय एक', 'প্রথম অধ্যায়', 'অধ্যায় ১', 'அத்தியாயம் 1', 'అధ్యాయం 1', 'ಅಧ್ಯಾಯ 1', 'അധ്യായം 1', 'પ્રકરણ 1', 'ਅਧਿਆਇ 1', 'පරිච්ඡේදය 1');
const no = `Part of me wanted to go.|Part of me|Book lovers unite|Book a table for two|Chapter 3 was the hardest to write.|Part I saw was enough.|Part one of the plan was simple.|Special Agent Cooper|Day after day she waited|One day she left.|Two books lay open|Introduction was made by my aunt.|Act now or lose it|Letter to my son|Chapters are hard|Partly cloudy
ตอนที่เธอเดินมาถึง ฝนก็หยุด|ตอนที่|บทที่เธอเขียนไว้หายไป|ตอนนั้นเอง|ตอนแรกเธอไม่เชื่อ|ภาคเหนือหนาวมาก|เล่มนี้ดีมาก|บทเพลงที่คุ้นเคย|วันที่ 1 มกราคม|ตอนเช้า 3 คนเดินมา|บทสนทนาจบลง|ส่วนที่เหลือเป็นของเธอ
第一次见面|第一天，他来了。|序列号丢了|3장의 편지가 왔다|1회용 컵|三个人走了|Partie de cartes|Parte de mí quería irse.|Teil des Plans|Глава семьи молчал.|Часть меня хотела уйти.|Partea bună|Buku itu bagus|Phần lớn mọi người|باب المدينة كان مفتوحا|1984|The end`.split(/[|\n]/);
let bad = 0;
for (const t of yes) if (!isHeading(t)) { bad++; console.log('MISSED', t); }
for (const t of no) if (isHeading(t)) { bad++; console.log('WRONG ', t); }
for (const [k, w] of Object.entries(WORDS)) {
  for (const x of w.n.split(' ').filter(Boolean)) if (!isHeading(x.replace(/~/g, ' ') + ' 1')) { bad++; console.log('LIST', k, x); }
  for (const x of w.alone.split(' ').filter(Boolean)) if (!isHeading(x.replace(/~/g, ' '))) { bad++; console.log('LIST', k, x); }
}
const prose = 'She walked along the shore until the lamps went out, one by one. '.repeat(6);
const eq = (name, got, want) => { if (JSON.stringify([...got]) !== JSON.stringify(want)) { bad++; console.log('FIND', name, [...got], want); } };
eq('contents page', findHeadings(['Contents', 'Chapter 1', 'Chapter 2', 'Chapter 3', prose, 'Chapter 1', prose, 'Chapter 2', prose, 'Chapter 3', prose]), [5, 7, 9]);
eq('contents with pages', findHeadings(['บทที่ 1 ฝน ..... 5', 'บทที่ 2 ลม ..... 19', 'บทที่ 3 ดิน ..... 40', prose, 'บทที่ 1 ฝน', prose, 'บทที่ 2 ลม', prose, 'บทที่ 3 ดิน', prose]), [4, 6, 8]);
eq('bare numbers', findHeadings(['1', prose, '2', prose, '3', prose]), [0, 2, 4]);
eq('Thai digits', findHeadings(['๑', prose, '๒', prose, '๓.', prose]), [0, 2, 4]);
eq('Roman', findHeadings(['I', prose, 'II', prose, 'III', prose, 'IV', prose]), [0, 2, 4, 6]);
eq('Han', findHeadings(['一', prose, '二', prose, '三', prose]), [0, 2, 4]);
eq('numbered titles', findHeadings(['1. The Letter', prose, '2. The Boat', prose, '3. The Lamp', prose]), [0, 2, 4]);
eq('a list is not chapters', findHeadings([prose, '1. eggs', '2. milk', '3. flour', prose]), []);
eq('markdown', findHeadings(['# The Letter', prose, '# The Boat', prose]), [0, 2]);
console.log(bad ? `${bad} problems` : `ok: ${yes.length} titles, ${no.length} ordinary lines, ${Object.keys(WORDS).length} languages`);
process.exit(bad ? 1 : 0);
