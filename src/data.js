// Game data. Coordinates are in metres: +x is east and +z is south. Basantapur Durbar Square is the origin.
// Place positions, roads, rivers and green areas are replaced at boot with the real
// OpenStreetMap-derived city data of the original game (see applyGeoData below).
import { OD } from './geodata.js';

export const START = { x: 8, z: 47, yaw: 0 };

export const KIND_META = {
  temple: { color: '#e9a13b', icon: 'temple', label: 'Temple' },
  stupa: { color: '#f2c14e', icon: 'stupa', label: 'Stupa' },
  palace: { color: '#d98a5f', icon: 'palace', label: 'Palace' },
  tower: { color: '#e8dcc0', icon: 'tower', label: 'Tower' },
  gate: { color: '#d5b37a', icon: 'gate', label: 'Gate' },
  pond: { color: '#6aa6c9', icon: 'pond', label: 'Pond' },
  market: { color: '#e7744c', icon: 'market', label: 'Market' },
  park: { color: '#7fae63', icon: 'park', label: 'Park' },
};

export const PLACES = [
  { id: 'durbar', en: 'Hanuman Dhoka', np: 'हनुमान ढोका', kind: 'temple', x: 12, z: -8, r: 62, big: true, most: true,
    t: 'The palace square of the old kings of Kathmandu. Pagodas, pigeons, carved windows and market stalls fill the brick paving.' },
  { id: 'kasthamandap', en: 'Kasthamandap', np: 'काष्ठमण्डप', kind: 'temple', x: -28, z: 24, r: 32,
    t: 'The great timber hall that is said to give Kathmandu its name. It fell in 2015 and was rebuilt by hand.' },
  { id: 'ashokbinayak', en: 'Ashok Binayak', np: 'अशोक विनायक', kind: 'temple', x: -105, z: 10, r: 28,
    t: 'A tiny golden shrine of Ganesh at Maru. People stop here to ask for luck before a journey.' },
  { id: 'kumari', en: 'Kumari Ghar', np: 'कुमारी घर', kind: 'temple', x: 28, z: 24, r: 26,
    t: 'The brick house of the Kumari, the young living goddess of Kathmandu, with some of the finest carved windows in the city.' },
  { id: 'taleju', en: 'Taleju Temple', np: 'तलेजु भवानी', kind: 'temple', x: 8, z: -64, r: 36,
    t: 'The tall temple of the Malla kings’ goddess. Its doors open to worshippers once a year, at Dashain.' },
  { id: 'basantapur', en: 'Basantapur Tower', np: 'वसन्तपुर दरबार', kind: 'palace', x: 48, z: -34, r: 36,
    t: 'Nine storeys of brick and carved wood above the palace courtyards, the tallest of the old king’s towers.' },
  { id: 'indrachok', en: 'Indra Chok', np: 'इन्द्रचोक', kind: 'market', x: 24, z: -208, r: 30,
    t: 'A busy square on the old trade road, with the Akash Bhairav temple and stalls of beads, shawls and flowers.' },
  { id: 'seto', en: 'Seto Machhindranath', np: 'सेतो मच्छिन्द्रनाथ', kind: 'temple', x: 352, z: -292, r: 34,
    t: 'The white god of compassion lives in a courtyard here. Every spring his tall wooden chariot is pulled through the old city.' },
  { id: 'asan', en: 'Asan', np: 'असन', kind: 'market', x: 503, z: -345, r: 34, big: true, most: true,
    t: 'Six lanes meet at this old market on the road to Tibet. Look for the little Annapurna temple among the vegetable sellers.' },
  { id: 'kathesimbhu', en: 'Kathesimbhu Stupa', np: 'काठेसिम्भु', kind: 'stupa', x: 292, z: -590, r: 30,
    t: 'A small sister of Swayambhu, built for people who cannot make the climb up the hill.' },
  { id: 'thamel', en: 'Thamel', np: 'ठमेल', kind: 'market', x: 560, z: -1245, r: 82, big: true, most: true,
    t: 'Narrow lanes of trekking shops, thangka painters, rooftop cafes and signs, where travellers and bicycles crowd the road.' },
  { id: 'jaisideval', en: 'Jaisi Dewal', np: 'जैसीदेवल', kind: 'temple', x: -224, z: 401, r: 30,
    t: 'A tall Shiva temple of the seventeenth century, standing on high steps in the south of the old city.' },
  { id: 'pachali', en: 'Pachali Bhairav', np: 'पचली भैरव', kind: 'temple', x: -190, z: 1105, r: 30,
    t: 'An open shrine of the fierce god Bhairav near the Bagmati, under the shade of an old pipal tree.' },
  { id: 'newroad', en: 'New Road Gate', np: 'न्यूरोड गेट', kind: 'gate', x: 600, z: 109, r: 38,
    t: 'The gate of New Road, the straight shopping street cut through the old city after the earthquake of 1934.' },
  { id: 'dharahara', en: 'Dharahara', np: 'धरहरा', kind: 'tower', x: 585, z: 423, r: 58, big: true, most: true,
    t: 'The white watchtower that fell in 1934 and again in 2015, and was built again both times.' },
  { id: 'shahidgate', en: 'Shahid Gate', np: 'शहीद गेट', kind: 'gate', x: 760, z: 560, r: 38,
    t: 'An arch in memory of four men who stood up against Rana rule in 1941.' },
  { id: 'bhadrakali', en: 'Bhadrakali', np: 'भद्रकाली', kind: 'temple', x: 992, z: 551, r: 36,
    t: 'A guardian goddess of the city, worshipped beside the wide green parade ground of Tundikhel.' },
  { id: 'ghantaghar', en: 'Ghantaghar', np: 'घण्टाघर', kind: 'tower', x: 980, z: -360, r: 48,
    t: 'The clock tower beside Tri-Chandra College has kept Kathmandu on time since the Rana days.' },
  { id: 'ranipokhari', en: 'Rani Pokhari', np: 'रानीपोखरी', kind: 'pond', x: 820, z: -400, r: 108, big: true, most: false,
    t: 'The Queen’s Pond, dug in 1670 to comfort a grieving queen. A white temple stands in the middle of the water.' },
  { id: 'gardendreams', en: 'Garden of Dreams', np: 'स्वप्न बगैंचा', kind: 'palace', x: 785, z: -1120, r: 50,
    t: 'A quiet garden of white pavilions, lawns and flower beds, only one gate away from the noise of Thamel.' },
  { id: 'maitighar', en: 'Maitighar Mandala', np: 'माइतीघर मण्डला', kind: 'gate', x: 1318, z: 1077, r: 46,
    t: 'A round garden laid out as a mandala, with the great flag of Nepal on a tall pole beside the busy road.' },
  { id: 'narayanhiti', en: 'Narayanhiti', np: 'नारायणहिटी', kind: 'palace', x: 1065, z: -1000, r: 74,
    t: 'The royal palace until Nepal became a republic in 2008. Today its gates open to a museum.' },
  { id: 'singhadurbar', en: 'Singha Durbar', np: 'सिंहदरबार', kind: 'palace', x: 1465, z: 645, r: 110,
    t: 'The long white palace of a Rana prime minister, built in 1908 and later the seat of government.' },
  { id: 'naxal', en: 'Naxal Bhagwati', np: 'नक्साल भगवती', kind: 'temple', x: 2158, z: -930, r: 36,
    t: 'A much-loved temple of the goddess Bhagwati, at its busiest during the festival of Dashain.' },
  { id: 'swayambhu_stairs', en: 'Swayambhu Stairs', np: 'स्वयम्भू सिँढी', kind: 'stupa', x: -1381, z: -1132, r: 36,
    t: 'The long stairway on the east side of the hill, with prayer flags overhead. The motorcycle waits at the bottom.' },
  { id: 'swayambhu', en: 'Swayambhu', np: 'स्वयम्भू', kind: 'stupa', x: -1636, z: -1189, r: 88, big: true, most: true, quickFound: false, fastAt: { x: -1381, z: -1120 },
    t: 'The white stupa on the hill, with painted eyes that look out over the whole valley. Get off and climb the steps.' },
  { id: 'buddhapark', en: 'Golden Buddhas', np: 'बुद्ध पार्क', kind: 'stupa', x: -2275, z: -1316, r: 58,
    t: 'Three tall golden statues beside the ring road, at the foot of Swayambhu hill.' },
  { id: 'patandhoka', en: 'Patan Dhoka', np: 'पाटन ढोका', kind: 'gate', x: 1140, z: 2530, r: 36,
    t: 'The old main gate into Patan, the city of metalworkers and carvers. Lanes lead south from here to the palace square.' },
  { id: 'goldentemple', en: 'Golden Temple', np: 'हिरण्यवर्ण महाविहार', kind: 'temple', x: 1737, z: 3215, r: 30,
    t: 'Kwa Bahal, a Buddhist monastery around a small courtyard with a glowing gilded front.' },
  { id: 'kumbheshwar', en: 'Kumbheshwar', np: 'कुम्भेश्वर', kind: 'temple', x: 1850, z: 3090, r: 42,
    t: 'A Shiva temple with five roofs. The water of its spring is said to come from the holy lake of Gosaikunda.' },
  { id: 'patan', en: 'Patan Durbar Square', np: 'पाटन दरबार', kind: 'temple', x: 1786, z: 3405, r: 72, big: true, most: true,
    t: 'A royal palace on one side, a row of temples on the other, and the Krishna Mandir carved in stone to the very tip.' },
  { id: 'ratomachhindra', en: 'Rato Machhindranath', np: 'रातो मच्छिन्द्रनाथ', kind: 'temple', x: 1580, z: 3722, r: 42,
    t: 'The home in Patan of the red Machhindranath, the god of rain, who has a great chariot festival each year.' },
  { id: 'mahabouddha', en: 'Mahabouddha', np: 'महाबौद्ध', kind: 'temple', x: 1997, z: 3910, r: 30,
    t: 'A tall tower covered in small figures of the Buddha, modelled on the temple at Bodh Gaya in India.' },
  { id: 'ashokstupa', en: 'Ashok Stupa', np: 'अशोक स्तूप', kind: 'stupa', x: 2030, z: 2990, r: 40,
    t: 'One of the stupas around Patan that tradition links to Emperor Ashoka.' },
  { id: 'pashupati', en: 'Pashupatinath', np: 'पशुपतिनाथ', kind: 'temple', x: 4150, z: -690, r: 122, big: true, most: true,
    t: 'Nepal’s holiest Shiva temple, a dark red pagoda with gilded roofs above the Bagmati river.' },
  { id: 'guhyeshwari', en: 'Guhyeshwari', np: 'गुह्येश्वरी', kind: 'temple', x: 4572, z: -790, r: 38,
    t: 'A temple of the goddess on the Bagmati, a short way upstream from Pashupatinath.' },
  { id: 'chabahil', en: 'Chabahil Stupa', np: 'चाबहिल स्तूप', kind: 'stupa', x: 3890, z: -1360, r: 46,
    t: 'A white stupa on the old road to Boudha. Legend gives it to Charumati, a daughter of Emperor Ashoka.' },
  { id: 'boudha', en: 'Boudhanath', np: 'बौद्धनाथ', kind: 'stupa', x: 5418, z: -1913, r: 88, big: true, most: true, fastAt: { x: 5418, z: -1826 },
    t: 'One of the largest stupas in the world. Walk or ride slowly clockwise, turn the prayer wheels and light a lamp.' },
  { id: 'shechen', en: 'Shechen Monastery', np: 'शेचेन गुम्बा', kind: 'temple', x: 5292, z: -2211, r: 38,
    t: 'A Tibetan Buddhist monastery in the lanes behind the great stupa, rebuilt here in the 1980s.' },
];

export const BONUS_PLACES = [
  { id: 'ratnapark', en: 'Ratna Park', np: 'रत्न पार्क', kind: 'park', x: 741, z: -254, r: 40, bonus: true,
    t: 'The small green park in the middle of the city, where the buses meet. A good place to sit for a moment.' },
  { id: 'kirtipur', en: 'Kirtipur', np: 'कीर्तिपुर', kind: 'temple', x: -2900, z: 2825, r: 90, bonus: true,
    t: 'A Newar town on a ridge south-west of the city, with brick houses, courtyards and the Uma Maheshwar temple.' },
];

export const ALL_PLACES = [...PLACES, ...BONUS_PLACES];

// Road polylines. type changes the surface, width and where buildings stand.
const ring = [
  [-1400, -2800], [700, -2700], [1700, -2640], [2600, -2550], [3600, -2580], [4300, -2600],
  [4900, -2430], [5600, -2180], [5900, -1550], [5780, -900], [5560, -180], [5200, 260],
  [4600, 600], [4750, 900], [4700, 1400], [4300, 1900], [4000, 2600], [3500, 3200],
  [3200, 3400], [2800, 4000], [2000, 4500], [1000, 4500], [0, 4300], [-1000, 4100],
  [-1700, 3700], [-2500, 3500], [-3200, 3450], [-3300, 2800], [-3900, 1800], [-4100, 800],
  [-3900, -300], [-3700, -900], [-3500, -1300], [-3000, -2200], [-2200, -2800], [-1400, -2800],
];

const kora = Array.from({ length: 25 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2;
  return [Math.round((5418 + Math.sin(a) * 86) * 10) / 10, Math.round((-1913 + Math.cos(a) * 86) * 10) / 10];
});

export const ROADS = [
  { name: 'Basantapur Durbar', type: 'lane', width: 7, pts: [[8, 54], [8, 36], [8, 14], [10, -8], [16, -50], [20, -92]] },
  { name: 'Durbar to Indrachok', type: 'lane', width: 6.4, pts: [[20, -92], [24, -150], [24, -208], [130, -250], [300, -300], [430, -340], [503, -345]] },
  { name: 'Asan to Thamel', type: 'lane', width: 6.2, pts: [[503, -345], [503, -440], [440, -540], [330, -590], [300, -590], [300, -720], [390, -830], [500, -980], [540, -1120], [560, -1245]] },
  { name: 'Thamel Lane', type: 'lane', width: 5.8, pts: [[520, -1175], [560, -1245], [570, -1320]] },
  { name: 'Thamel to Lazimpat', type: 'main', width: 8, pts: [[570, -1320], [610, -1500], [700, -1770], [820, -2050], [740, -2380], [600, -2690]] },
  { name: 'Thamel to Naxal', type: 'lane', width: 7, pts: [[570, -1320], [820, -1380], [1120, -1280], [1500, -1130], [1820, -1020], [2158, -930]] },
  { name: 'Durbar to New Road', type: 'main', width: 10, pts: [[10, 22], [40, 60], [100, 82], [240, 92], [420, 100], [600, 109]] },
  { name: 'New Road south', type: 'main', width: 10, pts: [[600, 109], [585, 240], [585, 423]] },
  { name: 'Sundhara to Shahid Gate', type: 'main', width: 10, pts: [[585, 423], [650, 520], [760, 560], [880, 565], [992, 551]] },
  { name: 'Tundikhel East', type: 'main', width: 10, pts: [[992, 551], [1150, 580], [1300, 615], [1465, 645]] },
  { name: 'Singha Durbar to Maitighar', type: 'main', width: 10, pts: [[1465, 645], [1500, 800], [1410, 965], [1318, 1077]] },
  { name: 'New Road to Rani Pokhari', type: 'main', width: 9, pts: [[600, 109], [650, 55], [700, -30], [735, -120], [741, -254], [748, -340]] },
  { name: 'Rani Pokhari West', type: 'lane', width: 7, pts: [[748, -340], [738, -445], [770, -488], [870, -488], [905, -450], [900, -400]] },
  { name: 'Rani Pokhari to Ghantaghar', type: 'main', width: 9, pts: [[900, -400], [940, -378], [980, -360]] },
  { name: 'Ghantaghar to Narayanhiti', type: 'main', width: 9, pts: [[980, -360], [1040, -600], [1065, -800], [1065, -1000]] },
  { name: 'Narayanhiti to Garden', type: 'lane', width: 7, pts: [[1065, -1000], [1030, -1055], [900, -1080], [810, -1078], [756, -1100], [700, -1150], [620, -1205], [570, -1320]] },
  { name: 'Maru and Jaisi Dewal', type: 'lane', width: 6.4, pts: [[8, 22], [-20, 75], [-60, 55], [-100, 28], [-105, 10], [-140, 130], [-185, 280], [-224, 401], [-235, 520], [-265, 700], [-235, 900], [-190, 1105]] },
  { name: 'Pachali to Teku', type: 'lane', width: 7, pts: [[-190, 1105], [-224, 960], [-100, 1010], [-20, 1020]] },
  { name: 'Teku to Patan Dhoka', type: 'main', width: 10, pts: [[-20, 1020], [150, 1110], [330, 1240], [470, 1410], [620, 1680], [800, 2020], [980, 2350], [1140, 2530]] },
  { name: 'Patan Dhoka to Pulchowk', type: 'main', width: 9, pts: [[1140, 2530], [1040, 2700], [926, 2890]] },
  { name: 'Pulchowk to Jawalakhel', type: 'main', width: 9, pts: [[926, 2890], [800, 3150], [636, 3453], [600, 3900], [780, 4320], [1000, 4500]] },
  { name: 'Pulchowk to Patan Durbar', type: 'lane', width: 8, pts: [[926, 2890], [1200, 3000], [1450, 3150], [1650, 3280], [1786, 3405]] },
  { name: 'Patan Dhoka to Golden Temple', type: 'lane', width: 7, pts: [[1140, 2530], [1300, 2760], [1500, 2960], [1660, 3120], [1737, 3215], [1850, 3090]] },
  { name: 'Kumbheshwar to Ashok Stupa', type: 'lane', width: 7, pts: [[1850, 3090], [1950, 3040], [2030, 2990]] },
  { name: 'Patan Durbar lanes', type: 'lane', width: 6.4, pts: [[1786, 3405], [1800, 3550], [1700, 3690], [1580, 3722], [1700, 3820], [1850, 3870], [1997, 3910], [2020, 4200], [1900, 4500]] },
  { name: 'Patan east road', type: 'main', width: 9, pts: [[2030, 2990], [2300, 3050], [2700, 3300], [3200, 3400]] },
  { name: 'Kalimati to Kirtipur', type: 'main', width: 9, pts: [[-224, 960], [-420, 800], [-691, 626], [-950, 900], [-1300, 1300], [-1750, 1800], [-2200, 2300], [-2600, 2650], [-2900, 2825]] },
  { name: 'Kalimati to Ring Road', type: 'main', width: 10, pts: [[-691, 626], [-1100, 500], [-1600, 400], [-2200, 300], [-3000, 100], [-3550, -320], [-3900, -300]] },
  { name: 'Kirtipur to Ring Road', type: 'main', width: 9, pts: [[-2900, 2825], [-3100, 3150], [-3200, 3450]] },
  { name: 'Swayambhu Road', type: 'main', width: 9, pts: [[560, -1330], [420, -1440], [220, -1540], [0, -1600], [-300, -1640], [-700, -1610], [-1050, -1500], [-1250, -1300], [-1381, -1132]] },
  { name: 'Swayambhu to Golden Buddhas', type: 'main', width: 9, pts: [[-1381, -1132], [-1580, -1170], [-1850, -1220], [-2100, -1290], [-2275, -1316], [-2600, -1400], [-3000, -1350], [-3500, -1300]] },
  { name: 'Golden Buddhas to Ring Road', type: 'main', width: 9, pts: [[-3500, -1300], [-3700, -900], [-3900, -300]] },
  { name: 'Swayambhu Stairs', type: 'path', width: 4, pts: [[-1381, -1132], [-1450, -1136], [-1510, -1158], [-1565, -1174], [-1605, -1185], [-1636, -1189]] },
  { name: 'Naxal to Chabahil', type: 'main', width: 10, pts: [[2158, -930], [2500, -760], [2900, -560], [3300, -520], [3550, -800], [3700, -1100], [3890, -1360]] },
  { name: 'Durbar to Airport', type: 'main', width: 10, pts: [[1465, 645], [1700, 640], [2100, 600], [2600, 520], [3200, 510], [3800, 520], [4300, 570], [4600, 600]] },
  { name: 'Maitighar to Ring Road', type: 'main', width: 10, pts: [[1318, 1077], [1550, 1350], [1800, 1750], [2200, 2200], [2700, 2600], [3200, 2950], [3500, 3200]] },
  { name: 'Maitighar to Patan', type: 'main', width: 10, pts: [[1318, 1077], [1420, 1400], [1600, 1800], [1850, 2200], [2200, 2520], [2700, 2850], [3200, 2950]] },
  { name: 'Chabahil to Boudha', type: 'main', width: 10, pts: [[3890, -1360], [4200, -1480], [4600, -1600], [5000, -1780], [5250, -1845], [5318, -1810]] },
  { name: 'Boudha Kora', type: 'lane', width: 8, pts: kora },
  { name: 'Shechen Lane', type: 'lane', width: 6.2, pts: [[5357, -1974], [5330, -2080], [5300, -2200], [5318, -2252]] },
  { name: 'Boudha to Ring Road', type: 'main', width: 10, pts: [[5485, -1820], [5700, -2040], [5680, -2330], [5250, -2520], [4900, -2430]] },
  { name: 'Boudha to Pashupati', type: 'main', width: 10, pts: [[5498, -1808], [5100, -1730], [4750, -1520], [4500, -1280], [4350, -1050], [4220, -820], [4150, -690]] },
  { name: 'Pashupati to Guhyeshwari', type: 'lane', width: 8, pts: [[4150, -690], [4350, -750], [4572, -790]] },
  { name: 'Guhyeshwari to Airport', type: 'main', width: 10, pts: [[4572, -790], [4450, -500], [4300, -200], [4250, 150], [4350, 400], [4600, 600]] },
  { name: 'Pashupati to Airport Road', type: 'main', width: 9, pts: [[4150, -690], [4050, -400], [3900, -100], [3700, 150], [3800, 400], [4000, 510], [4300, 570]] },
  { name: 'Ring Road', type: 'ring', width: 16, pts: ring },
];

// Waterways and open spaces used to keep buildings out. Replaced by the real river on boot.
export const RIVER = [
  [4300, -1050], [3900, -780], [3300, -450], [2700, -150], [2100, 120], [1500, 250], [1050, 430],
  [750, 750], [560, 1080], [520, 1500], [760, 1900], [960, 2350], [1020, 2800], [900, 3300], [500, 3900],
];

// Polygon / rectangle / circle exclusions for generated buildings. [x1,z1,x2,z2] or {x,z,r}.
export const AVOID_RECTS = [
  [-68, -82, 70, 62],          // Basantapur Durbar Square
  [752, -452, 898, -346],      // Rani Pokhari water and banks
  [748, -1163, 828, -1088],    // Garden of Dreams
  [760, 130, 1080, 540],       // Tundikhel green
  [1074, -1285, 1215, -1030],  // Narayanhiti compound
  [1560, 688, 1720, 760],      // Singha Durbar palace
  [1718, 3345, 1868, 3490],    // Patan Durbar Square
  [3985, -790, 4100, -605],    // Pashupati compound
];

export const AVOID_CIRCLES = [
  { x: 5418, z: -1913, r: 102 },   // Boudha stupa and kora
  { x: 503, z: -345, r: 25 },      // Asan junction
  { x: 24, z: -208, r: 20 },       // Indrachok
  { x: 980, z: -360, r: 24 },      // Ghantaghar
  { x: 585, z: 423, r: 24 },       // Dharahara
  { x: 1318, z: 1077, r: 22 },     // Maitighar
  { x: 1140, z: 2530, r: 23 },     // Patan Dhoka
  { x: 3890, z: -1380, r: 30 },    // Chabahil
  { x: 1786, z: 3405, r: 88 },     // Patan square
  { x: -2275, z: -1325, r: 32 },   // Golden Buddhas
  { x: 292, z: -590, r: 22 },      // Kathesimbhu
  { x: 342, z: -272, r: 20 },      // Seto
  { x: -190, z: 1105, r: 22 },     // Pachali
  { x: -105, z: 10, r: 16 },       // Ashok Binayak
  { x: 796, z: -1118, r: 44 },     // Garden
  { x: 741, z: -254, r: 24 },      // Ratna Park
];

// Tiny procedural city landmarks that are not one of the 39.
export const EXTRA_SPOTS = [
  { name: 'Kalimati', x: -691, z: 626 }, { name: 'Teku', x: -20, z: 1020 },
  { name: 'Pulchowk', x: 926, z: 2890 }, { name: 'Jawalakhel', x: 636, z: 3453 },
  { name: 'Chabahil', x: 3890, z: -1360 }, { name: 'Gaushala', x: 3622, z: -378 },
  { name: 'Baneshwar', x: 2770, z: 1742 }, { name: 'Tinkune', x: 3891, z: 2028 },
  { name: 'Koteshwor', x: 4208, z: 2849 }, { name: 'Balaju', x: -150, z: -2420 },
  { name: 'Lazimpat', x: 1295, z: -1909 }, { name: 'Naya Baneshwar', x: 2770, z: 1742 },
  { name: 'Airport', x: 4650, z: 1080 },
];

export const TIME_LABELS = { day: 'Morning', gold: 'Golden hour', dusk: 'Dusk' };

export const TIME_PRESETS = {
  day: {
    label: 'Morning',
    skyTop: 0x4f86bd, skyHorizon: 0xf2d9b5, cloud: 0xfff5e8, cloudShade: 0xb8c2d0,
    sunColor: 0xfff1cf, sunIntensity: 2.35, sunPos: [-0.45, 0.78, -0.42], sunGlow: 0xfff3ce, sunSize: 300,
    hemiSky: 0xbcd7ff, hemiGround: 0x8a775c, hemiIntensity: 1.05, ambient: 0.18,
    fogColor: 0xd8d5ca, fogNear: 380, fogFar: 5200,
    ground: 0xb3a487, groundTint: 0xffffff, asphalt: 0x4f4c48, brickPave: 0xc49172,
    lamp: 0.12, stars: 0, exposure: 1.02, cloudDark: 0.1, hillColor: 0x6f8462, snow: 0xf9fbff,
    mountainNear: 0x6c837c, mountainMid: 0x8796a0, mountainFar: 0xd7e3ee, shopGlow: 0.25,
  },
  gold: {
    label: 'Golden hour',
    skyTop: 0x48627f, skyHorizon: 0xffc47f, cloud: 0xffe6c0, cloudShade: 0x9a8794,
    sunColor: 0xffc27d, sunIntensity: 2.65, sunPos: [-0.76, 0.22, -0.44], sunGlow: 0xffd18c, sunSize: 430,
    hemiSky: 0xffd6a6, hemiGround: 0x6e5a46, hemiIntensity: 0.78, ambient: 0.13,
    fogColor: 0xe0b48d, fogNear: 300, fogFar: 4700,
    ground: 0xa48b6d, groundTint: 0xffeddb, asphalt: 0x48433f, brickPave: 0xc08966,
    lamp: 0.62, stars: 0.02, exposure: 0.98, cloudDark: 0.18, hillColor: 0x5c6651, snow: 0xfff0dc,
    mountainNear: 0x655f63, mountainMid: 0x8f7d87, mountainFar: 0xf2d8c6, shopGlow: 0.6,
  },
  dusk: {
    label: 'Dusk',
    skyTop: 0x161c3d, skyHorizon: 0xd66d58, cloud: 0xe6a69d, cloudShade: 0x3b355e,
    sunColor: 0xff9b6e, sunIntensity: 1.25, sunPos: [-0.82, 0.075, -0.37], sunGlow: 0xff7d5a, sunSize: 380,
    hemiSky: 0x6b7cc4, hemiGround: 0x2e2631, hemiIntensity: 0.48, ambient: 0.08,
    fogColor: 0x6f5569, fogNear: 240, fogFar: 3500,
    ground: 0x5f5360, groundTint: 0x9c93ab, asphalt: 0x2e2c35, brickPave: 0x75514f,
    lamp: 1.0, stars: 0.7, exposure: 1.12, cloudDark: 0.36, hillColor: 0x303544, snow: 0xe6c7cc,
    mountainNear: 0x3e3c55, mountainMid: 0x665873, mountainFar: 0xbf8e9c, shopGlow: 1.0,
  },
};

export const CROWD_LINES = [
  ['ईश्वर! कता हेरेर चलाएको?', 'Who gave you a licence?'],
  ['बाटो तिम्रो बुबाको हो?', 'Is the road only yours?'],
  ['दाइ, बिस्तारै!', 'Slow down, dai!'],
  ['यो दौडने ठाउँ होइन!', 'Is this a race track?'],
  ['आँखा छैन?', 'Are your eyes closed?'],
  ['गाडी सँभाल न!', 'Control your bike!'],
];

export const SORRY_REPLIES = [
  ['हुन्छ, जाऊ। बिस्तारै है!', 'All right, go. Slowly, okay!'],
  ['ठीक छ, ख्याल गर।', 'Okay, but be careful.'],
  ['अब बिस्तारै चलाऊ।', 'Now ride slowly.'],
];

// ---------------------------------------------------------------------------
// Real Kathmandu data (original game's OpenStreetMap-derived city data).
// Called once after loadGeo(); overwrites the hand-made positions in place so every
// module that imported PLACES / ROADS / RIVER sees the real data.
// ---------------------------------------------------------------------------
export function applyGeoData() {
  if (!OD.ready) return;
  const p39 = new Map((OD.places39 || []).map(p => [p.id, p]));
  for (const p of PLACES) {
    const g = p39.get(p.id);
    if (!g || !Number.isFinite(g.x)) continue;
    p.siteX = g.x; p.siteZ = g.z;
    p.x = g.sx; p.z = g.sz;
    if (g.hd != null) p.hd = g.hd;
    if (p.r < 46) p.r = 46;
  }
  // Kirtipur bonus place: use the real mapped town position.
  const kir = (OD.places || []).find(q => /kirtipur/i.test(q[2] || ''));
  if (kir) { const k = BONUS_PLACES.find(b => b.id === 'kirtipur'); if (k) { k.x = kir[0]; k.z = kir[1]; } }

  // Real road network + the Swayambhu stairway (footpath class) used by the summit walk.
  const stairs = { name: 'Swayambhu Stairs', type: 'path', width: 4, c: 9, pts: [[-1381, -1132], [-1450, -1136], [-1510, -1158], [-1565, -1174], [-1605, -1185], [-1636, -1189]] };
  ROADS.length = 0;
  for (const r of OD.roads) ROADS.push(r);
  ROADS.push(stairs);

  // Longest water polyline = the main river, for legacy users (minimap, building avoid).
  let best = null, span = 0;
  for (const w of OD.water) {
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (const [x, z] of w) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (z < minz) minz = z; if (z > maxz) maxz = z; }
    const s = (maxx - minx) + (maxz - minz);
    if (w.length > 6 && s > span) { span = s; best = w; }
  }
  if (best) { RIVER.length = 0; for (const q of best) RIVER.push(q); }
}
