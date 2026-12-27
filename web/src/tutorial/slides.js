// The how-to-play tutorial. Edit freely: each slide is one page.
//
//   picture  a file name in web/src/assets/tutorial/ (png, jpg, gif, webp or
//            svg). Drop the file in that folder and put its name here. Until
//            it exists, the slide shows a box saying which file it's waiting for.
//            Leave it out for a slide with no picture.
//   title    the heading
//   text     your explanation. Use \n\n to start a new paragraph.
//   demo     (optional, instead of a picture) flip: a card turning over and
//            back; line: the Stray Line (Tutorial.jsx)
//
// Add, remove or reorder slides as you like.

export const SLIDES = [
  {
    picture: 'welcome.png',
    title: 'Welcome to Herd or Stray',
    text: "You're a wolf hiding in a sheep's clothes.\n\nEvery day there are 3 new cards to play.",
  },
  {
    demo: 'flip',
    title: 'One question, two sides',
    text: 'First blend in with the Herd. Then flip the card and Stray: same question, same time.',
  },
  {
    demo: 'line',
    title: 'How far can you stray?',
    text: 'Each side gets 30, 60, 90 or 120 points. Run out of time and it\'s 0. At the end they all add up.',
  },
]
