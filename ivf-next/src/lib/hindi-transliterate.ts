const KNOWN_WORDS: Record<string, string> = {
  dr: 'डॉ.',
  'dr.': 'डॉ.',
  mr: 'श्री',
  'mr.': 'श्री',
  mrs: 'श्रीमती',
  'mrs.': 'श्रीमती',
  ms: 'सुश्री',
  'ms.': 'सुश्री',
  donor: 'डोनर',
  farah: 'फ़राह',
  mohammed: 'मोहम्मद',
  mohammad: 'मोहम्मद',
  muhammad: 'मुहम्मद',
  khan: 'खान',
  shaikh: 'शेख',
  sheikh: 'शेख',
  anita: 'अनीता',
  rajesh: 'राजेश',
  patel: 'पटेल',
  sachin: 'सचिन',
  kadam: 'कदम',
  aarti: 'आरती',
  arti: 'आरती',
  sharma: 'शर्मा',
  rahul: 'राहुल',
  verma: 'वर्मा',
  asha: 'आशा',
  pratap: 'प्रताप',
  ramraje: 'रामराजे',
  ashok: 'अशोक',
  charate: 'चराटे',
  priya: 'प्रिया',
  pooja: 'पूजा',
  puja: 'पूजा',
  neha: 'नेहा',
  sunita: 'सुनीता',
  sneha: 'स्नेहा',
  kavita: 'कविता',
  meera: 'मीरा',
  rekha: 'रेखा',
  seema: 'सीमा',
  anjali: 'अंजली',
  kiran: 'किरण',
  rohit: 'रोहित',
  amit: 'अमित',
  vijay: 'विजय',
  suresh: 'सुरेश',
  ramesh: 'रमेश',
  mahesh: 'महेश',
  ganesh: 'गणेश',
  sanjay: 'संजय',
  ajay: 'अजय',
  kumar: 'कुमार',
  singh: 'सिंह',
  gupta: 'गुप्ता',
  joshi: 'जोशी',
  mehta: 'मेहता',
  shah: 'शाह',
  desai: 'देसाई',
  deshmukh: 'देशमुख',
  kulkarni: 'कुलकर्णी',
  patil: 'पाटिल',
  jadhav: 'जाधव',
  shinde: 'शिंदे',
  pawer: 'पवार',
  pawar: 'पवार',
  nair: 'नायर',
  reddy: 'रेड्डी',
  rao: 'राव',
  iyer: 'अय्यर',
  ali: 'अली',
  ahmed: 'अहमद',
  ansari: 'अंसारी',
  sayyed: 'सय्यद',
  syed: 'सैयद',
  fatima: 'फ़ातिमा',
  ayesha: 'आयशा',
  zoya: 'ज़ोया',
  sana: 'सना',
  rizwan: 'रिज़वान',
  imran: 'इमरान',
  salman: 'सलमान',
  sameer: 'समीर',
  arjun: 'अर्जुन',
  vikram: 'विक्रम',
  deepak: 'दीपक',
  nikhil: 'निखिल',
  vivek: 'विवेक',
  manish: 'मनीष',
  nitin: 'नितिन',
  prakash: 'प्रकाश',
  kale: 'काले',
  chavan: 'चव्हाण',
  sawant: 'सावंत',
};

const CONSONANTS: Array<[string, string]> = [
  ['chh', 'छ'],
  ['ksh', 'क्ष'],
  ['gny', 'ज्ञ'],
  ['kh', 'ख'],
  ['gh', 'घ'],
  ['ch', 'च'],
  ['jh', 'झ'],
  ['th', 'थ'],
  ['dh', 'ध'],
  ['ph', 'फ'],
  ['bh', 'भ'],
  ['sh', 'श'],
  ['ng', 'ंग'],
  ['ny', 'न्य'],
  ['k', 'क'],
  ['q', 'क़'],
  ['g', 'ग'],
  ['c', 'क'],
  ['j', 'ज'],
  ['z', 'ज़'],
  ['t', 'त'],
  ['d', 'द'],
  ['n', 'न'],
  ['p', 'प'],
  ['f', 'फ़'],
  ['b', 'ब'],
  ['m', 'म'],
  ['y', 'य'],
  ['r', 'र'],
  ['l', 'ल'],
  ['v', 'व'],
  ['w', 'व'],
  ['s', 'स'],
  ['h', 'ह'],
  ['x', 'क्स'],
];

const VOWEL_INDEPENDENT: Array<[string, string]> = [
  ['aa', 'आ'],
  ['ai', 'ऐ'],
  ['au', 'औ'],
  ['ee', 'ई'],
  ['oo', 'ऊ'],
  ['ri', 'ऋ'],
  ['a', 'अ'],
  ['e', 'ए'],
  ['i', 'इ'],
  ['o', 'ओ'],
  ['u', 'उ'],
];

const VOWEL_MATRA: Array<[string, string]> = [
  ['aa', 'ा'],
  ['ai', 'ै'],
  ['au', 'ौ'],
  ['ee', 'ी'],
  ['oo', 'ू'],
  ['a', ''],
  ['e', 'े'],
  ['i', 'ि'],
  ['o', 'ो'],
  ['u', 'ु'],
];

function transliterateAlphaToken(token: string): string {
  const lower = token.toLowerCase();
  if (KNOWN_WORDS[lower]) return KNOWN_WORDS[lower];
  if (/^\d+$/.test(lower)) return token;
  if (/^[a-z]-\d+$/i.test(token)) {
    const [letter, num] = token.split('-');
    const c = CONSONANTS.find(([lat]) => lat === letter.toLowerCase())?.[1] ?? letter.toUpperCase();
    return `${c}-${num}`;
  }

  let out = '';
  let i = 0;
  let afterConsonant = false;

  while (i < lower.length) {
    const rest = lower.slice(i);

    if (afterConsonant) {
      const matra = VOWEL_MATRA.find(([lat]) => rest.startsWith(lat));
      if (matra) {
        if (matra[0] === 'a' && i + 1 === lower.length && out.length > 0) {
          // Trailing 'a' in Indian English names often lengthens to 'ा' (e.g. Anita, Sharma)
          out += 'ा';
        } else {
          out += matra[1];
        }
        i += matra[0].length;
        afterConsonant = false;
        continue;
      }
    } else {
      const indep = VOWEL_INDEPENDENT.find(([lat]) => rest.startsWith(lat));
      if (indep) {
        out += indep[1];
        i += indep[0].length;
        afterConsonant = false;
        continue;
      }
    }

    const cons = CONSONANTS.find(([lat]) => rest.startsWith(lat));
    if (cons) {
      if (afterConsonant && i < lower.length - 1) {
        // Check if double consonant like 'tt' or 'mm' or cluster -> add halant only inside clear clusters
        const prev = out[out.length - 1];
        if (prev && prev === cons[1]) {
          out += '्' + cons[1];
        } else {
          out += cons[1];
        }
      } else {
        out += cons[1];
      }
      i += cons[0].length;
      afterConsonant = true;
      continue;
    }

    out += token[i];
    i += 1;
    afterConsonant = false;
  }

  return out;
}

/**
 * Converts English/Latin patient & staff names into readable Devanagari Hindi text.
 * If the string already contains Devanagari characters, returns it unchanged.
 */
export function transliterateToHindi(input?: string | null): string {
  const raw = (input || '').trim();
  if (!raw) return '';
  if (/[\u0900-\u097F]/.test(raw)) return raw;

  return raw
    .split(/\s+/)
    .map((word) => {
      const clean = word.toLowerCase();
      if (KNOWN_WORDS[clean]) return KNOWN_WORDS[clean];
      return word.replace(/[A-Za-z0-9-]+/g, (part) => transliterateAlphaToken(part));
    })
    .join(' ');
}
