// Invented teams and players, in batting order.
// Player 6 keeps wicket, and players 7 to 11 bowl.
export interface Team {
  name: string;
  players: readonly string[];
}

export const TEAMS: readonly Team[] = [
  {
    name: 'Monsoon XI',
    players: [
      'Arun Megham', 'Dev Barsaat', 'Kabir Nadi', 'Rohan Jharna', 'Vikram Leher', 'Nikhil Toofan',
      'Sameer Bijli', 'Imran Badal', 'Joel Varsha', 'Harish Kinara', 'Tejas Boond',
    ],
  },
  {
    name: 'Banyan Tigers',
    players: [
      'Manav Bargad', 'Ishaan Jungle', 'Farhan Neem', 'Karthik Vanam', 'Yash Peepal', 'Omkar Tehni',
      'Rehan Bamboo', 'Suresh Pattha', 'Alan Jamun', 'Gopal Chandan', 'Bilal Imli',
    ],
  },
  {
    name: 'Desert Comets',
    players: [
      'Zubin Registan', 'Aarush Tara', 'Pranav Ulka', 'Salim Dhoop', 'Nitin Suraj', 'Varun Oont',
      'Milan Chaand', 'Deepak Reth', 'Kunal Teela', 'Ashwin Kiran', 'Feroz Aandhi',
    ],
  },
  {
    name: 'Harbour Kites',
    players: [
      'Ritesh Patang', 'Neel Samudra', 'Ayaan Naav', 'Mohit Lahar', 'Cyril Bandar', 'Tarun Hawa',
      'Parth Dori', 'Rafiq Jahaaz', 'Shiv Langar', 'Bharat Titli', 'Eshan Paal',
    ],
  },
];
