// Question packs for friends mode. The bank has no categories of its own, so
// each prompt is sorted into one pack by the words in it (first match wins,
// in this order). Anything that fits none of them is General knowledge.

export const PACKS = [
  {
    id: 'words',
    name: 'Words & spelling',
    match: /\b(word|words|letter|letters|rhymes?|spelled|spelling|silent|phrase|slang|abbreviation|acronym|syllables?|vowels?|palindrome|backward|starts with|ends with|goes (?:before|after)|compound|latin|spanish|french word|italian word|german word|japanese word)\b/i,
  },
  {
    id: 'places',
    name: 'Places & geography',
    match: /\b(country|countries|city|cities|capital|state|island|islands|continent|ocean|sea|river|lake|mountain|desert|landmark|destination|nationality|europe|european|asia|asian|africa|african|america|american|scandinavia|caribbean|middle east|australia|canada|mexico|egypt|italy|france|japan|china|india|england|ireland|scotland|travel|tourist|vacation spot|museum|olympics|town|airport|airline|university)\b/i,
  },
  {
    id: 'food',
    name: 'Food & drink',
    match: /\b(food|foods|eat|eats|eating|dish|dishes|snack|snacks|drink|drinks|breakfast|lunch|dinner|dessert|fruit|vegetable|pizza|sandwich|toast|cheese|bread|candy|cereal|sauce|spice|spicy|pepper|soup|salad|cake|cookie|pie|ice cream|icecream|coffee|tea|juice|soda|cocktail|beer|wine|restaurant|kitchen|cook|cooking|bake|baking|grill|fried|recipe|topping|flavor|flavour|meal|menu|chef|buffet|picnic|salads?|stew|curry|noodles?|eggs|grain|lettuce|sausage|meat|bean|nut|berry|pasta|mushroom|donut|dumpling|condiment|milk|apple)\b/i,
  },
  {
    id: 'animals',
    name: 'Animals & nature',
    match: /\b(animal|animals|pet|pets|dog|dogs|cat|cats|bird|birds|fish|insect|insects|bug|bugs|horse|horses|farm|zoo|wild|jungle|forest|tree|trees|flower|flowers|plant|plants|garden|weather|nocturnal|wings|spots|stripes|reptile|mammal|ocean animal|sea creature|dinosaur|nature|outdoors|camping|beach|breed|sheep|frog|butterfly|moth|bear|cactus|snake|whale|shark|monkey|rodent)\b/i,
  },
  {
    id: 'fame',
    name: 'Movies, music & fame',
    match: /\b(movie|movies|film|films|song|songs|singer|band|bands|album|music|musical|tv|show|shows|cartoon|character|characters|superhero|superheroes|villain|famous|celebrity|actor|actress|star|stars|book|books|author|fictional|disney|video game|game show|instrument|dance|festival|brand|brands|logo|wrestler|athlete|sport|sports|team|olympic|game|games|toy|toys|hobby|hobbies|martial art|gymnastics|skateboard|snowboard|pokémon|opera|simpsons|soccer|basketball|rapper|comedian)\b/i,
  },
  { id: 'everyday', name: 'General knowledge', match: null },
]

export const PACK_IDS = PACKS.map((p) => p.id)

/** The pack a prompt's text belongs in. */
export function packOf(text) {
  return (PACKS.find((p) => p.match?.test(text)) ?? PACKS[PACKS.length - 1]).id
}
