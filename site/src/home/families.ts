// The categories of the Sandbox page, by kind of model, in the order of the page. A project picks one with `family`:
// with several networks, the one of the largest or, in Chess, of the best.
export const families = [
  { id: 'neurons', title: 'Neural networks', text: 'Layers of neurons and nothing more, from the smallest to the largest.' },
  { id: 'cnn', title: 'CNN', text: 'Convolutional neural networks, made for images, from the smallest to the largest.' },
  { id: 'rnn', title: 'RNN', text: 'Recurrent neural networks, which have a memory.' },
  { id: 'trees', title: 'Trees', text: 'Decision trees, one question after another.' },
  { id: 'other', title: 'Other', text: 'A simple table of values.' },
] as const;
