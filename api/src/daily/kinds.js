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
const PLANT = ['petal', 'blossom', 'bloom', 'flower', 'bush', 'shrub', 'plant', 'tree', 'vine', 'bouquet', 'bud', 'bulb', 'seed', 'leaf', 'leave', 'branch', 'stem']
const JOB = ['job', 'career', 'position', 'person', 'guy']
const YOUNG = ['cub', 'pup', 'calf', 'foal', 'joey']

const RULES = {}
const add = (ids, rule) => {
  for (const id of ids.split(' ')) RULES[id] = rule
}
add('job jobtitle jobkids jobanimal doctorjob', { kinds: true, extras: JOB })
add('flower', { kinds: true, extras: PLANT })
add('tree deciduous evergreen', { kinds: true, extras: [...PLANT, 'wood', 'sapling', 'log'] })
add('houseplant poisonous bulbplant', { kinds: true, extras: PLANT })
add('herbs spice', { kinds: true, extras: ['powder', 'leaf', 'leave', 'seed', 'spice', 'herb', 'plant'] })
add('farm zoo pet farmanimal2 oceananimal seacreature reptile rodent bigcat safari australiaanimal', { kinds: true, extras: YOUNG })
add('bird seabird birdprey flightless', { kinds: true, extras: ['bird', 'chick'] })
add('bug insectfly', { kinds: true, extras: ['bug', 'insect', 'larva'] })
add('dogbreed', { kinds: true, extras: ['dog', 'puppy', 'pup'] })
add('catbreed', { kinds: true, extras: ['cat', 'kitten'] })
add('shark', { extras: ['shark'] })
add('whale', { extras: ['whale'] })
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
add('dance partnerdance', { kinds: true, extras: ['dance', 'dancing'] })
add('musicgenre', { kinds: true, extras: ['music'] })
add('muscle', { extras: ['muscle'] })
add('bone', { extras: ['bone'] })
add('yoga', { extras: ['pose'] })
add('knot', { extras: ['knot'] })
add('island', { extras: ['island'] })
add('river europeriver usriver', { extras: ['river'] })
add('lake', { extras: ['lake'] })
add('desert', { extras: ['desert'] })
add('famousbeach', { extras: ['beach'] })
add('famousbridge', { extras: ['bridge'] })

/** { kinds, extras } for a question. */
export const rulesFor = (promptId) => RULES[promptId] ?? {}
export const RULED = Object.keys(RULES)
