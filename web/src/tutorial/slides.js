// The how-to-play tutorial. Edit freely: each slide is one page.
//
//   picture  a file name in web/src/assets/tutorial/ (png, jpg, gif, webp or
//            svg). Drop the file in that folder and put its name here. Until
//            it exists, the slide shows a box saying which file it's waiting for.
//            Leave it out for a slide with no picture.
//   title    the heading
//   text     your explanation. Use \n\n to start a new paragraph.
//   demo     (optional, instead of a picture) flip: a card slapped over and
//            back; line: the Stray Line (Tutorial.jsx)
//
// Add, remove or reorder slides as you like.

export const SLIDES = [
  {
    picture: 'welcome.png',
    title: 'Welcome to Herd or Stray',
    text: "You're a wolf hiding in a sheep's clothes.\n\nYou get a question, type an answer and press Go. That's it!",
  },
  {
    demo: 'flip',
    title: 'One question, two sides',
    text: "Herd: type what MOST people would say.\n\nThen the card gets slapped over. Stray: same question, but type what almost NOBODY would say.",
  },
  {
    demo: 'line',
    title: 'How you score',
    text: "Each answer gets 30, 60, 90 or 120 points. Your sheep walks left for a good Herd answer, your wolf right for a good Stray one. The further from the middle, the better!\n\nStuck? Every question shows a free answer in (brackets). It always counts, but it's worth 0. So is running out of time.",
  },
]
