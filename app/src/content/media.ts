// Photos and figures shown in Combine mode, each from a page AtomiTron
// already cites, with its credit and licence as that page gives them. Only
// images whose licence is stated (or that are the source book's own, under
// its open licence) are used, resized for the iPad. A caption names only the
// credit: anything said about what a photo shows comes from verified facts.

const LT = 'https://chem.libretexts.org/Bookshelves';
const OS = `${LT}/General_Chemistry/Chemistry_2e_(OpenStax)`;

export interface Photo {
  /** File in app/public/media/. */
  file: string;
  alt: string;
  credit: string;
  /** The page the image appears on. */
  sourceUrl: string;
  /** Reaction ids (without "reaction:") it is shown with. */
  reactions: string[];
  /** It shows a product, so the reaction stage can end on it: what it shows, in the words of the figure's own caption on that page. */
  endsStage?: string;
}

export const PHOTOS: Photo[] = [
  {
    file: 'openstax-sodium-chlorine-salt.jpg',
    alt: 'Three photos: sodium metal in a jar of oil, chlorine gas in a flask, and white salt crystals.',
    credit: 'From OpenStax Chemistry (CC BY 4.0). Sodium photo: modification of work by “Jurii”/Wikimedia Commons.',
    sourceUrl: `${LT}/Introductory_Chemistry/Chemistry_for_Changing_Times_(Hill_and_McCreary)/04%3A_Chemical_Bonds/4.03%3A_The_Reaction_of_Sodium_with_Chlorine`,
    reactions: ['sodium-chlorine'],
  },
  {
    file: 'nasa-salt-crystals.jpg',
    alt: 'Close-up of clear salt crystals.',
    credit: 'Public domain (NASA).',
    endsStage: 'salt crystals',
    sourceUrl: `${LT}/Introductory_Chemistry/Chemistry_for_Changing_Times_(Hill_and_McCreary)/04%3A_Chemical_Bonds/4.03%3A_The_Reaction_of_Sodium_with_Chlorine`,
    reactions: ['sodium-chlorine'],
  },
  {
    file: 'openstax-copper-oxide.jpg',
    alt: 'A dish of fine black powder.',
    credit: 'From OpenStax Chemistry 2e (CC BY 4.0), modification of work by “Chemicalinterest”/Wikimedia Commons; cropped.',
    endsStage: 'copper(II) oxide, a powdery black compound',
    sourceUrl: `${OS}/02%3A_Atoms_Molecules_and_Ions/2.02%3A_Early_Ideas_in_Atomic_Theory`,
    reactions: ['copper-oxygen'],
  },
  {
    file: 'openstax-rust.jpg',
    alt: 'Old metal machinery covered in reddish-orange rust.',
    credit: 'From OpenStax Chemistry 2e (CC BY 4.0), modification of work by Tony Hisgett; cropped.',
    endsStage: 'iron that has rusted',
    sourceUrl: `${OS}/01%3A_Essential_Ideas/1.04%3A_Physical_and_Chemical_Properties`,
    reactions: ['iron-oxygen'],
  },
  {
    file: 'openstax-water-drop.jpg',
    alt: 'A round drop of water on a green leaf.',
    credit: 'From OpenStax Chemistry 2e (CC BY 4.0), by “tanakawho”/Wikimedia Commons; cropped.',
    endsStage: 'a single drop of water',
    sourceUrl: `${OS}/03%3A_Composition_of_Substances_and_Solutions/3.02%3A_Formula_Mass_and_the_Mole_Concept`,
    reactions: ['hydrogen-oxygen'],
  },
  {
    file: 'openstax-cave.jpg',
    alt: 'Pale stone spikes hanging from the roof of a cave.',
    credit: 'From OpenStax Chemistry 2e (CC BY 4.0), modification of work by Arvind Govindaraj; cropped.',
    endsStage: 'cave formations of calcium carbonate',
    sourceUrl: `${OS}/18%3A_Representative_Metals_Metalloids_and_Nonmetals/18.07%3A_Occurrence_Preparation_and_Properties_of_Carbonates`,
    reactions: ['calcium-oxide-carbon-dioxide'],
  },
  {
    file: 'openstax-bromine.jpg',
    alt: 'A sealed glass tube with dark liquid at the bottom and orange-brown gas above it.',
    credit: 'From OpenStax Chemistry 2e (CC BY 4.0), credited there to images-of-elements.com; cropped.',
    endsStage: 'liquid and gaseous bromine in a sealed tube',
    sourceUrl: `${OS}/13%3A_Fundamental_Equilibrium_Concepts/13.02%3A_Chemical_Equilibria`,
    reactions: ['chlorine-sodium-bromide', 'chlorine-potassium-bromide'],
  },
  {
    file: 'epa-mercury.jpg',
    alt: 'Shiny silver drops of liquid on a brown surface.',
    credit: 'Public domain (the EPA); cropped.',
    endsStage: 'mercury',
    sourceUrl: `${LT}/Introductory_Chemistry/Introductory_Chemistry_(CK-12)/02%3A_Matter_and_Change/2.05%3A_States_of_Matter`,
    reactions: ['mercury-oxide-heated'],
  },
  {
    file: 'openstax-electrolysis-of-water.jpg',
    alt: 'Diagram: two tubes over water with a battery; arrows point to water, hydrogen and oxygen molecules.',
    credit: 'From OpenStax Chemistry: Atoms First (CC BY 4.0).',
    sourceUrl: `${LT}/General_Chemistry/Chemistry_-_Atoms_First_2e_(OpenStax)/18%3A_Representative_Metals_Metalloids_and_Nonmetals/18.06%3A_Occurrence_Preparation_and_Compounds_of_Hydrogen`,
    reactions: ['water-splitting'],
  },
  {
    file: 'noble-gas-tubes.jpg',
    alt: 'Five glowing glass tubes labelled He, Ne, Ar, Kr and Xe.',
    credit: 'CC BY 3.0, User:Jurii/Wikimedia Commons.',
    sourceUrl: `${LT}/Introductory_Chemistry/Introductory_Chemistry_(CK-12)/06%3A_The_Periodic_Table/6.11%3A_Noble_Gases`,
    reactions: ['helium-oxygen', 'neon-chlorine', 'argon-sodium'],
  },
];
