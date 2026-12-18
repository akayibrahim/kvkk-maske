// Common Turkish first names. Not a complete list; name detection is "best effort".
// The user's own list (known) is always more reliable.

const FIRST_NAMES = `
ahmet mehmet mustafa ali hüseyin hasan ibrahim ismail osman yusuf murat ömer ramazan halil süleyman
abdullah mahmut recep salih fatih kemal hakan emre burak serkan erkan volkan gökhan tolga onur kaan cem
mert arda kerem emir eren yiğit berk baran efe alp alper sinan selim selçuk serdar orhan okan oğuz
oğuzhan tuncay tuncer levent kadir cengiz erdem erdal ercan ersin engin tarık tayfun taner tamer turgut
yasin yavuz yunus zafer zeki ziya nihat necati nuri metin mesut mithat muhammed muhammet musa necdet
rıza rahmi sami sedat sefa şükrü talha tuğrul uğur vedat veli yakup ayhan bülent cihan cüneyt ferhat
furkan gürkan hamza harun hikmet ilker ilhan isa kağan kenan koray kürşat melih ozan rasim rıdvan sabri
semih sercan sezer soner taylan tunahan utku batuhan berkay doruk egemen enes eyüp fikret görkem hilmi
ilyas kamil lütfü muhittin nevzat ogün raşit sadık tahsin bekir cemal celal davut ekrem ertuğrul faruk
hayri haydar hüsnü ihsan kazım mücahit nazım nusret rauf saffet şenol tevfik zekeriya abdurrahman adem
adnan aziz bayram cafer cavit coşkun dursun ender erol ertan fahri ferit fuat gökay hakkı halit hamdi
ilkay irfan kubilay kutay mazlum mehmet melih mümin nail namık nedim nejat oktay orkun özcan özkan
remzi rüştü sabahattin samet şakir şevket tayyip timur tunç umur ümit vahit yalın yener yücel zihni
ayşe fatma emine hatice zeynep elif meryem şerife zehra hanife merve esra büşra özlem yasemin gülsüm
hülya leyla derya ebru sibel sevim dilek tuğba gamze pınar aslı burcu cansu ceren damla didem ece eda
ezgi gizem gözde irem kübra melike neslihan nurcan seda selin sena serap sinem songül şule tuba tülay
yeliz zerrin aylin aysel ayten bengü berna betül canan çiğdem demet dilara esin feride filiz funda gülay
gülşen handan hande havva medine meltem nalan nazlı nermin nesrin nilay nilüfer nihan oya özge pelin
rabia reyhan saadet sabahat selma semra serpil sevda seyhan sezen şeyma şebnem tuğçe türkan ümran
zübeyde asya azra defne duru ela eylül mira nehir beren berra cemre ecrin hiranur lina miray nisa öykü
sude yaren zümra esma ceyda dilan fadime gülten hacer hamiyet kevser leman meral necla nuray perihan
rukiye saliha sema sevil şükran ülkü yurdagül zeliha aynur ayşegül belgin birsen buket dilşad ebru
elçin feyza fulya gülbahar güler gülizar hacer işıl jale kader kezban lütfiye mehtap mukaddes müzeyyen
naciye nebahat necmiye nezaket nurten rahime sabiha safiye sakine seher semiha sevtap süheyla tülin
yeter yıldız zuhal
`;

// Names that are also ordinary words or common surnames: they only count as a person
// when a capitalised surname follows them.
const AMBIGUOUS = `
barış umut deniz can yılmaz aydın doğan özgür savaş sevgi duygu melek nur bahar gönül gül hilal ipek
kader lale sevinç yağmur yıldız ada irmak su arzu bilge emel polat tuna turan yalçın ay bulut güneş
ümit kaya şahin sultan mert efe alp onur
`;

const words = (s: string) => s.split(/\s+/).filter(Boolean);
export const AMBIGUOUS_NAMES = new Set(words(AMBIGUOUS));
export const FIRST_NAME_SET = new Set([...words(FIRST_NAMES), ...AMBIGUOUS_NAMES]);

// Cue words that come before a person's name (lower case, without the dot).
export const CUES_BEFORE = new Set(
  words("sayın sayin sn bay bayan dr av prof doç doc op uzm ecz müvekkil müvekkilim hasta danışan değerli sevgili av."),
);
// Cue words that come after a person's name.
export const CUES_AFTER = new Set(words("bey hanım hanim hn beyefendi hanımefendi"));
// Words that are never part of a person's name, even when capitalised.
export const NOT_A_NAME = new Set(
  words(`bey hanım hanim hn beyefendi hanımefendi a ş ltd şti genel müdür müdürü başkan başkanı
  öğr üyesi dr av prof doç sayın sn ve ile de da türkiye istanbul ankara izmir tc t c
  merhaba selam günaydın iyi teşekkürler saygılarımla not sevgiler kolay gelsin`),
);
