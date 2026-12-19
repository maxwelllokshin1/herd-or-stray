// The how-to-play tutorial. Edit freely: each slide is one page.
//
//   picture  a file name in web/src/assets/tutorial/ (png, jpg, gif, webp or
//            svg). Drop the file in that folder and put its name here. Until
//            it exists, the slide shows a box saying which file it's waiting for.
//            Leave it out for a slide with no picture.
//   title    the heading
//   text     your explanation. Use \n\n to start a new paragraph.
//   intro    (optional) herd, stray or feast: this slide's text is also shown
//            on the card before each round starts
//
// Add, remove or reorder slides as you like.

export const SLIDES = [
  {
    picture: 'welcome.png',
    title: 'Welcome to Herd or Stray',
    text: "You're a wolf hiding in a sheep's clothes.\n\nEvery day there are 5 new questions. Your answers decide how full your belly is.",
  },
  {
    picture: 'herd.png',
    intro: 'herd',
    title: 'Herd questions',
    text: 'Try to guess what other people would. The more popular your answer, the more sheep join your flock.',
  },
  {
    picture: 'stray.png',
    intro: 'stray',
    title: 'Stray questions',
    text: "Try guessing as unique as possible. You want to unzip your costume as much as you can to eat more sheep",
  },
  // {
  //   picture: 'timer.png',
  //   title: 'Beat the clock',
  //   text: 'You have 20 seconds for each question.\n\nYou better guess something good before the time runs out.',
  // },
  // {
  //   picture: 'feast.png',
  //   intro: 'feast',
  //   title: 'Feeding time',
  //   text: 'Once the night comes the wolf wants to eat. The more sheep you lured in and more youre out of the costume, the larger you get.',
  // },
]
