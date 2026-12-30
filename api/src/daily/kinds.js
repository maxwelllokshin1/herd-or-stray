// How freely each question takes a more specific answer (the matcher: text.js).
//
//   kinds   a kind of an answer is that answer, no questions asked: on "Name a
//           job", "CVS store manager" is a store manager, and "manager at CVS"
//           is a manager. Everywhere else the game asks "Did you mean ...?".
//   extras  words that add nothing at the end of an answer here: on "Name a
//           flower", "cherry petals", "cherry blossoms" and "cherry blossom
//           tree" are all the cherry blossom.
//
// Only for questions about a sort of thing, where "a something X" is always an
// X. Not for ones about spelling or a feature ("starts with B", "has spots"):
// there, a polar bear isn't just any bear.
import { singular } from './text.js'

const PLANT = ['petal', 'blossom', 'bloom', 'flower', 'bush', 'shrub', 'plant', 'tree', 'vine', 'bouquet', 'bud', 'bulb', 'seed', 'leaf', 'leave', 'branch', 'stem']
const JOB = ['job', 'career', 'position', 'person', 'guy']
const YOUNG = ['cub', 'pup', 'calf', 'foal', 'joey']

const RULES = {}
const add = (ids, rule) => {
  for (const id of ids.split(' ')) RULES[id] = rule.extras ? { ...rule, extras: rule.extras.map(singular) } : rule
}
add('job jobtitle doctorjob', { kinds: true, extras: JOB })
add('flower', { kinds: true, extras: PLANT })
add('tree deciduous evergreen', { kinds: true, extras: [...PLANT, 'wood', 'sapling', 'log'] })
add('houseplant poisonous bulbplant', { kinds: true, extras: PLANT })
add('herbs spice', { kinds: true, extras: ['powder', 'leaf', 'leave', 'seed', 'spice', 'herb', 'plant'] })
add('farm zoo pet farmanimal2 oceananimal seacreature reptile rodent bigcat safari australiaanimal', { kinds: true, extras: YOUNG })
add('bird seabird birdprey flightless', { kinds: true, extras: ['bird', 'chick'] })
add('bug insectfly', { kinds: true, extras: ['bug', 'insect', 'larva'] })
add('dogbreed', { kinds: true, extras: ['dog', 'puppy', 'pup'] })
add('catbreed', { kinds: true, extras: ['cat', 'kitten'] })
add('shark', { kinds: true, extras: ['shark'] })
add('whale', { kinds: true, extras: ['whale'] })
add('snake', { kinds: true, extras: ['snake'] })
add('monkey', { kinds: true, extras: ['monkey', 'ape'] })
add('fish', { kinds: true, extras: ['fish', 'fillet'] })
add('mushroom', { extras: ['mushroom'] })
add('fruit vegetable greenveg underground berry citrus pit redinside', { kinds: true, extras: ['fruit', 'vegetable', 'plant'] })
add('nut', { extras: ['nut'] })
add('bean', { extras: ['bean'] })
add('cheese', { extras: ['cheese'] })
add('bread', { kinds: true, extras: ['bread'] })
add('pasta', { extras: ['pasta', 'noodle'] })
add('soup', { kinds: true, extras: ['soup'] })
add('tea', { extras: ['tea'] })
add('sauce condiment', { kinds: true, extras: ['sauce'] })
add('dessert drink breakfast sandwich2 donut', { kinds: true })
add('pie2', { extras: ['pie'] })
add('cakeflavor', { extras: ['cake'] })
add('milktype', { extras: ['milk'] })
add('applevariety', { extras: ['apple'] })
add('hat', { kinds: true, extras: ['hat'] })
add('shoe', { kinds: true, extras: ['shoe'] })
add('fabric', { kinds: true, extras: ['fabric', 'cloth', 'material'] })
add('gem rock metaltype', { kinds: true, extras: ['stone', 'gem', 'gemstone', 'crystal', 'rock'] })
add('cloud', { extras: ['cloud'] })
add('instrument stringinstrument percussion blow', { kinds: true })
add('tool vehicle boat jewelry makeup hairstyle kitchentool kitchenappliance cleaningsupply fashionitem toy', { kinds: true })
add('amphibian butterflymoth', { kinds: true, extras: ['frog', 'butterfly', 'moth'] })
add('dance partnerdance', { kinds: true, extras: ['dance', 'dancing'] })
add('musicgenre', { kinds: true, extras: ['music'] })
add('muscle', { extras: ['muscle'] })
add('bone', { extras: ['bone'] })
add('yoga', { extras: ['pose'] })
add('knot', { extras: ['knot'] })
add('island europeisland asiaisland caribbeanisland usisland', { extras: ['island'] })
add('islandgroup', { extras: ['island', 'isle', 'archipelago'] })
add('river europeriver usriver', { extras: ['river'] })
add('lake', { extras: ['lake'] })
add('sea', { extras: ['sea', 'ocean'] })
add('canal', { extras: ['canal'] })
add('waterfall', { extras: ['falls', 'waterfall'] })
add('mountain usmountain volcano', { extras: ['mountain', 'peak', 'volcano'] })
add('mountainrange', { extras: ['mountains', 'range'] })
add('nationalpark', { extras: ['national', 'park', 'preserve', 'reserve'] })
add('castle', { extras: ['castle', 'palace'] })
add('stadium', { extras: ['stadium', 'arena', 'field', 'park', 'center', 'centre'] })
add('pizza pizzastyle', { extras: ['style', 'pizza'] })
add('museumfamous', { extras: ['museum'] })
add('festival', { extras: ['festival'] })
add('desert', { extras: ['desert'] })
add('famousbeach', { extras: ['beach'] })
add('famousbridge', { extras: ['bridge'] })

// "Paris, France" is Paris and "Austin Texas" is Austin. Each question only knows
// the places its cities are in: on "a big city in the United States", "Athens
// Greece" isn't the one in Georgia. (Every word on its own: "new" + "york".)
const words = (text) => [...new Set(text.toLowerCase().split(/\s+/))]
const STATES = words(`Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware Florida Georgia Hawaii Idaho Illinois
  Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts Michigan Minnesota Mississippi Missouri Montana Nebraska Nevada
  New Hampshire Jersey Mexico York North South Carolina Dakota Ohio Oklahoma Oregon Pennsylvania Rhode Island Tennessee Texas Utah
  Vermont Virginia Washington West Wisconsin Wyoming USA US America AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI
  MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY`)
const EUROPE = words(`Albania Andorra Austria Belarus Belgium Bosnia Bulgaria Croatia Cyprus Czechia Czech Republic Denmark England Estonia
  Finland France Germany Greece Hungary Iceland Ireland Northern Italy Kosovo Latvia Lithuania Luxembourg Malta Moldova Monaco Montenegro
  Netherlands Holland Macedonia Norway Poland Portugal Romania Russia Scotland Serbia Slovakia Slovenia Spain Sweden Switzerland Turkey UK
  Ukraine United Kingdom Wales`)
const ASIA = words(`Afghanistan Armenia Azerbaijan Bahrain Bangladesh Bhutan Cambodia China Georgia India Indonesia Iran Iraq Israel Japan
  Jordan Kazakhstan Kuwait Kyrgyzstan Laos Lebanon Malaysia Mongolia Myanmar Nepal South North Korea Oman Pakistan Philippines Qatar
  Russia Saudi Arabia Sri Lanka Syria Taiwan Tajikistan Thailand Turkey Turkmenistan UAE Uzbekistan Vietnam Yemen`)
add('uscity statecapital', { extras: STATES })
add('californiacity', { extras: ['california', 'ca', 'cali'] })
add('texascity', { extras: ['texas', 'florida', 'tx', 'fl'] })
add('europecity europecapital', { extras: EUROPE })
add('asiacity asiacapital', { extras: ASIA })
add('capital citybyletter bcapital mcapital scapital olympics rivercity ancientcity', { extras: [...EUROPE, ...ASIA, ...STATES] })
add('canada', { extras: words('Canada Ontario Quebec Alberta Manitoba Saskatchewan British Columbia Nova Scotia New Brunswick Newfoundland Yukon Nunavut') })
add('australia', { extras: words('Australia New South Wales Victoria Queensland Tasmania NSW QLD') })
add('ukcity', { extras: words('England Scotland Wales Northern Ireland UK United Kingdom') })
add('scandinaviacity', { extras: words('Norway Sweden Denmark Finland Iceland') })
for (const id of ['mexico', 'france', 'spain', 'germany', 'japan']) add(id, { extras: [id] })
for (const id of ['italy', 'china', 'india', 'brazil', 'russia']) add(`${id}city`, { extras: [id] })
add('greecesites', { extras: ['greece', 'island'] })

/** { kinds, extras } for a question. */
export const rulesFor = (promptId) => RULES[promptId] ?? {}
export const RULED = Object.keys(RULES)
