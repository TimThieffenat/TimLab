// The categories of the Sandbox page, by kind of AI, in the order of the page. A project picks one with `family`.
export const families = [
  { id: 'senses', title: 'AIs that see and hear', text: 'Convolutional and recurrent networks (CNN, GRU), which read images and sounds.' },
  { id: 'rivals', title: 'AIs that compete', text: 'Neural networks trained by facing one another.' },
  { id: 'plain', title: 'No neural network', text: 'Decision trees, and a simple table of values.' },
  { id: 'trials', title: 'AIs that learn by trial and error', text: 'Small neural networks, trained by evolution or by reinforcement learning.' },
] as const;
